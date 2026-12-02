# Guidad onboarding – designdokument

Datum: 2026-12-03 · Status: utkast, väntar på godkännande · Bygger vidare på `2026-12-02-lia-onboarding-design.md`

## Syfte (varför)

I dag är studentens sida en lång läsvy. Studenten kan inte göra något själv, och handläggaren får aldrig veta om informationen har tagits in. Studenten ska i stället guidas genom onboardingen avsnitt för avsnitt: läsa en kort text, svara på en eller ett par frågor om just den texten, få veta om svaret var rätt eller fel, försöka igen vid fel och först därefter gå vidare. Hela vägen syns i en spalt till vänster, så att studenten alltid ser var hen är.

Det är **en onboarding, inte en kurs**: fakta om företaget, arbetssätt, verktyg, säkerhet och studentens egna mål. Ingen video, inga betyg, inga intyg.

Två krav från användaren styr hela designen:

1. **Den gemensamma onboardingen är samma för alla studenter**, oavsett student och program, och ska vara återanvändbar. Handläggaren skriver den en gång.
2. **Det personliga** (studentens praktik och det handläggaren kommit överens om med studenten) skrivs per student av handläggaren. Studenten ska också ha eget utrymme att skriva vad hen vill. Så slipper handläggaren göra dubbelarbete.

## Roller

- **Handläggare** – loggar in (Cloudflare Access). Skriver den gemensamma onboardingen i mallen, fyller i det personliga per student, ser studentens framsteg, svar och anteckningar.
- **Student** – ingen inloggning, personlig länk med token. **Nytt: studentlänken får skrivrätt**, men bara för studentens egna svar och anteckningar.

## Mål

- Studentsidan blir en guidad gång: spalt till vänster, innehåll till höger, i ordning.
- Varje avsnitt har text och noll eller flera frågor. Svaret rättas på servern. Fel svar ger **Retry**. Varje rättbar fråga har **högst 3 försök** (onboarding, inget prov): efter tredje felet visas rätt svar och förklaring, frågan räknas som klar och studenten får gå vidare. **Continue** aktiveras när alla rättbara frågor i avsnittet är rätt eller har använt sina 3 försök, och alla fritextfrågor är besvarade.
- Studentens framsteg sparas. När studenten öppnar länken igen fortsätter hen där hen slutade.
- "Din praktik" (personligt) och studentens egna anteckningar finns som egna avsnitt.
- Handläggaren ser per student: framsteg, fritextsvar, anteckningar och vilka frågor som gick fel, samt kan hjälpa en student förbi ett avsnitt.
- Mallens innehåll kan återanvändas för alla studenter: ändras det en gång ser alla det.

## Icke-mål

- Video, filuppladdning, betyg/poäng, intyg, certifikat.
- Flera språk, mejlutskick, studentkonton.
- Versionshantering av mallen.
- Drag-and-drop som enda sätt att svara (se Frågetyper; drag kan läggas ovanpå senare).
- Egna analysdashboards. Bara det enkla som beskrivs under Handläggarens vy.

## Antimål (skulle vara misslyckande även om det "fungerar")

- Att **det rätta svaret når studentens webbläsare** innan studenten har svarat rätt (nätverksfliken får inte avslöja facit).
- Att studentens länk kan läsa eller skriva en annan students data.
- Att text som en student skriver kan köra som kod hos handläggaren (XSS). All fritext renderas som text.
- Att en student blir **fast** i onboardingen, till exempel för att en fråga i mallen saknar giltigt rätt svar. Sådana frågor ska inte kunna sparas, och handläggaren kan alltid släppa fram en student.
- Att en ändring i mallen raderar eller ogiltigförklarar svar som en student redan lämnat.
- Att handläggarsidor blir nåbara utan inloggning (oförändrat sedan tidigare).

## Struktur på studentsidan

Spalt till vänster (på mobil: en komprimerad rad högst upp, "Step 3 of 9 · About the programme", som fälls ut till samma lista):

```
Your internship            ← personligt, alltid öppet
─────────────────────
1 Welcome & company
   ✔ 1.1 Who are we?
   ● 1.2 Team & roles
2 Everyday & culture
   ○ 2.1 Communication & meetings   (låst)
   ○ 2.2 Practical, office/remote
3 Tools, security & ways of working
   ○ 3.1 Our digital tools
   ○ 3.2 Confidentiality, GDPR & security
4 Your internship & goals
   ○ 4.1 School requirements & learning goals
─────────────────────
My notes                    ← studentens eget utrymme, alltid öppet
Reference                   ← länkar/dokument, FAQ, ordlista (läsbara hela tiden)
```

