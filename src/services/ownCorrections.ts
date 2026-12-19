/**
 * The user's own corrections (ingredients, origin). They are stored on the phone and shown to
 * this user straight away, on top of whatever the databases say. A copy goes to the review
 * queue; nobody else sees it until an admin approves it (phase 2 adds the user's own group).
 *
 * Only product data is stored or sent. The allergy profile never leaves the phone.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Product } from '@/domain/product';

import { lookupProductWithCache, type CachedLookupResult, type KeyValueStore } from './productCache';
import { DEFAULT_SOURCES, type ProductSourceFn } from './productRepository';
import { latestGroupCorrection, readGroupCorrections, refreshGroupCorrections, type GroupCorrection } from './groups';
import { readOwnPhoto, syncPhotoStatuses, type OwnPhoto } from './productPhotos';
import { getSession } from './supabaseAuth';
import {
  readSupabaseConfig,
  fetchOwnSubmissions,
  submitCorrection,
  withdrawOwnPending,
  type CorrectionSubmission,
  type SupabaseConfig,
} from './supabaseProducts';

const KEY = 'ruokaskanneri/ownCorrections/v1';
const OUTBOX_KEY = 'ruokaskanneri/correctionOutbox/v1';
export const MAX_OWN_CORRECTIONS = 500;

export interface OwnCorrection {
  gtin: string;
  name: string | null;
  ingredientsText: string | null;
  originZone: CorrectionSubmission['originZone'];
  originCountry: string | null;
  userConfirmed: boolean;
  ocrUncertain: boolean;
  savedAt: string;
  /**
   * local = only on this phone (not sent yet) · pending = waiting for review ·
   * approved = now public for everyone · rejected = not accepted (still shown to this user).
   */
  status?: CorrectionStatus;
  rejectReason?: string | null;
  /** Server ids of the submissions sent for this product since the last save. */
  remoteIds?: number[];
}

export type CorrectionStatus = 'local' | 'pending' | 'approved' | 'rejected';

type CorrectionMap = Record<string, OwnCorrection>;

