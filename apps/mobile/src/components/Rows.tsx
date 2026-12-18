import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { font, spacing, type Fixture } from '@pitchside/core';
import { useTheme } from '../theme';
import { Crest } from './Crest';
import { FixtureRow } from './FixtureRow';

/** Tappable list row with a crest/avatar, title, subtitle and right-side content. */
export function LinkRow({ href, title, subtitle, image, name, right, label }: { href: string; title: string; subtitle?: string | null; image?: string | null; name?: string; right?: ReactNode; label?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={() => router.push(href as any)} accessibilityRole="link" accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}>
      <Crest uri={image ?? null} name={name ?? title} size={30} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: '600', fontSize: font.md }} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={{ color: colors.textMuted, fontSize: font.sm }} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right}
    </Pressable>
  );
}

export function FixtureList({ fixtures, caption }: { fixtures: (Fixture & { competitionName?: string })[]; caption?: (f: Fixture & { competitionName?: string }) => string | null }) {
  const { colors } = useTheme();
  const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return (
    <View>
      {fixtures.map((f) => (
        <View key={f.id}>
          <Text style={{ color: colors.textMuted, fontSize: font.xs, paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
            {new Date(f.kickoff).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}{caption?.(f) ? ` · ${caption(f)}` : ''}
          </Text>
          <FixtureRow f={f} timeZone={TZ} />
        </View>
      ))}
    </View>
  );
}
