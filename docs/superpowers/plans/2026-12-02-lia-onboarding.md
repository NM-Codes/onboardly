# LIA Onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Webbapp där en handläggare på ett företag förbereder onboarding för LIA-studenter och studenten läser den via en personlig länk, med checklista över system/licenser.

**Architecture:** En Cloudflare Worker. Hono serverar API och den byggda React-appen (static assets). D1 med raw SQL. Handläggarrutter skyddas av Cloudflare Access och Workern verifierar JWT själv. Studentrutter nås via slumpmässig token i URL:en (endast hash lagras).

**Tech Stack:** TypeScript, Hono, React, Tailwind CSS, Vite + `@cloudflare/vite-plugin`, Wrangler, D1, Vitest + `@cloudflare/vitest-pool-workers`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-lia-onboarding-design.md`

## Global Constraints

- Arkitektur A: ett projekt, en Worker, ingen separat frontend-hosting, ingen CORS.
- Raw SQL mot D1, ingen ORM. Inga onödiga dependencies.
- Handläggare loggar in via Cloudflare Access; Workern verifierar `Cf-Access-Jwt-Assertion` på alla handläggarrutter.
- Studenten har ingen inloggning; personlig länk räcker; skrivskyddad vy.
- Token: 128-bitars slumpvärde, endast hash lagras. Studentsvar: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`.
- Länk gäller till slutdatum + 7 dagar; ogiltig, avstängd, utgången eller okänd länk ger identiskt neutralt svar.
- Mallen kopieras vid skapande; malländringar förs inte över till befintliga studenter.
- Checklistestatus: klar / inte klar + tidpunkt + vem (e-post ur JWT).
- Schema är ett fritextfält. Gränssnittet är på svenska.
- Ingen deploy, ingen produktionsmigration och inga commits utan användarens uttryckliga godkännande i stunden. Commit-stegen nedan är kontrollpunkter: fråga först.
- Slå upp aktuell dokumentation (Context7) för Hono, Wrangler, vitest-pool-workers och Access-JWT innan du skriver kod mot dem.

## Review Focus

- Länk exakt på gränsen (slutdatum + 7 dagar) och dagen efter: sista dagen fungerar, nästa dag ger neutralt fel.
- Fritext och dokument-URL:er renderas som text; `javascript:`-URL i ett dokument avvisas vid sparande.
- Handläggarrutt utan JWT, med fel `aud` eller utgången JWT ger 401; `DEV_ACCESS_EMAIL` ignoreras när `ENVIRONMENT=production`.
- Tom mall, mall utan checklistepunkter, student utan checklista och slutdatum före startdatum hanteras utan krasch (tydligt fel för sista).
- Ny länk gör den gamla ogiltig direkt; borttagen student ger neutralt fel och inga kvarlämnade rader.

## Filstruktur

```
package.json, tsconfig.json, vite.config.ts, vitest.config.ts, wrangler.jsonc, .dev.vars.example
migrations/0001_init.sql
src/shared/types.ts            delade DTO:er
src/worker/index.ts            Hono-app, routing, headers, assets
src/worker/env.ts              Env-typ
src/worker/token.ts            generateToken, hashToken
src/worker/access.ts           requireAccess-middleware
src/worker/db/template.ts      SQL för mall
src/worker/db/placements.ts    SQL för placeringar + checklista
src/worker/routes/admin.ts     /api/admin/*
src/worker/routes/student.ts   /api/student/:token
src/web/main.tsx, App.tsx, api.ts
src/web/pages/{AdminTemplate,AdminStudents,AdminStudentDetail,StudentView}.tsx
test/worker/*.test.ts, e2e/student.spec.ts
README.md                      Access-setup, lokal körning
```

## Delade typer (`src/shared/types.ts`)

