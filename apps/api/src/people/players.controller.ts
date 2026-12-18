import { BadRequestException, Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { profileMetrics, RADAR_METRICS, METRICS, metricValue, percentile, sumSeasons, type Lineup, type PlayerSeasonStats } from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { toFixture, toTeam } from '../ingest/store';
import { PeopleSyncService } from './people-sync.service';
import { hydrateSeasons, toPlayer } from './mappers';

@Controller('v1/players')
export class PlayersController {
  constructor(private readonly db: PrismaService, private readonly sync: PeopleSyncService) {}

  /** The player's main row this season (most minutes, league first) and its peers for percentiles. */
  private async primary(playerId: string) {
    const all = await hydrateSeasons(this.db, await this.db.playerSeasonStat.findMany({ where: { playerId } }));
    const year = Math.max(0, ...all.map((s) => s.season));
    const current = all.filter((s) => s.season === year);
    const main = [...current].sort((a, b) => Number(b.competition.type === 'LEAGUE') - Number(a.competition.type === 'LEAGUE') || b.minutes - a.minutes)[0] ?? null;
    const peers = main ? await hydrateSeasons(this.db, await this.db.playerSeasonStat.findMany({ where: { competitionId: main.competition.id, seasonYear: main.season } })) : [];
    return { all, year, current, main, peers };
  }

  @Get('compare')
  async compare(@Query('ids') ids = '') {
    const list = [...new Set(ids.split(',').map((s) => s.trim()).filter(Boolean))];
    if (list.length < 2 || list.length > 3) throw new BadRequestException('give 2 or 3 player ids');
    await Promise.all(list.map((id) => this.sync.ensurePlayer(id)));
    const rows = await Promise.all(list.map(async (id) => {
      const p = await this.db.player.findUnique({ where: { id } });
      if (!p) throw new NotFoundException(`player ${id}`);
      const { main, peers, current } = await this.primary(id);
      return { player: toPlayer(p), main, peers, total: sumSeasons(current) };
    }));
    // Same axes for everyone: the first player's position.
    const keys = RADAR_METRICS[rows[0].main?.position ?? rows[0].player.position ?? 'MF'];
    return {
      metrics: keys.map((k) => METRICS[k]),
      players: rows.map((r) => ({
        player: r.player, team: r.main?.team ?? null, competition: r.main?.competition ?? null, total: r.total,
        values: keys.map((k) => ({ key: k, value: r.main ? metricValue(r.main, k) : null, percentile: r.main ? percentile(r.main, r.peers, k) : null })),
      })),
    };
  }

  @Get(':id')
  async profile(@Param('id') id: string) {
    if (!(await this.db.player.findUnique({ where: { id } }))) throw new NotFoundException();
    await this.sync.ensurePlayer(id);
    const p = (await this.db.player.findUnique({ where: { id } }))!;
    const { all, year, current, main, peers } = await this.primary(id);

    const squad = await this.db.squadMember.findFirst({ where: { playerId: id } });
    const teamRow = squad ? await this.db.team.findUnique({ where: { id: squad.teamId } }) : null;

    // Match-by-match ratings from stored lineups (jsonb containment, GIN-indexed).
    const lineups = await this.db.$queryRaw<{ fixtureId: string; teamId: string; players: Lineup['players'] }[]>(Prisma.sql`
      SELECT "fixtureId", "teamId", "players" FROM "Lineup" WHERE "players" @> ${JSON.stringify([{ playerId: id }])}::jsonb`);
    const fx = new Map((await this.db.fixture.findMany({ where: { id: { in: lineups.map((l) => l.fixtureId) } }, include: { homeTeam: true, awayTeam: true } })).map((f) => [f.id, toFixture(f)]));
    const events = await this.db.matchEvent.findMany({ where: { fixtureId: { in: lineups.map((l) => l.fixtureId) }, OR: [{ playerId: id }, { relatedPlayerId: id }] } });
    const matches = lineups.map((l) => {
      const f = fx.get(l.fixtureId);
      const me = l.players.find((x) => x.playerId === id)!;
      if (!f) return null;
      const home = f.homeTeam.id === l.teamId;
      const ev = events.filter((e) => e.fixtureId === l.fixtureId);
      return {
        fixtureId: f.id, kickoff: f.kickoff, opponent: home ? f.awayTeam : f.homeTeam, wasHome: home,
        score: f.score, rating: me.rating, started: me.isStarter,
        goals: ev.filter((e) => e.playerId === id && (e.type === 'GOAL' || e.type === 'PENALTY_GOAL')).length,
        assists: ev.filter((e) => e.relatedPlayerId === id && e.type === 'GOAL').length,
      };
    }).filter((m): m is NonNullable<typeof m> => !!m && m.rating != null).sort((a, b) => b.kickoff.localeCompare(a.kickoff)).slice(0, 15);

    const [transfers, trophies, injuries] = await Promise.all([
      this.db.transfer.findMany({ where: { playerId: id }, orderBy: { date: 'desc' } }),
      this.db.playerTrophy.findMany({ where: { playerId: id }, orderBy: { season: 'desc' } }),
      this.db.injury.findMany({ where: { playerId: id } }),
    ]);
    const tIds = transfers.flatMap((t) => [t.fromTeamId, t.toTeamId]).filter((x): x is string => !!x);
    const teams = new Map((await this.db.team.findMany({ where: { id: { in: tIds } } })).map((t) => [t.id, toTeam(t)]));

    const career = [...all].sort((a, b) => b.season - a.season || b.minutes - a.minutes);
    return {
      player: toPlayer(p),
      team: teamRow ? toTeam(teamRow) : main?.team ?? null,
      number: squad?.number ?? null,
      season: { year, total: sumSeasons(current), byCompetition: current },
      metrics: main ? { competition: main.competition, peers: peers.filter((x) => x.position === main.position && x.minutes >= 450).length, rows: profileMetrics(main, peers) } : null,
      matches,
      career: career.map((c: PlayerSeasonStats) => ({ season: c.season, team: c.team, competition: c.competition, appearances: c.appearances, minutes: c.minutes, goals: c.goals, assists: c.assists, rating: c.rating })),
      transfers: transfers.map((t) => ({ id: t.id, date: t.date.toISOString().slice(0, 10), type: t.type, from: t.fromTeamId ? teams.get(t.fromTeamId) ?? null : null, to: t.toTeamId ? teams.get(t.toTeamId) ?? null : null })),
      trophies: trophies.map(({ league, country, season, place }) => ({ league, country, season, place })),
      injuries: injuries.map((i) => ({ type: i.type, reason: i.reason, date: i.date?.toISOString().slice(0, 10) ?? null })),
    };
  }
}
