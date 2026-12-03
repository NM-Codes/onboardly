# Onboardly

Onboarding for internship students. A coordinator writes the onboarding once (company info, guided steps with
questions, checklist, FAQ), adds students and emails each one a personal link. The student opens the link, with no login, and
is guided through the onboarding step by step: read a short text, answer a question or two, get told right or
wrong, try again, then continue. The UI is in English. The example company in the development data is Chas Academy.

- **Stack:** one Cloudflare Worker (Hono) that also serves the React app (Vite, Tailwind v4, beUI components),
  Cloudflare D1 with raw SQL, no ORM.
- **Design and decisions:** [docs/superpowers/specs/2026-12-02-lia-onboarding-design.md](docs/superpowers/specs/2026-12-02-lia-onboarding-design.md)
  and the plan in [docs/superpowers/plans/](docs/superpowers/plans/2026-12-02-lia-onboarding.md); the guided onboarding in
  [docs/superpowers/specs/2026-12-03-guided-onboarding-design.md](docs/superpowers/specs/2026-12-03-guided-onboarding-design.md)
  and [its plan](docs/superpowers/plans/2026-12-03-guided-onboarding.md) (all in Swedish).

> **Status:** nothing is deployed, and no production database exists or has been migrated. Everything below about
> production describes what is still to be done.

## Getting started locally

```bash
npm install
cp .dev.vars.example .dev.vars   # ENVIRONMENT=development + DEV_ACCESS_EMAIL, git-ignored
npm run db:migrate:local         # creates the tables in the local D1 (0001–0003)
npm run db:seed:local            # optional: Chas Academy and a sample onboarding in the template
npm run dev                      # http://localhost:5173
```

The seed (`seed/dev-chas-academy.sql`) fills the single template row: company info, links, FAQ, glossary, the values
new students are prefilled with (supervisor, place, schedule, first day), the checklist, and `template.onboarding`
with a sample onboarding of **4 categories and 8 steps** that uses every question type. The same onboarding is in
`seed/onboarding-sample.json`; a test (`test/worker/seed.test.ts`) checks that the two match and that the content passes
the server's validation. The seed never touches students. Run it again at any time to reset the template; it only
ever runs against the **local** database (no `--remote`). All text in it is sample content; replace it under
**Onboarding** and **Company**.

