import { Pressable, ScrollView, Text } from 'react-native';
import { font, radius, spacing } from '@pitchside/core';
import { useTheme } from '../theme';

/** Horizontal row of tab pills (used by league, team and player screens). */
export function Pills<T extends string>({ items, value, onChange, small }: { items: [T, string][]; value: T; onChange: (v: T) => void; small?: boolean }) {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.md }}>
      {items.map(([k, label]) => (
        <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="tab" accessibilityState={{ selected: value === k }}
          style={{ paddingHorizontal: small ? 12 : 16, paddingVertical: small ? 5 : 8, borderRadius: radius.pill, backgroundColor: value === k ? colors.primary : colors.surface, borderWidth: 1, borderColor: value === k ? colors.primary : colors.border }}>
          <Text style={{ color: value === k ? colors.onPrimary : colors.text, fontWeight: '700', fontSize: small ? font.sm : font.md }}>{label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
