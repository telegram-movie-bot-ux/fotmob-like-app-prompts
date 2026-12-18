import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { io } from 'socket.io-client';
import { font, hasScore, isFinished, isLive, matchClock, radius, rooms, spacing, WS_NAMESPACE, type Team } from '@pitchside/core';
import { api, qk } from '../../src/api';
import { FollowButton } from '../../src/components/FollowButton';
import { API_URL } from '../../src/config';
import { Crest } from '../../src/components/Crest';
import { LiveDot } from '../../src/components/LiveDot';
import { Skeleton } from '../../src/components/Skeleton';
import { Empty } from '../../src/components/match/Card';
import { MatchInfo, PlayerOfTheMatch } from '../../src/components/match/Facts';
import { HeadToHead } from '../../src/components/match/HeadToHead';
import { LineupPitch } from '../../src/components/match/Pitch';
import { StatBars } from '../../src/components/match/StatBars';
import { TableSnapshot } from '../../src/components/match/TableSnapshot';
import { Timeline } from '../../src/components/match/Timeline';
import { InsightCard } from '../../src/components/match/Insight';
import { WinProbCard } from '../../src/components/match/WinProb';
import { ChatPanel } from '../../src/components/match/Chat';
import { FanRatingsCard, PredictCard } from '../../src/components/match/Predict';
import { useSession } from '../../src/session';
import { useSpoilers } from '../../src/spoilers';
import { isTracking, liveTracking, startTracking, stopTracking } from '../../src/liveActivity';
import { toggleFollowTeam, useFollowedTeams } from '../../src/follows';
import { useLiveFixtures } from '../../src/live';
import { useTheme } from '../../src/theme';

type Tab = 'facts' | 'lineups' | 'stats' | 'h2h' | 'table' | 'chat' | 'fans';

