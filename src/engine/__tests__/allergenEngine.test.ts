import { evaluateIngredients, looksTruncated, MESSAGES } from '../allergenEngine';
import { defaultCeliacProfile, defaultWheatProfile } from '../profiles';
import type { EngineInput, UserProfile } from '../types';

const strict = defaultWheatProfile();
const celiac = defaultCeliacProfile();

const db = (text: string, extra: Partial<EngineInput> = {}): EngineInput => ({ text, source: 'database', ...extra });
const run = (text: string, profile: UserProfile = strict, extra: Partial<EngineInput> = {}) =>
  evaluateIngredients(db(text, extra), profile);
const labels = (r: ReturnType<typeof run>, kind: string) =>
  r.findings.filter((f) => f.kind === kind).map((f) => f.label);

describe('Kategoria A – varma vehnä', () => {
  it.each([
    ['vehnäjauho, vesi, suola', 'vehnäjauho'],
    ['VEHNÄJAUHO, vesi', 'vehnäjauho'],
    ['täysjyvävehnäjauho 40 %, vesi', 'täysjyvävehnäjauho'],
    ['vehnäproteiini, sokeri', 'vehnäproteiini'],
    ['vehnälese, kaura', 'vehnälese'],
    ['spelttijauho, vesi', 'spelttijauho'],
    ['khorasanvehnä', 'khorasanvehnä'],
    ['kamut-jauho', 'kamut-jauho'],
    ['durumvehnämannasuurimo', 'durumvehnämannasuurimo'],
    ['mannaryyni, maito', 'mannaryyni'],
    ['couscous, kasvikset', 'couscous'],
    ['kuskus', 'kuskus'],
    ['bulgur, tomaatti', 'bulgur'],
    ['seitan, soijakastike', 'seitan'],
    ['korppujauho, kananmuna', 'korppujauho'],
    ['gluteeni, vesi', 'gluteeni'],
    ['wheat flour, water', 'wheat'],
  ])('%s -> PUNAINEN (%s)', (text, label) => {
    const r = run(text);
    expect(r.light).toBe('RED');
    expect(r.status).toBe('CONTAINS');
    expect(labels(r, 'CONTAINS')).toContain(label);
  });

  it('gluteeniton vehnätärkkelys sisältää vehnää -> PUNAINEN vehnäallergikolle', () => {
    const r = run('gluteeniton vehnätärkkelys, sokeri, maissitärkkelys');
    expect(r.light).toBe('RED');
    expect(r.status).toBe('CONTAINS');
    expect(labels(r, 'CONTAINS')).toContain('vehnätärkkelys');
  });

  it('rivinvaihdolla tavutettu vehnä-\\njauho tunnistetaan', () => {
    const r = run('vesi, vehnä-\njauho, suola');
    expect(r.status).toBe('CONTAINS');
    expect(labels(r, 'CONTAINS')).toContain('vehnäjauho');
  });

  it('OFF:n _vehnä_-korostus ei estä tunnistusta', () => {
    expect(run('_VEHNÄJAUHO_, vesi').status).toBe('CONTAINS');
  });

  it('korostus osuu alkuperäiseen tekstiin oikeaan kohtaan', () => {
    const text = 'Vesi, VEHNÄJAUHO, suola';
    const r = run(text);
    const h = r.highlights.find((x) => x.type === 'forbidden')!;
    expect(text.slice(h.start, h.end)).toBe('VEHNÄJAUHO');
  });

  it('korppujauho suluissa vehnättömäksi täsmennettynä -> ei vehnää', () => {
    expect(run('korppujauho (riisi, maissi), suola').light).toBe('GREEN');
    expect(run('korppujauho (vehnätön), suola').light).toBe('GREEN');
    expect(run('korppujauho (vehnä, ruis)').status).toBe('CONTAINS');
  });
});

