import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizeName, type Competition, type Fixture, type InjuryRecord, type Lineup, type MatchEvent, type Player, type PlayerSeasonStats, type Season, type StandingRow, type Team, type TeamMatchStat, type TeamProfile, type TransferRecord, type TrophyRecord, type Venue } from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import type { FixtureBundle, StandingsBundle } from '../providers/football-provider';

type Kind = 'competition' | 'season' | 'team' | 'venue' | 'player' | 'fixture';

/**
 * Writes provider bundles into Pitchside's tables. Provider ids are mapped to
 * our own ids through ExternalRef (cached in memory), so a second provider can
 * later be linked to the same teams/players.
 */
@Injectable()
export class IngestStore {
  private refCache = new Map<string, string>();
  private touched = new Map<string, number>(); // skip rewriting static entities every poll

  constructor(private readonly db: PrismaService) {}

  private async ref(provider: string, kind: Kind, externalId: string, create: () => Promise<string>): Promise<string> {
    const key = `${provider}|${kind}|${externalId}`;
    const cached = this.refCache.get(key);
    if (cached) return cached;
    const found = await this.db.externalRef.findUnique({ where: { provider_kind_externalId: { provider, kind, externalId } } });
    let id = found?.internalId;
    if (!id) {
      id = await create();
      await this.db.externalRef.upsert({
        where: { provider_kind_externalId: { provider, kind, externalId } },
        create: { provider, kind, externalId, internalId: id },
        update: {},
      });
    }
    this.refCache.set(key, id);
    return id;
  }

  /** True if this entity was written in the last `ms`; marks it written. */
  private fresh(key: string, ms = 6 * 3_600_000): boolean {
    const t = this.touched.get(key);
    const now = Date.now();
    if (t && now - t < ms) return true;
    this.touched.set(key, now);
    return false;
  }

  async competition(provider: string, c: Competition): Promise<string> {
    const data = { name: c.name, type: c.type, countryCode: c.country.code, countryName: c.country.name, countryFlag: c.country.flagUrl, logoUrl: c.logoUrl, gender: c.gender, isYouth: c.isYouth, priority: c.priority };
    const id = await this.ref(provider, 'competition', c.id, async () => (await this.db.competition.create({ data })).id);
    if (!this.fresh(`c:${id}`)) await this.db.competition.update({ where: { id }, data });
    return id;
  }

  async season(provider: string, s: Season, competitionId: string): Promise<string> {
    return this.ref(provider, 'season', s.id, async () => (await this.db.season.upsert({
      where: { competitionId_year: { competitionId, year: s.year } },
      create: { competitionId, year: s.year, label: s.label, isCurrent: s.isCurrent },
      update: { isCurrent: s.isCurrent },
    })).id);
  }

  async venue(provider: string, v: Venue): Promise<string> {
    const data = { name: v.name, city: v.city, capacity: v.capacity, imageUrl: v.imageUrl };
    const id = await this.ref(provider, 'venue', v.id, async () => (await this.db.venue.create({ data })).id);
    if (!this.fresh(`v:${id}`)) await this.db.venue.update({ where: { id }, data });
    return id;
  }

  async team(provider: string, t: Team): Promise<string> {
    const data = { name: t.name, searchName: normalizeName(t.name), shortName: t.shortName, code: t.code, logoUrl: t.logoUrl, isNational: t.isNational, ...(t.country ? { country: t.country } : {}) };
    const id = await this.ref(provider, 'team', t.id, async () => (await this.db.team.create({ data })).id);
    if (!this.fresh(`t:${id}`)) await this.db.team.update({ where: { id }, data });
    return id;
  }

  async player(provider: string, externalId: string, name: string | null): Promise<string> {
    return this.ref(provider, 'player', externalId, async () => (await this.db.player.create({ data: { name: name ?? 'Unknown', searchName: normalizeName(name ?? '') } })).id);
  }

  private async optPlayer(provider: string, id: string | null, name: string | null) {
    return id ? this.player(provider, id, name) : null;
  }