- Tillstånd: ✔ klart, ● aktuellt, ○ kvar, 🔒 låst. Tillståndet anges alltid även som text för skärmläsare, och aktuellt avsnitt har `aria-current="step"`.
- Avsnitten låses upp i ordning, och **servern upprätthåller det**: svar och `complete` för ett låst avsnitt avvisas (409). Innehållet i låsta avsnitt skickas ändå med i `GET` (det är inte hemligt, och frågorna har inget facit); låsningen är en ordning, inte sekretess. "Your internship", "My notes" och "Reference" är alltid öppna.
- Huvudytan visar avsnittets text, sedan dess frågor, sedan knapparna **Retry** (efter fel svar) och **Continue** (aktiv först när allt i avsnittet är klart). Sista avsnittet avslutas med en kort "You're all set"-vy.
- Varje avsnitt har en egen adress (`/s/:token/:stepId`) så att man kan återvända och dela med handläggaren vid frågor.
- Responsivt: desktop först. Spalt + innehåll från 1024 px; under det staplas de och spalten blir den komprimerade raden.

## Frågetyper

Alla frågor har id, fråga (`prompt`) och, för rättbara typer, en valfri förklaring som visas efter svaret.

| Typ | Studenten gör | Rättas | Notering |
|---|---|---|---|
| `choice` (flerval, ett rätt) | väljer ett alternativ | ja | Sant/falskt är `choice` med två alternativ. |
| `text` (fritext) | skriver ett svar | nej | Räknas som klar när svaret skickats in och inte är tomt. Visas för handläggaren. |
| `match` (para ihop) | väljer rätt svar i en lista för varje rad | ja | Vid fel markeras **vilka rader** som är fel, utan att visa rätt svar. |
| `order` (sortera) | flyttar poster upp/ned till rätt ordning | ja | Vid fel markeras vilka poster som ligger fel, utan facit. |

- **Drag-and-drop** ingår inte i första bygget. WCAG 2.5.7 kräver ändå ett sätt som inte kräver drag, och det sättet (lista/knappar) är själva funktionen. Drag kan läggas ovanpå senare utan att ändra data.
- Antal frågor per avsnitt är inte begränsat. Ett avsnitt utan frågor är klart när studenten klickat Continue.
- Retry rensar svaret och låter studenten försöka igen, högst 3 försök per fråga. Efter tredje felet visas rätt svar + förklaring och Continue blir tillgänglig.

## Datamodell

**Två lager** (användarens modell):

1. **Gemensam onboarding = mallen, läses direkt av alla studenter** (kopieras inte). Innehåller kategorier, avsnitt, text och frågor, samt det gemensamma som redan finns: företagsnamn och -info, webbplats, länkar/dokument, FAQ och ordlista.
2. **Personligt = på studenten.** Fält som redan finns och återanvänds:

| Fält | Visas under "Your internship" som |
|---|---|
| startDate, endDate, school, programme | Internship period, Education |
| contactName/-Email/-Phone | Main supervisor (hur man når hen) |
| locationType, address, schedule | Place, Schedule |
| firstDayInfo | First day (när, var, vad man tar med) |
| project, learningGoals | Agreed project, Learning goals |
| studentInfo | Övrigt som handläggaren kommit överens om med studenten (etikett ändras till "Also agreed") |
| checklist (åtkomst/utrustning) | Access & equipment (handläggaren bockar av, studenten ser status) |

När en student skapas **förifylls** handledare, plats, adress, schema och första-dagen-text från mallens värden, så handläggaren bara behöver ändra det som avviker.

Fält som blir oanvända på studenten och i studentvyn: `supervisor_info`, `preboarding_info`, `first_week_info`, `ongoing_info`. Kolumnerna **tas inte bort** i den här migrationen (säkert, ingen data förloras); koden slutar läsa dem.

**Ny migration `0003` (bara lokalt):**

- `template.onboarding TEXT NOT NULL DEFAULT '{"categories":[]}'` – JSON:
  ```
  { "categories": [ { "id", "title", "steps": [ { "id", "title", "body", "questions": [Question] } ] } ] }
  ```
  `Question` är en av `choice | text | match | order` (se ovan). Alla id är stabila slumpade strängar som skapas i redigeraren.
