# Ruokavahti

Mobiilisovellus (React Native + Expo, iOS ja Android), jolla ruokakaupassa skannataan elintarvikkeen viivakoodi tai GS1-QR-koodi ja nähdään liikennevalolla, sopiiko tuote omaan ruokavalioon. Erityisfokus: **vakava vehnäallergia ja suomalaiset piilovehnät**.

Ainesosien turvallisuuspäätökset tekee aina deterministinen, yksikkötestattu sääntömoottori (`src/engine`).

## Tila

| Vaihe | Sisältö | Tila |
|---|---|---|
| 1 | Expo + TS -projekti, sääntömoottori, alkuperämaaluokittelija, yksikkötestit | ✅ |
| 2 | Kameraskanneri (EAN/UPC/QR/DataMatrix + GS1 Digital Link), Open Food Facts, tulosnäkymä, asetukset, käsinsyöttö | ✅ |
| 3 | Supabase-tietokanta (products + RLS + submit_product) ja hakuketju Supabase → Open Food Facts → ei löytynyt | ✅ |
| 4 | Kaksiportainen kuvanluku (paikallinen OCR → Vision-varajärjestelmä) | ✅ |

## Käynnistys (Expo Go, iPhone)

```bash
npm install
npx expo start
```

Skannaa terminaalin QR-koodi iPhonen kameralla → avautuu Expo Go:ssa. Kamera, viivakoodiskannaus ja AsyncStorage toimivat Expo Go:ssa ilman development buildia.

## Supabase (vaihe 3)

1. Luo projekti osoitteessa supabase.com.
2. Aja migraatio: `npx supabase link --project-ref <ref>` ja `npx supabase db push` (tai liitä `supabase/migrations/*.sql` SQL Editoriin).
3. Kopioi `.env.example` → `.env.local` ja täytä `EXPO_PUBLIC_SUPABASE_URL` ja `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Project Settings → API Keys). Käynnistä `npx expo start` uudelleen.

Ilman näitä arvoja sovellus käyttää pelkkää Open Food Factsia.

**Tietoturva:** sovellus ei pyydä sähköpostia; se kirjautuu anonyymisti (ota käyttöön: Authentication → Sign In / Providers → *Allow anonymous sign-ins*). Kaikki voivat lukea `products`-taulua, mutta sovellus ei voi kirjoittaa siihen. Käyttäjän korjaukset menevät `submit_correction()`-funktiolla tarkistusjonoon (`submissions`, näkyy vain lähettäjälle), ja ylläpito julkaisee ne `review_submission()`-funktiolla. Periaate ja ylläpidon ohjeet: [docs/kayttajien-lisaykset.md](docs/kayttajien-lisaykset.md). SQL-testit: `supabase/tests/`.

## Kuvanluku (vaihe 4)

Kun tuotetta tai ainesosia ei löydy: **Ota kuva tuoteselosteesta** → luku → tekstin korjaus → valmistusmaa → tallennus.

1. **Taso 1, puhelimen oma tunnistus** (`modules/ruoka-ocr`): Apple Vision (iOS) ja Google ML Kit (Android). Kielenkorjaus on pois päältä, jotta tunnistin ei "korjaa" suomenkielistä sanaa toiseksi sanaksi. Jokaisella rivillä on tunnistimen oma varmuusluku. Moduuli on mukana vain development- tai kauppabuildissa (`npx expo run:ios` / EAS Build). Expo Go ja selainversio hyppäävät suoraan tasolle 2.
2. **Laatutarkistus** (`src/ocr/quality.ts`): varmuus, sanamäärä, roskamerkit ja tuoteselosteen rakenne. Jos jokin ei täyty, kuva lähetetään tasolle 2.
3. **Taso 2, pilviluku** (`supabase/functions/ocr-transcribe`): pelkkä sanatarkka litterointi tiukalla ohjeella ja kiinteällä JSON-rakenteella. Lukukelvoton kohta merkitään `[EPÄSELVÄ]` ja `is_uncertain: true`; funktio ja sovellus asettavat lipun myös itse, jos merkintä löytyy tekstistä.
4. Kuvasta luettu teksti ei koskaan saa vihreää, jos luku on epävarma. Tallennus: **Tarkistin tekstin – tallenna** → `community_verified`, **Tallenna tarkistamatta** → `community_ocr_unverified`.

### Pilviluvun käyttöönotto (Supabase Dashboard)

1. **SQL Editor:** aja `supabase/migrations/20261219120000_ocr_quota.sql` (päiväkohtainen käyttöraja).
2. **Edge Functions → Secrets:** lisää `ANTHROPIC_API_KEY` (console.anthropic.com → API Keys). Valinnaiset: `OCR_DAILY_LIMIT_PER_CLIENT` (oletus 30), `OCR_DAILY_LIMIT_TOTAL` (oletus 500), `OCR_MODEL` (oletus `claude-opus-5-5`).
3. **Edge Functions → Deploy a new function → Via Editor:** nimi `ocr-transcribe`, liitä `supabase/functions/ocr-transcribe/index.ts`, julkaise.
4. Funktion asetuksista **"Verify JWT with legacy secret" / "Enforce JWT verification" pois päältä**. Funktio tarkistaa itse, että pyynnössä on projektin publishable key.

CLI:llä sama: `npx supabase functions deploy ocr-transcribe --no-verify-jwt` ja `npx supabase secrets set ANTHROPIC_API_KEY=...`.

**Huom. lämpötila:** alkuperäinen määrittely pyysi `temperature: 0`. Nykyinen malli ei hyväksy lämpötilaparametria lainkaan, joten tarkkuus tulee tiukasta ohjeesta, kiinteästä vastausrakenteesta ja siitä, että sääntömoottori käsittelee jokaisen pilviluvun kuvasta luettuna tekstinä.

**Kustannussuoja:** funktio ottaa jokaiselle kuvalle paikan päiväkiintiöstä ennen mallikutsua (asiakaskohtainen raja hajautetulla IP:llä, ei raakaa IP-osoitetta, sekä koko palvelun raja). Jos kiintiötä ei voi tarkistaa, kuvaa ei lueta. SQL-testit: `supabase/tests/ocr_quota_test.sql`.

## iPhone-build ja TestFlight (EAS)

Puhelimen oma tekstintunnistus (taso 1) toimii vain omassa buildissa, ei Expo Gossa. `eas.json` sisältää profiilit:

- `production`: App Store / TestFlight. Build-numero kasvaa automaattisesti (`appVersionSource: remote`).
- `preview`: sisäinen jakelu (Android-APK tai rekisteröidyt iPhonet).

Supabasen osoite ja publishable key ovat `eas.json`issa, koska `.env.local` ei mene EAS:n palvelimelle. Molemmat ovat julkisia arvoja; salaista avainta (`sb_secret_`) ei koskaan laiteta sovellukseen.

**Kertaluontoiset vaiheet (vaatii Apple Developer Programin, 99 $/v):**

```bash
npx eas-cli@latest login          # Expo-tili (expo.dev, ilmainen)
npx eas-cli@latest init           # luo EAS-projektin ja lisää projectId:n app.jsoniin – committaa muutos
npx eas-cli@latest build -p ios --profile production --auto-submit
```

Ensimmäisellä kerralla EAS kysyy Apple ID:n ja luo varmenteet ja App Store Connect -sovelluksen itse. Build kestää noin 15–25 min, minkä jälkeen se näkyy TestFlightissa (Applen käsittely vie yleensä 10–30 min). Asenna iPhoneen **TestFlight**-sovellus ja avaa sieltä Ruokavahti.

Jos bundle id `fi.ruokaskanneri.app` on jo varattu Applella, vaihda `app.json`in `ios.bundleIdentifier`.

## Komennot

```bash
npm test            # yksikkötestit (Jest)
npm run typecheck   # TypeScript
npm run lint        # ESLint
```

## Rakenne

```
src/
  app/                 Expo Router -näkymät (koti, skanneri, tulos, käsinsyöttö, asetukset)
  engine/              Puhdas TS – EI UI- eikä verkkokoodia
    allergenEngine.ts  Sääntömoottori: A (varma vehnä), B (piilovehnä + alkuperäpoikkeukset),
                       kontaminaatio, lisäsuodattimet, kuvanluvun epävarmuus
    originClassifier.ts Valmistusmaa → Suomi / Pohjoismaat / Eurooppa / muu / ei tiedossa
    terms.ts           Sanastot ja säännöt (helppo laajentaa)
    normalize.ts       Normalisointi + merkkikartta korostuksia varten
  scanner/parseBarcode.ts  EAN/UPC + GS1 Digital Link + GS1-elementtijonot, tarkistusnumero
  services/            Supabase-, Open Food Facts- ja pilviluku-asiakkaat sekä hakuketju
  ocr/                 Kaksiportainen kuvanluku: kuvaus, laatutarkistus, tasojen valinta
  domain/product.ts    Tuotemalli (verification_status, ingredients_updated_at, ocr_uncertain)
  state/AppState.tsx   Profiilit (taulukko → perheprofiilit), tier, historia, AsyncStorage
  components/          Liikennevalokortti, korostettu ainesosateksti, alkuperäkortti, maavalitsin
