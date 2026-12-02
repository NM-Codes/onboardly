# Guidad onboarding – implementationsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Studenten guidas genom en gemensam onboarding (kategorier → avsnitt med text och frågor) med spalt till vänster, rättning på servern, Retry/Continue och sparade framsteg; handläggaren skriver onboardingen en gång och följer varje students framsteg.

**Architecture:** Avsnitt och frågor lagras som JSON i `template.onboarding` och **läses live** av alla studenter (kopieras inte). Studentens svar, avsnittsframsteg och anteckningar lagras i nya tabeller. All rättning sker på servern; facit lämnar aldrig servern. Studentlänken får skrivrätt endast för studentens egna svar, avsnittsframsteg och anteckningar.

**Tech Stack:** Cloudflare Worker + Hono, D1 (rå SQL, ingen ORM), React 19 + Vite + Tailwind v4, beUI-komponenter i `src/web/components/motion/`, Vitest 4 (projekt `worker` och `web`), Playwright + `@axe-core/playwright`.

**Spec:** `docs/superpowers/specs/2026-12-03-guided-onboarding-design.md` (läs den först; planen hänvisar till den).

## Global Constraints

- Webbappens text (UI) är **engelska**; kod, identifierare och commit-meddelanden engelska; dokument på svenska.
- Inga nya beroenden. Ingen ORM. Inget `any`. `tsconfig` har `noUncheckedIndexedAccess`; ingen lint, ingen Prettier-körning (kör inte `prettier --write`).
- **Facit lämnar aldrig servern**: svar mot studenten innehåller aldrig `correctOptionId`, `pairs[].right`-kopplingar eller `items`-ordningen från mallen.
- Samma neutrala `404 {"error":"link_invalid"}` för okänd/avstängd/utgången/ersatt länk, **även för skrivningar**. Rubriker `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex` på alla studentsvar.
- All studenttext (fritext, anteckningar) renderas som text, aldrig som HTML (`whitespace-pre-wrap`, inga `dangerouslySetInnerHTML`).
- WCAG 2.2 AA: tangentbord, `aria-current="step"` på aktuellt avsnitt, `role="status"` för resultat, aldrig enbart färg, klickytor ≥ 44 px på mobil, reducerad rörelse.
- Desktop först; spalt + innehåll från 1024 px, staplat under (komprimerad avsnittsrad). Inget sidledsscroll vid 320, 390, 820, 1280 px.
- TDD: skriv testet, se det fallera, implementera, se det passera. Kör efter varje task: `npx tsc --noEmit -p .` och relevanta `npx vitest run`.
- Migration `0003` körs **bara lokalt** (`npm run db:migrate:local`). Ingen deploy, ingen produktionsmigration, ingen push/merge.
- **Commits kräver användarens uttryckliga godkännande i stunden** (CLAUDE.md). Varje "Commit"-steg nedan betyder: be om godkännande, committa sedan med meddelandet som slutar `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Gränser (valda av planen, spec överlåter dem): `MAX_CATEGORIES=20`, `MAX_STEPS_PER_CATEGORY=30`, `MAX_QUESTIONS_PER_STEP=20`, `MAX_OPTIONS=10`, `MAX_ROWS=12` (par/poster), text i avsnitt ≤ 10 000, titlar/frågor/alternativ ≤ 500, fritextsvar ≤ 2 000, anteckningar ≤ 10 000, JSON-body för studentskrivning ≤ 20 000 tecken, `MAX_TRIES=3` per rättbar fråga och student (i `src/shared/steps.ts`; efter 3 fel visas facit för den frågan och den räknas som klar), `MAX_ATTEMPTS=200` gäller bara omskrivning av fritext.

## Review Focus

Det spec:en antyder men inga tasks uppenbart testar, mest sannolikt först. Varje rad har ett test i den task som äger koden.

1. **Svar på ett låst avsnitt** ska ge `409` utan att något sparas (Task 6).
2. **Felaktigt format** (okänd `questionId`, alternativ-id som inte finns, fel typ av svar, tom eller jättelång text, för många poster) ska ge `400` utan krasch och utan att försök räknas (Task 4, 6).
3. **Mall som kan fastlåsa en student** (flerval utan exakt ett rätt alternativ, dubblerade id, tomma texter) ska avvisas vid sparande (Task 2).
4. **Mallen ändras efter att studenten svarat**: ett klart avsnitt förblir klart och rätt svar förblir rätt även om frågan tas bort eller får ny text (Task 5, 6).
5. **Skadlig text** (`<script>`, `<img onerror>`) i fritext, anteckningar och avsnittstext visas som text hos både student och handläggare (Task 9, 10, 13).

---

## File Structure

| Fil | Ansvar |
|---|---|
| `migrations/0003_guided_onboarding.sql` | nya kolumner/tabeller |
| `src/shared/types.ts` | alla delade typer (innehåll, publika frågor, svar, vyer) |
| `src/shared/steps.ts` | rena funktioner för avsnittsordning och upplåsning (används av server och klient) |
| `src/worker/onboardingValidation.ts` | `validateOnboarding` (hindrar fastlåsning) |
| `src/worker/grading.ts` | `parseAnswer`, `grade`, `toPublicOnboarding` (rena funktioner) |
| `src/worker/db/progress.ts` | svar, avsnittsframsteg, anteckningar, statistik |
| `src/worker/routes/student.ts` | studentens API (läs + skriv) |
| `src/worker/routes/admin.ts` | handläggarens utökade API |
| `src/web/pages/StudentView.tsx` | studentens skal (laddning, fel, layout) |
| `src/web/pages/student/*` | spalt, avsnitt, frågekomponenter, "Your internship", "My notes", "Reference" |
| `src/web/components/OnboardingEditor.tsx` (+ `QuestionEditor.tsx`) | mallens redigerare för onboarding |
| `seed/dev-chas-academy.sql` | exempelinnehåll |

---

### Task 1: Migration 0003 och delade typer

**Files:**
- Create: `migrations/0003_guided_onboarding.sql`
- Modify: `src/shared/types.ts`
- Test: `test/worker/schema.test.ts`

**Interfaces:**
- Produces (i `src/shared/types.ts`, exakta namn används av alla senare tasks):
  - `QuestionType = "choice" | "text" | "match" | "order"`
  - `ChoiceQuestion {id; type:"choice"; prompt; options:{id;text}[]; correctOptionId; explanation}`, `TextQuestion {id; type:"text"; prompt}`, `MatchQuestion {id; type:"match"; prompt; pairs:{id;left;right}[]; explanation}`, `OrderQuestion {id; type:"order"; prompt; items:{id;text}[] /* rätt ordning */; explanation}`, `Question` (unionen), `Step {id;title;body;questions:Question[]}`, `Category {id;title;steps:Step[]}`, `OnboardingContent {categories:Category[]}`
  - Publika (utan facit): `PublicQuestion` = `{id;type:"choice";prompt;options}` | `{id;type:"text";prompt}` | `{id;type:"match";prompt;rows:{id;left}[];choices:{id;text}[]}` | `{id;type:"order";prompt;items:{id;text}[] /* blandade */}`; `PublicStep`, `PublicCategory`, `PublicOnboarding {categories:PublicCategory[]}`
  - `Answer` = `{optionId:string}` | `{text:string}` | `{pairs:Record<string,string>}` (radId→valdt par-id) | `{order:string[]}`
  - `AnswerResult {correct:boolean; wrong:string[]; explanation:string; attempts:number}`
  - `QuestionProgress {attempts:number; correct:boolean; answer:Answer|null}`, `StudentProgress {questions:Record<string,QuestionProgress>; completedStepIds:string[]}`
  - `TemplateDto` får `onboarding: OnboardingContent`.
  - `StudentViewDto` byts ut mot: `{studentName; startDate; endDate; school; programme; internship:{contactName;contactEmail;contactPhone;locationType;address;schedule;firstDayInfo;project;learningGoals;studentInfo;checklist:Omit<ChecklistItem,"doneBy">[]}; company:{name;info;website;resources:ResourceLink[];glossary;faq:FaqItem[]}; onboarding:PublicOnboarding; progress:StudentProgress; notes:string}`

- [ ] **Step 1: Write the failing test** i `test/worker/schema.test.ts`: (a) `template.onboarding` har defaultvärdet `{"categories":[]}`; (b) `placements.student_notes` har default `''`; (c) en rad i `step_answers` och en i `step_completions` försvinner när placeringen raderas (CASCADE); (d) två rader med samma `(placement_id, question_id)` ger fel (primärnyckel).
- [ ] **Step 2: Run** `npx vitest run --project worker test/worker/schema.test.ts` – FAIL (tabell/kolumn saknas).
- [ ] **Step 3: Write `0003_guided_onboarding.sql`**: `ALTER TABLE template ADD COLUMN onboarding TEXT NOT NULL DEFAULT '{"categories":[]}'`; `ALTER TABLE placements ADD COLUMN student_notes TEXT NOT NULL DEFAULT ''`; `CREATE TABLE step_answers (placement_id INTEGER NOT NULL REFERENCES placements(id) ON DELETE CASCADE, question_id TEXT NOT NULL, value TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, correct_at TEXT, first_try_correct INTEGER, updated_at TEXT NOT NULL, PRIMARY KEY (placement_id, question_id))`; `CREATE TABLE step_completions (placement_id INTEGER NOT NULL REFERENCES placements(id) ON DELETE CASCADE, step_id TEXT NOT NULL, completed_at TEXT NOT NULL, by_handler INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (placement_id, step_id))`. Lägg typerna ovan i `types.ts`. Låt `StudentViewDto`/`TemplateDto` ändras även om det gör andra filer röda: de rättas i Task 3, 6 och 8 (kör `tsc` först i Task 8, inte här).
- [ ] **Step 4: Run** schema-testet – PASS. Kör `npm run db:migrate:local` och bekräfta `0003_guided_onboarding.sql ✅` (lokal databas).
- [ ] **Step 5: Commit** `feat: migration 0003 and shared types for guided onboarding`.

---

### Task 2: `validateOnboarding`

**Files:**
- Create: `src/worker/onboardingValidation.ts`
- Test: `test/worker/onboardingValidation.test.ts`

**Interfaces:**
- Consumes: `OnboardingContent` m.fl. från Task 1.
- Produces: `validateOnboarding(x: unknown): OnboardingContent | string` (sträng = felmeddelande, samma mönster som `validateTemplate`). Id-regel `/^[A-Za-z0-9_-]{1,40}$/`, **unika över hela dokumentet** (kategorier, avsnitt, frågor, alternativ, par, poster).

- [ ] **Step 1: Write the failing tests** (namn → förväntan): `accepts an empty onboarding`; `accepts all four question types`; `rejects a choice question without exactly one correct option` (correctOptionId som inte finns); `rejects a choice question with fewer than 2 options`; `rejects match/order with fewer than 2 rows`; `rejects duplicate ids anywhere in the document`; `rejects an id with illegal characters`; `rejects empty titles, prompts and option texts (after trim)`; `rejects too many categories/steps/questions/options/rows` (en kontroll per gräns i Global Constraints); `rejects a body longer than 10000`; `rejects unknown question type`; `rejects non-object input and missing fields` (returnerar sträng, kastar inte). `trims nothing silently`: returnerade texter är exakt som skickade.
- [ ] **Step 2: Run** – FAIL (modul saknas).
- [ ] **Step 3: Implement `validateOnboarding`** i `src/worker/onboardingValidation.ts` (egen fil; `validation.ts` ska inte växa). Håll en `Set<string>` för id-unikhet. Texter valideras med samma stil som `str()` i `validation.ts` (exportera inte `str`; skriv en liten lokal hjälpare).
- [ ] **Step 4: Run** – PASS; `npx tsc --noEmit -p .` (fel från Task 1 i andra filer är kända).
- [ ] **Step 5: Commit** `feat: validate onboarding content so a student can never get stuck`.

---

### Task 3: Mallen lagrar onboarding

**Files:**
- Modify: `src/worker/db/template.ts`, `src/worker/validation.ts` (`validateTemplate`), `src/worker/routes/admin.ts` (ingen ändring väntad), samtliga testunderlag som bygger en `TemplateDto` (`test/worker/template.test.ts`, `test/worker/student.test.ts`, `test/worker/placements.test.ts`, `src/web/pages/AdminTemplate.test.tsx`)
- Test: `test/worker/template.test.ts`

**Interfaces:**
- Consumes: `validateOnboarding` (Task 2).
- Produces: `getTemplate(db): Promise<TemplateDto>` returnerar `onboarding`; `saveTemplate(db, t)` sparar det (JSON i kolumnen `onboarding`, i samma `db.batch` som övriga fält); `validateTemplate` kräver `onboarding` och returnerar felet från `validateOnboarding`.

- [ ] **Step 1: Write the failing tests:** `GET /template returns an empty onboarding by default` (`{categories:[]}`); `PUT then GET round-trips an onboarding with all four question types`; `PUT with an invalid onboarding returns 400 validation_failed with the message from validateOnboarding and saves nothing`; `PUT without onboarding returns 400`.
- [ ] **Step 2: Run** `npx vitest run --project worker test/worker/template.test.ts` – FAIL.
- [ ] **Step 3: Implement** i `db/template.ts` (`onboarding` som egen kolumn utanför `INFO_COLUMNS`, eftersom den inte kopieras till placeringar) och i `validateTemplate`. Lägg `onboarding: {categories: []}` i alla testfixturer och i `defaults` där mallen byggs.
- [ ] **Step 4: Run** `npx vitest run --project worker` – grönt för template/placements; kända röda: `student.test.ts` (rättas i Task 6).
- [ ] **Step 5: Commit** `feat: template stores guided onboarding content`.

---

### Task 4: Rättning och facitskydd (rena funktioner)

**Files:**
- Create: `src/worker/grading.ts`, `src/shared/steps.ts`
- Test: `test/worker/grading.test.ts`, `test/worker/steps.test.ts`

**Interfaces:**
- Produces i `src/worker/grading.ts`:
  - `parseAnswer(q: Question, raw: unknown): Answer | null` – `null` om formen inte matchar frågan (fel nyckel, okänt alternativ-/rad-/post-id, fel antal, dubbletter i `order`, tom text efter trim, text > 2000).
  - `grade(q: Question, a: Answer): { correct: boolean; wrong: string[] }` – `wrong` = rad-/post-id som är fel (tom för `choice`; `text` är alltid `correct: true`).
  - `toPublicOnboarding(content: OnboardingContent, seed: string): PublicOnboarding` – tar bort allt facit och förklaringar; blandar `match.choices` och `order.items` **deterministiskt** med `seed` (använd `${placementId}:${questionId}` som seed per fråga) och blandar om tills ordningen skiljer sig från originalet.
- Produces i `src/shared/steps.ts`: `flattenStepIds(c: { categories: { steps: { id: string }[] }[] }): string[]`; `computeUnlocked(stepIds: string[], completed: ReadonlySet<string>): { unlocked: Set<string>; currentStepId: string | null }` (steg *i* är upplåst om alla steg före är klara; aktuellt = första ej klara, `null` när allt är klart); `stepIsReady(questions: { id: string; type: QuestionType }[], progress: StudentProgress["questions"]): boolean` (alla `choice/match/order` har `correct: true`, alla `text` har något svar; steg utan frågor är alltid redo).

- [ ] **Step 1: Write the failing tests:** `parseAnswer` – accepterar giltig form per typ, avvisar (`null`) okänt id, fel typ, tom/för lång text, dubblerade eller saknade poster i `order`, par som pekar på okänt par-id. `grade` – `choice` rätt/fel; `match` markerar exakt de felaktiga raderna; `order` markerar de poster som ligger fel (jämför position mot rätt position); `text` alltid rätt. `toPublicOnboarding` – `JSON.stringify` av resultatet innehåller inte strängarna `correctOptionId`, `explanation` eller något par-`right` kopplat till rätt rad (kontrollera att `rows` bara har `left`); samma seed → samma ordning två gånger; blandad ordning är aldrig lika med rätt ordning (testa med `order` om två poster). `steps.test.ts` – ordningen, upplåsning med och utan klara steg, `currentStepId`, `stepIsReady` för alla fyra typer och för tomt steg.
- [ ] **Step 2: Run** `npx vitest run --project worker test/worker/grading.test.ts test/worker/steps.test.ts` – FAIL.
- [ ] **Step 3: Implement** enligt signaturerna. Blandning: en liten seedad PRNG (t.ex. mulberry32 över ett hashat seed) – ingen ny dependency. `steps.ts` ska inte importera något från `worker/` (den delas med klienten).
- [ ] **Step 4: Run** – PASS.
- [ ] **Step 5: Commit** `feat: server-side grading with answer-key protection`.

---

### Task 5: Framstegsdata (D1)

**Files:**
- Create: `src/worker/db/progress.ts`
- Test: `test/worker/progress.test.ts`

**Interfaces:**
- Consumes: `Answer`, `StudentProgress`, `Question` (Task 1); `grade`/`parseAnswer` (Task 4).
- Produces:
  - `recordAnswer(db, placementId: number, questionId: string, answer: Answer, correct: boolean, now: Date): Promise<{ attempts: number; alreadyCorrect: boolean }>` – ökar `attempts`; sätter `correct_at` när `correct`; om frågan **redan är rätt** ändras inget (`alreadyCorrect: true`); `first_try_correct` sätts bara vid första försöket (`attempts == 1 && correct`); fritext räknas som rätt vid första inskick och kan skrivas om (uppdaterar `value`, räknar försök). Försök över `MAX_ATTEMPTS=200` kastar `TooManyAttempts`.
  - `getStudentProgress(db, placementId: number): Promise<StudentProgress>`
  - `completeStep(db, placementId: number, stepId: string, byHandler: boolean, now: Date): Promise<void>` (idempotent)
  - `getNotes(db, placementId): Promise<string>`, `saveNotes(db, placementId, text: string): Promise<void>`

- [ ] **Step 1: Write the failing tests:** första felaktiga svar → `attempts 1`, ej `correct`; sedan rätt → `attempts 2`, `correct`, `first_try_correct` = 0; rätt direkt → `first_try_correct` = 1; svar efter rätt ändrar inget (`alreadyCorrect`); fritext kan uppdateras; över gränsen kastar `TooManyAttempts` och sparar inget; `completeStep` två gånger ger en rad; `completeStep(..., byHandler:true)` sätter `by_handler = 1`; `getStudentProgress` returnerar `completedStepIds` och per fråga `{attempts, correct, answer}`; `saveNotes` ersätter; radering av placeringen tar bort allt (cascade). **Review Focus 4:** efter att en fråga har tagits bort ur mallen finns dess rad kvar och påverkar inget (testas i Task 6 via API).
- [ ] **Step 2: Run** `npx vitest run --project worker test/worker/progress.test.ts` – FAIL.
- [ ] **Step 3: Implement** med parametriserad SQL (`INSERT ... ON CONFLICT(placement_id, question_id) DO UPDATE`). `value` lagras som `JSON.stringify(answer)`.
- [ ] **Step 4: Run** – PASS.
- [ ] **Step 5: Commit** `feat: store answers, step completions and notes`.

---

### Task 6: Studentens API (läs + skriv)

**Files:**
- Modify: `src/worker/routes/student.ts`, `src/worker/index.ts` (rubriker finns redan på `/api/student/*`; verifiera att de gäller nya routes), `test/worker/student.test.ts` (skrivs om för nya formen)
- Test: `test/worker/student.test.ts`

**Interfaces:**
- Consumes: Task 3 (live-mall), 4 (`toPublicOnboarding`, `parseAnswer`, `grade`, `computeUnlocked`, `stepIsReady`), 5 (`recordAnswer`, `completeStep`, `getStudentProgress`, `saveNotes`).
- Produces:
  - `resolvePlacementId(db: D1Database, token: string, now: Date): Promise<number | null>` (samma regler som dagens `findPlacementByToken`: okänd/avstängd/utgången → `null`).
  - `buildStudentView(db: D1Database, placementId: number): Promise<StudentViewDto>` – personligt från placeringen, `company` från **live-mallen**, `onboarding` via `toPublicOnboarding(template.onboarding, String(placementId))`, `progress`, `notes`.
  - `GET /api/student/:token` → `StudentViewDto`.
  - `POST /api/student/:token/answers` body `{ questionId: string; answer: unknown }` → `AnswerResult`. `400` vid okänd fråga eller ogiltigt svar (inget sparas, ingen försökstickning); `409` om frågans avsnitt är låst; `429` vid `TooManyAttempts`; `413`/`400` om body > 20 000 tecken.
  - `POST /api/student/:token/steps/:stepId/complete` → `204`; `409` om avsnittet är låst eller inte `stepIsReady`; `404` om okänt `stepId`.
  - `PUT /api/student/:token/notes` body `{ text: string }` → `204`; `400` om > 10 000.
  - Alla fel för ogiltig länk: `404 {"error":"link_invalid"}`, identiskt.

- [ ] **Step 1: Write the failing tests** (namn): `GET returns company data from the live template (a template edit is visible to an existing student)`; `GET never contains correctOptionId, explanation or the order of an order question` (**stringify** hela svaret); `GET response has no studentEmail, id, doneBy` (behåll gamla läckagetestet); `POST answers: wrong choice → correct:false, attempts 1; correct → correct:true with the explanation`; `POST answers on a locked step → 409 and nothing stored` (**Review Focus 1**); `POST answers malformed → 400 and attempts unchanged` (okänd `questionId`, okänt `optionId`, tom text, text > 2000; **Review Focus 2**); `POST answers over MAX_ATTEMPTS → 429`; `complete: 409 until all gradable questions are correct and text answered; 204 then; idempotent; unlocks next step`; `complete of a step without questions → 204`; `a completed step stays completed after its questions are removed from the template` (**Review Focus 4**); `a question that was answered correctly stays correct after its text changes`; `notes: PUT saves, GET returns, > 10000 → 400`; `revoked/unknown/expired token → identical neutral 404 on GET, POST answers, POST complete and PUT notes, and nothing is written` (**Review Focus: writes after revocation**); `student A's token cannot read or write student B's progress` (två placeringar); headers `no-store`, `no-referrer`, `noindex` på alla fyra routes.
- [ ] **Step 2: Run** `npx vitest run --project worker test/worker/student.test.ts` – FAIL.
- [ ] **Step 3: Implement** routes. Hitta frågans avsnitt genom att söka i live-mallen; upplåsningen räknas med `computeUnlocked(flattenStepIds(template.onboarding), new Set(progress.completedStepIds))`. Läs body som text, avvisa > 20 000 innan `JSON.parse`. Svara aldrig med olika kropp för olika länkfel.
- [ ] **Step 4: Run** `npx vitest run --project worker` – hela worker-sviten grön.
- [ ] **Step 5: Commit** `feat: student API with server-side grading, progress and notes`.

---

### Task 7: Handläggarens API för framsteg

**Files:**
- Modify: `src/worker/routes/admin.ts`, `src/worker/db/progress.ts`, `src/shared/types.ts`, `src/worker/db/placements.ts` (lägg `stepsDone`/`stepsTotal` på `PlacementDto`)
- Test: `test/worker/admin-progress.test.ts`

**Interfaces:**
- Produces i `types.ts`: `AdminAnswerRow {questionId; stepId; stepTitle; type: QuestionType; prompt; attempts; correct; firstTryCorrect: boolean | null; answer: Answer | null}`; `AdminOnboardingDto {notes: string; completedStepIds: string[]; byHandlerStepIds: string[]; answers: AdminAnswerRow[]}`; `QuestionStat {questionId; stepTitle; prompt; students: number; firstTryCorrect: number}`; `PlacementDto` får `stepsDone: number; stepsTotal: number` (klara steg räknade mot **nuvarande** mall).
- Produces i `admin.ts`: `GET /api/admin/placements/:id/onboarding` → `AdminOnboardingDto` (404 om placeringen saknas); `POST /api/admin/placements/:id/steps/:stepId/complete` → `204` (skapar rad med `by_handler = 1`; `404` om okänt steg/placering); `GET /api/admin/question-stats` → `QuestionStat[]`.

- [ ] **Step 1: Write the failing tests:** `onboarding endpoint returns answers incl. attempts and first-try flag`; `answers for questions no longer in the template are omitted`; `handler complete unlocks the next step for the student and is marked by_handler`; `404 for unknown step or placement`; `question-stats counts students and first-try correct`; `list placements include stepsDone/stepsTotal`; `all new routes require Access auth (no devEnv → 401)`.
- [ ] **Step 2: Run** – FAIL. **Step 3: Implement** (SQL med `JOIN` mot mallens frågor görs i TypeScript: slå upp frågetext i live-mallen, inte i SQL). **Step 4: Run** `npx vitest run --project worker` – PASS.
- [ ] **Step 5: Commit** `feat: handler API for onboarding progress and overrides`.

---

### Task 8: Klientens API, routing och studentens skal med spalt

**Files:**
- Modify: `src/web/api.ts`, `src/web/App.tsx` (route `/s/:token/:stepId?` ersätter `/s/:token`), `src/web/pages/StudentView.tsx` (blir skalet), ta bort gammalt innehåll som inte längre används, `src/web/pages/StudentView.test.tsx` (skrivs om)
- Create: `src/web/pages/student/StepNav.tsx`, `src/web/pages/student/useOnboarding.ts`
- Test: `src/web/pages/StudentView.test.tsx`, `src/web/pages/student/StepNav.test.tsx`

**Interfaces:**
- Consumes: `StudentViewDto`, `computeUnlocked`, `flattenStepIds` (delad kod).
- Produces i `api.ts`: `postAnswer(token, questionId, answer): Promise<AnswerResult>`, `completeStep(token, stepId): Promise<void>`, `saveNotes(token, text): Promise<void>`; `getStudentView(token)` returnerar nya `StudentViewDto`.
- Produces `useOnboarding(token)` (hook) → `{ state: "loading" | "invalid" | "error" | "ready"; data; retry(): void; applyAnswer(questionId, answer, result): void; markComplete(stepId): void; setNotes(text): void }` – håller servertillstånd och uppdaterar framsteg lokalt efter svar.
- Produces `<StepNav categories, activeId, unlocked, completed, onNavigate, variant>`: `<nav aria-label="Onboarding steps">` med grupper (kategori → avsnitt), `aria-current="step"` på aktuellt, text för tillstånd (`Completed`, `Current`, `Locked`) för skärmläsare, låsta avsnitt är inte länkar (`aria-disabled`, ingen `href`). `variant="sidebar"` (från 1024 px) eller komprimerad rad med knapp `aria-expanded` ("Step 3 of 9 · {title}") som fäller ut samma lista. Alltid öppna: "Your internship", "My notes", "Reference".

- [ ] **Step 1: Write the failing tests:** `StepNav`: renders groups and states as text; `aria-current="step"` only on the active step; locked steps are not links; compact variant toggles `aria-expanded`; "Your internship", "My notes" and "Reference" are links even when steps are locked. `StudentView` (behåll från gamla testet: neutral ogiltig länk-text, retrybart fel, loading-status, `<title>`-regler, skip link, logotyp i `banner`): `opens the first incomplete step when no stepId is in the URL`; `redirects a locked or unknown stepId to the current step and says earlier steps must be finished first` (`role="status"`); `shows the section nav with every category and step`.
- [ ] **Step 2: Run** `npx vitest run --project web` – FAIL.
- [ ] **Step 3: Implement.** Skalet återanvänder `Logos`, `SkipLink`, `Footer`, `useDocumentTitle` (titel `Your onboarding – {company}` / `Link not working – Onboardly`). Layout: `lg:grid lg:grid-cols-[18rem_minmax(0,1fr)]`; under `lg` en komprimerad rad högst upp. Lägg innehållskomponenterna som platshållare i denna task (`<StepView>` etc. kommer i Task 9–10); testerna ovan kräver bara skal, spalt och omdirigering. Uppdatera `e2e/student.spec.ts` först i Task 15.
- [ ] **Step 4: Run** `npx tsc --noEmit -p .` (nu ska hela projektet vara typrent utom komponenter från Task 9–10) och `npx vitest run --project web`.
- [ ] **Step 5: Commit** `feat: guided onboarding shell with step navigation`.

---

### Task 9: Avsnittsvy, flerval och fritext, Retry och Continue

**Files:**
- Create: `src/web/pages/student/StepView.tsx`, `ChoiceQuestionView.tsx`, `TextQuestionView.tsx`
- Modify: `src/web/pages/StudentView.tsx`
- Test: `src/web/pages/student/StepView.test.tsx`

**Interfaces:**
- Consumes: `postAnswer`, `completeStep` (Task 8), `stepIsReady` (Task 4).
- Produces: `<StepView step: PublicStep, progress: StudentProgress, token, onAnswered, onCompleted, nextStepId: string|null>`; frågekomponenterna har props `{ question; progress: QuestionProgress|undefined; token; onResult(result: AnswerResult, answer: Answer): void; disabled }`. Resultat visas i `role="status"` med text `Correct` / `Not quite`, och förklaringen när den finns; fokus flyttas till resultatet. Visar "Try 2 of 3"; efter tredje felet visas rätt svar (`solution`) och förklaring, och frågan är klar. Knappar: **Retry** (endast efter fel och om försök finns kvar; nollställer valet/svaret lokalt, inte servern), **Continue** (`disabled` tills `stepIsReady`; när klar: anropar `completeStep` och navigerar till nästa avsnitt, sista avsnittet → "You're all set"). Avsnittets text i `<p className="whitespace-pre-wrap">`.

- [ ] **Step 1: Write the failing tests:** `shows the step title and text with line breaks kept`; `choice: selecting an option and pressing Check sends the answer and shows "Correct"`; `a wrong choice shows "Not quite" and Retry, and Continue stays disabled`; `Retry lets the student choose again`; `after a correct answer Continue becomes enabled and completes the step`; `text question: Continue is disabled until an answer has been sent`; `the correct answer of a wrong choice is never shown`; `a question that is already correct is shown as answered (from progress) and not editable`; `keyboard only: select with arrow keys, submit with Enter, result announced in a status region`; `text answer with <script> is rendered as text` (**Review Focus 5**); `server error shows an alert and does not change state`.
- [ ] **Step 2: Run** – FAIL. **Step 3: Implement** med beUI `checkbox`/`button` där de passar, annars native `<fieldset><legend>` + `role="radio"`-grupp för flerval. **Step 4: Run** `npx tsc --noEmit -p . && npx vitest run --project web` – PASS.
- [ ] **Step 5: Commit** `feat: step view with choice and text questions, Retry and Continue`.

---

### Task 10: "Your internship", "My notes" och "Reference"

**Files:**
- Create: `src/web/pages/student/InternshipView.tsx`, `NotesView.tsx`, `ReferenceView.tsx`
- Modify: `src/web/pages/StudentView.tsx` (undersidor `internship`, `notes`, `reference` som `stepId`-värden som inte kolliderar med avsnitt-id: använd prefixet `_`, t.ex. `/s/:token/_internship`)
- Test: `src/web/pages/student/InternshipView.test.tsx`, `NotesView.test.tsx`, `ReferenceView.test.tsx`

**Interfaces:**
- Produces: `<InternshipView data: StudentViewDto>` (period, utbildning/skola, handledare + kontakt, plats/schema, första dagen, projekt, mål, "Also agreed", checklistan "Access & equipment" med `Done`/`Pending`-text, dolda tomma delar; säkra länkar via `safeMailto`/`safeTel`); `<NotesView token notes onSaved>` (textarea med synlig etikett, knapp **Save notes**, `role="status"` "Saved"/`role="alert"` vid fel; max 10 000); `<ReferenceView company>` (länkar/dokument via `safeHttpUrl` med `target="_blank" rel="noopener noreferrer"` och "(opens in a new tab)", FAQ via beUI `BouncyAccordion`, ordlista, företagsinfo).

- [ ] **Step 1: Write the failing tests:** per vy – innehåll visas, tomma sektioner döljs, `javascript:`-URL blir aldrig länk, externa länkar har `noopener noreferrer`, `<script>` i text renderas som text (**Review Focus 5**), anteckningar: spara anropar `saveNotes` och bekräftar, fel visas i `alert`, tom text får sparas.
- [ ] **Step 2: Run** – FAIL. **Step 3: Implement** (flytta befintlig logik från gamla `StudentView.tsx`: `Tile`, `Section`, länkhjälpare). **Step 4: Run** `npx tsc --noEmit -p . && npx vitest run --project web` – PASS.
- [ ] **Step 5: Commit** `feat: internship, notes and reference views for the student`.

---

### Task 11: Matchning och sortering (klient)

**Files:**
- Create: `src/web/pages/student/MatchQuestionView.tsx`, `OrderQuestionView.tsx`
- Modify: `src/web/pages/student/StepView.tsx`
- Test: `src/web/pages/student/MatchQuestionView.test.tsx`, `OrderQuestionView.test.tsx`

**Interfaces:**
- Consumes: samma props som Task 9:s frågekomponenter; `PublicQuestion` med `rows`/`choices` resp. `items`.
- Produces: `match`: en rad per `row` med synlig etikett och en `<select>` över `choices` (svaret skickas som `{pairs: Record<rowId, choiceId>}`); `order`: lista med knapparna **Move up**/**Move down** per post (`aria-label` med postens text, första/sista inaktiverade) som skickar `{order: string[]}`; efter fel markeras felaktiga rader/poster med text `Incorrect` (aldrig bara färg) och facit visas inte. Ingen dragfunktion i detta bygge.

