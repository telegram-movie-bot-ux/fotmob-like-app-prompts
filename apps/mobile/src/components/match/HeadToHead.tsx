import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { font, radius, spacing, type Fixture, type FormEntry, type MatchPreview } from '@pitchside/core';
import { useTheme } from '../../theme';
import { Crest } from '../Crest';
import { Card } from './Card';
import { Skeleton } from '../Skeleton';

const RESULT_BG = { W: '#2FB36B', D: '#8A9690', L: '#FF4D4F' } as const;

function FormPill({ e }: { e: FormEntry }) {
  return (
    <Pressable onPress={() => router.push(`/match/${e.fixtureId}`)} accessibilityLabel={`${e.result === 'W' ? 'Won' : e.result === 'L' ? 'Lost' : 'Drew'} ${e.goalsFor}-${e.goalsAgainst} ${e.wasHome ? 'at home to' : 'away at'} ${e.opponent}`}
      style={{ alignItems: 'center', gap: 3 }}>
      <View style={{ backgroundColor: RESULT_BG[e.result], borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 3, minWidth: 40, alignItems: 'center' }}>
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: font.sm }}>{e.goalsFor}-{e.goalsAgainst}</Text>
      </View>
      <Crest uri={null} name={e.opponent} size={18} />
    </Pressable>
  );
}

export function HeadToHead({ fixture: f, preview, loading }: { fixture: Fixture; preview: MatchPreview | undefined; loading: boolean }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  if (loading || !preview) return <View style={{ gap: 12 }}><Skeleton style={{ height: 110 }} /><Skeleton style={{ height: 200 }} /></View>;
  const { h2h, form } = preview;
  const total = h2h.homeWins + h2h.draws + h2h.awayWins;

  return (
    <View style={{ gap: spacing.md }}>
      <Card title={t('match.form')}>
        {([[f.homeTeam, form.home], [f.awayTeam, form.away]] as const).map(([team, entries]) => (
          <View key={team.id} style={{ gap: 6, paddingVertical: 4 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{team.name}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {entries.length ? entries.map((e) => <FormPill key={e.fixtureId} e={e} />) : <Text style={{ color: colors.textMuted }}>–</Text>}
            </View>
          </View>
        ))}
      </Card>

      <Card title={t('match.h2hTitle')}>
        {total === 0 ? <Text style={{ color: colors.textMuted }}>{t('match.noH2h')}</Text> : (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              {[[h2h.homeWins, `${f.homeTeam.shortName} ${t('match.wins').toLowerCase()}`], [h2h.draws, t('match.draws')], [h2h.awayWins, `${f.awayTeam.shortName} ${t('match.wins').toLowerCase()}`]].map(([n, l], i) => (
                <View key={i} style={{ alignItems: 'center', flex: 1 }}>
                  <Text style={{ color: colors.text, fontSize: font.xxl, fontWeight: '800' }}>{n}</Text>
                  <Text style={{ color: colors.textMuted, fontSize: font.xs, textAlign: 'center' }}>{l}</Text>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', marginVertical: 4 }}>
              <View style={{ flex: h2h.homeWins, backgroundColor: colors.primary }} />
              <View style={{ flex: h2h.draws, backgroundColor: colors.textMuted }} />
              <View style={{ flex: h2h.awayWins, backgroundColor: '#4DABF7' }} />
            </View>
            {h2h.fixtures.map((m) => (
              <Pressable key={m.id} onPress={() => router.push(`/match/${m.id}`)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border, gap: spacing.sm }}>
                <Text style={{ color: colors.textMuted, fontSize: font.xs, width: 70 }}>{new Date(m.kickoff).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' })}</Text>
                <Text style={{ flex: 1, color: colors.text, textAlign: 'right' }} numberOfLines={1}>{m.homeTeam.name}</Text>
                <Text style={{ color: colors.text, fontWeight: '800', width: 44, textAlign: 'center' }}>{m.score.home}-{m.score.away}</Text>
                <Text style={{ flex: 1, color: colors.text }} numberOfLines={1}>{m.awayTeam.name}</Text>
              </Pressable>
            ))}
          </>
        )}
      </Card>
    </View>
  );
}
