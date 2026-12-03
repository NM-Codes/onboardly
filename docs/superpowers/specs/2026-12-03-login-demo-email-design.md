# Inloggning, demo-sandlådor och mejl – design

Datum: 2026-12-03 · Status: utkast för godkännande

## Syfte och varför
Onboardly ska kunna visas i användarens portfölj. En besökare ska kunna öppna appen, logga in som handläggare och prova **alla funktioner**: lägga till studenter, skriva onboarding, se framsteg, skicka länken. Studenter loggar fortfarande inte in; de använder sin personliga länk. Handläggaren behöver en riktig startsida med användarnamn och lösenord i stället för Cloudflare Access, som besökare inte kan använda.

Användaren vill också att en student som läggs till med en riktig mejladress ska få ett riktigt mejl med sin länk. Användaren har valt Cloudflares **gratisplan**: Cloudflare Email Sending skickar då bara till mottagare som är verifierade i användarens Cloudflare-konto. För andra adresser visas länken på skärmen (som i dag) med en kort förklaring.

## Mål
- Inloggningssida (`/login`) med användarnamn och lösenord för handläggaren; utloggning.
- **"Try the demo"** på inloggningssidan: skapar en egen sandlåda per besökare med exempelinnehåll och exempelstudenter med framsteg, så allt syns direkt. Sandlådan raderas automatiskt efter 24 timmar.
- Användarens eget **riktiga konto** (ägarkonto) med egen arbetsyta som aldrig raderas.
- Ingen ser någon annans data: mall, onboarding, studenter, svar och anteckningar tillhör en arbetsyta.
- När en student skapas eller får ny länk: försök skicka ett riktigt mejl. Lyckas det visas "Email sent to …"; annars visas länken med Copy/Email link och en kort förklaring.
- Allt som finns i appen i dag fungerar som förut inne i en arbetsyta.

## Icke-mål
- Ingen öppen registrering, ingen lösenordsåterställning via mejl, inga roller, ingen 2FA, inga flera handläggare per arbetsyta.
- Inga marknadsmejl; bara transaktionsmejlet med studentlänken.
- Ingen deploy, inga produktionsmigrationer och ingen domän-/DNS-ändring i detta arbete (kräver användarens godkännande separat).

## Anti-mål (misslyckande även om det "fungerar")
- En besökare kan se eller ändra en annan besökares eller ägarens data.
- Appen kan användas för att skicka spam (fri text i mejl, obegränsat antal, valfria avsändare).
- Lösenord eller hemligheter i koden, i git, i loggar eller i svar.
- Utveckling eller tester skickar riktiga mejl av misstag.

## Begränsningar
- Stack som i dag: en Worker (Hono) + D1 med rå SQL + React/Vite. Inga nya beroenden om det inte behövs; WebCrypto för hashning.
- Workers WebCrypto: PBKDF2 med SHA-256, högst 100 000 iterationer.
- Gratisplan för Email Sending: mottagare måste vara verifierade i kontot, annars fel `E_RECIPIENT_NOT_ALLOWED`. Lokalt simuleras sändning (inga riktiga mejl) om inte bindningen har `remote: true`.
- Domänen köps av användaren via Cloudflare Registrar; tills den finns och är aktiverad för Email Sending är mejl avstängt och appen visar länken.
- Migrationer 0001–0003 är redan applicerade lokalt och får inte ändras; ny migration 0004.

## Valda angreppssätt (användaren valde de rekommenderade)
- **Inloggning:** egen inloggning med användarnamn/lösenord och serversessioner i D1 (vald). Alternativ: behålla Cloudflare Access (fungerar inte för besökare), extern tjänst som Clerk/Auth0 (nytt beroende, mindre att visa i portföljen).
- **Isolering:** sandlåda per besökare (B, vald) framför ett gemensamt demokonto (alla ser varandras data) eller öppen registrering (mer att missbruka).
- **Datamodell:** kolumnen `workspace_id` på mall och studenter i samma D1 (vald); en databas per besökare går inte att skapa i farten.
- **Mejl:** Cloudflare Email Sending via `send_email`-bindning (vald) framför Resend m.fl. (API-nyckel att lagra). Gratisplan (användarens val).

## Design

### Datamodell (migration `0004_workspaces_auth.sql`)
- `workspaces(id, kind 'owner'|'demo', name, created_at, expires_at NULL)`. Befintlig data flyttas till arbetsyta 1 (`kind='owner'`).
- `template` får `workspace_id` (en mall per arbetsyta, unik). Den befintliga raden blir arbetsyta 1:s mall.
- `placements` får `workspace_id NOT NULL` (befintliga rader → 1) med index; `ON DELETE CASCADE` så att en raderad arbetsyta tar med studenter, checklistor, svar och avslut.
- `users(id, username UNIQUE, password_hash, workspace_id, created_at)`. Lösenord lagras som `pbkdf2-sha256$<iterationer>$<salt>$<hash>`.
- `sessions(id_hash PRIMARY KEY, workspace_id, user_id NULL, created_at, expires_at)`. Sessionsid = 32 slumpbytes; bara SHA-256-hashen lagras (samma mönster som studentlänken). `user_id` är NULL för demosessioner.
- `login_attempts` (för spärr vid upprepade fel) och `email_log(workspace_id, sent_at, ok)` (för mejltak). Exakt form överlåts åt byggaren.
- SQLite kan inte lägga till foreign key med `ALTER TABLE`; byggaren väljer mellan att bygga om tabellerna (create-copy-drop-rename i migrationen) eller att radera beroende rader i kod. Det viktiga är att radering av en arbetsyta tar bort allt dess innehåll och testas.

