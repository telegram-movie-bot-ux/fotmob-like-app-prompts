import type {
  Competition, CompetitionType, EventType, Fixture, Lineup, LineupPlayer, MatchEvent, MatchStatus,
  Position, Season, StandingRow, StatKey, Team, TeamMatchStat, Venue,
} from '@pitchside/core';
import type { FixtureBundle, StandingsBundle } from '../football-provider';
import { stableEventId } from '../event-id';
import type { AfEvent, AfFixtureItem, AfLineup, AfStandingsItem, AfTeamRef } from './types';

export const PROVIDER = 'api-football';

const STATUS: Record<string, MatchStatus> = {
  TBD: 'TBD', NS: 'SCHEDULED', '1H': 'LIVE_1H', HT: 'HALF_TIME', '2H': 'LIVE_2H', ET: 'EXTRA_TIME',
  BT: 'BREAK_ET', P: 'PENALTIES', SUSP: 'SUSPENDED', INT: 'INTERRUPTED', FT: 'FINISHED',
  AET: 'FINISHED_AET', PEN: 'FINISHED_PEN', PST: 'POSTPONED', CANC: 'CANCELLED', ABD: 'ABANDONED',
  AWD: 'FINISHED', WO: 'FINISHED', LIVE: 'LIVE_2H',
};
export const mapStatus = (short: string): MatchStatus => STATUS[short] ?? 'TBD';

/** API-Football league ids shown first in lists. Lower = higher. */
const PRIORITY: Record<number, number> = {
  1: 1, 4: 2, 2: 3, 3: 4, 848: 5, 9: 6, 6: 7, 5: 8,          // World Cup, Euro, UCL, UEL, UECL, Copa América, AFCON, Nations League
  39: 10, 140: 11, 135: 12, 78: 13, 61: 14,                 // top 5 leagues
  45: 20, 143: 21, 137: 22, 81: 23, 66: 24,                 // their main cups
  88: 30, 94: 31, 203: 32, 144: 33, 179: 34, 253: 35, 71: 36, 128: 37, 307: 38, 262: 39,
  40: 40, 41: 41, 136: 42, 79: 43, 62: 44, 141: 45,
};

const INTERNATIONAL_RE = /world cup|euro championship|^euro\b|nations league|copa am[eé]rica|africa cup|asian cup|gold cup|friendlies(?! clubs)|qualification|olympic/i;
const CUP_RE = /cup|copa|coupe|pokal|coppa|ta[çc]a|trophy|shield|super ?cup|champions league|europa|conference league|libertadores|sudamericana|fa trophy|beker/i;

export function competitionType(name: string, country: string): CompetitionType {
  if (country === 'World' && INTERNATIONAL_RE.test(name)) return 'INTERNATIONAL';
  if (CUP_RE.test(name)) return 'CUP';
  return 'LEAGUE';
}

export function mapCompetition(l: AfFixtureItem['league'] | AfStandingsItem['league']): Competition {
  return {
    id: String(l.id),
    name: l.name,
    type: competitionType(l.name, l.country),
    country: { code: null, name: l.country, flagUrl: l.flag },
    logoUrl: l.logo,
    gender: /women|\bW$|feminin|femen|frauen/i.test(l.name) ? 'WOMEN' : 'MEN',
    isYouth: /\bU-?\d{2}\b|youth|primavera|reserves|\bII\b/i.test(l.name),
    priority: PRIORITY[l.id] ?? 1000,
  };
}

export function mapSeason(l: { id: number; season: number }): Season {
  return { id: `${l.id}:${l.season}`, competitionId: String(l.id), year: l.season, label: String(l.season), isCurrent: true, startDate: null, endDate: null };
}

export function mapTeam(t: AfTeamRef, isNational = false): Team {
  return { id: String(t.id), name: t.name, shortName: t.name.length > 14 ? t.name.slice(0, 13) + '.' : t.name, code: null, logoUrl: t.logo, country: null, isNational, venueId: null };
}

export function mapVenue(v: AfFixtureItem['fixture']['venue']): Venue | null {
  if (v.id == null || !v.name) return null;
  return { id: String(v.id), name: v.name, city: v.city, capacity: null, imageUrl: null };
}

function mapEventType(e: AfEvent): EventType | null {
  const type = e.type.toLowerCase(), detail = e.detail.toLowerCase();
  if (type === 'goal') {
    if (detail.includes('own')) return 'OWN_GOAL';
    if (detail.includes('missed')) return 'PENALTY_MISSED';
    if (detail.includes('penalty')) return 'PENALTY_GOAL';
    return 'GOAL';
  }
  if (type === 'card') {
    if (detail.includes('second')) return 'SECOND_YELLOW';
    if (detail.includes('red')) return 'RED_CARD';
    return 'YELLOW_CARD';
  }
  if (type === 'subst') return 'SUBSTITUTION';
  if (type === 'var') return 'VAR';
  return null;
}