- `placements.student_notes TEXT NOT NULL DEFAULT ''`
- `step_answers(placement_id, question_id, value TEXT, attempts INTEGER, correct_at TEXT NULL, updated_at TEXT, PRIMARY KEY (placement_id, question_id))` med `ON DELETE CASCADE` mot `placements`.
- `step_completions(placement_id, step_id, completed_at, by_handler INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (placement_id, step_id))` – ett avsnitt är klart först när det finns en rad här. Raden skapas när studenten trycker Continue (servern kontrollerar då att alla rättbara frågor är rätt och alla fritextfrågor besvarade; avsnitt utan frågor är alltid redo), eller av handläggaren (`by_handler = 1`) för att släppa fram en student. Detta gör att avsnitt utan frågor också får ett sparat tillstånd.
- `step_answers` får kolumnen `first_try_correct INTEGER` (sätts vid första försöket) så att "rätt på första försöket" kan redovisas exakt.

**Mallen läses live.** Konsekvens som användaren godkänt: ändrar handläggaren en fråga eller ett rätt svar gäller det från och med nu. Svar som redan registrerats som rätt förblir rätt. Detta ersätter det tidigare antimålet "mallen ändras aldrig i smyg för pågående studenter" för onboardingen och det gemensamma. **Checklistan över åtkomst/utrustning är kvar som kopia per student** och påverkas inte av mallen.

## API

Student (token i sökvägen, samma neutrala `404 {"error":"link_invalid"}` som idag för okänd/avstängd/utgången/ersatt länk, även vid skrivning):

- `GET /api/student/:token` – returnerar personligt, gemensamt innehåll och framsteg. **Frågor skickas utan facit**: `choice` utan `correctOptionId`; `match` med högersidorna blandade och utan koppling; `order` med posterna i blandad ordning; inga förklaringar innan svar.
- `POST /api/student/:token/answers` `{ questionId, answer }` – rättar på servern mot den levande mallen, sparar försök och svar, returnerar `AnswerResult { correct, wrong: [radId], explanation, attempts, attemptsLeft, solution }` (`explanation` och `solution` bara när svaret är rätt respektive när 3 försök är förbrukade; annars `""`/`null`). Fritext returnerar `correct: true`. Fjärde försöket på en fråga med 3 förbrukade försök → `409`.
- `POST /api/student/:token/steps/:stepId/complete` – studenten trycker Continue; servern kontrollerar villkoren och skapar `step_completions`-raden.
- `PUT /api/student/:token/notes` `{ text }` – sparar studentens anteckningar.
- Alla svar har `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex` (som idag). Storleksgränser på all text. Begränsning av antal svar per fråga och tid (se "Överlåtet åt byggaren").

Handläggare (Cloudflare Access, som idag):

- `PUT /api/admin/template` utökas med `onboarding`. Valideringen avvisar bland annat `choice` utan exakt ett rätt alternativ, `match`/`order` med färre än två poster, tomma texter, dubblerade id och för stora dokument, så att en student inte kan bli fast.
- `GET /api/admin/placements/:id` utökas med studentens svar, anteckningar, försök och framsteg. Handläggarens översikt får även "första försöket rätt/fel" per fråga över alla studenter.
- `POST /api/admin/placements/:id/steps/:stepId/complete` – släpp fram en student förbi ett avsnitt (skapar en `step_completions`-rad med `by_handler = 1`).

Ingen cookie används av studentens skrivningar, så de utsätts inte för CSRF.

## Handläggarens vy

- **Mallredigeraren** får ett avsnitt för onboardingen: kategorier och avsnitt (lägga till, ta bort, ändra ordning), text per avsnitt och frågor per avsnitt med typ-anpassade fält (rätt alternativ markeras, par och ordning anges). Det redigerade valideras i klienten och servern.
- **Studentens sida** visar framsteg per avsnitt, fritextsvar, studentens anteckningar, antal försök per fråga och en knapp "Let them continue" per avsnitt (`complete` med `by_handler = 1`).
- **Studentlistan** visar framsteg som "x of y sections".
- All studenttext visas som text, aldrig som HTML.

## Exempelinnehåll (seed, lokalt)

Åtta avsnitt i fyra kategorier, skrivna på engelska (appen är engelsk), utifrån användarens förslag:

1. **Welcome & company**: 1.1 Who are we? (flerval + fritext), 1.2 Team & roles (två flerval).
2. **Everyday & culture**: 2.1 Communication & meetings (flerval + fritext, matchning situation→kanal), 2.2 Practical, office/remote (flerval + fritext).
3. **Tools, security & ways of working**: 3.1 Our digital tools (flerval + fritext, matchning uppgift→verktyg), 3.2 Confidentiality, GDPR & security (sant/falskt + flerval, matchning okej/internt).
4. **Your internship & goals**: 4.1 School requirements & learning goals (3 fritext/flerval, sortering av faserna).

Allt är exempeltext som handläggaren byter ut. Inga fakta om riktiga personer eller riktiga system. Frågor som kräver riktiga namn (t.ex. "Anna – Produktägare") skrivs med tydliga exempelnamn.