async function readJson<T>(store: KeyValueStore, key: string, fallback: T): Promise<T> {
  try {
    const raw = await store.getItem(key);
    const v = raw ? (JSON.parse(raw) as T) : fallback;
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

export async function readOwnCorrection(gtin: string, store: KeyValueStore = AsyncStorage) {
  const all = await readJson<CorrectionMap>(store, KEY, {});
  return all[gtin] ?? null;
}

/**
 * Saves a correction locally and queues it for review. A correction of one field keeps the
 * user's earlier correction of the other (e.g. origin now, ingredients last week).
 */
export async function saveOwnCorrection(
  s: CorrectionSubmission,
  store: KeyValueStore = AsyncStorage,
  now = new Date(),
): Promise<OwnCorrection> {
  const all = await readJson<CorrectionMap>(store, KEY, {});
  const prev = all[s.gtin];
  const next: OwnCorrection = {
    gtin: s.gtin,
    name: s.name ?? prev?.name ?? null,
    ingredientsText: s.ingredientsText ?? prev?.ingredientsText ?? null,
    userConfirmed: s.ingredientsText ? s.userConfirmed : (prev?.userConfirmed ?? s.userConfirmed),
    ocrUncertain: s.ingredientsText ? s.ocrUncertain : (prev?.ocrUncertain ?? false),
    originZone: s.originZone ?? prev?.originZone ?? null,
    originCountry: s.originZone ? s.originCountry : (prev?.originCountry ?? null),
    savedAt: now.toISOString(),
    status: 'local',
    rejectReason: null,
    remoteIds: [],
  };
  all[s.gtin] = next;
  const trimmed = Object.entries(all)
    .sort((a, b) => b[1].savedAt.localeCompare(a[1].savedAt))
    .slice(0, MAX_OWN_CORRECTIONS);
  await store.setItem(KEY, JSON.stringify(Object.fromEntries(trimmed)));

  const outbox = await readJson<CorrectionSubmission[]>(store, OUTBOX_KEY, []);
  outbox.push(s);
  await store.setItem(OUTBOX_KEY, JSON.stringify(outbox.slice(-100)));
  return next;
}

/** Puts the user's own correction on top of the looked-up product. */
export function applyOwnCorrection(result: CachedLookupResult, c: OwnCorrection | null): CachedLookupResult {
  // Approved data is already in the shared database: no override, no "Vain sinulle" badge.
  if (!c || c.status === 'approved') return result;
  const fields: ('ingredients' | 'origin')[] = [];
  if (c.ingredientsText) fields.push('ingredients');
  if (c.originZone) fields.push('origin');
  if (!fields.length) return result;

  const base: Product =
    result.status === 'found'
      ? result.product
      : {
          gtin: c.gtin,
          name: null,
          brand: null,
          ingredientsText: null,
          ingredientsLang: null,
          manufacturingPlacesTags: [],
          originsTags: [],
          countriesTags: [],
          tracesTags: [],
          allergensTags: [],
          imageUrl: null,
          source: 'manual',
          verificationStatus: 'community_verified',
          ocrUncertain: false,
          ingredientsUpdatedAt: null,
        };

  const product: Product = { ...base, name: base.name ?? c.name, ownCorrection: { savedAt: c.savedAt, fields } };
  if (c.ingredientsText) {
    Object.assign(product, {
      ingredientsText: c.ingredientsText,
      ingredientsLang: 'fi',
      verificationStatus: c.userConfirmed ? 'community_verified' : 'community_ocr_unverified',
      ocrUncertain: c.ocrUncertain,
      ingredientsUpdatedAt: c.savedAt,
      // Database allergen tags describe the old text; the corrected text is what counts now.
      allergensTags: [],
      tracesTags: [],
    });
  }
  if (c.originZone) Object.assign(product, { originZone: c.originZone, originCountry: c.originCountry });
  return { status: 'found', product, cachedAt: result.status === 'found' ? result.cachedAt : undefined };
}

/** Puts a group member's correction on top, for the fields the user hasn't corrected themselves. */
export function applyGroupCorrection(
  result: CachedLookupResult,
  list: GroupCorrection[],
  gtin: string,
): CachedLookupResult {
  const latest = latestGroupCorrection(list, gtin);
  const own = result.status === 'found' ? (result.product.ownCorrection?.fields ?? []) : [];
  const ing = own.includes('ingredients') ? null : latest.ingredients;
  const org = own.includes('origin') ? null : latest.origin;
  const first = ing ?? org;
  if (!first) return result;
  // Reuse the own-correction logic to build the product, then label it as the group's.
  const base = applyOwnCorrection(result, {
    gtin,
    name: first.name,
    ingredientsText: ing?.ingredientsText ?? null,
    originZone: org?.originZone ?? null,
    originCountry: org?.originCountry ?? null,
    userConfirmed: ing?.userConfirmed ?? true,
    ocrUncertain: ing?.ocrUncertain ?? false,
    savedAt: first.createdAt,
  });
  if (base.status !== 'found') return base;
  const fields: ('ingredients' | 'origin')[] = [];
  if (ing) fields.push('ingredients');
  if (org) fields.push('origin');
  const prevOwn = result.status === 'found' ? result.product.ownCorrection : undefined;
  return { ...base, product: { ...base.product, ownCorrection: prevOwn, groupCorrection: { fields, by: first.by } } };
}

export interface UserLookupDeps {
  sources?: ProductSourceFn[];
  store?: KeyValueStore;
  /** Refresh the group's corrections in the background (default true). */
  refreshGroup?: boolean;
}

/**
 * Lookup order: own correction → group's correction → approved data (Supabase) → Open Food Facts →
 * offline copy. Group corrections come from the phone's copy; a fresh copy is fetched in the background.
 */
export async function lookupProductForUser(gtin: string, deps: UserLookupDeps = {}): Promise<CachedLookupResult> {
  const { sources = DEFAULT_SOURCES, store = AsyncStorage, refreshGroup = true } = deps;
  if (refreshGroup) refreshGroupCorrections({ store }).catch(() => {});
  const [result, own, group, photo] = await Promise.all([
    lookupProductWithCache(gtin, sources, store),
    readOwnCorrection(gtin, store),
    readGroupCorrections(store),
    readOwnPhoto(gtin, store).catch(() => null),
  ]);
  return applyPhoto(applyGroupCorrection(applyOwnCorrection(result, own), group, gtin), photo, group);
}

/**
 * Picks the photo to show when the databases have none: own (not yet approved) → group's → approved.
 * Only a found product gets a photo; a photo alone doesn't make an unknown product known.
 */
export function applyPhoto(
  result: CachedLookupResult,
  own: (OwnPhoto & { dataUri: string | null }) | null,
  group: GroupCorrection[],
): CachedLookupResult {
  if (result.status !== 'found' || result.product.imageUrl) return result;
  const p = result.product;
  let userPhoto: Product['userPhoto'];
  if (own && own.status !== 'approved' && own.status !== 'rejected') {
    userPhoto = { dataUri: own.dataUri, path: own.status === 'local' ? null : own.path, scope: 'own' };
  } else {
    const g = latestGroupCorrection(group, p.gtin).photo;
    if (g?.photoPath) userPhoto = { dataUri: null, path: g.photoPath, scope: 'group', by: g.by };
    else if (p.imagePath) userPhoto = { dataUri: null, path: p.imagePath };
    // A rejected own photo is still shown to its taker, like a rejected correction.
    else if (own && own.status === 'rejected') userPhoto = { dataUri: own.dataUri, path: null, scope: 'own' };
  }
  return userPhoto ? { ...result, product: { ...p, userPhoto } } : result;
}

export interface FlushDeps {
  cfg?: SupabaseConfig | null;
  store?: KeyValueStore;
  getToken?: (cfg: SupabaseConfig) => Promise<string | null>;
  submit?: typeof submitCorrection;
}

export type FlushResult = { sent: number; pending: number; signInDisabled?: boolean };

const defaultGetToken = async (cfg: SupabaseConfig) => {
  const r = await getSession(cfg);
  if (r.ok) return r.session.accessToken;
  if (r.reason === 'disabled') throw new SignInDisabled();
  return null;
};

class SignInDisabled extends Error {}

/** Sends queued corrections to the review queue. Safe to call often; stops at the first network error. */
export async function sendPendingCorrections(deps: FlushDeps = {}): Promise<FlushResult> {
  const {
    cfg = readSupabaseConfig(),
    store = AsyncStorage,
    getToken = defaultGetToken,
    submit = submitCorrection,
  } = deps;
  const outbox = await readJson<CorrectionSubmission[]>(store, OUTBOX_KEY, []);
  if (!cfg || !outbox.length) return { sent: 0, pending: outbox.length };

  let token: string | null;
  try {
    token = await getToken(cfg);
  } catch (e) {
    return { sent: 0, pending: outbox.length, signInDisabled: e instanceof SignInDisabled };
  }
  if (!token) return { sent: 0, pending: outbox.length };

  let sent = 0;
  const left: CorrectionSubmission[] = [];
  const sentIds: { gtin: string; id: number }[] = [];
  for (let i = 0; i < outbox.length; i++) {
    const r = await submit(outbox[i], cfg, token);
    if (r.ok) {
      sent++;
      sentIds.push({ gtin: outbox[i].gtin, id: r.id });
    } else if (r.retry) {
      left.push(...outbox.slice(i));
      break;
    }
    // A refused correction (invalid data) is dropped from the outbox; it stays visible locally.
  }
  await store.setItem(OUTBOX_KEY, JSON.stringify(left));
  if (sentIds.length) {
    const all = await readJson<CorrectionMap>(store, KEY, {});
    for (const { gtin, id } of sentIds) {
      const c = all[gtin];
      if (c) all[gtin] = { ...c, status: 'pending', remoteIds: [...(c.remoteIds ?? []), id] };
    }
    await store.setItem(KEY, JSON.stringify(all));
  }
  return { sent, pending: left.length };
}

/** All own corrections, newest first. */
export async function listOwnCorrections(store: KeyValueStore = AsyncStorage): Promise<OwnCorrection[]> {
  const all = await readJson<CorrectionMap>(store, KEY, {});
  return Object.values(all).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

/** Works out each correction's review status from the user's own rows on the server. */
export function deriveStatus(
  c: OwnCorrection,
  rows: { id: number; status: CorrectionStatus; reject_reason: string | null }[],
  inOutbox: boolean,
): Pick<OwnCorrection, 'status' | 'rejectReason'> {
  if (inOutbox || !c.remoteIds?.length) return { status: 'local', rejectReason: null };
  const mine = rows.filter((r) => c.remoteIds!.includes(r.id));
  if (mine.some((r) => r.status === 'pending')) return { status: 'pending', rejectReason: null };
  // Approval removes the user id from the row, so an approved row is no longer visible to its sender.
  const rejected = mine.filter((r) => r.status === 'rejected').sort((a, b) => b.id - a.id)[0];
  if (rejected && mine.length === c.remoteIds.length)
    return { status: 'rejected', rejectReason: rejected.reject_reason };
  return { status: 'approved', rejectReason: null };
}

export interface SyncDeps extends Omit<FlushDeps, 'submit'> {
  fetchRows?: typeof fetchOwnSubmissions;
}

/** Refreshes review statuses. Returns false when the server could not be asked (offline, no backend). */
export async function syncCorrectionStatuses(deps: SyncDeps = {}): Promise<boolean> {
  const {
    cfg = readSupabaseConfig(),
    store = AsyncStorage,
    getToken = defaultGetToken,
    fetchRows = fetchOwnSubmissions,
  } = deps;
  if (!cfg) return false;
  let token: string | null = null;
  try {
    token = await getToken(cfg);
  } catch {
    return false;
  }
  if (!token) return false;
  const rows = await fetchRows(cfg, token);
  if (!rows) return false;
  await syncPhotoStatuses(rows, store).catch(() => {});
  const outbox = await readJson<CorrectionSubmission[]>(store, OUTBOX_KEY, []);
  const all = await readJson<CorrectionMap>(store, KEY, {});
  for (const [gtin, c] of Object.entries(all)) {
    all[gtin] = {
      ...c,
      ...deriveStatus(
        c,
        rows,
        outbox.some((o) => o.gtin === gtin),
      ),
    };
  }
  await store.setItem(KEY, JSON.stringify(all));
  return true;
}

/**
 * Removes the user's own correction of a product: from the phone, from the send queue and,
 * when it is still waiting for review, from the server. Approved data stays public.
 */
export async function deleteOwnCorrection(
  gtin: string,
  deps: Omit<FlushDeps, 'submit'> & { withdraw?: typeof withdrawOwnPending } = {},
): Promise<void> {
  const {
    cfg = readSupabaseConfig(),
    store = AsyncStorage,
    getToken = defaultGetToken,
    withdraw = withdrawOwnPending,
  } = deps;
  const all = await readJson<CorrectionMap>(store, KEY, {});
  const c = all[gtin];
  delete all[gtin];
  await store.setItem(KEY, JSON.stringify(all));
  const outbox = await readJson<CorrectionSubmission[]>(store, OUTBOX_KEY, []);
  await store.setItem(OUTBOX_KEY, JSON.stringify(outbox.filter((o) => o.gtin !== gtin)));
  if (cfg && c?.status === 'pending') {
    const token = await getToken(cfg).catch(() => null);
    if (token) await withdraw(gtin, cfg, token);
  }
}
