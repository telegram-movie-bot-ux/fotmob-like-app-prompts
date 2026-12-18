/** The subset of API-Football v3 response shapes that Pitchside reads. */
export interface AfEnvelope<T> {
  errors: Record<string, string> | string[];
  results: number;
  paging?: { current: number; total: number };
  response: T[];
}

export interface AfTeamRef { id: number; name: string; logo: string | null; winner?: boolean | null }

export interface AfFixtureItem {
  fixture: {
    id: number;
    referee: string | null;
    date: string;
    venue: { id: number | null; name: string | null; city: string | null };
    status: { long: string; short: string; elapsed: number | null; extra?: number | null };
  };
  league: { id: number; name: string; country: string; logo: string | null; flag: string | null; season: number; round: string | null };
  teams: { home: AfTeamRef; away: AfTeamRef };
  goals: { home: number | null; away: number | null };
  score: {
    halftime: { home: number | null; away: number | null };
    fulltime: { home: number | null; away: number | null };
    extratime: { home: number | null; away: number | null };
    penalty: { home: number | null; away: number | null };
  };
  events?: AfEvent[];
  lineups?: AfLineup[];
  statistics?: { team: { id: number }; statistics: { type: string; value: number | string | null }[] }[];
  players?: { team: { id: number }; players: { player: { id: number; name: string }; statistics: { games: { rating: string | null } }[] }[] }[];
}

export interface AfEvent {
  time: { elapsed: number; extra: number | null };
  team: { id: number; name: string };
  player: { id: number | null; name: string | null };
  assist: { id: number | null; name: string | null };
  type: string; // Goal | Card | subst | Var
  detail: string;
  comments: string | null;
}

export interface AfLineupPlayer { player: { id: number; name: string; number: number | null; pos: string | null; grid: string | null } }
export interface AfLineup {
  team: { id: number; name: string };
  coach: { id: number | null; name: string | null };
  formation: string | null;
  startXI: AfLineupPlayer[];
  substitutes: AfLineupPlayer[];
}

export interface AfStandingsItem {
  league: {
    id: number; name: string; country: string; logo: string | null; flag: string | null; season: number;
    standings: {
      rank: number; team: AfTeamRef; points: number; goalsDiff: number; group: string; form: string | null; description: string | null;
      all: { played: number; win: number; draw: number; lose: number; goals: { for: number; against: number } };
    }[][];
  };
}

export interface AfTeamInfo {
  team: { id: number; name: string; code: string | null; country: string | null; founded: number | null; national: boolean; logo: string | null };
  venue: { id: number | null; name: string | null; city: string | null; capacity: number | null; image: string | null };
}

export interface AfSquad { team: { id: number; name: string; logo: string | null }; players: { id: number; name: string; age: number | null; number: number | null; position: string | null; photo: string | null }[] }

export interface AfTransfers {
  player: { id: number; name: string };
  transfers: { date: string; type: string | null; teams: { in: AfTeamRef; out: AfTeamRef } }[];
}

export interface AfInjury {
  player: { id: number; name: string; photo: string | null; type: string; reason: string | null };
  team: AfTeamRef;
  fixture: { id: number | null; date: string | null };
}

export interface AfPlayerStatsItem {
  player: {
    id: number; name: string; firstname: string | null; lastname: string | null; age: number | null;
    birth: { date: string | null; place: string | null; country: string | null }; nationality: string | null; height: string | null; photo: string | null;
  };
  statistics: {
    team: AfTeamRef;
    league: { id: number | null; name: string; country: string | null; logo: string | null; flag: string | null; season: number };
    games: { appearences: number | null; lineups: number | null; minutes: number | null; number: number | null; position: string | null; rating: string | null };
    shots: { total: number | null; on: number | null };
    goals: { total: number | null; conceded: number | null; assists: number | null; saves: number | null };
    passes: { total: number | null; key: number | null; accuracy: number | null };
    tackles: { total: number | null; blocks: number | null; interceptions: number | null };
    duels: { total: number | null; won: number | null };
    dribbles: { attempts: number | null; success: number | null };
    cards: { yellow: number | null; yellowred: number | null; red: number | null };
  }[];
}

export interface AfTrophy { league: string; country: string | null; season: string; place: string }
