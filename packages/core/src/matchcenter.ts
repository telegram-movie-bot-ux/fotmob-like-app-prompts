import type { Fixture, Lineup, LineupPlayer, MatchEvent, StatKey, TeamMatchStat, Venue } from './domain';
import { isFinished } from './domain';

/* ---------- Pitch layout ---------- */

export interface PitchSpot { player: LineupPlayer; x: number; y: number }

/**
 * Places a team's starters on a vertical pitch. x and y are 0..1, with y=1 at
 * the team's own goal line. `side: 'top'` mirrors it for the away team, so
 * both teams fit on one pitch facing each other.
 * Uses the provider grid ("row:col", row 1 = goalkeeper); falls back to the
 * formation string, then to positions.
 */
export function pitchLayout(lineup: Lineup, side: 'bottom' | 'top' = 'bottom'): PitchSpot[] {
  const starters = lineup.players.filter((p) => p.isStarter);
  const rows = new Map<number, { p: LineupPlayer; col: number }[]>();
  const add = (row: number, p: LineupPlayer, col: number) => { if (!rows.has(row)) rows.set(row, []); rows.get(row)!.push({ p, col }); };

  const gridOk = starters.length > 0 && starters.every((p) => p.grid && /^\d+:\d+$/.test(p.grid));
  if (gridOk) {
    for (const p of starters) { const [r, c] = p.grid!.split(':').map(Number); add(r, p, c); }
  } else {
    const shape = (lineup.formation ?? '').split('-').map(Number).filter((n) => n > 0);
    const outfield = starters.filter((p) => p.position !== 'GK');
    const gk = starters.find((p) => p.position === 'GK') ?? starters[0];
    if (gk) add(1, gk, 1);
    const order = { DF: 0, MF: 1, FW: 2 } as Record<string, number>;
    const rest = outfield.filter((p) => p !== gk).sort((a, b) => (order[a.position ?? 'MF'] ?? 1) - (order[b.position ?? 'MF'] ?? 1));
    const counts = shape.length && shape.reduce((a, b) => a + b, 0) === rest.length ? shape : [rest.length];
    let i = 0;
    counts.forEach((n, ri) => { for (let k = 0; k < n; k++) add(ri + 2, rest[i++], k + 1); });
  }

  const rowNums = [...rows.keys()].sort((a, b) => a - b);
  const maxRow = rowNums.length;
  const spots: PitchSpot[] = [];
  rowNums.forEach((r, ri) => {
    const line = rows.get(r)!.sort((a, b) => a.col - b.col);
    line.forEach(({ p }, ci) => {
      // Own half only: goalkeeper near the goal line, forwards near halfway.
      const yOwn = 0.94 - (ri / Math.max(1, maxRow - 1)) * 0.38;
      // API-Football numbers columns from the team's right, so mirror for the bottom team.
      const xRaw = (ci + 1) / (line.length + 1);
      const x = side === 'bottom' ? 1 - xRaw : xRaw;
      spots.push({ player: p, x, y: side === 'bottom' ? yOwn : 1 - yOwn });
    });
  });
  return spots;
}

/* ---------- Ratings ---------- */

export type RatingBand = 'great' | 'good' | 'ok' | 'poor';
export function ratingBand(r: number): RatingBand {
  if (r >= 8) return 'great';
  if (r >= 7) return 'good';
  if (r >= 6) return 'ok';
  return 'poor';
}

/** Highest-rated player across both lineups, once the match is over. */
export function playerOfTheMatch(f: Pick<Fixture, 'status'>, lineups: Lineup[]): { player: LineupPlayer; teamId: string } | null {
  if (!isFinished(f.status)) return null;
  let best: { player: LineupPlayer; teamId: string } | null = null;
  for (const l of lineups) for (const p of l.players) {
    if (p.rating == null) continue;
    if (!best || p.rating > (best.player.rating ?? 0)) best = { player: p, teamId: l.teamId };
  }
  return best;
}

/** Per-player match facts derived from events (for the pitch badges). */
export function playerMatchFacts(events: MatchEvent[]) {
  const facts = new Map<string, { goals: number; ownGoals: number; assists: number; yellow: boolean; red: boolean; subOff: number | null; subOn: number | null }>();
  const get = (id: string) => { if (!facts.has(id)) facts.set(id, { goals: 0, ownGoals: 0, assists: 0, yellow: false, red: false, subOff: null, subOn: null }); return facts.get(id)!; };
  for (const e of events) {
    if (e.type === 'GOAL' || e.type === 'PENALTY_GOAL') { if (e.playerId) get(e.playerId).goals++; if (e.relatedPlayerId && e.type === 'GOAL') get(e.relatedPlayerId).assists++; }
    if (e.type === 'OWN_GOAL' && e.playerId) get(e.playerId).ownGoals++;
    if (e.type === 'YELLOW_CARD' && e.playerId) get(e.playerId).yellow = true;
    if ((e.type === 'RED_CARD' || e.type === 'SECOND_YELLOW') && e.playerId) get(e.playerId).red = true;
    if (e.type === 'SUBSTITUTION') { if (e.playerId) get(e.playerId).subOff = e.minute; if (e.relatedPlayerId) get(e.relatedPlayerId).subOn = e.minute; }
  }
  return facts;
}

/* ---------- Stats ---------- */

