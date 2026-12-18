/**
 * Pitchside's normalized football domain. Every data provider is mapped into
 * these shapes, so apps never see a provider's raw format.
 */

export type ID = string;

export type MatchStatus =
  | 'SCHEDULED'
  | 'LIVE_1H'
  | 'HALF_TIME'
  | 'LIVE_2H'
  | 'EXTRA_TIME'
  | 'BREAK_ET'
  | 'PENALTIES'
  | 'FINISHED'
  | 'FINISHED_AET'
  | 'FINISHED_PEN'
  | 'POSTPONED'
  | 'SUSPENDED'
  | 'INTERRUPTED'
  | 'CANCELLED'
  | 'ABANDONED'
  | 'TBD';

export const LIVE_STATUSES: ReadonlySet<MatchStatus> = new Set([
  'LIVE_1H', 'HALF_TIME', 'LIVE_2H', 'EXTRA_TIME', 'BREAK_ET', 'PENALTIES', 'INTERRUPTED',
]);

export const FINISHED_STATUSES: ReadonlySet<MatchStatus> = new Set([
  'FINISHED', 'FINISHED_AET', 'FINISHED_PEN',
]);

export const isLive = (s: MatchStatus) => LIVE_STATUSES.has(s);
export const isFinished = (s: MatchStatus) => FINISHED_STATUSES.has(s);

export type CompetitionType = 'LEAGUE' | 'CUP' | 'INTERNATIONAL';
export type Gender = 'MEN' | 'WOMEN';

export interface Country { code: string | null; name: string; flagUrl: string | null }

export interface Competition {
  id: ID;
  name: string;
  type: CompetitionType;
  country: Country;
  logoUrl: string | null;
  gender: Gender;
  isYouth: boolean;
  /** Lower sorts first in fixture lists (top leagues first). */
  priority: number;
}

export interface Season { id: ID; competitionId: ID; year: number; label: string; isCurrent: boolean; startDate: string | null; endDate: string | null }

export interface Team { id: ID; name: string; shortName: string; code: string | null; logoUrl: string | null; country: string | null; isNational: boolean; venueId: ID | null }

export interface Venue { id: ID; name: string; city: string | null; capacity: number | null; imageUrl: string | null }

export type Position = 'GK' | 'DF' | 'MF' | 'FW';

export interface Player {
  id: ID;
  name: string;
  firstName: string | null;
  lastName: string | null;
  birthDate: string | null;
  nationality: string | null;
  heightCm: number | null;
  photoUrl: string | null;
  position: Position | null;
}

export interface Score { home: number | null; away: number | null }

export interface Fixture {
  id: ID;
  competitionId: ID;
  seasonId: ID | null;
  round: string | null;
  kickoff: string; // ISO 8601 UTC
  status: MatchStatus;
  /** Match minute while live, e.g. 67. */
  minute: number | null;
  /** Stoppage-time minutes shown as 45+2 */
  addedMinute: number | null;
  homeTeam: Team;
  awayTeam: Team;
  score: Score;
  halfTimeScore: Score;
  penaltyScore: Score;
  aggregateScore: Score | null;
  venueId: ID | null;
  referee: string | null;
  updatedAt: string;
}

export type EventType =
  | 'GOAL'
  | 'OWN_GOAL'
  | 'PENALTY_GOAL'
  | 'PENALTY_MISSED'
  | 'YELLOW_CARD'
  | 'SECOND_YELLOW'
  | 'RED_CARD'
  | 'SUBSTITUTION'
  | 'VAR';

export interface MatchEvent {
  id: ID;
  fixtureId: ID;
  type: EventType;
  minute: number;
  addedMinute: number | null;
  teamId: ID;
  playerId: ID | null;
  playerName: string | null;
  /** Assist for goals, incoming player for substitutions. */
  relatedPlayerId: ID | null;
  relatedPlayerName: string | null;
  detail: string | null;
}

export interface LineupPlayer {
  playerId: ID;
  name: string;
  number: number | null;
  position: Position | null;
  /** Provider grid "row:col", used to draw the pitch. */
  grid: string | null;
  rating: number | null;
  isStarter: boolean;
}

export interface Lineup { fixtureId: ID; teamId: ID; formation: string | null; coach: string | null; players: LineupPlayer[] }

export type StatKey =
  | 'possession' | 'shots_total' | 'shots_on_target' | 'shots_off_target' | 'shots_blocked'
  | 'shots_inside_box' | 'shots_outside_box' | 'corners' | 'offsides' | 'fouls'
  | 'yellow_cards' | 'red_cards' | 'saves' | 'passes_total' | 'passes_accurate'
  | 'pass_accuracy' | 'expected_goals' | 'big_chances' | 'tackles' | 'duels_won';

export interface TeamMatchStat { fixtureId: ID; teamId: ID; stats: Partial<Record<StatKey, number>> }

export interface StandingRow {
  competitionId: ID;
  seasonId: ID;
  group: string | null;
  rank: number;
  team: Team;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  form: string | null; // e.g. "WWDLW", most recent last
  zone: string | null; // e.g. "Champions League", "Relegation"
}

/** Fixture plus everything the Match Center needs. */
export interface MatchDetail {
  fixture: Fixture;
  events: MatchEvent[];
  lineups: Lineup[];
  stats: TeamMatchStat[];
}

/** Fixtures for a day, grouped by competition as the Matches tab shows them. */
export interface CompetitionFixtures { competition: Competition; fixtures: Fixture[] }
