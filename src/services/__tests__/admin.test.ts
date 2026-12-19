import { approveParts, checkAdmin, fetchPendingQueue, partsOf, reviewSubmission, wasAdmin } from '../admin';

jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

function memStore() {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

const cfg = { url: 'https://x.supabase.co', key: 'pk' };
const session = async () => ({ accessToken: 'tok', userId: 'u-1' });

function fakeFetch(handler: (url: string, body: unknown) => { status: number; body?: unknown }) {
  const calls: { url: string; body: unknown; auth?: string }[] = [];
  const impl = (async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, body, auth: (init?.headers as Record<string, string>)?.Authorization });
    const r = handler(url, body);
    return { ok: r.status < 300, status: r.status, json: async () => r.body } as Response;
  }) as unknown as typeof fetch;
  return { calls, impl };
}

describe('admin service', () => {
  it('checks admin status and remembers it', async () => {
    const store = memStore();
    const f = fakeFetch(() => ({ status: 200, body: true }));
    expect(await checkAdmin({ cfg, session, store, fetchImpl: f.impl })).toEqual({ status: 'admin', userId: 'u-1' });
    expect(f.calls[0].url).toBe(`${cfg.url}/rest/v1/rpc/am_i_admin`);
    expect(f.calls[0].auth).toBe('Bearer tok');
    expect(await wasAdmin(store)).toBe(true);
  });

  it('reports offline without a backend or session', async () => {
    expect(await checkAdmin({ cfg: null })).toEqual({ status: 'offline' });
    expect(await checkAdmin({ cfg, session: async () => null })).toEqual({ status: 'offline' });
  });

  it('maps the queue', async () => {
    const f = fakeFetch(() => ({
      status: 200,
      body: [
        {
          id: 3,
          gtin: '6412345678907',
          name: 'Leipä',
          ingredients_text: 'ruis',
          origin_zone: 'FINLAND',
          origin_country: 'FI',
          photo_path: null,
          user_confirmed: true,
          ocr_uncertain: false,
          created_at: '2026-12-19T10:00:00Z',
          current_ingredients_text: 'vehnä',
          current_origin_zone: null,
        },
      ],
    }));
    const q = await fetchPendingQueue({ cfg, session, fetchImpl: f.impl });
    expect(q?.[0]).toMatchObject({ id: 3, originCountry: 'FI', currentIngredientsText: 'vehnä' });
  });

  it('returns null when the queue is refused (not an admin)', async () => {
    const f = fakeFetch(() => ({ status: 403 }));
    expect(await fetchPendingQueue({ cfg, session, fetchImpl: f.impl })).toBeNull();
  });

  it('sends the reason only for a rejection', async () => {
    const f = fakeFetch(() => ({ status: 200, body: {} }));
    await reviewSubmission(3, true, 'ignored', { cfg, session, fetchImpl: f.impl });
    await reviewSubmission(4, false, 'Väärä tuote', { cfg, session, fetchImpl: f.impl });
    expect(f.calls.map((c) => c.body)).toEqual([
      { p_id: 3, p_approve: true, p_reason: null },
      { p_id: 4, p_approve: false, p_reason: 'Väärä tuote' },
    ]);
  });

  it('lists parts and approves only the chosen ones', async () => {
    expect(partsOf({ ingredientsText: 'x', originZone: 'EUROPE', photoPath: null })).toEqual(['ingredients', 'origin']);
    const f = fakeFetch(() => ({ status: 200, body: {} }));
    expect(await approveParts(3, ['origin'], { cfg, session, fetchImpl: f.impl })).toBe(true);
    expect(f.calls[0].url).toBe(`${cfg.url}/rest/v1/rpc/review_submission_parts`);
    expect(f.calls[0].body).toEqual({ p_id: 3, p_parts: ['origin'] });
  });
});
