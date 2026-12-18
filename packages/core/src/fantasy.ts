import type { Position } from './domain';

/**
 * "Pitchside Five": pick five players for the week (one keeper, one defender,
 * one midfielder, one forward, plus one of any outfield position), inside a
 * budget. Prices come from our player ratings; points come from the same
 * ratings and the match events. A gameweek runs Monday 00:00 to Sunday 23:59 UTC
 * and a squad locks when its week starts.
 */
export const FANTASY_BUDGET = 40;
export const FANTASY_SIZE = 5;
export const FANTASY_SLOTS: readonly (Position | 'ANY')[] = ['GK', 'DF', 'MF', 'FW', 'ANY'];

/** ISO-8601 week id, e.g. "2026-W51". */
export function gameweekOf(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Monday 00:00 UTC to the next Monday for a gameweek id. */
export function gameweekRange(id: string): { start: Date; end: Date } {
  const [y, w] = id.split('-W').map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const start = new Date(jan4.getTime() - ((jan4.getUTCDay() || 7) - 1) * 86_400_000 + (w - 1) * 7 * 86_400_000);
  return { start, end: new Date(start.getTime() + 7 * 86_400_000) };
}

export const nextGameweek = (now: Date) => gameweekOf(new Date(now.getTime() + 7 * 86_400_000));

/** Price in millions: 4.0 for an unproven player up to 12.0 for a star, from average rating. Rounded to 0.5. */
export function fantasyPrice(avgRating: number | null, position: Position | null): number {
  const r = avgRating ?? 6.4;
  const base = 4 + Math.max(0, Math.min(1, (r - 6.2) / 1.6)) * 8;
  const posAdj = position === 'FW' ? 0.5 : position === 'GK' ? -0.5 : 0;
  return Math.round(Math.max(4, Math.min(12, base + posAdj)) * 2) / 2;
}

export interface FantasyPick { playerId: string; position: Position | null; price: number }
export type SquadError = 'size' | 'duplicate' | 'positions' | 'budget' | 'captain';

/** Checks a squad: five different players, one per slot, captain among them, within budget. */
export function validateSquad(picks: FantasyPick[], captainId: string, budget = FANTASY_BUDGET): SquadError | null {
  if (picks.length !== FANTASY_SIZE) return 'size';
  if (new Set(picks.map((p) => p.playerId)).size !== picks.length) return 'duplicate';
  const count = (pos: Position) => picks.filter((p) => p.position === pos).length;
  if (count('GK') !== 1 || count('DF') < 1 || count('MF') < 1 || count('FW') < 1) return 'positions';
  if (picks.reduce((s, p) => s + p.price, 0) > budget + 1e-9) return 'budget';
  if (!picks.some((p) => p.playerId === captainId)) return 'captain';
  return null;
}

export interface FantasyMatchLine { minutes: number; rating: number | null; goals: number; assists: number; conceded: number; yellow: boolean; red: boolean; ownGoals: number; penaltyMissed: number }

/** Points for one player in one match. */
export function fantasyPoints(pos: Position | null, l: FantasyMatchLine): number {
  if (l.minutes <= 0) return 0;
  let p = l.minutes >= 60 ? 2 : 1;
  p += l.goals * (pos === 'GK' || pos === 'DF' ? 6 : pos === 'MF' ? 5 : 4);
  p += l.assists * 3;
  if (l.minutes >= 60 && l.conceded === 0) p += pos === 'GK' || pos === 'DF' ? 4 : pos === 'MF' ? 1 : 0;
  if ((pos === 'GK' || pos === 'DF') && l.conceded >= 2) p -= Math.floor(l.conceded / 2);
  if (l.rating != null) p += l.rating >= 8.5 ? 3 : l.rating >= 7.8 ? 2 : l.rating >= 7.2 ? 1 : 0;
  if (l.yellow) p -= 1;
  if (l.red) p -= 3;
  p -= l.ownGoals * 2 + l.penaltyMissed * 2;
  return p;
}

/** A gameweek total; the captain's points count double. */
export const squadPoints = (perPlayer: Record<string, number>, captainId: string) =>
  Object.entries(perPlayer).reduce((s, [id, pts]) => s + (id === captainId ? pts * 2 : pts), 0);