### Inloggning och sessioner
- `POST /api/auth/login {username, password}` → sätter cookie, svarar med `{ workspace: { kind, expiresAt } }`. Fel ger alltid samma `401 {"error":"invalid_login"}` (avslöjar inte om användarnamnet finns). Jämförelse i konstant tid.
- Spärr: efter 5 misslyckade försök för samma användarnamn eller IP inom 15 minuter → `429` i 15 minuter.
- `POST /api/auth/logout` raderar sessionen och cookien. `GET /api/auth/me` → inloggad arbetsyta eller `401`.
- Cookie: `HttpOnly; Secure; SameSite=Strict; Path=/`, namn `session` (eller `__Host-session` om det fungerar lokalt på `http://localhost`; byggarens val, testas). Livslängd: ägare 7 dagar, demo till arbetsytans `expires_at`.
- CSRF: utöver `SameSite=Strict` kontrollerar Worker `Origin` (måste vara appens egen) på alla ändrande `/api/admin/*`- och `/api/auth/*`-anrop.
- Middleware ersätter Cloudflare Access på `/api/admin/*` och `/admin/*`: ingen giltig session → `401` för API, omdirigering till `/login` för sidor. `access.ts` och `DEV_ACCESS_EMAIL` tas bort; `ACCESS_*`-variablerna tas bort ur `wrangler.jsonc` och README.
- Alla admin-frågor i databasen filtreras på sessionens `workspace_id`. Ett id från en annan arbetsyta ger samma `404` som ett okänt id.
- Ägarkontot skapas med ett lokalt skript (`npm run user:create -- <användarnamn>`), som frågar efter lösenordet utan att visa det och skriver hashen via `wrangler d1 execute --local`. Mot produktion körs det bara med `--remote` efter användarens uttryckliga godkännande. Ingen öppen registrering. Lokal seed kan skapa ett utvecklingskonto `dev`/`dev` **endast** i den lokala databasen.

### Demo-sandlåda
- Inloggningssidan har **"Try the demo"** (`POST /api/auth/demo`). Servern skapar en arbetsyta `kind='demo'` med `expires_at = nu + 24 h`, kopierar exempelmallen (företag, länkar, FAQ, ordlista, checklista och onboardingen med 4 kategorier och 8 avsnitt från `seed/onboarding-sample.json`) och skapar 3 exempelstudenter med olika framsteg (en klar med några svar inklusive fritext och "Used all 3 tries", en halvvägs, en som inte börjat) plus en anteckning, så att Answers, Notes och Overview har innehåll direkt. Exempelstudenterna har `example.com`-adresser.
- Begränsningar: högst 5 nya demos per IP och timme, högst 300 aktiva demos totalt (då visas "The demo is busy, try again later").
- En banner i handläggarvyn: "Demo workspace · deleted in 23 h · Log out".
- **Städning:** en Cron Trigger (varje timme) raderar demoarbetsytor där `expires_at` passerat, med allt innehåll, samt utgångna sessioner och gamla rader i `login_attempts`/`email_log`. Studentlänkar i en raderad demo ger samma neutrala "link not working".
- Exempelinnehållet ska finnas på ett ställe (en modul som både seed, demo och test använder) så att det inte finns i tre kopior.

### Studentlänk och studentsidan
- Oförändrad för studenten. Servern hittar placeringen via tokenhash som i dag och läser **den arbetsytans** mall (inte längre "mallen med id 1").

### Mejl
- Bindning i `wrangler.jsonc`: `"send_email": [{ "name": "EMAIL", "allowed_sender_addresses": ["<EMAIL_FROM>"] }]` och variabeln `EMAIL_FROM` (t.ex. `onboarding@<domän>`). Domänen fylls i när användaren köpt den; tills dess är `EMAIL_FROM` tom och ingen sändning görs.
- När en student skapas eller får **New link** försöker servern skicka om `EMAIL_FROM` finns, adressen ser giltig ut och taket inte är nått. Svaret till klienten innehåller länken (som i dag) och `email: { status: "sent" | "not_sent", reason? }`.
- Mejlet är fast: ämne "Your onboarding at <företagsnamn>", hälsning med förnamn, länken, "You don't need an account", avsändarnamn Onboardly. Både `text` och `html`. Ingen fri text från handläggaren. Företagsnamn och förnamn escapas i HTML och begränsas i längd.
- Tak: högst 3 försök per demoarbetsyta, högst 50 per dygn för hela appen; ägarkontot räknas bara mot dygnstaket.
- Gratisplanens svar `E_RECIPIENT_NOT_ALLOWED` (och alla andra fel) → `not_sent`; klienten visar länken med Copy link och Email link och texten "Email sending is limited in this demo – copy the link instead." Lyckad sändning → "Email sent to maja@…" och länken visas ändå (engångsvisning som i dag).
- Lokalt och i tester simuleras sändningen (bindningen utan `remote`), så inga riktiga mejl skickas. Tester använder en fejkad bindning.
- Mottagare som användaren vill ska få riktiga mejl (t.ex. den egna adressen) verifieras av användaren i Cloudflare-dashboarden; README beskriver hur.