```ts
export type LocationType = 'remote' | 'hybrid' | 'onsite';
export interface DocLink { title: string; url: string }          // url måste vara http(s)
export interface OnboardingInfo {
  companyInfo: string; contactName: string; contactEmail: string; contactPhone: string;
  locationType: LocationType; address: string; schedule: string;
  firstDayInfo: string; prepareInfo: string; glossary: string; documents: DocLink[];
}
export interface TemplateDto extends OnboardingInfo { checklist: { label: string; description: string }[] }
export interface PlacementInput { studentName: string; studentEmail: string; startDate: string; endDate: string; project: string; studentInfo: string } // datum YYYY-MM-DD
export interface ChecklistItem { id: number; label: string; description: string; position: number; doneAt: string | null; doneBy: string | null }
export interface PlacementDto extends OnboardingInfo, PlacementInput { id: number; linkRevokedAt: string | null; checklist: ChecklistItem[] }
export type StudentViewDto = Omit<PlacementDto, 'id' | 'studentEmail' | 'linkRevokedAt'> & { checklist: Omit<ChecklistItem, 'doneBy'>[] };
```

## API

| Metod och sökväg | Svar |
|---|---|
| `GET/PUT /api/admin/template` | `TemplateDto` |
| `GET /api/admin/placements` | `PlacementDto[]` |
| `POST /api/admin/placements` (`PlacementInput`) | `201 { placement: PlacementDto, link: string }` |
| `GET/PATCH/DELETE /api/admin/placements/:id` | `PlacementDto` / `204` |
| `POST /api/admin/placements/:id/regenerate-link` | `{ link: string }` (`${origin}/s/${token}`, visas bara här) |
| `POST /api/admin/placements/:id/revoke-link` | `204` |
| `POST /api/admin/placements/:id/checklist` (`{label, description}`) | `ChecklistItem` |
| `PATCH/DELETE /api/admin/placements/:id/checklist/:itemId` (`{label?, description?, done?}`) | `ChecklistItem` / `204` |
| `GET /api/student/:token` | `StudentViewDto` eller `404 { error: "link_invalid" }` |

---

### Task 1: Projektskelett och Worker-grund

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `wrangler.jsonc`, `.dev.vars.example`, `src/worker/{index.ts,env.ts}`, `test/worker/health.test.ts`

**Interfaces:**
- Produces: `Env = { DB: D1Database; ASSETS: Fetcher; ENVIRONMENT: string; ACCESS_TEAM_DOMAIN: string; ACCESS_AUD: string; DEV_ACCESS_EMAIL?: string }`; `app: Hono<{ Bindings: Env }>` exporterad som default från `src/worker/index.ts`.

- [ ] **Step 1:** Skriv `health.test.ts`: `GET /api/health` svarar `200 {"ok":true}`.
- [ ] **Step 2:** Kör `npx vitest run` — förväntat: FAIL (ingen app).
- [ ] **Step 3:** Initiera projektet (git init efter godkännande), installera beroenden, konfigurera `wrangler.jsonc` med D1-binding `DB`, `assets` med `run_worker_first: ["/api/*","/s/*","/admin/*"]` och SPA-fallback, `vars.ENVIRONMENT="production"`. Implementera `/api/health`.
- [ ] **Step 4:** `npx vitest run` och `npx tsc --noEmit` — förväntat: PASS utan fel.
- [ ] **Step 5:** Commit (fråga först): `chore: scaffold worker project`.

### Task 2: Databasschema

**Files:** Create `migrations/0001_init.sql`, `test/worker/schema.test.ts`; vitest-config applicerar migrationer före tester.

**Interfaces:**
- Produces tabeller: `template` (singleton, `id=1`, alla `OnboardingInfo`-kolumner, `documents` som JSON-text), `template_checklist_items(id, label, description, position)`, `placements` (`OnboardingInfo`-kolumner + `PlacementInput`-kolumner + `token_hash TEXT UNIQUE NOT NULL`, `link_revoked_at`, `created_at`), `checklist_items(id, placement_id REFERENCES placements ON DELETE CASCADE, label, description, position, done_at, done_by)`.

