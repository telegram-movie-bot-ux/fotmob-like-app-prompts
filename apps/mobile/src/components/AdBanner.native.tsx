import { useQuery } from '@tanstack/react-query';
import { Platform, View } from 'react-native';
import { BannerAd, BannerAdSize, TestIds } from 'react-native-google-mobile-ads';
import { api } from '../api';
import { useSession } from '../session';

/**
 * One small banner at the bottom of list screens for free accounts; never shown to Pro.
 * Uses Google's test unit in development and hides itself in a release build without a unit id.
 */
const UNIT = __DEV__ ? TestIds.BANNER : Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER : process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER;

export function AdBanner() {
  const { user } = useSession();
  const ent = useQuery({ queryKey: ['entitlements', user?.id], queryFn: api.entitlements, enabled: !!user, staleTime: 600_000 });
  if (!UNIT || !ent.data?.ads) return null;
  return (
    <View style={{ alignItems: 'center' }}>
      <BannerAd unitId={UNIT} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} requestOptions={{ requestNonPersonalizedAdsOnly: true }} />
    </View>
  );
}
