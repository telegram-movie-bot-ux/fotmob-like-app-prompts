import type { Fixture } from './domain';
import { hasScore } from './format';

/**
 * Spoiler-free mode: scores of started or finished matches stay hidden until
 * the user reveals that match. Upcoming matches have no score to hide.
 */
export const hideScore = (f: Pick<Fixture, 'status' | 'id'>, spoilerFree: boolean, revealed: ReadonlySet<string>) =>
  spoilerFree && hasScore(f) && !revealed.has(f.id);