describe('Väärät positiiviset', () => {
  it.each([
    'tattarijauho, vesi, suola',
    'maissitärkkelys, sokeri',
    'riisijauho, perunatärkkelys',
    'vehnätön jauhoseos (riisijauho, maissijauho)',
    'buckwheat, salt',
    'gluteeniton kaura',
    'kookosmaito, sokeri',
  ])('%s ei anna vehnäosumaa vehnäallergikolle', (text) => {
    const r = run(text);
    expect(r.findings.filter((f) => f.allergen === 'wheat' && f.severity === 'RED')).toEqual([]);
    expect(r.light).toBe('GREEN');
  });
});

describe('Kategoria B – piilovehnä (tiukka tila)', () => {
  it.each([
    ['maltodekstriini, suola', 'maltodekstriini'],
    ['dekstroosi', 'dekstroosi'],
    ['rypälesokeri', 'rypälesokeri'],
    ['hedelmäsokeri', 'hedelmäsokeri'],
    ['fruktoosi, vesi', 'fruktoosi'],
    ['glukoosisiirappi', 'glukoosisiirappi'],
    ['glukoosi-fruktoosisiirappi', 'glukoosi-fruktoosisiirappi'],
    ['tärkkelyssiirappi', 'tärkkelyssiirappi'],
    ['sorbitoli', 'sorbitoli'],
    ['sorbitolisiirappi', 'sorbitolisiirappi'],
    ['mannitoli', 'mannitoli'],
    ['maltitoli', 'maltitoli'],
    ['isomalti', 'isomalti'],
    ['ksylitoli', 'ksylitoli'],
    ['väkiviinaetikka', 'väkiviinaetikka'],
    ['etikka, suola', 'etikka'],
    ['tärkkelys, sokeri', 'tärkkelys'],
    ['muunnettu tärkkelys, sokeri', 'muunnettu tärkkelys'],
    ['modifioitu tärkkelys', 'modifioitu tärkkelys'],
    ['hydrolysoitu kasviproteiini', 'hydrolysoitu kasviproteiini'],
    ['kasviproteiinihydrolysaatti', 'kasviproteiinihydrolysaatti'],
    ['sakeuttamisaine E1422, sokeri', 'e1422'],
    ['makeutusaine E420', 'e420'],
    ['aromi (vilja)', 'vilja'],
  ])('%s -> PUNAINEN, epäselvä alkuperä (%s)', (text, label) => {
    const r = run(text);
    expect(r.light).toBe('RED');
    expect(r.status).toBe('UNCLEAR_ORIGIN');
    expect(r.headline).toContain('VAROITUS – EPÄSELVÄ ALKUPERÄ');
    expect(labels(r, 'UNCLEAR_ORIGIN')).toContain(label);
  });

  it('glukoosi-fruktoosisiirappi antaa vain yhden löydöksen', () => {
    expect(labels(run('glukoosi-fruktoosisiirappi'), 'UNCLEAR_ORIGIN')).toEqual(['glukoosi-fruktoosisiirappi']);
  });

  it('sorbitoli (E420) antaa vain yhden löydöksen', () => {
    expect(labels(run('makeutusaine sorbitoli (E420)'), 'UNCLEAR_ORIGIN')).toEqual(['sorbitoli (e420)']);
  });

  it('epäselvät korostetaan unclear-tyypillä', () => {
    const r = run('vesi, maltodekstriini');
    expect(r.highlights.map((h) => h.type)).toEqual(['unclear']);
  });
});

