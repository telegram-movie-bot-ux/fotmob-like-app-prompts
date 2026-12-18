import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { compareStats, font, spacing, type Fixture, type TeamMatchStat } from '@pitchside/core';
import { useTheme } from '../../theme';
import { Card, Empty } from './Card';

export function StatBars({ fixture, stats, xg }: { fixture: Fixture; stats: TeamMatchStat[]; xg: boolean }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const rows = compareStats(stats, fixture.homeTeam.id, fixture.awayTeam.id, { xg });
  if (!rows.length) return <Empty text={t('match.noStats')} />;
  const fmt = (v: number, pct?: boolean) => (pct ? `${Math.round(v)}%` : Number.isInteger(v) ? String(v) : v.toFixed(2));
  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{fixture.homeTeam.shortName}</Text>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{fixture.awayTeam.shortName}</Text>
      </View>
      {rows.map(({ def, home, away, homeShare }) => {
        const label = t(`stats.${def.label}`);
        const homeLeads = home > away, awayLeads = away > home;
        return (
          <View key={def.key} accessible accessibilityLabel={`${label}: ${fixture.homeTeam.name} ${fmt(home, def.percent)}, ${fixture.awayTeam.name} ${fmt(away, def.percent)}`} style={{ gap: 6, paddingVertical: spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ width: 56, color: homeLeads ? colors.text : colors.textMuted, fontWeight: homeLeads ? '800' : '500' }}>{fmt(home, def.percent)}</Text>
              <Text style={{ flex: 1, textAlign: 'center', color: colors.text, fontSize: font.sm }}>{label}</Text>
              <Text style={{ width: 56, textAlign: 'right', color: awayLeads ? colors.text : colors.textMuted, fontWeight: awayLeads ? '800' : '500' }}>{fmt(away, def.percent)}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 4, height: 6 }}>
              <View style={{ flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: 3, flexDirection: 'row', justifyContent: 'flex-end', overflow: 'hidden' }}>
                <View style={{ width: `${homeShare * 100}%`, backgroundColor: homeLeads ? colors.primary : colors.textMuted, borderRadius: 3 }} />
              </View>
              <View style={{ flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: 3, overflow: 'hidden' }}>
                <View style={{ width: `${(1 - homeShare) * 100}%`, backgroundColor: awayLeads ? colors.primary : colors.textMuted, borderRadius: 3 }} />
              </View>
            </View>
          </View>
        );
      })}
    </Card>
  );
}