- Coordinator pages start at `/admin` (see [The coordinator view](#the-coordinator-view)). Locally you are let in as
  `DEV_ACCESS_EMAIL` (no Cloudflare Access needed). This works **only** when `ENVIRONMENT=development`; in production
  the variable is ignored.
- The student link is created with **+ Add student**. It is shown only once, when the student is created or after
  **New link**, with **Copy link** and **Email link**. Only a hash of it is stored. Open the link in another browser
  window to see the student's view.

## The coordinator view

Every part has its own address, so there is little scrolling and the browser's Back button and direct links work.
The navbar has **Students ▾**, **Onboarding**, **Company** and **+ Add student** (a menu button below 1024 px).

| Address | What is there |
|---|---|
| `/admin/students` | One card per student: programme, dates, progress ("x of y steps"), link status |
| **Students ▾** (navbar) | Search field and every student with progress; opens the student's page |
| **+ Add student** (navbar) | A dialog: create the student without leaving the page, then the one-time link with **Copy link** and **Email link** |
| `/admin/students/:id/overview` | Current step, status, questions that need a look, quick links |
| `/admin/students/:id/agreement` | Student details and what was agreed: dates, school, project, goals, place, schedule, first day, "Also agreed" |
| `/admin/students/:id/answers` | Every step and question with the result, free-text answers, **Let them continue** |
| `/admin/students/:id/notes` | The student's own notes and the access & equipment checklist |
| `/admin/students/:id/link` | **New link** (with Copy/Email link), **Disable link**, **Delete student** |
| `/admin/onboarding/:stepId` | Categories and steps on the left, one step and its questions on the right |
| `/admin/company/:section` | Tabs: Company, Links, Contact & place, First day, Checklist, FAQ & glossary |

Old addresses redirect: `/admin` → `/admin/students`, `/admin/template` → `/admin/company/company`, and
`/admin/students/:id` → its overview.

**Email link** opens the coordinator's own mail program (a `mailto:` link) with the student's address, the subject
"Your onboarding at …" and the personal link filled in. Onboardly sends no email itself, so the link never passes a
third party. The button is shown only for a well-formed address, and subject and text are encoded so nothing can add
extra recipients.

**Saving:** Onboarding and Company save the whole template with one **Save changes** bar at the bottom of the page.
Leaving a page with unsaved changes (a link, a tab, reload or closing the tab) asks first. The browser's own Back and
Forward buttons do not ask. Two coordinators saving the template at the same time: the last save wins.

## The guided onboarding

Two layers, so the coordinator never writes the same thing twice:

1. **Shared onboarding = the template.** Categories → steps → questions, plus company info, links and documents, FAQ
   and glossary. Every student reads the live template: a change reaches all students at once, also those who have
   started. Answers already given stay; a step that is done stays done.
2. **Personal = on the student.** Dates, school and programme, supervisor, place, schedule, first day, project,
   learning goals, "Also agreed" and the access & equipment checklist (a copy per student, ticked by the coordinator).
   When a student is created, supervisor, place, schedule and first day are prefilled from the template.

**The student** opens `/s/:token` and lands on **Home**: a greeting, **Start onboarding** (or **Continue where you
left off**) and a card per category. Each step has its own address, `/s/:token/:stepId`. The sidebar (a one-line
menu below 1024 px) shows every step as Completed, Current, Not started or Locked. Steps unlock in order and the
server enforces it (answers and Continue for a locked step get `409`). A deep link to a locked or unknown step sends
the student to their current step with "Please finish the earlier steps first." Three pages are always open:
**Your internship** (`/_internship`, the personal part), **My notes** (`/_notes`, the student's own text, which the
coordinator can read) and **Reference** (`/_reference`, company info, links, FAQ, glossary). Step ids therefore may not
start with `_` (or `-`). After the last step the student sees "You're all set".

**Question types:** multiple choice (`choice`, one correct option; true/false is a choice with two options), free
text (`text`, not graded, done once a non-empty answer is saved), matching (`match`, one select per row; each pair has
its own random `rightId`) and ordering (`order`, Move up / Move down, at least 3 items). Nothing needs dragging.

**The 3-try rule:** every graded question is answered on the server against the live template. A wrong answer shows
"Not quite · Try 2 of 3" and **Retry** (matching and ordering say which rows are wrong, never what is right).
After the **3rd wrong try** the correct answer and the explanation are shown, the question counts as done and the
student may continue: it is an onboarding, not an exam, and nobody gets stuck. **Continue** is enabled once every
graded question is correct or has used its 3 tries and every free-text question is answered.

**The answer key never reaches the student's browser:** `GET /api/student/:token` sends choices without
`correctOptionId`, matching with shuffled right-hand texts and no link to the pairs, ordering shuffled (never in the
right order), and no explanations. An explanation is sent once the question is answered correctly; the solution only
once its 3 tries are used up.

**The editor** (**Onboarding**) adds, removes and reorders categories, steps, questions and rows with
buttons. Ids are random and stable. The client checks the content before saving and lists the problems with links to
the fields; the server validates it again (for example: exactly one correct option, at least 2 pairs, at least 3
items, unique ids, size limits) so a student can never get stuck on a broken question.

**Admin progress:** the student cards and the Students menu show "x of y steps". The **Answers** tab shows each step's
status, the result of every question (correct on first try, needed n tries, used all 3 tries, not answered) and
free-text answers; the **Notes** tab shows the student's notes. Everything is shown as plain text. **Let them
continue** (with a confirmation) marks a step as done for a student who is stuck.

**Migration `0003_guided_onboarding.sql`** adds `template.onboarding` (JSON, default `{"categories":[]}`),
`placements.student_notes`, and the tables `step_answers` (answer, tries, when correct, first try correct) and
`step_completions` (one row per finished step, `by_handler = 1` when the coordinator let the student continue). The old
template columns `supervisor_info`, `preboarding_info`, `first_week_info` and `ongoing_info` are left in the database but
no longer used. Apply it locally with `npm run db:migrate:local`; it has **not** been applied to any production database.

## Branding (company logo)

Onboardly serves a single company: the one that receives the interns and adds students to do their internship
with them. In the development data that company is Chas Academy. Its logo is shown in the coordinator navbar and
at the top of the student page.

- The company logo is `public/chas-logo.svg`. To change it, replace the file (SVG or PNG) or point `logoSrc` at
  another file in `public/`. The Onboardly mark is `public/onboardly-logo.svg` (also the favicon).
- The footer credit ("Powered by ENEM" with a link) is `poweredBy` in `src/web/brand.ts`.
- The company name (used as the logo's alt text, and as a text fallback if the image cannot load) is set in
  `src/web/brand.ts`.
- The company's information that students read is edited under **Company** (about, links, contact, FAQ) and the steps
  under **Onboarding**.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite + the Worker + a local D1 |
| `npm test` | Vitest: Worker/D1 tests (in workerd) and component tests (jsdom) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Production build into `dist/` |
| `npx playwright test` | E2E against its own server on port 5199 with its own database (`.wrangler/e2e-state`) |
| `npm run db:migrate:local` | Apply migrations to the **local** database |
| `npm run db:seed:local` | Put Chas Academy and the sample onboarding into the local template |
| `npm run user:create -- <username>` | Create an owner account (or replace its password) in the **local** database; prompts for the password. `--remote` writes to production and requires explicit approval |

First time only: `npx playwright install chromium`. The E2E suite does not touch your dev data and can run while
`npm run dev` is running.

Linting is not configured in this project.

## How security is designed

- Coordinator routes (`/admin/*`, `/api/admin/*`) require a valid Cloudflare Access JWT. The Worker verifies the
  signature, `iss`, `aud` and `exp` itself. If Access is not configured (empty variables), nobody gets in.
- The student link is a random 128-bit token. An unknown, disabled, expired or replaced link gets exactly the
  same response, so the response reveals nothing. A link works until the end date + 7 days (UTC days).
- The student page is sent with `Cache-Control: no-store`, `Referrer-Policy: no-referrer` and
  `X-Robots-Tag: noindex`.
- Free text is always rendered as text, never as HTML. Links must be `http(s)`.
- The student link may write only its own answers and notes. Answers are graded on the server; the answer key and
  explanations are never sent before they are earned (see above). A graded question takes at most 3 tries, and other
  answers are capped per question; all text has size limits. Student writes use no cookie, so they are not open to
  CSRF.

## Setting up Cloudflare Access (production, not done)

1. Create the D1 database and put its real id in `wrangler.jsonc` (currently a placeholder of zeros):
   `npx wrangler d1 create onboardly`.
2. In Cloudflare Zero Trust, go to **Access → Applications → Add an application → Self-hosted**. Add *two*
   paths on the app's domain: `/admin/*` and `/api/admin/*`.
   **`/s/*` and `/api/student/*` must not be behind Access**, otherwise students cannot open their links.
3. Create a policy that allows the coordinators' email addresses.
4. Copy the application's **Application Audience (AUD) Tag** and your team domain (for example
   `your-team.cloudflareaccess.com`, without `https://`) into `vars` in `wrangler.jsonc`:

   ```jsonc
   "vars": {
     "ENVIRONMENT": "production",
     "ACCESS_TEAM_DOMAIN": "your-team.cloudflareaccess.com",
     "ACCESS_AUD": "<the AUD tag>"
   }
   ```

5. Keep `ENVIRONMENT` as `production` and never set `DEV_ACCESS_EMAIL` in production.
6. Only after that: migrate the production database (`wrangler d1 migrations apply onboardly --remote`) and
   deploy. Both need a deliberate decision and neither has been done.

## Structure

```
migrations/        D1 schema (raw SQL)
seed/              example data for local development (Chas Academy)
src/shared/        types shared by the Worker and the web app
src/worker/        Hono: auth (access.ts), token.ts, db/, routes/
src/web/           React: pages/ (student/ = student view, admin/ = coordinator layout, tabs, dialog),
                   components/ (components/motion = beUI source), lib/
test/worker/       Vitest in workerd (real D1)
e2e/               Playwright
```

`src/web/components/motion/` and parts of `src/web/lib/` are copied source from [beUI](https://beui.dev),
installed with `npx shadcn@latest add @beui/<component>`. Two small corrections have been made to it: an
incorrectly rewritten import in `select.tsx`, and a few `!` assertions to satisfy `noUncheckedIndexedAccess`.

## Accessibility

The app targets WCAG 2.2 AA. Every page has a skip link, its own page title, visible keyboard focus and text (not only
colour) for every status. External links say that they open in a new tab. The student page has a section menu on small
screens. Everything in the guided onboarding works with the keyboard alone (the E2E suite goes through a step that
way); the sidebar marks the current step with `aria-current="step"` and says Locked/Completed in text; results are
announced in a status region and focus moves to them. The E2E suite runs axe (no serious or critical violations) on
Home, a step, Your internship, My notes, Reference, the mobile menu, and every coordinator page: the student cards,
the Students menu, the Add student dialog, each student tab, the onboarding editor and each Company tab, and checks for horizontal scroll at 320, 390, 820 and 1280 px. Dialogs keep focus inside, close with Esc and return
focus to the button that opened them; the current navbar item and tab are marked with `aria-current`. Automated checks only cover part of WCAG, so please also try the pages with a keyboard and a screen reader.
