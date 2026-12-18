import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, pitchLayout, playerMatchFacts, spacing, type Fixture, type Lineup, type LineupPlayer, type MatchEvent } from '@pitchside/core';
import { useTheme } from '../../theme';
import { Crest } from '../Crest';
import { RatingBadge } from './RatingBadge';
import { Card } from './Card';

const PITCH_GREEN = '#0E6B3A';
const PITCH_STRIPE = '#0C6334';
const LINE = 'rgba(255,255,255,0.55)';

type Facts = ReturnType<typeof playerMatchFacts>;

function Marker({ p, facts, kit }: { p: LineupPlayer; facts: Facts; kit: string }) {
  const f = facts.get(p.playerId);
  const surname = p.name.split(' ').slice(-1)[0];
  const label = [p.name, p.number != null ? `number ${p.number}` : '', p.rating != null ? `rating ${p.rating}` : '',
    f?.goals ? `${f.goals} goal${f.goals > 1 ? 's' : ''}` : '', f?.assists ? `${f.assists} assist` : '', f?.red ? 'sent off' : f?.yellow ? 'booked' : '',
    f?.subOff != null ? `substituted ${f.subOff}'` : ''].filter(Boolean).join(', ');
  return (
    <Pressable onPress={() => router.push(`/player/${p.playerId}`)} accessibilityRole="link" accessibilityLabel={label} style={{ alignItems: 'center', width: 74 }}>
      <View>
        <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: kit, borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{p.number ?? ''}</Text>
        </View>
        {p.rating != null && <View style={{ position: 'absolute', top: -8, right: -20 }}><RatingBadge rating={p.rating} /></View>}
        {f && (f.yellow || f.red) && <View style={{ position: 'absolute', top: -4, left: -6, width: 8, height: 11, borderRadius: 1.5, backgroundColor: f.red ? '#FF4D4F' : '#FFD43B' }} />}
        {f?.subOff != null && <Text style={{ position: 'absolute', bottom: -4, left: -10, fontSize: 10, color: '#fff', fontWeight: '800' }}>⇄</Text>}
        {(f?.goals ?? 0) > 0 && <Text style={{ position: 'absolute', bottom: -6, right: -10, fontSize: 11 }}>{'⚽'.repeat(Math.min(3, f!.goals))}</Text>}
      </View>
      <Text numberOfLines={1} style={{ color: '#fff', fontSize: 11, fontWeight: '600', marginTop: 4, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 2 }}>{surname}</Text>
    </Pressable>
  );
}

/** Both teams on one vertical pitch: home attacks up from the bottom, away down from the top. */
export function LineupPitch({ fixture, lineups, events }: { fixture: Fixture; lineups: Lineup[]; events: MatchEvent[] }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [w, setW] = useState(0);
  const home = lineups.find((l) => l.teamId === fixture.homeTeam.id);
  const away = lineups.find((l) => l.teamId === fixture.awayTeam.id);
  const facts = playerMatchFacts(events);
  const h = w * 1.45;
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);

  const teamBar = (l: Lineup | undefined, team: Fixture['homeTeam']) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm }}>
      <Crest uri={team.logoUrl} name={team.name} size={22} />
      <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>{team.name}</Text>
      {l?.formation && <Text style={{ color: colors.textMuted, fontWeight: '700' }}>{l.formation}</Text>}
    </View>
  );

  return (
    <Card>
      {teamBar(away, fixture.awayTeam)}
      <View onLayout={onLayout} style={{ width: '100%', height: h || 480, backgroundColor: PITCH_GREEN, borderRadius: 10, overflow: 'hidden' }}>
        {/* stripes */}
        {Array.from({ length: 8 }, (_, i) => i % 2 ? <View key={i} style={{ position: 'absolute', left: 0, right: 0, top: `${i * 12.5}%`, height: '12.5%', backgroundColor: PITCH_STRIPE }} /> : null)}
        {/* markings */}
        <View style={{ position: 'absolute', left: 8, right: 8, top: 8, bottom: 8, borderWidth: 1.5, borderColor: LINE }} />
        <View style={{ position: 'absolute', left: 8, right: 8, top: '50%', height: 1.5, backgroundColor: LINE }} />
        <View style={{ position: 'absolute', left: '50%', top: '50%', width: w * 0.26, height: w * 0.26, marginLeft: -w * 0.13, marginTop: -w * 0.13, borderRadius: w, borderWidth: 1.5, borderColor: LINE }} />
        {[0, 1].map((end) => (
          <View key={end} style={{ position: 'absolute', left: '22%', right: '22%', height: '14%', borderWidth: 1.5, borderColor: LINE, ...(end ? { bottom: 8, borderBottomWidth: 0 } : { top: 8, borderTopWidth: 0 }) }} />
        ))}
        {w > 0 && ([[home, 'bottom', '#146B45'], [away, 'top', '#3B4A9E']] as const).map(([l, side, kit]) =>
          l ? pitchLayout(l, side).map(({ player, x, y }) => (
            <View key={`${side}-${player.playerId}`} style={{ position: 'absolute', left: x * w - 37, top: y * h - 20 }}>
              <Marker p={player} facts={facts} kit={kit} />
            </View>
          )) : null)}
      </View>
      {teamBar(home, fixture.homeTeam)}
      {[home, away].map((l, i) => l && (
        <View key={i} style={{ marginTop: spacing.sm, gap: 6 }}>
          <Text style={{ color: colors.textMuted, fontWeight: '700', fontSize: font.sm }}>
            {(i ? fixture.awayTeam : fixture.homeTeam).name} · {t('match.bench')}{l.coach ? `   ·   ${t('match.coach')}: ${l.coach}` : ''}
          </Text>
          {l.players.filter((p) => !p.isStarter).map((p) => {
            const f = facts.get(p.playerId);
            return (
              <Pressable key={p.playerId} onPress={() => router.push(`/player/${p.playerId}`)} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Text style={{ color: colors.textMuted, width: 24, textAlign: 'right', fontWeight: '700' }}>{p.number}</Text>
                <Text style={{ color: colors.text, flex: 1 }}>{p.name}{f?.subOn != null ? <Text style={{ color: colors.live }}>{`  ↑ ${f.subOn}'`}</Text> : null}</Text>
                <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{p.position}</Text>
                {p.rating != null && <RatingBadge rating={p.rating} />}
              </Pressable>
            );
          })}
        </View>
      ))}
    </Card>
  );
}
