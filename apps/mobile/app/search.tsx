import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing, type SearchHit } from '@pitchside/core';
import { api } from '../src/api';
import { Crest } from '../src/components/Crest';
import { useTheme } from '../src/theme';

const RECENT_KEY = 'pitchside.search.recent';

function useDebounced<T>(v: T, ms: number) {
  const [d, setD] = useState(v);
  useEffect(() => { const h = setTimeout(() => setD(v), ms); return () => clearTimeout(h); }, [v, ms]);
  return d;
}

/** Global search. With ?compareWith=<ids> it picks a player to add to a comparison. */
export default function SearchScreen() {
  const { compareWith } = useLocalSearchParams<{ compareWith?: string }>();
  const picking = !!compareWith;
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [recent, setRecent] = useState<SearchHit[]>([]);
  const q = useDebounced(text.trim(), 250);
  const res = useQuery({ queryKey: ['search', q], queryFn: () => api.search(q), enabled: q.length >= 2, staleTime: 60_000 });

  useEffect(() => { AsyncStorage.getItem(RECENT_KEY).then((v) => v && setRecent(JSON.parse(v))).catch(() => {}); }, []);

  const open = (h: SearchHit) => {
    const next = [h, ...recent.filter((r) => !(r.kind === h.kind && r.id === h.id))].slice(0, 10);
    setRecent(next);
    void AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next));
    if (picking) { router.replace(`/compare?ids=${[...compareWith!.split(','), h.id].join(',')}`); return; }
    const href = h.kind === 'player' ? `/player/${h.id}` : h.kind === 'competition' ? `/league/${h.id}` : `/team/${h.id}`;
    router.push(href as any);
  };

  const hits = (res.data?.hits ?? []).filter((h) => !picking || h.kind === 'player');
  const list = q.length >= 2 ? hits : recent.filter((h) => !picking || h.kind === 'player');

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: picking ? t('compare.add') : t('search.title') }} />
      <TextInput autoFocus value={text} onChangeText={setText} placeholder={picking ? t('search.kinds.player') : t('search.placeholder')} placeholderTextColor={colors.textMuted}
        accessibilityLabel={t('search.placeholder')} returnKeyType="search" autoCorrect={false}
        style={{ margin: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.text, borderWidth: 1, borderColor: colors.border, fontSize: font.md }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: 40 }}>
        {q.length < 2 && recent.length > 0 && (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={{ color: colors.textMuted, fontWeight: '700', fontSize: font.sm }}>{t('search.recent').toUpperCase()}</Text>
            <Pressable onPress={() => { setRecent([]); void AsyncStorage.removeItem(RECENT_KEY); }}><Text style={{ color: colors.primary, fontWeight: '700' }}>{t('search.clear')}</Text></Pressable>
          </View>
        )}
        {q.length < 2 && !recent.length && <Text style={{ color: colors.textMuted, textAlign: 'center', padding: spacing.xl }}>{t('search.hint')}</Text>}
        {q.length >= 2 && res.data && !hits.length && <Text style={{ color: colors.textMuted, textAlign: 'center', padding: spacing.xl }}>{t('search.noResults', { q })}</Text>}
        {list.map((h) => (
          <Pressable key={`${h.kind}:${h.id}:${h.name}`} onPress={() => open(h)} accessibilityRole="link" accessibilityLabel={`${t(`search.kinds.${h.kind}`)}: ${h.name}${h.subtitle ? `, ${h.subtitle}` : ''}`}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 })}>
            <Crest uri={h.imageUrl} name={h.name} size={32} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>{h.name}</Text>
              {h.subtitle && <Text style={{ color: colors.textMuted, fontSize: font.sm }} numberOfLines={1}>{h.subtitle}</Text>}
            </View>
            <Text style={{ color: colors.textMuted, fontSize: font.xs, fontWeight: '700' }}>{t(`search.kinds.${h.kind}`)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