export interface StatRowDef { key: StatKey; label: string; percent?: boolean; xg?: boolean }

/** Display order for the stats comparison. Labels are i18n keys under `stats.`. */
export const STAT_ROWS: StatRowDef[] = [
  { key: 'possession', label: 'possession', percent: true },
  { key: 'expected_goals', label: 'expected_goals', xg: true },
  { key: 'shots_total', label: 'shots_total' },
  { key: 'shots_on_target', label: 'shots_on_target' },
  { key: 'shots_off_target', label: 'shots_off_target' },
  { key: 'shots_blocked', label: 'shots_blocked' },
  { key: 'shots_inside_box', label: 'shots_inside_box' },
  { key: 'big_chances', label: 'big_chances' },
  { key: 'corners', label: 'corners' },
  { key: 'passes_total', label: 'passes_total' },
  { key: 'passes_accurate', label: 'passes_accurate' },
  { key: 'pass_accuracy', label: 'pass_accuracy', percent: true },
  { key: 'tackles', label: 'tackles' },
  { key: 'duels_won', label: 'duels_won' },
  { key: 'saves', label: 'saves' },
  { key: 'fouls', label: 'fouls' },
  { key: 'offsides', label: 'offsides' },
  { key: 'yellow_cards', label: 'yellow_cards' },
  { key: 'red_cards', label: 'red_cards' },
];

export interface StatComparison { def: StatRowDef; home: number; away: number; homeShare: number }

/** Rows that at least one team has, in display order. Hides xG rows unless enabled. */
export function compareStats(stats: TeamMatchStat[], homeId: string, awayId: string, opts: { xg: boolean }): StatComparison[] {
  const h = stats.find((s) => s.teamId === homeId)?.stats ?? {};
  const a = stats.find((s) => s.teamId === awayId)?.stats ?? {};
  return STAT_ROWS.filter((d) => (opts.xg || !d.xg) && (h[d.key] != null || a[d.key] != null)).map((def) => {
    const home = h[def.key] ?? 0, away = a[def.key] ?? 0;
    const total = home + away;
    return { def, home, away, homeShare: total === 0 ? 0.5 : home / total };
  });
}

/* ---------- Form & head-to-head ---------- */

export type FormResult = 'W' | 'D' | 'L';
export interface FormEntry { fixtureId: string; kickoff: string; result: FormResult; opponent: string; opponentId: string; wasHome: boolean; goalsFor: number; goalsAgainst: number }

export function resultFor(teamId: string, f: Fixture): FormResult | null {
  if (!isFinished(f.status) || f.score.home == null || f.score.away == null) return null;
  const home = f.homeTeam.id === teamId;
  if (!home && f.awayTeam.id !== teamId) return null;
  let gf = home ? f.score.home : f.score.away, ga = home ? f.score.away : f.score.home;
  if (gf === ga && f.penaltyScore.home != null && f.penaltyScore.away != null) { gf = home ? f.penaltyScore.home : f.penaltyScore.away; ga = home ? f.penaltyScore.away : f.penaltyScore.home; }
  return gf > ga ? 'W' : gf < ga ? 'L' : 'D';
}

/** Last `n` finished results for a team, most recent first. */
export function teamForm(teamId: string, fixtures: Fixture[], n = 5, beforeIso?: string): FormEntry[] {
  return fixtures
    .filter((f) => (!beforeIso || f.kickoff < beforeIso) && resultFor(teamId, f))
    .sort((a, b) => b.kickoff.localeCompare(a.kickoff))
    .slice(0, n)
    .map((f) => {
      const wasHome = f.homeTeam.id === teamId;
      const opp = wasHome ? f.awayTeam : f.homeTeam;
      return { fixtureId: f.id, kickoff: f.kickoff, result: resultFor(teamId, f)!, opponent: opp.name, opponentId: opp.id, wasHome,
        goalsFor: (wasHome ? f.score.home : f.score.away) ?? 0, goalsAgainst: (wasHome ? f.score.away : f.score.home) ?? 0 };
    });
}

export interface HeadToHead { fixtures: Fixture[]; homeWins: number; draws: number; awayWins: number }

/** Summary of past meetings, from the perspective of this match's home team. */
export function headToHead(homeId: string, awayId: string, fixtures: Fixture[], beforeIso?: string, n = 10): HeadToHead {
  const meetings = fixtures
    .filter((f) => (!beforeIso || f.kickoff < beforeIso) && isFinished(f.status) &&
      ((f.homeTeam.id === homeId && f.awayTeam.id === awayId) || (f.homeTeam.id === awayId && f.awayTeam.id === homeId)))
    .sort((a, b) => b.kickoff.localeCompare(a.kickoff))
    .slice(0, n);
  let homeWins = 0, draws = 0, awayWins = 0;
  for (const f of meetings) { const r = resultFor(homeId, f); if (r === 'W') homeWins++; else if (r === 'L') awayWins++; else if (r === 'D') draws++; }
  return { fixtures: meetings, homeWins, draws, awayWins };
}

/* ---------- API shapes for the Match Center ---------- */

export interface MatchCenterExtras {
  venue: Venue | null;
  playerOfTheMatch: { player: LineupPlayer; teamId: string } | null;
}

export interface MatchPreview {
  h2h: HeadToHead;
  form: { home: FormEntry[]; away: FormEntry[] };
}
