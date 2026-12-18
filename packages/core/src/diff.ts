import type { Fixture, MatchEvent, Score } from './domain';
import type { FixturePatch } from './live';

const sameScore = (a: Score, b: Score) => a.home === b.home && a.away === b.away;

const DIFF_KEYS = ['status', 'minute', 'addedMinute'] as const;
const SCORE_KEYS = ['score', 'halfTimeScore', 'penaltyScore'] as const;

/** Returns a patch with only the changed live fields, or null if nothing changed. */
export function diffFixture(prev: Fixture | null, next: Fixture): FixturePatch | null {
  const patch: FixturePatch = { id: next.id, competitionId: next.competitionId };
  let changed = false;
  for (const k of DIFF_KEYS) {
    if (!prev || prev[k] !== next[k]) { (patch as any)[k] = next[k]; changed = true; }
  }
  for (const k of SCORE_KEYS) {
    if (!prev || !sameScore(prev[k], next[k])) { (patch as any)[k] = next[k]; changed = true; }
  }
  return changed ? patch : null;
}

/** Which team scored between two snapshots (null when no new goal or a goal was ruled out). */
export function scoringTeam(prev: Fixture | null, next: Fixture): string | null {
  if (!prev) return null;
  const ph = prev.score.home ?? 0, pa = prev.score.away ?? 0;
  const nh = next.score.home ?? 0, na = next.score.away ?? 0;
  if (nh > ph) return next.homeTeam.id;
  if (na > pa) return next.awayTeam.id;
  return null;
}

/** Events present in `next` that were not in `prev`, by id. */
export function newEvents(prev: MatchEvent[], next: MatchEvent[]): MatchEvent[] {
  const seen = new Set(prev.map((e) => e.id));
  return next.filter((e) => !seen.has(e.id));
}

/** Apply a patch to a fixture (client side). */
export function applyPatch(f: Fixture, p: FixturePatch): Fixture {
  return { ...f, ...p, homeTeam: f.homeTeam, awayTeam: f.awayTeam };
}
