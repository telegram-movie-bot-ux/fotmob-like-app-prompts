import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { hideScore, type Fixture } from '@pitchside/core';
import { useSession } from './session';

/**
 * Spoiler-free mode: with "Spoiler-free" on (Settings → Notifications), scores stay hidden
 * across the app until you tap to reveal a match. Revealed matches are remembered on this device.
 */
const KEY = 'pitchside:revealed';
let revealed = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

void AsyncStorage.getItem(KEY).then((raw) => {
  if (!raw) return;
  try { revealed = new Set((JSON.parse(raw) as string[]).slice(-500)); emit(); } catch { /* ignore a bad value */ }
});

export function reveal(fixtureId: string) {
  if (revealed.has(fixtureId)) return;
  revealed = new Set([...revealed, fixtureId]);
  void AsyncStorage.setItem(KEY, JSON.stringify([...revealed].slice(-500)));
  emit();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** `hidden(f)` is true while a match's score should stay covered. */
export function useSpoilers() {
  const on = !!useSession().prefs.hideScores;
  const set = useSyncExternalStore(subscribe, () => revealed, () => revealed);
  return { on, hidden: (f: Pick<Fixture, 'id' | 'status'>) => hideScore(f, on, set), reveal };
}
