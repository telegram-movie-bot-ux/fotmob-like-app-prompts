import { useQuery } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, spacing } from '@pitchside/core';
import { api, type TransferRow } from '../../src/api';
import { Card, Empty } from '../../src/components/match/Card';
import { Crest } from '../../src/components/Crest';
import { Pills } from '../../src/components/Pills';
import { FixtureList, LinkRow } from '../../src/components/Rows';
import { Skeleton } from '../../src/components/Skeleton';
import { toggleFollowTeam, useFollowedTeams } from '../../src/follows';
import { useTheme } from '../../src/theme';

type Tab = 'overview' | 'squad' | 'matches' | 'transfers';
const RESULT_BG = { W: '#2FB36B', D: '#8A9690', L: '#FF4D4F' } as const;

export default function TeamScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('overview');
  const followed = useFollowedTeams();
  const q = useQuery({ queryKey: ['team', id], queryFn: () => api.team(id), staleTime: 300_000 });
  const fixtures = useQuery({ queryKey: ['teamFixtures', id], queryFn: () => api.teamFixtures(id), enabled: tab === 'matches' });
  const transfers = useQuery({ queryKey: ['teamTransfers', id], queryFn: () => api.teamTransfers(id), enabled: tab === 'transfers', staleTime: 3_600_000 });
  const injuries = useQuery({ queryKey: ['teamInjuries', id], queryFn: () => api.teamInjuries(id), enabled: tab === 'overview', staleTime: 600_000 });

  if (!q.data) return <View style={{ padding: spacing.lg, gap: 12 }}><Stack.Screen options={{ title: '' }} /><Skeleton style={{ height: 90 }} /><Skeleton style={{ height: 300, borderRadius: 16 }} /></View>;
  const d = q.data;
  const on = followed.has(d.team.id);

  const stat = (label: string, value: string | number) => (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text style={{ color: colors.text, fontSize: font.xl, fontWeight: '800' }}>{value}</Text>
      <Text style={{ color: colors.textMuted, fontSize: font.xs, textAlign: 'center' }}>{label}</Text>
    </View>
  );

  const transferRow = (r: TransferRow, dir: 'in' | 'out') => {
    const other = dir === 'in' ? r.from : r.to;
    return (
      <LinkRow key={r.id} href={r.player ? `/player/${r.player.id}` : `/team/${other?.id}`} title={r.player?.name ?? '?'} name={r.player?.name}
        subtitle={`${dir === 'in' ? '←' : '→'} ${other?.name ?? '—'} · ${r.type ?? ''}`}
        right={<Text style={{ color: colors.textMuted, fontSize: font.xs }}>{new Date(r.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' })}</Text>} />
    );
  };

  let body: React.ReactNode;
  if (tab === 'overview') body = (
    <>
      {d.nextFixture && (
        <Card title={t('team.nextMatch')}>
          <FixtureList fixtures={[d.nextFixture]} />
        </Card>
      )}
      {d.form.length > 0 && (
        <Card title={t('team.form')}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {d.form.map((f) => (
              <Pressable key={f.fixtureId} onPress={() => router.push(`/match/${f.fixtureId}`)} accessibilityLabel={`${f.result} ${f.goalsFor}-${f.goalsAgainst} ${f.wasHome ? 'vs' : 'at'} ${f.opponent}`} style={{ alignItems: 'center', gap: 4 }}>
                <View style={{ backgroundColor: RESULT_BG[f.result], borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 }}><Text style={{ color: '#fff', fontWeight: '800' }}>{f.goalsFor}-{f.goalsAgainst}</Text></View>
                <Crest uri={null} name={f.opponent} size={18} />
              </Pressable>
            ))}
          </View>
        </Card>
      )}
      {d.position && (
        <Card title={t('team.position')}>
          <LinkRow href={`/league/${d.position.competition.id}`} title={`${d.position.row.rank}. ${d.position.competition.name}`} image={d.position.competition.logoUrl} name={d.position.competition.name}
            subtitle={`${d.position.row.points} pts · ${d.position.row.played} ${t('team.played').toLowerCase()}`} />
        </Card>
      )}
      {d.seasonRecord && (
        <Card title={`${t('team.season')} ${d.seasonRecord.season}`}>
          <View style={{ flexDirection: 'row' }}>
            {stat(t('team.played'), d.seasonRecord.played)}
            {stat(t('team.record'), `${d.seasonRecord.won}-${d.seasonRecord.drawn}-${d.seasonRecord.lost}`)}
            {stat(t('team.goals'), `${d.seasonRecord.goalsFor}:${d.seasonRecord.goalsAgainst}`)}
            {stat(t('team.cleanSheets'), d.seasonRecord.cleanSheets)}
          </View>
        </Card>
      )}
      <Card title={t('team.injuries')}>
        {injuries.data?.length ? injuries.data.map((i) => (
          <LinkRow key={i.id} href={`/player/${i.player?.id}`} title={i.player?.name ?? '?'} name={i.player?.name} subtitle={i.reason ?? i.type}
            right={<Text style={{ color: i.type === 'Questionable' ? '#E0A21B' : colors.danger, fontSize: font.xs, fontWeight: '700' }}>{i.type === 'Questionable' ? '?' : '✚'}</Text>} />
        )) : <Text style={{ color: colors.textMuted }}>{t('team.noInjuries')}</Text>}
      </Card>
      <Card>
        {[[t('team.coach'), d.coach], [t('team.stadium'), d.venue ? `${d.venue.name}${d.venue.capacity ? ` (${d.venue.capacity.toLocaleString()})` : ''}` : null], [t('team.founded'), d.founded]].filter(([, v]) => v).map(([k, v]) => (
          <View key={String(k)} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
            <Text style={{ color: colors.textMuted }}>{k}</Text><Text style={{ color: colors.text, fontWeight: '600' }}>{v}</Text>
          </View>
        ))}
        {d.competitions.map((c) => <LinkRow key={c.id} href={`/league/${c.id}`} title={c.name} subtitle={c.country.name} image={c.logoUrl} name={c.name} />)}
      </Card>
    </>
  );
  else if (tab === 'squad') body = d.squad.length ? d.squad.map((g) => (
    <Card key={g.position} title={t(`team.positions.${g.position}`)}>
      {g.players.map(({ player: p, number, injured }) => (
        <LinkRow key={p.id} href={`/player/${p.id}`} title={p.name} name={p.name} image={p.photoUrl}
          subtitle={[p.age != null ? `${p.age} ${t('player.age').toLowerCase()}` : null, p.nationality, injured ? `✚ ${t('team.injured')}` : null].filter(Boolean).join(' · ')}
          right={<Text style={{ color: colors.textMuted, fontWeight: '800', width: 28, textAlign: 'right' }}>{number ?? ''}</Text>} />
      ))}
    </Card>
  )) : <Empty text="—" />;
  else if (tab === 'matches') body = fixtures.isPending ? <Skeleton style={{ height: 300, borderRadius: 16 }} /> : (
    <>
      {!!fixtures.data?.upcoming.length && <Card title={t('team.upcoming')}><FixtureList fixtures={fixtures.data.upcoming.slice(0, 10)} caption={(f) => f.competitionName ?? null} /></Card>}
      {!!fixtures.data?.results.length && <Card title={t('team.results')}><FixtureList fixtures={fixtures.data.results.slice(0, 20)} caption={(f) => f.competitionName ?? null} /></Card>}
    </>
  );
  else body = transfers.isPending ? <Skeleton style={{ height: 300, borderRadius: 16 }} /> : (transfers.data?.in.length || transfers.data?.out.length) ? (
    <>
      <Card title={t('team.in')}>{transfers.data!.in.map((r) => transferRow(r, 'in'))}</Card>
      <Card title={t('team.out')}>{transfers.data!.out.map((r) => transferRow(r, 'out'))}</Card>
    </>
  ) : <Empty text={t('team.noTransfers')} />;

  return (
    <ScrollView stickyHeaderIndices={[1]} contentContainerStyle={{ paddingBottom: 40 }}>
      <Stack.Screen options={{ title: d.team.name }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg }}>
        <Crest uri={d.team.logoUrl} name={d.team.name} size={60} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: font.xl, fontWeight: '800' }}>{d.team.name}</Text>
          <Text style={{ color: colors.textMuted }}>{d.country}</Text>
        </View>
        <Pressable onPress={() => toggleFollowTeam(d.team.id)} hitSlop={10} accessibilityRole="button" accessibilityState={{ selected: on }}
          accessibilityLabel={on ? t('match.unfollow', { team: d.team.name }) : t('match.follow', { team: d.team.name })}>
          <Text style={{ color: on ? colors.accent : colors.textMuted, fontSize: 26 }}>{on ? '★' : '☆'}</Text>
        </Pressable>
      </View>
      <View style={{ backgroundColor: colors.background, paddingBottom: spacing.sm }}>
        <Pills items={[['overview', t('team.tabs.overview')], ['squad', t('team.tabs.squad')], ['matches', t('team.tabs.matches')], ['transfers', t('team.tabs.transfers')]]} value={tab} onChange={setTab} />
      </View>
      <View style={{ paddingHorizontal: spacing.md, gap: spacing.md }}>{body}</View>
    </ScrollView>
  );
}
