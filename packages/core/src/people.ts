import type { Competition, Fixture, Lineup, LineupPlayer, Player, Position, Team } from './domain';

/* ---------- Records providers return ---------- */

export interface SquadEntry { player: Player; number: number | null; position: Position | null }

/** One player's numbers for one team in one competition-season. */
export interface PlayerSeasonStats {
  player: Player;
  team: Team;
  competition: Competition;
  season: number;
  position: Position | null;
  appearances: number;
  starts: number;
  minutes: number;
  goals: number;
  assists: number;
  rating: number | null;
  shots: number;
  shotsOnTarget: number;
  keyPasses: number;
  passes: number;
  passAccuracy: number | null; // %
  tackles: number;
  interceptions: number;
  duels: number;
  duelsWon: number;
  dribbles: number;
  dribblesWon: number;
  yellow: number;
  red: number;
  saves: number;
  conceded: number;
  cleanSheets: number | null;
}

export interface TransferRecord { id: string; player: Player; date: string; from: Team | null; to: Team | null; type: string | null }
export interface InjuryRecord { id: string; player: Player; team: Team; date: string | null; type: string; reason: string | null }
export interface TrophyRecord { league: string; country: string | null; season: string; place: string }

export interface TeamProfile { team: Team; founded: number | null; venue: { id: string; name: string; city: string | null; capacity: number | null; imageUrl: string | null } | null; coach: string | null; squad: SquadEntry[] }

/* ---------- Per-90 and percentiles ---------- */

export type MetricKey =
  | 'goals90' | 'assists90' | 'shots90' | 'shotsOnTarget90' | 'keyPasses90' | 'dribbles90' | 'tackles90' | 'interceptions90'
  | 'duelWinPct' | 'passAccuracy' | 'passes90' | 'saves90' | 'conceded90' | 'rating' | 'goalContrib90';

export interface MetricDef { key: MetricKey; label: string; lowerIsBetter?: boolean; percent?: boolean }

export const METRICS: Record<MetricKey, MetricDef> = {
  goals90: { key: 'goals90', label: 'Goals per 90' },
  assists90: { key: 'assists90', label: 'Assists per 90' },
  goalContrib90: { key: 'goalContrib90', label: 'Goals + assists per 90' },
  shots90: { key: 'shots90', label: 'Shots per 90' },
  shotsOnTarget90: { key: 'shotsOnTarget90', label: 'Shots on target per 90' },
  keyPasses90: { key: 'keyPasses90', label: 'Key passes per 90' },
  dribbles90: { key: 'dribbles90', label: 'Successful dribbles per 90' },
  tackles90: { key: 'tackles90', label: 'Tackles per 90' },
  interceptions90: { key: 'interceptions90', label: 'Interceptions per 90' },
  duelWinPct: { key: 'duelWinPct', label: 'Duels won', percent: true },
  passAccuracy: { key: 'passAccuracy', label: 'Pass accuracy', percent: true },
  passes90: { key: 'passes90', label: 'Passes per 90' },
  saves90: { key: 'saves90', label: 'Saves per 90' },
  conceded90: { key: 'conceded90', label: 'Goals conceded per 90', lowerIsBetter: true },
  rating: { key: 'rating', label: 'Average rating' },
};

/** Radar axes per position, chosen to show what matters for the role. */
export const RADAR_METRICS: Record<Position, MetricKey[]> = {
  FW: ['goals90', 'shots90', 'shotsOnTarget90', 'assists90', 'keyPasses90', 'dribbles90', 'rating'],
  MF: ['goalContrib90', 'keyPasses90', 'passes90', 'passAccuracy', 'dribbles90', 'tackles90', 'rating'],
  DF: ['tackles90', 'interceptions90', 'duelWinPct', 'passAccuracy', 'passes90', 'goalContrib90', 'rating'],
  GK: ['saves90', 'conceded90', 'passAccuracy', 'passes90', 'rating'],
};

/** Players need this many minutes to be ranked (and to rank others). */
export const MIN_MINUTES = 450;

