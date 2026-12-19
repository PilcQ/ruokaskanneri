import { splitByHighlights } from '../IngredientText';

it('splitByHighlights jakaa tekstin korostuksiin', () => {
  expect(splitByHighlights('a vehnä b', [{ start: 2, end: 7, type: 'forbidden' }])).toEqual([
    { text: 'a ' },
    { text: 'vehnä', type: 'forbidden' },
    { text: ' b' },
  ]);
});
