import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import type Redis from 'ioredis';
import {
  diffFixture, isFinished, isLive, LIVE_CHANNEL, newEvents, scoringTeam, type Fixture, type LiveMessage, type MatchEvent,
} from '@pitchside/core';
import { CONFIG, type AppConfig } from '../config';
import { REDIS } from '../common/redis';
import { utcDay } from '../common/time';
import { PrismaService } from '../common/prisma.service';
import { FOOTBALL_PROVIDER, type FootballProvider, type FixtureBundle } from '../providers/football-provider';
import { IngestStore } from './store';

const SNAP = (id: string) => `snap:fixture:${id}`;
const SNAP_EVENTS = (id: string) => `snap:events:${id}`;
const LIVE_SET = 'live:fixtures';
const SNAP_TTL = 6 * 3600;

/**
 * Keeps the database in step with the provider and publishes live changes.
 *  - live loop: every LIVE_POLL_SECONDS (slower if the daily budget can't sustain it)
 *  - detail refresh: lineups + stats for live/soon matches, budget permitting
 *  - schedule sync: today hourly, the rest of the window every 6 h
 *  - standings: every 6 h
 */
@Injectable()
export class IngestService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Ingest');
  private timers: NodeJS.Timeout[] = [];
  private stopped = false;
  private lastDetailRun = 0;
  private lastDaySync = new Map<string, number>();
  private lastStandings = 0;

  constructor(
    @Inject(CONFIG) private readonly cfg: AppConfig,
    @Inject(FOOTBALL_PROVIDER) private readonly provider: FootballProvider,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly db: PrismaService,
    private readonly store: IngestStore,
  ) {}

  async onApplicationBootstrap() {
    if (!this.cfg.ingestEnabled) { this.log.log('Ingest disabled (INGEST_ENABLED=false)'); return; }
    this.log.log(`Provider: ${this.provider.name}`);
    void this.loop('schedule', () => this.syncSchedule(), 5 * 60_000);
    void this.loop('live', () => this.pollLive(), () => this.liveInterval());
  }

  onModuleDestroy() { this.stopped = true; this.timers.forEach(clearTimeout); }

  private async loop(name: string, fn: () => Promise<void>, every: number | (() => number)) {
    if (this.stopped) return;
    try { await fn(); } catch (e) { this.log.warn(`${name}: ${(e as Error).message}`); }
    const ms = typeof every === 'number' ? every : every();
    this.timers.push(setTimeout(() => void this.loop(name, fn, every), ms));
  }

  /** Spread the remaining daily budget over the rest of the day (keeping 20% spare). */
  liveInterval(): number {
    const base = this.cfg.livePollSeconds * 1000;
    const { remainingToday } = this.provider.budget();
    if (remainingToday == null) return base;
    const msLeftToday = 86_400_000 - (Date.now() % 86_400_000);
    const usable = Math.max(1, Math.floor(remainingToday * 0.8));
    return Math.max(base, Math.ceil(msLeftToday / usable));
  }

  private lowBudget(): boolean {
    const b = this.provider.budget();
    return b.remainingToday != null && b.maxPerDay != null && b.remainingToday < b.maxPerDay * 0.2;
  }

  /** Fetch fixtures for the date window. Today more often than other days. */
  async syncSchedule(force = false) {
    const now = Date.now();
    for (let d = -this.cfg.daysBack; d <= this.cfg.daysAhead; d++) {
      const date = utcDay(now + d * 86_400_000);
      const every = d === 0 ? 3_600_000 : 6 * 3_600_000;
      if (!force && now - (this.lastDaySync.get(date) ?? 0) < every) continue;
      if (!force && d !== 0 && this.lowBudget()) continue;
      const bundles = await this.provider.fixturesByDate(date);
      for (const b of bundles) await this.store.saveBundle(this.provider.name, b);
      this.lastDaySync.set(date, now);
      this.log.log(`Synced ${bundles.length} fixtures for ${date}`);
    }
    if (force || now - this.lastStandings > 6 * 3_600_000) {
      await this.syncStandings();
      this.lastStandings = now;
    }
  }

  async syncStandings() {
    // Leagues with fixtures in the window, top priority first, capped to protect the budget.
    const comps = await this.db.competition.findMany({
      where: { type: 'LEAGUE', fixtures: { some: { kickoff: { gte: new Date(Date.now() - 7 * 86_400_000) } } } },
      orderBy: { priority: 'asc' }, take: this.provider.budget().remainingToday == null ? 200 : 10,
      include: { seasons: { where: { isCurrent: true }, orderBy: { year: 'desc' }, take: 1 } },
    });
    for (const c of comps) {
      const ext = await this.store.externalCompetitionId(this.provider.name, c.id);
      const year = c.seasons[0]?.year;
      if (!ext || !year) continue;
      for (const b of await this.provider.standings(ext, year)) await this.store.saveStandings(this.provider.name, b);
    }
  }

  /** Is anything live or about to start? If not, skip the provider call entirely. */
  private async anythingToWatch(): Promise<boolean> {
    const soon = new Date(Date.now() + 10 * 60_000);
    const recent = new Date(Date.now() - 4 * 3_600_000);
    const n = await this.db.fixture.count({
      where: { OR: [
        { status: { in: ['LIVE_1H', 'HALF_TIME', 'LIVE_2H', 'EXTRA_TIME', 'BREAK_ET', 'PENALTIES', 'INTERRUPTED'] } },
        { status: { in: ['SCHEDULED', 'TBD'] }, kickoff: { lte: soon, gte: recent } },
      ] },
    });
    return n > 0 || (await this.redis.scard(LIVE_SET)) > 0;
  }

  async pollLive() {
    if (!(await this.anythingToWatch())) return;
    const bundles = await this.provider.liveFixtures();
    const liveNow = new Set<string>();
    for (const b of bundles) {
      const { fixture, events } = await this.store.saveBundle(this.provider.name, b);
      liveNow.add(fixture.id);
      await this.publishChanges(fixture, events);
    }

    // Matches that were live last poll but aren't now have just ended (or were suspended): fetch their final state.
    const previously = await this.redis.smembers(LIVE_SET);
    const ended = previously.filter((id) => !liveNow.has(id));
    if (ended.length) await this.refreshDetails(ended, true);

    const pipe = this.redis.multi().del(LIVE_SET);
    if (liveNow.size) pipe.sadd(LIVE_SET, ...liveNow);
    await pipe.exec();

    // Lineups/stats: every minute for live matches + matches starting within the hour.
    if (Date.now() - this.lastDetailRun >= 60_000 && !this.lowBudget()) {
      this.lastDetailRun = Date.now();
      const upcoming = await this.db.fixture.findMany({
        where: { status: { in: ['SCHEDULED', 'TBD'] }, kickoff: { gte: new Date(), lte: new Date(Date.now() + 3_600_000) } },
        select: { id: true }, take: 40,
      });
      await this.refreshDetails([...liveNow, ...upcoming.map((u) => u.id)], false);
    }
  }

  private async refreshDetails(internalIds: string[], publish: boolean) {
    const ext: string[] = [];
    for (const id of internalIds) { const e = await this.store.externalFixtureId(this.provider.name, id); if (e) ext.push(e); }
    if (!ext.length) return;
    const bundles: FixtureBundle[] = await this.provider.fixtureDetails(ext);
    for (const b of bundles) {
      const { fixture, events } = await this.store.saveBundle(this.provider.name, b);
      if (publish) await this.publishChanges(fixture, events);
    }
  }

  /** Compare with the last snapshot in Redis and publish only what changed. */
  private async publishChanges(fixture: Fixture, events: MatchEvent[] | null) {
    const [prevRaw, prevEventsRaw] = await this.redis.mget(SNAP(fixture.id), SNAP_EVENTS(fixture.id));
    const prev: Fixture | null = prevRaw ? JSON.parse(prevRaw) : null;
    const prevEvents: MatchEvent[] = prevEventsRaw ? JSON.parse(prevEventsRaw) : [];
    const base = { homeTeamId: fixture.homeTeam.id, awayTeamId: fixture.awayTeam.id };
    const messages: LiveMessage[] = [];

    const patch = diffFixture(prev, fixture);
    if (patch) messages.push({ kind: 'patch', patch, ...base });

    const added = events ? newEvents(prevEvents, events) : [];
    if (prev && added.length) messages.push({ kind: 'events', fixtureId: fixture.id, competitionId: fixture.competitionId, added, ...base });

    const scorer = scoringTeam(prev, fixture);
    if (scorer) {
      const goalEvent = [...added].reverse().find((e) => ['GOAL', 'PENALTY_GOAL', 'OWN_GOAL'].includes(e.type)) ?? null;
      messages.push({ kind: 'goal', fixtureId: fixture.id, competitionId: fixture.competitionId, teamId: scorer, score: fixture.score, event: goalEvent, ...base });
    }

    const pipe = this.redis.multi().set(SNAP(fixture.id), JSON.stringify(fixture), 'EX', SNAP_TTL);
    if (events) pipe.set(SNAP_EVENTS(fixture.id), JSON.stringify(events), 'EX', SNAP_TTL);
    for (const m of messages) pipe.publish(LIVE_CHANNEL, JSON.stringify(m));
    await pipe.exec();
    if (messages.length && (isLive(fixture.status) || isFinished(fixture.status))) {
      this.log.debug(`${fixture.homeTeam.shortName} ${fixture.score.home}-${fixture.score.away} ${fixture.awayTeam.shortName}: ${messages.map((m) => m.kind).join(',')}`);
    }
  }
}
