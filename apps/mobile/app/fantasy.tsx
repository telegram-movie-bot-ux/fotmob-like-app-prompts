import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { FANTASY_SIZE, font, nextGameweek, radius, spacing, validateSquad, type FantasyPlayer, type Position } from '@pitchside/core';
import { api, ApiError } from '../src/api';
import { Card } from '../src/components/match/Card';
import { Skeleton } from '../src/components/Skeleton';
import { useSession } from '../src/session';
import { useTheme } from '../src/theme';

const POS: Position[] = ['GK', 'DF', 'MF', 'FW'];

/**
 * Five-a-side fantasy on our match ratings: pick a goalkeeper, a defender, a midfielder, a forward
 * and one more within the budget, choose a captain (double points). Squads lock when the week starts.
 */
export default function FantasyScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { user } = useSession();
  const signedIn = !!user && !user.anonymous;
  const pool = useQuery({ queryKey: ['fantasyPool'], queryFn: api.fantasyPlayers, staleTime: 600_000 });
  const mine = useQuery({ queryKey: ['fantasy', user?.id], queryFn: api.fantasy, enabled: signedIn });
  const board = useQuery({ queryKey: ['fantasyBoard', user?.id], queryFn: () => api.fantasyBoard(), enabled: signedIn });
  const [picks, setPicks] = useState<string[]>([]);
  const [captain, setCaptain] = useState('');
  const [filter, setFilter] = useState<Position | null>(null);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const e = mine.data?.nextEntry;
    if (e) { setPicks(e.players.map((p) => p.playerId)); setCaptain(e.captainId); }
  }, [mine.data?.nextEntry]);

  const byId = useMemo(() => new Map((pool.data ?? []).map((p) => [p.playerId, p])), [pool.data]);
  const chosen = picks.map((id) => byId.get(id)).filter(Boolean) as FantasyPlayer[];
  const budget = mine.data?.budget ?? 40;
  const cost = chosen.reduce((s, p) => s + p.price, 0);
  const err = picks.length ? validateSquad(chosen.map((p) => ({ playerId: p.playerId, position: p.position, price: p.price })), captain, budget) : 'size';

  const toggle = (p: FantasyPlayer) => {
    setMsg(null);
    if (picks.includes(p.playerId)) { setPicks(picks.filter((x) => x !== p.playerId)); if (captain === p.playerId) setCaptain(''); }
    else if (picks.length < FANTASY_SIZE) { setPicks([...picks, p.playerId]); if (!captain) setCaptain(p.playerId); }
  };
  const save = async () => {
    if (!signedIn) { router.push('/auth'); return; }
    try { const s = await api.saveFantasy(picks, captain); qc.setQueryData(['fantasy', user?.id], s); setMsg(t('fantasy.saved', { week: s.next })); }
    catch (e) { setMsg(e instanceof ApiError ? e.message : t('common.error')); }
  };

  const list = (pool.data ?? []).filter((p) => (!filter || p.position === filter) && (!q || p.name.toLowerCase().includes(q.toLowerCase()) || p.teamName.toLowerCase().includes(q.toLowerCase()))).slice(0, 60);
  const cur = mine.data?.currentEntry;

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: t('fantasy.title') }} />
      {cur && (
        <Card title={t('fantasy.thisWeek', { week: cur.gameweek })}>
          {cur.players.map((p) => (
            <View key={p.playerId} style={{ flexDirection: 'row', paddingVertical: 3 }}>
              <Text style={{ width: 30, color: colors.textMuted, fontSize: font.xs }}>{p.position}</Text>
              <Text style={{ flex: 1, color: colors.text }} numberOfLines={1}>{p.name}{p.captain ? ' (C)' : ''}</Text>
              <Text style={{ color: colors.text, fontWeight: '800' }}>{p.captain ? p.points * 2 : p.points}</Text>
            </View>
          ))}
          <Text style={{ color: colors.accent, fontSize: font.lg, fontWeight: '900', textAlign: 'right' }}>{t('fantasy.points', { n: cur.points })}</Text>
        </Card>
      )}

      <Card title={t('fantasy.nextWeek', { week: mine.data?.next ?? nextGameweek(new Date()) })}>
        <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t('fantasy.rules', { budget })}</Text>
        {chosen.length === 0 && <Text style={{ color: colors.textMuted }}>{t('fantasy.pickHint')}</Text>}
        {chosen.map((p) => (
          <View key={p.playerId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
            <Text style={{ width: 30, color: colors.textMuted, fontSize: font.xs }}>{p.position}</Text>
            <Text style={{ flex: 1, color: colors.text }} numberOfLines={1}>{p.name}</Text>
            <Pressable onPress={() => setCaptain(p.playerId)} accessibilityRole="radio" accessibilityState={{ checked: captain === p.playerId }} accessibilityLabel={t('fantasy.captain', { name: p.name })} hitSlop={8}>
              <Text style={{ color: captain === p.playerId ? colors.accent : colors.textMuted, fontWeight: '900' }}>C</Text>
            </Pressable>
            <Text style={{ width: 44, textAlign: 'right', color: colors.text }}>{p.price}m</Text>
            <Pressable onPress={() => toggle(p)} accessibilityRole="button" accessibilityLabel={t('fantasy.remove', { name: p.name })} hitSlop={8}><Text style={{ color: colors.live }}>✕</Text></Pressable>
          </View>
        ))}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: cost > budget ? colors.live : colors.textMuted }}>{t('fantasy.cost', { cost, budget })}</Text>
          <Text style={{ color: colors.textMuted }}>{picks.length}/{FANTASY_SIZE}</Text>
        </View>
        {err && picks.length > 0 && <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t(`fantasy.err.${err}`)}</Text>}
        <Pressable onPress={save} disabled={!!err} accessibilityRole="button" style={{ backgroundColor: colors.primary, padding: 12, borderRadius: radius.pill, alignItems: 'center', opacity: err ? 0.5 : 1 }}>
          <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{t('fantasy.save')}</Text>
        </Pressable>
        {msg && <Text style={{ color: colors.textMuted, fontSize: font.xs }} accessibilityLiveRegion="polite">{msg}</Text>}
      </Card>

      <Card title={t('fantasy.players')}>
        <TextInput value={q} onChangeText={setQ} placeholder={t('fantasy.search')} placeholderTextColor={colors.textMuted} accessibilityLabel={t('fantasy.search')}
          style={{ color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 }} />
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[null, ...POS].map((p) => (
            <Pressable key={p ?? 'all'} onPress={() => setFilter(p)} accessibilityRole="tab" accessibilityState={{ selected: filter === p }}
              style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: filter === p ? colors.primary : colors.background }}>
              <Text style={{ color: filter === p ? colors.onPrimary : colors.text, fontWeight: '700' }}>{p ?? t('fantasy.all')}</Text>
            </Pressable>
          ))}
        </View>
        {pool.isPending && <Skeleton style={{ height: 240 }} />}
        {list.map((p) => {
          const on = picks.includes(p.playerId);
          return (
            <Pressable key={p.playerId} onPress={() => toggle(p)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
              accessibilityLabel={`${p.name}, ${p.teamName}, ${p.position}, ${p.price}m`}
              style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
              <Text style={{ width: 30, color: colors.textMuted, fontSize: font.xs }}>{p.position}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: on ? '800' : '500' }} numberOfLines={1}>{p.name}</Text>
                <Text style={{ color: colors.textMuted, fontSize: font.xs }} numberOfLines={1}>{p.teamName} · {t('fantasy.avg', { r: p.avgRating?.toFixed(2) ?? '–' })}</Text>
              </View>
              <Text style={{ color: colors.text, fontWeight: '700' }}>{p.price}m</Text>
              <Text style={{ color: on ? colors.accent : colors.textMuted, fontSize: 18, width: 20, textAlign: 'center' }}>{on ? '✓' : '+'}</Text>
            </Pressable>
          );
        })}
      </Card>

      {board.data && board.data.rows.length > 0 && (
        <Card title={t('fantasy.board', { week: board.data.gameweek })}>
          {board.data.rows.slice(0, 20).map((r) => (
            <View key={r.userId} style={{ flexDirection: 'row', paddingVertical: 3 }}>
              <Text style={{ width: 32, color: colors.textMuted }}>{r.rank}</Text>
              <Text style={{ flex: 1, color: r.userId === user?.id ? colors.accent : colors.text }} numberOfLines={1}>{r.name}</Text>
              <Text style={{ color: colors.text, fontWeight: '800' }}>{r.points}</Text>
            </View>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}
