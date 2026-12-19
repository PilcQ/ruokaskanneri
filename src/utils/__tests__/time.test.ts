import { formatRelativeFi } from '../time';

const now = new Date(2026, 11, 19, 18, 0, 0);

describe('formatRelativeFi', () => {
  it('handles recent times', () => {
    expect(formatRelativeFi(new Date(2026, 11, 19, 17, 59, 40).toISOString(), now)).toBe('juuri nyt');
    expect(formatRelativeFi(new Date(2026, 11, 19, 17, 55).toISOString(), now)).toBe('5 min sitten');
  });
  it('says today and yesterday', () => {
    expect(formatRelativeFi(new Date(2026, 11, 19, 9, 5).toISOString(), now)).toMatch(/^tänään /);
    expect(formatRelativeFi(new Date(2026, 11, 18, 9, 5).toISOString(), now)).toMatch(/^eilen /);
  });
  it('falls back to a date', () => {
    expect(formatRelativeFi(new Date(2026, 2, 12, 9, 5).toISOString(), now)).toBe('12.3.2026');
  });
  it('ignores bad input', () => {
    expect(formatRelativeFi('nope', now)).toBe('');
  });
});
