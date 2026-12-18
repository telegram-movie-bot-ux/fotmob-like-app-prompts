import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing } from '@pitchside/core';
import { api, qk } from '../../src/api';
import { Crest } from '../../src/components/Crest';
import { Skeleton } from '../../src/components/Skeleton';
import { useTheme } from '../../src/theme';

export default function LeaguesScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const q = useQuery({ queryKey: qk.competitions, queryFn: () => api.competitions(), staleTime: 3_600_000 });
  const list = useMemo(() => {
    const s = query.trim().toLowerCase();
    return (q.data ?? []).filter((c) => !s || c.name.toLowerCase().includes(s) || c.country.name.toLowerCase().includes(s));
  }, [q.data, query]);

  return (
    <View style={{ flex: 1 }}>
      <TextInput value={query} onChangeText={setQuery} placeholder={t('leagues.search')} placeholderTextColor={colors.textMuted} accessibilityLabel={t('leagues.search')}
        style={{ margin: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.text, borderWidth: 1, borderColor: colors.border, fontSize: font.md }} />
      {q.isPending ? (
        <View style={{ padding: spacing.md, gap: 14 }}>{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} style={{ height: 22, width: `${80 - i * 7}%` }} />)}</View>
      ) : (
        <FlatList data={list} keyExtractor={(c) => c.id} contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: 40 }}
          ListEmptyComponent={<Text style={{ color: colors.textMuted, textAlign: 'center', padding: spacing.xl }}>{t('leagues.empty')}</Text>}
          renderItem={({ item: c }) => (
            <Pressable onPress={() => router.push(`/league/${c.id}`)} accessibilityRole="link" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 })}>
              <Crest uri={c.logoUrl} name={c.name} size={28} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '600', fontSize: font.md }}>{c.name}</Text>
                <Text style={{ color: colors.textMuted, fontSize: font.sm }}>{c.country.name}{c.gender === 'WOMEN' ? ' · W' : ''}</Text>
              </View>
              <Text style={{ color: colors.textMuted }}>›</Text>
            </Pressable>
          )} />
      )}
    </View>
  );
}
