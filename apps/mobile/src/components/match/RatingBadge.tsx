import { Text, View } from 'react-native';
import { ratingBand, palette } from '@pitchside/core';

const BG = { great: palette.lime400, good: '#2FB36B', ok: '#E0A21B', poor: palette.red500 } as const;
const FG = { great: palette.green950, good: '#fff', ok: '#1a1200', poor: '#fff' } as const;

export function RatingBadge({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'lg' }) {
  const band = ratingBand(rating);
  const big = size === 'lg';
  return (
    <View accessibilityLabel={`rating ${rating.toFixed(1)}`} style={{ backgroundColor: BG[band], borderRadius: 6, paddingHorizontal: big ? 8 : 4, paddingVertical: big ? 3 : 1, minWidth: big ? 38 : 26, alignItems: 'center' }}>
      <Text style={{ color: FG[band], fontWeight: '800', fontSize: big ? 15 : 10 }}>{rating.toFixed(1)}</Text>
    </View>
  );
}
