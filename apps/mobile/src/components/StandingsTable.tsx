import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { font, spacing, type StandingRow, type TableLine } from '@pitchside/core';
import { useTheme } from '../theme';
import { Crest } from './Crest';

const FORM_BG = { W: '#2FB36B', D: '#8A9690', L: '#FF4D4F' } as Record<string, string>;

/** Full table. `lines` (home/away view) replaces the standings rows when given. */
export function StandingsTable({ rows, lines, highlight = [] }: { rows: StandingRow[]; lines?: TableLine[]; highlight?: string[] }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const hl = new Set(highlight);
  const zone = (z: string | null) => (!z ? 'transparent' : /relegat/i.test(z) ? colors.danger : /qualif|play/i.test(z) ? '#4DABF7' : colors.live);
  const cell = { width: 28, textAlign: 'right' as const, color: colors.textMuted, fontSize: font.sm };
  const data = lines
    ? lines.map((l, i) => ({ key: l.team.id, rank: i + 1, team: l.team, p: l.played, w: l.won, d: l.drawn, l: l.lost, gd: l.goalsFor - l.goalsAgainst, pts: l.points, form: null as string | null, zone: null as string | null }))
    : rows.map((r) => ({ key: `${r.group}-${r.team.id}`, rank: r.rank, team: r.team, p: r.played, w: r.won, d: r.drawn, l: r.lost, gd: r.goalDiff, pts: r.points, form: r.form, zone: r.zone }));
  return (
    <View>
      <View style={{ flexDirection: 'row', paddingVertical: 6 }}>
        <Text style={{ ...cell, width: 26, textAlign: 'left' }}>#</Text>
        <Text style={{ flex: 1, color: colors.textMuted, fontSize: font.sm }}>{t('table.team')}</Text>
        {[t('table.p'), t('league.w'), t('league.d'), t('league.l'), t('table.gd'), t('table.pts')].map((h) => <Text key={h} style={cell}>{h}</Text>)}
      </View>
      {data.map((r) => (
        <Pressable key={r.key} onPress={() => router.push(`/team/${r.team.id}`)} accessibilityRole="link" accessibilityLabel={`${r.rank}, ${r.team.name}, ${r.pts} points${r.zone ? `, ${r.zone}` : ''}`}
          style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingLeft: 4, borderLeftWidth: 3, borderLeftColor: zone(r.zone), backgroundColor: hl.has(r.team.id) ? colors.surfaceAlt : 'transparent', borderRadius: 4 }}>
          <Text style={{ width: 22, color: colors.text, fontWeight: '700', fontSize: font.sm }}>{r.rank}</Text>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Crest uri={r.team.logoUrl} name={r.team.name} size={16} />
            <Text numberOfLines={1} style={{ color: colors.text, fontWeight: hl.has(r.team.id) ? '800' : '500', flexShrink: 1 }}>{r.team.shortName}</Text>
            {r.form && <View style={{ flexDirection: 'row', gap: 2, marginLeft: 'auto', marginRight: 4 }}>{r.form.slice(-5).split('').map((c, i) => <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: FORM_BG[c] ?? colors.border }} />)}</View>}
          </View>
          <Text style={cell}>{r.p}</Text><Text style={cell}>{r.w}</Text><Text style={cell}>{r.d}</Text><Text style={cell}>{r.l}</Text>
          <Text style={cell}>{r.gd > 0 ? `+${r.gd}` : r.gd}</Text>
          <Text style={{ ...cell, color: colors.text, fontWeight: '800' }}>{r.pts}</Text>
        </Pressable>
      ))}
    </View>
  );
}
