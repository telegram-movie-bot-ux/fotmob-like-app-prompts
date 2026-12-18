import type { Fixture, MatchEvent } from './domain';

/**
 * Live win probability from a simple, explainable Poisson model:
 * each side's goals for the rest of the match follow a Poisson distribution
 * whose rate comes from the teams' attack and defence this season, scaled by
 * the time left and by red cards. Accurate enough for a chart, cheap to run
 * every minute, and needs no xG data.
 */
export interface WinProb { home: number; draw: number; away: number }
export interface WinProbPoint extends WinProb { minute: number; homeGoals: number; awayGoals: number }
export interface TeamRecord { played: number; goalsFor: number; goalsAgainst: number }
export interface MatchRates { home: number; away: number }

/** Average goals per team per match across top leagues; used to shrink small samples. */
export const LEAGUE_GOAL_AVG = 1.35;
const HOME_EDGE = 1.1;
const AWAY_EDGE = 0.92;
const MATCH_MINUTES = 93; // 90 + typical stoppage
const RED_SELF = 0.72;
const RED_OPP = 1.15;
const MAX_GOALS = 10;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Per-90 scoring rate for each side before kick-off. Small samples are pulled towards the league average. */
export function prematchRates(home: TeamRecord | null, away: TeamRecord | null, avg = LEAGUE_GOAL_AVG): MatchRates {
  const shrink = (r: TeamRecord | null, pick: 'goalsFor' | 'goalsAgainst') => {
    if (!r || r.played <= 0) return 1;
    const w = r.played / (r.played + 5);
    return w * (r[pick] / r.played / avg) + (1 - w);
  };
  return {
    home: clamp(avg * shrink(home, 'goalsFor') * shrink(away, 'goalsAgainst') * HOME_EDGE, 0.2, 4),
    away: clamp(avg * shrink(away, 'goalsFor') * shrink(home, 'goalsAgainst') * AWAY_EDGE, 0.2, 4),
  };
}

function poissonTable(lambda: number): number[] {
  const out: number[] = [];
  let p = Math.exp(-lambda);
  for (let k = 0; k <= MAX_GOALS; k++) { out.push(p); p = (p * lambda) / (k + 1); }
  return out;
}

/** Outcome probabilities for two independent Poisson goal counts on top of the current score. */
export function outcomeProbs(lambdaHome: number, lambdaAway: number, homeGoals = 0, awayGoals = 0): WinProb {
  const h = poissonTable(Math.max(0, lambdaHome));
  const a = poissonTable(Math.max(0, lambdaAway));
  let home = 0, draw = 0, away = 0;
  for (let i = 0; i <= MAX_GOALS; i++) for (let j = 0; j <= MAX_GOALS; j++) {
    const p = h[i] * a[j];
    const d = homeGoals + i - (awayGoals + j);
    if (d > 0) home += p; else if (d < 0) away += p; else draw += p;
  }
  const s = home + draw + away;
  return { home: home / s, draw: draw / s, away: away / s };
}

export interface LiveState { minute: number; homeGoals: number; awayGoals: number; homeReds: number; awayReds: number; finished?: boolean }

/** Probability of each result from this moment on. */
export function liveWinProb(rates: MatchRates, s: LiveState): WinProb {
  if (s.finished) {
    const d = s.homeGoals - s.awayGoals;
    return { home: d > 0 ? 1 : 0, draw: d === 0 ? 1 : 0, away: d < 0 ? 1 : 0 };
  }
  const left = clamp(MATCH_MINUTES - s.minute, 0.5, MATCH_MINUTES) / 90;
  const homeRate = rates.home * RED_SELF ** s.homeReds * RED_OPP ** s.awayReds;
  const awayRate = rates.away * RED_SELF ** s.awayReds * RED_OPP ** s.homeReds;
  return outcomeProbs(homeRate * left, awayRate * left, s.homeGoals, s.awayGoals);
}

const GOALS = new Set(['GOAL', 'PENALTY_GOAL', 'OWN_GOAL']);
const REDS = new Set(['RED_CARD', 'SECOND_YELLOW']);

/** One point per minute from kick-off to now (or full time), replaying goals and red cards from the timeline. */
export function winProbSeries(f: Pick<Fixture, 'status' | 'minute' | 'homeTeam' | 'awayTeam'>, events: MatchEvent[], rates: MatchRates): WinProbPoint[] {
  const finished = ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'].includes(f.status);
  if (f.status === 'SCHEDULED' || f.status === 'TBD' || f.status === 'POSTPONED' || f.status === 'CANCELLED') {
    return [{ minute: 0, homeGoals: 0, awayGoals: 0, ...liveWinProb(rates, { minute: 0, homeGoals: 0, awayGoals: 0, homeReds: 0, awayReds: 0 }) }];
  }
  const end = finished ? 90 : clamp(f.minute ?? 0, 0, 120);
  const sorted = [...events].sort((a, b) => a.minute - b.minute || (a.addedMinute ?? 0) - (b.addedMinute ?? 0));
  const out: WinProbPoint[] = [];
  let hg = 0, ag = 0, hr = 0, ar = 0, i = 0;
  for (let m = 0; m <= end; m++) {
    while (i < sorted.length && Math.min(sorted[i].minute, 90) <= m) {
      const e = sorted[i++];
      const isHome = e.teamId === f.homeTeam.id;
      // An own goal is recorded against the team whose player scored it.
      if (GOALS.has(e.type)) { const forHome = e.type === 'OWN_GOAL' ? !isHome : isHome; if (forHome) hg++; else ag++; }
      if (REDS.has(e.type)) { if (isHome) hr++; else ar++; }
    }
    out.push({ minute: m, homeGoals: hg, awayGoals: ag, ...liveWinProb(rates, { minute: m, homeGoals: hg, awayGoals: ag, homeReds: hr, awayReds: ar }) });
  }
  if (finished) out.push({ minute: 90, homeGoals: hg, awayGoals: ag, ...liveWinProb(rates, { minute: 90, homeGoals: hg, awayGoals: ag, homeReds: hr, awayReds: ar, finished: true }) });
  return out;
}

/** "Deserved result" from expected goals: how often each side wins if the match's chances were replayed. */
export function deservedResult(xgHome: number, xgAway: number): WinProb & { verdict: 'home' | 'draw' | 'away' } {
  const p = outcomeProbs(xgHome, xgAway);
  const verdict = p.home >= p.draw && p.home >= p.away ? 'home' : p.away >= p.draw ? 'away' : 'draw';
  return { ...p, verdict };
}
