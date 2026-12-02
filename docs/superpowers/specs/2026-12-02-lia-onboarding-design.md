# LIA Onboarding – designdokument

Datum: 2026-12-02 · Status: godkänt; uppdaterat 2026-12-02 efter designsamtal (faser, FAQ, länkar/dokument, responsivitet, Chas Academy som exempel)

## Syfte (varför)

Ett företag som tar emot LIA-, praktik- och VFU-studenter har idag två problem:

1. Handläggaren missar eller är sen med att ge studenten tillgång till system och licenser.
2. Informationen är utspridd och mycket, och måste mejlas om och om igen.

Appen samlar allt studenten behöver inför praktikperioden på ett ställe, och ger handläggaren en checklista som gör att åtkomster inte glöms bort. Studenten ska kunna läsa allt **innan** första dagen.

Kontext: miniprojekt till en LIA-plats (påhittat företag, ingen riktig kund). Ska senare kunna visas i portfolio, men det ingår inte nu.

## Roller

- **Handläggare** – anställd på mottagande företaget. Förbereder och följer upp onboarding. Loggar in.
- **Student** – tar emot onboarding via personlig länk. Ingen inloggning. Läser bara.
- Skolan är **inte** en roll och har ingen åtkomst.

## Mål

- Handläggaren skapar en student, väljer mall, och får en personlig länk att kopiera och mejla själv.
- Studenten öppnar länken och ser: företagsinfo, kontaktperson, plats, schema, överenskommet LIA-projekt, studentinfo, praktiskt första dagen, förberedelser, ordlista, dokument och checklistan med status.
- Checklistan över system/licenser skapas från en mall så att inget behöver komma ihåg. Handläggaren bockar av; studenten ser status per punkt.
- Företagsgemensam information skrivs en gång i mallen och återanvänds för alla studenter.

## Icke-mål

- Flera företag / multi-tenant.
- Skolroll eller skolinloggning.
- Appen skickar inga mejl (handläggaren kopierar länken själv).
- Appen skapar inga konton eller licenser i andra system; den spårar bara status.
- Elektronisk signering.
- Portfolio-anpassning, publik demo-data (kommer senare).

## Antimål (skulle vara misslyckande även om det "fungerar")

- Att en student eller utomstående kan nå en annan students sida (länk gissningsbar eller läcker).
- Att handläggarsidor är nåbara utan inloggning.
- Att en ändring i mallen i smyg ändrar pågående studenters checklistor.

## Innehåll

Studentens sida är uppdelad i fyra faser (efter handläggarens egen modell) plus företagsdel och FAQ.

**Gemensamt (mall):**
- **Om företaget:** namn, beskrivning, länk till företagets webbplats och en lista med **länkar och dokument** (typ länk eller dokument, titel, kort beskrivning, URL) som visas under "Om företaget". Exempelföretag i designen: Chas Academy (chasacademy.se).
- **Fas 1 Preboarding (1–2 veckor innan start):** huvudhandledare (namn, kontakt, att tid är avsatt), teknik och behörigheter som **checklista med status**, välkomstinformation (starttid, plats, klädkod, lunch, plan för första veckan).
- **Fas 2 Första dagen:** mottagande och rundtur, uppstartssamtal (studentens lärandemål), förväntningar och ramar (arbetstider, pauser, sjukanmälan, NDA).
- **Fas 3 Första veckan:** introduktion till verksamheten, skuggning, avgränsat projekt.
- **Fas 4 Under praktiken och avslut:** veckoavstämningar, nätverkande, utvärdering och intyg.
- **Plats** (remote / hybrid / på plats + adress), **kontaktperson**, **ordlista**.
- **Vanliga frågor (FAQ):** lista av fråga och svar som handläggaren redigerar i mallen.

**Per student:** namn, e-post, start- och slutdatum, schema (fritext), överenskommet LIA-projekt, **studentens lärandemål**, studentinformation, ev. avvikande plats, checklistan med status.

Fasernas innehåll är fritext per fas (radbrytningar bevaras), utom checklistan som är strukturerad.

## Status på checklistan

Två lägen: **Klar** (grön) och **Väntar** (gul). Status visas alltid med text och inte bara färg. Röd färg används bara för avstängd länk.

