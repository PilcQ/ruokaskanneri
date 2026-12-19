import type { TextSource } from './types';

/** Test texts for the manual-entry screen, so the engine can be tried on the phone. */
export interface ExampleText {
  title: string;
  text: string;
  source: TextSource;
  ocrConfidence?: number;
  isUncertain?: boolean;
}

export const EXAMPLES: ExampleText[] = [
  {
    title: 'Ruisleipä (vehnää)',
    text: 'Täysjyväruisjauho, vesi, vehnäjauho, suola, hiiva, vehnägluteeni.',
    source: 'manual',
  },
  {
    title: 'Piilovehnä: maltodekstriini',
    text: 'Sokeri, kaakaovoi, maltodekstriini, emulgointiaine (soijalesitiini), aromi.',
    source: 'manual',
  },
  {
    title: 'Turvalliset alkuperät',
    text: 'Vesi, muunnettu maissitärkkelys, maltodekstriini (peruna), omenaviinietikka, suola, dekstroosi (maissista).',
    source: 'manual',
  },
  {
    title: 'Gluteeniton vehnätärkkelys',
    text: 'Gluteeniton vehnätärkkelys, maissitärkkelys, sokeri, rypsiöljy, suola.',
    source: 'manual',
  },
  {
    title: 'Väkiviinaetikka + sorbitoli',
    text: 'Kurkku, vesi, väkiviinaetikka, sokeri, suola, makeutusaine (sorbitoli).',
    source: 'manual',
  },
  {
    title: 'Hedelmäsokeri',
    text: 'Puolukka, hedelmäsokeri, vesi, sakeuttamisaine (pektiini).',
    source: 'manual',
  },
  {
    title: 'Saattaa sisältää vehnää',
    text: 'Riisijauho, sokeri, maissitärkkelys, suola. Saattaa sisältää pieniä määriä vehnää.',
    source: 'manual',
  },
  {
    title: 'Kuvasta luettu, epäselvä kohta',
    text: 'Riisijauho, sokeri, [EPÄSELVÄ], kasviöljy (rypsi), suola.',
    source: 'vision',
    isUncertain: true,
  },
  {
    title: 'Kuvasta luettu, katkennut',
    text: 'Riisijauho, perunatärkkelys, sokeri, rypsiöljy, suola, kasvirasva (',
    source: 'ocr',
    ocrConfidence: 0.92,
  },
  {
    title: 'Sopii (vihreä)',
    text: 'Vesi, riisijauho, perunatärkkelys, rypsiöljy, suola, omenaviinietikka.',
    source: 'manual',
  },
];