export function metricValue(s: PlayerSeasonStats, key: MetricKey): number | null {
  const per90 = (n: number) => (s.minutes > 0 ? (n / s.minutes) * 90 : null);
  switch (key) {
    case 'goals90': return per90(s.goals);
    case 'assists90': return per90(s.assists);
    case 'goalContrib90': return per90(s.goals + s.assists);
    case 'shots90': return per90(s.shots);
    case 'shotsOnTarget90': return per90(s.shotsOnTarget);
    case 'keyPasses90': return per90(s.keyPasses);
    case 'dribbles90': return per90(s.dribblesWon);
    case 'tackles90': return per90(s.tackles);
    case 'interceptions90': return per90(s.interceptions);
    case 'duelWinPct': return s.duels > 0 ? (s.duelsWon / s.duels) * 100 : null;
    case 'passAccuracy': return s.passAccuracy;
    case 'passes90': return per90(s.passes);
    case 'saves90': return per90(s.saves);
    case 'conceded90': return per90(s.conceded);
    case 'rating': return s.rating;
  }
}

/**
 * Share of peers (same position, enough minutes) this player is at least as
 * good as, 0–100. Null when there's no value or fewer than 5 peers.
 */
export function percentile(target: PlayerSeasonStats, peers: PlayerSeasonStats[], key: MetricKey): number | null {
  const v = metricValue(target, key);
  if (v == null) return null;
  const pool = peers.filter((p) => p.position === target.position && p.minutes >= MIN_MINUTES).map((p) => metricValue(p, key)).filter((x): x is number => x != null);
  if (pool.length < 5) return null;
  const lower = !!METRICS[key].lowerIsBetter;
  const beaten = pool.filter((x) => (lower ? x >= v : x <= v)).length;
  return Math.round((beaten / pool.length) * 100);
}

export interface MetricRow { def: MetricDef; value: number | null; percentile: number | null }

export function profileMetrics(target: PlayerSeasonStats, peers: PlayerSeasonStats[]): MetricRow[] {
  const keys = RADAR_METRICS[target.position ?? 'MF'];
  return keys.map((k) => ({ def: METRICS[k], value: metricValue(target, k), percentile: percentile(target, peers, k) }));
}

/** Adds up a player's rows (e.g. several competitions) into one season total. */
export function sumSeasons(rows: PlayerSeasonStats[]): PlayerSeasonStats | null {
  if (!rows.length) return null;
  const base = { ...rows[0] };
  const nums = ['appearances', 'starts', 'minutes', 'goals', 'assists', 'shots', 'shotsOnTarget', 'keyPasses', 'passes', 'tackles', 'interceptions', 'duels', 'duelsWon', 'dribbles', 'dribblesWon', 'yellow', 'red', 'saves', 'conceded'] as const;
  for (const k of nums) (base as any)[k] = rows.reduce((a, r) => a + (r[k] ?? 0), 0);
  const rated = rows.filter((r) => r.rating != null && r.minutes > 0);
  const mins = rated.reduce((a, r) => a + r.minutes, 0);
  base.rating = mins ? Math.round((rated.reduce((a, r) => a + r.rating! * r.minutes, 0) / mins) * 100) / 100 : null;
  const pa = rows.filter((r) => r.passAccuracy != null && r.passes > 0);
  const passes = pa.reduce((a, r) => a + r.passes, 0);
  base.passAccuracy = passes ? Math.round(pa.reduce((a, r) => a + r.passAccuracy! * r.passes, 0) / passes) : null;
  base.cleanSheets = rows.some((r) => r.cleanSheets != null) ? rows.reduce((a, r) => a + (r.cleanSheets ?? 0), 0) : null;
  return base;
}

/* ---------- Leaders ---------- */

export type LeaderKey = 'goals' | 'assists' | 'rating' | 'goalContrib' | 'yellow' | 'cleanSheets';

export function leaders(rows: PlayerSeasonStats[], key: LeaderKey, n = 10): { stats: PlayerSeasonStats; value: number }[] {
  const val = (r: PlayerSeasonStats): number | null => {
    switch (key) {
      case 'goals': return r.goals;
      case 'assists': return r.assists;
      case 'goalContrib': return r.goals + r.assists;
      case 'yellow': return r.yellow;
      case 'cleanSheets': return r.position === 'GK' ? r.cleanSheets : null;
      case 'rating': return r.minutes >= MIN_MINUTES ? r.rating : null;
    }
  };
  return rows
    .map((stats) => ({ stats, value: val(stats) }))
    .filter((x): x is { stats: PlayerSeasonStats; value: number } => x.value != null && x.value > 0)
    .sort((a, b) => b.value - a.value || a.stats.minutes - b.stats.minutes)
    .slice(0, n);
}

/* ---------- Team of the Week ---------- */

