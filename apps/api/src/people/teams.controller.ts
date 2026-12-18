import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { teamForm, type Fixture, type Position } from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { toFixture, toStandingRow, toTeam } from '../ingest/store';
import { toCompetition } from '../competitions/competitions.controller';
import { PeopleSyncService } from './people-sync.service';
import { toPlayer } from './mappers';

const FINISHED = ['FINISHED', 'FINISHED_AET', 'FINISHED_PEN'];
const POS_ORDER: Position[] = ['GK', 'DF', 'MF', 'FW'];

@Controller('v1/teams')
export class TeamsController {
  constructor(private readonly db: PrismaService, private readonly sync: PeopleSyncService) {}

  private async team(id: string) {
    const t = await this.db.team.findUnique({ where: { id } });
    if (!t) throw new NotFoundException();
    return t;
  }

  private async teamFixtures(id: string): Promise<Fixture[]> {
    const rows = await this.db.fixture.findMany({
      where: { OR: [{ homeTeamId: id }, { awayTeamId: id }] }, include: { homeTeam: true, awayTeam: true }, orderBy: { kickoff: 'asc' },
    });
    return rows.map(toFixture);
  }

  /** Overview + squad: next match, form, league position, season record, venue, coach. */
  @Get(':id')
  async overview(@Param('id') id: string) {
    await this.team(id);
    await this.sync.ensureTeam(id);
    const t = await this.team(id);
    const [venue, comps, fixtures, squadRows, injuries] = await Promise.all([
      t.venueId ? this.db.venue.findUnique({ where: { id: t.venueId } }) : null,
      this.sync.teamCompetitions(id),
      this.teamFixtures(id),
      this.db.squadMember.findMany({ where: { teamId: id } }),
      this.db.injury.findMany({ where: { teamId: id } }),
    ]);
    const now = new Date().toISOString();
    const next = fixtures.find((f) => f.kickoff >= now && !FINISHED.includes(f.status)) ?? null;
    const league = comps.find((c) => c.type === 'LEAGUE') ?? null;

    let position = null;
    if (league) {
      const season = await this.db.season.findFirst({ where: { competitionId: league.id, isCurrent: true }, orderBy: { year: 'desc' } });
      const row = season ? await this.db.standing.findFirst({ where: { seasonId: season.id, teamId: id } }) : null;
      if (row) position = { competition: toCompetition(league), row: toStandingRow(row, toTeam(t)) };
    }

    // Season record from finished fixtures we hold in this team's league season.
    const leagueSeason = league ? await this.db.season.findFirst({ where: { competitionId: league.id, isCurrent: true }, orderBy: { year: 'desc' } }) : null;
    const played = fixtures.filter((f) => FINISHED.includes(f.status) && (!leagueSeason || f.seasonId === leagueSeason.id));
    const rec = { played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, cleanSheets: 0 };
    for (const f of played) {
      const home = f.homeTeam.id === id;
      const gf = (home ? f.score.home : f.score.away) ?? 0, ga = (home ? f.score.away : f.score.home) ?? 0;
      rec.played++; rec.goalsFor += gf; rec.goalsAgainst += ga;
      if (gf > ga) rec.won++; else if (gf === ga) rec.drawn++; else rec.lost++;
      if (ga === 0) rec.cleanSheets++;
    }

    const players = new Map((await this.db.player.findMany({ where: { id: { in: [...squadRows.map((s) => s.playerId), ...injuries.map((i) => i.playerId)] } } })).map((p) => [p.id, toPlayer(p)]));
    const injured = new Set(injuries.map((i) => i.playerId));
    const squad = POS_ORDER.map((pos) => ({
      position: pos,
      players: squadRows.filter((s) => (s.position ?? players.get(s.playerId)?.position) === pos)
        .map((s) => ({ player: players.get(s.playerId)!, number: s.number, injured: injured.has(s.playerId) }))
        .filter((x) => x.player).sort((a, b) => (a.number ?? 99) - (b.number ?? 99)),
    })).filter((g) => g.players.length);

    return {
      team: toTeam(t), founded: t.founded, coach: t.coachName, country: t.country,
      venue: venue ? { id: venue.id, name: venue.name, city: venue.city, capacity: venue.capacity, imageUrl: venue.imageUrl } : null,
      competitions: comps.map(toCompetition), nextFixture: next, form: teamForm(id, fixtures, 5, now), position,
      seasonRecord: leagueSeason ? { season: leagueSeason.label, ...rec } : null, squad,
    };
  }

  @Get(':id/fixtures')
  async fixtures(@Param('id') id: string) {
    await this.team(id);
    await this.sync.ensureTeam(id);
    const all = await this.teamFixtures(id);
    const comps = new Map((await this.db.competition.findMany({ where: { id: { in: [...new Set(all.map((f) => f.competitionId))] } } })).map((c) => [c.id, toCompetition(c)]));
    const now = new Date().toISOString();
    const tag = (f: Fixture) => ({ ...f, competitionName: comps.get(f.competitionId)?.name ?? '' });
    return {
      results: all.filter((f) => FINISHED.includes(f.status)).reverse().map(tag),
      upcoming: all.filter((f) => !FINISHED.includes(f.status) && (f.kickoff >= now || !['SCHEDULED', 'TBD'].includes(f.status))).map(tag),
    };
  }

  @Get(':id/transfers')
  async transfers(@Param('id') id: string) {
    await this.team(id);
    await this.sync.ensureTeam(id);
    const rows = await this.db.transfer.findMany({ where: { OR: [{ fromTeamId: id }, { toTeamId: id }] }, orderBy: { date: 'desc' }, take: 100 });
    const players = new Map((await this.db.player.findMany({ where: { id: { in: rows.map((r) => r.playerId) } } })).map((p) => [p.id, toPlayer(p)]));
    const teams = new Map((await this.db.team.findMany({ where: { id: { in: rows.flatMap((r) => [r.fromTeamId, r.toTeamId]).filter((x): x is string => !!x) } } })).map((t) => [t.id, toTeam(t)]));
    const map = (r: (typeof rows)[number]) => ({ id: r.id, date: r.date.toISOString().slice(0, 10), type: r.type, player: players.get(r.playerId) ?? null, from: r.fromTeamId ? teams.get(r.fromTeamId) ?? null : null, to: r.toTeamId ? teams.get(r.toTeamId) ?? null : null });
    return { in: rows.filter((r) => r.toTeamId === id).map(map), out: rows.filter((r) => r.fromTeamId === id).map(map) };
  }

  @Get(':id/injuries')
  async injuries(@Param('id') id: string) {
    await this.team(id);
    await this.sync.ensureTeam(id);
    const rows = await this.db.injury.findMany({ where: { teamId: id }, orderBy: { date: 'desc' } });
    const players = new Map((await this.db.player.findMany({ where: { id: { in: rows.map((r) => r.playerId) } } })).map((p) => [p.id, toPlayer(p)]));
    return rows.map((r) => ({ id: r.id, player: players.get(r.playerId) ?? null, type: r.type, reason: r.reason, date: r.date?.toISOString().slice(0, 10) ?? null }));
  }
}