### Klient
- `/login`: logotyper, rubrik, användarnamn, lösenord, **Log in**, avdelare, **Try the demo** med en rad om att demon raderas efter 24 timmar. Felmeddelanden i `role="alert"`. Samma färger som resten.
- Handläggarvyn: utloggningsknapp i navbaren; demobanner med återstående tid. `401` från API → tillbaka till `/login` med meddelandet "Your session has ended".
- Studentvyn oförändrad.

### Tillgänglighet och säkerhet
- WCAG 2.2 AA som resten: etiketter, fokus, felmeddelanden kopplade till fält, `autocomplete="username"`/`"current-password"`.
- Inga hemligheter i repo. Lösenord loggas aldrig. Sessioner och studentlänkar lagras bara som hash.

## Tester (TDD)
- Worker: hashning och verifiering; inloggning rätt/fel/spärr; sessionsutgång; utloggning; Origin-kontroll; att varje admin-route kräver session; **isolering** (arbetsyta A kan inte läsa, ändra eller radera B:s studenter, mall eller svar – testas route för route); demo skapas med innehåll och tak; städning raderar allt för utgångna demos och inget annat; mejl: skickas med rätt fält, tak, fel → `not_sent`, ingen sändning utan `EMAIL_FROM`; studentlänk läser rätt arbetsytas mall.
- Webb: inloggningssidan, demoknappen, banner, utloggning, 401 → login, mejlstatus i Add student och New link.
- E2E: logga in med testkonto; "Try the demo" och se exempelstudenterna; två demos ser inte varandras data; studentflödet som i dag; axe på `/login`.

## Mina beslut efter granskningen (Claudes val, kan ändras)
1. **IP** tas från `CF-Connecting-IP` (appen körs direkt på Workers); lokalt och i test används ett fast reservvärde. Spärren räknar **IP** (5 fel/15 min) och dessutom **användarnamn + IP** – inte användarnamn ensamt – så att ingen kan låsa ute ägaren genom att gissa fel på hens användarnamn.
2. **Arbetsyta 1** skapas alltid av migration 0004 (`kind='owner'`), även om det inte finns någon mallrad; då skapas en tom mall för den. Befintlig lokal data blir ägarens. `user:create` kopplar kontot till arbetsyta 1 (finns redan ett konto ersätts lösenordet efter bekräftelse).
3. **`/login`** serveras som SPA-route; `/admin/*` kontrolleras i Worker innan SPA-skalet skickas (redan `run_worker_first`). Är man redan inloggad skickar `/login` en vidare till `/admin/students`.
4. **Exempelstudenterna** får riktiga tokens (bara hashen lagras), så deras länkar är aldrig synliga. Vill besökaren se studentvyn trycker hen **New link** på studentens Link-flik eller skapar en egen student – länken visas då en gång och kan öppnas. Inloggningssidan och demobannern säger det kort ("Tip: add a student and open their link to see the student view").
5. **Mejltak:** varje sändningsförsök räknas, även misslyckade. Dygnstaket är rullande 24 timmar. Klienten får `reason`: `"not_configured"`, `"limit_reached"` eller `"not_allowed"` (gratisplanen/övriga fel), så texten kan skilja: "Email sending is limited in this demo – copy the link instead." resp. "Email limit reached for this demo – copy the link instead."
6. **Cron Trigger** (`triggers.crons`, varje timme) och en `scheduled`-handler läggs till. Dessutom avvisas en session vars arbetsyta har gått ut redan vid anropet, oavsett om städningen hunnit köra.
7. **Mejlbindningen** läggs in i `wrangler.jsonc` men utan `allowed_sender_addresses` tills domänen finns (avsändaren kontrolleras i kod mot `EMAIL_FROM`). Om bindningen stör `vite dev`/testerna utan domän kommenteras den bort och README säger hur den slås på.

## Överlåtet åt byggaren
- Exakt form på `login_attempts` och `email_log`, cookienamn, hur tabellerna byggs om i migrationen, exakt Cron-schema, hur exempelstudenternas svar genereras (via samma rättningskod som riktiga svar), struktur för auth-modulerna.

## Kvar som kräver användarens godkännande (görs inte här)
- Köpa domän, aktivera Email Sending för den, verifiera mottagaradresser.
- Skapa ägarkontot i produktion, migrera produktionsdatabasen, deploya.
