import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing } from '@pitchside/core';
import { api } from '../src/api';
import { billingAvailable, buyPro, proPackages, restorePro } from '../src/billing';
import { useSession } from '../src/session';
import { useTheme } from '../src/theme';

/** Pitchside Pro: no ads, advanced stats, unlimited Ask Pitchside. Purchases go through the App Store or Google Play. */
export default function ProScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { user } = useSession();
  const signedIn = !!user && !user.anonymous;
  const ent = useQuery({ queryKey: ['entitlements', user?.id], queryFn: api.entitlements, enabled: !!user });
  const pkgs = useQuery({ queryKey: ['proPackages'], queryFn: proPackages, enabled: billingAvailable && signedIn });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The store confirms to RevenueCat, which tells our server; poll briefly until Pro shows up.
  const waitForPro = async () => {
    for (let i = 0; i < 10; i++) {
      const e = await api.entitlements().catch(() => null);
      if (e?.plan === 'pro') { qc.setQueryData(['entitlements', user?.id], e); return true; }
      await new Promise((r) => setTimeout(r, 1500));
    }
    return false;
  };
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg((e as Error).message || t('common.error')); } finally { setBusy(false); }
  };
  const buy = (id: string) => run(async () => {
    if ((await buyPro(id)) === 'cancelled') return;
    setMsg((await waitForPro()) ? t('pro.thanks') : t('pro.pending'));
  });

  const isPro = ent.data?.plan === 'pro';
  const perks = [t('pro.perkAds'), t('pro.perkAsk'), t('pro.perkStats'), t('pro.perkBadge')];
  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: t('pro.title') }} />
      <Text style={{ color: colors.accent, fontSize: 30, fontWeight: '900' }}>Pitchside Pro</Text>
      {perks.map((p) => <Text key={p} style={{ color: colors.text, fontSize: font.md }}>✓  {p}</Text>)}

      {isPro ? (
        <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.accent }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('pro.youArePro')}</Text>
          {ent.data?.proUntil && <Text style={{ color: colors.textMuted }}>{t('pro.until', { date: new Date(ent.data.proUntil).toLocaleDateString() })}</Text>}
          <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t('pro.manage')}</Text>
        </View>
      ) : !signedIn ? (
        <Pressable onPress={() => router.push('/auth')} accessibilityRole="button" style={{ backgroundColor: colors.primary, padding: 14, borderRadius: radius.pill, alignItems: 'center' }}>
          <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{t('pro.signInFirst')}</Text>
        </Pressable>
      ) : billingAvailable ? (
        <>
          {pkgs.data?.map((p) => (
            <Pressable key={p.id} onPress={() => buy(p.id)} disabled={busy} accessibilityRole="button" accessibilityLabel={`${p.title}, ${p.price}`}
              style={{ backgroundColor: colors.primary, padding: 14, borderRadius: radius.lg, flexDirection: 'row', justifyContent: 'space-between', opacity: busy ? 0.6 : 1 }}>
              <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{p.title}</Text>
              <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{p.price}</Text>
            </Pressable>
          ))}
          {pkgs.data?.length === 0 && <Text style={{ color: colors.textMuted }}>{t('pro.noPlans')}</Text>}
          <Pressable onPress={() => run(async () => { await restorePro(); setMsg((await waitForPro()) ? t('pro.restored') : t('pro.nothingToRestore')); })} accessibilityRole="button">
            <Text style={{ color: colors.primary, fontWeight: '700', textAlign: 'center' }}>{t('pro.restore')}</Text>
          </Pressable>
          <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t('pro.legal')}</Text>
        </>
      ) : (
        <View style={{ gap: spacing.sm }}>
          <Text style={{ color: colors.textMuted }}>{t('pro.storeOnly')}</Text>
          {__DEV__ && (
            <Pressable onPress={() => run(async () => { const e = await api.devPro(); qc.setQueryData(['entitlements', user?.id], e); setMsg(t('pro.devGranted')); })}
              accessibilityRole="button" style={{ borderWidth: 1, borderColor: colors.border, padding: 12, borderRadius: radius.pill, alignItems: 'center' }}>
              <Text style={{ color: colors.text, fontWeight: '700' }}>{t('pro.devTry')}</Text>
            </Pressable>
          )}
        </View>
      )}
      {msg && <Text style={{ color: colors.textMuted }} accessibilityLiveRegion="polite">{msg}</Text>}
    </ScrollView>
  );
}
