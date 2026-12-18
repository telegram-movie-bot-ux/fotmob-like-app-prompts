import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, isoDay, radius } from '@pitchside/core';
import { useTheme } from '../theme';

const RANGE = 14; // days back and forward

export function DateStrip({ value, onChange, timeZone }: { value: string; onChange: (d: string) => void; timeZone: string }) {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const today = isoDay(new Date(), timeZone);
  const days = Array.from({ length: RANGE * 2 + 1 }, (_, i) => {
    const d = new Date(Date.parse(`${today}T12:00:00Z`) + (i - RANGE) * 86_400_000);
    return { iso: d.toISOString().slice(0, 10), date: d, offset: i - RANGE };
  });
  const ITEM = 64;
  useEffect(() => { ref.current?.scrollTo({ x: Math.max(0, (RANGE - 2) * ITEM), animated: false }); }, []);

  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, gap: 4 }}>
      {days.map(({ iso, date, offset }) => {
        const active = iso === value;
        const top = offset === 0 ? t('matches.today') : offset === -1 ? t('matches.yesterday') : offset === 1 ? t('matches.tomorrow')
          : date.toLocaleDateString(i18n.language, { weekday: 'short', timeZone: 'UTC' });
        const bottom = date.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', timeZone: 'UTC' });
        return (
          <Pressable key={iso} onPress={() => onChange(iso)} accessibilityRole="tab" accessibilityState={{ selected: active }}
            style={{ width: ITEM - 4, paddingVertical: 6, borderRadius: radius.md, alignItems: 'center', backgroundColor: active ? colors.accent : 'transparent' }}>
            <Text numberOfLines={1} style={{ fontSize: font.xs, fontWeight: '700', color: active ? colors.onAccent : colors.textMuted }}>{top}</Text>
            <Text style={{ fontSize: font.sm, fontWeight: '600', color: active ? colors.onAccent : colors.text }}>{bottom}</Text>
          </Pressable>
        );
      })}
      <View style={{ width: 8 }} />
    </ScrollView>
  );
}
