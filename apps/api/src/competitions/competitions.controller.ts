import { BadRequestException, Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import type { Competition as CompetitionRow } from '@prisma/client';
import { leaders, teamOfTheWeek, venueTable, type Competition, type Fixture, type Lineup, type StandingRow, type TableLine } from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { toFixture, toStandingRow, toTeam } from '../ingest/store';
import { PeopleSyncService } from '../people/people-sync.service';
import { hydrateSeasons } from '../people/mappers';

export function toCompetition(c: CompetitionRow): Competition {
  return {
    id: c.id, name: c.name, type: c.type as Competition['type'], country: { code: c.countryCode, name: c.countryName, flagUrl: c.countryFlag },
    logoUrl: c.logoUrl, gender: c.gender as Competition['gender'], isYouth: c.isYouth, priority: c.priority,
  };
}

@Controller('v1/competitions')
export class CompetitionsController {
  constructor(private readonly db: PrismaService, private readonly sync: PeopleSyncService) {}

  @Get()
  async list(@Query('q') q?: string): Promise<Competition[]> {
    const rows = await this.db.competition.findMany({
      where: q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { countryName: { contains: q, mode: 'insensitive' } }] } : undefined,
      orderBy: [{ priority: 'asc' }, { countryName: 'asc' }, { name: 'asc' }],
      take: 500,
    });
    return rows.map(toCompetition);
  }

  @Get(':id')
  async one(@Param('id') id: string): Promise<Competition> {
    const c = await this.db.competition.findUnique({ where: { id } });
    if (!c) throw new NotFoundException();
    return toCompetition(c);
  }

  /**
   * Current table. view=home|away is computed from this season's finished fixtures
   * (so it needs the season's fixtures synced; the call triggers that).
   */
  @Get(':id/standings')
  async standings(@Param('id') id: string, @Query('view') view = 'all'): Promise<{ season: string | null; view: string; rows: StandingRow[]; lines?: TableLine[] }> {
    if (!['all', 'home', 'away'].includes(view)) throw new BadRequestException('view must be all, home or away');
    const season = await this.db.season.findFirst({ where: { competitionId: id, isCurrent: true }, orderBy: { year: 'desc' } });
    if (!season) return { season: null, view, rows: [] };
    const rows = await this.db.standing.findMany({ where: { seasonId: season.id }, orderBy: [{ group: 'asc' }, { rank: 'asc' }] });
    const teams = new Map((await this.db.team.findMany({ where: { id: { in: rows.map((r) => r.teamId) } } })).map((t) => [t.id, toTeam(t)]));
    const table = rows.filter((r) => teams.has(r.teamId)).map((r) => toStandingRow(r, teams.get(r.teamId)!));
    if (view === 'all') return { season: season.label, view, rows: table };
    await this.sync.ensureLeague(id);
    const fixtures = (await this.db.fixture.findMany({ where: { competitionId: id, seasonId: season.id }, include: { homeTeam: true, awayTeam: true } })).map(toFixture);
    return { season: season.label, view, rows: table, lines: venueTable(fixtures, view as 'home' | 'away') };
  }

  /** This season's fixtures grouped by round, in calendar order. */
  @Get(':id/fixtures')
  async fixtures(@Param('id') id: string): Promise<{ rounds: { round: string; fixtures: Fixture[] }[] }> {
    await this.sync.ensureLeague(id);
    const season = await this.db.season.findFirst({ where: { competitionId: id, isCurrent: true }, orderBy: { year: 'desc' } });
    const rows = await this.db.fixture.findMany({
      where: { competitionId: id, ...(season ? { seasonId: season.id } : {}) },
      include: { homeTeam: true, awayTeam: true }, orderBy: { kickoff: 'asc' },
    });
    const rounds = new Map<string, Fixture[]>();
    for (const r of rows) { const k = r.round ?? '—'; if (!rounds.has(k)) rounds.set(k, []); rounds.get(k)!.push(toFixture(r)); }
    return { rounds: [...rounds.entries()].map(([round, fixtures]) => ({ round, fixtures })) };
  }

  @Get(':id/leaders')
  async leaders(@Param('id') id: string) {
    await this.sync.ensureLeague(id);
    const year = await this.sync.currentSeasonYear(id);
    const rows = await hydrateSeasons(this.db, await this.db.playerSeasonStat.findMany({ where: { competitionId: id, seasonYear: year } }));
    const pick = (k: Parameters<typeof leaders>[1]) => leaders(rows, k, 10).map(({ stats, value }) => ({ player: stats.player, team: stats.team, value, appearances: stats.appearances, minutes: stats.minutes }));
    return { season: year, goals: pick('goals'), assists: pick('assists'), goalContrib: pick('goalContrib'), rating: pick('rating'), cleanSheets: pick('cleanSheets'), yellow: pick('yellow') };
  }

  /** Best-rated XI from finished matches in the last 7 days. */
  @Get(':id/team-of-the-week')
  async teamOfTheWeek(@Param('id') id: string) {
    await this.sync.ensureLeague(id);
    const since = new Date(Date.now() - 7 * 86_400_000);
    const lineups = await this.db.lineup.findMany({
      where: { fixture: { competitionId: id, kickoff: { gte: since }, status: { in: ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'] } } },
    });
    const xi = teamOfTheWeek(lineups.map((l) => ({ fixtureId: l.fixtureId, teamId: l.teamId, formation: l.formation, coach: l.coach, players: l.players as unknown as Lineup['players'] })));
    const teams = new Map((await this.db.team.findMany({ where: { id: { in: [...new Set(xi.map((x) => x.teamId))] } } })).map((t) => [t.id, toTeam(t)]));
    return { from: since.toISOString(), to: new Date().toISOString(), entries: xi.map((x) => ({ ...x, team: teams.get(x.teamId) ?? null })) };
  }
}