  /** Writes one fixture bundle. Returns the fixture and its events with Pitchside ids. */
  async saveBundle(provider: string, b: FixtureBundle): Promise<{ fixture: Fixture; events: MatchEvent[] | null }> {
    const competitionId = await this.competition(provider, b.competition);
    const seasonId = b.season ? await this.season(provider, b.season, competitionId) : null;
    const venueId = b.venue ? await this.venue(provider, b.venue) : null;
    const homeTeamId = await this.team(provider, b.fixture.homeTeam);
    const awayTeamId = await this.team(provider, b.fixture.awayTeam);
    const teamMap = new Map([[b.fixture.homeTeam.id, homeTeamId], [b.fixture.awayTeam.id, awayTeamId]]);

    const f = b.fixture;
    const data = {
      competitionId, seasonId, round: f.round, kickoff: new Date(f.kickoff), status: f.status, minute: f.minute, addedMinute: f.addedMinute,
      homeTeamId, awayTeamId, homeScore: f.score.home, awayScore: f.score.away, homeHt: f.halfTimeScore.home, awayHt: f.halfTimeScore.away,
      homePen: f.penaltyScore.home, awayPen: f.penaltyScore.away, homeAgg: f.aggregateScore?.home ?? null, awayAgg: f.aggregateScore?.away ?? null,
      venueId, referee: f.referee,
    };
    const fixtureId = await this.ref(provider, 'fixture', f.id, async () => (await this.db.fixture.create({ data })).id);
    const row = await this.db.fixture.update({ where: { id: fixtureId }, data, include: { homeTeam: true, awayTeam: true } });

    let events: MatchEvent[] | null = null;
    if (b.events) events = await this.saveEvents(provider, fixtureId, b.events, teamMap);
    if (b.lineups) await this.saveLineups(provider, fixtureId, b.lineups, teamMap);
    if (b.stats) await this.saveStats(fixtureId, b.stats, teamMap);

    return { fixture: toFixture(row), events };
  }

  private async saveEvents(provider: string, fixtureId: string, events: MatchEvent[], teams: Map<string, string>): Promise<MatchEvent[]> {
    const mapped: MatchEvent[] = [];
    for (const e of events) {
      mapped.push({
        ...e,
        id: `${provider}:${e.id}`,
        fixtureId,
        teamId: teams.get(e.teamId) ?? e.teamId,
        playerId: await this.optPlayer(provider, e.playerId, e.playerName),
        relatedPlayerId: await this.optPlayer(provider, e.relatedPlayerId, e.relatedPlayerName),
      });
    }
    // The provider's list is the truth: drop events it no longer reports (e.g. goal ruled out by VAR).
    await this.db.$transaction([
      this.db.matchEvent.deleteMany({ where: { fixtureId, id: { notIn: mapped.map((e) => e.id) } } }),
      ...mapped.map((e) => this.db.matchEvent.upsert({ where: { id: e.id }, create: e, update: e })),
    ]);
    return mapped;
  }

  private async saveLineups(provider: string, fixtureId: string, lineups: Lineup[], teams: Map<string, string>) {
    for (const l of lineups) {
      const teamId = teams.get(l.teamId) ?? (await this.ref(provider, 'team', l.teamId, async () => l.teamId));
      const players = [];
      for (const p of l.players) players.push({ ...p, playerId: await this.player(provider, p.playerId, p.name) });
      const data = { formation: l.formation, coach: l.coach, players: players as unknown as Prisma.InputJsonValue };
      await this.db.lineup.upsert({ where: { fixtureId_teamId: { fixtureId, teamId } }, create: { fixtureId, teamId, ...data }, update: data });
      if (l.coach && !this.fresh(`coach:${teamId}:${l.coach}`)) await this.db.team.update({ where: { id: teamId }, data: { coachName: l.coach } }).catch(() => {});
    }
  }

  private async saveStats(fixtureId: string, stats: TeamMatchStat[], teams: Map<string, string>) {
    for (const s of stats) {
      const teamId = teams.get(s.teamId);
      if (!teamId) continue;
      const data = { stats: s.stats as Prisma.InputJsonValue };
      await this.db.teamMatchStat.upsert({ where: { fixtureId_teamId: { fixtureId, teamId } }, create: { fixtureId, teamId, ...data }, update: data });
    }
  }