export function mapEvents(fixtureId: string, events: AfEvent[]): MatchEvent[] {
  const seen = new Map<string, number>();
  const out: MatchEvent[] = [];
  for (const e of events) {
    const type = mapEventType(e);
    if (!type) continue;
    const key = [e.time.elapsed, e.time.extra, e.team.id, e.player.id, e.type, e.detail].join('|');
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    out.push({
      id: stableEventId(PROVIDER, fixtureId, [e.time.elapsed, e.time.extra, e.team.id, e.player.id, e.type, e.detail], n),
      fixtureId,
      type,
      minute: e.time.elapsed,
      addedMinute: e.time.extra,
      teamId: String(e.team.id),
      // For "subst", API-Football's `player` is the player going off and `assist` the one coming on.
      playerId: e.player.id != null ? String(e.player.id) : null,
      playerName: e.player.name,
      relatedPlayerId: e.assist.id != null ? String(e.assist.id) : null,
      relatedPlayerName: e.assist.name,
      detail: e.comments ? `${e.detail} (${e.comments})` : e.detail,
    });
  }
  return out;
}

const POS: Record<string, Position> = { G: 'GK', D: 'DF', M: 'MF', F: 'FW' };

export function mapLineups(fixtureId: string, lineups: AfLineup[], ratings: Map<string, number>): Lineup[] {
  return lineups.map((l) => {
    const toPlayer = (starter: boolean) => (p: AfLineup['startXI'][number]): LineupPlayer => ({
      playerId: String(p.player.id),
      name: p.player.name,
      number: p.player.number,
      position: p.player.pos ? POS[p.player.pos] ?? null : null,
      grid: p.player.grid,
      rating: ratings.get(String(p.player.id)) ?? null,
      isStarter: starter,
    });
    return {
      fixtureId,
      teamId: String(l.team.id),
      formation: l.formation,
      coach: l.coach?.name ?? null,
      players: [...l.startXI.map(toPlayer(true)), ...l.substitutes.map(toPlayer(false))],
    };
  });
}

const STAT_KEYS: Record<string, StatKey> = {
  'Ball Possession': 'possession', 'Total Shots': 'shots_total', 'Shots on Goal': 'shots_on_target',
  'Shots off Goal': 'shots_off_target', 'Blocked Shots': 'shots_blocked', 'Shots insidebox': 'shots_inside_box',
  'Shots outsidebox': 'shots_outside_box', 'Corner Kicks': 'corners', Offsides: 'offsides', Fouls: 'fouls',
  'Yellow Cards': 'yellow_cards', 'Red Cards': 'red_cards', 'Goalkeeper Saves': 'saves', 'Total passes': 'passes_total',
  'Passes accurate': 'passes_accurate', 'Passes %': 'pass_accuracy', expected_goals: 'expected_goals',
};

export function mapStats(fixtureId: string, stats: NonNullable<AfFixtureItem['statistics']>): TeamMatchStat[] {
  return stats.map((s) => {
    const out: TeamMatchStat['stats'] = {};
    for (const { type, value } of s.statistics) {
      const key = STAT_KEYS[type];
      if (!key || value == null) continue;
      const n = typeof value === 'number' ? value : parseFloat(String(value).replace('%', ''));
      if (!Number.isNaN(n)) out[key] = n;
    }
    return { fixtureId, teamId: String(s.team.id), stats: out };
  });
}

export function mapFixture(item: AfFixtureItem): FixtureBundle {
  const f = item.fixture;
  const id = String(f.id);
  const comp = mapCompetition(item.league);
  const isNational = comp.type === 'INTERNATIONAL';
  const fixture: Fixture = {
    id,
    competitionId: comp.id,
    seasonId: `${item.league.id}:${item.league.season}`,
    round: item.league.round,
    kickoff: new Date(f.date).toISOString(),
    status: mapStatus(f.status.short),
    minute: f.status.elapsed,
    addedMinute: f.status.extra ?? null,
    homeTeam: mapTeam(item.teams.home, isNational),
    awayTeam: mapTeam(item.teams.away, isNational),
    score: { home: item.goals.home, away: item.goals.away },
    halfTimeScore: item.score.halftime,
    penaltyScore: item.score.penalty,
    aggregateScore: null,
    venueId: f.venue.id != null ? String(f.venue.id) : null,
    referee: f.referee,
    updatedAt: new Date().toISOString(),
  };
  const ratings = new Map<string, number>();
  for (const t of item.players ?? []) for (const p of t.players) {
    const r = p.statistics[0]?.games.rating;
    if (r) ratings.set(String(p.player.id), Number(r));
  }
  return {
    competition: comp,
    season: mapSeason(item.league),
    venue: mapVenue(f.venue),
    fixture,
    events: item.events ? mapEvents(id, item.events) : undefined,
    lineups: item.lineups?.length ? mapLineups(id, item.lineups, ratings) : undefined,
    stats: item.statistics?.length ? mapStats(id, item.statistics) : undefined,
  };
}

export function mapStandings(item: AfStandingsItem): StandingsBundle {
  const comp = mapCompetition(item.league);
  const season = mapSeason(item.league);
  const rows: StandingRow[] = item.league.standings.flatMap((group) => group.map((r) => ({
    competitionId: comp.id,
    seasonId: season.id,
    group: item.league.standings.length > 1 ? r.group : null,
    rank: r.rank,
    team: mapTeam(r.team),
    played: r.all.played,
    won: r.all.win,
    drawn: r.all.draw,
    lost: r.all.lose,
    goalsFor: r.all.goals.for,
    goalsAgainst: r.all.goals.against,
    goalDiff: r.goalsDiff,
    points: r.points,
    form: r.form,
    zone: r.description,
  })));
  return { competition: comp, season, rows };
}
