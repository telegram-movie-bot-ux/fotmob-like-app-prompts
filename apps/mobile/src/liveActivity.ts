import { requireOptionalNativeModule, type EventSubscription } from 'expo';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import type { Fixture } from '@pitchside/core';
import { api } from './api';

/** The iOS native module (modules/pitchside-native). Null on Android, web and Expo Go. */
interface PitchsideNative {
  areActivitiesEnabled(): boolean;
  start(attributes: Record<string, unknown>, state: Record<string, unknown>): Promise<string>;
  end(fixtureId: string): Promise<void>;
  runningFixtureIds(): string[];
  observePushToStart(): void;
  sendToWatch(json: string): void;
  addListener(event: 'onPushToStartToken', fn: (e: { token: string }) => void): EventSubscription;
  addListener(event: 'onActivityToken', fn: (e: { fixtureId: string; activityId: string; token: string }) => void): EventSubscription;
  addListener(event: 'onActivityEnded', fn: (e: { fixtureId: string; activityId: string }) => void): EventSubscription;
}
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<PitchsideNative>('PitchsideNative') : null;

/** "Track on Lock Screen" (iOS Live Activity) or "Pin live score" (Android ongoing notification). */
export const liveTracking = Platform.OS === 'ios' ? (native?.areActivitiesEnabled() ? 'activity' : null) : Platform.OS === 'android' ? 'pin' : null;

export const isTracking = (fixtureId: string) => !!native?.runningFixtureIds().includes(fixtureId);

export async function startTracking(f: Fixture) {
  if (Platform.OS === 'android') { await api.pinLiveCard(f.id, true); return; }
  if (!native) return;
  const code = (t: Fixture['homeTeam']) => t.code ?? t.name.slice(0, 3).toUpperCase();
  await native.start(
    { fixtureId: f.id, homeName: f.homeTeam.shortName, awayName: f.awayTeam.shortName, homeCode: code(f.homeTeam), awayCode: code(f.awayTeam), competition: '' },
    { home: f.score.home ?? 0, away: f.score.away ?? 0, minute: f.minute != null ? `${f.minute}'` : '', status: f.status, lastEvent: null },
  );
}

export async function stopTracking(fixtureId: string) {
  if (Platform.OS === 'android') { await api.pinLiveCard(fixtureId, false); return; }
  await native?.end(fixtureId);
}

/** Sends Live Activity tokens to the server, which then pushes score updates (and starts activities at kick-off). */
export function useLiveActivityTokens(userId: string | null) {
  useEffect(() => {
    if (!native || !userId) return;
    const subs = [
      native.addListener('onPushToStartToken', ({ token }) => { void api.registerLiveActivity(token, 'start').catch(() => {}); }),
      native.addListener('onActivityToken', ({ token, fixtureId }) => { void api.registerLiveActivity(token, 'update', fixtureId).catch(() => {}); }),
    ];
    native.observePushToStart();
    return () => subs.forEach((s) => s.remove());
  }, [userId]);
}

export const sendToWatch = (json: string) => native?.sendToWatch(json);
