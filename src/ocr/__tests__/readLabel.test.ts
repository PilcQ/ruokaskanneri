import { evaluateIngredients } from '@/engine/allergenEngine';
import { defaultCeliacProfile, defaultWheatProfile } from '@/engine/profiles';
import { readIngredientLabel, type LabelReaderDeps, type ReadStage } from '@/ocr/readLabel';
import { VisionError, type VisionTranscription } from '@/services/visionTranscribe';

const image = { uri: 'file:///photo.jpg', vision: { base64: 'AAAA', mimeType: 'image/jpeg' as const } };
const goodLines = [
  { text: 'Ainesosat: riisijauho, vesi, rypsiöljy,', confidence: 0.96 },
  { text: 'sokeri, suola, hiiva.', confidence: 0.95 },
];
const poorLines = [{ text: 'Ainesosat: r!isi j@uho, v', confidence: 0.4 }];
const cloudText: VisionTranscription = {
  text: 'Ainesosat: riisijauho, vesi, [EPÄSELVÄ], suola.',
  isUncertain: true,
  uncertainWords: ['[EPÄSELVÄ]'],
  ingredientListFound: true,
};

function deps(over: Partial<LabelReaderDeps>, stages: ReadStage[] = []): LabelReaderDeps {
  return { native: null, cloud: null, onStage: (s) => stages.push(s), ...over };
}

describe('readIngredientLabel', () => {
  it('uses the on-device read when it is good, without calling the cloud', async () => {
    const cloud = jest.fn();
    const r = await readIngredientLabel(image, deps({ native: async () => ({ lines: goodLines }), cloud }));
    expect(r).toMatchObject({ ok: true, source: 'ocr', isUncertain: false });
    expect(cloud).not.toHaveBeenCalled();
  });

  it('falls back to the cloud when the on-device read is poor, and shows the refine stage', async () => {
    const stages: ReadStage[] = [];
    const r = await readIngredientLabel(
      image,
      deps({ native: async () => ({ lines: poorLines }), cloud: async () => cloudText }, stages),
    );
    expect(r).toMatchObject({ ok: true, source: 'vision', isUncertain: true, text: cloudText.text });
    expect(stages).toEqual(['reading', 'refining']);
  });

  it('goes straight to the cloud in Expo Go / web, showing only the reading stage', async () => {
    const stages: ReadStage[] = [];
    const r = await readIngredientLabel(image, deps({ cloud: async () => ({ ...cloudText, isUncertain: false }) }, stages));
    expect(r).toMatchObject({ ok: true, source: 'vision', isUncertain: false });
    expect(stages).toEqual(['reading']);
  });

  it('falls back to the cloud when the on-device reader throws', async () => {
    const r = await readIngredientLabel(
      image,
      deps({ native: async () => Promise.reject(new Error('boom')), cloud: async () => cloudText }),
    );
    expect(r).toMatchObject({ ok: true, source: 'vision' });
  });

  it('shows a poor on-device read as uncertain when the cloud fails', async () => {
    const r = await readIngredientLabel(
      image,
      deps({
        native: async () => ({ lines: poorLines }),
        cloud: async () => Promise.reject(new VisionError('NETWORK', 'offline')),
      }),
    );
    expect(r).toMatchObject({ ok: true, source: 'ocr', isUncertain: true, cloudFailed: 'NETWORK' });
  });

  it('shows a poor on-device read as uncertain when the cloud is not configured', async () => {
    const r = await readIngredientLabel(image, deps({ native: async () => ({ lines: poorLines }) }));
    expect(r).toMatchObject({ ok: true, isUncertain: true, cloudFailed: 'NOT_CONFIGURED' });
  });

  it('reports the cloud error when there is nothing else to show', async () => {
    const r = await readIngredientLabel(
      image,
      deps({ cloud: async () => Promise.reject(new VisionError('LIMIT', 'limit')) }),
    );
    expect(r).toEqual({ ok: false, reason: 'LIMIT' });
  });

  it('reports UNAVAILABLE when there is no reader at all', async () => {
    expect(await readIngredientLabel(image, deps({}))).toEqual({ ok: false, reason: 'UNAVAILABLE' });
  });

  it('reports NO_TEXT when the cloud finds no ingredient list', async () => {
    const r = await readIngredientLabel(
      image,
      deps({ cloud: async () => ({ text: '', isUncertain: true, uncertainWords: [], ingredientListFound: false }) }),
    );
    expect(r).toEqual({ ok: false, reason: 'NO_TEXT' });
  });
});

describe('photo reads in the rule engine', () => {
  it('never shows GREEN for an uncertain cloud read of a safe-looking list', async () => {
    const r = await readIngredientLabel(
      image,
      deps({ cloud: async () => ({ ...cloudText, text: 'Ainesosat: riisijauho, vesi, suola, sokeri.', isUncertain: true }) }),
    );
    if (!r.ok) throw new Error('expected a read');
    const result = evaluateIngredients(
      { text: r.text, source: r.source, ocrConfidence: r.ocrConfidence, isUncertain: r.isUncertain },
      defaultWheatProfile(),
    );
    expect(result.light).not.toBe('GREEN');
  });

  it('still finds wheat and barley across a hyphenated line break', () => {
    const text = 'Ainesosat: vehnä- jauho, sokeri, ohra- ja maissitärkkelys.';
    expect(evaluateIngredients({ text, source: 'ocr', ocrConfidence: 0.95 }, defaultWheatProfile()).light).toBe('RED');
    const celiac = evaluateIngredients({ text: 'riisi, sokeri, ohra- ja maissitärkkelys', source: 'ocr', ocrConfidence: 0.95 }, defaultCeliacProfile());
    expect(celiac.light).toBe('RED');
  });
});
