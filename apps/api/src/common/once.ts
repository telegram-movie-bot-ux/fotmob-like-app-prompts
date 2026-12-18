import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import type { FootballProvider } from '../providers/football-provider';

/**
 * Runs a provider fetch at most once per key per TTL (marker kept in Redis),
 * shares the promise between concurrent requests, and skips the fetch when
 * the provider's daily budget is running low (callers then use what's stored).
 */
export class OnceCache {
  private inflight = new Map<string, Promise<void>>();
  private readonly log = new Logger('OnceCache');

  constructor(private readonly redis: Redis, private readonly provider: FootballProvider, private readonly minBudgetShare = 0.3) {}

  budgetOk(share = this.minBudgetShare) {
    const b = this.provider.budget();
    return b.remainingToday == null || b.maxPerDay == null || b.remainingToday > b.maxPerDay * share;
  }

  async run(key: string, ttlSeconds: number, fn: () => Promise<void>): Promise<void> {
    if (await this.redis.exists(key)) return;
    if (!this.budgetOk()) return;
    let p = this.inflight.get(key);
    if (!p) {
      p = fn()
        .then(async () => { await this.redis.set(key, '1', 'EX', ttlSeconds); })
        .catch((e) => this.log.warn(`${key}: ${(e as Error).message}`))
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    await p;
  }
}
