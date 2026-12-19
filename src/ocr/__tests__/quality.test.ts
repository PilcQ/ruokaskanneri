import { assessOcrQuality, joinLines } from '@/ocr/quality';

const good = [
  { text: 'Ainesosat: vehnäjauho, vesi, rypsiöljy,', confidence: 0.97 },
  { text: 'sokeri, suola, hiiva. Saattaa sisältää', confidence: 0.95 },
  { text: 'seesaminsiemeniä.', confidence: 0.93 },
];

describe('assessOcrQuality', () => {
  it('accepts a clear, confident ingredient list', () => {
    const q = assessOcrQuality(good);
    expect(q.acceptable).toBe(true);
    expect(q.reasons).toEqual([]);
    expect(q.confidence).toBeGreaterThan(0.9);
    expect(q.text).toBe(
      'Ainesosat: vehnäjauho, vesi, rypsiöljy, sokeri, suola, hiiva. Saattaa sisältää seesaminsiemeniä.',
    );
  });

  it('rejects empty text', () => {
    expect(assessOcrQuality([]).reasons).toEqual(['NO_TEXT']);
    expect(assessOcrQuality([{ text: '  ', confidence: 0.9 }]).reasons).toEqual(['NO_TEXT']);
  });

  it('rejects low average confidence', () => {
    const q = assessOcrQuality(good.map((l) => ({ ...l, confidence: 0.6 })));
    expect(q.acceptable).toBe(false);
    expect(q.reasons).toContain('LOW_CONFIDENCE');
  });

  it('rejects when a badly read line holds a real share of the text', () => {
    const lines = [...good.slice(0, 2), { text: 'kauraa, ohraa ja speltti', confidence: 0.3 }];
    const q = assessOcrQuality(lines);
    expect(q.reasons).toContain('LOW_CONFIDENCE_LINES');
  });

  it('rejects garbage characters', () => {
    const q = assessOcrQuality([{ text: 'Ainesosat: v€hn@#jau{}ho, ve$i, ~~su|ola ^^ §§ ¤¤', confidence: 0.9 }]);
    expect(q.reasons).toContain('GARBAGE_CHARS');
  });

  it('rejects too few words and text that does not look like a label', () => {
    const q = assessOcrQuality([{ text: 'Paras ennen', confidence: 0.99 }]);
    expect(q.reasons).toEqual(expect.arrayContaining(['TOO_FEW_WORDS', 'NO_LABEL_STRUCTURE']));
  });

  it('accepts a list without a heading when it is clearly a comma list', () => {
    const q = assessOcrQuality([{ text: 'riisijauho, maissitärkkelys, sokeri, suola, kasviöljy', confidence: 0.95 }]);
    expect(q.hasLabelStructure).toBe(true);
    expect(q.acceptable).toBe(true);
  });

  it('does not trust a read without confidence values', () => {
    const q = assessOcrQuality(good.map(({ text }) => ({ text })));
    expect(q.confidence).toBeUndefined();
    expect(q.reasons).toContain('NO_CONFIDENCE');
  });
});

describe('joinLines', () => {
  it('keeps a hyphen at a line end so no words merge silently', () => {
    // "ohra-" + "ja vehnäjauho" must not become "ohraja", which would hide barley.
    expect(joinLines([{ text: 'sokeri, ohra-' }, { text: 'ja vehnäjauho' }])).toBe('sokeri, ohra- ja vehnäjauho');
  });
});
