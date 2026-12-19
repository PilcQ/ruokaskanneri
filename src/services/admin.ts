/**
 * Admin review of user additions (docs/kayttajien-lisaykset.md). Server side: review_submission,
 * admin_pending_submissions and am_i_admin. Admins are rows in private.app_admins, added in the
 * SQL editor; the server checks every call, so the app only decides what to show.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { KeyValueStore } from './productCache';
import { getSession } from './supabaseAuth';
import { readSupabaseConfig, type SupabaseConfig } from './supabaseProducts';

const ADMIN_FLAG_KEY = 'ruokaskanneri/isAdmin/v1';

export interface PendingItem {
  id: number;
  gtin: string;
  name: string | null;
  ingredientsText: string | null;
  originZone: 'FINLAND' | 'NORDIC' | 'EUROPE' | 'WORLD' | null;
  originCountry: string | null;
  photoPath: string | null;
  userConfirmed: boolean;
  ocrUncertain: boolean;
  createdAt: string;
  currentIngredientsText: string | null;
  currentOriginZone: string | null;
}

interface PendingRow {
  id: number;
  gtin: string;
  name: string | null;
  ingredients_text: string | null;
  origin_zone: PendingItem['originZone'];
  origin_country: string | null;
  photo_path: string | null;
  user_confirmed: boolean;
  ocr_uncertain: boolean;
  created_at: string;
  current_ingredients_text: string | null;
  current_origin_zone: string | null;
}

export interface AdminDeps {
  cfg?: SupabaseConfig | null;
  fetchImpl?: typeof fetch;
  store?: KeyValueStore;
  session?: () => Promise<{ accessToken: string; userId: string } | null>;
}

/** Quick reasons for a rejection; the submitter sees the reason in Omat tiedot. */
export const REJECT_REASONS = [
  'Ei vastaa pakkausta',
  'Kuva on epäselvä',
  'Väärä tuote',
  'Teksti on puutteellinen',
] as const;

async function ctx(deps: AdminDeps) {
  const cfg = deps.cfg === undefined ? readSupabaseConfig() : deps.cfg;
  if (!cfg) return null;
  const session =
    deps.session ??
    (async () => {
      const r = await getSession(cfg);
      return r.ok ? { accessToken: r.session.accessToken, userId: r.session.userId } : null;
    });
  const s = await session().catch(() => null);
  if (!s) return null;
  // Wrapped: calling the global fetch as a method of another object throws "Illegal invocation" in browsers.
  const fetchImpl: typeof fetch = deps.fetchImpl ?? ((input, init) => fetch(input, init));
  const headers = {
    apikey: cfg.key,
    Authorization: `Bearer ${s.accessToken}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  return { cfg, s, fetchImpl, headers };
}

async function rpc<T>(deps: AdminDeps, fn: string, body: object = {}): Promise<{ ok: true; value: T } | { ok: false }> {
  const c = await ctx(deps);
  if (!c) return { ok: false };
  try {
    const res = await c.fetchImpl(`${c.cfg.url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: c.headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) return { ok: false };
    return { ok: true, value: (await res.json()) as T };
  } catch {
    return { ok: false };
  }
}

export type AdminCheck = { status: 'admin' | 'not-admin'; userId: string } | { status: 'offline' };

/** Asks the server whether this user is an admin, and remembers the answer for the Settings row. */
export async function checkAdmin(deps: AdminDeps = {}): Promise<AdminCheck> {
  const store = deps.store ?? AsyncStorage;
  const c = await ctx(deps);
  if (!c) return { status: 'offline' };
  const r = await rpc<boolean>({ ...deps, session: async () => c.s }, 'am_i_admin');
  if (!r.ok) return { status: 'offline' };
  await store.setItem(ADMIN_FLAG_KEY, r.value ? '1' : '0').catch(() => {});
  return { status: r.value ? 'admin' : 'not-admin', userId: c.s.userId };
}

/** Last known answer, without a network call. */
export async function wasAdmin(store: KeyValueStore = AsyncStorage): Promise<boolean> {
  return (await store.getItem(ADMIN_FLAG_KEY).catch(() => null)) === '1';
}

export async function fetchPendingQueue(deps: AdminDeps = {}): Promise<PendingItem[] | null> {
  const r = await rpc<PendingRow[]>(deps, 'admin_pending_submissions');
  if (!r.ok) return null;
  return r.value.map((x) => ({
    id: x.id,
    gtin: x.gtin,
    name: x.name,
    ingredientsText: x.ingredients_text,
    originZone: x.origin_zone,
    originCountry: x.origin_country,
    photoPath: x.photo_path,
    userConfirmed: x.user_confirmed,
    ocrUncertain: x.ocr_uncertain,
    createdAt: x.created_at,
    currentIngredientsText: x.current_ingredients_text,
    currentOriginZone: x.current_origin_zone,
  }));
}

export async function reviewSubmission(
  id: number,
  approve: boolean,
  reason: string | null = null,
  deps: AdminDeps = {},
): Promise<boolean> {
  const r = await rpc<unknown>(deps, 'review_submission', {
    p_id: id,
    p_approve: approve,
    p_reason: approve ? null : reason,
  });
  return r.ok;
}

export type SubmissionPart = 'ingredients' | 'origin' | 'photo';

/** Parts a submission holds, in the order they are shown. */
export function partsOf(item: Pick<PendingItem, 'ingredientsText' | 'originZone' | 'photoPath'>): SubmissionPart[] {
  const parts: SubmissionPart[] = [];
  if (item.photoPath) parts.push('photo');
  if (item.ingredientsText) parts.push('ingredients');
  if (item.originZone) parts.push('origin');
  return parts;
}

/** Approves only the chosen parts; the rest of the submission is dropped. */
export async function approveParts(id: number, parts: SubmissionPart[], deps: AdminDeps = {}): Promise<boolean> {
  const r = await rpc<unknown>(deps, 'review_submission_parts', { p_id: id, p_parts: parts });
  return r.ok;
}
