# Onboardly

Onboarding for internship students. A coordinator writes the onboarding once (company info, guided steps with
questions, checklist, FAQ), adds students and sends each one a personal link. The student opens the link, with no login, and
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
cp .dev.vars.example .dev.vars   # ENVIRONMENT=development, git-ignored
npm run db:migrate:local         # creates the tables in the local D1 (0001–0004)
npm run db:seed:local            # optional: Chas Academy, a sample onboarding and the local dev/dev account
npm run dev                      # http://localhost:5173
```

The seed (`seed/dev-chas-academy.sql`) fills workspace 1's template row (and the local dev account): company info, links, FAQ, glossary, the values
new students are prefilled with (supervisor, place, schedule, first day), the checklist, and `template.onboarding`
with a sample onboarding of **4 categories and 8 steps** that uses every question type. The same onboarding is in
`seed/onboarding-sample.json`; a test (`test/worker/seed.test.ts`) checks that the two match and that the content passes
the server's validation. The seed never touches students. Run it again at any time to reset the template; it only
ever runs against the **local** database (no `--remote`). All text in it is sample content; replace it under
**Onboarding** and **Company**.

- Coordinator pages start at `/admin` (see [The coordinator view](#the-coordinator-view)) and need a login: open
  `/login`, or click **Try the demo**. After `npm run db:seed:local` you can log in as `dev` with the password `dev`.
  That account exists **only** in the local database; it is never created in production. Cloudflare Access is no
  longer used, so `DEV_ACCESS_EMAIL` in your `.dev.vars` can be deleted (it is ignored).
- The student link is created with **+ Add student**. It is shown only once, when the student is created or after
  **New link**, with **Copy link** and **Email link**. Email sending is simulated locally (see [Email](#email)). Only a hash of the student link token is stored. Open the link in another browser
  window to see the student's view.

## Login, demo and the owner account

There is no Cloudflare Access any more. Coordinators log in at `/login` with a username and password; students still
use only their personal link. Sessions are server-side (stored hashed in D1) and sent in an `HttpOnly`,
`SameSite=Strict` cookie. Without a session, `/admin/*` redirects to `/login` and `/api/admin/*` answers `401`. After
5 failed logins for the same username or IP within 15 minutes, login is locked for a while (`429`).

**Demo for visitors.** **Try the demo** on `/login` (`POST /api/auth/demo`) gives each visitor a workspace of their
own with the sample company, the sample onboarding and 3 example students (Maja Berg 8/8 steps, Omar Haddad 3/8,
Elin Strand 0/8), so every function can be tried. A banner says "Demo workspace · deleted in 24 h" and has **Log out**
(there is also **Log out** in the navbar). Workspaces are isolated: one visitor never sees another's students, template
or answers. Limits: at most 5 new demos per IP and hour, and at most 300 active demos in total ("The demo is busy, try
again later").

**Open student view** (demo only). On a student's **Overview** and **Link** tabs the demo shows **Open student view**,
which opens that student's page in a new tab. A demo student's link is otherwise shown only once and the owner has no
use for it, so this lets a visitor see what the student sees. The button does not exist for the owner account.

**Cleanup.** A Cron Trigger (`0 * * * *`, hourly, in `wrangler.jsonc`) deletes expired demo workspaces with all their
content (students, answers, links), plus expired sessions and old rows in `login_attempts` and `email_log`. Links to a
deleted demo give the same neutral "link not working" page as any unknown link.

**Owner account.** There is no sign-up. Create the account from your own machine:

```bash
npm run user:create -- <username>            # local database; asks for the password twice (min. 12 characters)
npm run user:create -- <username> --remote   # PRODUCTION database. Needs the owner's explicit approval.
```

The script hashes the password (PBKDF2-SHA-256, same format as the Worker) and writes it with `wrangler d1 execute`;
the password and hash are never printed. Running it again for an existing username replaces the password. Creating
the production account with `--remote` changes the production database and requires the owner's explicit approval;
the production database must already exist and be migrated. The local `dev`/`dev` account is part of
`seed/dev-chas-academy.sql` and must never be created in production.

## Email

When a student is created, or gets **New link**, the Worker tries to email the personal link (fixed subject "Your
onboarding at …", the link and "You don't need an account"; no free text from the coordinator). Sending is best effort:
the link is always shown on screen too, with **Copy link** and **Email link** (which still opens your own mail program).
The response carries `email: { status: "sent" | "not_sent", reason? }`; when it is `not_sent` and the student has an
address, the page says "Email sending is limited in this demo – copy the link instead." Caps: 3 emails per demo
workspace and 50 per day for the whole app.

- **Locally and in tests** nothing is sent: `EMAIL_FROM` is empty (`not_configured`), and the `send_email` binding is
  simulated by wrangler without `remote: true`.
- **To turn it on in production** (all of this needs the owner's approval, see below):
  1. Buy a domain with Cloudflare Registrar (it is added to your account).
  2. Enable **Email Routing** on the domain (Cloudflare dashboard → Compute → Email Service → Email Routing) and
     finish the DNS records it asks for.
  3. Add and verify destination addresses (Email Routing → Destination Addresses). The recipient clicks **Verify
     email address** in the mail Cloudflare sends.
  4. Set `EMAIL_FROM` under `vars` in `wrangler.jsonc` to an address on that domain, for example
     `onboarding@<your-domain>`, and add `allowed_sender_addresses` to the binding so only that sender can be used:
     `"send_email": [{ "name": "EMAIL", "allowed_sender_addresses": ["onboarding@<your-domain>"] }]`.
- **Limits on the Workers Free plan:** outbound Email Sending to arbitrary recipients is not available. Sending to
  **verified destination addresses** works when Email Routing is enabled on the domain, and you can only send from
  the routing domain. Sending to anyone requires **Workers Paid** and onboarding the domain for Email Sending
  (Compute → Email Service → Onboard Domain). Any send error is shown as "not sent" and the app falls back to
  showing the link. (Menu names and plan rules change; check the current Cloudflare docs.)

## Requires approval

Nothing here has been done, and none of it should be done without the owner's explicit approval at that moment:

- Buying the domain (Cloudflare Registrar).
- Enabling Email Sending, setting `EMAIL_FROM` and `allowed_sender_addresses`.
- Creating the production D1 database and putting its real id in `wrangler.jsonc` (now a placeholder of zeros).
- Applying migrations to production (`wrangler d1 migrations apply onboardly --remote`).
- Creating the owner account in production (`npm run user:create -- <username> --remote`).
- Deploying.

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
| `/admin/students/:id/link` | **New link** (with Copy/Email link), **Disable link**, **Delete student**; in the demo also **Open student view** |
| `/admin/onboarding/:stepId` | Categories and steps on the left, one step and its questions on the right |
| `/admin/company/:section` | Tabs: Company, Links, Contact & place, First day, Checklist, FAQ & glossary |

Old addresses redirect: `/admin` → `/admin/students`, `/admin/template` → `/admin/company/company`, and
`/admin/students/:id` → its overview.

**Email link** opens the coordinator's own mail program (a `mailto:` link) with the student's address, the subject
"Your onboarding at …" and the personal link filled in. This is separate from the automatic email described under
[Email](#email). The button is shown only for a well-formed address, and subject and text are encoded so nothing can
add extra recipients.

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
| `npm run user:create -- <username>` | Create an owner account (or replace its password) in the **local** database; prompts for the password. `--remote` writes to production and requires explicit approval (see [Login, demo and the owner account](#login-demo-and-the-owner-account)) |

First time only: `npx playwright install chromium`. The E2E suite does not touch your dev data and can run while
`npm run dev` is running. It seeds its own test-only account (`e2e`, see `playwright.config.ts` and `e2e/helpers.ts`)
and starts 4 demo workspaces; demos are capped at 5 per IP and hour and all E2E requests share one IP, so keep the
total at 5 or fewer.

Linting is not configured in this project.

## How security is designed

- Coordinator routes (`/admin/*`, `/api/admin/*`) require a session (see [Login](#login-demo-and-the-owner-account)):
  no session gives `401` (API) or a redirect to `/login` (pages). Passwords are stored as PBKDF2 hashes, sessions and
  student links only as hashes. Changing requests to `/api/admin/*` and `/api/auth/*` must come from the app's own
  origin, on top of `SameSite=Strict`. Every admin query is filtered on the session's workspace, so another
  workspace's id gives the same `404` as an unknown id.
- The student link is a random 128-bit token. An unknown, disabled, expired or replaced link gets exactly the
  same response, so the response reveals nothing. A link works until the end date + 7 days (UTC days).
- The student page is sent with `Cache-Control: no-store`, `Referrer-Policy: no-referrer` and
  `X-Robots-Tag: noindex`.
- Free text is always rendered as text, never as HTML. Links must be `http(s)`.
- The student link may write only its own answers and notes. Answers are graded on the server; the answer key and
  explanations are never sent before they are earned (see above). A graded question takes at most 3 tries, and other
  answers are capped per question; all text has size limits. Student writes use no cookie, so they are not open to
  CSRF.

## Structure

```
migrations/        D1 schema (raw SQL)
seed/              example data for local development (Chas Academy)
src/shared/        types shared by the Worker and the web app
src/worker/        Hono: auth/ (login, sessions), demo/, email.ts, cleanup.ts, token.ts, db/, routes/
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
