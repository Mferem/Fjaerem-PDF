# Fjærem PDF

Program for å vise, måle, merke, endre, dele, slå sammen og skrive ut PDF-tegninger, med egne funksjoner for sprinkler. Laget av Mads Fjærem.

**Last ned:** hent `Fjaerem-PDF-installasjon.exe` under [Releases](../../releases/latest). Programmet oppdaterer seg selv etterpå.

**Android:** hent `Fjaerem-PDF-android.apk` samme sted. Da kan PDF-er åpnes rett fra andre apper.

**iPhone og nettleser:** åpne https://mferem.github.io/Fjaerem-PDF/ og legg siden til på hjemskjermen.

Avstandssjekken er et hjelpemiddel. Den vurderer bare avstander i plan, og erstatter ikke prosjektering eller kontroll.

## Gi ut en ny versjon

1. Endre koden i `src/`.
2. Øk `version` i `desk/package.json`, for eksempel fra `1.2.0` til `1.2.1`.
3. Legg endringen på `main`. GitHub bygger installasjonsfilen og legger den ut.

## Bygge selv

`npm ci`, deretter `cd desk && npm ci`, så `npm run win` fra hovedmappen.

## Brukte biblioteker

pdf.js og tesseract.js (Apache 2.0), pdf-lib, fontkit, fflate, Electron og electron-updater (MIT), Lucide (ISC), Liberation Sans og Schibsted Grotesk (SIL OFL).
Koden og logoen i dette lageret har ingen åpen lisens.
