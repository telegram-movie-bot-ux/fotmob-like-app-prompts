import type { ExpoConfig } from 'expo/config';

/**
 * Native settings for the iOS and Android builds.
 * Public, build-time values come from EXPO_PUBLIC_* / build env (see .env.example); no secrets here.
 */
const APP_GROUP = 'group.app.pitchside.mobile';
// Google's published sample app IDs, used until real AdMob IDs are set (the SDK needs some ID to start).
const ADMOB_ANDROID = process.env.ADMOB_ANDROID_APP_ID || 'ca-app-pub-3940256099942544~3347511713';
const ADMOB_IOS = process.env.ADMOB_IOS_APP_ID || 'ca-app-pub-3940256099942544~1458002511';

const config: ExpoConfig = {
  name: 'Pitchside',
  slug: 'pitchside',
  scheme: 'pitchside',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: 'app.pitchside.mobile',
    appleTeamId: process.env.APPLE_TEAM_ID,
    buildNumber: '1',
    supportsTablet: true,
    usesAppleSignIn: true,
    entitlements: { 'com.apple.security.application-groups': [APP_GROUP] },
    infoPlist: {
      NSSupportsLiveActivities: true,
      NSSupportsLiveActivitiesFrequentUpdates: true,
      ITSAppUsesNonExemptEncryption: false,
    },
    // Required-reason APIs used by the app and its libraries (App Store privacy manifest).
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [
        { NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeEmailAddress', NSPrivacyCollectedDataTypeLinked: true, NSPrivacyCollectedDataTypeTracking: false, NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'] },
        { NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeUserID', NSPrivacyCollectedDataTypeLinked: true, NSPrivacyCollectedDataTypeTracking: false, NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'] },
        { NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeOtherUserContent', NSPrivacyCollectedDataTypeLinked: true, NSPrivacyCollectedDataTypeTracking: false, NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'] },
        { NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypePurchaseHistory', NSPrivacyCollectedDataTypeLinked: true, NSPrivacyCollectedDataTypeTracking: false, NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'] },
        { NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeAdvertisingData', NSPrivacyCollectedDataTypeLinked: false, NSPrivacyCollectedDataTypeTracking: false, NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeThirdPartyAdvertising'] },
      ],
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1', '1C8F.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1'] },
      ],
    },
  },
  android: {
    package: 'app.pitchside.mobile',
    versionCode: 1,
    permissions: ['POST_NOTIFICATIONS'],
  },
  web: { bundler: 'metro', output: 'single' },
  plugins: [
    'expo-router',
    'expo-localization',
    'expo-secure-store',
    'expo-web-browser',
    ['expo-notifications', { color: '#146B45', defaultChannel: 'match-events' }],
    'expo-apple-authentication',
    // iOS widget + Live Activity (targets/widgets) and Apple Watch app (targets/watch).
    '@bacons/apple-targets',
    ['react-native-android-widget', {
      widgets: [{ name: 'NextMatch', label: 'Next match', description: 'Your team\u2019s live or next match', minWidth: '180dp', minHeight: '90dp', targetCellWidth: 3, targetCellHeight: 1, resizeMode: 'horizontal|vertical', updatePeriodMillis: 1800000 }],
    }],
    ['react-native-google-mobile-ads', { androidAppId: ADMOB_ANDROID, iosAppId: ADMOB_IOS, delayAppMeasurementInit: true }],
  ],
  experiments: { typedRoutes: false },
  extra: { eas: { projectId: process.env.EAS_PROJECT_ID } },
};

export default config;
