# Käyttäjien lisäykset ja korjaukset: kuka näkee mitä

Tämä on Ruokavahdin pysyvä periaate kaikelle tiedolle, jonka käyttäjä itse lisää tai korjaa
(ainesosat, alkuperämaa, tuotekuva ja tulevat kentät). Uusi ominaisuus noudattaa tätä aina.

## Periaate

| Kuka | Milloin näkee |
|------|---------------|
| Käyttäjä itse | **Heti** tallennuksen jälkeen, myös ilman verkkoa |
| Käyttäjän oma ryhmä (esim. perhe) | **Heti** (vaihe 2) |
| Kaikki muut käyttäjät | **Vasta kun ylläpito on hyväksynyt** lisäyksen |

* Lisäys tallennetaan aina myös palvelimelle (`public.submissions`), jotta ylläpito voi tarkistaa sen.
  Siihen asti se ei näy muille kuin lähettäjälle (ja ryhmälle).
* Hyväksyntä kopioi tiedon yhteiseen `public.products`-tauluun ja **irrottaa lähettäjän**
  (`user_id` tyhjennetään). Hyväksyttyä tietoa ei voi jäljittää henkilöön.
* Ylläpito ei näe lähettäjää (`admin_pending_submissions()` ei palauta käyttäjätunnuksia).
* Kyse on terveyteen liittyvästä käytöstä: **allergiaprofiili ei koskaan lähde puhelimesta.**
  Palvelimelle menee vain tuotetietoa.

## Näkyvä merkintä

Käyttäjän täytyy aina nähdä, onko tieto vasta oma/ryhmän vai yleisesti hyväksytty.
Merkki näytetään juuri sen kentän kohdalla, jota se koskee (Ainesosat-kortti, Alkuperämaa-kortti, tuotekuva):

| Tila | Merkki | Väri |
|------|--------|------|
| Oma, ei vielä tarkistettu | 👤 **Vain sinulle** | violetti |
| Ryhmän, ei vielä tarkistettu (vaihe 2) | 👥 **Vain ryhmässä** | violetti |
| Ylläpidon hyväksymä | ei merkkiä (tavallinen tieto) | – |

Violetti on varattu tälle merkille, koska punainen, oranssi, vihreä ja harmaa tarkoittavat
liikennevaloja eikä niitä saa sekoittaa. Merkin vieressä on teksti, ei pelkkä väri (saavutettavuus).

## Toteutuksen tila

* **Vaihe 1 (tehty):** omat korjaukset (ainesosat, alkuperämaa) paikallisesti + tarkistusjono,
  anonyymi kirjautuminen, ylläpidon hyväksyntä- ja hylkäysfunktiot, "Vain sinulle" -merkki.
* **Vaihe 2 (tehty):** ryhmät (kutsukoodi ja -linkki), ryhmän jäsenet näkevät lisäykset heti,
  "Vain ryhmässä" -merkki, Omat tiedot -sivu ja pisteet. Myöhemmin: QR-koodi ja ilmoitus ryhmälle.
* **Vaihe 3:** ylläpidon tarkistusnäkymä (tehty: Asetukset → Ylläpito, `/yllapito`) ja päivittäinen
  koostesähköposti (myöhemmin).
* **Vaihe 4:** tietojen poisto, tietosuojaseloste, hylättyjen poisto 90 päivän jälkeen.
* **Tuotekuva (tehty):** Open Food Factsin kuva näytetään ensin. Jos sitä ei ole, käyttäjä voi lisätä kuvan.
  Kuva pienennetään 800 px:n JPEG:ksi (EXIF-tiedot, kuten sijainti, poistuvat) ja tallennetaan yksityiseen
  säilöön `product-photos` polkuun `<gtin>/<satunnainen uuid>.jpg` (ei käyttäjän tunnistetta). Kuvan näkee
  lisääjä ja hänen ryhmänsä, ja hyväksynnän jälkeen kaikki (`products.image_path`). Sovellus näyttää kuvat
  lyhytaikaisilla allekirjoitetuilla osoitteilla; säilö ei ole koskaan julkinen.

## Ylläpitäjän lisääminen ja hyväksyntä

Sovelluksessa: avaa `/yllapito` (selaimessa https://pilcq.github.io/ruokaskanneri-web/yllapito). Jos et ole
ylläpitäjä, sivu näyttää laitteen tunnuksen. Lisää se alla olevalla SQL-lauseella, niin samalla laitteella tai
selaimella näkyy Asetuksissa rivi "Ylläpito": jono, tuotekuva, hyväksy kaikille tai hylkää syyn kanssa.
Tunnus on laite- tai selainkohtainen (anonyymi kirjautuminen).

SQL Editorissa sama onnistuu näin:

```sql
-- ylläpitäjäksi (käyttäjän uuid Supabase Authista)
insert into private.app_admins (user_id) values ('<uuid>');
-- jono
select * from public.admin_pending_submissions();
-- hyväksy / hylkää
select public.review_submission(<id>, true);
select public.review_submission(<id>, false, 'Ei vastaa pakkausta');
```

Jonossa `photo_path` kertoo kuvan polun. Kuvan voi katsoa Supabasen hallinnasta: Storage → product-photos → polku.
