import type {
  InjuryRecord, PlayerSeasonStats, TeamProfile, TransferRecord, TrophyRecord, Player,
  Competition, Fixture, Lineup, MatchEvent, Season, StandingRow, TeamMatchStat, Venue,
} from '@pitchside/core';

/**
 * Everything a provider knows about one fixture. All ids inside are the
 * PROVIDER's ids; the ingest repository translates them to Pitchside ids.
 */
export interface FixtureBundle {
  competition: Competition;
  season: Season | null;
  venue: Venue | null;
  fixture: Fixture;
  /** Present when the provider returned them for this call. */
  events?: MatchEvent[];
  lineups?: Lineup[];
  stats?: TeamMatchStat[];
}

export interface StandingsBundle {
  competition: Competition;
  season: Season;
  rows: StandingRow[];
}

export interface ProviderBudget {
  /** Requests left today, or null when the provider has no daily cap. */
  remainingToday: number | null;
  maxPerDay: number | null;
}

export interface FootballProvider {
  readonly name: string;
  /** Fixtures for one calendar day (UTC date, YYYY-MM-DD). */
  fixturesByDate(date: string): Promise<FixtureBundle[]>;
  /** Every match in play right now, ideally with events. Called every poll. */
  liveFixtures(): Promise<FixtureBundle[]>;
  /** Full details (events, lineups, stats) for specific fixtures. */
  fixtureDetails(externalIds: string[]): Promise<FixtureBundle[]>;
  standings(competitionExternalId: string, seasonYear: number): Promise<StandingsBundle[]>;
  /** A team's most recent finished fixtures (for form). */
  teamLastFixtures(teamExternalId: string, n: number): Promise<FixtureBundle[]>;
  /** Past meetings between two teams, most recent first. */
  headToHead(teamA: string, teamB: string, n: number): Promise<FixtureBundle[]>;
  /** Club details, venue and current squad. */
  teamProfile(teamExternalId: string): Promise<TeamProfile>;
  teamTransfers(teamExternalId: string): Promise<TransferRecord[]>;
  teamInjuries(teamExternalId: string, seasonYear: number): Promise<InjuryRecord[]>;
  /** Season stats of every player in a competition, one page at a time (page starts at 1). */
  leaguePlayerStats(competitionExternalId: string, seasonYear: number, page: number): Promise<{ rows: PlayerSeasonStats[]; totalPages: number }>;
  /** A player's bio, this season's stats, trophies and transfers. */
  playerProfile(playerExternalId: string, seasonYear: number): Promise<{ player: Player; seasons: PlayerSeasonStats[]; trophies: TrophyRecord[]; transfers: TransferRecord[] }>;
  /** Every fixture of a competition-season. */
  competitionFixtures(competitionExternalId: string, seasonYear: number): Promise<FixtureBundle[]>;
  budget(): ProviderBudget;
}

export const FOOTBALL_PROVIDER = Symbol('FOOTBALL_PROVIDER');
