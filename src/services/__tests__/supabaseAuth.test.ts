import { getSession } from '../supabaseAuth';

// jest.mock is hoisted above the imports by babel-jest.
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const cfg = { url: 'https://x.supabase.co', key: 'sb_publishable_abc' };

function memStore(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: async (k: string) => data[k] ?? null,
    setItem: async (k: string, v: string) => {
      data[k] = v;
    },
    removeItem: async (k: string) => {
      delete data[k];
    },
  };
}

const ok = (body: object) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;
const fail = (status: number, body: object) => ({ ok: false, status, json: async () => body }) as unknown as Response;
const tokenBody = (n: string) => ({
  access_token: `at-${n}`,
  refresh_token: `rt-${n}`,
  expires_in: 3600,
  user: { id: `user-${n}` },
});
const NOW = 1_800_000_000_000;

describe('Anonyymi kirjautuminen', () => {
  it('luo uuden anonyymin käyttäjän ja tallentaa istunnon', async () => {
    const store = memStore();
    const fetchImpl = jest.fn(async () => ok(tokenBody('1')));
    const r = await getSession(cfg, { store, fetchImpl, now: () => NOW });
    expect(r.ok && r.session.userId).toBe('user-1');
    const [url, init] = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit]);
    expect(url).toBe('https://x.supabase.co/auth/v1/signup');
    expect((init.headers as Record<string, string>).apikey).toBe('sb_publishable_abc');
    expect(JSON.parse(init.body as string)).toEqual({ data: {} });
    expect(Object.keys(store.data)).toHaveLength(1);
  });

  it('käyttää voimassa olevaa istuntoa ilman verkkoa', async () => {
    const store = memStore();
    await getSession(cfg, { store, fetchImpl: jest.fn(async () => ok(tokenBody('1'))), now: () => NOW });
    const fetchImpl = jest.fn();
    const r = await getSession(cfg, { store, fetchImpl, now: () => NOW + 10 * 60_000 });
    expect(r.ok && r.session.accessToken).toBe('at-1');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('uusii vanhentuneen istunnon refresh tokenilla (sama käyttäjä)', async () => {
    const store = memStore();
    await getSession(cfg, { store, fetchImpl: jest.fn(async () => ok(tokenBody('1'))), now: () => NOW });
    const fetchImpl = jest.fn(async () => ok({ ...tokenBody('2'), user: { id: 'user-1' } }));
    const r = await getSession(cfg, { store, fetchImpl, now: () => NOW + 2 * 3600_000 });
    expect(r.ok && r.session).toMatchObject({ accessToken: 'at-2', userId: 'user-1' });
    const [url, init] = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit]);
    expect(url).toContain('/auth/v1/token?grant_type=refresh_token');
    expect(JSON.parse(init.body as string)).toEqual({ refresh_token: 'rt-1' });
  });

  it('epäonnistunut uusinta -> uusi anonyymi käyttäjä', async () => {
    const store = memStore();
    await getSession(cfg, { store, fetchImpl: jest.fn(async () => ok(tokenBody('1'))), now: () => NOW });
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(fail(400, { msg: 'Invalid Refresh Token' }))
      .mockResolvedValueOnce(ok(tokenBody('3')));
    const r = await getSession(cfg, { store, fetchImpl, now: () => NOW + 2 * 3600_000 });
    expect(r.ok && r.session.userId).toBe('user-3');
  });

  it('verkkovirhe uusinnassa ei hävitä nykyistä käyttäjää', async () => {
    const store = memStore();
    await getSession(cfg, { store, fetchImpl: jest.fn(async () => ok(tokenBody('1'))), now: () => NOW });
    const before = JSON.stringify(store.data);
    const fetchImpl = jest.fn(async () => {
      throw new Error('offline');
    });
    const r = await getSession(cfg, { store, fetchImpl, now: () => NOW + 2 * 3600_000 });
    expect(r).toMatchObject({ ok: false, reason: 'network' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(store.data)).toBe(before);
  });

  it('tunnistaa, jos anonyymi kirjautuminen on pois päältä Supabasessa', async () => {
    const fetchImpl = jest.fn(async () =>
      fail(422, { error_code: 'anonymous_provider_disabled', msg: 'Anonymous sign-ins are disabled' }),
    );
    const r = await getSession(cfg, { store: memStore(), fetchImpl, now: () => NOW });
    expect(r).toMatchObject({ ok: false, reason: 'disabled' });
  });
});
