import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { OnceCache } from '../common/once';
import type Redis from 'ioredis';
import { headToHead, playerOfTheMatch, teamForm, type Competition, type Fixture, type Lineup, type MatchCenterExtras, type MatchDetail, type MatchEvent, type MatchPreview, type TeamMatchStat, type Venue } from '@pitchside/core';
import { toCompetition } from '../competitions/competitions.controller';
import { PrismaService } from '../common/prisma.service';
import { REDIS } from '../common/redis';
import { IngestStore, toFixture } from '../ingest/store';
import { FOOTBALL_PROVIDER, type FootballProvider } from '../providers/football-provider';

/** Everything the Match Center shows for one fixture. */
export type FullMatch = MatchDetail & MatchCenterExtras & { competition: Competition };

const FORM_N = 5;
const H2H_N = 10;
const TTL = 6 * 3600;

/**
 * Form and head-to-head for a match. History is fetched from the provider at
 * most once per team / team pair every 6 h (it rarely changes), stored as
 * normal fixtures, then computed from our own database.
 */
@Injectable()
export class MatchCenterService {
  private readonly cache: OnceCache;

  constructor(
    private readonly db: PrismaService,
    private readonly store: IngestStore,
    @Inject(REDIS) redis: Redis,
    @Inject(FOOTBALL_PROVIDER) private readonly provider: FootballProvider,
  ) { this.cache = new OnceCache(redis, provider); }

  private once(key: string, fn: () => Promise<void>) { return this.cache.run(key, TTL, fn); }

  /** Fixture, events, lineups, stats, venue and Player of the Match; fetches lineups/stats once if missing. */
  async detail(id: string): Promise<FullMatch> {
    const query = () => this.db.fixture.findUnique({
      where: { id },
      include: { homeTeam: true, awayTeam: true, competition: true, events: { orderBy: [{ minute: 'asc' }, { addedMinute: 'asc' }] }, lineups: true, stats: true },
    });
    let r = await query();
    if (!r) throw new NotFoundException();
    if (await this.ensureDetails(r.id, r.kickoff, r.lineups.length > 0, r.stats.length > 0, ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'].includes(r.status))) r = (await query())!;
    const lineups = r.lineups.map((l): Lineup => ({ fixtureId: l.fixtureId, teamId: l.teamId, formation: l.formation, coach: l.coach, players: l.players as unknown as Lineup['players'] }));
    const fixture = toFixture(r);
    const v = r.venueId ? await this.db.venue.findUnique({ where: { id: r.venueId } }) : null;
    const venue: Venue | null = v ? { id: v.id, name: v.name, city: v.city, capacity: v.capacity, imageUrl: v.imageUrl } : null;
    return {
      fixture,
      competition: toCompetition(r.competition),
      events: r.events as MatchEvent[],
      lineups,
      stats: r.stats.map((s): TeamMatchStat => ({ fixtureId: s.fixtureId, teamId: s.teamId, stats: s.stats as TeamMatchStat['stats'] })),
      venue,
      playerOfTheMatch: playerOfTheMatch(fixture, lineups),
    };
  }

  private async ensureTeamHistory(teamId: string) {
    await this.once(`hist:team:${teamId}`, async () => {
      const ext = await this.store.externalTeamId(this.provider.name, teamId);
      if (!ext) return;
      for (const b of await this.provider.teamLastFixtures(ext, FORM_N + 1)) await this.store.saveBundle(this.provider.name, b);
    });
  }

  private async ensureH2H(a: string, b: string) {
    const [x, y] = [a, b].sort();
    await this.once(`hist:h2h:${x}:${y}`, async () => {
      const [ea, eb] = await Promise.all([this.store.externalTeamId(this.provider.name, x), this.store.externalTeamId(this.provider.name, y)]);
      if (!ea || !eb) return;
      for (const bd of await this.provider.headToHead(ea, eb, H2H_N)) await this.store.saveBundle(this.provider.name, bd);
    });
  }

  /**
   * Lineups and stats for a match opened in the app, if we don't have them yet
   * (e.g. a finished match from an earlier day). Live matches are kept fresh by
   * the ingest worker instead.
   */
  async ensureDetails(fixtureId: string, kickoff: Date, hasLineups: boolean, hasStats: boolean, finished: boolean): Promise<boolean> {
    if (hasLineups && (hasStats || !finished)) return false;
    if (kickoff.getTime() > Date.now() + 3_600_000) return false; // lineups aren't out yet
    let fetched = false;
    await this.once(`hist:details:${fixtureId}`, async () => {
      const ext = await this.store.externalFixtureId(this.provider.name, fixtureId);
      if (!ext) return;
      for (const b of await this.provider.fixtureDetails([ext])) { await this.store.saveBundle(this.provider.name, b); fetched = true; }
    });
    return fetched;
  }

  async preview(fixture: Fixture): Promise<MatchPreview> {
    const home = fixture.homeTeam.id, away = fixture.awayTeam.id;
    await Promise.all([this.ensureTeamHistory(home), this.ensureTeamHistory(away), this.ensureH2H(home, away)]);
    const rows = await this.db.fixture.findMany({
      where: {
        kickoff: { lt: new Date(fixture.kickoff) },
        status: { in: ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'] },
        OR: [{ homeTeamId: { in: [home, away] } }, { awayTeamId: { in: [home, away] } }],
      },
      include: { homeTeam: true, awayTeam: true },
      orderBy: { kickoff: 'desc' },
      take: 200,
    });
    const list = rows.map(toFixture);
    return {
      h2h: headToHead(home, away, list, fixture.kickoff, H2H_N),
      form: { home: teamForm(home, list, FORM_N, fixture.kickoff), away: teamForm(away, list, FORM_N, fixture.kickoff) },
    };
  }
}
