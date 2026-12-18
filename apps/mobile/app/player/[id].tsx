import { useQuery } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing } from '@pitchside/core';
import { api } from '../../src/api';
import { FollowButton } from '../../src/components/FollowButton';
import { PercentileBars } from '../../src/components/charts/PercentileBars';
import { Radar, RADAR_LABEL } from '../../src/components/charts/Radar';
import { RatingChart } from '../../src/components/charts/RatingChart';
import { Crest } from '../../src/components/Crest';
import { Card } from '../../src/components/match/Card';
import { RatingBadge } from '../../src/components/match/RatingBadge';
import { LinkRow } from '../../src/components/Rows';
import { Skeleton } from '../../src/components/Skeleton';
import { useTheme } from '../../src/theme';

export default function PlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['player', id], queryFn: () => api.player(id), staleTime: 300_000 });

  if (!q.data) return <View style={{ padding: spacing.lg, gap: 12 }}><Stack.Screen options={{ title: '' }} /><Skeleton style={{ height: 110 }} /><Skeleton style={{ height: 340, borderRadius: 16 }} /></View>;
  const d = q.data;
  const p = d.player;
  const s = d.season.total;
  const pos = p.position;

  const facts: [string, string | null][] = [
    [t('player.age'), p.age != null ? String(p.age) : null],
    [t('player.height'), p.heightCm ? `${p.heightCm} cm` : null],
    [t('player.nationality'), p.nationality],
    [t('player.shirt'), d.number != null ? `#${d.number}` : null],
    [t('player.position'), pos ? t(`player.positions.${pos}`) : null],
  ];
  const tiles: [string, string | number | null][] = s ? (pos === 'GK'
    ? [[t('player.apps'), s.appearances], [t('player.minutes'), s.minutes], [t('player.saves'), s.saves], [t('player.cleanSheets'), s.cleanSheets ?? '–'], [t('player.passAcc'), s.passAccuracy != null ? `${s.passAccuracy}%` : '–'], [t('player.rating'), s.rating?.toFixed(2) ?? '–']]
    : [[t('player.apps'), `${s.appearances} (${s.starts})`], [t('player.minutes'), s.minutes], [t('player.goals'), s.goals], [t('player.assists'), s.assists], [t('player.shots'), s.shots], [t('player.keyPasses'), s.keyPasses], [t('player.tackles'), s.tackles], [t('player.passAcc'), s.passAccuracy != null ? `${s.passAccuracy}%` : '–'], [t('player.yellow'), s.yellow], [t('player.rating'), s.rating?.toFixed(2) ?? '–']]) : [];

  const rows = d.metrics?.rows ?? [];
  const ranked = rows.filter((r) => r.percentile != null).length;

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: p.name, headerRight: () => <FollowButton kind="player" id={p.id} name={p.name} /> }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Crest uri={p.photoUrl} name={p.name} size={68} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: colors.text, fontSize: font.xl, fontWeight: '800' }}>{p.name}</Text>
          {d.team && <Pressable onPress={() => router.push(`/team/${d.team!.id}`)} accessibilityRole="link"><Text style={{ color: colors.primary, fontWeight: '700' }}>{d.team.name}</Text></Pressable>}
        </View>
        {s?.rating != null && <RatingBadge rating={s.rating} size="lg" />}
      </View>

      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {facts.filter(([, v]) => v).map(([k, v]) => (
            <View key={k} style={{ width: '33.3%', paddingVertical: 6 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: font.md }}>{v}</Text>
              <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{k}</Text>
            </View>
          ))}
        </View>
      </Card>

      {s && (
        <Card title={t('player.season', { year: `${d.season.year}/${String(d.season.year + 1).slice(2)}` })}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
            {tiles.map(([k, v]) => (
              <View key={k} style={{ width: '20%', alignItems: 'center' }}>
                <Text style={{ color: colors.text, fontWeight: '800', fontSize: font.lg }}>{v}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 10, textAlign: 'center' }}>{k}</Text>
              </View>
            ))}
          </View>
          {d.season.byCompetition.length > 1 && d.season.byCompetition.map((c) => (
            <Text key={c.competition.id} style={{ color: colors.textMuted, fontSize: font.xs }}>{c.competition.name}: {c.appearances} apps · {c.goals} G · {c.assists} A</Text>
          ))}
        </Card>
      )}

      {d.metrics && (
        <Card title={t('player.percentiles', { n: d.metrics.peers, pos: pos ? t(`team.positions.${pos}`).toLowerCase() : '', comp: d.metrics.competition.name })}>
          {ranked >= 3 ? (
            <Radar labels={rows.map((r) => RADAR_LABEL[r.def.key] ?? r.def.label)} series={[{ color: colors.accent, values: rows.map((r) => r.percentile) }]}
              label={rows.map((r) => `${r.def.label} ${r.percentile ?? 'n/a'} percentile`).join(', ')} />
          ) : <Text style={{ color: colors.textMuted }}>{t('player.notEnoughPeers')}</Text>}
          <PercentileBars rows={rows} />
          <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t('player.percentileNote')}</Text>
          <Pressable onPress={() => router.push(`/search?compareWith=${p.id}`)} accessibilityRole="button"
            style={{ alignSelf: 'flex-start', backgroundColor: colors.accent, paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.pill, marginTop: 4 }}>
            <Text style={{ color: colors.onAccent, fontWeight: '800' }}>⇆ {t('player.compare')}</Text>
          </Pressable>
        </Card>
      )}

      <Card title={`${t('player.matchRatings')}${d.matches.length ? ` · ${t('player.perMatch', { n: d.matches.length })}` : ''}`}>
        {d.matches.length ? <RatingChart matches={d.matches} /> : <Text style={{ color: colors.textMuted }}>{t('player.noMatches')}</Text>}
      </Card>

      {d.career.length > 0 && (
        <Card title={t('player.career')}>
          {d.career.map((c, i) => (
            <Pressable key={i} onPress={() => router.push(`/team/${c.team.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <Text style={{ color: colors.textMuted, width: 62, fontSize: font.sm }} numberOfLines={1}>{c.season}/{String(c.season + 1).slice(2)}</Text>
              <Crest uri={c.team.logoUrl} name={c.team.name} size={18} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>{c.team.name}</Text>
                <Text style={{ color: colors.textMuted, fontSize: font.xs }} numberOfLines={1}>{c.competition.name}</Text>
              </View>
              <Text style={{ color: colors.text, fontSize: font.sm, width: 78, textAlign: 'right' }}>{c.appearances} · {c.goals}G {c.assists}A</Text>
            </Pressable>
          ))}
        </Card>
      )}

      {d.transfers.length > 0 && (
        <Card title={t('player.transfers')}>
          {d.transfers.map((tr) => (
            <LinkRow key={tr.id} href={`/team/${tr.to?.id ?? tr.from?.id}`} title={`${tr.from?.name ?? '—'} → ${tr.to?.name ?? '—'}`} name={tr.to?.name ?? '?'} image={tr.to?.logoUrl}
              subtitle={`${new Date(tr.date).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })} · ${tr.type ?? ''}`} />
          ))}
        </Card>
      )}

      {d.trophies.length > 0 && (
        <Card title={t('player.trophies')}>
          {d.trophies.map((tr, i) => <Text key={i} style={{ color: colors.text, paddingVertical: 3 }}>{tr.place === 'Winner' ? '🏆' : '🥈'}  {tr.league} <Text style={{ color: colors.textMuted }}>{tr.season} · {tr.place}</Text></Text>)}
        </Card>
      )}
    </ScrollView>
  );
}
