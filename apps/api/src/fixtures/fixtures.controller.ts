import { BadRequestException, Controller, Get, Inject, NotFoundException, Param, Query } from '@nestjs/common';
import type Redis from 'ioredis';
import { isLive, type MatchPreview, type CompetitionFixtures } from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { REDIS } from '../common/redis';
import { isValidTimeZone, zonedDayRange } from '../common/time';
import { toFixture } from '../ingest/store';
import { MatchCenterService, type FullMatch } from './match-center.service';
import { toCompetition } from '../competitions/competitions.controller';

const LIVE = ['LIVE_1H', 'HALF_TIME', 'LIVE_2H', 'EXTRA_TIME', 'BREAK_ET', 'PENALTIES', 'INTERRUPTED'];

@Controller('v1/fixtures')
export class FixturesController {
  constructor(private readonly db: PrismaService, @Inject(REDIS) private readonly redis: Redis, private readonly mc: MatchCenterService) {}

  /** Fixtures for a local calendar day, grouped by competition (top competitions first). */
  @Get()
  async byDate(@Query('date') date?: string, @Query('tz') tz = 'UTC', @Query('live') live?: string): Promise<CompetitionFixtures[]> {
    if (!isValidTimeZone(tz)) throw new BadRequestException('unknown time zone');
    const day = date ?? new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    let range;
    try { range = zonedDayRange(day, tz); } catch (e) { throw new BadRequestException((e as Error).message); }

    const cacheKey = `cache:fixtures:${day}:${tz}:${live ? 1 : 0}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const rows = await this.db.fixture.findMany({
      where: { kickoff: { gte: range.start, lt: range.end }, ...(live ? { status: { in: LIVE } } : {}) },
      include: { homeTeam: true, awayTeam: true, competition: true },
      orderBy: [{ kickoff: 'asc' }],
    });
    const groups = new Map<string, CompetitionFixtures>();
    for (const r of rows) {
      let g = groups.get(r.competitionId);
      if (!g) groups.set(r.competitionId, (g = { competition: toCompetition(r.competition), fixtures: [] }));
      g.fixtures.push(toFixture(r));
    }
    const result = [...groups.values()].sort((a, b) => a.competition.priority - b.competition.priority || a.competition.name.localeCompare(b.competition.name));
    // Short cache: live data also arrives over WebSockets.
    await this.redis.set(cacheKey, JSON.stringify(result), 'EX', result.some((g) => g.fixtures.some((f) => isLive(f.status))) ? 5 : 30);
    return result;
  }

  @Get('live')
  async live() {
    const rows = await this.db.fixture.findMany({ where: { status: { in: LIVE } }, include: { homeTeam: true, awayTeam: true }, orderBy: { kickoff: 'asc' } });
    return rows.map(toFixture);
  }

  @Get(':id')
  detail(@Param('id') id: string): Promise<FullMatch> {
    return this.mc.detail(id);
  }

  /** Recent form of both teams and their head-to-head record before this match. */
  @Get(':id/preview')
  async preview(@Param('id') id: string): Promise<MatchPreview> {
    const r = await this.db.fixture.findUnique({ where: { id }, include: { homeTeam: true, awayTeam: true } });
    if (!r) throw new NotFoundException();
    return this.mc.preview(toFixture(r));
  }
}