describe('Poikkeussääntö: turvallinen alkuperä', () => {
  it.each([
    'muunnettu maissitärkkelys',
    'maissitärkkelys',
    'perunatärkkelys',
    'riisitärkkelys',
    'omenaviinietikka',
    'punaviinietikka',
    'valkoviinietikka',
    'maltodekstriini (peruna)',
    'maltodekstriini (maissi)',
    'muunnettu tärkkelys (peruna, tapioka)',
    'dekstroosi (maissista)',
    'glukoosisiirappi (maissi)',
    'sorbitoli (maissi)',
    'koivuksylitoli',
    'maissin tärkkelys',
    'corn starch',
    'hedelmäsokeri (sokerijuurikkaasta)',
  ])('%s -> VIHREÄ (turvallinen poikkeus)', (text) => {
    const r = run(text);
    expect(r.light).toBe('GREEN');
    expect(r.findings.some((f) => f.kind === 'SAFE_EXCEPTION')).toBe(true);
    expect(r.highlights.every((h) => h.type === 'safe')).toBe(true);
  });

  it('muunnettu tärkkelys (peruna, vehnä) -> PUNAINEN, ei turvallinen', () => {
    const r = run('muunnettu tärkkelys (peruna, vehnä)');
    expect(r.status).toBe('CONTAINS');
  });

  it('glukoosisiirappi (vehnä) nousee kategoriaan A ja yhdistyy yhdeksi löydökseksi', () => {
    const r = run('glukoosisiirappi (vehnä), sokeri');
    expect(r.status).toBe('CONTAINS');
    expect(labels(r, 'CONTAINS')).toEqual(['glukoosisiirappi (vehnä)']);
    expect(labels(r, 'UNCLEAR_ORIGIN')).toEqual([]);
  });

  it('maltodekstriini (vilja) on edelleen epäselvä', () => {
    expect(run('maltodekstriini (vilja)').status).toBe('UNCLEAR_ORIGIN');
  });

  it('väkiviinaetikka (sokeriruoko) on turvallinen', () => {
    expect(run('väkiviinaetikka (sokeriruoko)').light).toBe('GREEN');
  });
});

describe('Keliakiatila', () => {
  it.each(['dekstroosi', 'maltodekstriini', 'glukoosisiirappi', 'glukoosi-fruktoosisiirappi', 'sorbitoli'])(
    '%s -> VIHREÄ + infomerkintä',
    (text) => {
      const r = run(text, celiac);
      expect(r.light).toBe('GREEN');
      expect(r.findings.some((f) => f.kind === 'INFO')).toBe(true);
    },
  );

  it.each(['ruisjauho', 'ohrahiutale', 'kaurahiutale', 'ohramallasuute', 'vehnäjauho', 'spelttijauho'])(
    '%s -> PUNAINEN',
    (text) => {
      const r = run(text, celiac);
      expect(r.light).toBe('RED');
      expect(r.status).toBe('CONTAINS');
    },
  );

  it('gluteeniton kaura -> VIHREÄ', () => {
    expect(run('gluteenittomat kaurahiutaleet', celiac).light).toBe('GREEN');
  });

  it('gluteeniton vehnätärkkelys -> VIHREÄ keliaakikolle, mutta merkitty infona', () => {
    const r = run('gluteeniton vehnätärkkelys', celiac);
    expect(r.light).toBe('GREEN');
    expect(r.findings.find((f) => f.kind === 'SAFE_EXCEPTION')?.explanation).toContain('sisältää vehnää');
  });

  it('ruisjauho on vehnäallergikolle sallittu (tiukka tila, ei gluteenia valittu)', () => {
    expect(run('ruisjauho, vesi, suola').light).toBe('GREEN');
  });
});

