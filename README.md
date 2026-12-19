# Ruokaskanneri

Mobiilisovellus (React Native + Expo, iOS ja Android), jolla ruokakaupassa skannataan elintarvikkeen viivakoodi tai GS1-QR-koodi ja nähdään liikennevalolla, sopiiko tuote omaan ruokavalioon. Erityisfokus: **vakava vehnäallergia ja suomalaiset piilovehnät**.

Ainesosien turvallisuuspäätökset tekee aina deterministinen, yksikkötestattu sääntömoottori (`src/engine`).

## Tila

| Vaihe | Sisältö | Tila |
|---|---|---|
| 1 | Expo + TS -projekti, sääntömoottori, alkuperämaaluokittelija, yksikkötestit | ✅ |
| 2 | Kameraskanneri (EAN/UPC/QR/DataMatrix + GS1 Digital Link), Open Food Facts, tulosnäkymä, asetukset, käsinsyöttö | ✅ |
| 3 | Supabase-tietokanta ja hakuketju | ⏳ |
| 4 | Kaksiportainen kuvanluku (paikallinen OCR → Vision-varajärjestelmä) | ⏳ |

## Käynnistys (Expo Go, iPhone)

```bash
npm install
npx expo start
```

Skannaa terminaalin QR-koodi iPhonen kameralla → avautuu Expo Go:ssa. Kamera, viivakoodiskannaus ja AsyncStorage toimivat Expo Go:ssa ilman development buildia.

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
  services/            Open Food Facts -asiakas, hakuketju (Supabase lisätään vaiheessa 3)
  domain/product.ts    Tuotemalli (verification_status, ingredients_updated_at, ocr_uncertain)
  state/AppState.tsx   Profiilit (taulukko → perheprofiilit), tier, historia, AsyncStorage
  components/          Liikennevalokortti, korostettu ainesosateksti (A−/A+), alkuperäkortti
```

## Tärkeimmät säännöt lyhyesti

* **Tiukka vehnäallergia (oletus):** suorat vehnäosumat ja epäselvät piilovehnät (dekstroosi, maltodekstriini, glukoosisiirappi, sorbitoli, väkiviinaetikka, muunnettu tärkkelys, E1404–E1451 …) = 🔴. Turvallinen alkuperä yhdyssanassa tai suluissa (`maissitärkkelys`, `maltodekstriini (peruna)`) = 🟢. `(vehnä)` suluissa = 🔴 varma vehnä. `gluteeniton vehnätärkkelys` = 🔴.
* **Keliakia:** gluteeniviljat 🔴, EU:ssa gluteenittomiksi luokitellut tärkkelyshydrolysaatit 🟢 + infomerkintä, gluteeniton vehnätärkkelys ja gluteeniton kaura 🟢.
* **Kuvasta luettu teksti** ei koskaan saa puhdasta 🟢:tä, jos luottamus on matala, tekstissä on `[EPÄSELVÄ]` tai se näyttää katkenneelta.
* **Alkuperämaa:** Open Food Factsin `countries_tags` kertoo myyntimaan, ei valmistusmaata, joten sitä ei käytetä alkuperänä (näytetään "Myynnissä: …"). Alkuperä luetaan `manufacturing_places_tags` → `origins_tags` → käyttäjän pikavalinta.

Tarkista aina myös pakkaus – reseptit voivat muuttua.
