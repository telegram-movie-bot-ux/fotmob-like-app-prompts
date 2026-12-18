import { Text, View } from 'react-native';
import { font, spacing, type MetricRow } from '@pitchside/core';
import { useTheme } from '../../theme';

const fmt = (v: number | null, pct?: boolean) => (v == null ? '–' : pct ? `${Math.round(v)}%` : v >= 10 ? v.toFixed(1) : v.toFixed(2));
import { percentileColor as pctColor } from '@pitchside/core';
export { pctColor };

export function PercentileBars({ rows }: { rows: MetricRow[] }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: spacing.md }}>
      {rows.map(({ def, value, percentile }) => (
        <View key={def.key} accessible accessibilityLabel={`${def.label}: ${fmt(value, def.percent)}${percentile != null ? `, better than or equal to ${percentile}% of players` : ''}`} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.text, fontSize: font.sm }}>{def.label}</Text>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: font.sm }}>{fmt(value, def.percent)}{percentile != null && <Text style={{ color: colors.textMuted, fontWeight: '500' }}>{`   ${percentile}th pct`}</Text>}</Text>
          </View>
          <View style={{ height: 6, backgroundColor: colors.surfaceAlt, borderRadius: 3, overflow: 'hidden' }}>
            {percentile != null && <View style={{ width: `${Math.max(3, percentile)}%`, height: '100%', backgroundColor: pctColor(percentile), borderRadius: 3 }} />}
          </View>
        </View>
      ))}
    </View>
  );
}
