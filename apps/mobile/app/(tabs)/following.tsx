import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, spacing } from '@pitchside/core';
import { api, qk } from '../../src/api';
import { Card } from '../../src/components/match/Card';
import { RatingBadge } from '../../src/components/match/RatingBadge';
import { NewsRow } from '../../src/components/NewsRows';
import { FixtureList, LinkRow } from '../../src/components/Rows';
import { Button } from '../../src/components/SettingRow';
import { Skeleton } from '../../src/components/Skeleton';
import { useFollows } from '../../src/follows';
import { useSession } from '../../src/session';
import { useTheme } from '../../src/theme';

/** Personal feed: live and upcoming matches, results, players and news for everything followed. */
export default function FollowingScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const session = useSession();
  const follows = useFollows();
  const q = useQuery({ queryKey: [...qk.feed, follows.count], queryFn: api.feed, enabled: session.ready, refetchInterval: 60_000 });

  if (follows.count === 0) return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.lg }}>
      <Text style={{ fontSize: 44 }}>⭐</Text>
      <Text style={{ color: colors.text, fontSize: font.lg, textAlign: 'center', fontWeight: '700' }}>{t('following.empty')}</Text>
      <Button label={t('following.pick')} onPress={() => router.push('/onboarding')} />
    </View>
  );
  if (!q.data) return <View style={{ padding: spacing.md, gap: spacing.md }}>{[0, 1, 2].map((i) => <Skeleton key={i} style={{ height: 120, borderRadius: 16 }} />)}</View>;
  const d = q.data;
  const caption = (f: { competitionName?: string }) => f.competitionName ?? null;

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={colors.primary} />}>
      {session.offline && <Text style={{ color: colors.textMuted, textAlign: 'center' }}>{t('following.offline')}</Text>}
      {d.live.length > 0 && <Card title={`🔴 ${t('following.live')}`} style={{ borderColor: colors.live }}><FixtureList fixtures={d.live} caption={caption} /></Card>}
      <Card title={t('following.upcoming')}>{d.upcoming.length ? <FixtureList fixtures={d.upcoming.slice(0, 8)} caption={caption} /> : <Text style={{ color: colors.textMuted }}>{t('following.noMatches')}</Text>}</Card>
      {d.results.length > 0 && <Card title={t('following.results')}><FixtureList fixtures={d.results.slice(0, 8)} caption={caption} /></Card>}
      {d.players.length > 0 && (
        <Card title={t('following.players')}>
          {d.players.map(({ player, last }) => (
            <LinkRow key={player.id} href={`/player/${player.id}`} title={player.name} image={player.photoUrl} name={player.name}
              subtitle={last ? `${t('following.lastMatch')}: ${last.fixture.homeTeam.shortName} ${last.fixture.score.home}-${last.fixture.score.away} ${last.fixture.awayTeam.shortName}` : null}
              right={last?.rating != null ? <RatingBadge rating={last.rating} /> : undefined} />
          ))}
        </Card>
      )}
      {d.news.length > 0 && <Card title={t('following.news')}>{d.news.slice(0, 6).map((a) => <NewsRow key={a.id} a={a} />)}</Card>}
      <Button kind="secondary" label={`${t('following.manage')} (${follows.count})`} onPress={() => router.push('/follows')} />
    </ScrollView>
  );
}
