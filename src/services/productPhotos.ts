/**
 * The user's own product photo, for products that have no picture in the databases.
 *
 * Same visibility rule as other user additions (docs/kayttajien-lisaykset.md): the photo shows
 * at once to the user and their group, and to everyone after an admin approves it. Server side:
 * supabase/migrations/20261219170000_product_photos.sql (private bucket, signed URLs only).
 *
 * The phone keeps a small JPEG copy (data URI) of the newest photos so they show at once and offline.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { KeyValueStore } from './productCache';
import { getSession } from './supabaseAuth';
import { readSupabaseConfig, type SupabaseConfig } from './supabaseProducts';

const META_KEY = 'ruokaskanneri/ownPhotos/v1';
const DATA_PREFIX = 'ruokaskanneri/ownPhotoData/v1/';
export const PHOTO_BUCKET = 'product-photos';
/** Local copies kept on the phone; older photos are shown from the server. */
export const MAX_LOCAL_PHOTOS = 20;

export type PhotoStatus = 'local' | 'pending' | 'approved' | 'rejected';

export interface OwnPhoto {
  gtin: string;
  /** Storage path <gtin>/<uuid>.jpg (no user id in it). */
  path: string;
  savedAt: string;
  status: PhotoStatus;
  remoteId?: number;
}

type PhotoMap = Record<string, OwnPhoto>;

export interface PhotoDeps {
  cfg?: SupabaseConfig | null;
  store?: KeyValueStore;
  fetchImpl?: typeof fetch;
  getToken?: (cfg: SupabaseConfig) => Promise<string | null>;
  now?: () => Date;
  uuid?: () => string;
}

async function readMap(store: KeyValueStore): Promise<PhotoMap> {
  try {
    const raw = await store.getItem(META_KEY);
    return raw ? ((JSON.parse(raw) as PhotoMap) ?? {}) : {};
  } catch {
    return {};
  }
}

const writeMap = (store: KeyValueStore, m: PhotoMap) => store.setItem(META_KEY, JSON.stringify(m));

/** Random v4-style id for the file name. Access is guarded by the server's rules, not by the name. */
export function randomUuid(rand: () => number = Math.random): string {
  const h = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16));
  h[12] = '4';
  h[16] = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

export const PHOTO_PATH_RE = /^\d{8,14}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;

function defaults(deps: PhotoDeps) {
  return {
    cfg: deps.cfg === undefined ? readSupabaseConfig() : deps.cfg,
    store: deps.store ?? AsyncStorage,
    // Wrapped: calling the global fetch as a method of another object throws "Illegal invocation" in browsers.
    fetchImpl: deps.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init)),
    getToken:
      deps.getToken ??
      (async (cfg: SupabaseConfig) => {
        const r = await getSession(cfg);
        return r.ok ? r.session.accessToken : null;
      }),
    now: deps.now ?? (() => new Date()),
    uuid: deps.uuid ?? (() => randomUuid()),
  };
}

/**
 * Saves a photo (base64 JPEG, already resized) for a product and queues it for sending.
 * A new photo replaces the user's earlier one for the same product.
 */
export async function saveOwnPhoto(gtin: string, base64Jpeg: string, deps: PhotoDeps = {}): Promise<OwnPhoto> {
  const d = defaults(deps);
  const all = await readMap(d.store);
  const prev = all[gtin];
  if (prev && prev.status !== 'approved') await withdrawRemote(prev, d).catch(() => {});
  const photo: OwnPhoto = { gtin, path: `${gtin}/${d.uuid()}.jpg`, savedAt: d.now().toISOString(), status: 'local' };
  all[gtin] = photo;
  await d.store.setItem(DATA_PREFIX + gtin, `data:image/jpeg;base64,${base64Jpeg}`);
  // Keep local copies only for the newest photos.
  const sorted = Object.values(all).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  for (const old of sorted.slice(MAX_LOCAL_PHOTOS)) {
    // An unsent photo has no server copy: keep its data until it is sent.
    if (old.status !== 'local') await d.store.removeItem?.(DATA_PREFIX + old.gtin);
  }
  await writeMap(d.store, all);
  return photo;
}

export async function readOwnPhoto(
  gtin: string,
  store: KeyValueStore = AsyncStorage,
): Promise<(OwnPhoto & { dataUri: string | null }) | null> {
  const all = await readMap(store);
  const p = all[gtin];
  if (!p) return null;
  const dataUri = await store.getItem(DATA_PREFIX + gtin).catch(() => null);
  return { ...p, dataUri };
}

