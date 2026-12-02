# Onboardly

Onboarding for internship students. A coordinator writes a template (company info, phases,
checklist, FAQ), adds students and sends each one a personal link. The student opens the link, with no login, and
sees their onboarding and the status of their checklist. The UI is in English. The example company in the
development data is Chas Academy.

- **Stack:** one Cloudflare Worker (Hono) that also serves the React app (Vite, Tailwind v4, beUI components),
  Cloudflare D1 with raw SQL, no ORM.
- **Design and decisions:** [docs/superpowers/specs/2026-12-02-lia-onboarding-design.md](docs/superpowers/specs/2026-12-02-lia-onboarding-design.md)
  and the plan in [docs/superpowers/plans/](docs/superpowers/plans/2026-12-02-lia-onboarding.md) (both in Swedish).

> **Status:** nothing is deployed, and no production database exists or has been migrated. Everything below about
> production describes what is still to be done.

## Getting started locally

```bash
npm install
cp .dev.vars.example .dev.vars   # ENVIRONMENT=development + DEV_ACCESS_EMAIL, git-ignored
npm run db:migrate:local         # creates the tables in the local D1
npm run db:seed:local            # optional: Chas Academy as the example company in the template
npm run dev                      # http://localhost:5173
```

- Coordinator pages: `/admin/template` and `/admin/students`. Locally you are let in as `DEV_ACCESS_EMAIL`
  (no Cloudflare Access needed). This works **only** when `ENVIRONMENT=development`; in production the variable
  is ignored.
- The student link is created under **Students**. It is shown only once, when the student is created or after
  **New link**. Only a hash of it is stored. Open the link in another browser window to see the student's view.

## Branding (company logo)

Onboardly serves a single company: the one that receives the interns and adds students to do their internship
with them. In the development data that company is Chas Academy. Its logo is shown in the coordinator navbar and
at the top of the student page.

- The company logo is `public/chas-logo.svg`. To change it, replace the file (SVG or PNG) or point `logoSrc` at
  another file in `public/`. The Onboardly mark is `public/onboardly-logo.svg` (also the favicon).
- The footer credit ("Powered by ENEM" with a link) is `poweredBy` in `src/web/brand.ts`.
- The company name (used as the logo's alt text, and as a text fallback if the image cannot load) is set in
  `src/web/brand.ts`.
- The company's information that students read (about, contact, phases, FAQ) is edited on the **Template** page.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite + the Worker + a local D1 |
| `npm test` | Vitest: Worker/D1 tests (in workerd) and component tests (jsdom) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Production build into `dist/` |
| `npx playwright test` | E2E against its own server on port 5199 with its own database (`.wrangler/e2e-state`) |
| `npm run db:migrate:local` | Apply migrations to the **local** database |
| `npm run db:seed:local` | Put Chas Academy into the local template |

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
src/web/           React: pages/, components/ (components/motion = beUI source), lib/
test/worker/       Vitest in workerd (real D1)
e2e/               Playwright
```

`src/web/components/motion/` and parts of `src/web/lib/` are copied source from [beUI](https://beui.dev),
installed with `npx shadcn@latest add @beui/<component>`. Two small corrections have been made to it: an
incorrectly rewritten import in `select.tsx`, and a few `!` assertions to satisfy `noUncheckedIndexedAccess`.

## Accessibility

The app targets WCAG 2.2 AA. Every page has a skip link, its own page title, visible keyboard focus and text (not only
colour) for every status. External links say that they open in a new tab. The student page has a section menu on small
screens. The E2E suite runs axe on the student and handler pages and checks for horizontal scroll at 390, 820 and
1280 px. Automated checks only cover part of WCAG, so please also try the pages with a keyboard and a screen reader.
