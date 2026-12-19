/**
 * Groups (e.g. a family): members see each other's not yet reviewed corrections at once.
 * Server side: supabase/migrations/20261219160000_groups.sql. Only product corrections are
 * shared; allergy profiles stay on each phone.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { KeyValueStore } from './productCache';
import { getSession } from './supabaseAuth';
import { readSupabaseConfig, type SupabaseConfig } from './supabaseProducts';

const CACHE_KEY = 'ruokaskanneri/groupCorrections/v1';

/** Public address of the web app; invite links open the join screen there or in the app. */
export const INVITE_WEB_URL = 'https://pilcq.github.io/ruokaskanneri-web/liity';

export interface GroupMember {
  userId: string;
  role: 'owner' | 'member';
  displayName: string | null;
  joinedAt: string;
  isMe: boolean;
}

export interface MyGroup {
  groupId: string;
  members: GroupMember[];
  amOwner: boolean;
}

export interface GroupCorrection {
  id: number;
  gtin: string;
  name: string | null;
  ingredientsText: string | null;
  originZone: 'FINLAND' | 'NORDIC' | 'EUROPE' | 'WORLD' | null;
  originCountry: string | null;
  userConfirmed: boolean;
  ocrUncertain: boolean;
  createdAt: string;
  /** Storage path of a product photo the member added. */
  photoPath?: string | null;
  /** Display name of the member who made it, if they gave one. */
  by: string | null;
}

export type GroupError = 'offline' | 'no-backend' | 'invalid-code' | 'already-in-group' | 'error';
export const GROUP_ERROR_TEXT: Record<GroupError, string> = {
  offline: 'Ei yhteyttä palvelimeen. Tarkista verkkoyhteys ja yritä uudelleen.',
  'no-backend': 'Ryhmät eivät ole käytössä tässä versiossa.',
  'invalid-code': 'Kutsukoodi ei kelpaa tai se on vanhentunut. Pyydä uusi koodi ryhmän jäseneltä.',
  'already-in-group': 'Kuulut jo ryhmään. Poistu ensin nykyisestä ryhmästä.',
  error: 'Jokin meni vikaan. Yritä uudelleen.',
};

export type GroupResult<T> = { ok: true; value: T } | { ok: false; error: GroupError };

export interface GroupDeps {
  cfg?: SupabaseConfig | null;
  fetchImpl?: typeof fetch;
  store?: KeyValueStore;
  session?: () => Promise<{ accessToken: string; userId: string } | null>;
}

async function defaultSession(cfg: SupabaseConfig) {
  const r = await getSession(cfg);
  return r.ok ? { accessToken: r.session.accessToken, userId: r.session.userId } : null;
}

