import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, isFinished, predictionOpen, radius, spacing, type Fixture } from '@pitchside/core';
import { api, ApiError } from '../../api';
import { useSession } from '../../session';
import { useTheme } from '../../theme';
import { Card } from './Card';
import { RatingBadge } from './RatingBadge';

function Stepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const { colors } = useTheme();
  const btn = (d: number, sym: string) => (
    <Pressable onPress={() => onChange(Math.min(15, Math.max(0, value + d)))} accessibilityRole="button" accessibilityLabel={`${label} ${sym}`} hitSlop={6}
      style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{sym}</Text>
    </Pressable>
  );
  return (
    <View style={{ alignItems: 'center', gap: 6, flex: 1 }} accessible={false}>
      <Text style={{ color: colors.textMuted, fontSize: font.xs }} numberOfLines={1}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {btn(-1, '−')}
        <Text style={{ color: colors.text, fontSize: 30, fontWeight: '900', minWidth: 28, textAlign: 'center' }} accessibilityLabel={`${label} ${value}`}>{value}</Text>
        {btn(1, '+')}
      </View>
    </View>
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Score prediction before kick-off; result and points after. */
export function PredictCard({ fixture }: { fixture: Fixture }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { user } = useSession();
  const q = useQuery({ queryKey: ['prediction', fixture.id], queryFn: () => api.prediction(fixture.id) });
  const [h, setH] = useState(1); const [a, setA] = useState(1);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (q.data?.mine) { setH(q.data.mine.home); setA(q.data.mine.away); } }, [q.data?.mine]);
  const open = predictionOpen(fixture);
  const mine = q.data?.mine;
  const crowd = q.data?.crowd;

  const save = async () => {
    if (!user || user.anonymous) { router.push('/auth'); return; }
    try { await api.predict(fixture.id, h, a); setMsg(t('predict.saved')); void qc.invalidateQueries({ queryKey: ['prediction', fixture.id] }); }
    catch (e) { setMsg(e instanceof ApiError ? e.message : t('predict.failed')); }
  };

  return (
    <Card title={t('predict.title')}>
      {open ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Stepper value={h} onChange={setH} label={fixture.homeTeam.shortName} />
            <Stepper value={a} onChange={setA} label={fixture.awayTeam.shortName} />
          </View>
          <Pressable onPress={save} accessibilityRole="button" style={{ backgroundColor: colors.primary, padding: 12, borderRadius: radius.pill, alignItems: 'center' }}>
            <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{mine ? t('predict.update') : t('predict.save')}</Text>
          </Pressable>
          <Text style={{ color: colors.textMuted, fontSize: font.xs, textAlign: 'center' }}>{t('predict.rules')}</Text>
        </>
      ) : mine ? (
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Text style={{ color: colors.text, fontSize: font.lg, fontWeight: '800' }}>{t('predict.yours', { h: mine.home, a: mine.away })}</Text>
          {mine.points != null
            ? <Text style={{ color: mine.points ? colors.accent : colors.textMuted, fontWeight: '700' }}>{t(mine.exact ? 'predict.exact' : mine.outcome ? 'predict.outcome' : 'predict.miss', { n: mine.points })}</Text>
            : <Text style={{ color: colors.textMuted }}>{t('predict.pending')}</Text>}
        </View>
      ) : <Text style={{ color: colors.textMuted }}>{t('predict.closed')}</Text>}
      {msg && <Text style={{ color: colors.textMuted, fontSize: font.xs, textAlign: 'center' }} accessibilityLiveRegion="polite">{msg}</Text>}
      {!!crowd?.count && (
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t('predict.crowd', { n: crowd.count })}</Text>
          <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden' }}>
            <View style={{ flex: crowd.home || 0.001, backgroundColor: colors.primary }} />
            <View style={{ flex: crowd.draw || 0.001, backgroundColor: colors.textMuted }} />
            <View style={{ flex: crowd.away || 0.001, backgroundColor: '#4DABF7' }} />
          </View>
          <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{fixture.homeTeam.shortName} {pct(crowd.home)} · {t('winprob.draw')} {pct(crowd.draw)} · {fixture.awayTeam.shortName} {pct(crowd.away)}</Text>
        </View>
      )}
    </Card>
  );
}

const STEPS = Array.from({ length: 19 }, (_, i) => 1 + i * 0.5);

/** Fans vs. the algorithm: your 1–10 ratings after full time next to ours and the crowd average. */
export function FanRatingsCard({ fixture }: { fixture: Fixture }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { user } = useSession();
  const q = useQuery({ queryKey: ['fanratings', fixture.id], queryFn: () => api.fanRatings(fixture.id), enabled: isFinished(fixture.status) });
  const [picked, setPicked] = useState<string | null>(null);
  if (!isFinished(fixture.status)) return null;
  const d = q.data;
  const rate = async (playerId: string, r: number) => {
    if (!user || user.anonymous) { router.push('/auth'); return; }
    setPicked(null);
    const next = await api.rate(fixture.id, { [playerId]: r }).catch(() => null);
    if (next) qc.setQueryData(['fanratings', fixture.id], next);
  };
  return (
    <Card title={t('ratings.title')}>
      <View style={{ flexDirection: 'row' }}>
        <Text style={{ flex: 1, color: colors.textMuted, fontSize: font.xs }}>{d?.open ? t('ratings.tapToRate') : t('ratings.closed')}</Text>
        {[t('ratings.algo'), t('ratings.fans'), t('ratings.you')].map((h) => <Text key={h} style={{ width: 46, textAlign: 'center', color: colors.textMuted, fontSize: font.xs }}>{h}</Text>)}
      </View>
      {[fixture.homeTeam, fixture.awayTeam].map((team) => (
        <View key={team.id} style={{ gap: 2 }}>
          <Text style={{ color: colors.text, fontWeight: '800', marginTop: spacing.sm }}>{team.name}</Text>
          {d?.players.filter((p) => p.teamId === team.id).map((p) => (
            <View key={p.playerId}>
              <Pressable disabled={!d.open} onPress={() => setPicked(picked === p.playerId ? null : p.playerId)} accessibilityRole="button"
                accessibilityLabel={t('ratings.a11y', { name: p.name, algo: p.algorithm ?? '–', fans: p.fans ?? '–', you: p.mine ?? '–' })}
                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 5 }}>
                <Text style={{ flex: 1, color: colors.text }} numberOfLines={1}>{p.name}</Text>
                <View style={{ width: 46, alignItems: 'center' }}>{p.algorithm != null ? <RatingBadge rating={p.algorithm} /> : <Text style={{ color: colors.textMuted }}>–</Text>}</View>
                <Text style={{ width: 46, textAlign: 'center', color: colors.text, fontWeight: '700' }}>{p.fans ?? '–'}{p.votes ? '' : ''}</Text>
                <Text style={{ width: 46, textAlign: 'center', color: p.mine ? colors.accent : colors.textMuted, fontWeight: '800' }}>{p.mine ?? (d.open ? '＋' : '–')}</Text>
              </Pressable>
              {picked === p.playerId && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingBottom: 8 }}>
                  {STEPS.map((r) => (
                    <Pressable key={r} onPress={() => rate(p.playerId, r)} accessibilityRole="button" accessibilityLabel={String(r)}
                      style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: p.mine === r ? colors.primary : colors.background, borderWidth: 1, borderColor: colors.border }}>
                      <Text style={{ color: p.mine === r ? colors.onPrimary : colors.text, fontSize: font.sm }}>{r}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          ))}
        </View>
      ))}
    </Card>
  );
}
