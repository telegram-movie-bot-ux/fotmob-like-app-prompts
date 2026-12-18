import { useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { router } from 'expo-router';
import { font, ratingBand } from '@pitchside/core';
import { useTheme } from '../../theme';

const BAND = { great: '#C6FF3D', good: '#2FB36B', ok: '#E0A21B', poor: '#FF4D4F' } as const;

/** Bar per match (oldest left), height from rating 5–10. Tap a bar to open the match. */
export function RatingChart({ matches }: { matches: { fixtureId: string; rating: number; opponent: { name: string; shortName: string }; goals: number; kickoff: string }[] }) {
  const { colors } = useTheme();
  const [w, setW] = useState(0);
  const list = [...matches].reverse();
  const H = 120;
  const avg = list.reduce((a, m) => a + m.rating, 0) / Math.max(1, list.length);
  const y = (r: number) => ((Math.min(10, Math.max(5, r)) - 5) / 5) * H;
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  const barW = list.length ? Math.min(26, (w - 8) / list.length - 6) : 0;
  return (
    <View onLayout={onLayout}>
      <View style={{ height: H + 18, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 18 + y(avg), borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.textMuted }} />
        {list.map((m) => (
          <Pressable key={m.fixtureId} onPress={() => router.push(`/match/${m.fixtureId}`)} accessibilityLabel={`${m.rating.toFixed(1)} against ${m.opponent.name}${m.goals ? `, ${m.goals} goal${m.goals > 1 ? 's' : ''}` : ''}`}
            style={{ alignItems: 'center', width: barW + 6 }}>
            <Text style={{ fontSize: 9, color: colors.text, fontWeight: '700', marginBottom: 2 }}>{m.rating.toFixed(1)}</Text>
            <View style={{ width: barW, height: Math.max(4, y(m.rating)), backgroundColor: BAND[ratingBand(m.rating)], borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
            <Text numberOfLines={1} style={{ fontSize: 9, color: colors.textMuted, marginTop: 3, width: barW + 10, textAlign: 'center' }}>{m.goals ? '⚽' : (m.opponent.shortName ?? m.opponent.name).slice(0, 3).toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={{ color: colors.textMuted, fontSize: font.xs, marginTop: 4 }}>avg {avg.toFixed(2)}</Text>
    </View>
  );
}