describe('Saattaa sisältää -kontaminaatio', () => {
  const text = 'riisijauho, sokeri. Saattaa sisältää pieniä määriä vehnää.';

  it('asetus PUNAINEN', () => {
    const r = run(text, { ...strict, traceSetting: 'RED' });
    expect(r.light).toBe('RED');
    expect(r.status).toBe('TRACE_RED');
    expect(r.headline).toBe('SAATTAA SISÄLTÄÄ: vehnää');
  });

  it('asetus ORANSSI', () => {
    const r = run(text, { ...strict, traceSetting: 'ORANGE' });
    expect(r.light).toBe('ORANGE');
    expect(r.status).toBe('TRACE_ORANGE');
  });

  it('asetus SALLI', () => {
    const r = run(text, { ...strict, traceSetting: 'ALLOW' });
    expect(r.light).toBe('GREEN');
    expect(r.findings.find((f) => f.kind === 'TRACE')?.severity).toBe('INFO');
  });

  it('kontaminaatio ei peitä varsinaista ainesosaa', () => {
    const r = run('vehnäjauho, sokeri. Saattaa sisältää maapähkinää.', { ...strict, allergens: ['wheat', 'peanut'] });
    expect(r.status).toBe('CONTAINS');
    expect(r.warnings.join(' ')).toContain('maapähkinää');
  });

  it('"Valmistettu tehtaassa, jossa käsitellään" tunnistetaan', () => {
    const r = run('riisi, suola. Valmistettu tehtaassa, jossa käsitellään myös vehnää.');
    expect(r.status).toBe('TRACE_RED');
  });

  it('"voi sisältää" ei ole maidon voi', () => {
    const r = run('riisi. Voi sisältää vehnää.', { ...strict, allergens: ['wheat', 'milk'] });
    expect(r.findings.filter((f) => f.allergen === 'milk')).toEqual([]);
  });

  it('OFF traces_tags lisää kontaminaatiovaroituksen', () => {
    const r = run('riisi, sokeri', strict, { tracesTags: ['en:gluten'] });
    expect(r.status).toBe('TRACE_RED');
  });
});

describe('Kuvanluvun epävarmuus (estää väärän vihreän)', () => {
  it('[EPÄSELVÄ]-merkintä estää vihreän', () => {
    const r = evaluateIngredients(
      { text: 'riisijauho, sokeri, [EPÄSELVÄ], suola.', source: 'vision', isUncertain: true },
      strict,
    );
    expect(r.light).toBe('ORANGE');
    expect(r.status).toBe('UNCERTAIN_READ');
    expect(r.subline).toBe(MESSAGES.uncertainRead);
    expect(r.highlights.some((h) => h.type === 'uncertain')).toBe(true);
  });

  it('[EPÄSELVÄ] kiinni tärkkelyksessä -> alkuperä tuntematon -> PUNAINEN tiukassa tilassa', () => {
    const r = evaluateIngredients({ text: 'sokeri, [EPÄSELVÄ]tärkkelys, suola.', source: 'ocr' }, strict);
    expect(r.status).toBe('UNCLEAR_ORIGIN');
    expect(r.warnings).toContain(MESSAGES.uncertainWithRed);
  });

  it('matala OCR-luottamus estää vihreän', () => {
    const r = evaluateIngredients(
      { text: 'riisijauho, sokeri, maissitärkkelys, suola.', source: 'ocr', ocrConfidence: 0.55 },
      strict,
    );
    expect(r.light).toBe('ORANGE');
    expect(r.uncertainReasons).toContain('LOW_CONFIDENCE');
  });

  it('kesken katkennut teksti estää vihreän', () => {
    const r = evaluateIngredients(
      { text: 'riisijauho, sokeri, maissitärkkelys, suola, kasviöljy (', source: 'ocr', ocrConfidence: 0.95 },
      strict,
    );
    expect(r.light).toBe('ORANGE');
    expect(r.uncertainReasons).toContain('TRUNCATED');
  });

  it('hyvä OCR-luku voi olla vihreä', () => {
    const r = evaluateIngredients(
      { text: 'riisijauho, sokeri, maissitärkkelys, suola.', source: 'ocr', ocrConfidence: 0.97 },
      strict,
    );
    expect(r.light).toBe('GREEN');
  });

  it('punainen osuma säilyy punaisena epävarmassakin luvussa', () => {
    const r = evaluateIngredients({ text: 'vehnäjauho, [EPÄSELVÄ], suola', source: 'vision' }, strict);
    expect(r.light).toBe('RED');
  });

  it('looksTruncated', () => {
    expect(looksTruncated('sokeri, suola,')).toBe(true);
    expect(looksTruncated('sokeri ja')).toBe(true);
    expect(looksTruncated('sokeri (maissi')).toBe(true);
    expect(looksTruncated('sokeri, suola.')).toBe(false);
  });
});

