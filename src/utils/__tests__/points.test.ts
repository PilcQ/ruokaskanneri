import { contributionPoints } from '../points';

describe('Pisteet', () => {
  it('vain hyväksytyt antavat pisteitä, hylätyt eivät vähennä', () => {
    expect(
      contributionPoints([{ status: 'approved' }, { status: 'approved' }, { status: 'rejected' }, { status: 'pending' }, {}]),
    ).toBe(20);
    expect(contributionPoints([])).toBe(0);
  });
});