  async saveStandings(provider: string, b: StandingsBundle) {
    const competitionId = await this.competition(provider, b.competition);
    const seasonId = await this.season(provider, b.season, competitionId);
    const rows = [];
    for (const r of b.rows) rows.push({ ...r, teamId: await this.team(provider, r.team) });
    await this.db.$transaction([
      this.db.standing.deleteMany({ where: { seasonId } }),
      this.db.standing.createMany({ data: rows.map((r) => ({
        competitionId, seasonId, group: r.group ?? '', rank: r.rank, teamId: r.teamId, played: r.played, won: r.won, drawn: r.drawn,
        lost: r.lost, goalsFor: r.goalsFor, goalsAgainst: r.goalsAgainst, points: r.points, form: r.form, zone: r.zone,
      })) }),
    ]);
  }

  /* ---------- People ---------- */

  /** Player with full bio (overwrites the name-only row created from events). */
  async playerBio(provider: string, p: Player): Promise<string> {
    const id = await this.player(provider, p.id, p.name);
    const data: Record<string, unknown> = { name: p.name, searchName: normalizeName(p.name) };
    if (p.firstName) data.firstName = p.firstName;
    if (p.lastName) data.lastName = p.lastName;
    if (p.birthDate) data.birthDate = new Date(p.birthDate);
    if (p.nationality) data.nationality = p.nationality;
    if (p.heightCm) data.heightCm = p.heightCm;
    if (p.photoUrl) data.photoUrl = p.photoUrl;
    if (p.position) data.position = p.position;
    if (!this.fresh(`pb:${id}:${Object.keys(data).length}`, 3_600_000)) await this.db.player.update({ where: { id }, data });
    return id;
  }

  async saveTeamProfile(provider: string, prof: TeamProfile): Promise<string> {
    const teamId = await this.team(provider, prof.team);
    const venueId = prof.venue ? await this.venue(provider, prof.venue) : null;
    await this.db.team.update({ where: { id: teamId }, data: { founded: prof.founded, venueId, ...(prof.coach ? { coachName: prof.coach } : {}), ...(prof.team.country ? { country: prof.team.country } : {}) } });
    const members = [];
    for (const s of prof.squad) members.push({ teamId, playerId: await this.playerBio(provider, s.player), number: s.number, position: s.position });
    await this.db.$transaction([
      this.db.squadMember.deleteMany({ where: { teamId } }),
      // A player belongs to one current squad: drop them from any other club's list.
      this.db.squadMember.deleteMany({ where: { playerId: { in: members.map((m) => m.playerId) } } }),
      this.db.squadMember.createMany({ data: members, skipDuplicates: true }),
    ]);
    return teamId;
  }

  async savePlayerSeasons(provider: string, rows: PlayerSeasonStats[]) {
    for (const r of rows) {
      const playerId = await this.playerBio(provider, r.player);
      const teamId = await this.team(provider, r.team);
      const competitionId = await this.competition(provider, r.competition);
      const key = { playerId, teamId, competitionId, seasonYear: r.season };
      const data = {
        position: r.position, appearances: r.appearances, starts: r.starts, minutes: r.minutes, goals: r.goals, assists: r.assists, rating: r.rating,
        shots: r.shots, shotsOnTarget: r.shotsOnTarget, keyPasses: r.keyPasses, passes: r.passes, passAccuracy: r.passAccuracy, tackles: r.tackles,
        interceptions: r.interceptions, duels: r.duels, duelsWon: r.duelsWon, dribbles: r.dribbles, dribblesWon: r.dribblesWon, yellow: r.yellow,
        red: r.red, saves: r.saves, conceded: r.conceded, cleanSheets: r.cleanSheets,
      };
      await this.db.playerSeasonStat.upsert({ where: { playerId_teamId_competitionId_seasonYear: key }, create: { ...key, ...data }, update: data });
    }
  }

