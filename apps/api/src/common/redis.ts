import Redis from 'ioredis';

export const REDIS = Symbol('REDIS');
export const REDIS_SUB = Symbol('REDIS_SUB');

export const createRedis = (url: string) => new Redis(url, { maxRetriesPerRequest: 3, lazyConnect: false });

import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';

/** Closes both Redis connections when the app shuts down (so scripts can exit). */
@Injectable()
export class RedisLifecycle implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly a: Redis, @Inject(REDIS_SUB) private readonly b: Redis) {}
  async onApplicationShutdown() { await Promise.allSettled([this.a.quit(), this.b.quit()]); }
}