## Responsivitet och design

Desktopfirst, men hela appen (student och handläggare) ska fungera på mobil (390 px), surfplatta (820 px) och dator (1280 px) utan horisontell scroll. Färgpalett: #162a2c, #686867, #5e6c58, #d6e0e2, #f4efe6, #fefcf6 samt grön/gul/röd för status. Figma-filen "Onboardly" (utkast; handläggarvyerna är inte klara där) är designunderlag.

## Beslut från samtalet

| Beslut | Val |
|---|---|
| Arkitektur | Alternativ A: en Cloudflare Worker, Hono serverar API och byggd React-app, D1 med raw SQL, Tailwind |
| Handläggarinloggning | Cloudflare Access (engångskod till tillåtna jobbmejl) |
| Studentåtkomst | Personlig länk räcker, ingen inloggning, återbesök med samma länk |
| Länk | Personlig, en student, kan stängas av, upphör efter praktikperioden |
| Checklista | Skapas från företagets mall; handläggaren bockar, studenten ser status |
| Mejl | Inget automatiskt; länken visas i appen för kopiering |
| Skala | Ett företag |

## Approaches

- **A. En Worker (vald):** ett projekt, en deploy, ingen CORS. Passar storleken och användarens stack.
- B. Pages + separat Worker: tydlig uppdelning men två deployer, CORS och cookie-krångel. Förkastad.
- C. Ramverk (React Router/TanStack Start): tungt för en liten app, avviker från Hono-stacken. Förkastad.

## Mina avgöranden (användaren ska kunna ändra)

- **Mallen kopieras vid skapande.** Checklistepunkter och praktisk info kopieras in i studentens placering, så senare malländringar påverkar inte pågående studenter. (Skäl: antimålet ovan.)
- **Länkens token:** 128-bitars slumpvärde, endast hash lagras i D1. Sidan skickas med `Cache-Control: no-store`, `Referrer-Policy: no-referrer` och `noindex`. Avstängd eller utgången länk visar neutralt "länken fungerar inte".
- **Utgång:** länken slutar fungera sista dagen + 7 dagars marginal.
- **Åtkomstskydd:** Workern verifierar Cloudflare Access-JWT (`Cf-Access-Jwt-Assertion`) på alla handläggarrutter; det räcker inte att förlita sig på sökvägen.
- **Studentvyn är skrivskyddad** i första versionen.
- **Dokument** är länkar/text; ingen filuppladdning i första versionen.
- **Språk:** the web app's UI and all user-facing text are in **English** (docs are written in Swedish).
- **Deploy** sker inte utan användarens uttryckliga godkännande; produktionsmigrationer likaså.

## Fler avgöranden efter granskning (mina, kan ändras)

- **Redigera per student:** handläggaren kan lägga till, ta bort och ändra punkter och praktisk info i en enskild students kopia. Malländringar förs **inte** över automatiskt till pågående studenter, och ingen funktion för det ingår.
- **Ny länk:** handläggaren kan generera en ny länk för en student; den gamla blir ogiltig direkt. Eftersom bara hashen lagras kan en gammal länk aldrig visas igen.
- **Flera handläggare:** alla som släpps in via Access ser alla studenter. Workern läser e-post ur JWT och sparar vem som bockade av en punkt och när. Kontaktperson är fält i mallen (kan ändras per student), inte kopplad till inloggad användare.
- **Checklistestatus:** två tillstånd, "klar" / "väntar", plus tidpunkt och vem som bockade.
- **Radering:** handläggaren kan manuellt ta bort en student och all hens data. Ingen automatisk gallring i första versionen.

## Schema (beslutat av användaren)

Schema är ett **fritextfält**. Mallen har ett standardschema som kopieras till varje student och kan ändras per student. Ingen strukturerad dag-/veckoplan i första versionen.

Användaren har även godkänt avgörandena i avsnittet ovan ("Fler avgöranden efter granskning").

## Kvar till byggaren

Exakt databasschema, mappstruktur, komponentuppdelning, formulärdesign, teststrategi (Vitest + Workers-pool, Playwright), tillgänglighetsdetaljer, hur Access konfigureras lokalt vid utveckling.
