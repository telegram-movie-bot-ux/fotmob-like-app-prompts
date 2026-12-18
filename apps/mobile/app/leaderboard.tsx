import { useQuery } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, spacing } from '@pitchside/core';
import { api } from '../src/api';
import { Skeleton } from '../src/components/Skeleton';
import { Card } from '../src/components/match/Card';
import { useSession } from '../src/session';
import { useTheme } from '../src/theme';

/** Prediction leaderboard: everyone, or one league (?league=id). 3 points for the exact score, 1 for the right result. */
export default function LeaderboardScreen() {
  const { league } = useLocalSearchParams<{ league?: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { user } = useSession();
  const q = useQuery({ queryKey: ['leaderboard', league ?? null, user?.id], queryFn: () => api.leaderboard(league) });
  const l = q.data?.league;
  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: l?.name ?? t('play.global') }} />
      {l && (
        <Card>
          <Text style={{ color: colors.textMuted }}>{t('play.inviteText')}</Text>
          <Pressable onPress={() => Share.share({ message: t('play.inviteMessage', { name: l.name, code: l.code }) })} accessibilityRole="button">
            <Text style={{ color: colors.accent, fontSize: 28, fontWeight: '900', letterSpacing: 4 }}>{l.code}</Text>
            <Text style={{ color: colors.primary, fontWeight: '700' }}>{t('play.share')}</Text>
          </Pressable>
          <Pressable onPress={async () => { await api.leaveLeague(l.id).catch(() => {}); router.back(); }} accessibilityRole="button">
            <Text style={{ color: colors.live, fontWeight: '700' }}>{t('play.leave')}</Text>
          </Pressable>
        </Card>
      )}
      <Card>
        <View style={{ flexDirection: 'row' }}>
          {['#', t('play.player'), t('play.exact'), t('play.result'), t('play.pts')].map((h, i) => (
            <Text key={h} style={{ width: i === 1 ? undefined : i === 0 ? 32 : 52, flex: i === 1 ? 1 : undefined, color: colors.textMuted, fontSize: font.xs, textAlign: i > 1 ? 'center' : 'left' }}>{h}</Text>
          ))}
        </View>
        {q.isPending && <Skeleton style={{ height: 200 }} />}
        {q.data?.rows.map((r) => {
          const me = r.userId === user?.id;
          return (
            <View key={r.userId} style={{ flexDirection: 'row', paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border }}
              accessible accessibilityLabel={t('play.rowA11y', { rank: r.rank, name: r.name, pts: r.points })}>
              <Text style={{ width: 32, color: colors.textMuted, fontWeight: '700' }}>{r.rank}</Text>
              <Text style={{ flex: 1, color: me ? colors.accent : colors.text, fontWeight: me ? '800' : '500' }} numberOfLines={1}>{r.name}</Text>
              <Text style={{ width: 52, textAlign: 'center', color: colors.text }}>{r.exact}</Text>
              <Text style={{ width: 52, textAlign: 'center', color: colors.text }}>{r.outcomes}</Text>
              <Text style={{ width: 52, textAlign: 'center', color: colors.text, fontWeight: '800' }}>{r.points}</Text>
            </View>
          );
        })}
        {q.data?.rows.length === 0 && <Text style={{ color: colors.textMuted }}>{t('play.boardEmpty')}</Text>}
      </Card>
    </ScrollView>
  );
}
