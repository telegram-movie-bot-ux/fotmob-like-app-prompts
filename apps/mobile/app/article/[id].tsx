import { useQuery } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing } from '@pitchside/core';
import { api } from '../../src/api';
import { ago, StatusBadges } from '../../src/components/NewsRows';
import { Button } from '../../src/components/SettingRow';
import { Skeleton } from '../../src/components/Skeleton';
import { useTheme } from '../../src/theme';

const SIMULATED = 'news.pitchside.invalid';

/**
 * In-app reader. We keep only the headline and a short excerpt; the full
 * story opens at the licensed source in an in-app browser.
 */
export default function ArticleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const q = useQuery({ queryKey: ['article', id], queryFn: () => api.article(id) });
  if (!q.data) return <View style={{ padding: spacing.lg, gap: 12 }}><Stack.Screen options={{ title: '' }} /><Skeleton style={{ height: 60 }} /><Skeleton style={{ height: 120 }} /></View>;
  const a = q.data;
  const simulated = a.url.includes(SIMULATED);
  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: a.source }} />
      {a.imageUrl ? <Image source={{ uri: a.imageUrl }} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md }} accessibilityIgnoresInvertColors /> : null}
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: font.xl, fontWeight: '800' }}>{a.title}</Text>
      <Text style={{ color: colors.textMuted }}>{a.source} · {ago(a.publishedAt, i18n.language)}</Text>
      {a.kind === 'transfer' && <StatusBadges status={a.transferStatus} reliability={a.reliability} />}
      {a.summary ? <Text style={{ color: colors.text, fontSize: font.md, lineHeight: 22 }}>{a.summary}</Text> : null}
      {a.tags.length > 0 && (
        <View style={{ gap: spacing.sm }}>
          <Text style={{ color: colors.textMuted, fontWeight: '700', fontSize: font.sm, textTransform: 'uppercase' }}>{t('news.mentions')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {a.tags.map((tag) => (
              <Pressable key={`${tag.kind}${tag.id}`} onPress={() => router.push(tag.kind === 'player' ? `/player/${tag.id}` : tag.kind === 'team' ? `/team/${tag.id}` : `/league/${tag.id}`)}
                accessibilityRole="link" style={{ borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.surface }}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>{tag.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      {simulated ? <Text style={{ color: colors.textMuted, fontStyle: 'italic' }}>{t('news.simulated')}</Text>
        : <Button label={t('news.readAt', { source: a.source })} onPress={() => void WebBrowser.openBrowserAsync(a.url, { controlsColor: colors.primary })} />}
    </ScrollView>
  );
}
