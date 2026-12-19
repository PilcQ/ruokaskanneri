import type { Product } from '@/domain/product';

import { applyPhoto } from '../ownCorrections';
import {
  clearSignedUrlCache,
  deleteOwnPhoto,
  listOwnPhotos,
  MAX_LOCAL_PHOTOS,
  PHOTO_PATH_RE,
  randomUuid,
  readOwnPhoto,
  saveOwnPhoto,
  sendPendingPhotos,
  signedPhotoUrl,
  syncPhotoStatuses,
} from '../productPhotos';
import type { GroupCorrection } from '../groups';

jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

function memStore() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: async (k: string) => {
      data.delete(k);
    },
  };
}

const GTIN = '6412345678907';
const cfg = { url: 'https://x.supabase.co', key: 'pk' };
const uuid = () => '11111111-2222-4333-8444-555555555555';
const PATH = `${GTIN}/11111111-2222-4333-8444-555555555555.jpg`;
const JPEG_B64 = btoa('\xff\xd8\xff\xe0jpeg');

type Call = { url: string; init?: RequestInit };
function fakeFetch(handler: (c: Call) => { status: number; body?: unknown }) {
  const calls: Call[] = [];
  const impl = (async (url: string, init?: RequestInit) => {
    const c = { url: String(url), init };
    calls.push(c);
    const r = handler(c);
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      json: async () => r.body,
    } as Response;
  }) as unknown as typeof fetch;
  return { calls, impl };
}

const product = (over: Partial<Product> = {}): Product => ({
  gtin: GTIN,
  name: 'Ruisleipä',
  brand: null,
  ingredientsText: 'ruis',
  ingredientsLang: 'fi',
  manufacturingPlacesTags: [],
  originsTags: [],
  countriesTags: [],
  tracesTags: [],
  allergensTags: [],
  imageUrl: null,
  source: 'supabase',
  verificationStatus: 'community_verified',
  ocrUncertain: false,
  ingredientsUpdatedAt: null,
  ...over,
});

describe('randomUuid', () => {
  it('makes paths the server accepts', () => {
    for (let i = 0; i < 50; i++) expect(PHOTO_PATH_RE.test(`${GTIN}/${randomUuid()}.jpg`)).toBe(true);
  });
});

