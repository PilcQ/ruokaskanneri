/**
 * Anonymous Supabase sign-in over the Auth REST API (no SDK, works in Expo Go).
 * The user never types an email: the phone gets a random user id, used only so that
 * the user's own corrections can be told apart. No profile or allergy data is sent.
 *
 * POST /auth/v1/signup with no email/phone  -> new anonymous user
 * POST /auth/v1/token?grant_type=refresh_token -> refreshed session
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { KeyValueStore } from './productCache';
import type { SupabaseConfig } from './supabaseProducts';
import { timedFetch } from './timedFetch';

const KEY = 'ruokaskanneri/authSession/v1';
/** Refresh this long before the token actually expires. */
const EXPIRY_MARGIN_S = 60;

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  /** Unix seconds. */
  expiresAt: number;
  userId: string;
}

export type TokenResult =
  | { ok: true; session: AuthSession }
  | { ok: false; reason: 'disabled' | 'network' | 'error'; message: string };

export interface AuthDeps {
  store?: KeyValueStore & { removeItem?(key: string): Promise<void> };
  fetchImpl?: typeof fetch;
  now?: () => number;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  expires_at?: number;
  user?: { id: string };
}

function toSession(r: TokenResponse, nowS: number): AuthSession | null {
  if (!r?.access_token || !r.refresh_token || !r.user?.id) return null;
  return {
    accessToken: r.access_token,
    refreshToken: r.refresh_token,
    expiresAt: r.expires_at ?? nowS + (r.expires_in ?? 3600),
    userId: r.user.id,
  };
}

async function readSession(store: KeyValueStore): Promise<AuthSession | null> {
  try {
    const raw = await store.getItem(KEY);
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

async function call(
  cfg: SupabaseConfig,
  path: string,
  body: object,
  fetchImpl: typeof fetch,
  nowS: number,
): Promise<TokenResult> {
  try {
    const res = await timedFetch(fetchImpl)(`${cfg.url}/auth/v1/${path}`, {
      method: 'POST',
      headers: { apikey: cfg.key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as TokenResponse & { error_code?: string; msg?: string };
    if (!res.ok) {
      const disabled =
        json.error_code === 'anonymous_provider_disabled' || /anonymous sign-ins are disabled/i.test(json.msg ?? '');
      return { ok: false, reason: disabled ? 'disabled' : 'error', message: json.msg ?? `HTTP ${res.status}` };
    }
    const session = toSession(json, nowS);
    return session ? { ok: true, session } : { ok: false, reason: 'error', message: 'Virheellinen vastaus' };
  } catch {
    return { ok: false, reason: 'network', message: 'Verkkovirhe' };
  }
}

/**
 * Returns a valid session: the stored one, a refreshed one, or a brand-new anonymous user.
 * A failed refresh (e.g. the user was deleted) falls back to a new anonymous sign-in.
 */
export async function getSession(cfg: SupabaseConfig, deps: AuthDeps = {}): Promise<TokenResult> {
  const { store = AsyncStorage, fetchImpl = fetch, now = () => Date.now() } = deps;
  const nowS = Math.floor(now() / 1000);
  const stored = await readSession(store);
  if (stored && stored.expiresAt - EXPIRY_MARGIN_S > nowS) return { ok: true, session: stored };

  let result: TokenResult | null = null;
  if (stored?.refreshToken) {
    result = await call(cfg, 'token?grant_type=refresh_token', { refresh_token: stored.refreshToken }, fetchImpl, nowS);
    if (!result.ok && result.reason === 'network') return result;
  }
  if (!result?.ok) result = await call(cfg, 'signup', { data: {} }, fetchImpl, nowS);
  if (result.ok) await store.setItem(KEY, JSON.stringify(result.session)).catch(() => {});
  return result;
}

/** Forget the anonymous identity on this phone (used by "delete my data" later). */
export async function clearSession(store: AuthDeps['store'] = AsyncStorage) {
  await store?.removeItem?.(KEY);
}
