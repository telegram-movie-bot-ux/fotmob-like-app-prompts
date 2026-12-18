import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Share, Text, View, type LayoutChangeEvent } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { font, radius, recapSvg, spacing } from '@pitchside/core';
import { api } from '../src/api';
import { API_URL } from '../src/config';
import { Card } from '../src/components/match/Card';
import { Skeleton } from '../src/components/Skeleton';
import { useSession } from '../src/session';
import { useTheme } from '../src/theme';

/** Your season: matches followed live, prediction accuracy, fantasy and a recap card to share. */
export default function StatsScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { user } = useSession();
  const signedIn = !!user && !user.anonymous;
  const q = useQuery({ queryKey: ['mystats', user?.id], queryFn: api.myStats, enabled: signedIn });
  const [w, setW] = useState(0);
  const qc = useQueryClient();
  const s = q.data;

  if (!signedIn) return (
    <View style={{ padding: spacing.lg, gap: spacing.md }}>
      <Stack.Screen options={{ title: t('mystats.title') }} />
      <Text style={{ color: colors.textMuted }}>{t('mystats.signIn')}</Text>
      <Pressable onPress={() => router.push('/auth')} accessibilityRole="button" style={{ backgroundColor: colors.primary, padding: 12, borderRadius: radius.pill, alignItems: 'center' }}>
        <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{t('play.signIn')}</Text>
      </Pressable>
    </View>
  );

  const tiles: [string, string][] = s ? [
    [String(s.matchesWatched), t('mystats.watched')], [String(s.goalsWatched), t('mystats.goals')],
    [`${Math.round(s.predictions.accuracy * 100)}%`, t('mystats.accuracy')], [String(s.predictions.points), t('mystats.predPoints')],
    [String(s.fantasy.points), t('mystats.fantasy')], [String(s.fanRatings), t('mystats.ratings')],
  ] : [];

  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: t('mystats.title') }} />
      {!s ? <Skeleton style={{ height: 300, borderRadius: 16 }} /> : (
        <>
          <Text style={{ color: colors.textMuted }}>{t('mystats.season', { season: s.season })}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {tiles.map(([v, l]) => (
              <View key={l} style={{ width: '31%', flexGrow: 1, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border }} accessible accessibilityLabel={`${l}: ${v}`}>
                <Text style={{ color: colors.accent, fontSize: 26, fontWeight: '900' }}>{v}</Text>
                <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{l}</Text>
              </View>
            ))}
          </View>
          <Card title={t('mystats.recap')}>
            <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} accessible accessibilityLabel={t('mystats.recapA11y')}>
              {w > 0 && <SvgXml xml={recapSvg(s)} width={w} height={w * 1350 / 1080} />}
            </View>
            <Pressable onPress={() => Share.share({ message: t('mystats.shareText', { url: `${API_URL}${s.recapPath}` }), url: `${API_URL}${s.recapPath}` })}
              accessibilityRole="button" style={{ backgroundColor: colors.primary, padding: 12, borderRadius: radius.pill, alignItems: 'center' }}>
              <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>{t('mystats.share')}</Text>
            </Pressable>
            <Text style={{ color: colors.textMuted, fontSize: font.xs }}>{t('mystats.shareNote')}</Text>
            <Pressable onPress={async () => { await api.rotateRecap().catch(() => null); void qc.invalidateQueries({ queryKey: ['mystats'] }); }} accessibilityRole="button">
              <Text style={{ color: colors.primary, fontWeight: '700' }}>{t('mystats.resetLink')}</Text>
            </Pressable>
          </Card>
        </>
      )}
    </ScrollView>
  );
}
