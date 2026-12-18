import { createHash } from 'node:crypto';

/**
 * Providers like API-Football don't give events an id, so we derive a stable
 * one from the event's content plus its occurrence index (two identical events
 * in the same minute stay distinct).
 */
export function stableEventId(provider: string, fixtureId: string, parts: (string | number | null | undefined)[], occurrence: number): string {
  const h = createHash('sha1').update([provider, fixtureId, ...parts.map((p) => p ?? ''), occurrence].join('|')).digest('hex');
  return h.slice(0, 24);
}
