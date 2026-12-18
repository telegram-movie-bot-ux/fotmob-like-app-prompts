import type { InjuryRecord, Player, PlayerSeasonStats, Position, TeamProfile, TransferRecord, TrophyRecord } from '@pitchside/core';
import { mapCompetition, mapTeam } from './mapper';
import type { AfInjury, AfPlayerStatsItem, AfSquad, AfTeamInfo, AfTransfers } from './types';

const POSITION: Record<string, Position> = { Goalkeeper: 'GK', Defender: 'DF', Midfielder: 'MF', Attacker: 'FW', G: 'GK', D: 'DF', M: 'MF', F: 'FW' };
export const mapPosition = (p: string | null | undefined): Position | null => (p ? POSITION[p] ?? null : null);

const n = (v: number | null | undefined) => v ?? 0;

export function mapTeamProfile(info: AfTeamInfo, squad: AfSquad | undefined): TeamProfile {
  const team = { ...mapTeam({ id: info.team.id, name: info.team.name, logo: info.team.logo }, info.team.national), code: info.team.code, country: info.team.country };
  return {
    team,
    founded: info.team.founded,
    venue: info.venue.id != null && info.venue.name ? { id: String(info.venue.id), name: info.venue.name, city: info.venue.city, capacity: info.venue.capacity, imageUrl: info.venue.image } : null,
    coach: null,
    squad: (squad?.players ?? []).map((p) => ({
      player: { id: String(p.id), name: p.name, firstName: null, lastName: null, birthDate: null, nationality: null, heightCm: null, photoUrl: p.photo, position: mapPosition(p.position) },
      number: p.number,
      position: mapPosition(p.position),
    })),
  };
}

export function mapTransfers(items: AfTransfers[]): TransferRecord[] {
  const out: TransferRecord[] = [];
  for (const it of items) for (const t of it.transfers) {
    const player: Player = { id: String(it.player.id), name: it.player.name, firstName: null, lastName: null, birthDate: null, nationality: null, heightCm: null, photoUrl: null, position: null };
    out.push({
      id: `${it.player.id}:${t.date}:${t.teams.out?.id ?? ''}:${t.teams.in?.id ?? ''}`,
      player, date: t.date,
      from: t.teams.out?.id ? mapTeam(t.teams.out) : null,
      to: t.teams.in?.id ? mapTeam(t.teams.in) : null,
      type: t.type,
    });
  }
  return out;
}

export function mapInjuries(items: AfInjury[]): InjuryRecord[] {
  return items.map((i) => ({
    id: `${i.player.id}:${i.fixture.id ?? i.fixture.date ?? ''}`,
    player: { id: String(i.player.id), name: i.player.name, firstName: null, lastName: null, birthDate: null, nationality: null, heightCm: null, photoUrl: i.player.photo, position: null },
    team: mapTeam(i.team),
    date: i.fixture.date,
    type: i.player.type,
    reason: i.player.reason,
  }));
}

export function mapPlayer(p: AfPlayerStatsItem['player'], position: Position | null): Player {
  const h = p.height ? parseInt(p.height, 10) : NaN;
  return {
    id: String(p.id), name: p.name, firstName: p.firstname, lastName: p.lastname, birthDate: p.birth?.date ?? null,
    nationality: p.nationality, heightCm: Number.isNaN(h) ? null : h, photoUrl: p.photo, position,
  };
}

/** One row per (team, competition) the player has numbers for. Rows with no league id are skipped. */
export function mapPlayerSeasons(item: AfPlayerStatsItem): PlayerSeasonStats[] {
  const firstPos = mapPosition(item.statistics.find((s) => s.games.position)?.games.position);
  const player = mapPlayer(item.player, firstPos);
  return item.statistics.filter((s) => s.league.id != null).map((s) => {
    const position = mapPosition(s.games.position) ?? firstPos;
    return {
      player, team: mapTeam(s.team),
      competition: mapCompetition({ id: s.league.id!, name: s.league.name, country: s.league.country ?? 'World', logo: s.league.logo, flag: s.league.flag, season: s.league.season, round: null }),
      season: s.league.season, position,
      appearances: n(s.games.appearences), starts: n(s.games.lineups), minutes: n(s.games.minutes),
      goals: n(s.goals.total), assists: n(s.goals.assists), rating: s.games.rating ? Math.round(parseFloat(s.games.rating) * 100) / 100 : null,
      shots: n(s.shots.total), shotsOnTarget: n(s.shots.on), keyPasses: n(s.passes.key), passes: n(s.passes.total),
      passAccuracy: s.passes.accuracy, tackles: n(s.tackles.total), interceptions: n(s.tackles.interceptions),
      duels: n(s.duels.total), duelsWon: n(s.duels.won), dribbles: n(s.dribbles.attempts), dribblesWon: n(s.dribbles.success),
      yellow: n(s.cards.yellow), red: n(s.cards.red) + n(s.cards.yellowred), saves: n(s.goals.saves), conceded: n(s.goals.conceded), cleanSheets: null,
    };
  });
}

export const mapTrophies = (t: TrophyRecord[]): TrophyRecord[] => t.map(({ league, country, season, place }) => ({ league, country, season, place }));