describe('saving and sending', () => {
  it('keeps a local copy and sends: upload then submit_photo', async () => {
    const store = memStore();
    await saveOwnPhoto(GTIN, JPEG_B64, { store, uuid, cfg });
    const local = await readOwnPhoto(GTIN, store);
    expect(local).toMatchObject({ path: PATH, status: 'local' });
    expect(local?.dataUri).toBe(`data:image/jpeg;base64,${JPEG_B64}`);

    const f = fakeFetch((c) => (c.url.includes('/rpc/submit_photo') ? { status: 200, body: 42 } : { status: 200 }));
    const r = await sendPendingPhotos({ store, cfg, fetchImpl: f.impl, getToken: async () => 'tok' });
    expect(r).toEqual({ sent: 1, pending: 0 });
    expect(f.calls[0].url).toBe(`${cfg.url}/storage/v1/object/product-photos/${PATH}`);
    expect((f.calls[0].init?.headers as Record<string, string>)['Content-Type']).toBe('image/jpeg');
    expect((f.calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(f.calls[0].init?.body).toBeInstanceOf(Uint8Array);
    expect(JSON.parse(String(f.calls[1].init?.body))).toEqual({ p_gtin: GTIN, p_path: PATH });
    expect(await readOwnPhoto(GTIN, store)).toMatchObject({ status: 'pending', remoteId: 42 });
  });

  it('stays queued when offline and treats an earlier upload (409) as done', async () => {
    const store = memStore();
    await saveOwnPhoto(GTIN, JPEG_B64, { store, uuid, cfg });
    const offline = (async () => {
      throw new Error('net');
    }) as unknown as typeof fetch;
    expect(await sendPendingPhotos({ store, cfg, fetchImpl: offline, getToken: async () => 'tok' })).toEqual({
      sent: 0,
      pending: 1,
    });
    const f = fakeFetch((c) => (c.url.includes('/rpc/') ? { status: 200, body: 7 } : { status: 409 }));
    expect(await sendPendingPhotos({ store, cfg, fetchImpl: f.impl, getToken: async () => 'tok' })).toEqual({
      sent: 1,
      pending: 0,
    });
  });

  it('marks a refused photo rejected instead of retrying forever', async () => {
    const store = memStore();
    await saveOwnPhoto(GTIN, JPEG_B64, { store, uuid, cfg });
    const f = fakeFetch((c) => (c.url.includes('/rpc/') ? { status: 400 } : { status: 200 }));
    await sendPendingPhotos({ store, cfg, fetchImpl: f.impl, getToken: async () => 'tok' });
    expect((await readOwnPhoto(GTIN, store))?.status).toBe('rejected');
  });

  it('keeps local copies only for the newest photos (unsent ones are kept)', async () => {
    const store = memStore();
    let t = 0;
    const now = () => new Date(Date.UTC(2026, 0, 1, 0, 0, t++));
    for (let i = 0; i < MAX_LOCAL_PHOTOS + 2; i++) {
      const g = String(10000000 + i);
      await saveOwnPhoto(g, JPEG_B64, { store, uuid, cfg: null, now });
      if (i < 2) await syncPhotoStatuses([], store); // nothing sent: stays local
    }
    expect((await listOwnPhotos(store)).length).toBe(MAX_LOCAL_PHOTOS + 2);
    expect(await store.getItem('ruokaskanneri/ownPhotoData/v1/10000000')).not.toBeNull();
  });
});

describe('statuses and removal', () => {
  it('derives approved from a missing row', async () => {
    const store = memStore();
    await saveOwnPhoto(GTIN, JPEG_B64, { store, uuid, cfg });
    const f = fakeFetch((c) => (c.url.includes('/rpc/') ? { status: 200, body: 5 } : { status: 200 }));
    await sendPendingPhotos({ store, cfg, fetchImpl: f.impl, getToken: async () => 'tok' });
    await syncPhotoStatuses([{ id: 5, status: 'pending' }], store);
    expect((await readOwnPhoto(GTIN, store))?.status).toBe('pending');
    await syncPhotoStatuses([], store);
    expect((await readOwnPhoto(GTIN, store))?.status).toBe('approved');
  });

  it('withdraws a pending photo from the server when deleted', async () => {
    const store = memStore();
    await saveOwnPhoto(GTIN, JPEG_B64, { store, uuid, cfg });
    const f = fakeFetch((c) => (c.url.includes('/rpc/') ? { status: 200, body: 9 } : { status: 200 }));
    const deps = { store, cfg, fetchImpl: f.impl, getToken: async () => 'tok' };
    await sendPendingPhotos(deps);
    await deleteOwnPhoto(GTIN, deps);
    expect(await readOwnPhoto(GTIN, store)).toBeNull();
    const deletes = f.calls.filter((c) => c.init?.method === 'DELETE').map((c) => c.url);
    expect(deletes).toEqual([
      `${cfg.url}/rest/v1/submissions?id=eq.9&status=eq.pending`,
      `${cfg.url}/storage/v1/object/product-photos/${PATH}`,
    ]);
  });
});

describe('signedPhotoUrl', () => {
  beforeEach(clearSignedUrlCache);
  it('builds the full address and caches it', async () => {
    const f = fakeFetch(() => ({ status: 200, body: { signedURL: `/object/sign/product-photos/${PATH}?token=abc` } }));
    const deps = { cfg, fetchImpl: f.impl, getToken: async () => 'tok' };
    expect(await signedPhotoUrl(PATH, deps)).toBe(`${cfg.url}/storage/v1/object/sign/product-photos/${PATH}?token=abc`);
    await signedPhotoUrl(PATH, deps);
    expect(f.calls).toHaveLength(1);
    expect(JSON.parse(String(f.calls[0].init?.body))).toEqual({ expiresIn: 3600 });
  });
  it('refuses odd paths', async () => {
    expect(await signedPhotoUrl('../secret', { cfg, getToken: async () => 'tok' })).toBeNull();
  });
});

describe('applyPhoto', () => {
  const found = (p: Partial<Product> = {}) => ({ status: 'found' as const, product: product(p) });
  const own = (status: 'local' | 'pending' | 'approved' | 'rejected') => ({
    gtin: GTIN,
    path: PATH,
    savedAt: '2026-12-19T10:00:00Z',
    status,
    dataUri: 'data:image/jpeg;base64,AAA',
  });
  const group: GroupCorrection[] = [
    {
      id: 3,
      gtin: GTIN,
      name: null,
      ingredientsText: null,
      originZone: null,
      originCountry: null,
      userConfirmed: true,
      ocrUncertain: false,
      createdAt: '2026-12-19T09:00:00Z',
      photoPath: `${GTIN}/aaaaaaaa-2222-4333-8444-555555555555.jpg`,
      by: 'Äiti',
    },
  ];

  it('never covers a database picture', () => {
    const r = applyPhoto(found({ imageUrl: 'https://img/x.jpg' }), own('pending'), group);
    expect(r.status === 'found' && r.product.userPhoto).toBeUndefined();
  });
  it('prefers own, then group, then approved', () => {
    const a = applyPhoto(found({ imagePath: 'approved.jpg' }), own('local'), group);
    expect(a.status === 'found' && a.product.userPhoto).toEqual({
      dataUri: own('local').dataUri,
      path: null,
      scope: 'own',
    });
    const b = applyPhoto(found({ imagePath: 'approved.jpg' }), null, group);
    expect(b.status === 'found' && b.product.userPhoto).toMatchObject({ scope: 'group', by: 'Äiti' });
    const c = applyPhoto(found({ imagePath: 'approved.jpg' }), own('approved'), []);
    expect(c.status === 'found' && c.product.userPhoto).toEqual({ dataUri: null, path: 'approved.jpg' });
  });
  it('does not make an unknown product known', () => {
    expect(applyPhoto({ status: 'not_found', gtin: GTIN }, own('pending'), group).status).toBe('not_found');
  });
});
