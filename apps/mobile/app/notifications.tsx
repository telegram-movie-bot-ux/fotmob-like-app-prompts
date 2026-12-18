import { useQuery } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ALL_ALERT_TYPES, font, spacing, type AlertType, type NotificationPrefs } from '@pitchside/core';
import { Card } from '../src/components/match/Card';
import { Button, NavRow, SwitchRow } from '../src/components/SettingRow';
import { enablePush, pushStatus } from '../src/push';
import { updateMe, useSession } from '../src/session';
import { useTheme } from '../src/theme';

const step = (hhmm: string, by: number) => {
  const m = (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) + by + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Account-wide alert switches, quiet hours, spoiler-free mode and push on this device. */
export default function NotificationSettings() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const session = useSession();
  const push = useQuery({ queryKey: ['pushStatus'], queryFn: pushStatus });
  const [error, setError] = useState<string | null>(null);
  const p = session.prefs;

  const save = (patch: Partial<NotificationPrefs>) => { setError(null); void updateMe({ prefs: patch }).catch((e) => setError((e as Error).message)); };
  const setType = (k: AlertType, v: boolean) => save({ types: { ...p.types, [k]: v } });

  const TimeStepper = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <Text style={{ color: colors.text, flex: 1 }}>{label}</Text>
      <Pressable onPress={() => onChange(step(value, -30))} accessibilityLabel={`${label} −30 min`} hitSlop={8}><Text style={{ color: colors.primary, fontSize: 22, fontWeight: '800' }}>−</Text></Pressable>
      <Text style={{ color: colors.text, fontVariant: ['tabular-nums'], fontWeight: '700', fontSize: font.lg, width: 64, textAlign: 'center' }} accessibilityLabel={`${label} ${value}`}>{value}</Text>
      <Pressable onPress={() => onChange(step(value, 30))} accessibilityLabel={`${label} +30 min`} hitSlop={8}><Text style={{ color: colors.primary, fontSize: 22, fontWeight: '800' }}>+</Text></Pressable>
    </View>
  );

  const pushLabel = { granted: t('alerts.pushOn'), undetermined: t('alerts.pushOff'), denied: t('alerts.pushDenied'), unsupported: t('alerts.pushUnsupported') }[push.data ?? 'undetermined'];

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: t('alerts.title') }} />
      <Card title={t('alerts.push')}>
        <Text style={{ color: colors.text }}>{pushLabel}</Text>
        {push.data === 'undetermined' && <Button label={t('alerts.enable')} onPress={() => void enablePush().then(() => push.refetch())} />}
        {push.data === 'denied' && <Button kind="secondary" label={t('alerts.openSettings')} onPress={() => void Linking.openSettings()} />}
      </Card>
      {error && <Text style={{ color: colors.danger }}>{error}</Text>}
      <Card title={t('alerts.types')}>
        {ALL_ALERT_TYPES.map((k) => <SwitchRow key={k} label={t(`alerts.types_.${k}`)} value={p.types[k]} onChange={(v) => setType(k, v)} />)}
      </Card>
      <Card title={t('alerts.quiet')}>
        <SwitchRow label={t('alerts.quiet')} hint={`${t('alerts.quietText')} ${session.user?.timeZone ?? ''}`} value={p.quietHours.enabled} onChange={(v) => save({ quietHours: { ...p.quietHours, enabled: v } })} />
        {p.quietHours.enabled && (
          <>
            <TimeStepper label={t('alerts.from')} value={p.quietHours.start} onChange={(v) => save({ quietHours: { ...p.quietHours, start: v } })} />
            <TimeStepper label={t('alerts.to')} value={p.quietHours.end} onChange={(v) => save({ quietHours: { ...p.quietHours, end: v } })} />
          </>
        )}
      </Card>
      <Card>
        <SwitchRow label={`🙈 ${t('alerts.hideScores')}`} hint={t('alerts.hideScoresText')} value={p.hideScores} onChange={(v) => save({ hideScores: v })} />
      </Card>
      <Card title={t('alerts.perFollow')}>
        <Text style={{ color: colors.textMuted, fontSize: font.sm }}>{t('alerts.perFollowText')}</Text>
        <NavRow label={t('profile.follows')} onPress={() => router.push('/follows')} />
      </Card>
    </ScrollView>
  );
}
