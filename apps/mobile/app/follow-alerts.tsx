import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ALERTS_FOR_KIND, DEFAULT_ALERTS, font, spacing, type AlertType, type FollowKind } from '@pitchside/core';
import { Card } from '../src/components/match/Card';
import { Button, SwitchRow } from '../src/components/SettingRow';
import { setFollowAlerts, useFollows } from '../src/follows';
import { useSession } from '../src/session';
import { useTheme } from '../src/theme';

/** Alerts for one followed team, league, player or match. */
export default function FollowAlerts() {
  const { kind, id, name } = useLocalSearchParams<{ kind: FollowKind; id: string; name?: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const session = useSession();
  const f = useFollows();
  const custom = f.alerts(kind, id);
  const value = (k: AlertType) => custom?.[k] ?? DEFAULT_ALERTS[kind][k] ?? false;
  const set = (k: AlertType, v: boolean) => {
    const next = Object.fromEntries(ALERTS_FOR_KIND[kind].map((x) => [x, value(x)]));
    next[k] = v;
    void setFollowAlerts(kind, id, next);
  };
  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
      <Stack.Screen options={{ title: name ?? t('follow.custom') }} />
      <Card title={t('alerts.types')}>
        {ALERTS_FOR_KIND[kind].map((k) => (
          <SwitchRow key={k} label={t(`alerts.types_.${k}`)} value={value(k)} onChange={(v) => set(k, v)}
            disabled={!session.prefs.types[k]} hint={!session.prefs.types[k] ? t('alerts.offEverywhere') : undefined} />
        ))}
      </Card>
      {custom && <Button kind="secondary" label={t('alerts.defaults')} onPress={() => void setFollowAlerts(kind, id, null)} />}
      <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t('alerts.perFollowText')}</Text>
    </ScrollView>
  );
}