## Tillgänglighet och kvalitet

- WCAG 2.2 AA: allt går att göra med tangentbord; spalten är `<nav>` med `aria-current="step"`; svar och rätt/fel meddelas med `role="status"`, fokus flyttas till resultatet; låsta avsnitt är uppenbart låsta även som text; aldrig enbart färg; klickytor minst 44 px på mobil; reducerad rörelse respekteras.
- Test först (TDD): servertester för rättning, att facit aldrig lämnar servern, token-avgränsning, validering som hindrar fastlåsning och att tidigare rätta svar består när mallen ändras; komponenttester för spalt, tillstånd, Retry/Continue och varje frågetyp; e2e för hela flödet med enbart tangentbord; axe på alla nya sidor och bredder.
- Inga nya beroenden planeras. Befintliga beUI-komponenter används där de passar (t.ex. `checkbox`, `button`, `accordion`).

## Approaches som vägdes

1. **Avsnitt och frågor som JSON i mallen + tabell för svar (valt).** Passar hur FAQ och länkar redan lagras, litet och snabbt att bygga och testa. Nackdel: statistik över svåra frågor och validering av JSON måste skrivas för hand.
2. **Egna tabeller för kategorier, avsnitt, frågor och alternativ.** Renare SQL och enklare statistik, men betydligt mer kod för en mall med några tiotal avsnitt. Valdes bort.

Och **live-mall kontra kopia per student:** live valdes (användaren godkände det) för att handläggaren ska slippa dubbelarbete; kopia per student hade krävt att varje student uppdateras när mallen ändras.

## Byggordning

1. Migration, typer, validering och servern (rättning, svar, anteckningar, framsteg) med tester.
2. Studentens guidade vy: spalt, avsnitt, `choice` och `text`, Retry/Continue, "Your internship", "My notes", "Reference".
3. Handläggarens redigerare och studentvyn med svar/framsteg/överstyrning.
4. `match` och `order` (server, klient, redigerare).
5. Exempelinnehåll, README, slutkontroll (tsc, tester, e2e, axe, build).

## Beslut efter granskning (byggarens frågor)

Alla nedan är mina val och kan ändras:

- **Migrationsordning:** `0002_education.sql` (skola/utbildning) är grunden och `0003` byggs ovanpå. Det okommitterade arbetet (skola/utbildning, tillgänglighet, färre dubbletter) **committas först**, i ett eget commit, innan bygget startar.
- **"Reference" och gamla fält:** Reference innehåller företagets info, länkar/dokument, FAQ och ordlista, alla från mallen och alltid öppna. Fälten `supervisor_info`, `preboarding_info`, `first_week_info` och `ongoing_info` tas **bort även ur mallredigeraren** (kolumnerna ligger kvar i databasen men används inte). Övriga mallfält (företagsinfo, webbplats, länkar, FAQ, ordlista, förifyllda värden för handledare/plats/schema/första dagen) finns kvar.
- **Låsning:** upprätthålls på servern (se ovan).
- **Avsnitt utan frågor:** får ett sparat tillstånd via `step_completions`.
- **Mallen ändras efter att en student svarat:** ett avsnitt som redan är klart förblir klart, även om frågor läggs till eller tas bort. Svarsrader för borttagna frågor lämnas orörda och ignoreras. Ett avsnitt som inte är klart bedöms mot de frågor som finns nu.
- **Retry:** nollställer bara de frågor i avsnittet som är fel eller obesvarade. Frågor som redan är rätt förblir rätt. Antal försök räknas vidare.
- **Blandning (`match`/`order`):** deterministisk per student och fråga. Blir den blandade ordningen lika med rätt ordning, blandas den om tills den skiljer sig.
- **Djuplänk till låst eller okänt avsnitt:** studenten skickas till sitt aktuella avsnitt, med ett meddelande om att tidigare avsnitt först ska göras klart.

## Överlåtet åt byggaren

- Exakta storleksgränser, och hur begränsningen av antal svar per fråga och tid görs (kod i D1 och/eller en Cloudflare-regel vid driftsättning).
- Hur blandningen av `match`/`order` görs (deterministiskt per student så att sidan inte ändras vid omladdning).
- Detaljerad UX i redigeraren (flytta, kopiera avsnitt), texter på knappar och förklaringar.
- Om studentens anteckningar sparas automatiskt eller med en knapp.
- Namn på nya komponenter och filer.

## Utanför det här bygget (görs inte, kräver eget godkännande)

Driftsättning, produktionsmigration, push och merge. Migration `0003` körs bara mot den lokala databasen.
