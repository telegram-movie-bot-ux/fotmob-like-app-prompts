import type { Fixture } from './domain';

/** A user's score prediction for one match. */
export interface PredictionPick { home: number; away: number }
export interface PredictionScore { points: number; exact: boolean; outcome: boolean }

export const PREDICTION_POINTS = { exact: 3, outcome: 1 } as const;

const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0);

/** 3 points for the exact score, 1 for the right result (home win / draw / away win), else 0. Penalty shoot-outs don't count. */
export function scorePrediction(pick: PredictionPick, final: { home: number; away: number }): PredictionScore {
  const exact = pick.home === final.home && pick.away === final.away;
  const outcome = sign(pick.home - pick.away) === sign(final.home - final.away);
  return { points: exact ? PREDICTION_POINTS.exact : outcome ? PREDICTION_POINTS.outcome : 0, exact, outcome };
}

/** Predictions lock at kick-off. */
export const predictionOpen = (f: Pick<Fixture, 'kickoff' | 'status'>, now = new Date()) =>
  (f.status === 'SCHEDULED' || f.status === 'TBD') && new Date(f.kickoff).getTime() > now.getTime();

export const validPick = (p: unknown): p is PredictionPick => {
  const o = p as PredictionPick;
  return !!o && Number.isInteger(o.home) && Number.isInteger(o.away) && o.home >= 0 && o.away >= 0 && o.home <= 20 && o.away <= 20;
};

export interface LeaderboardRow { userId: string; name: string; points: number; exact: number; outcomes: number; played: number; rank: number }

/** Sorted by points, then exact scores, then fewer predictions (more efficient); ties share a rank. */
export function rankLeaderboard(rows: Omit<LeaderboardRow, 'rank'>[]): LeaderboardRow[] {
  const sorted = [...rows].sort((a, b) => b.points - a.points || b.exact - a.exact || a.played - b.played || a.name.localeCompare(b.name));
  let rank = 0, prev: Omit<LeaderboardRow, 'rank'> | null = null;
  return sorted.map((r, i) => {
    if (!prev || r.points !== prev.points || r.exact !== prev.exact) rank = i + 1;
    prev = r;
    return { ...r, rank };
  });
}

/** Short, readable invite code without look-alike characters. */
export function inviteCode(random: () => number = Math.random): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => abc[Math.floor(random() * abc.length)]).join('');
}
