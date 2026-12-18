import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, spacing, type Competition, type Fixture, type MatchCenterExtras } from '@pitchside/core';
import { useTheme } from '../../theme';
import { Card } from './Card';
import { RatingBadge } from './RatingBadge';

export function PlayerOfTheMatch({ fixture: f, potm }: { fixture: Fixture; potm: MatchCenterExtras['playerOfTheMatch'] }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  if (!potm) return null;
  const team = potm.teamId === f.homeTeam.id ? f.homeTeam : f.awayTeam;
  return (
    <Card title={t('match.potm')} style={{ borderColor: colors.accent }}>
      <Pressable onPress={() => router.push(`/player/${potm.player.playerId}`)} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.primary, fontWeight: '800', fontSize: font.lg }}>{potm.player.number ?? '★'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: font.lg }}>{potm.player.name}</Text>
          <Text style={{ color: colors.textMuted }}>{team.name}</Text>
        </View>
        <RatingBadge rating={potm.player.rating!} size="lg" />
      </Pressable>
    </Card>
  );
}

export function MatchInfo({ fixture: f, competition, venue }: { fixture: Fixture; competition: Competition; venue: MatchCenterExtras['venue'] }) {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const rows: [string, string][] = [
    [t('match.kickoff'), new Date(f.kickoff).toLocaleString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })],
    [competition.name, f.round ?? ''],
  ];
  if (venue) rows.push([t('match.venue'), [venue.name, venue.city].filter(Boolean).join(', ')]);
  if (venue?.capacity) rows.push([t('match.capacity'), venue.capacity.toLocaleString(i18n.language)]);
  if (f.referee) rows.push([t('match.referee'), f.referee]);
  return (
    <Card title={t('match.info')}>
      {rows.map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: 3 }}>
          <Text style={{ color: colors.textMuted }}>{k}</Text>
          <Text style={{ color: colors.text, fontWeight: '600', flexShrink: 1, textAlign: 'right' }}>{v}</Text>
        </View>
      ))}
    </Card>
  );
}
