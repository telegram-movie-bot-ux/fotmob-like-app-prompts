import { useQuery } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View, type LayoutChangeEvent } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing } from '@pitchside/core';
import { api, type LeaderEntry } from '../../src/api';
import { FollowButton } from '../../src/components/FollowButton';
import { Card, Empty } from '../../src/components/match/Card';
import { RatingBadge } from '../../src/components/match/RatingBadge';
import { Crest } from '../../src/components/Crest';
import { Pills } from '../../src/components/Pills';
import { FixtureList, LinkRow } from '../../src/components/Rows';
import { Skeleton } from '../../src/components/Skeleton';
import { StandingsTable } from '../../src/components/StandingsTable';
import { useTheme } from '../../src/theme';

type Tab = 'table' | 'matches' | 'stats' | 'totw';
type Leader = 'goals' | 'assists' | 'goalContrib' | 'rating' | 'cleanSheets' | 'yellow';

function Loading() { return <View style={{ gap: 12 }}><Skeleton style={{ height: 40 }} /><Skeleton style={{ height: 300, borderRadius: 16 }} /></View>; }

export default function LeagueScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const comp = useQuery({ queryKey: ['competition', id], queryFn: () => api.competition(id), staleTime: 3_600_000 });
  const isLeague = comp.data?.type === 'LEAGUE';
  const [tab, setTab] = useState<Tab | null>(null);
  const current: Tab = tab ?? (comp.data && !isLeague ? 'matches' : 'table');
  const [view, setView] = useState<'all' | 'home' | 'away'>('all');
  const [leader, setLeader] = useState<Leader>('goals');
  const [w, setW] = useState(0);

  const table = useQuery({ queryKey: ['standings', id, view], queryFn: () => api.standings(id, view), enabled: current === 'table' });
  const fixtures = useQuery({ queryKey: ['competitionFixtures', id], queryFn: () => api.competitionFixtures(id), enabled: current === 'matches', staleTime: 120_000 });
  const leaders = useQuery({ queryKey: ['leaders', id], queryFn: () => api.leaders(id), enabled: current === 'stats', staleTime: 600_000 });
  const totw = useQuery({ queryKey: ['totw', id], queryFn: () => api.teamOfTheWeek(id), enabled: current === 'totw', staleTime: 600_000 });

  const tabs: [Tab, string][] = [...(isLeague || table.data?.rows.length ? [['table', t('league.tabs.table')] as [Tab, string]] : []), ['matches', t('league.tabs.matches')], ['stats', t('league.tabs.stats')], ['totw', t('league.tabs.totw')]];

  let body: React.ReactNode = null;
  if (current === 'table') body = table.isPending ? <Loading /> : (
    <Card>
      <Pills small items={[['all', t('league.all')], ['home', t('league.home')], ['away', t('league.away')]]} value={view} onChange={setView} />
      {table.data?.rows.length ? <StandingsTable rows={table.data.rows} lines={view === 'all' ? undefined : table.data.lines} /> : <Empty text={t('match.noTable')} />}
    </Card>
  );
  else if (current === 'matches') {
    const rounds = fixtures.data?.rounds ?? [];
    // Show the latest rounds first: the most recent finished or current round at the top.
    const now = new Date().toISOString();
    const idx = Math.max(0, rounds.findIndex((r) => r.fixtures.some((f) => f.kickoff >= now)));
    const ordered = [...rounds.slice(idx), ...rounds.slice(0, idx).reverse()];
    body = fixtures.isPending ? <Loading /> : ordered.length ? (
      <>{ordered.slice(0, 12).map((r) => (
        <Card key={r.round} title={r.round}><FixtureList fixtures={r.fixtures} /></Card>
      ))}</>
    ) : <Empty text={t('matches.noMatches')} />;
  } else if (current === 'stats') {
    const items: [Leader, string][] = [['goals', t('league.goals')], ['assists', t('league.assists')], ['goalContrib', t('league.goalContrib')], ['rating', t('league.rating')], ['cleanSheets', t('league.cleanSheets')], ['yellow', t('league.yellow')]];
    const list: LeaderEntry[] = leaders.data?.[leader] ?? [];
    body = leaders.isPending ? <Loading /> : (
      <>
        <Pills small items={items} value={leader} onChange={setLeader} />
        <Card>
          {list.length ? list.map((e, i) => (
            <LinkRow key={e.player.id} href={`/player/${e.player.id}`} title={`${i + 1}. ${e.player.name}`} subtitle={`${e.team.name} · ${e.appearances} apps`} image={e.player.photoUrl} name={e.player.name}
              label={`${i + 1}, ${e.player.name}, ${e.team.name}, ${e.value}`}
              right={leader === 'rating' ? <RatingBadge rating={e.value} size="lg" /> : <Text style={{ color: colors.text, fontWeight: '800', fontSize: font.lg }}>{e.value}</Text>} />
          )) : <Empty text={t('league.noLeaders')} />}
        </Card>
      </>
    );
  } else {
    const entries = totw.data?.entries ?? [];
    const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
    body = totw.isPending ? <Loading /> : entries.length ? (
      <Card title={t('league.totwRange')}>
        <View onLayout={onLayout} style={{ height: (w || 300) * 1.1, backgroundColor: '#0E6B3A', borderRadius: 10, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', left: 8, right: 8, top: 8, bottom: 8, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.5)' }} />
          <View style={{ position: 'absolute', left: '22%', right: '22%', bottom: 8, height: '15%', borderWidth: 1.5, borderBottomWidth: 0, borderColor: 'rgba(255,255,255,0.5)' }} />
          {w > 0 && entries.map((e) => (
            <Pressable key={e.player.playerId} onPress={() => router.push(`/player/${e.player.playerId}`)} accessibilityLabel={`${e.player.name}, ${e.team?.name ?? ''}, rating ${e.player.rating}`}
              style={{ position: 'absolute', left: e.x * w - 45, top: e.y * w * 1.1 - 26, width: 90, alignItems: 'center' }}>
              <View>
                <Crest uri={e.team?.logoUrl ?? null} name={e.team?.name ?? '?'} size={34} />
                <View style={{ position: 'absolute', top: -8, right: -22 }}><RatingBadge rating={e.player.rating!} /></View>
              </View>
              <Text numberOfLines={1} style={{ color: '#fff', fontSize: 11, fontWeight: '700', marginTop: 3, textShadowColor: 'rgba(0,0,0,.6)', textShadowRadius: 2 }}>{e.player.name.split(' ').slice(-1)[0]}</Text>
            </Pressable>
          ))}
        </View>
      </Card>
    ) : <Empty text={t('league.totwEmpty')} />;
  }

  return (
    <ScrollView stickyHeaderIndices={[1]} contentContainerStyle={{ paddingBottom: 40 }}>
      <Stack.Screen options={{ title: comp.data?.name ?? '', headerRight: () => <FollowButton kind="competition" id={id} name={comp.data?.name ?? ''} /> }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg }}>
        <Crest uri={comp.data?.logoUrl ?? null} name={comp.data?.name ?? '?'} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: font.xl, fontWeight: '800' }}>{comp.data?.name}</Text>
          <Text style={{ color: colors.textMuted }}>{comp.data?.country.name}{table.data?.season ? ` · ${table.data.season}` : ''}</Text>
        </View>
      </View>
      <View style={{ backgroundColor: colors.background, paddingBottom: spacing.sm }}>
        <Pills items={tabs} value={current} onChange={setTab} />
      </View>
      <View style={{ paddingHorizontal: spacing.md, gap: spacing.md }}>{body}</View>
    </ScrollView>
  );
}
