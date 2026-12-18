import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import type { AlertSwitches, FollowKind } from '@pitchside/core';
import { api } from './api';
import { onAccountChange } from './session';

/**
 * What the user follows, mirrored from the server. Changes apply at once on
 * screen and are sent in the background; a failed change is rolled back.
 */
type Key = `${FollowKind}:${string}`;
let follows = new Map<Key, AlertSwitches | null>();
let version = 0;
const listeners = new Set<() => void>();
const CACHE = 'pitchside.follows.v2';
const LEGACY = 'pitchside.follows.teams'; // Phase 2–3: teams saved on the device only

const emit = () => { version++; listeners.forEach((l) => l()); void AsyncStorage.setItem(CACHE, JSON.stringify([...follows])); };
const key = (kind: FollowKind, id: string): Key => `${kind}:${id}`;

AsyncStorage.getItem(CACHE).then((v) => { if (v && follows.size === 0) { follows = new Map(JSON.parse(v)); emit(); } }).catch(() => {});

/** Loads follows from the server, first moving any follows saved on the device before accounts existed. */
export async function syncFollows() {
  const legacy = await AsyncStorage.getItem(LEGACY).catch(() => null);
  if (legacy) {
    const ids = JSON.parse(legacy) as string[];
    if (ids.length) await api.followMany(ids.map((id) => ({ kind: 'team' as const, id })));
    await AsyncStorage.removeItem(LEGACY);
  }
  const f = await api.follows();
  const next = new Map<Key, AlertSwitches | null>();
  for (const t of f.teams) next.set(key('team', t.team.id), t.alerts);
  for (const c of f.competitions) next.set(key('competition', c.competition.id), c.alerts);
  for (const p of f.players) next.set(key('player', p.player.id), p.alerts);
  for (const x of f.fixtures) next.set(key('fixture', x.fixture.id), x.alerts);
  follows = next;
  emit();
}
onAccountChange(syncFollows);

export const isFollowing = (kind: FollowKind, id: string) => follows.has(key(kind, id));

export async function toggleFollow(kind: FollowKind, id: string) {
  const k = key(kind, id);
  const had = follows.has(k), prev = follows.get(k) ?? null;
  follows = new Map(follows);
  if (had) follows.delete(k); else follows.set(k, null);
  emit();
  try { if (had) await api.unfollow(kind, id); else await api.follow(kind, id); } catch (e) {
    follows = new Map(follows);
    if (had) follows.set(k, prev); else follows.delete(k);
    emit();
    throw e;
  }
}

export async function setFollowAlerts(kind: FollowKind, id: string, alerts: AlertSwitches | null) {
  await api.follow(kind, id, alerts);
  follows = new Map(follows).set(key(kind, id), alerts);
  emit();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snap = () => version;
/** Re-renders when follows change. */
export function useFollows() {
  useSyncExternalStore(subscribe, snap, snap);
  return {
    has: (kind: FollowKind, id: string) => follows.has(key(kind, id)),
    alerts: (kind: FollowKind, id: string) => follows.get(key(kind, id)) ?? null,
    ids: (kind: FollowKind) => [...follows.keys()].filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1)),
    count: follows.size,
  };
}

/* Phase 2–3 helpers, still used by the Matches filter and team pages. */
export function useFollowedTeams(): Set<string> { const f = useFollows(); return new Set(f.ids('team')); }
export const toggleFollowTeam = (id: string) => toggleFollow('team', id).catch(() => {});