/** Joins this match's room; new events refresh lineups/stats (ratings, sub markers) at most every 15 s. */
function useMatchRoom(id: string) {
  const qc = useQueryClient();
  const last = useRef(0);
  useEffect(() => {
    const s = io(`${API_URL}${WS_NAMESPACE}`, { transports: ['websocket'] });
    s.on('connect', () => s.emit('subscribe', rooms.fixture(id)));
    const refresh = () => {
      if (Date.now() - last.current < 15_000) return;
      last.current = Date.now();
      void qc.invalidateQueries({ queryKey: qk.match(id) });
    };
    s.on('fixture:events', refresh);
    s.on('fixture:goal', refresh);
    return () => { s.disconnect(); };
  }, [id, qc]);
}

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('facts');
  const [tracked, setTracked] = useState(() => isTracking(id));
  const followed = useFollowedTeams();
  useLiveFixtures();
  useMatchRoom(id);
  const spoilers = useSpoilers();
  const { user } = useSession();
  const status = useQueryClient().getQueryData<{ fixture: { status: string } }>(qk.match(id))?.fixture.status;
  // Counts towards "matches watched" when opened while the match is on.
  useEffect(() => { if (user && !user.anonymous && status && isLive(status as never)) void api.watched(id).catch(() => {}); }, [id, user, status]);

  const q = useQuery({ queryKey: qk.match(id), queryFn: () => api.match(id), refetchInterval: (query) => (query.state.data && isLive(query.state.data.fixture.status) ? 30_000 : false) });
  const cfg = useQuery({ queryKey: qk.config, queryFn: api.config, staleTime: 3_600_000 });
  const preview = useQuery({ queryKey: qk.preview(id), queryFn: () => api.preview(id), enabled: tab === 'h2h', staleTime: 3_600_000 });
  const compId = q.data?.competition.id;
  // Fetched up front (small, cached) so the Table tab can be hidden for competitions without one.
  const table = useQuery({ queryKey: qk.standings(compId ?? ''), queryFn: () => api.standings(compId!), enabled: !!compId, staleTime: 300_000 });

  if (!q.data) return (
    <View style={{ padding: spacing.lg, gap: 12 }}>
      <Stack.Screen options={{ title: '' }} />
      <Skeleton style={{ height: 150, borderRadius: 16 }} /><Skeleton style={{ height: 40 }} /><Skeleton style={{ height: 320, borderRadius: 16 }} />
    </View>
  );
  const { fixture: f, events, lineups, stats, competition, venue, playerOfTheMatch } = q.data;
  const live = isLive(f.status);
  const covered = spoilers.hidden(f);
  const soon = f.status === 'SCHEDULED' && new Date(f.kickoff).getTime() - Date.now() < 3 * 3600_000;
  const canTrack = !!liveTracking && !!user && !user.anonymous && (live || soon);
  const flags = cfg.data?.flags;

  const hasTable = competition.type === 'LEAGUE' || !!table.data?.rows.length;
  const tabs: [Tab, string][] = [['facts', t('match.tabs.facts')], ['lineups', t('match.tabs.lineups')], ['stats', t('match.tabs.stats')], ['h2h', t('match.tabs.h2h')], ...(hasTable ? [['table', t('match.tabs.table')] as [Tab, string]] : []),
    ...(flags?.socialChat !== false ? [['chat', t('match.tabs.chat')] as [Tab, string]] : []),
    ...(flags?.predictions !== false ? [['fans', isFinished(f.status) ? t('match.tabs.ratings') : t('match.tabs.predict')] as [Tab, string]] : [])];

  const teamCol = (team: Team) => {
    const on = followed.has(team.id);
    return (
      <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
        <Pressable onPress={() => router.push(`/team/${team.id}`)} accessibilityRole="link" accessibilityLabel={team.name} style={{ alignItems: 'center', gap: 6 }}>
          <Crest uri={team.logoUrl} name={team.name} size={56} />
          <Text style={{ color: colors.text, fontWeight: '700', textAlign: 'center' }}>{team.name}</Text>
        </Pressable>
        <Pressable onPress={() => toggleFollowTeam(team.id)} hitSlop={10} accessibilityRole="button" accessibilityState={{ selected: on }}
          accessibilityLabel={on ? t('match.unfollow', { team: team.name }) : t('match.follow', { team: team.name })}>
          <Text style={{ color: on ? colors.accent : colors.textMuted, fontSize: 18 }}>{on ? '★' : '☆'}</Text>
        </Pressable>
      </View>
    );
  };

  const goalsBy = (teamId: string) => events.filter((e) => (e.type === 'GOAL' || e.type === 'PENALTY_GOAL' || e.type === 'OWN_GOAL') && e.teamId === teamId)
    .map((e) => `${e.playerName?.split(' ').slice(-1)[0] ?? ''} ${e.minute}'${e.type === 'PENALTY_GOAL' ? ' (P)' : e.type === 'OWN_GOAL' ? ' (OG)' : ''}`);

  const revealCard = (
    <Pressable onPress={() => spoilers.reveal(f.id)} accessibilityRole="button"
      style={{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border, alignItems: 'center', gap: 4 }}>
      <Text style={{ fontSize: 26 }}>🙈</Text>
      <Text style={{ color: colors.text, fontWeight: '800' }}>{t('spoiler.hidden')}</Text>
      <Text style={{ color: colors.primary, fontWeight: '700' }}>{t('spoiler.tap')}</Text>
    </Pressable>
  );

  let body: React.ReactNode;
  if (tab === 'facts') body = (
    <>
      {covered ? revealCard : (
        <>
          {flags?.aiInsights !== false && <InsightCard fixture={f} />}
          <PlayerOfTheMatch fixture={f} potm={playerOfTheMatch} />
          {(live || isFinished(f.status) || f.status === 'SCHEDULED') && <WinProbCard fixture={f} xg={!!flags?.xg} />}
          <Timeline fixture={f} events={events} />
        </>
      )}
      <MatchInfo fixture={f} competition={competition} venue={venue} />
    </>
  );
  else if (covered && (tab === 'stats' || tab === 'fans' || tab === 'chat')) body = revealCard;
  else if (tab === 'chat') body = <ChatPanel fixtureId={f.id} />;
  else if (tab === 'fans') body = isFinished(f.status) ? <><FanRatingsCard fixture={f} /><PredictCard fixture={f} /></> : <PredictCard fixture={f} />;
  else if (tab === 'lineups') body = lineups.length ? <LineupPitch fixture={f} lineups={lineups} events={events} /> : <Empty text={t('match.noLineups')} />;
  else if (tab === 'stats') body = <StatBars fixture={f} stats={stats} xg={!!cfg.data?.flags.xg} />;
  else if (tab === 'h2h') body = <HeadToHead fixture={f} preview={preview.data} loading={preview.isPending} />;
  else body = table.isPending ? <Skeleton style={{ height: 300, borderRadius: 16 }} /> : <TableSnapshot fixture={f} rows={table.data?.rows} season={table.data?.season} />;

  return (
    <ScrollView stickyHeaderIndices={[1]} contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={colors.primary} />}>
      <Stack.Screen options={{ title: competition.name, headerRight: () => <FollowButton kind="fixture" id={f.id} name={`${f.homeTeam.name} – ${f.awayTeam.name}`} /> }} />
      <View style={{ padding: spacing.md, paddingBottom: 0 }}>
        <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: live ? colors.live : colors.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            {teamCol(f.homeTeam)}
            {covered ? (
              <Pressable onPress={() => spoilers.reveal(f.id)} accessibilityRole="button" accessibilityLabel={t('spoiler.tap')} style={{ alignItems: 'center', minWidth: 110, paddingTop: 8, gap: 4 }}>
                <Text style={{ color: colors.text, fontSize: 38, fontWeight: '900' }}>? - ?</Text>
                <Text style={{ color: colors.primary, fontWeight: '700', fontSize: font.sm }}>{t('spoiler.tapShort')}</Text>
              </Pressable>
            ) : (
            <View style={{ alignItems: 'center', minWidth: 110, paddingTop: 8 }} accessible accessibilityLiveRegion="polite"
              accessibilityLabel={hasScore(f) ? `${f.homeTeam.name} ${f.score.home}, ${f.awayTeam.name} ${f.score.away}, ${matchClock(f)}` : `${t('match.kickoff')} ${matchClock(f)}`}>
              <Text style={{ color: colors.text, fontSize: 38, fontWeight: '900', letterSpacing: 1 }}>{hasScore(f) ? `${f.score.home} - ${f.score.away}` : matchClock(f)}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                {live && <LiveDot />}
                <Text style={{ color: live ? colors.live : colors.textMuted, fontWeight: '700' }}>
                  {hasScore(f) ? matchClock(f) : new Date(f.kickoff).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
                </Text>
              </View>
              {f.penaltyScore.home != null && isFinished(f.status) && <Text style={{ color: colors.textMuted, fontSize: font.xs }}>Pens {f.penaltyScore.home}-{f.penaltyScore.away}</Text>}
              {f.aggregateScore && <Text style={{ color: colors.textMuted, fontSize: font.xs }}>Agg {f.aggregateScore.home}-{f.aggregateScore.away}</Text>}
            </View>
            )}
            {teamCol(f.awayTeam)}
          </View>
          {canTrack && (
            <Pressable onPress={async () => { if (tracked) await stopTracking(f.id); else await startTracking(f); setTracked(!tracked); }}
              accessibilityRole="button" style={{ alignSelf: 'center', marginTop: spacing.sm, paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: font.sm }}>{tracked ? t('track.stop') : liveTracking === 'activity' ? t('track.lockScreen') : t('track.pin')}</Text>
            </Pressable>
          )}
          {hasScore(f) && !covered && (
            <View style={{ flexDirection: 'row', marginTop: spacing.sm }}>
              {[f.homeTeam.id, f.awayTeam.id].map((tid, i) => (
                <View key={tid} style={{ flex: 1, alignItems: i ? 'flex-end' : 'flex-start' }}>
                  {goalsBy(tid).map((g, k) => <Text key={k} style={{ color: colors.textMuted, fontSize: font.xs }}>{i ? `${g} ⚽` : `⚽ ${g}`}</Text>)}
                </View>
              ))}
            </View>
          )}
        </View>
      </View>

      <View style={{ backgroundColor: colors.background, paddingVertical: spacing.sm }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.md, gap: spacing.sm }}>
          {tabs.map(([k, label]) => (
            <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}
              style={{ paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: tab === k ? colors.primary : colors.surface, borderWidth: 1, borderColor: tab === k ? colors.primary : colors.border }}>
              <Text style={{ color: tab === k ? colors.onPrimary : colors.text, fontWeight: '700' }}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={{ paddingHorizontal: spacing.md, gap: spacing.md }}>{body}</View>
    </ScrollView>
  );
}