  async saveTransfers(provider: string, list: TransferRecord[]) {
    for (const t of list) {
      const data = {
        playerId: await this.player(provider, t.player.id, t.player.name),
        date: new Date(t.date),
        fromTeamId: t.from ? await this.team(provider, t.from) : null,
        toTeamId: t.to ? await this.team(provider, t.to) : null,
        type: t.type,
      };
      await this.db.transfer.upsert({ where: { id: `${provider}:${t.id}` }, create: { id: `${provider}:${t.id}`, ...data }, update: data });
    }
  }

  /** Replaces a team's current injury list. */
  async saveInjuries(provider: string, teamId: string, list: InjuryRecord[]) {
    const rows = [];
    for (const i of list) rows.push({ id: `${provider}:${i.id}`, playerId: await this.playerBio(provider, i.player), teamId, date: i.date ? new Date(i.date) : null, type: i.type, reason: i.reason });
    await this.db.$transaction([this.db.injury.deleteMany({ where: { teamId } }), this.db.injury.createMany({ data: rows, skipDuplicates: true })]);
  }

  async saveTrophies(playerId: string, list: TrophyRecord[]) {
    await this.db.$transaction([
      this.db.playerTrophy.deleteMany({ where: { playerId } }),
      this.db.playerTrophy.createMany({ data: list.map((t) => ({ playerId, ...t })), skipDuplicates: true }),
    ]);
  }

  async externalPlayerId(provider: string, internalId: string): Promise<string | null> {
    const r = await this.db.externalRef.findFirst({ where: { provider, kind: 'player', internalId } });
    return r?.externalId ?? null;
  }

  /** Provider's id for one of our fixtures (to request details). */
  async externalFixtureId(provider: string, internalId: string): Promise<string | null> {
    const r = await this.db.externalRef.findFirst({ where: { provider, kind: 'fixture', internalId } });
    return r?.externalId ?? null;
  }

  async externalTeamId(provider: string, internalId: string): Promise<string | null> {
    const r = await this.db.externalRef.findFirst({ where: { provider, kind: 'team', internalId } });
    return r?.externalId ?? null;
  }

  async externalCompetitionId(provider: string, internalId: string): Promise<string | null> {
    const r = await this.db.externalRef.findFirst({ where: { provider, kind: 'competition', internalId } });
    return r?.externalId ?? null;
  }
}

type FixtureRow = Prisma.FixtureGetPayload<{ include: { homeTeam: true; awayTeam: true } }>;

export function toTeam(t: { id: string; name: string; shortName: string; code: string | null; logoUrl: string | null; country: string | null; isNational: boolean; venueId: string | null }): Team {
  return { id: t.id, name: t.name, shortName: t.shortName, code: t.code, logoUrl: t.logoUrl, country: t.country, isNational: t.isNational, venueId: t.venueId };
}

export function toFixture(r: FixtureRow): Fixture {
  return {
    id: r.id, competitionId: r.competitionId, seasonId: r.seasonId, round: r.round, kickoff: r.kickoff.toISOString(),
    status: r.status as Fixture['status'], minute: r.minute, addedMinute: r.addedMinute,
    homeTeam: toTeam(r.homeTeam), awayTeam: toTeam(r.awayTeam),
    score: { home: r.homeScore, away: r.awayScore }, halfTimeScore: { home: r.homeHt, away: r.awayHt },
    penaltyScore: { home: r.homePen, away: r.awayPen },
    aggregateScore: r.homeAgg != null || r.awayAgg != null ? { home: r.homeAgg, away: r.awayAgg } : null,
    venueId: r.venueId, referee: r.referee, updatedAt: r.updatedAt.toISOString(),
  };
}

export function toStandingRow(r: Prisma.StandingGetPayload<{}>, team: Team): StandingRow {
  return {
    competitionId: r.competitionId, seasonId: r.seasonId, group: r.group || null, rank: r.rank, team, played: r.played, won: r.won,
    drawn: r.drawn, lost: r.lost, goalsFor: r.goalsFor, goalsAgainst: r.goalsAgainst, goalDiff: r.goalsFor - r.goalsAgainst,
    points: r.points, form: r.form, zone: r.zone,
  };
}
