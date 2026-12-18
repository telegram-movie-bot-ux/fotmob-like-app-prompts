import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Polygon, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../../theme';

export { RADAR_LABEL, SERIES_COLORS } from '@pitchside/core';

/**
 * Percentile radar (0–100 on every axis). Several series overlay for comparisons.
 * Missing values sit at the centre.
 */
export function Radar({ labels, series, label }: { labels: string[]; series: { color: string; values: (number | null)[] }[]; label: string }) {
  const { colors, dark } = useTheme();
  const [w, setW] = useState(0);
  const size = Math.min(w, 360);
  const cx = size / 2, cy = size / 2, r = size / 2 - 58;
  const n = labels.length;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + Math.cos(a) * r * v, cy + Math.sin(a) * r * v] as const;
  };
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  return (
    <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={label} style={{ alignItems: 'center' }}>
      {size > 0 && (
        <Svg width={size} height={size}>
          {[0.25, 0.5, 0.75, 1].map((k) => <Polygon key={k} points={labels.map((_, i) => pt(i, k).join(',')).join(' ')} fill="none" stroke={colors.border} strokeWidth={1} />)}
          {labels.map((_, i) => { const [x, y] = pt(i, 1); return <Line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke={colors.border} strokeWidth={1} />; })}
          {series.map((s, si) => (
            <G key={si}>
              <Polygon points={s.values.map((v, i) => pt(i, (v ?? 0) / 100).join(',')).join(' ')} fill={s.color} fillOpacity={dark ? 0.22 : 0.3} stroke={s.color} strokeWidth={2} />
              {s.values.map((v, i) => { const [x, y] = pt(i, (v ?? 0) / 100); return <Circle key={i} cx={x} cy={y} r={3} fill={s.color} />; })}
            </G>
          ))}
          {labels.map((l, i) => {
            // Centred labels pushed just outside the rim, so none run off the edge.
            const [x, y] = pt(i, 1.22);
            return l.split('\n').map((line, k) => (
              <SvgText key={`${i}-${k}`} x={x} y={y + k * 12 - (l.includes('\n') ? 4 : 0)} fill={colors.textMuted} fontSize={10.5} fontWeight="600" fontFamily="System, -apple-system, Segoe UI, Roboto, sans-serif" textAnchor="middle" alignmentBaseline="middle">{line}</SvgText>
            ));
          })}
        </Svg>
      )}
    </View>
  );
}