- [ ] **Step 1:** Test: efter migration finns raden `template` med `id=1`; att ta bort en placering raderar dess `checklist_items`; två placeringar med samma `token_hash` ger fel.
- [ ] **Step 2:** Kör testet — förväntat: FAIL.
- [ ] **Step 3:** Skriv migrationen (raw SQL, `PRAGMA foreign_keys` via D1:s standard, `INSERT` av tom mall-rad, CHECK `end_date >= start_date`, CHECK på `location_type`).
- [ ] **Step 4:** Kör testet — förväntat: PASS.
- [ ] **Step 5:** Commit (fråga först): `feat: add initial D1 schema`.

### Task 3: Token-hjälpare

**Files:** Create `src/worker/token.ts`, `test/worker/token.test.ts`

**Interfaces:**
- Produces: `generateToken(): string` (16 slumpbytes, base64url, 22 tecken); `hashToken(token: string): Promise<string>` (SHA-256, hex).

- [ ] **Step 1:** Tester: två anrop till `generateToken` ger olika värden med längd 22 och tecken `[A-Za-z0-9_-]`; `hashToken` är deterministisk, 64 hextecken och skiljer sig från indata.
- [ ] **Step 2:** Kör — FAIL.
- [ ] **Step 3:** Implementera med `crypto.getRandomValues` och `crypto.subtle.digest`.
- [ ] **Step 4:** Kör — PASS.
- [ ] **Step 5:** Commit (fråga först): `feat: token generation and hashing`.

### Task 4: Access-verifiering

**Files:** Create `src/worker/access.ts`, `test/worker/access.test.ts`

**Interfaces:**
- Consumes: `Env`.
- Produces: `requireAccess: MiddlewareHandler<{ Bindings: Env; Variables: { userEmail: string } }>` som sätter `userEmail`; `verifyAccessJwt(token: string, env: Env, fetchJwks?: typeof fetch): Promise<{ email: string }>` (kastar vid ogiltig signatur, fel `aud`/`iss`, utgången).

- [ ] **Step 1:** Tester (egen RSA-nyckel genereras i testet, JWKS-fetch injiceras): giltig JWT → 200 och `userEmail` satt; saknad header → 401; fel `aud` → 401; utgången → 401; signerad med annan nyckel → 401; `DEV_ACCESS_EMAIL` satt och `ENVIRONMENT=development` → släpper igenom med den e-posten; samma variabel med `ENVIRONMENT=production` → 401.
- [ ] **Step 2:** Kör — FAIL.
- [ ] **Step 3:** Implementera. Hämta JWKS från `https://${ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`, verifiera RS256, `aud === ACCESS_AUD`, `iss === https://${ACCESS_TEAM_DOMAIN}`, `exp`. Kontrollera Hono/Cloudflare-dokumentationen för om `hono/jwk` kan användas.
- [ ] **Step 4:** Kör — PASS.
- [ ] **Step 5:** Commit (fråga först): `feat: cloudflare access jwt verification`.

### Task 5: Mall-API

**Files:** Create `src/shared/types.ts`, `src/worker/db/template.ts`, `src/worker/routes/admin.ts` (grund + mallrutter), `test/worker/template.test.ts`; Modify `src/worker/index.ts`.

**Interfaces:**
- Consumes: `requireAccess`.
- Produces: `getTemplate(db: D1Database): Promise<TemplateDto>`, `saveTemplate(db: D1Database, t: TemplateDto): Promise<TemplateDto>` (ersätter checklistepunkter i en `db.batch`); `validateOnboardingInfo(x: unknown): OnboardingInfo | string` (felmeddelande) som avvisar dokument-URL:er som inte är `http:`/`https:`.

- [ ] **Step 1:** Tester: `GET` på ny databas ger tom mall med `[]`; `PUT` sparar och `GET` returnerar samma, med checklistans ordning bevarad; `PUT` med `javascript:alert(1)` som dokument-URL → 400; alla `/api/admin/*` utan JWT → 401.
- [ ] **Step 2:** Kör — FAIL.
- [ ] **Step 3:** Implementera funktionerna och rutterna; montera admin-routern bakom `requireAccess` i `index.ts`.
- [ ] **Step 4:** Kör — PASS.
- [ ] **Step 5:** Commit (fråga först): `feat: template admin API`.

