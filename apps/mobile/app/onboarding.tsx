import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing, type FollowKind } from '@pitchside/core';
import { api } from '../src/api';
import { Crest } from '../src/components/Crest';
import { Button } from '../src/components/SettingRow';
import { Skeleton } from '../src/components/Skeleton';
import { syncFollows } from '../src/follows';
import { enablePush, pushStatus } from '../src/push';
import { deviceLocale, updateMe, useSession } from '../src/session';
import { useTheme } from '../src/theme';

type Step = 'competition' | 'team' | 'player' | 'push';
const STEPS: Step[] = ['competition', 'team', 'player', 'push'];
interface Option { id: string; name: string; sub: string | null; image: string | null; group?: string }

/** First launch: leagues (local ones first), teams, players, then notifications. */
export default function Onboarding() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const session = useSession();
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<Record<Step, Set<string>>>({ competition: new Set(), team: new Set(), player: new Set(), push: new Set() });
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const country = session.user?.country ?? deviceLocale().country;
  const q = useQuery({ queryKey: ['onboarding', country], queryFn: () => api.onboarding(country), enabled: session.ready });
  const kind = STEPS[step];

  const options: Option[] = useMemo(() => {
    const d = q.data;
    if (!d) return [];
    if (kind === 'competition') return d.competitions.map((c) => ({ id: c.id, name: c.name, sub: c.country.name, image: c.logoUrl }));
    if (kind === 'team') {
      // Teams from the leagues just picked come first.
      const comps = picked.competition;
      return [...d.teams].sort((a, b) => Number(comps.has(b.competitionId)) - Number(comps.has(a.competitionId)))
        .map((x) => ({ id: x.team.id, name: x.team.name, sub: d.competitions.find((c) => c.id === x.competitionId)?.name ?? null, image: x.team.logoUrl }));
    }
    if (kind === 'player') return d.players.map((p) => ({ id: p.player.id, name: p.player.name, sub: p.team?.name ?? null, image: p.player.photoUrl }));
    return [];
  }, [q.data, kind, picked.competition]);
  const shown = options.filter((o) => !filter || `${o.name} ${o.sub ?? ''}`.toLowerCase().includes(filter.toLowerCase()));

  const toggle = (id: string) => setPicked((p) => { const s = new Set(p[kind]); if (s.has(id)) s.delete(id); else s.add(id); return { ...p, [kind]: s }; });

  const finish = async (withPush: boolean) => {
    setBusy(true);
    try {
      const items = (['competition', 'team', 'player'] as const).flatMap((k) => [...picked[k]].map((id) => ({ kind: k as FollowKind, id })));
      if (items.length) await api.followMany(items);
      await updateMe({ onboarded: true });
      await syncFollows();
      if (withPush) await enablePush();
    } catch { /* offline: follows can be added later */ }
    await AsyncStorage.setItem('pitchside.onboarding.skipped', '1');
    setBusy(false);
    router.replace('/');
  };

  const title = { competition: t('onboarding.leagues'), team: t('onboarding.teams'), player: t('onboarding.players'), push: t('onboarding.notifications') }[kind];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ padding: spacing.lg, gap: 6 }}>
        <Text style={{ color: colors.primary, fontWeight: '800' }}>{t('onboarding.welcome')}</Text>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 26, fontWeight: '900' }}>{title}</Text>
        <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={t('onboarding.step', { n: step + 1, total: STEPS.length })}>
          {STEPS.map((s, i) => <View key={s} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? colors.accent : colors.surfaceAlt }} />)}
        </View>
        {kind === 'competition' && q.data?.localCountry && <Text style={{ color: colors.textMuted }}>{t('onboarding.local', { country: q.data.localCountry })}</Text>}
      </View>

      {kind === 'push' ? (
        <View style={{ flex: 1, padding: spacing.lg, gap: spacing.lg, justifyContent: 'center' }}>
          <Text style={{ fontSize: 56, textAlign: 'center' }}>🔔</Text>
          <Text style={{ color: colors.text, fontSize: font.md, textAlign: 'center', lineHeight: 22 }}>{t('onboarding.notificationsText')}</Text>
          <PushNote />
        </View>
      ) : (
        <>
          <TextInput value={filter} onChangeText={setFilter} placeholder={t('onboarding.filter')} placeholderTextColor={colors.textMuted} accessibilityLabel={t('onboarding.filter')}
            style={{ marginHorizontal: spacing.lg, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.text, borderWidth: 1, borderColor: colors.border }} />
          <ScrollView contentContainerStyle={{ padding: spacing.lg, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {!q.data && [0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} style={{ width: '47%', height: 64, borderRadius: 14 }} />)}
            {shown.map((o) => {
              const on = picked[kind].has(o.id);
              return (
                <Pressable key={o.id} onPress={() => toggle(o.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${o.name}${o.sub ? `, ${o.sub}` : ''}`}
                  style={{ width: '48%', flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: radius.lg, borderWidth: 2, borderColor: on ? colors.accent : colors.border, backgroundColor: colors.surface }}>
                  <Crest uri={o.image} name={o.name} size={32} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={2}>{o.name}</Text>
                    {o.sub ? <Text style={{ color: colors.textMuted, fontSize: font.xs }} numberOfLines={1}>{o.sub}</Text> : null}
                  </View>
                  {on && <Text style={{ color: colors.accent, fontWeight: '900' }}>✓</Text>}
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      )}

      <View style={{ flexDirection: 'row', gap: spacing.md, padding: spacing.lg, alignItems: 'center' }}>
        {kind === 'push' ? (
          <>
            <View style={{ flex: 1 }}><Button kind="secondary" label={t('onboarding.notNow')} onPress={() => void finish(false)} disabled={busy} /></View>
            <View style={{ flex: 1.4 }}><Button label={t('onboarding.enable')} onPress={() => void finish(true)} disabled={busy} /></View>
          </>
        ) : (
          <>
            <Pressable onPress={() => (step === 0 ? void finish(false) : setStep(step + 1))} accessibilityRole="button" hitSlop={10}>
              <Text style={{ color: colors.textMuted, fontWeight: '700' }}>{t('onboarding.skip')}</Text>
            </Pressable>
            <Text style={{ flex: 1, color: colors.textMuted, textAlign: 'center' }}>{picked[kind].size ? t('onboarding.selected', { n: picked[kind].size }) : ''}</Text>
            <Button label={t('onboarding.next')} onPress={() => { setFilter(''); setStep(step + 1); }} />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

function PushNote() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const s = useQuery({ queryKey: ['pushStatus'], queryFn: pushStatus });
  return s.data === 'unsupported' ? <Text style={{ color: colors.textMuted, textAlign: 'center' }}>{t('onboarding.unsupported')}</Text> : null;
}
