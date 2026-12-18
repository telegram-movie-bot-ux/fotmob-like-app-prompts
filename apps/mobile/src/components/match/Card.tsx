import type { ReactNode } from 'react';
import { Text, View, type ViewStyle } from 'react-native';
import { font, radius, spacing } from '@pitchside/core';
import { useTheme } from '../../theme';

export function Card({ title, children, style }: { title?: string; children: ReactNode; style?: ViewStyle }) {
  const { colors } = useTheme();
  return (
    <View style={[{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.border, gap: spacing.sm }, style]}>
      {title && <Text accessibilityRole="header" style={{ color: colors.textMuted, fontWeight: '700', fontSize: font.sm, textTransform: 'uppercase' }}>{title}</Text>}
      {children}
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  const { colors } = useTheme();
  return <Text style={{ color: colors.textMuted, textAlign: 'center', padding: spacing.xl, fontSize: font.md }}>{text}</Text>;
}
