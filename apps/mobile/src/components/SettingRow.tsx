import type { ReactNode } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { font, spacing } from '@pitchside/core';
import { useTheme } from '../theme';

export function SwitchRow({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 6, opacity: disabled ? 0.5 : 1 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontSize: font.md }}>{label}</Text>
        {hint ? <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={label}
        trackColor={{ true: colors.primary, false: colors.surfaceAlt }} thumbColor={value ? colors.accent : '#ddd'} />
    </View>
  );
}

export function NavRow({ label, value, onPress, icon }: { label: string; value?: ReactNode; onPress: () => void; icon?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}>
      {icon ? <Text style={{ fontSize: 16 }}>{icon}</Text> : null}
      <Text style={{ color: colors.text, fontSize: font.md, flex: 1 }}>{label}</Text>
      {typeof value === 'string' || typeof value === 'number' ? <Text style={{ color: colors.textMuted }}>{value}</Text> : value}
      <Text style={{ color: colors.textMuted, fontSize: 18 }}>›</Text>
    </Pressable>
  );
}

export function Button({ label, onPress, kind = 'primary', disabled }: { label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger'; disabled?: boolean }) {
  const { colors } = useTheme();
  const bg = kind === 'primary' ? colors.accent : 'transparent';
  const fg = kind === 'primary' ? colors.onAccent : kind === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }}
      style={({ pressed }) => ({ backgroundColor: bg, borderWidth: kind === 'primary' ? 0 : 1, borderColor: kind === 'danger' ? colors.danger : colors.border, borderRadius: 999, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center', opacity: disabled ? 0.5 : pressed ? 0.75 : 1 })}>
      <Text style={{ color: fg, fontWeight: '800', fontSize: font.md }}>{label}</Text>
    </Pressable>
  );
}
