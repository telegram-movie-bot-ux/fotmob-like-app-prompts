import { useQuery } from '@tanstack/react-query';
import * as AppleAuthentication from 'expo-apple-authentication';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing } from '@pitchside/core';
import { api, ApiError } from '../src/api';
import { GoogleButton } from '../src/components/GoogleButton';
import { Pills } from '../src/components/Pills';
import { Button } from '../src/components/SettingRow';
import { adopt } from '../src/session';
import { useTheme } from '../src/theme';

/** Sign in / create account. A guest's follows are kept (upgrade) or merged (sign-in). */
export default function AuthScreen() {
  const { colors, dark } = useTheme();
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<'in' | 'up'>(params.mode === 'up' ? 'up' : 'in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const providers = useQuery({ queryKey: ['authProviders'], queryFn: api.authProviders });
  const appleAvailable = useQuery({ queryKey: ['appleAvailable'], queryFn: () => (Platform.OS === 'ios' ? AppleAuthentication.isAvailableAsync() : Promise.resolve(false)) });

  const run = async (fn: () => Promise<Awaited<ReturnType<typeof api.login>>>) => {
    setBusy(true); setError(null);
    try {
      const r = await fn();
      await adopt(r);
      router.back();
    } catch (e) {
      if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') { setBusy(false); return; }
      setError(e instanceof ApiError ? e.message : (e as Error).message);
    }
    setBusy(false);
  };

  const apple = () => run(async () => {
    const c = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL] });
    if (!c.identityToken) throw new Error('No identity token from Apple');
    const fullName = [c.fullName?.givenName, c.fullName?.familyName].filter(Boolean).join(' ');
    return api.signInApple({ identityToken: c.identityToken, fullName: fullName || undefined });
  });

  const field = { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.text, borderWidth: 1, borderColor: colors.border, fontSize: font.md } as const;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Stack.Screen options={{ title: mode === 'in' ? t('auth.signIn') : t('auth.signUp') }} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }} keyboardShouldPersistTaps="handled">
        <View style={{ marginHorizontal: -spacing.md }}>
          <Pills items={[['in', t('auth.signIn')], ['up', t('auth.signUp')]]} value={mode} onChange={(m) => { setMode(m); setError(null); }} />
        </View>
        <Text style={{ color: colors.textMuted }}>{t('auth.keepFollows')}</Text>
        {mode === 'up' && <TextInput value={name} onChangeText={setName} placeholder={t('auth.name')} placeholderTextColor={colors.textMuted} style={field} autoComplete="name" accessibilityLabel={t('auth.name')} />}
        <TextInput value={email} onChangeText={setEmail} placeholder={t('auth.email')} placeholderTextColor={colors.textMuted} style={field} autoCapitalize="none" keyboardType="email-address"
          autoComplete="email" textContentType="emailAddress" accessibilityLabel={t('auth.email')} />
        <TextInput value={password} onChangeText={setPassword} placeholder={t('auth.password')} placeholderTextColor={colors.textMuted} style={field} secureTextEntry
          autoComplete={mode === 'up' ? 'new-password' : 'current-password'} textContentType={mode === 'up' ? 'newPassword' : 'password'} accessibilityLabel={t('auth.password')} />
        {mode === 'up' && <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t('auth.passwordHint')}</Text>}
        {error && <Text accessibilityLiveRegion="polite" style={{ color: colors.danger }}>{error}</Text>}
        <Button disabled={busy || !email || !password} label={mode === 'in' ? t('auth.submitIn') : t('auth.submitUp')}
          onPress={() => void run(() => (mode === 'in' ? api.login({ email, password }) : api.register({ email, password, displayName: name || undefined })))} />

        {(appleAvailable.data && providers.data?.apple) || providers.data?.google ? <Text style={{ color: colors.textMuted, textAlign: 'center' }}>{t('auth.or')}</Text> : null}
        {appleAvailable.data && providers.data?.apple && (
          <AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={999} style={{ height: 48 }} onPress={() => void apple()} />
        )}
        {providers.data?.google && <GoogleButton disabled={busy} onToken={(idToken) => void run(() => api.signInGoogle({ idToken }))} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
