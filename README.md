# Onboardly

Onboarding for internship students. A coordinator writes the onboarding once, adds a student and sends them a
personal link. The student opens the link (no account needed) and is guided step by step: read a short text, answer
a question, get feedback, continue.

**Live:** https://onboardly.enem-dev.workers.dev — click **Try the demo** to get your own sandbox.

Built with one Cloudflare Worker (Hono) that serves a React app (Vite, Tailwind v4), a Cloudflare D1 database with
raw SQL, and Cloudflare Cron for cleanup. The UI is in English. The example company is Chas Academy.

---

## How it works

### 1. The coordinator logs in

`/login` → username and password → **Students**, **Onboarding**, **Company**.

- **Onboarding** – categories, steps and questions (multiple choice, free text, matching, ordering).
- **Company** – about the company, links, contact, first day, checklist, FAQ and glossary.
- **+ Add student** – name, dates, email. The student's personal link is shown **once**, with **Copy link** and
  **Email link**. If email is set up, the link is also emailed automatically.
- **A student's page** – tabs for Overview, Agreement, Answers, Notes & checklist and Link
  (**New link**, **Disable link**, **Delete student**).

### 2. The student follows the link

`/s/<token>` → **Home** with progress → one step at a time.

- Steps unlock in order. Each graded question gets **3 tries**; after the third wrong try the right answer and an
  explanation are shown and the student may continue. It is an onboarding, not an exam.
- Always open: **Your internship** (dates, supervisor, place), **My notes** and **Reference** (company info, FAQ).
- Answers are graded on the server, so the answer key never reaches the browser.

### 3. Visitors try the demo

**Try the demo** on `/login` creates a private workspace for that visitor, deleted after **24 hours**:

| Example student | Progress |
|---|---|
| Maja Berg | 8 of 8 steps (one question used all 3 tries) |
| Omar Haddad | 3 of 8 steps, with a note |
| Elin Strand | not started |

Everything can be tried. **Open student view** (demo only) opens a student's page in a new tab, so you see both
sides. Two visitors never see each other's data. Limits: 5 new demos per IP per hour, 300 active demos.

### Behind the scenes

- **Workspaces** – all data belongs to a workspace: the owner's (workspace 1) or one per demo. Every admin query is
  filtered by the logged-in workspace.
- **Sessions** – a random id in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie; only its hash is stored.
  5 failed logins in 15 minutes locks login for a while.
- **Student links** – a random token; only its hash is stored. **New link** makes the old one stop working.
- **Email** – best effort with a fixed text. If it can't be sent, the app says so and shows the link instead.
  Max 3 emails per demo and 50 per day in total.
- **Cleanup** – every hour a Cron job deletes expired demos, old sessions and old log rows. The owner's data is never
  touched.

---

## Run it locally

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate:local          # create the tables
npm run db:seed:local             # optional: Chas Academy and a sample onboarding
npm run user:create -- admin      # create your login (asks for a password, min. 12 characters)
npm run dev                       # http://localhost:5173
```

Log in at http://localhost:5173/login, or click **Try the demo**. Locally no email is sent; the link is shown on
screen.

## Accounts

There is no sign-up. Accounts are created from your own machine:

```bash
npm run user:create -- <username>            # local database
npm run user:create -- <username> --remote   # production database (asks you to type "yes")
```

Running it again for an existing username replaces the password. The password is never printed or stored, only a hash.

## Deploy to Cloudflare

First time:

```bash
npx wrangler login                                   # approve in the browser
npx wrangler d1 create onboardly                     # put the printed database_id in wrangler.jsonc
npx wrangler d1 migrations apply onboardly --remote  # create the tables in production
npm run build && npx wrangler deploy                 # prints the https://….workers.dev address
npm run user:create -- <username> --remote           # your production login
```

Later updates: `npm run build && npx wrangler deploy`, plus `npx wrangler d1 migrations apply onboardly --remote`
when there is a new file in `migrations/`.

## Turn on email (optional)

On the Workers Free plan email only reaches **verified** addresses:

1. Buy a domain with Cloudflare Registrar.
2. Enable **Email Routing** on it (dashboard → Compute → Email Service → Email Routing).
3. Add and verify the addresses that should receive mail (Email Routing → Destination Addresses).
4. In `wrangler.jsonc` set `EMAIL_FROM` to an address on the domain, e.g. `onboarding@your-domain`, and add
   `"allowed_sender_addresses": ["onboarding@your-domain"]` to the `send_email` binding. Deploy again.

Sending to anyone requires Workers Paid and onboarding the domain for Email Sending. Menu names change, so check the
current Cloudflare docs.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | App, Worker and local database on http://localhost:5173 |
| `npm test` | All unit tests (Worker in workerd, React in jsdom) |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production build |
| `npx playwright test` | End-to-end tests in a browser (own server on port 5199, own database) |
| `npm run db:migrate:local` | Apply migrations to the local database |
| `npm run db:seed:local` | Fill the local template with Chas Academy and the sample onboarding |
| `npm run user:create -- <name>` | Create an account or change its password (`--remote` = production) |

First time for E2E: `npx playwright install chromium`. The E2E tests use their own test account and database and
can run while `npm run dev` is running.

## Project structure

```
migrations/     database schema (SQL)
seed/           sample data for local development
scripts/        create-user.mjs (accounts)
src/worker/     Hono: routes/, auth/ (login, sessions), demo/, db/, email.ts, cleanup.ts
src/web/        React: pages/ (Login, admin/, student/), components/, lib/
src/shared/     types shared by Worker and web
test/worker/    Worker tests against a real D1
e2e/            Playwright tests
docs/           design specs and plans (Swedish)
```

Branding: the company logo is `public/chas-logo.svg` and the company name and "Powered by" credit are in
`src/web/brand.ts`.

## Security and accessibility

- Passwords (PBKDF2), sessions and student links are stored only as hashes.
- Changing requests must come from the app's own origin; workspaces are isolated, and another workspace's id gives
  the same `404` as an unknown one.
- The student page is sent with `no-store`, `no-referrer` and `noindex`; user text is never rendered as HTML.
- Targets WCAG 2.2 AA: keyboard navigation, visible focus, skip links, labelled fields, and axe checks in the E2E
  tests at widths from 320 px.

More detail on the design and decisions is in [docs/superpowers/specs/](docs/superpowers/specs/).
