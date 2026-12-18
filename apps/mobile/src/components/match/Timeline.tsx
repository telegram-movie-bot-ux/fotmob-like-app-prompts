import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, isFinished, spacing, type Fixture, type MatchEvent } from '@pitchside/core';
import { useTheme } from '../../theme';
import { Card, Empty } from './Card';

const ICON: Record<string, string> = { GOAL: '⚽', PENALTY_GOAL: '⚽', OWN_GOAL: '⚽', PENALTY_MISSED: '✕', YELLOW_CARD: '🟨', SECOND_YELLOW: '🟥', RED_CARD: '🟥', SUBSTITUTION: '⇄', VAR: '📺' };
const isGoal = (e: MatchEvent) => e.type === 'GOAL' || e.type === 'PENALTY_GOAL' || e.type === 'OWN_GOAL';

/** Events in order with a running score, and half-time / full-time dividers. */
export function Timeline({ fixture: f, events }: { fixture: Fixture; events: MatchEvent[] }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  if (!events.length) return <Empty text={t('match.noEvents')} />;

  const sorted = [...events].sort((a, b) => a.minute - b.minute || (a.addedMinute ?? 0) - (b.addedMinute ?? 0));
  let h = 0, a = 0;
  const items: ({ kind: 'event'; e: MatchEvent; score: string | null } | { kind: 'divider'; label: string })[] = [];
  let htDone = false;
  for (const e of sorted) {
    if (!htDone && e.minute > 45 && f.halfTimeScore.home != null) { items.push({ kind: 'divider', label: `${t('match.halfTime')} ${f.halfTimeScore.home} - ${f.halfTimeScore.away}` }); htDone = true; }
    let score: string | null = null;
    if (isGoal(e)) { if (e.teamId === f.homeTeam.id) h++; else a++; score = `${h} - ${a}`; }
    items.push({ kind: 'event', e, score });
  }
  if (!htDone && f.halfTimeScore.home != null && f.status !== 'LIVE_1H') items.push({ kind: 'divider', label: `${t('match.halfTime')} ${f.halfTimeScore.home} - ${f.halfTimeScore.away}` });
  if (isFinished(f.status)) items.push({ kind: 'divider', label: `${t('match.fullTime')} ${f.score.home} - ${f.score.away}` });

  return (
    <Card title={t('match.timeline')}>
      {items.map((it, i) => {
        if (it.kind === 'divider') return (
          <View key={`d${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
            <Text style={{ color: colors.textMuted, fontWeight: '700', fontSize: font.xs }}>{it.label}</Text>
            <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
          </View>
        );
        const { e, score } = it;
        const home = e.teamId === f.homeTeam.id;
        const sub = e.type === 'SUBSTITUTION';
        const main = sub ? e.relatedPlayerName : e.playerName;
        const mainId = sub ? e.relatedPlayerId : e.playerId;
        const second = sub ? `↓ ${e.playerName ?? ''}` : e.type === 'GOAL' && e.relatedPlayerName ? `↳ ${e.relatedPlayerName}` : e.type === 'PENALTY_GOAL' ? '(P)' : e.type === 'OWN_GOAL' ? '(OG)' : e.type === 'VAR' || e.type === 'PENALTY_MISSED' ? e.detail : null;
        return (
          <Pressable key={e.id} disabled={!mainId} onPress={() => mainId && router.push(`/player/${mainId}`)} style={{ flexDirection: home ? 'row' : 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 2 }}>
            <Text style={{ color: colors.textMuted, width: 42, textAlign: home ? 'left' : 'right', fontWeight: '700' }}>{e.minute}{e.addedMinute ? `+${e.addedMinute}` : ''}'</Text>
            <Text style={{ width: 20, textAlign: 'center' }}>{ICON[e.type] ?? '•'}</Text>
            <View style={{ flexShrink: 1, alignItems: home ? 'flex-start' : 'flex-end' }}>
              <Text style={{ color: colors.text, fontWeight: isGoal(e) ? '800' : '600' }}>{main}{score ? <Text style={{ color: colors.live }}>{`  ${score}`}</Text> : null}</Text>
              {second ? <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{second}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </Card>
  );
}