export async function listOwnPhotos(store: KeyValueStore = AsyncStorage): Promise<OwnPhoto[]> {
  return Object.values(await readMap(store)).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

function base64ToBytes(dataUri: string): Uint8Array {
  const b64 = dataUri.slice(dataUri.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

type Ctx = ReturnType<typeof defaults>;

async function authHeaders(d: Ctx) {
  if (!d.cfg) return null;
  const token = await d.getToken(d.cfg).catch(() => null);
  return token ? { cfg: d.cfg, h: { apikey: d.cfg.key, Authorization: `Bearer ${token}` } } : null;
}

/** Sends photos that are only on the phone: upload to Storage, then queue for review. */
export async function sendPendingPhotos(deps: PhotoDeps = {}): Promise<{ sent: number; pending: number }> {
  const d = defaults(deps);
  const all = await readMap(d.store);
  const waiting = Object.values(all).filter((p) => p.status === 'local');
  if (!waiting.length) return { sent: 0, pending: 0 };
  const a = await authHeaders(d);
  if (!a) return { sent: 0, pending: waiting.length };

  let sent = 0;
  let left = waiting.length;
  for (const p of waiting) {
    const dataUri = await d.store.getItem(DATA_PREFIX + p.gtin);
    if (!dataUri) {
      delete all[p.gtin];
      left--;
      continue;
    }
    try {
      const up = await d.fetchImpl(`${a.cfg.url}/storage/v1/object/${PHOTO_BUCKET}/${p.path}`, {
        method: 'POST',
        headers: { ...a.h, 'Content-Type': 'image/jpeg', 'x-upsert': 'false' },
        body: base64ToBytes(dataUri) as unknown as BodyInit,
      });
      // 409 = already uploaded on an earlier try.
      if (!up.ok && up.status !== 409) {
        if (up.status >= 500 || [401, 403, 429].includes(up.status)) break;
        all[p.gtin] = { ...p, status: 'rejected' };
        left--;
        continue;
      }
      const res = await d.fetchImpl(`${a.cfg.url}/rest/v1/rpc/submit_photo`, {
        method: 'POST',
        headers: { ...a.h, Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_gtin: p.gtin, p_path: p.path }),
      });
      if (!res.ok) {
        if (res.status >= 500 || [401, 403, 429].includes(res.status)) break;
        all[p.gtin] = { ...p, status: 'rejected' };
        left--;
        continue;
      }
      all[p.gtin] = { ...p, status: 'pending', remoteId: Number(await res.json()) };
      sent++;
      left--;
    } catch {
      break; // offline: try again later
    }
  }
  await writeMap(d.store, all);
  return { sent, pending: left };
}

/** Updates review statuses from the user's own submission rows (a missing sent row = approved). */
export async function syncPhotoStatuses(
  rows: { id: number; status: PhotoStatus }[],
  store: KeyValueStore = AsyncStorage,
): Promise<void> {
  const all = await readMap(store);
  for (const [gtin, p] of Object.entries(all)) {
    if (!p.remoteId) continue;
    const row = rows.find((r) => r.id === p.remoteId);
    all[gtin] = { ...p, status: row ? row.status : 'approved' };
  }
  await writeMap(store, all);
}

async function withdrawRemote(p: OwnPhoto, d: Ctx) {
  if (p.status === 'local') return;
  const a = await authHeaders(d);
  if (!a) return;
  if (p.remoteId && p.status === 'pending') {
    await d.fetchImpl(`${a.cfg.url}/rest/v1/submissions?id=eq.${p.remoteId}&status=eq.pending`, {
      method: 'DELETE',
      headers: a.h,
    });
  }
  await d.fetchImpl(`${a.cfg.url}/storage/v1/object/${PHOTO_BUCKET}/${p.path}`, { method: 'DELETE', headers: a.h });
}

/** Removes the user's photo of a product. A photo already approved for everyone stays public. */
export async function deleteOwnPhoto(gtin: string, deps: PhotoDeps = {}): Promise<void> {
  const d = defaults(deps);
  const all = await readMap(d.store);
  const p = all[gtin];
  if (!p) return;
  delete all[gtin];
  await writeMap(d.store, all);
  await d.store.removeItem?.(DATA_PREFIX + gtin);
  if (p.status !== 'approved') await withdrawRemote(p, d).catch(() => {});
}

const signed = new Map<string, { url: string; until: number }>();

/** A short-lived address for a photo the user may see (own, group or approved). */
export async function signedPhotoUrl(path: string, deps: PhotoDeps = {}): Promise<string | null> {
  if (!PHOTO_PATH_RE.test(path)) return null;
  const d = defaults(deps);
  const nowMs = d.now().getTime();
  const hit = signed.get(path);
  if (hit && hit.until > nowMs) return hit.url;
  const a = await authHeaders(d);
  if (!a) return null;
  try {
    const res = await d.fetchImpl(`${a.cfg.url}/storage/v1/object/sign/${PHOTO_BUCKET}/${path}`, {
      method: 'POST',
      headers: { ...a.h, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: 3600 }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { signedURL?: string; signedUrl?: string };
    const rel = body.signedURL ?? body.signedUrl;
    if (!rel) return null;
    const url = rel.startsWith('http') ? rel : `${a.cfg.url}/storage/v1${rel}`;
    signed.set(path, { url, until: nowMs + 50 * 60 * 1000 });
    return url;
  } catch {
    return null;
  }
}

/** For tests. */
export function clearSignedUrlCache() {
  signed.clear();
}
