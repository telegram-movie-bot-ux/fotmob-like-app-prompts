import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { api } from './api';
import { onAccountChange } from './session';

/**
 * Push notifications. The app asks for permission only when the user turns
 * notifications on (onboarding or settings), then registers the native device
 * token (APNs on iOS, FCM on Android) with our server, which sends directly.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export type PushStatus = 'unsupported' | 'denied' | 'undetermined' | 'granted';

export async function pushStatus(): Promise<PushStatus> {
  if (Platform.OS === 'web' || !Device.isDevice) return 'unsupported';
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

let lastToken: string | null = null;

async function register() {
  const t = await Notifications.getDevicePushTokenAsync();
  const token = typeof t.data === 'string' ? t.data : JSON.stringify(t.data);
  lastToken = token;
  await api.registerDevice({ token, provider: Platform.OS === 'ios' ? 'apns' : 'fcm', platform: Platform.OS === 'ios' ? 'ios' : 'android' });
}

/** Asks for permission if needed and registers this device. Returns the resulting status. */
export async function enablePush(): Promise<PushStatus> {
  if (Platform.OS === 'web' || !Device.isDevice) return 'unsupported';
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('match-events', {
      name: 'Match events', importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 200, 120, 200], lightColor: '#C6FF3D',
    });
    // Quiet, in-place live score for a match you pinned (updated by the server, replaced by tag).
    await Notifications.setNotificationChannelAsync('live-score', {
      name: 'Live score', importance: Notifications.AndroidImportance.LOW, sound: null, vibrationPattern: null, showBadge: false,
    });
  }
  let p = await Notifications.getPermissionsAsync();
  if (!p.granted && p.canAskAgain) p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  if (!p.granted) return p.canAskAgain ? 'undetermined' : 'denied';
  await register();
  return 'granted';
}

/** On launch: if already allowed, refresh the token registration (tokens can change). */
export async function resumePush() {
  if ((await pushStatus()) === 'granted') await register().catch(() => {});
}
onAccountChange(resumePush);

/** Opens what a notification is about when tapped. */
export function openNotificationTarget(data: Record<string, unknown> | null | undefined) {
  const url = typeof data?.url === 'string' ? data.url : null;
  if (!url) return;
  if (url.startsWith('/')) router.push(url as never);
  else if (typeof data?.articleId === 'string') router.push(`/article/${data.articleId}` as never);
  else if (/^https:\/\//.test(url)) void WebBrowser.openBrowserAsync(url);
}

export function listenForTaps(): () => void {
  if (Platform.OS === 'web') return () => {};
  const last = Notifications.getLastNotificationResponse();
  if (last) openNotificationTarget(last.notification.request.content.data);
  const sub = Notifications.addNotificationResponseReceivedListener((r) => openNotificationTarget(r.notification.request.content.data));
  const tokenSub = Notifications.addPushTokenListener(() => { void register().catch(() => {}); });
  return () => { sub.remove(); tokenSub.remove(); };
}

export const currentPushToken = () => lastToken;
