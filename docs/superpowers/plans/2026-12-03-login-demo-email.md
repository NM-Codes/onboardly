# Inloggning, demo-sandlådor och mejl – implementeringsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Handläggaren loggar in med användarnamn/lösenord eller provar en egen demo-sandlåda (raderas efter 24 h); all data tillhör en arbetsyta; studentlänken mejlas via Cloudflare Email Sending när det är möjligt.

**Architecture:** Ny migration 0004 inför `workspaces`, `users`, `sessions`, `login_attempts`, `email_log` och `workspace_id` på mall, mallchecklista och placeringar. En sessionsmiddleware ersätter Cloudflare Access och lägger `workspaceId` i Hono-kontexten; varje admin-funktion i `src/worker/db/` tar `workspaceId`. Demo skapas från en gemensam exempelmodul; en Cron Trigger städar. Mejl går via `send_email`-bindningen med tak och fast text.

**Tech Stack:** Cloudflare Workers + Hono, D1 (rå SQL), WebCrypto (PBKDF2, SHA-256), React 19 + react-router 8 + Tailwind v4, Vitest (workerd + jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-login-demo-email-design.md` (inklusive "Mina beslut efter granskningen").

## Global Constraints
- Inga nya npm-beroenden. Hashning med WebCrypto PBKDF2-SHA256, **100 000** iterationer, 16 byte salt, lagrat som `pbkdf2-sha256$100000$<salt b64url>$<hash b64url>`.
- Sessionsid: 32 slumpbytes (base64url) i cookie; bara SHA-256-hash lagras. Cookie `HttpOnly; Secure; SameSite=Strict; Path=/`. Ägare 7 dagar; demo till arbetsytans `expires_at`.
- Inloggningsfel: alltid `401 {"error":"invalid_login"}`. Spärr: 5 fel inom 15 min per **IP** och per **IP+användarnamn** → `429 {"error":"too_many_attempts"}` i 15 min. IP från `CF-Connecting-IP`, reserv `"local"`.
- Demo: `expires_at = now + 24 h`; högst 5 nya demos per IP och timme (`429 {"error":"demo_rate_limited"}`), högst 300 aktiva (`503 {"error":"demo_busy"}`).
- Mejl: högst 3 försök per demoarbetsyta (livstid), högst 50 försök per rullande 24 h för hela appen; varje försök loggas. Fast text, ingen fri text från handläggaren. Svar `email: { status: "sent" } | { status: "not_sent", reason: "not_configured" | "limit_reached" | "not_allowed" }`.
- Origin-kontroll: ändrande anrop (`POST/PUT/PATCH/DELETE`) på `/api/admin/*` och `/api/auth/*` kräver `Origin` lika med anropets egen origin, annars `403 {"error":"bad_origin"}`.
- Admin-id från en annan arbetsyta ger samma `404` som okänt id. Utgången demo-session → `401`.
- Migrationer 0001–0003 ändras inte. Inga `--remote`-kommandon, ingen deploy, inga riktiga mejl i tester eller lokalt (bindningen utan `remote`).
- UI-text på engelska; dokumentation på svenska. WCAG 2.2 AA.
- Commit endast efter användarens godkännande (subagenter committar aldrig).

## Review Focus
1. **Isolering:** arbetsyta A når aldrig B:s mall, studenter, checklistor, svar, anteckningar eller statistik – på varje admin-route, inklusive `question-stats` och studentlistans räkning.
2. **Studentlänk efter migration:** befintliga länkar fungerar och läser sin egen arbetsytas mall; en länk i en raderad demo ger neutral `404 link_invalid`.
3. **Städning:** raderar exakt utgångna demos med allt innehåll och rör aldrig ägarens arbetsyta.
4. **Sessionsgränser:** utloggad, utgången, manipulerad cookie och cookie från raderad demo → `401`/omdirigering, aldrig 500.
5. **Mejlmissbruk:** taken håller även vid parallella anrop; HTML i mejlet escapar namn; ingen sändning utan `EMAIL_FROM`.

---

### Task 1: Migration 0004 och schema
**Files:** Create `migrations/0004_workspaces_auth.sql`; Modify `test/worker/schema.test.ts`.
**Interfaces – Produces:** tabeller `workspaces(id INTEGER PK, kind TEXT CHECK IN ('owner','demo'), name TEXT, created_at TEXT, expires_at TEXT NULL)`; `template` byggs om med `workspace_id INTEGER PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE` (övriga kolumner som i dag inkl. `onboarding`), befintlig rad → `workspace_id = 1`; `template_checklist_items.workspace_id` och `placements.workspace_id` läggs till med `ALTER TABLE … ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE` (nullable, eftersom SQLite inte tillåter FK med icke-NULL default), sätts till 1 och indexeras; `users(id, username TEXT UNIQUE COLLATE NOCASE, password_hash, workspace_id REFERENCES workspaces ON DELETE CASCADE, created_at)`; `sessions(id_hash TEXT PK, workspace_id REFERENCES workspaces ON DELETE CASCADE, user_id NULL REFERENCES users ON DELETE CASCADE, created_at, expires_at)`; `login_attempts(key TEXT, at TEXT)` med index; `email_log(workspace_id INTEGER NULL, at TEXT, ok INTEGER)` med index. Arbetsyta 1 (`owner`, namn "My workspace") skapas alltid.
- [ ] **Step 1: Failing tests** i `schema.test.ts`: `workspace 1 exists as owner`; `template row belongs to workspace 1`; `placements and template_checklist_items have a workspace_id column`; `deleting a workspace cascades to its template, template checklist, placements, checklist_items, step_answers, step_completions, users and sessions` (skapa arbetsyta 2 med en rad i varje tabell, radera den, räkna 0 kvar); `deleting a demo workspace leaves workspace 1 untouched`. (Migrationen sätter `workspace_id = 1` på befintliga rader med `UPDATE`; det verifieras manuellt mot den lokala dev-databasen i Task 8, inte i testet, eftersom testdatabasen är tom när migrationen körs.)
- [ ] **Step 2:** `npx vitest run --project worker test/worker/schema.test.ts` → FAIL.
- [ ] **Step 3:** Skriv migrationen (ombyggnad av `template` med `CREATE … AS`-kopiering; `PRAGMA defer_foreign_keys = true` om det behövs).
- [ ] **Step 4:** Testerna PASS. Övriga worker-tester får vara röda tills Task 3 (db-funktionerna läser `WHERE id = 1`) – rapportera vilka.

### Task 2: Lösenord, sessioner och spärr
**Files:** Create `src/worker/auth/password.ts`, `src/worker/auth/session.ts`, `src/worker/auth/limits.ts`; Tests `test/worker/auth.test.ts`.
**Produces:**
- `hashPassword(pw: string): Promise<string>`, `verifyPassword(pw: string, stored: string): Promise<boolean>` (konstant-tidsjämförelse; felaktigt format → `false`).
- `createSession(db, workspaceId: number, userId: number | null, expiresAt: Date): Promise<string>` (returnerar råa sessionsid), `readSession(db, rawId: string, now: Date): Promise<{ workspaceId: number; userId: number | null; kind: "owner" | "demo"; expiresAt: string } | null>` (null om okänd, utgången eller arbetsytan utgången), `deleteSession(db, rawId)`.
- `sessionCookie(rawId, expiresAt): string`, `clearSessionCookie(): string`, `readSessionCookie(header: string | undefined): string | null`.
- `isLockedOut(db, keys: string[], now): Promise<boolean>`, `recordFailure(db, keys: string[], now)`, `clientIp(req: Request): string`.
- [ ] Tests (namn): `hash then verify succeeds, wrong password fails`; `stored hash uses pbkdf2-sha256$100000$`; `malformed stored hash returns false`; `session round-trip, expired session is null, session of expired demo workspace is null`; `cookie has HttpOnly, Secure, SameSite=Strict, Path=/`; `5 failures lock the key for 15 minutes, older failures do not count`.
- [ ] Implementera, kör `npx vitest run --project worker test/worker/auth.test.ts` → PASS.

### Task 3: Arbetsyta i hela db-lagret
**Files:** Modify `src/worker/db/template.ts`, `placements.ts`, `progress.ts`, `src/worker/routes/student.ts`, `src/worker/routes/admin.ts` (anropen), alla berörda tester.
**Produces:** varje exporterad admin-funktion tar `workspaceId: number` direkt efter `db`: `getTemplate(db, workspaceId)`, `saveTemplate(db, workspaceId, t)`, `listPlacements(db, workspaceId)`, `getPlacement(db, workspaceId, id)`, `createPlacement(db, workspaceId, input)` (prefill från den arbetsytans mall och mallchecklista), `updatePlacement`, `deletePlacement`, `regenerateToken`, `revokeLink`, checklistfunktionerna, `getAdminProgress`, `getQuestionCounts(db, workspaceId)`, `getCompletedStepsByPlacement(db, workspaceId)`. Studentvägen: `resolvePlacementId` oförändrad; `buildStudentView` läser `placements.workspace_id` och den arbetsytans mall.
I denna task sätter `admin`-routern tills vidare `workspaceId = 1` via en tillfällig middleware (ersätts i Task 4) så att allt är grönt.
- [ ] Tests först: `test/worker/isolation.test.ts` – skapa arbetsyta 2 direkt i DB; för varje db-funktion: data i arbetsyta 2 syns/ändras inte via arbetsyta 1 och vice versa; `getQuestionCounts` räknar bara egen arbetsyta; studentlänk i arbetsyta 2 läser arbetsyta 2:s mall.
- [ ] Uppdatera befintliga tester till nya signaturer. Kör hela worker-sviten → PASS.

### Task 4: Auth-routes och middleware (ersätter Cloudflare Access)
**Files:** Create `src/worker/routes/auth.ts`, `src/worker/auth/middleware.ts`; Modify `src/worker/index.ts`, `src/worker/env.ts`, `src/worker/routes/admin.ts`, `wrangler.jsonc`, `.dev.vars.example`; Delete `src/worker/access.ts`, `test/worker/access.test.ts`; Tests `test/worker/auth-routes.test.ts`, test-hjälpare för inloggad klient.
**Produces:** `POST /api/auth/login {username,password}` → 200 `{ workspace: { kind, expiresAt } }` + `Set-Cookie`; `POST /api/auth/logout` → 204 + rensad cookie; `GET /api/auth/me` → `{ workspace: { kind, name, expiresAt } }` eller 401. `requireSession` middleware: `/api/admin/*` → 401 JSON utan giltig session; `/admin/*` → 302 till `/login`; `/login` med giltig session → 302 till `/admin/students`. `requireSameOrigin` på ändrande `/api/admin/*` och `/api/auth/*`. Hono-kontext: `Variables: { workspaceId: number; workspaceKind: "owner"|"demo" }`. `Env` tar bort `ACCESS_*`/`DEV_ACCESS_EMAIL`, lägger till `EMAIL?: SendEmail`, `EMAIL_FROM: string`. `wrangler.jsonc`: `run_worker_first` lägger till `/login`.
- [ ] Tests: `login ok sets cookie and /me returns workspace`; `wrong password and unknown user give identical 401`; `lockout after 5 failures returns 429`; `logout invalidates the session`; `every /api/admin route returns 401 without session` (iterera över routerna); `tampered or expired cookie → 401`; `POST without matching Origin → 403`; `/admin/students without session redirects to /login`; `/login with session redirects to /admin/students`.
- [ ] Test-hjälparen skapar en användare + session och skickar cookie och Origin; alla befintliga admin-tester använder den. Hela worker-sviten PASS.

### Task 5: Exempelinnehåll och demo-sandlåda
**Files:** Create `src/worker/demo/sample.ts` (företag, länkar, FAQ, ordlista, mallchecklista, importerar `seed/onboarding-sample.json`), `src/worker/demo/createDemo.ts`; Modify `src/worker/routes/auth.ts`, `test/worker/seed.test.ts`; Tests `test/worker/demo.test.ts`.
**Produces:** `createDemoWorkspace(db, now: Date): Promise<number>` – arbetsyta `demo`, mall från `sample.ts`, 3 exempelstudenter (`example.com`, slumpade tokens som inte returneras): en klar (svar via riktig `parseAnswer`/`grade`/`recordAnswer`, inklusive fritext och en fråga med 3 fel), en halvvägs med en anteckning, en ej startad. `POST /api/auth/demo` → session + 200 `{ workspace }`, med taken i Global Constraints.
- [ ] Tests: `demo has the sample onboarding and 3 students with progress`; `demo students' answers pass the real grading (one shows triesUsedUp)`; `two demos do not see each other`; `6th demo from same IP within an hour → 429`; `301st active demo → 503`; `seed SQL company/template values equal sample.ts` (utöka `seed.test.ts`).
- [ ] PASS.

### Task 6: Städning (Cron)
**Files:** Create `src/worker/cleanup.ts`; Modify `src/worker/index.ts` (export `{ fetch: app.fetch, scheduled }`), `wrangler.jsonc` (`"triggers": { "crons": ["0 * * * *"] }`); Tests `test/worker/cleanup.test.ts`.
**Produces:** `cleanup(db, now: Date): Promise<{ workspaces: number }>` – raderar utgångna demoarbetsytor (kaskad), utgångna sessioner, `login_attempts` äldre än 1 dygn, `email_log` äldre än 2 dygn.
- [ ] Tests: `deletes expired demo with all content`; `keeps unexpired demo and the owner workspace`; `student link of a deleted demo → 404 link_invalid`; `scheduled handler calls cleanup`.
- [ ] PASS.

### Task 7: Mejl
**Files:** Create `src/worker/email.ts`; Modify `src/worker/routes/admin.ts` (create + regenerate), `src/shared/types.ts` (`EmailResult`), `wrangler.jsonc` (`"send_email": [{ "name": "EMAIL" }]`, `vars.EMAIL_FROM: ""`); Tests `test/worker/email.test.ts`.
**Produces:** `sendStudentLink(env, db, { workspaceId, kind, to, studentName, companyName, link }, now): Promise<EmailResult>`. Ordning: tom `EMAIL_FROM` eller saknad bindning → `not_configured`; ogiltig adress → `not_allowed`; tak nått → `limit_reached`; annars logga försöket och anropa `env.EMAIL.send({ from: { email: EMAIL_FROM, name: "Onboardly" }, to, subject, text, html })`; kastat fel (t.ex. `E_RECIPIENT_NOT_ALLOWED`) → `not_allowed`. `POST /api/admin/placements` och `POST /placements/:id/regenerate` svarar med `email` utöver befintliga fält.
- [ ] Tests med fejkad bindning: `sends with fixed subject, first name, link in text and html`; `HTML escapes the student and company name`; `no EMAIL_FROM → not_configured, nothing logged`; `binding throws → not_allowed and logged`; `4th attempt in a demo → limit_reached`; `51st attempt in 24h → limit_reached`; `parallel sends do not exceed the demo cap`; `create and regenerate include email status`.
- [ ] PASS. Kontrollera att `vite dev` och testerna startar med bindningen; annars kommentera bort den enligt spec beslut 7 och skriv det i rapporten.

### Task 8: Skript för ägarkonto och lokal seed
**Files:** Create `scripts/create-user.mjs`; Modify `package.json` (`"user:create": "node scripts/create-user.mjs"`), `seed/dev-chas-academy.sql` (arbetsyta 1; lokalt utvecklingskonto `dev`/`dev` med förberäknad hash, märkt endast lokalt).
**Produces:** `npm run user:create -- <username> [--remote]` frågar efter lösenord (dolt), bekräftar, hashar med samma format (Node `crypto.webcrypto`), skriver via `wrangler d1 execute onboardly --local --command …` med parametrar escapade; `--remote` kräver att man skriver `yes` och står i README som "kräver godkännande".
- [ ] Test: en liten Vitest (node) eller worker-test som verifierar att hashen skriptet genererar godkänns av `verifyPassword`.
- [ ] Manuell kontroll lokalt (bara `--local`).

### Task 9: Klient – inloggning, utloggning, demo, mejlstatus
**Files:** Create `src/web/pages/Login.tsx` (+ test), `src/web/lib/auth.ts`; Modify `src/web/App.tsx` (route `/login`), `src/web/api.ts` (auth-anrop, `credentials: "same-origin"`, 401 → event som skickar till `/login?ended=1`), `src/web/pages/admin/AdminLayout.tsx`/`AdminNav.tsx` (Log out, demobanner med återstående timmar), `AddStudentDialog.tsx` och Link-fliken (mejlstatus).
**Produces:** `/login`: logotyper, "Log in" (användarnamn `autocomplete="username"`, lösenord `autocomplete="current-password"`), avdelare, "Try the demo" + rad "Your own demo workspace, deleted after 24 hours." + tipset från spec beslut 4. Fel: `invalid_login` → "Wrong username or password."; `too_many_attempts` → "Too many attempts. Try again in 15 minutes."; `demo_rate_limited`/`demo_busy` → egna korta texter. Mejlstatus: `sent` → "Email sent to <adress>."; `not_sent/not_allowed|not_configured` → "Email sending is limited in this demo – copy the link instead."; `limit_reached` → "Email limit reached for this demo – copy the link instead." Länken visas alltid (engångsvisning).
- [ ] Tests först för varje text och flöde; `401 from any admin call sends to /login with "Your session has ended."`.
- [ ] `npx vitest run --project web` PASS, `npx tsc --noEmit -p .` 0.

### Task 10: E2E, README och slutkontroll
**Files:** Modify `e2e/*.spec.ts`, `playwright.config.*` (seed testkonto i e2e-databasen), `README.md`.
- [ ] E2E: logga in med testkontot; fel lösenord; "Try the demo" visar exempelstudenter och banner; två webbläsarkontexter med var sin demo ser inte varandras studenter; studentflödet som tidigare; Log out → `/login`; axe på `/login`; ingen horisontell scroll på `/login`.
- [ ] README (svenska där den redan är svensk, annars engelska som i dag): inloggning, demo, ägarkonto (`npm run user:create`), mejl (domän, `EMAIL_FROM`, verifiera mottagare på gratisplanen, lokalt simulerat), städning, borttagen Access, vad som kräver godkännande.
- [ ] Slutkontroll: `npx tsc --noEmit -p .`, `npx vitest run`, `npx playwright test`, `npx vite build`, `npm audit --omit=dev`, `git status`.

### Task 9b: "Open student view" i demon (tillagd 2026-12-03 på användarens begäran)
**Files:** Modify `src/worker/routes/admin.ts`, `src/web/api.ts`, studentens översikt och Link-flik (`src/web/pages/admin/studentTabs.tsx` / `AdminStudentDetail.tsx`), tipstexten i `Login.tsx` och demobannern i `AdminLayout.tsx`; Tests `test/worker/preview-link.test.ts` + webbtester.
**Produces:** `POST /api/admin/placements/:id/preview-link` → 200 `{ link }` (ny token via befintliga `regenerateToken`, inget mejl, ingen `email`-del). Bara `workspaceKind === "demo"`; ägare → `403 {"error":"demo_only"}`. Främmande/okänt id → samma 404 som övriga. Knappen **"Open student view"** (ikon för ny flik, text "(opens in a new tab)" för skärmläsare) visas bara i demo på studentens Overview och Link-flik. Klick: öppna en tom flik synkront i klickhändelsen (undvik popup-blockering), hämta länken, sätt flikens adress; misslyckas anropet stängs fliken och ett fel visas i `role="alert"`. Stöd för att fliken blockeras helt: visa länken med Copy link i stället. Tipstexten blir "Tip: open a student's view to see what interns see." på inloggningssidan och i bannern.
- [ ] Worker-tester: `demo gets a working link that opens the student view`; `old link stops working`; `owner → 403 demo_only`; `foreign id → 404`; `no session → 401`; `bad Origin → 403`.
- [ ] Webbtester: knappen syns bara i demo; klick öppnar fliken med länken; fel → alert och fliken stängs; blockerad flik → länk + Copy link; ny tipstext.
- [ ] `npx vitest run`, `npx tsc --noEmit -p .`, `npx vite build` PASS.
