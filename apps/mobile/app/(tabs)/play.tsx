import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing } from '@pitchside/core';
import { api, ApiError } from '../../src/api';
import { Crest } from '../../src/components/Crest';
import { Card } from '../../src/components/match/Card';
import { NavRow } from '../../src/components/SettingRow';
import { useSession } from '../../src/session';
import { useTheme } from '../../src/theme';

/** Predictions, leagues with friends, fantasy, Ask Pitchside and your season stats. */
export default function PlayScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { user } = useSession();
  const signedIn = !!user && !user.anonymous;
  const cfg = useQuery({ queryKey: ['config'], queryFn: api.config, staleTime: 3_600_000 });
  const toPredict = useQuery({ queryKey: ['toPredict', user?.id], queryFn: api.toPredict, enabled: signedIn });
  const leagues = useQuery({ queryKey: ['leagues', user?.id], queryFn: api.myLeagues, enabled: signedIn });
  const board = useQuery({ queryKey: ['leaderboard', null, user?.id], queryFn: () => api.leaderboard(), enabled: signedIn });
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [msg, setMsg] = useState<string | null>(null);

  const refresh = () => { void qc.invalidateQueries({ queryKey: ['toPredict'] }); void qc.invalidateQueries({ queryKey: ['leagues'] }); void qc.invalidateQueries({ queryKey: ['leaderboard'] }); };
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); setMsg(ok); setCode(''); setName(''); refresh(); } catch (e) { setMsg(e instanceof ApiError ? e.message : t('common.error')); }
  };
  const input = { flex: 1, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 } as const;
  const smallBtn = (label: string, onPress: () => void, disabled: boolean) => (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={{ backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 16, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
      <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={toPredict.isRefetching} onRefresh={refresh} tintColor={colors.primary} />}>
      <View style={{ gap: 2, borderRadius: radius.lg, overflow: 'hidden' }}>
        <NavRow icon="💬" label={t('ask.title')} value={cfg.data?.flags.ask ? undefined : t('ask.offShort')} onPress={() => router.push('/ask')} />
        {cfg.data?.flags.fantasy !== false && <NavRow icon="⚽" label={t('fantasy.title')} onPress={() => router.push('/fantasy')} />}
        <NavRow icon="📊" label={t('mystats.title')} onPress={() => router.push('/stats')} />
      </View>

      {!signedIn ? (
        <Card title={t('predict.title')}>
          <Text style={{ color: colors.textMuted }}>{t('play.signInText')}</Text>
          <Pressable onPress={() => router.push('/auth')} accessibilityRole="button" style={{ backgroundColor: colors.primary, padding: 12, borderRadius: radius.pill, alignItems: 'center' }}>
            <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{t('play.signIn')}</Text>
          </Pressable>
        </Card>
      ) : (
        <>
          <Card title={t('play.upcoming')}>
            {toPredict.data?.length === 0 && <Text style={{ color: colors.textMuted }}>{t('play.nothingToPredict')}</Text>}
            {toPredict.data?.slice(0, 10).map(({ fixture: f, mine }) => (
              <Pressable key={f.id} onPress={() => router.push(`/match/${f.id}`)} accessibilityRole="button"
                accessibilityLabel={`${f.home.name} – ${f.away.name}. ${mine ? t('predict.yours', { h: mine.home, a: mine.away }) : t('play.notPredicted')}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
                <Crest uri={f.home.logoUrl} name={f.home.name} size={18} />
                <Text style={{ flex: 1, color: colors.text }} numberOfLines={1}>{f.home.name} – {f.away.name}</Text>
                <Text style={{ color: mine ? colors.accent : colors.primary, fontWeight: '800' }}>{mine ? `${mine.home}-${mine.away}` : t('play.predict')}</Text>
              </Pressable>
            ))}
          </Card>

          <Card title={t('play.leagues')}>
            {leagues.data?.map((l) => (
              <Pressable key={l.id} onPress={() => router.push({ pathname: '/leaderboard', params: { league: l.id } })} accessibilityRole="button"
                style={{ flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <Text style={{ flex: 1, color: colors.text, fontWeight: '700' }}>{l.name}</Text>
                <Text style={{ color: colors.textMuted }}>{t('play.members', { count: l.members })} · {l.code}</Text>
              </Pressable>
            ))}
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <TextInput value={code} onChangeText={(v) => setCode(v.toUpperCase())} placeholder={t('play.codePlaceholder')} placeholderTextColor={colors.textMuted} autoCapitalize="characters" maxLength={6} style={input} accessibilityLabel={t('play.codePlaceholder')} />
              {smallBtn(t('play.join'), () => act(() => api.joinLeague(code), t('play.joined')), code.length < 6)}
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <TextInput value={name} onChangeText={setName} placeholder={t('play.namePlaceholder')} placeholderTextColor={colors.textMuted} maxLength={40} style={input} accessibilityLabel={t('play.namePlaceholder')} />
              {smallBtn(t('play.create'), () => act(() => api.createLeague(name), t('play.created')), name.trim().length < 2)}
            </View>
            {msg && <Text style={{ color: colors.textMuted, fontSize: font.xs }} accessibilityLiveRegion="polite">{msg}</Text>}
          </Card>

          <Card title={t('play.global')}>
            {board.data?.rows.slice(0, 10).map((r) => (
              <View key={r.userId} style={{ flexDirection: 'row', paddingVertical: 4 }}>
                <Text style={{ width: 32, color: colors.textMuted, fontWeight: '700' }}>{r.rank}</Text>
                <Text style={{ flex: 1, color: r.userId === user?.id ? colors.accent : colors.text, fontWeight: r.userId === user?.id ? '800' : '500' }} numberOfLines={1}>{r.name}</Text>
                <Text style={{ color: colors.text, fontWeight: '800' }}>{r.points}</Text>
              </View>
            ))}
            {board.data?.rows.length === 0 && <Text style={{ color: colors.textMuted }}>{t('play.boardEmpty')}</Text>}
            <Pressable onPress={() => router.push('/leaderboard')} accessibilityRole="link"><Text style={{ color: colors.primary, fontWeight: '700' }}>{t('play.fullBoard')}</Text></Pressable>
          </Card>
        </>
      )}
    </ScrollView>
  );
}
