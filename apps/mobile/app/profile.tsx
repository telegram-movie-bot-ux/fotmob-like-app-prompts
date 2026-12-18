import { useQuery } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { Alert, Linking, Platform, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing } from '@pitchside/core';
import { api, qk } from '../src/api';
import { API_URL } from '../src/config';
import { Button, NavRow } from '../src/components/SettingRow';
import { useFollows } from '../src/follows';
import { LANGUAGES } from '../src/i18n';
import { signOut, updateMe, useSession } from '../src/session';
import { useTheme, type ThemePref } from '../src/theme';

export default function ProfileScreen() {
  // Opened from the header button on every tab.
  const { colors, pref, setPref } = useTheme();
  const { t, i18n } = useTranslation();
  const session = useSession();
  const follows = useFollows();
  const cfg = useQuery({ queryKey: qk.config, queryFn: api.config });
  const inbox = useQuery({ queryKey: qk.inbox, queryFn: api.inbox, enabled: session.ready, refetchInterval: 60_000 });
  const cal = useQuery({ queryKey: ['calendar', session.user?.id], queryFn: api.calendar, enabled: session.ready });
  const u = session.user;
  const ent = useQuery({ queryKey: ['entitlements', u?.id], queryFn: api.entitlements, enabled: !!u });

  const Segment = <T extends string>({ options, value, onChange }: { options: [T, string][]; value: string; onChange: (v: T) => void }) => (
    <View style={{ flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 3 }}>
      {options.map(([k, label]) => (
        <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="button" accessibilityState={{ selected: value === k }}
          style={{ flex: 1, paddingVertical: 8, borderRadius: radius.sm, alignItems: 'center', backgroundColor: value === k ? colors.accent : 'transparent' }}>
          <Text style={{ color: value === k ? colors.onAccent : colors.text, fontWeight: '600' }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm, borderWidth: 1, borderColor: colors.border }}>
      <Text accessibilityRole="header" style={{ color: colors.textMuted, fontWeight: '700', fontSize: font.sm, textTransform: 'uppercase' }}>{title}</Text>
      {children}
    </View>
  );

  const confirmDelete = () => {
    const go = () => void signOut({ deleteAccount: true });
    if (Platform.OS === 'web') { if (globalThis.confirm?.(t('profile.deleteConfirm'))) go(); return; }
    Alert.alert(t('profile.deleteAccount'), t('profile.deleteConfirm'), [{ text: t('profile.cancel'), style: 'cancel' }, { text: t('profile.delete'), style: 'destructive', onPress: go }]);
  };

  const setLang = (l: string) => { void i18n.changeLanguage(l); void updateMe({ lang: l }).catch(() => {}); };

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: t('tabs.profile') }} />
      <Section title={t('profile.account')}>
        {!u || u.anonymous ? (
          <>
            <Text style={{ color: colors.text, lineHeight: 20 }}>{t('profile.guest')}</Text>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <View style={{ flex: 1 }}><Button label={t('profile.createAccount')} onPress={() => router.push('/auth?mode=up')} /></View>
              <View style={{ flex: 1 }}><Button kind="secondary" label={t('profile.signIn')} onPress={() => router.push('/auth?mode=in')} /></View>
            </View>
          </>
        ) : (
          <>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: font.md }}>{u.displayName ?? u.email}</Text>
            <Text style={{ color: colors.textMuted }}>{t('profile.signedInAs', { who: u.email ?? (u.apple ? 'Apple' : 'Google') })}</Text>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <View style={{ flex: 1 }}><Button kind="secondary" label={t('profile.signOut')} onPress={() => void signOut()} /></View>
              <View style={{ flex: 1 }}><Button kind="danger" label={t('profile.deleteAccount')} onPress={confirmDelete} /></View>
            </View>
          </>
        )}
      </Section>

      <Section title={t('profile.notifications')}>
        <NavRow icon="💎" label={t('pro.title')} value={ent.data?.plan === 'pro' ? t('pro.active') : t('pro.free')} onPress={() => router.push('/pro')} />
        <NavRow icon="📊" label={t('mystats.title')} onPress={() => router.push('/stats')} />
        <NavRow icon="🔔" label={t('profile.notifications')} onPress={() => router.push('/notifications')} />
        <NavRow icon="📥" label={t('profile.inbox')} value={inbox.data?.unread ? String(inbox.data.unread) : undefined} onPress={() => router.push('/inbox')} />
        <NavRow icon="⭐" label={t('profile.follows')} value={String(follows.count)} onPress={() => router.push('/follows')} />
      </Section>

      <Section title={t('profile.calendar')}>
        <Text style={{ color: colors.textMuted }}>{t('profile.calendarHint')}</Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}><Button label={t('profile.subscribe')} disabled={!cal.data} onPress={() => void Linking.openURL(Platform.OS === 'android' ? cal.data!.url : cal.data!.webcal)} /></View>
          <View style={{ flex: 1 }}><Button kind="secondary" label={t('profile.shareLink')} disabled={!cal.data} onPress={() => void Share.share({ message: cal.data!.url, url: cal.data!.url })} /></View>
        </View>
        <Pressable onPress={() => void api.rotateCalendar().then(() => { void cal.refetch(); Alert.alert(t('profile.resetDone')); })} accessibilityRole="button">
          <Text style={{ color: colors.textMuted, textDecorationLine: 'underline', fontSize: font.sm }}>{t('profile.resetLink')}</Text>
        </Pressable>
      </Section>

      <Section title={t('profile.theme')}>
        <Segment<ThemePref> value={pref} onChange={setPref} options={[['system', t('profile.system')], ['light', t('profile.light')], ['dark', t('profile.dark')]]} />
      </Section>
      <Section title={t('profile.language')}>
        <Segment value={i18n.language} onChange={setLang} options={Object.entries(LANGUAGES) as [string, string][]} />
      </Section>
      <Section title={t('profile.dataSource')}>
        <Text style={{ color: colors.text }}>{cfg.data?.provider ?? '…'}</Text>
        <Text style={{ color: colors.textMuted, fontSize: font.sm }}>{t('profile.server')}: {API_URL}</Text>
      </Section>
    </ScrollView>
  );
}
