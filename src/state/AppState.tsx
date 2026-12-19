/**
 * Local app state persisted to AsyncStorage. Works without sign-in.
 * Profiles are an array from day one so family profiles can be added later.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { defaultWheatProfile } from '@/engine/profiles';
import type { Light, Tier, UserProfile } from '@/engine/types';

const STORAGE_KEY = 'ruokaskanneri/state/v1';
const MAX_HISTORY = 300;

export interface HistoryItem {
  id: string;
  gtin: string | null;
  name: string;
  light: Light;
  headline: string;
  /** Flag emoji of the origin country/region, when known. */
  flag?: string;
  /** Front photo of the product (Open Food Facts), when known. */
  imageUrl?: string;
  at: string;
}

export interface PersistedState {
  version: 1;
  profiles: UserProfile[];
  /** Profiles checked on every scan (one for now, several with family profiles). */
  activeProfileIds: string[];
  tier: Tier;
  /** No longer used: text follows the phone's text size setting. Kept so saved state still loads. */
  textScale: number;
  history: HistoryItem[];
  /** When the user acknowledged the first-run safety notice. Missing = show it. */
  disclaimerAcceptedAt?: string;
}

export function initialState(): PersistedState {
  const p = defaultWheatProfile();
  return { version: 1, profiles: [p], activeProfileIds: [p.id], tier: 'free', textScale: 1, history: [] };
}

interface Ctx {
  ready: boolean;
  state: PersistedState;
  activeProfiles: UserProfile[];
  updateProfile: (p: UserProfile) => void;
  addProfile: (p: UserProfile) => void;
  removeProfile: (id: string) => void;
  setActiveProfileIds: (ids: string[]) => void;
  addHistory: (item: Omit<HistoryItem, 'id' | 'at'>) => void;
  clearHistory: () => void;
  acceptDisclaimer: () => void;
}

const AppStateContext = createContext<Ctx | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PersistedState>(initialState);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed?.version === 1 && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
          setState({ ...initialState(), ...parsed });
        }
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (ready) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
  }, [state, ready]);

  const updateProfile = useCallback((p: UserProfile) => {
    setState((s) => ({ ...s, profiles: s.profiles.map((x) => (x.id === p.id ? p : x)) }));
  }, []);

  const addProfile = useCallback((p: UserProfile) => {
    setState((s) => ({ ...s, profiles: [...s.profiles, p] }));
  }, []);

  const removeProfile = useCallback((id: string) => {
    setState((s) => {
      if (s.profiles.length <= 1) return s;
      const profiles = s.profiles.filter((p) => p.id !== id);
      const active = s.activeProfileIds.filter((x) => x !== id);
      return { ...s, profiles, activeProfileIds: active.length ? active : [profiles[0].id] };
    });
  }, []);

  const setActiveProfileIds = useCallback((ids: string[]) => {
    setState((s) => ({ ...s, activeProfileIds: ids.length ? ids : [s.profiles[0].id] }));
  }, []);

  const addHistory = useCallback((item: Omit<HistoryItem, 'id' | 'at'>) => {
    setState((s) => {
      const rest = s.history.filter((h) => !(item.gtin && h.gtin === item.gtin));
      const entry: HistoryItem = { ...item, id: `${Date.now()}`, at: new Date().toISOString() };
      return { ...s, history: [entry, ...rest].slice(0, MAX_HISTORY) };
    });
  }, []);

  const clearHistory = useCallback(() => setState((s) => ({ ...s, history: [] })), []);

  const acceptDisclaimer = useCallback(
    () => setState((s) => ({ ...s, disclaimerAcceptedAt: new Date().toISOString() })),
    [],
  );

  const activeProfiles = useMemo(() => {
    const list = state.profiles.filter((p) => state.activeProfileIds.includes(p.id));
    return list.length ? list : state.profiles.slice(0, 1);
  }, [state.profiles, state.activeProfileIds]);

  const value = useMemo<Ctx>(
    () => ({
      ready,
      state,
      activeProfiles,
      updateProfile,
      addProfile,
      removeProfile,
      setActiveProfileIds,
      addHistory,
      clearHistory,
      acceptDisclaimer,
    }),
    [
      ready,
      state,
      activeProfiles,
      updateProfile,
      addProfile,
      removeProfile,
      setActiveProfileIds,
      addHistory,
      clearHistory,
      acceptDisclaimer,
    ],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): Ctx {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used inside AppStateProvider');
  return ctx;
}
