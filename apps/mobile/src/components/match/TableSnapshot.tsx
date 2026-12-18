import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, spacing, type Fixture, type StandingRow } from '@pitchside/core';
import { useTheme } from '../../theme';
import { Card, Empty } from './Card';
import { Crest } from '../Crest';

export function TableSnapshot({ fixture: f, rows, season }: { fixture: Fixture; rows: StandingRow[] | undefined; season: string | null | undefined }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  if (!rows?.length) return <Empty text={t('match.noTable')} />;
  const ids = new Set([f.homeTeam.id, f.awayTeam.id]);
  const zoneColor = (z: string | null) => (!z ? 'transparent' : /relegat/i.test(z) ? colors.danger : /qualif|play/i.test(z) ? '#4DABF7' : colors.live);
  const cell = { width: 32, textAlign: 'right' as const, color: colors.textMuted, fontSize: font.sm };
  return (
    <Card title={season ?? undefined}>
      <View style={{ flexDirection: 'row', paddingVertical: 4 }}>
        <Text style={{ ...cell, width: 26, textAlign: 'left' }}>#</Text>
        <Text style={{ flex: 1, color: colors.textMuted, fontSize: font.sm }}>{t('table.team')}</Text>
        <Text style={cell}>{t('table.p')}</Text><Text style={cell}>{t('table.gd')}</Text><Text style={cell}>{t('table.pts')}</Text>
      </View>
      {rows.map((r) => {
        const hl = ids.has(r.team.id);
        return (
          <Pressable key={`${r.group}-${r.team.id}`} onPress={() => router.push(`/team/${r.team.id}`)} accessibilityRole="link" accessibilityLabel={`${r.rank}, ${r.team.name}, ${r.points} points`}
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderLeftWidth: 3, borderLeftColor: zoneColor(r.zone), paddingLeft: 4, backgroundColor: hl ? colors.surfaceAlt : 'transparent', borderRadius: 4 }}>
            <Text style={{ width: 22, color: colors.text, fontWeight: '700', fontSize: font.sm }}>{r.rank}</Text>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Crest uri={r.team.logoUrl} name={r.team.name} size={16} />
              <Text numberOfLines={1} style={{ color: colors.text, fontWeight: hl ? '800' : '500', flexShrink: 1 }}>{r.team.name}</Text>
            </View>
            <Text style={cell}>{r.played}</Text>
            <Text style={cell}>{r.goalDiff > 0 ? `+${r.goalDiff}` : r.goalDiff}</Text>
            <Text style={{ ...cell, color: colors.text, fontWeight: '800' }}>{r.points}</Text>
          </Pressable>
        );
      })}
    </Card>
  );
}
