import { evaluateIngredients } from '../allergenEngine';
import { EXAMPLES } from '../examples';
import { defaultCeliacProfile, defaultWheatProfile } from '../profiles';

const expectedStrict: Record<string, string> = {
  'Ruisleipä (vehnää)': 'CONTAINS',
  'Piilovehnä: maltodekstriini': 'UNCLEAR_ORIGIN',
  'Turvalliset alkuperät': 'SAFE',
  'Gluteeniton vehnätärkkelys': 'CONTAINS',
  'Väkiviinaetikka + sorbitoli': 'UNCLEAR_ORIGIN',
  Hedelmäsokeri: 'UNCLEAR_ORIGIN',
  'Saattaa sisältää vehnää': 'TRACE_RED',
  'Kuvasta luettu, epäselvä kohta': 'UNCERTAIN_READ',
  'Kuvasta luettu, katkennut': 'UNCERTAIN_READ',
  'Sopii (vihreä)': 'SAFE',
};

describe('Sovelluksen esimerkkitekstit', () => {
  it.each(EXAMPLES.map((e) => [e.title, e] as const))('%s (tiukka vehnäallergia)', (title, ex) => {
    const r = evaluateIngredients(ex, defaultWheatProfile());
    expect(r.status).toBe(expectedStrict[title]);
  });

  it('keliaakikolle maltodekstriini ja gluteeniton vehnätärkkelys ovat vihreitä', () => {
    const celiac = defaultCeliacProfile();
    for (const title of ['Piilovehnä: maltodekstriini', 'Gluteeniton vehnätärkkelys', 'Hedelmäsokeri']) {
      const ex = EXAMPLES.find((e) => e.title === title)!;
      expect(evaluateIngredients(ex, celiac).light).toBe('GREEN');
    }
  });
});