export interface TeamOfTheWeekEntry { player: LineupPlayer; teamId: string; fixtureId: string; x: number; y: number }

/**
 * Best-rated starters in a 4-3-3 from the given lineups (e.g. one matchday).
 * Each player counts once (their best rating). x/y place them on a pitch.
 */
export function teamOfTheWeek(lineups: Lineup[]): TeamOfTheWeekEntry[] {
  const best = new Map<string, { player: LineupPlayer; teamId: string; fixtureId: string }>();
  for (const l of lineups) for (const p of l.players) {
    if (!p.isStarter || p.rating == null || !p.position) continue;
    const cur = best.get(p.playerId);
    if (!cur || (cur.player.rating ?? 0) < p.rating) best.set(p.playerId, { player: p, teamId: l.teamId, fixtureId: l.fixtureId });
  }
  const pick = (pos: Position, n: number) => [...best.values()].filter((b) => b.player.position === pos).sort((a, b) => b.player.rating! - a.player.rating!).slice(0, n);
  const rows: [Position, number, number][] = [['FW', 3, 0.2], ['MF', 3, 0.45], ['DF', 4, 0.7], ['GK', 1, 0.92]];
  const out: TeamOfTheWeekEntry[] = [];
  for (const [pos, n, y] of rows) {
    const chosen = pick(pos, n);
    chosen.forEach((c, i) => out.push({ ...c, x: (i + 1) / (chosen.length + 1), y }));
  }
  return out;
}

/* ---------- Tables from fixtures ---------- */

export interface TableLine { team: Team; played: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; points: number }

/** Home-only or away-only table computed from finished fixtures. */
export function venueTable(fixtures: Fixture[], venue: 'home' | 'away'): TableLine[] {
  const t = new Map<string, TableLine>();
  for (const f of fixtures) {
    if (!['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'].includes(f.status) || f.score.home == null || f.score.away == null) continue;
    const team = venue === 'home' ? f.homeTeam : f.awayTeam;
    const gf = venue === 'home' ? f.score.home : f.score.away, ga = venue === 'home' ? f.score.away : f.score.home;
    const l = t.get(team.id) ?? { team, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0 };
    l.played++; l.goalsFor += gf; l.goalsAgainst += ga;
    if (gf > ga) { l.won++; l.points += 3; } else if (gf === ga) { l.drawn++; l.points++; } else l.lost++;
    t.set(team.id, l);
  }
  return [...t.values()].sort((a, b) => b.points - a.points || (b.goalsFor - b.goalsAgainst) - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor || a.team.name.localeCompare(b.team.name));
}

/* ---------- Search ---------- */

export type SearchKind = 'team' | 'player' | 'competition' | 'coach';
export interface SearchHit { kind: SearchKind; id: string; name: string; subtitle: string | null; imageUrl: string | null; score: number }

/** Lowercase, strip accents, collapse spaces: "Atlético" -> "atletico". */
export function normalizeName(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/* ---------- Age ---------- */

export function ageOn(birthDate: string | null, on = new Date()): number | null {
  if (!birthDate) return null;
  const b = new Date(birthDate);
  if (Number.isNaN(b.getTime())) return null;
  let a = on.getUTCFullYear() - b.getUTCFullYear();
  const m = on.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && on.getUTCDate() < b.getUTCDate())) a--;
  return a;
}

/** Short two-line axis labels for percentile radars. */
export const RADAR_LABEL: Record<MetricKey, string> = {
  goals90: 'Goals\n/90', assists90: 'Assists\n/90', goalContrib90: 'G+A\n/90', shots90: 'Shots\n/90', shotsOnTarget90: 'On target\n/90',
  keyPasses90: 'Key passes\n/90', dribbles90: 'Dribbles\n/90', tackles90: 'Tackles\n/90', interceptions90: 'Intercept.\n/90',
  duelWinPct: 'Duels\nwon %', passAccuracy: 'Pass\nacc. %', passes90: 'Passes\n/90', saves90: 'Saves\n/90', conceded90: 'Conceded\n/90', rating: 'Rating',
};

/** Bar colour for a percentile: lime for elite, green good, amber average, red poor. */
export const percentileColor = (p: number) => (p >= 80 ? '#C6FF3D' : p >= 60 ? '#2FB36B' : p >= 40 ? '#E0A21B' : '#FF4D4F');

/** Colours for overlaid players in comparisons. */
export const SERIES_COLORS = ['#C6FF3D', '#4DABF7', '#FF8A4C'] as const;
