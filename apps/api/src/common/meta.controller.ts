import { Controller, Get, Inject } from '@nestjs/common';
import type Redis from 'ioredis';
import { CONFIG, type AppConfig } from '../config';
import { PrismaService } from './prisma.service';
import { REDIS } from './redis';
import { FOOTBALL_PROVIDER, type FootballProvider } from '../providers/football-provider';

@Controller()
export class MetaController {
  constructor(
    @Inject(CONFIG) private readonly cfg: AppConfig,
    @Inject(FOOTBALL_PROVIDER) private readonly provider: FootballProvider,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly db: PrismaService,
  ) {}

  @Get('health')
  async health() {
    const [db, redis] = await Promise.allSettled([this.db.$queryRaw`SELECT 1`, this.redis.ping()]);
    return { ok: db.status === 'fulfilled' && redis.status === 'fulfilled', db: db.status, redis: redis.status, provider: this.provider.name, budget: this.provider.budget() };
  }

  /** App bootstrap config: feature flags, provider name. Safe to expose. */
  @Get('v1/config')
  config() {
    return { provider: this.provider.name, flags: this.cfg.flags };
  }
}