### Task 6: Placeringar och checklista (admin-API)

**Files:** Create `src/worker/db/placements.ts`, `test/worker/placements.test.ts`; Modify `src/worker/routes/admin.ts`.

**Interfaces:**
- Consumes: `getTemplate`, `generateToken`, `hashToken`, `validateOnboardingInfo`.
- Produces: `createPlacement(db, input: PlacementInput, userEmail: string): Promise<{ placement: PlacementDto; token: string }>` (kopierar mallens fält och checklista); `listPlacements`, `getPlacement(db, id)`, `updatePlacement(db, id, patch)`, `deletePlacement(db, id)`, `regenerateToken(db, id): Promise<string>`, `revokeLink(db, id)`, `addChecklistItem`, `updateChecklistItem(db, placementId, itemId, patch, userEmail)` (`done: true` sätter `done_at`/`done_by`, `false` nollar), `deleteChecklistItem`.

- [ ] **Step 1:** Tester: skapande kopierar mall och checklista; ändring i mallen efteråt påverkar inte befintlig placering; `endDate < startDate` → 400; bockning sparar `doneBy` = JWT-e-post och avbockning nollar; `regenerateToken` ger ny hash (gammal token hittas inte längre); `DELETE` tar bort placering och checklistepunkter; skapande med tom mall (utan punkter) lyckas.
- [ ] **Step 2:** Kör — FAIL.
- [ ] **Step 3:** Implementera funktionerna (skapa placering + punkter i en `db.batch`) och rutterna enligt API-tabellen; länken byggs av `new URL(c.req.url).origin`.
- [ ] **Step 4:** Kör — PASS.
- [ ] **Step 5:** Commit (fråga först): `feat: placements and checklist admin API`.

### Task 7: Student-API, headers och routing

**Files:** Create `src/worker/routes/student.ts`, `test/worker/student.test.ts`; Modify `src/worker/index.ts`.

**Interfaces:**
- Consumes: `hashToken`, `getPlacement`-liknande uppslag på `token_hash`.
- Produces: `findPlacementByToken(db, token: string, now: Date): Promise<StudentViewDto | null>` (null om okänd, avstängd eller `now` > slutdatum + 7 dagar, räknat som UTC-dag); `GET /api/student/:token`; routing där `/s/*` sätter samma headers och serverar SPA via `env.ASSETS`.

- [ ] **Step 1:** Tester: giltig token → 200 utan `studentEmail`, `linkRevokedAt` och `doneBy`; svarshuvuden `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex` finns även på `/s/<token>`; okänd, avstängd och utgången token ger byte-för-byte identiskt `404 {"error":"link_invalid"}`; slutdatum + 7 dagar fungerar, + 8 dagar gör det inte; `/api/student/…` kan inte nå admin-data.
- [ ] **Step 2:** Kör — FAIL.
- [ ] **Step 3:** Implementera; `now` injiceras så att testet styr tiden.
- [ ] **Step 4:** Kör hela sviten och `tsc` — PASS.
- [ ] **Step 5:** Commit (fråga först): `feat: student view API with link expiry`.

### Task 8: Frontend-skal och mallsida

**Files:** Create `src/web/{main.tsx,App.tsx,api.ts}`, `src/web/pages/AdminTemplate.tsx`, `index.html`, Tailwind-config; Test: `src/web/pages/AdminTemplate.test.tsx` (Testing Library).

**Interfaces:**
- Produces: `api.ts` med typade funktioner `getTemplate()`, `putTemplate(t)`, plus generisk `request<T>(path, init)` som kastar `ApiError { status, message }`; routes `/admin/template`, `/admin/students`, `/admin/students/:id`, `/s/:token`.

