import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Path, Text as SvgText } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { font, isLive, type Fixture, type WinProbSeriesPoint } from '@pitchside/core';
import { api } from '../../api';
import { useTheme } from '../../theme';
import { Card } from './Card';

const H = 120;
const AWAY = '#4DABF7';
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Stacked home / draw / away chances by minute, with goals marked. */
export function WinProbCard({ fixture, xg }: { fixture: Fixture; xg: boolean }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [w, setW] = useState(0);
  const q = useQuery({
    queryKey: ['winprob', fixture.id, fixture.status, fixture.score.home, fixture.score.away, fixture.minute],
    queryFn: () => api.winProbability(fixture.id),
    staleTime: isLive(fixture.status) ? 30_000 : 600_000,
    placeholderData: (prev) => prev,
  });
  const d = q.data;
  if (!d) return null;
  const s = d.series;
  const maxM = Math.max(90, s.at(-1)?.m ?? 90);
  const x = (m: number) => (m / maxM) * w;
  const y = (v: number) => H - v * H;
  const area = (lo: (p: WinProbSeriesPoint) => number, hi: (p: WinProbSeriesPoint) => number) =>
    s.length < 2 ? '' : `M${s.map((p) => `${x(p.m)},${y(hi(p))}`).join('L')}L${[...s].reverse().map((p) => `${x(p.m)},${y(lo(p))}`).join('L')}Z`;
  const goals = s.filter((p, i) => i > 0 && (p.sh !== s[i - 1].sh || p.sa !== s[i - 1].sa));
  const now = d.now;
  const legend: [string, string, number][] = [[fixture.homeTeam.shortName, colors.primary, now.home], [t('winprob.draw'), colors.textMuted, now.draw], [fixture.awayTeam.shortName, AWAY, now.away]];

  return (
    <Card title={t('winprob.title')}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} accessible
        accessibilityLabel={t('winprob.a11y', { home: fixture.homeTeam.name, h: pct(now.home), d: pct(now.draw), away: fixture.awayTeam.name, a: pct(now.away) })}>
        {legend.map(([label, c, v]) => (
          <View key={label} style={{ alignItems: 'center', flex: 1 }}>
            <Text style={{ color: c, fontSize: font.lg, fontWeight: '800' }}>{pct(v)}</Text>
            <Text style={{ color: colors.textMuted, fontSize: font.xs }} numberOfLines={1}>{label}</Text>
          </View>
        ))}
      </View>
      {s.length > 1 && (
        <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} importantForAccessibility="no-hide-descendants">
          {w > 0 && (
            <Svg width={w} height={H + 14}>
              <Path d={area(() => 0, (p) => p.h)} fill={colors.primary} opacity={0.85} />
              <Path d={area((p) => p.h, (p) => p.h + p.d)} fill={colors.textMuted} opacity={0.35} />
              <Path d={area((p) => p.h + p.d, () => 1)} fill={AWAY} opacity={0.8} />
              <Line x1={x(45)} x2={x(45)} y1={0} y2={H} stroke={colors.background} strokeDasharray="3 3" />
              {goals.map((g) => <Line key={g.m} x1={x(g.m)} x2={x(g.m)} y1={0} y2={H} stroke={colors.accent} strokeWidth={2} />)}
              {[0, 45, 90].map((m) => <SvgText key={m} x={Math.min(Math.max(x(m), 8), w - 10)} y={H + 12} fontSize={10} fill={colors.textMuted} textAnchor="middle">{`${m}'`}</SvgText>)}
            </Svg>
          )}
        </View>
      )}
      <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t('winprob.prematch', { h: pct(d.prematch.home), d: pct(d.prematch.draw), a: pct(d.prematch.away) })}</Text>
      {xg && d.deserved && (
        <Text style={{ color: colors.text, fontSize: font.sm, fontWeight: '600' }}>
          {t('winprob.deserved', { result: d.deserved.verdict === 'draw' ? t('winprob.draw') : d.deserved.verdict === 'home' ? fixture.homeTeam.name : fixture.awayTeam.name, p: pct(Math.max(d.deserved.home, d.deserved.draw, d.deserved.away)) })}
        </Text>
      )}
    </Card>
  );
}
