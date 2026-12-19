import { evaluateIngredients } from '../allergenEngine';
import type { AllergenId, UserProfile } from '../types';

const profile = (a: AllergenId): UserProfile => ({
  id: 't',
  name: 't',
  allergens: [a],
  wheatStrictness: 'STRICT_WHEAT_ALLERGY',
  traceSetting: 'RED',
  extras: [],
  customAvoid: [],
});
const run = (text: string, a: AllergenId) => evaluateIngredients({ text, source: 'database' }, profile(a));

describe('EU:n loput pakolliset allergeenit', () => {
  it.each<[string, AllergenId]>([
    ['sinisimpukka, vesi, suola', 'mollusc'],
    ['mustekala, öljy', 'mollusc'],
    ['kalmarirenkaat, korppujauho', 'mollusc'],
    ['osterikastike, sokeri', 'mollusc'],
    ['nilviäiset', 'mollusc'],
    ['etanat, voi, valkosipuli', 'mollusc'],
    ['juuriselleri, porkkana', 'celery'],
    ['mausteet (selleri, pippuri)', 'celery'],
    ['celery salt', 'celery'],
    ['vesi, sinappi, etikka', 'mustard'],
    ['sinapinsiemen, suola', 'mustard'],
    ['senap, socker', 'mustard'],
    ['lupiinijauho, vehnäjauho', 'lupin'],
    ['lupin flour', 'lupin'],
    ['rusinat, säilöntäaine (rikkidioksidi)', 'sulphites'],
    ['viini (sisältää sulfiitteja)', 'sulphites'],
    ['kuivattu aprikoosi, säilöntäaine E220', 'sulphites'],
    ['natriummetabisulfiitti (E 223)', 'sulphites'],
    ['säilöntäaine e228', 'sulphites'],
  ])('%s -> PUNAINEN (%s)', (text, a) => {
    expect(run(text, a).light).toBe('RED');
  });

  it.each<[string, AllergenId]>([
    ['osterivinokas, sipuli, öljy', 'mollusc'],
    ['kala, peruna', 'mollusc'],
    ['säilöntäaine E200, E202', 'sulphites'],
    ['E2200', 'sulphites'],
    ['peruna, suola, rypsiöljy', 'celery'],
    ['peruna, suola, rypsiöljy', 'mustard'],
    ['peruna, suola, rypsiöljy', 'lupin'],
  ])('%s -> ei osumaa (%s)', (text, a) => {
    expect(run(text, a).findings.filter((f) => f.kind === 'CONTAINS')).toHaveLength(0);
  });

  it('OFF:n allergeenitagi toimii varmistuksena', () => {
    const r = evaluateIngredients(
      { text: 'vesi, suola', source: 'database', declaredAllergenTags: ['en:mustard'] },
      profile('mustard'),
    );
    expect(r.light).toBe('RED');
  });
});