- [ ] **Step 1: Write the failing tests:** `match: Check is disabled until every row has a choice`; `match: wrong rows are marked "Incorrect", correct rows "Correct", no answer key is shown`; `order: Move up/down changes the order and announces the new position in a status region`; `order: first item cannot move up, last cannot move down`; `order: submitting sends the ids in the displayed order`; `Retry keeps nothing marked and lets the student change again`; `keyboard only`.
- [ ] **Step 2: Run** – FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run --project web` – PASS.
- [ ] **Step 5: Commit** `feat: match and order questions with accessible controls`.

---

### Task 12: Mallredigerare för onboarding

**Files:**
- Create: `src/web/components/OnboardingEditor.tsx`, `src/web/components/QuestionEditor.tsx`, `src/web/lib/ids.ts` (`newId(): string` – 12 slumpade tecken ur `[a-z0-9]`, via `crypto.getRandomValues`)
- Modify: `src/web/pages/AdminTemplate.tsx`, `src/web/pages/AdminTemplate.test.tsx`
- Test: `src/web/components/OnboardingEditor.test.tsx`

**Interfaces:**
- Consumes: `OnboardingContent`, `validateOnboarding`-reglerna (klientsidans kontroll duplicerar bara det viktigaste: tomma texter, minst 2 alternativ, ett rätt alternativ).
- Produces: `<OnboardingEditor value: OnboardingContent, onChange(next: OnboardingContent): void>`: kategorier och avsnitt (lägga till, ta bort, flytta upp/ned), avsnittstext, frågor per avsnitt med typval. `<QuestionEditor question, onChange, onRemove>` med typ-anpassade fält: `choice` (alternativ, markera rätt med radioknapp, förklaring), `text` (bara frågetext), `match` (par vänster/höger), `order` (poster i rätt ordning, förklaring). Alla knappar har `aria-label` som säger vilket objekt de gäller (t.ex. `Remove question 2 in step 1.1`). Redigeraren ritas som ett avsnitt "Onboarding steps" på mallsidan och sparas med övriga fält av `putTemplate`.

- [ ] **Step 1: Write the failing tests:** lägga till kategori → avsnitt → fråga av varje typ producerar giltig `OnboardingContent` (kör mot `validateOnboarding` importerad från `src/worker/onboardingValidation.ts` är **inte** tillåtet i web-projektet; använd klientens enkla kontroll); `choice`: exakt ett rätt alternativ markerat, att ta bort det rätta alternativet kräver att ett annat väljs (eller visar fel); flytta avsnitt upp/ned ändrar ordningen; `Save template` visar serverns valideringsfel i `role="alert"`; tangentbordsflöde; nya id är unika.
- [ ] **Step 2: Run** – FAIL. **Step 3: Implement.** **Step 4: Run** `npx tsc --noEmit -p . && npx vitest run --project web` – PASS.
- [ ] **Step 5: Commit** `feat: template editor for onboarding steps and questions`.

---

### Task 13: Handläggarens studentvy: framsteg, svar, anteckningar, överstyrning

**Files:**
- Modify: `src/web/api.ts`, `src/web/pages/AdminStudentDetail.tsx`, `src/web/pages/AdminStudents.tsx`, tillhörande tester
- Create: `src/web/pages/admin/OnboardingProgress.tsx`
- Test: `src/web/pages/admin/OnboardingProgress.test.tsx`, uppdaterade `AdminStudents.test.tsx`, `AdminStudentDetail.test.tsx`

**Interfaces:**
- Consumes: `AdminOnboardingDto`, `QuestionStat`, `PlacementDto.stepsDone/stepsTotal` (Task 7).
- Produces i `api.ts`: `getOnboardingProgress(id): Promise<AdminOnboardingDto>`, `completeStepForStudent(id, stepId): Promise<void>`, `getQuestionStats(): Promise<QuestionStat[]>`. `<OnboardingProgress placementId>` visar per avsnitt `Completed`/`Not started` (och `by you` när handläggaren släppt fram), svar per fråga med försök och `Correct on first try`/`Needed N tries`, fritextsvar och studentens anteckningar som text, och knappen **Let them continue** per avsnitt som inte är klart (`aria-label` med avsnittets titel). Studentlistan visar `x of y steps` i stället för checklistans räknare; sorteringen "flest öppna först" använder `stepsTotal - stepsDone`.

- [ ] **Step 1: Write the failing tests:** progress visas per avsnitt; fritextsvar och anteckningar renderas som text (`<script>` blir text, **Review Focus 5**); **Let them continue** anropar API:t och uppdaterar raden; listan visar `x of y steps` och sorterar på öppna avsnitt; tomt läge ("The student has not started yet").
- [ ] **Step 2: Run** – FAIL. **Step 3: Implement.** **Step 4: Run** `npx tsc --noEmit -p . && npx vitest run` – grönt.
- [ ] **Step 5: Commit** `feat: handler view of onboarding progress, answers and notes`.

---

### Task 14: Avveckla fasfälten och förifyll personliga fält

**Files:**
- Modify: `src/shared/types.ts` (ta bort `supervisorInfo`, `preboardingInfo`, `firstWeekInfo`, `ongoingInfo` från `OnboardingInfo`), `src/worker/db/template.ts` (`INFO_COLUMNS`, `infoToValues`, `rowToInfo`), `src/worker/validation.ts`, `src/web/pages/AdminTemplate.tsx` + test, alla fixturer som nämner fälten
- Test: `test/worker/template.test.ts`, `test/worker/placements.test.ts`

**Interfaces:**
- Produces: `OnboardingInfo` utan de fyra fälten (kolumnerna ligger kvar i databasen med sina `DEFAULT ''` och rörs inte); `createPlacement` förifyller fortfarande `contact*`, `locationType`, `address`, `schedule`, `firstDayInfo` från mallen. Personliga fälten på studenten redigeras i `AdminStudentDetail` (befintligt formulär, lägg till fältet **First day** (`firstDayInfo`) och byt etiketten på `studentInfo` till **Also agreed**).

- [ ] **Step 1: Write the failing tests:** `template PUT no longer accepts or returns the four phase fields`; `createPlacement prefills contact, place, address, schedule and first day from the template`; `AdminTemplate no longer shows the four fields`; `AdminStudentDetail edits First day and Also agreed`.
- [ ] **Step 2: Run** – FAIL. **Step 3: Implement** (sök med `grep -rn "supervisorInfo\|preboardingInfo\|firstWeekInfo\|ongoingInfo" src test e2e`; inga träffar får finnas kvar). **Step 4: Run** `npx tsc --noEmit -p . && npx vitest run` – grönt.
- [ ] **Step 5: Commit** `refactor: retire phase text fields in favour of guided steps`.

---

### Task 15: Exempelinnehåll, e2e, README och slutkontroll

**Files:**
- Modify: `seed/dev-chas-academy.sql`, `e2e/student.spec.ts`, `README.md`
- Test: `e2e/student.spec.ts`

**Interfaces:**
- Consumes: allt ovan.
- Produces: seed som skriver `template.onboarding` (en `UPDATE template SET onboarding = '...' WHERE id = 1`) med de **åtta avsnitten i fyra kategorier** från spec:en (engelska exempeltexter, tydliga exempelnamn, alla fyra frågetyper förekommer minst en gång, id enligt `/^[a-z0-9]{1,40}$/`), samt mallvärden för förifyllnad. E2E täcker hela flödet.

- [ ] **Step 1: Write the failing e2e** (ersätter gamla student-tester där de krockar): handläggaren sparar en mall med en kategori, två avsnitt (flerval; fritext + sortering) och skapar en student; studenten öppnar länken i ett rent webbläsarkontext, ser spalten, första avsnittet aktuellt och övriga `Locked`; svarar **fel** → `Not quite` + Retry, Continue inaktiv; Retry → rätt → Continue → andra avsnittet; fritext + sortering → Continue → "You're all set"; omladdning återupptar rätt avsnitt; `/s/:token/<låst id>` omdirigeras med meddelande; **enbart tangentbord** genom ett avsnitt; handläggaren ser svar, anteckningar och `Let them continue`; ogiltig/avstängd länk visar samma neutrala text; inget sidledsscroll vid 390, 820, 1280; axe utan serious/critical på spalt, avsnitt, "Your internship", "My notes", "Reference" och admin-redigeraren; `grep` i nätverkssvaret: `correctOptionId` förekommer aldrig i något svar till studenten.
- [ ] **Step 2: Run** `npx playwright test` – FAIL där flödet saknas. **Step 3:** skriv seed, rätta e2e-hjälpare, README (ny struktur, två lager, tillgänglighet, migrationer lokalt). Kör `npm run db:migrate:local && npm run db:seed:local` och uppdatera demostudentens data lokalt vid behov.
- [ ] **Step 4: Slutkontroll** (alla ska vara gröna, rapportera ärligt vad som kördes): `npx tsc --noEmit -p .`; `npx vitest run`; `npx playwright test`; `npx vite build`; `npm audit --omit=dev`; `git grep -n -I -E "correctOptionId" -- 'src/web'` (får bara förekomma i redigerarens kod/tester, aldrig i studentkomponenter); `git status`; manuell kontroll i webbläsare vid 1440, 820 och 390 px av student (spalt/avsnitt/fel/rätt/Retry/Continue) och handläggare.
- [ ] **Step 5: Commit** `feat: sample onboarding content, e2e and docs for guided onboarding`. Därefter **stanna**: be användaren godkänna merge/PR; gör ingen push, merge eller deploy utan uttryckligt godkännande.

---

## Self-Review

**Spec coverage:** spalt och avsnitt → T8; frågetyper → T4, T9, T11; Retry/Continue/gate → T9, T6; servergranskning + facitskydd → T4, T6; "Your internship"/"My notes"/"Reference" → T10; live-mall → T6; framsteg per student och överstyrning → T5, T6, T7, T13; handläggarens redigerare → T12; avveckla fasfält + förifyllning → T14; migration → T1; seed + docs + e2e → T15; tillgänglighet → T8–T13 och T15 (axe, tangentbord). Spec-punkten "mallen ändras efter att studenten svarat" → T5/T6. Spec-punkten "låst avsnitt → servern avvisar" → T6. Spec-punkten "djuplänk till låst avsnitt" → T8.

**Typkonsekvens:** `Question`, `PublicQuestion`, `Answer`, `AnswerResult`, `QuestionProgress`, `StudentProgress`, `StudentViewDto`, `AdminOnboardingDto`, `QuestionStat` definieras i T1/T7 och används med samma namn i T4–T13. `computeUnlocked`/`flattenStepIds`/`stepIsReady` definieras i T4 (delad fil) och används i T6 och T8–T9. `recordAnswer`/`completeStep`/`getStudentProgress`/`saveNotes` definieras i T5 och används i T6–T7.

**Proportion:** planen är kortare än spec + kod; kodblock saknas medvetet. Varje task slutar i en körbar kontroll.