describe('Muut allergeenit ja lisäsuodattimet', () => {
  it('maito, kananmuna ja soija tunnistetaan', () => {
    const p: UserProfile = { ...strict, allergens: ['milk', 'egg', 'soy'] };
    const r = run('kevytmaito, kananmuna, soijalesitiini', p);
    expect(r.status).toBe('CONTAINS');
    expect(new Set(r.findings.map((f) => f.allergen))).toEqual(new Set(['milk', 'egg', 'soy']));
  });

  it('maitohappo ja kaakaovoi eivät ole maitoa', () => {
    const r = run('maitohappo, kaakaovoi, sokeri', { ...strict, allergens: ['milk'] });
    expect(r.light).toBe('GREEN');
  });

  it('munakoiso ei ole kananmunaa', () => {
    expect(run('munakoiso, tomaatti', { ...strict, allergens: ['egg'] }).light).toBe('GREEN');
  });

  it('maapähkinä on maapähkinä, ei pähkinä', () => {
    const r = run('maapähkinä', { ...strict, allergens: ['nuts'] });
    expect(r.light).toBe('GREEN');
  });

  it('laktoosi lisäsuodattimena -> ORANSSI, laktoositon ei', () => {
    const p: UserProfile = { ...strict, extras: ['lactose'] };
    expect(run('riisi, laktoosi', p).status).toBe('EXTRA');
    expect(run('riisi, laktoositon maitojauhe', p).light).toBe('GREEN');
  });

  it('palmuöljy ja makeutusaineet', () => {
    const p: UserProfile = { ...strict, extras: ['palm_oil', 'sweeteners'] };
    const r = run('palmuöljy, makeutusaine (sukraloosi), E950', p);
    expect(r.light).toBe('ORANGE');
    expect(r.findings.filter((f) => f.kind === 'EXTRA').length).toBeGreaterThanOrEqual(3);
  });

  it('liivate / gelatiini lisäsuodattimena, kasviliivate ei', () => {
    const p: UserProfile = { ...strict, extras: ['gelatin'] };
    expect(run('sokeri, liivate, sitruunahappo', p).status).toBe('EXTRA');
    expect(run('sokeri, naudan gelatiini', p).status).toBe('EXTRA');
    expect(run('sugar, gelatine (pork)', p).status).toBe('EXTRA');
    expect(run('sokeri, E441', p).status).toBe('EXTRA');
    expect(run('sokeri, kasviliivate (agar)', p).light).toBe('GREEN');
    expect(run('sokeri, liivate', strict).light).toBe('GREEN');
  });

  it('oma E-koodi', () => {
    const p: UserProfile = { ...strict, customAvoid: ['E621'] };
    expect(run('suola, arominvahvenne E 621', p).status).toBe('EXTRA');
  });

  it('punainen voittaa oranssin', () => {
    const p: UserProfile = { ...strict, extras: ['lactose'] };
    expect(run('vehnäjauho, laktoosi', p).light).toBe('RED');
  });
});

describe('Tietokannan allergeenitieto turvaverkkona', () => {
  it('en:gluten ilman tekstiosumaa -> epäselvä vehnäallergikolle', () => {
    const r = run('jauhoseos, sokeri', strict, { declaredAllergenTags: ['en:gluten'] });
    expect(r.light).toBe('RED');
  });

  it('tyhjä teksti -> HARMAA', () => {
    const r = run('');
    expect(r.light).toBe('GREY');
    expect(r.status).toBe('NO_DATA');
  });
});

describe('Vihreä tulos', () => {
  it('kokonainen turvallinen teksti -> VIHREÄ ja vakiohuomio', () => {
    const r = run('vesi, riisijauho, perunatärkkelys, rypsiöljy, suola, omenaviinietikka.');
    expect(r.light).toBe('GREEN');
    expect(r.headline).toBe('SOPII VALITTUUN RUOKAVALIOON');
    expect(r.footerNote).toBe(MESSAGES.safeFooter);
  });
});
