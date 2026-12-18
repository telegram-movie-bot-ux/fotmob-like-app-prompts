import type { Competition as CompRow, Player as PlayerRow, PlayerSeasonStat, Team as TeamRow } from '@prisma/client';
import { ageOn, type Player, type PlayerSeasonStats, type Position } from '@pitchside/core';
import { PrismaService } from '../common/prisma.service';
import { toTeam } from '../ingest/store';
import { toCompetition } from '../competitions/competitions.controller';

export function toPlayer(p: PlayerRow): Player & { age: number | null } {
  const birthDate = p.birthDate ? p.birthDate.toISOString().slice(0, 10) : null;
  return {
    id: p.id, name: p.name, firstName: p.firstName, lastName: p.lastName, birthDate, nationality: p.nationality,
    heightCm: p.heightCm, photoUrl: p.photoUrl, position: p.position as Position | null, age: ageOn(birthDate),
  };
}

/** Turns stat rows into PlayerSeasonStats, loading the players/teams/competitions they reference in 3 queries. */
export async function hydrateSeasons(db: PrismaService, rows: PlayerSeasonStat[]): Promise<PlayerSeasonStats[]> {
  const uniq = (a: string[]) => [...new Set(a)];
  const [players, teams, comps] = await Promise.all([
    db.player.findMany({ where: { id: { in: uniq(rows.map((r) => r.playerId)) } } }),
    db.team.findMany({ where: { id: { in: uniq(rows.map((r) => r.teamId)) } } }),
    db.competition.findMany({ where: { id: { in: uniq(rows.map((r) => r.competitionId)) } } }),
  ]);
  const pm = new Map(players.map((p: PlayerRow) => [p.id, toPlayer(p)]));
  const tm = new Map(teams.map((t: TeamRow) => [t.id, toTeam(t)]));
  const cm = new Map(comps.map((c: CompRow) => [c.id, toCompetition(c)]));
  return rows.filter((r) => pm.has(r.playerId) && tm.has(r.teamId) && cm.has(r.competitionId)).map((r) => ({
    player: pm.get(r.playerId)!, team: tm.get(r.teamId)!, competition: cm.get(r.competitionId)!, season: r.seasonYear,
    position: (r.position as Position | null) ?? (pm.get(r.playerId)!.position ?? null),
    appearances: r.appearances, starts: r.starts, minutes: r.minutes, goals: r.goals, assists: r.assists, rating: r.rating,
    shots: r.shots, shotsOnTarget: r.shotsOnTarget, keyPasses: r.keyPasses, passes: r.passes, passAccuracy: r.passAccuracy,
    tackles: r.tackles, interceptions: r.interceptions, duels: r.duels, duelsWon: r.duelsWon, dribbles: r.dribbles,
    dribblesWon: r.dribblesWon, yellow: r.yellow, red: r.red, saves: r.saves, conceded: r.conceded, cleanSheets: r.cleanSheets,
  }));
}
