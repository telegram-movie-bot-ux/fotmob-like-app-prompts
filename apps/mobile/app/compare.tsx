import { useQuery } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing } from '@pitchside/core';
import { api } from '../src/api';
import { Radar, RADAR_LABEL, SERIES_COLORS } from '../src/components/charts/Radar';
import { Crest } from '../src/components/Crest';
import { Card } from '../src/components/match/Card';
import { Skeleton } from '../src/components/Skeleton';
import { useTheme } from '../src/theme';

const fmt = (v: number | null, pct?: boolean) => (v == null ? '–' : pct ? `${Math.round(v)}%` : v >= 10 ? v.toFixed(1) : v.toFixed(2));

export default function CompareScreen() {
  const { ids: raw } = useLocalSearchParams<{ ids: string }>();
  const ids = (raw ?? '').split(',').filter(Boolean);
  const { colors } = useTheme();
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['compare', ids.join(',')], queryFn: () => api.compare(ids), enabled: ids.length >= 2 });

  if (!q.data) return <View style={{ padding: spacing.lg, gap: 12 }}><Stack.Screen options={{ title: t('compare.title') }} /><Skeleton style={{ height: 80 }} /><Skeleton style={{ height: 340, borderRadius: 16 }} /></View>;
  const { metrics, players } = q.data;

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: t('compare.title') }} />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {players.map((p, i) => (
          <Pressable key={p.player.id} onPress={() => router.push(`/player/${p.player.id}`)} style={{ flex: 1, alignItems: 'center', gap: 4, padding: spacing.sm, borderRadius: radius.lg, borderWidth: 2, borderColor: SERIES_COLORS[i], backgroundColor: colors.surface }}>
            <Crest uri={p.player.photoUrl} name={p.player.name} size={40} />
            <Text style={{ color: colors.text, fontWeight: '800', textAlign: 'center' }} numberOfLines={2}>{p.player.name}</Text>
            <Text style={{ color: colors.textMuted, fontSize: font.xs }} numberOfLines={1}>{p.team?.shortName}</Text>
            {ids.length > 2 && <Pressable hitSlop={8} onPress={() => router.replace(`/compare?ids=${ids.filter((x) => x !== p.player.id).join(',')}`)}><Text style={{ color: colors.textMuted, fontSize: font.xs }}>✕ {t('compare.remove')}</Text></Pressable>}
          </Pressable>
        ))}
        {ids.length < 3 && (
          <Pressable onPress={() => router.push(`/search?compareWith=${ids.join(',')}`)} accessibilityRole="button"
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border }}>
            <Text style={{ color: colors.textMuted, fontSize: 28 }}>+</Text>
            <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t('compare.add')}</Text>
          </Pressable>
        )}
      </View>

      <Card>
        <Radar labels={metrics.map((m) => RADAR_LABEL[m.key] ?? m.label)} series={players.map((p, i) => ({ color: SERIES_COLORS[i], values: p.values.map((v) => v.percentile) }))}
          label={players.map((p) => `${p.player.name}: ${p.values.map((v, i) => `${metrics[i].label} ${v.percentile ?? 'n/a'}`).join(', ')}`).join('. ')} />
      </Card>

      <Card>
        {metrics.map((m, mi) => {
          const vals = players.map((p) => p.values[mi].value);
          const best = m.lowerIsBetter ? Math.min(...vals.filter((v): v is number => v != null)) : Math.max(...vals.filter((v): v is number => v != null));
          return (
            <View key={m.key} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderTopWidth: mi ? 1 : 0, borderTopColor: colors.border }}>
              <Text style={{ flex: 1.4, color: colors.textMuted, fontSize: font.sm }}>{m.label}</Text>
              {players.map((p, i) => (
                <Text key={p.player.id} style={{ flex: 1, textAlign: 'center', color: vals[i] === best ? SERIES_COLORS[i] : colors.text, fontWeight: vals[i] === best ? '800' : '500' }}>
                  {fmt(vals[i], m.percent)}{p.values[mi].percentile != null ? <Text style={{ color: colors.textMuted, fontSize: 10 }}>{`\n${p.values[mi].percentile}th`}</Text> : null}
                </Text>
              ))}
            </View>
          );
        })}
        {[['Apps', (s: any) => s?.appearances], ['Goals', (s: any) => s?.goals], ['Assists', (s: any) => s?.assists], ['Minutes', (s: any) => s?.minutes]].map(([label, get]: any) => (
          <View key={label} style={{ flexDirection: 'row', paddingVertical: 7, borderTopWidth: 1, borderTopColor: colors.border }}>
            <Text style={{ flex: 1.4, color: colors.textMuted, fontSize: font.sm }}>{label}</Text>
            {players.map((p) => <Text key={p.player.id} style={{ flex: 1, textAlign: 'center', color: colors.text }}>{get(p.total) ?? '–'}</Text>)}
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}
