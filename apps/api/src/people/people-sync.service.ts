import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type Redis from 'ioredis';
import { normalizeName } from '@pitchside/core';
import { CONFIG, type AppConfig } from '../config';
import { OnceCache } from '../common/once';
import { PrismaService } from '../common/prisma.service';
import { REDIS } from '../common/redis';
import { IngestStore } from '../ingest/store';
import { FOOTBALL_PROVIDER, type FootballProvider } from '../providers/football-provider';

const H = 3600;
/** Cap on /players pages per league sync, so one league can't drain a small plan. */
const MAX_PLAYER_PAGES = 40;

/**
 * Fetches team, player and league data from the provider when a page needs it,
 * at most once per key per TTL, and stores it. Pages then read only from the DB.
 */
@Injectable()
export class PeopleSyncService implements OnApplicationBootstrap {
  private readonly log = new Logger('PeopleSync');
  private readonly cache: OnceCache;

  constructor(
    private readonly db: PrismaService,
    private readonly store: IngestStore,
    @Inject(REDIS) redis: Redis,
    @Inject(FOOTBALL_PROVIDER) private readonly provider: FootballProvider,
    @Inject(CONFIG) private readonly cfg: AppConfig,
  ) { this.cache = new OnceCache(redis, provider); }

  /** Fill search names for rows created before search existed. */
  async onApplicationBootstrap() {
    for (const model of ['team', 'player'] as const) {
      for (;;) {
        const rows: { id: string; name: string }[] = await (this.db[model] as any).findMany({ where: { searchName: '' }, select: { id: true, name: true }, take: 500 });
        if (!rows.length) break;
        await this.db.$transaction(rows.map((r) => (this.db[model] as any).update({ where: { id: r.id }, data: { searchName: normalizeName(r.name) || '-' } })));
      }
    }
  }

  private ext(kind: 'team' | 'competition' | 'player' | 'fixture', id: string) {
    const f = { team: this.store.externalTeamId, competition: this.store.externalCompetitionId, player: this.store.externalPlayerId, fixture: this.store.externalFixtureId }[kind];
    return f.call(this.store, this.provider.name, id);
  }

  async currentSeasonYear(competitionId: string): Promise<number> {
    const s = await this.db.season.findFirst({ where: { competitionId, isCurrent: true }, orderBy: { year: 'desc' } });
    if (s) return s.year;
    const now = new Date();
    return now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  }

  /** Competitions a team has fixtures in recently. */
  async teamCompetitions(teamId: string) {
    return this.db.competition.findMany({
      where: { fixtures: { some: { OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }], kickoff: { gte: new Date(Date.now() - 120 * 86_400_000) } } } },
      orderBy: { priority: 'asc' },
    });
  }

  async ensureTeam(teamId: string) {
    const ext = await this.ext('team', teamId);
    if (!ext) return;
    const comps = await this.teamCompetitions(teamId);
    const league = comps.find((c) => c.type === 'LEAGUE') ?? comps[0];
    const year = league ? await this.currentSeasonYear(league.id) : await this.currentSeasonYear('');
    await Promise.all([
      this.cache.run(`sync:team:${teamId}`, 24 * H, async () => { await this.store.saveTeamProfile(this.provider.name, await this.provider.teamProfile(ext)); }),
      this.cache.run(`sync:transfers:${teamId}`, 24 * H, async () => { await this.store.saveTransfers(this.provider.name, await this.provider.teamTransfers(ext)); }),
      this.cache.run(`sync:injuries:${teamId}`, 6 * H, async () => { await this.store.saveInjuries(this.provider.name, teamId, await this.provider.teamInjuries(ext, year)); }),
      ...(league ? [this.cache.run(`sync:season-fixtures:${league.id}:${year}`, 6 * H, () => this.syncSeasonFixtures(league.id, year))] : []),
    ]);
  }

  private async syncSeasonFixtures(competitionId: string, year: number) {
    const ext = await this.ext('competition', competitionId);
    if (!ext) return;
    for (const b of await this.provider.competitionFixtures(ext, year)) await this.store.saveBundle(this.provider.name, b);
  }

  /** Season fixtures, all players' season stats, and lineups for the last week (Team of the Week). */
  async ensureLeague(competitionId: string) {
    const ext = await this.ext('competition', competitionId);
    if (!ext) return;
    const year = await this.currentSeasonYear(competitionId);
    await this.cache.run(`sync:season-fixtures:${competitionId}:${year}`, 6 * H, () => this.syncSeasonFixtures(competitionId, year));
    await this.cache.run(`sync:league-players:${competitionId}:${year}`, 12 * H, async () => {
      let page = 1, total = 1;
      do {
        if (page > 1 && !this.cache.budgetOk(0.4)) { this.log.warn(`league ${competitionId}: stopped player stats at page ${page}/${total} to save budget`); break; }
        const res = await this.provider.leaguePlayerStats(ext, year, page);
        total = Math.min(res.totalPages, MAX_PLAYER_PAGES);
        await this.store.savePlayerSeasons(this.provider.name, res.rows);
        page++;
      } while (page <= total);
    });
    await this.cache.run(`sync:league-lineups:${competitionId}`, 6 * H, async () => {
      const recent = await this.db.fixture.findMany({
        where: { competitionId, status: { in: ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'] }, kickoff: { gte: new Date(Date.now() - 7 * 86_400_000) }, lineups: { none: {} } },
        select: { id: true }, take: 40,
      });
      await this.fetchDetails(recent.map((r) => r.id));
    });
  }

  async fetchDetails(fixtureIds: string[]) {
    const exts = (await Promise.all(fixtureIds.map((id) => this.ext('fixture', id)))).filter((x): x is string => !!x);
    if (!exts.length) return;
    for (const b of await this.provider.fixtureDetails(exts)) await this.store.saveBundle(this.provider.name, b);
  }

  /** Bio, career, trophies, transfers; plus peers for percentiles and recent lineups for match ratings. */
  async ensurePlayer(playerId: string) {
    const ext = await this.ext('player', playerId);
    const squad = await this.db.squadMember.findFirst({ where: { playerId } });
    const teamId = squad?.teamId ?? (await this.db.playerSeasonStat.findFirst({ where: { playerId }, orderBy: [{ seasonYear: 'desc' }, { minutes: 'desc' }] }))?.teamId;
    const comps = teamId ? await this.teamCompetitions(teamId) : [];
    const league = comps.find((c) => c.type === 'LEAGUE') ?? comps[0];
    const year = league ? await this.currentSeasonYear(league.id) : await this.currentSeasonYear('');
    if (ext) await this.cache.run(`sync:player:${playerId}:${year}`, 12 * H, async () => {
      const prof = await this.provider.playerProfile(ext, year);
      await this.store.playerBio(this.provider.name, prof.player);
      await this.store.savePlayerSeasons(this.provider.name, prof.seasons);
      await this.store.saveTransfers(this.provider.name, prof.transfers);
      await this.store.saveTrophies(playerId, prof.trophies);
    });
    if (league) await this.ensureLeague(league.id);
    if (teamId) await this.cache.run(`sync:team-lineups:${teamId}`, 6 * H, async () => {
      const recent = await this.db.fixture.findMany({
        where: { OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }], status: { in: ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'] }, lineups: { none: {} } },
        orderBy: { kickoff: 'desc' }, select: { id: true }, take: 10,
      });
      await this.fetchDetails(recent.map((r) => r.id));
    });
  }
}
