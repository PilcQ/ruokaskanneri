import type { Product } from '@/domain/product';

import {
  createInvite,
  fetchMyGroup,
  formatInviteCode,
  inviteLink,
  joinGroup,
  parseInviteInput,
  readGroupCorrections,
  refreshGroupCorrections,
} from '../groups';
import { applyGroupCorrection, applyOwnCorrection } from '../ownCorrections';

// jest.mock is hoisted above the imports by babel-jest.
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const cfg = { url: 'https://x.supabase.co', key: 'k' };
const session = async () => ({ accessToken: 'tok', userId: 'me' });
const res = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

function memStore() {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

describe('Kutsukoodit', () => {
  it('muotoilu, linkki ja liitetyn tekstin tulkinta', () => {
    expect(formatInviteCode('0a1b2c3d4e')).toBe('0A1B2-C3D4E');
    expect(inviteLink('0A1B2-C3D4E')).toBe('https://pilcq.github.io/ruokaskanneri-web/liity?koodi=0A1B2C3D4E');
    expect(parseInviteInput('0a1b2-c3d4e')).toBe('0A1B2C3D4E');
    expect(parseInviteInput('Liity: https://pilcq.github.io/ruokaskanneri-web/liity?koodi=0A1B2C3D4E kiitos')).toBe(
      '0A1B2C3D4E',
    );
    expect(parseInviteInput('12345')).toBeNull();
  });
});

describe('Ryhmäpalvelu', () => {
  it('liittyminen kutsuu RPC:tä käyttäjän tokenilla ja tunnistaa vanhentuneen koodin', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(res(200, 'group-1'))
      .mockResolvedValueOnce(res(404, { message: 'invalid or expired invite' }));
    expect(await joinGroup('0A1B2C3D4E', 'Isä', { cfg, session, fetchImpl })).toEqual({ ok: true, value: 'group-1' });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://x.supabase.co/rest/v1/rpc/join_group');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body as string)).toEqual({ p_code: '0A1B2C3D4E', p_display_name: 'Isä' });
    expect(await joinGroup('0A1B2C3D4E', null, { cfg, session, fetchImpl })).toEqual({ ok: false, error: 'invalid-code' });
  });

  it('ilman palvelinta tai kirjautumista ei yritetä mitään', async () => {
    const fetchImpl = jest.fn();
    expect(await createInvite({ cfg: null, session, fetchImpl })).toEqual({ ok: false, error: 'no-backend' });
    expect(await createInvite({ cfg, session: async () => null, fetchImpl })).toEqual({ ok: false, error: 'offline' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('oma ryhmä: jäsenet, oma rivi ja omistajuus', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(
      res(200, [
        { user_id: 'me', group_id: 'g', role: 'owner', display_name: 'Äiti', joined_at: '2026-12-19T10:00:00Z' },
        { user_id: 'b', group_id: 'g', role: 'member', display_name: null, joined_at: '2026-12-19T11:00:00Z' },
      ]),
    );
    const r = await fetchMyGroup({ cfg, session, fetchImpl });
    expect(r.ok && r.value).toMatchObject({ groupId: 'g', amOwner: true });
    expect(r.ok && r.value?.members.map((m) => m.isMe)).toEqual([true, false]);
    const none = await fetchMyGroup({ cfg, session, fetchImpl: jest.fn().mockResolvedValue(res(200, [])) });
    expect(none).toEqual({ ok: true, value: null });
  });

  it('ryhmän korjaukset: omat ja ryhmästä lähteneiden rivit jätetään pois, kopio puhelimeen', async () => {
    const store = memStore();
    const row = (id: number, user: string) => ({
      id,
      gtin: '6412345678907',
      user_id: user,
      name: 'Leipä',
      ingredients_text: 'ruis',
      origin_zone: null,
      origin_country: null,
      user_confirmed: true,
      ocr_uncertain: false,
      created_at: '2026-12-19T10:00:00Z',
    });
    const fetchImpl = jest.fn(async (url: string) =>
      url.includes('/submissions')
        ? res(200, [row(3, 'b'), row(2, 'me'), row(1, 'left')])
        : res(200, [
            { user_id: 'me', display_name: 'Äiti' },
            { user_id: 'b', display_name: 'Isä' },
          ]),
    );
    const list = await refreshGroupCorrections({ cfg, session, fetchImpl: fetchImpl as unknown as typeof fetch, store });
    expect(list?.map((g) => [g.id, g.by])).toEqual([[3, 'Isä']]);
    expect((await readGroupCorrections(store)).length).toBe(1);
  });
});

describe('Ryhmän korjaus tuotteen päällä', () => {
  const product: Product = {
    gtin: '6412345678907',
    name: 'Leipä',
    brand: null,
    ingredientsText: 'vehnäjauho',
    ingredientsLang: 'fi',
    manufacturingPlacesTags: [],
    originsTags: [],
    countriesTags: [],
    tracesTags: [],
    allergensTags: [],
    imageUrl: null,
    source: 'openfoodfacts',
    verificationStatus: 'external',
    ocrUncertain: false,
    ingredientsUpdatedAt: null,
  };
  const group = [
    {
      id: 9,
      gtin: product.gtin,
      name: null,
      ingredientsText: 'ruisjauho',
      originZone: 'EUROPE' as const,
      originCountry: 'DE',
      userConfirmed: true,
      ocrUncertain: false,
      createdAt: '2026-12-19T10:00:00Z',
      by: 'Isä',
    },
  ];

  it('näytetään Vain ryhmässä -tietona', () => {
    const r = applyGroupCorrection({ status: 'found', product }, group, product.gtin);
    expect(r.status === 'found' && r.product).toMatchObject({
      ingredientsText: 'ruisjauho',
      originCountry: 'DE',
      groupCorrection: { fields: ['ingredients', 'origin'], by: 'Isä' },
    });
    expect(r.status === 'found' && r.product.ownCorrection).toBeUndefined();
  });

  it('oma korjaus voittaa ryhmän korjauksen samassa kentässä', () => {
    const own = applyOwnCorrection(
      { status: 'found', product },
      {
        gtin: product.gtin,
        name: null,
        ingredientsText: 'oma teksti',
        originZone: null,
        originCountry: null,
        userConfirmed: true,
        ocrUncertain: false,
        savedAt: '2026-12-19T11:00:00Z',
      },
    );
    const r = applyGroupCorrection(own, group, product.gtin);
    expect(r.status === 'found' && r.product).toMatchObject({
      ingredientsText: 'oma teksti',
      originCountry: 'DE',
      ownCorrection: { fields: ['ingredients'] },
      groupCorrection: { fields: ['origin'] },
    });
  });
});
