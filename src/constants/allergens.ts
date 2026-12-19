import type { AllergenId } from '@/engine/types';

/** The 14 allergens EU law (1169/2011, annex II) requires to be declared, as shown to the user. */
export const EU_ALLERGENS: { id: AllergenId; title: string; detail: string }[] = [
  {
    id: 'gluten',
    title: 'Gluteenia sisältävät viljat',
    detail: 'Vehnä (myös speltti, khorasan/kamut, durum), ruis, ohra ja kaura, ellei merkitty gluteenittomaksi.',
  },
  { id: 'milk', title: 'Maito', detail: 'Maitoproteiini. Laktoosin voi valita erikseen asetuksista.' },
  { id: 'egg', title: 'Kananmuna', detail: 'Myös munanvalkuainen, ovalbumiini ja lysotsyymi.' },
  {
    id: 'nuts',
    title: 'Pähkinät',
    detail: 'Manteli, hasselpähkinä, saksanpähkinä, cashew, pekaani, parapähkinä, pistaasi, makadamia.',
  },
  { id: 'peanut', title: 'Maapähkinä', detail: 'Hernekasvi, eri kuin puupähkinät. Reaktiot ovat usein vakavia.' },
  { id: 'soy', title: 'Soija', detail: 'Soijapapu ja siitä tehdyt ainesosat, kuten soijalesitiini.' },
  { id: 'fish', title: 'Kala', detail: 'Kaikki kalalajit ja kalasta tehdyt ainesosat.' },
  { id: 'crustacean', title: 'Äyriäiset', detail: 'Katkarapu, rapu, hummeri, krilli.' },
  { id: 'mollusc', title: 'Nilviäiset', detail: 'Simpukat, osterit, etanat, mustekala, kalmari.' },
  { id: 'sesame', title: 'Seesami', detail: 'Seesaminsiemen ja seesamiöljy.' },
  { id: 'celery', title: 'Selleri', detail: 'Juuri- ja varsiselleri. Yleinen piiloainesosa liemikuutioissa ja mausteseoksissa.' },
  { id: 'mustard', title: 'Sinappi', detail: 'Myös sinapinsiemen ja sinappijauhe.' },
  { id: 'lupin', title: 'Lupiini', detail: 'Käytetään joskus jauhona leivonnaisissa.' },
  { id: 'sulphites', title: 'Rikkidioksidi ja sulfiitit', detail: 'E220–E228, esim. viineissä ja kuivatuissa hedelmissä.' },
];
