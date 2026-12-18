import type { WinProb } from './winprob';

/**
 * AI match insights are written only from this fact sheet, which the server
 * builds from our own database. The same facts drive a template writer, so the
 * feature works (more plainly) with no AI key configured.
 */
export type InsightKind = 'preview' | 'live' | 'report';

export interface SideFacts {
  name: string;
  form: string | null;              // e.g. "WWDLW", most recent last
  position: number | null;
  points: number | null;
  played: number | null;
  goalsFor: number | null;
  goalsAgainst: number | null;
}
export interface EventFact { minute: string; side: 'home' | 'away'; type: string; player: string | null; detail: string | null }
export interface MatchFacts {
  competition: string;
  round: string | null;
  kickoff: string;
  venue: string | null;
  status: string;
  minute: number | null;
  score: { home: number; away: number } | null;
  home: SideFacts;
  away: SideFacts;
  headToHead: { meetings: number; homeWins: number; draws: number; awayWins: number } | null;
  events: EventFact[];
  stats: { label: string; home: number; away: number }[];
  winProbability: WinProb;
  /** Biggest swing in home win probability during the match, in points (0-100). */
  biggestSwing: { minute: number; change: number } | null;
  playerOfTheMatch: { name: string; side: 'home' | 'away'; rating: number } | null;
  topRated: { name: string; side: 'home' | 'away'; rating: number }[];
}

export interface Insight { kind: InsightKind; lang: string; text: string; source: 'ai' | 'template'; generatedAt: string }

export const insightKindFor = (status: string): InsightKind =>
  ['SCHEDULED', 'TBD', 'POSTPONED'].includes(status) ? 'preview' : ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'].includes(status) ? 'report' : 'live';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const ord = (n: number, lang: string) => (lang === 'es' ? `${n}.º` : `${n}${[, 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`);
const formWords = (form: string | null, lang: string) => {
  if (!form) return null;
  const w = [...form].filter((c) => c === 'W').length, d = [...form].filter((c) => c === 'D').length, l = [...form].filter((c) => c === 'L').length;
  return lang === 'es' ? `${w} victorias, ${d} empates y ${l} derrotas en sus últimos ${form.length}` : `${w} wins, ${d} draws and ${l} defeats in their last ${form.length}`;
};

/** Plain, factual text from the fact sheet. Used when no AI provider is configured or the AI call fails. */
export function templateInsight(kind: InsightKind, f: MatchFacts, lang = 'en'): string {
  const es = lang === 'es';
  const h = f.home.name, a = f.away.name, p = f.winProbability;
  const lines: string[] = [];
  if (kind === 'preview') {
    lines.push(es ? `${h} recibe a ${a} en ${f.competition}${f.round ? ` (${f.round})` : ''}.` : `${h} host ${a} in the ${f.competition}${f.round ? ` (${f.round})` : ''}.`);
    for (const s of [f.home, f.away]) {
      const bits = [s.position ? (es ? `${ord(s.position, lang)} con ${s.points} puntos` : `${ord(s.position, lang)} on ${s.points} points`) : null, formWords(s.form, lang)].filter(Boolean);
      if (bits.length) lines.push(`${s.name}: ${bits.join('; ')}.`);
    }
    if (f.headToHead?.meetings) lines.push(es
      ? `Historial: ${f.headToHead.homeWins} victorias de ${h}, ${f.headToHead.draws} empates y ${f.headToHead.awayWins} de ${a} en ${f.headToHead.meetings} partidos.`
      : `Head to head: ${h} ${f.headToHead.homeWins} wins, ${f.headToHead.draws} draws, ${a} ${f.headToHead.awayWins} wins in ${f.headToHead.meetings} meetings.`);
    lines.push(es ? `Nuestro modelo: ${h} ${pct(p.home)}, empate ${pct(p.draw)}, ${a} ${pct(p.away)}.` : `Our model: ${h} ${pct(p.home)}, draw ${pct(p.draw)}, ${a} ${pct(p.away)}.`);
    return lines.join(' ');
  }
  const sc = f.score ?? { home: 0, away: 0 };
  const goals = f.events.filter((e) => /GOAL/.test(e.type) && e.type !== 'PENALTY_MISSED');
  const scorers = goals.map((g) => `${g.player ?? '?'} ${g.minute}'${g.type === 'PENALTY_GOAL' ? ' (pen)' : g.type === 'OWN_GOAL' ? ' (og)' : ''}`);
  const reds = f.events.filter((e) => e.type === 'RED_CARD' || e.type === 'SECOND_YELLOW');
  if (kind === 'live') {
    lines.push(es ? `${f.minute ?? 0}': ${h} ${sc.home}-${sc.away} ${a}.` : `${f.minute ?? 0}': ${h} ${sc.home}-${sc.away} ${a}.`);
  } else {
    const verdict = sc.home > sc.away ? (es ? `${h} gana a ${a}` : `${h} beat ${a}`) : sc.home < sc.away ? (es ? `${a} gana en casa de ${h}` : `${a} win at ${h}`) : (es ? `${h} y ${a} empatan` : `${h} and ${a} draw`);
    lines.push(`${verdict} ${sc.home}-${sc.away}${es ? ` en ${f.competition}` : ` in the ${f.competition}`}.`);
  }
  if (scorers.length) lines.push(`${es ? 'Goles' : 'Goals'}: ${scorers.join(', ')}.`);
  if (reds.length) lines.push(`${es ? 'Expulsados' : 'Sent off'}: ${reds.map((r) => `${r.player ?? '?'} ${r.minute}'`).join(', ')}.`);
  const poss = f.stats.find((s) => /possession|posesi/i.test(s.label)), shots = f.stats.find((s) => /^shots$|total shots|tiros/i.test(s.label));
  if (poss || shots) lines.push([poss && `${es ? 'Posesión' : 'Possession'} ${poss.home}%-${poss.away}%`, shots && `${es ? 'tiros' : 'shots'} ${shots.home}-${shots.away}`].filter(Boolean).join(', ') + '.');
  if (kind === 'live') lines.push(es ? `Probabilidad ahora: ${h} ${pct(p.home)}, empate ${pct(p.draw)}, ${a} ${pct(p.away)}.` : `Win probability now: ${h} ${pct(p.home)}, draw ${pct(p.draw)}, ${a} ${pct(p.away)}.`);
  if (kind === 'report' && f.biggestSwing && Math.abs(f.biggestSwing.change) >= 15) lines.push(es ? `El momento clave llegó en el minuto ${f.biggestSwing.minute}.` : `The turning point came in the ${f.biggestSwing.minute}th minute.`);
  if (kind === 'report' && f.playerOfTheMatch) lines.push(es ? `Jugador del partido: ${f.playerOfTheMatch.name} (${f.playerOfTheMatch.rating.toFixed(1)}).` : `Player of the Match: ${f.playerOfTheMatch.name} (${f.playerOfTheMatch.rating.toFixed(1)}).`);
  return lines.join(' ');
}
