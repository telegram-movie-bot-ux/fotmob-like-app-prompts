import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { font, hasScore, isFinished, isLive, matchClock, spacing, type Fixture } from '@pitchside/core';
import { useTheme } from '../theme';
import { Crest } from './Crest';
import { LiveDot } from './LiveDot';
import { useSpoilers } from '../spoilers';

export function FixtureRow({ f, scoredAt, timeZone }: { f: Fixture; scoredAt?: number; timeZone: string }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const live = isLive(f.status);
  const done = isFinished(f.status);
  const clock = matchClock(f, undefined, timeZone);
  const flash = useRef(new Animated.Value(0)).current;
  const spoilers = useSpoilers();
  const covered = spoilers.hidden(f);

  useEffect(() => {
    if (!scoredAt || covered) return;
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 4500, useNativeDriver: false }).start();
  }, [scoredAt, flash, covered]);

  const homeWon = !covered && done && (f.score.home ?? 0) > (f.score.away ?? 0);
  const awayWon = !covered && done && (f.score.away ?? 0) > (f.score.home ?? 0);
  const label = covered ? t('spoiler.rowLabel', { home: f.homeTeam.name, away: f.awayTeam.name, clock })
    : hasScore(f)
    ? t('a11y.score', { home: f.homeTeam.name, hs: f.score.home, away: f.awayTeam.name, as: f.score.away, clock })
    : t('a11y.notStarted', { home: f.homeTeam.name, away: f.awayTeam.name, clock });

  const bg = flash.interpolate({ inputRange: [0, 1], outputRange: ['rgba(198,255,61,0)', 'rgba(198,255,61,0.28)'] });

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(`/match/${f.id}`)}
      style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}>
      <Animated.View style={[styles.row, { backgroundColor: bg }]}>
        <View style={styles.clock}>
          {live && <LiveDot />}
          <Text style={{ color: live ? colors.live : colors.textMuted, fontSize: font.sm, fontWeight: live ? '700' : '500' }} numberOfLines={1}>{clock}</Text>
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          {([['home', f.homeTeam, homeWon, awayWon], ['away', f.awayTeam, awayWon, homeWon]] as const).map(([side, team, won, lost]) => (
            <View key={side} style={styles.teamLine}>
              <Crest uri={team.logoUrl} name={team.name} size={18} />
              <Text numberOfLines={1} style={{ flex: 1, color: lost ? colors.textMuted : colors.text, fontSize: font.md, fontWeight: won ? '700' : '500' }}>{team.name}</Text>
              {covered ? <Text style={{ color: colors.textMuted, fontSize: font.md, minWidth: 18, textAlign: 'right' }}>•</Text> : hasScore(f) && (
                <Text style={{ color: live ? colors.live : lost ? colors.textMuted : colors.text, fontSize: font.md, fontWeight: '700', minWidth: 18, textAlign: 'right' }}>
                  {side === 'home' ? f.score.home : f.score.away}
                </Text>
              )}
            </View>
          ))}
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md, paddingHorizontal: spacing.md, gap: spacing.md },
  clock: { width: 50, flexDirection: 'row', alignItems: 'center', gap: 4 },
  teamLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
