import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './SettingRow';

WebBrowser.maybeCompleteAuthSession();

/** Google client ids come from the build (EXPO_PUBLIC_GOOGLE_*_CLIENT_ID); without them the button is hidden. */
const ids = {
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
};
export const googleConfigured = !!(ids.iosClientId || ids.androidClientId || ids.webClientId);

function Inner({ onToken, disabled }: { onToken: (idToken: string) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  const [request, response, prompt] = Google.useIdTokenAuthRequest(ids);
  useEffect(() => {
    if (response?.type === 'success' && response.params.id_token) onToken(response.params.id_token);
  }, [response, onToken]);
  return <Button kind="secondary" label={`G  ${t('auth.google')}`} disabled={disabled || !request} onPress={() => void prompt()} />;
}

export function GoogleButton(props: { onToken: (idToken: string) => void; disabled?: boolean }) {
  return googleConfigured ? <Inner {...props} /> : null;
}