async function ctx(deps: GroupDeps) {
  const cfg = deps.cfg === undefined ? readSupabaseConfig() : deps.cfg;
  if (!cfg) return { error: 'no-backend' as const };
  const s = await (deps.session ?? (() => defaultSession(cfg)))().catch(() => null);
  if (!s) return { error: 'offline' as const };
  const headers = {
    apikey: cfg.key,
    Authorization: `Bearer ${s.accessToken}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  // Wrapped: calling the global fetch as a method of another object throws "Illegal invocation" in browsers.
  const fetchImpl: typeof fetch = deps.fetchImpl ?? ((input, init) => fetch(input, init));
  return { cfg, s, headers, fetchImpl };
}

function mapError(status: number, body: { message?: string }): GroupError {
  const m = body?.message ?? '';
  if (/invalid or expired invite/.test(m)) return 'invalid-code';
  if (/already in a group/.test(m)) return 'already-in-group';
  return status >= 500 ? 'offline' : 'error';
}

async function rpc<T>(deps: GroupDeps, fn: string, body: object = {}): Promise<GroupResult<T>> {
  const c = await ctx(deps);
  if ('error' in c) return { ok: false, error: c.error as GroupError };
  try {
    const res = await c.fetchImpl(`${c.cfg.url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: c.headers,
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: mapError(res.status, json ?? {}) };
    return { ok: true, value: json as T };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

/** "0A1B2C3D4E" -> "0A1B2-C3D4E" for reading aloud or typing. */
export function formatInviteCode(code: string): string {
  const c = code.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  return c.length === 10 ? `${c.slice(0, 5)}-${c.slice(5)}` : c;
}

export function inviteLink(code: string): string {
  return `${INVITE_WEB_URL}?koodi=${code.replace(/[^0-9A-Fa-f]/g, '').toUpperCase()}`;
}

/** Accepts a bare code or a pasted invite link. */
export function parseInviteInput(input: string): string | null {
  const fromLink = input.match(/koodi=([0-9A-Fa-f-]+)/)?.[1] ?? input;
  const code = fromLink.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  return code.length === 10 ? code : null;
}

export const createGroup = (displayName: string | null, deps: GroupDeps = {}) =>
  rpc<string>(deps, 'create_group', { p_display_name: displayName });

export async function createInvite(deps: GroupDeps = {}): Promise<GroupResult<{ code: string; expiresAt: string }>> {
  const r = await rpc<{ code: string; expires_at: string }[]>(deps, 'create_group_invite');
  if (!r.ok) return r;
  const row = r.value[0];
  return row ? { ok: true, value: { code: row.code, expiresAt: row.expires_at } } : { ok: false, error: 'error' };
}

export const joinGroup = (code: string, displayName: string | null, deps: GroupDeps = {}) =>
  rpc<string>(deps, 'join_group', { p_code: code, p_display_name: displayName });

export const leaveGroup = (deps: GroupDeps = {}) => rpc<null>(deps, 'leave_group');

export const removeMember = (userId: string, deps: GroupDeps = {}) =>
  rpc<null>(deps, 'remove_group_member', { p_user_id: userId });

export const setDisplayName = (name: string | null, deps: GroupDeps = {}) =>
  rpc<null>(deps, 'set_group_display_name', { p_display_name: name });

interface MemberRow {
  user_id: string;
  group_id: string;
  role: 'owner' | 'member';
  display_name: string | null;
  joined_at: string;
}

/** The caller's group with its members, or null when not in a group. */
export async function fetchMyGroup(deps: GroupDeps = {}): Promise<GroupResult<MyGroup | null>> {
  const c = await ctx(deps);
  if ('error' in c) return { ok: false, error: c.error as GroupError };
  try {
    const res = await c.fetchImpl(`${c.cfg.url}/rest/v1/group_members?select=*&order=joined_at.asc`, {
      headers: c.headers,
    });
    if (!res.ok) return { ok: false, error: res.status >= 500 ? 'offline' : 'error' };
    const rows = (await res.json()) as MemberRow[];
    if (!rows.length) return { ok: true, value: null };
    const members = rows.map((r) => ({
      userId: r.user_id,
      role: r.role,
      displayName: r.display_name,
      joinedAt: r.joined_at,
      isMe: r.user_id === c.s.userId,
    }));
    return {
      ok: true,
      value: { groupId: rows[0].group_id, members, amOwner: members.some((m) => m.isMe && m.role === 'owner') },
    };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

interface SubmissionRow {
  id: number;
  gtin: string;
  user_id: string | null;
  name: string | null;
  ingredients_text: string | null;
  origin_zone: GroupCorrection['originZone'];
  origin_country: string | null;
  user_confirmed: boolean;
  ocr_uncertain: boolean;
  created_at: string;
  photo_path: string | null;
}

/**
 * Fetches the other members' pending corrections and keeps a copy on the phone, so they also show
 * offline. Returns null when the server could not be asked.
 */
export async function refreshGroupCorrections(deps: GroupDeps = {}): Promise<GroupCorrection[] | null> {
  const store = deps.store ?? AsyncStorage;
  const c = await ctx(deps);
  if ('error' in c) return null;
  try {
    const [subs, members] = await Promise.all([
      c.fetchImpl(
        `${c.cfg.url}/rest/v1/submissions?select=id,gtin,user_id,name,ingredients_text,origin_zone,origin_country,user_confirmed,ocr_uncertain,created_at,photo_path&status=eq.pending&group_id=not.is.null&order=id.desc&limit=300`,
        { headers: c.headers },
      ),
      c.fetchImpl(`${c.cfg.url}/rest/v1/group_members?select=user_id,display_name`, { headers: c.headers }),
    ]);
    if (!subs.ok || !members.ok) return null;
    const names = new Map(
      ((await members.json()) as { user_id: string; display_name: string | null }[]).map((m) => [
        m.user_id,
        m.display_name,
      ]),
    );
    const list = ((await subs.json()) as SubmissionRow[])
      // Own corrections are already on the phone; members who left are no longer listed.
      .filter((r) => r.user_id && r.user_id !== c.s.userId && names.has(r.user_id))
      .map<GroupCorrection>((r) => ({
        id: r.id,
        gtin: r.gtin,
        name: r.name,
        ingredientsText: r.ingredients_text,
        originZone: r.origin_zone,
        originCountry: r.origin_country,
        userConfirmed: r.user_confirmed,
        ocrUncertain: r.ocr_uncertain,
        createdAt: r.created_at,
        photoPath: r.photo_path,
        by: names.get(r.user_id!) ?? null,
      }));
    await store.setItem(CACHE_KEY, JSON.stringify(list)).catch(() => {});
    return list;
  } catch {
    return null;
  }
}

export async function readGroupCorrections(store: KeyValueStore = AsyncStorage): Promise<GroupCorrection[]> {
  try {
    const raw = await store.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as GroupCorrection[]) : [];
  } catch {
    return [];
  }
}

/** Clears the cached group data, e.g. after leaving the group. */
export async function clearGroupCorrections(store: KeyValueStore = AsyncStorage) {
  await store.setItem(CACHE_KEY, '[]').catch(() => {});
}

/** Newest group correction per field for one product. */
export function latestGroupCorrection(list: GroupCorrection[], gtin: string) {
  const forGtin = list.filter((g) => g.gtin === gtin).sort((a, b) => b.id - a.id);
  return {
    ingredients: forGtin.find((g) => g.ingredientsText) ?? null,
    origin: forGtin.find((g) => g.originZone) ?? null,
    photo: forGtin.find((g) => g.photoPath) ?? null,
  };
}