modules/ruoka-ocr/     Paikallinen Expo-moduuli: Apple Vision (Swift) ja ML Kit (Kotlin)
supabase/              SQL-migraatiot, tietokantatestit ja ocr-transcribe Edge Function
```

## Tärkeimmät säännöt lyhyesti

* **Tiukka vehnäallergia (oletus):** suorat vehnäosumat ja epäselvät piilovehnät (dekstroosi, maltodekstriini, glukoosisiirappi, sorbitoli, väkiviinaetikka, muunnettu tärkkelys, E1404–E1451 …) = 🔴. Turvallinen alkuperä yhdyssanassa tai suluissa (`maissitärkkelys`, `maltodekstriini (peruna)`) = 🟢. `(vehnä)` suluissa = 🔴 varma vehnä. `gluteeniton vehnätärkkelys` = 🔴.
* **Keliakia:** gluteeniviljat 🔴, EU:ssa gluteenittomiksi luokitellut tärkkelyshydrolysaatit 🟢 + infomerkintä, gluteeniton vehnätärkkelys ja gluteeniton kaura 🟢.
* **Kuvasta luettu teksti** ei koskaan saa puhdasta 🟢:tä, jos luottamus on matala, tekstissä on `[EPÄSELVÄ]` tai se näyttää katkenneelta.
* **Alkuperämaa:** Open Food Factsin `countries_tags` kertoo myyntimaan, ei valmistusmaata, joten sitä ei käytetä alkuperänä (näytetään "Myynnissä: …"). Alkuperä luetaan `manufacturing_places_tags` → `origins_tags` → käyttäjän pikavalinta.

Tarkista aina myös pakkaus – reseptit voivat muuttua.
