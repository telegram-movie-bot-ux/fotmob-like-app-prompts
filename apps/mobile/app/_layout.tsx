import '../src/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { Stack, router, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from '../src/theme';
import { startSession, useSession } from '../src/session';
import { initBilling } from '../src/billing';
import { useWidgetSync } from '../src/widgets/useWidgetSync';
import { useLiveActivityTokens } from '../src/liveActivity';
import { syncFollows } from '../src/follows';
import { listenForTaps, resumePush } from '../src/push';

const ONBOARDING_SKIPPED = 'pitchside.onboarding.skipped';

// Offline cache: every query result is saved and shown instantly on next launch.
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 20_000, gcTime: 24 * 3_600_000, retry: 2, networkMode: 'offlineFirst' } },
});
const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'pitchside.cache', throttleTime: 2000 });

function Shell() {
  const { colors, dark } = useTheme();
  const session = useSession();
  const segments = useSegments();

  useEffect(() => {
    void startSession().then(() => Promise.all([syncFollows().catch(() => {}), resumePush()]));
    return listenForTaps();
  }, []);

  // Store purchases are tied to the signed-in account (guests can't buy Pro).
  const uid = session.user && !session.user.anonymous ? session.user.id : null;
  useEffect(() => { void initBilling(uid).catch(() => {}); }, [uid]);
  useWidgetSync();
  useLiveActivityTokens(uid);

  // First launch: show onboarding once (unless skipped or already done on this account).
  useEffect(() => {
    if (!session.ready || !session.user || session.user.onboarded || segments[0] === 'onboarding') return;
    void AsyncStorage.getItem(ONBOARDING_SKIPPED).then((v) => { if (!v) router.replace('/onboarding'); });
  }, [session.ready, session.user, segments]);

  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerStyle: { backgroundColor: colors.surface }, headerTintColor: colors.text, contentStyle: { backgroundColor: colors.background }, headerShadowVisible: false }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="match/[id]" options={{ title: '' }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="auth" options={{ presentation: 'modal', title: '' }} />
        <Stack.Screen name="pro" options={{ presentation: 'modal', title: '' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider client={queryClient} persistOptions={{ persister, maxAge: 24 * 3_600_000, buster: 'v1' }}>
        <ThemeProvider>
          <Shell />
        </ThemeProvider>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}
