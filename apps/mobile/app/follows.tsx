import { useQuery } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, spacing, type FollowKind } from '@pitchside/core';
import { api, qk } from '../src/api';
import { Crest } from '../src/components/Crest';
import { Card } from '../src/components/match/Card';
import { toggleFollow, useFollows } from '../src/follows';
import { useTheme } from '../src/theme';

/** Everything followed, with unfollow and a link to each one's alert settings. */
export default function Follows() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const f = useFollows();
  const q = useQuery({ queryKey: [...qk.follows, f.count], queryFn: api.follows });
  const d = q.data;

  const Row = ({ kind, id, name, sub, image, custom }: { kind: FollowKind; id: string; name: string; sub?: string | null; image?: string | null; custom: boolean }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 8 }}>
      <Crest uri={image ?? null} name={name} size={28} />
      <Pressable style={{ flex: 1 }} onPress={() => router.push(`/follow-alerts?kind=${kind}&id=${id}&name=${encodeURIComponent(name)}`)} accessibilityRole="button" accessibilityHint={t('follow.custom')}>
        <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>{name}</Text>
        <Text style={{ color: colors.textMuted, fontSize: font.xs }} numberOfLines={1}>{custom ? `🔔 ${t('follow.custom')}` : sub ?? ''}</Text>
      </Pressable>
      <Pressable onPress={() => void toggleFollow(kind, id).then(() => q.refetch())} hitSlop={10} accessibilityRole="button" accessibilityLabel={`${t('follow.unfollow')} ${name}`}>
        <Text style={{ color: colors.textMuted, fontSize: 18 }}>✕</Text>
      </Pressable>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: t('profile.follows') }} />
      <Text style={{ color: colors.textMuted }}>{t('alerts.perFollowText')}</Text>
      {d && !f.count && <Text style={{ color: colors.textMuted, textAlign: 'center', padding: spacing.lg }}>{t('follow.none')}</Text>}
      {d?.teams.length ? <Card title={t('follow.teams')}>{d.teams.map((x) => <Row key={x.team.id} kind="team" id={x.team.id} name={x.team.name} sub={x.team.country} image={x.team.logoUrl} custom={!!x.alerts} />)}</Card> : null}
      {d?.competitions.length ? <Card title={t('follow.competitions')}>{d.competitions.map((x) => <Row key={x.competition.id} kind="competition" id={x.competition.id} name={x.competition.name} sub={x.competition.country.name} image={x.competition.logoUrl} custom={!!x.alerts} />)}</Card> : null}
      {d?.players.length ? <Card title={t('follow.players')}>{d.players.map((x) => <Row key={x.player.id} kind="player" id={x.player.id} name={x.player.name} sub={x.player.nationality} image={x.player.photoUrl} custom={!!x.alerts} />)}</Card> : null}
      {d?.fixtures.length ? <Card title={t('follow.fixtures')}>{d.fixtures.map((x) => <Row key={x.fixture.id} kind="fixture" id={x.fixture.id} name={`${x.fixture.homeTeam.name} vs ${x.fixture.awayTeam.name}`} sub={new Date(x.fixture.kickoff).toLocaleString()} custom={!!x.alerts} />)}</Card> : null}
    </ScrollView>
  );
}