- [ ] **Step 1:** Test: sidan visar laddningsläge, sedan formulär med mallens värden; fel från API visas i en `role="alert"`; spara skickar `putTemplate` med ändrade värden; man kan lägga till/ta bort checklistepunkter; alla fält har kopplade `<label>`.
- [ ] **Step 2:** Kör — FAIL.
- [ ] **Step 3:** Implementera skal (React Router, svensk navigation) och `AdminTemplate` med tillstånden laddar/fel/tomt/sparat; fritextfält som `<textarea>`.
- [ ] **Step 4:** Kör — PASS; `vite build` lyckas.
- [ ] **Step 5:** Commit (fråga först): `feat: web shell and template editor`.

### Task 9: Handläggarvyer för studenter

**Files:** Create `src/web/pages/{AdminStudents,AdminStudentDetail}.tsx`, tester bredvid; Modify `src/web/api.ts`.

**Interfaces:**
- Consumes: API-tabellen. Produces: `AdminStudents` (lista + formulär för ny student; efter skapande visas länken med "Kopiera"-knapp och text om att den inte visas igen), `AdminStudentDetail` (redigera fält och checklista, bocka av, "Ny länk", "Stäng av länk", "Ta bort student" med bekräftelse).

- [ ] **Step 1:** Tester: efter skapande visas länken och kopiera-knappen anropar `navigator.clipboard.writeText` med exakt länken; bockning anropar `PATCH … {done:true}` och uppdaterar status; "Ta bort" kräver bekräftelse innan `DELETE` skickas; tom lista visar tomläge.
- [ ] **Step 2:** Kör — FAIL.
- [ ] **Step 3:** Implementera vyerna; destruktiva knappar är tydligt skilda och nåbara via tangentbord.
- [ ] **Step 4:** Kör — PASS.
- [ ] **Step 5:** Commit (fråga först): `feat: admin student views`.

### Task 10: Studentvyn

**Files:** Create `src/web/pages/StudentView.tsx`, `StudentView.test.tsx`

**Interfaces:**
- Consumes: `GET /api/student/:token` → `StudentViewDto`.

- [ ] **Step 1:** Tester: visar alla sektioner (företag, kontakt, plats, schema, projekt, praktiskt första dagen, förberedelser, ordlista, dokument, checklista med klar/inte klar som text och inte bara färg); `404` visar neutralt "Länken fungerar inte. Kontakta din handläggare."; fritext med `<script>`-tecken visas som text; dokumentlänkar öppnas med `rel="noopener noreferrer"`; tomma sektioner döljs.
- [ ] **Step 2:** Kör — FAIL.
- [ ] **Step 3:** Implementera responsiv, mobilförst vy med semantiska rubriker; fritext med `white-space: pre-wrap`.
- [ ] **Step 4:** Kör — PASS.
- [ ] **Step 5:** Commit (fråga först): `feat: student onboarding view`.

### Task 11: E2E, dokumentation och slutverifiering

**Files:** Create `e2e/student.spec.ts`, `playwright.config.ts`, `README.md`

- [ ] **Step 1:** Playwright-test mot `wrangler dev` (lokal D1, `DEV_ACCESS_EMAIL` via `.dev.vars`): skapa mall → skapa student → kopiera länk → öppna länken i nytt, rent webbläsarkontext → se sektionerna → bocka av en punkt som handläggare → ladda om som student och se den klar; "Ny länk" gör gamla länken till neutralt felmeddelande; kontrollera inga allvarliga a11y-fel med axe på studentvyn.
- [ ] **Step 2:** Kör — förväntat: PASS.
- [ ] **Step 3:** Skriv `README.md`: lokal körning, `.dev.vars.example`, och Access-uppsättning (skapa Access-applikation för `/admin/*` och `/api/admin/*`, tillåtna e-postadresser, kopiera `aud` och team-domän till `wrangler.jsonc`-variablerna). Notera att deploy och produktionsmigrering inte är gjort.
- [ ] **Step 4:** Kör `npx vitest run`, `npx tsc --noEmit`, lint, `npx playwright test` och `vite build`. Rapportera exakt vad som kördes och vad som inte kunde köras.
- [ ] **Step 5:** Commit (fråga först): `docs: readme and e2e tests`.

**Utanför planen:** deploy till Cloudflare och produktionsmigrering, kräver separat godkännande.
