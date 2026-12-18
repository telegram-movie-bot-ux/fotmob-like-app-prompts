import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import { useSyncExternalStore } from 'react';
import { defaultPrefs, type AuthResult, type NotificationPrefs, type PublicUser } from '@pitchside/core';
import { api, setUnauthorizedHandler } from './api';
import { loadToken, saveToken } from './token';

/**
 * Every install has an account: a guest one is created on first launch, so
 * follows sync and notifications work before anyone signs up. Signing up
 * upgrades the guest; signing in merges the guest's follows into the account.
 */
export interface SessionState { ready: boolean; user: PublicUser | null; prefs: NotificationPrefs; offline: boolean }

let state: SessionState = { ready: false, user: null, prefs: defaultPrefs(), offline: false };
const listeners = new Set<() => void>();
const set = (s: Partial<SessionState>) => { state = { ...state, ...s }; listeners.forEach((l) => l()); };
const CACHE = 'pitchside.session.user';

export const deviceLocale = () => {
  const l = Localization.getLocales()[0];
  const tz = Localization.getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  return { lang: l?.languageCode ?? 'en', country: l?.regionCode ?? null, timeZone: tz ?? 'UTC' };
};

async function createGuest() {
  const loc = deviceLocale();
  const r = await api.anonymous({ lang: loc.lang, timeZone: loc.timeZone, country: loc.country });
  await saveToken(r.token);
  return r;
}

let starting: Promise<void> | null = null;
/** Restores the session (or creates a guest). Safe to call many times. */
export function startSession(): Promise<void> {
  starting ??= (async () => {
    const cached = await AsyncStorage.getItem(CACHE).then((v) => (v ? JSON.parse(v) : null)).catch(() => null);
    if (cached) set({ user: cached.user, prefs: cached.prefs ?? defaultPrefs() });
    try {
      if (!(await loadToken())) await createGuest();
      await refreshMe();
      // Keep the account's time zone current (travel, DST rules).
      const tz = deviceLocale().timeZone;
      if (state.user && state.user.timeZone !== tz) await updateMe({ timeZone: tz });
      set({ ready: true, offline: false });
    } catch {
      // Offline: run on the cached profile; follows queue until we're back.
      set({ ready: true, offline: true });
      starting = null;
    }
  })();
  return starting;
}

export async function refreshMe() {
  const me = await api.me();
  set({ user: me.user, prefs: me.prefs });
  await AsyncStorage.setItem(CACHE, JSON.stringify(me));
}

export async function updateMe(b: Parameters<typeof api.updateMe>[0]) {
  const me = await api.updateMe(b);
  set({ user: me.user, prefs: me.prefs });
  await AsyncStorage.setItem(CACHE, JSON.stringify(me));
  return me;
}

const afterAuth: (() => Promise<void> | void)[] = [];
/** Lets follows/push re-sync after the account changes. */
export const onAccountChange = (fn: () => Promise<void> | void) => { afterAuth.push(fn); };

export async function adopt(r: AuthResult) {
  await saveToken(r.token);
  set({ user: r.user });
  await refreshMe();
  for (const fn of afterAuth) await fn();
}

/** Signing out (or deleting the account) drops back to a fresh guest. */
export async function signOut(opts: { deleteAccount?: boolean } = {}) {
  try { if (opts.deleteAccount) await api.deleteAccount(); else await api.logout(); } catch { /* token may already be gone */ }
  await saveToken(null);
  await AsyncStorage.removeItem(CACHE);
  await createGuest();
  await refreshMe();
  for (const fn of afterAuth) await fn();
}

setUnauthorizedHandler(() => {
  // Our token stopped working (deleted elsewhere): start over as a guest.
  void saveToken(null).then(() => { starting = null; return startSession(); }).then(() => Promise.all(afterAuth.map((fn) => fn())));
});

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useSession = () => useSyncExternalStore(subscribe, () => state, () => state);
export const getSession = () => state;
