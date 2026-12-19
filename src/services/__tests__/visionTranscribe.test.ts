import { parseVisionResponse, transcribeWithVision, VisionError } from '@/services/visionTranscribe';

const config = { url: 'https://example.supabase.co', key: 'sb_publishable_test' };
const image = { base64: 'AAAA', mimeType: 'image/jpeg' as const };

function fakeFetch(status: number, body: unknown) {
  return jest.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
}

describe('transcribeWithVision', () => {
  it('posts the image with the publishable key in the apikey header only', async () => {
    const f = fakeFetch(200, { text: 'riisi, vesi', is_uncertain: false, uncertain_words: [], ingredient_list_found: true });
    const r = await transcribeWithVision(image, config, f);
    expect(r).toEqual({ text: 'riisi, vesi', isUncertain: false, uncertainWords: [], ingredientListFound: true });
    const [url, init] = (f as jest.Mock).mock.calls[0];
    expect(url).toBe('https://example.supabase.co/functions/v1/ocr-transcribe');
    expect(init.headers).toEqual({ apikey: 'sb_publishable_test', 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body)).toEqual({ image_base64: 'AAAA', media_type: 'image/jpeg' });
  });

  it.each([
    [429, 'LIMIT'],
    [413, 'REJECTED'],
    [422, 'REJECTED'],
    [503, 'SERVER'],
  ])('maps HTTP %i to %s', async (status, code) => {
    await expect(transcribeWithVision(image, config, fakeFetch(status, {}))).rejects.toMatchObject({ code });
  });

  it('maps a network failure to NETWORK', async () => {
    const f = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    await expect(transcribeWithVision(image, config, f)).rejects.toBeInstanceOf(VisionError);
    await expect(transcribeWithVision(image, config, f)).rejects.toMatchObject({ code: 'NETWORK' });
  });
});

describe('parseVisionResponse', () => {
  it('marks text with [EPÄSELVÄ] uncertain even if the server said otherwise', () => {
    const r = parseVisionResponse({ text: 'vehnä[EPÄSELVÄ], vesi', is_uncertain: false, ingredient_list_found: true });
    expect(r.isUncertain).toBe(true);
  });

  it('lists only real words to check, not the marker itself', () => {
    const r = parseVisionResponse({ text: 'x', is_uncertain: true, uncertain_words: ['[EPÄSELVÄ]', 'rypsiöljy', ''] });
    expect(r.uncertainWords).toEqual(['rypsiöljy']);
  });

  it('marks a missing ingredient list uncertain', () => {
    expect(parseVisionResponse({ text: 'x y z', is_uncertain: false, ingredient_list_found: false }).isUncertain).toBe(true);
  });

  it('rejects malformed bodies', () => {
    expect(() => parseVisionResponse({ text: 1 })).toThrow(VisionError);
    expect(() => parseVisionResponse(null)).toThrow(VisionError);
  });
});
