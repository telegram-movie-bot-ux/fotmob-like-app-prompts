import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, isLive, isoDay, radius, spacing, type CompetitionFixtures, type Fixture } from '@pitchside/core';
import { api, qk } from '../../src/api';
import { Crest } from '../../src/components/Crest';
import { DateStrip } from '../../src/components/DateStrip';
import { FixtureRow } from '../../src/components/FixtureRow';
import { LiveDot } from '../../src/components/LiveDot';
import { FixtureListSkeleton } from '../../src/components/Skeleton';
import { useLiveFixtures } from '../../src/live';
import { AdBanner } from '../../src/components/AdBanner';
import { useTheme } from '../../src/theme';
import { useFollowedTeams } from '../../src/follows';

type Filter = 'all' | 'live' | 'time' | 'following';
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export default function MatchesScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [date, setDate] = useState(() => isoDay(new Date(), TZ));
  const [filter, setFilter] = useState<Filter>('all');
  const { goals } = useLiveFixtures();
  const followed = useFollowedTeams();
  const q = useQuery({ queryKey: qk.fixtures(date, TZ), queryFn: () => api.fixtures(date, TZ), refetchInterval: 60_000 });

  const groups = q.data ?? [];
  const live = useMemo(() => groups.flatMap((g) => g.fixtures.filter((f) => isLive(f.status)).map((f) => ({ f, c: g.competition }))), [groups]);

  const card = { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' as const, borderWidth: 1, borderColor: colors.border };

  const header = (name: string, country: string, logo: string | null, liveCount = 0, id?: string) => (
    <Pressable disabled={!id} onPress={() => id && router.push(`/league/${id}`)} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.xs }}>
      <Crest uri={logo} name={name} size={20} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: '700', fontSize: font.sm }} numberOfLines={1}>{name}</Text>
        <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{country}</Text>
      </View>
      {liveCount > 0 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><LiveDot /><Text style={{ color: colors.live, fontSize: font.xs, fontWeight: '700' }}>{liveCount}</Text></View>}
    </Pressable>
  );

  const renderGroup = (g: CompetitionFixtures) => (
    <View key={g.competition.id} style={card}>
      {header(g.competition.name, g.competition.country.name, g.competition.logoUrl, g.fixtures.filter((f) => isLive(f.status)).length, g.competition.id)}
      {g.fixtures.map((f) => <FixtureRow key={f.id} f={f} scoredAt={goals[f.id]} timeZone={TZ} />)}
    </View>
  );

  let body: React.ReactNode;
  if (q.isPending) body = <FixtureListSkeleton />;
  else if (q.isError && !q.data) body = (
    <View style={{ padding: spacing.xxl, alignItems: 'center', gap: spacing.md }}>
      <Text style={{ color: colors.text }}>{t('matches.error')}</Text>
      <Pressable onPress={() => q.refetch()} style={{ backgroundColor: colors.accent, paddingHorizontal: 18, paddingVertical: 10, borderRadius: radius.pill }}>
        <Text style={{ color: colors.onAccent, fontWeight: '700' }}>{t('matches.retry')}</Text>
      </Pressable>
    </View>
  );
  else if (filter === 'live') body = live.length
    ? <View style={card}>{live.map(({ f, c }) => <View key={f.id}><Text style={{ color: colors.textMuted, fontSize: font.xs, paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>{c.name}</Text><FixtureRow f={f} scoredAt={goals[f.id]} timeZone={TZ} /></View>)}</View>
    : <Empty text={t('matches.noLive')} />;
  else if (filter === 'following') {
    const mine = groups.map((g) => ({ ...g, fixtures: g.fixtures.filter((f) => followed.has(f.homeTeam.id) || followed.has(f.awayTeam.id)) })).filter((g) => g.fixtures.length);
    body = mine.length ? <>{mine.map(renderGroup)}</> : <Empty text={t('matches.noFollowing')} />;
  }
  else if (filter === 'time') {
    const all: { f: Fixture; c: string }[] = groups.flatMap((g) => g.fixtures.map((f) => ({ f, c: g.competition.name }))).sort((a, b) => a.f.kickoff.localeCompare(b.f.kickoff));
    body = all.length ? <View style={card}>{all.map(({ f, c }) => <View key={f.id}><Text style={{ color: colors.textMuted, fontSize: font.xs, paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>{c}</Text><FixtureRow f={f} scoredAt={goals[f.id]} timeZone={TZ} /></View>)}</View> : <Empty text={t('matches.noMatches')} />;
  } else body = groups.length ? (
    <>
      {live.length > 0 && (
        <View style={[card, { borderColor: colors.live }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingTop: spacing.md }}>
            <LiveDot size={8} /><Text style={{ color: colors.live, fontWeight: '800', fontSize: font.sm }}>{t('matches.liveNow')}</Text>
          </View>
          {live.map(({ f }) => <FixtureRow key={f.id} f={f} scoredAt={goals[f.id]} timeZone={TZ} />)}
        </View>
      )}
      {groups.map(renderGroup)}
    </>
  ) : <Empty text={t('matches.noMatches')} />;

  const chips: [Filter, string][] = [['all', t('matches.all')], ['live', `${t('matches.live')}${live.length ? ` (${live.length})` : ''}`], ['time', t('matches.byTime')], ['following', `★ ${t('matches.following')}`]];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ backgroundColor: colors.surface, paddingBottom: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <DateStrip value={date} onChange={setDate} timeZone={TZ} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
          {chips.map(([k, label]) => (
            <Pressable key={k} onPress={() => setFilter(k)} accessibilityRole="button" accessibilityState={{ selected: filter === k }}
              style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: filter === k ? colors.primary : colors.surfaceAlt }}>
              <Text style={{ color: filter === k ? colors.onPrimary : colors.text, fontWeight: '600', fontSize: font.sm }}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {q.isError && q.data && <Text style={{ color: colors.textMuted, textAlign: 'center', padding: 6, fontSize: font.xs }}>{t('matches.offline')}</Text>}
      <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={colors.primary} />}>
        {body}
      </ScrollView>
      <AdBanner />
    </View>
  );
}

function Empty({ text }: { text: string }) {
  const { colors } = useTheme();
  return <Text style={{ color: colors.textMuted, textAlign: 'center', padding: spacing.xxl }}>{text}</Text>;
}
