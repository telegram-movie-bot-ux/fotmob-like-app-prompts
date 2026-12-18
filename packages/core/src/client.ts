import type {
  AlertSwitches, AlertType, FollowKind, NewsArticle, NotificationPrefs, TransferItem,
  Competition, CompetitionFixtures, FeatureFlags, Fixture, FormEntry, InjuryRecord, LineupPlayer, MatchCenterExtras, MatchDetail, MatchPreview, MetricDef,
  MetricRow, Player, PlayerSeasonStats, Position, SearchHit, StandingRow, TableLine, Team,
  ChatMessageView, Entitlements, Insight, LeaderboardRow, PersonalStats, Position as Pos, WinProb,
} from './index';

export type PlayerWithAge = Player & { age: number | null };
export interface LeaderEntry { player: PlayerWithAge; team: Team; value: number; appearances: number; minutes: number }
export interface TeamOverview {
  team: Team; founded: number | null; coach: string | null; country: string | null;
  venue: { id: string; name: string; city: string | null; capacity: number | null } | null;
  competitions: Competition[]; nextFixture: Fixture | null; form: FormEntry[];
  position: { competition: Competition; row: StandingRow } | null;
  seasonRecord: { season: string; played: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; cleanSheets: number } | null;
  squad: { position: Position; players: { player: PlayerWithAge; number: number | null; injured: boolean }[] }[];
}
export interface TransferRow { id: string; date: string; type: string | null; player?: PlayerWithAge | null; from: Team | null; to: Team | null }
export interface PlayerProfile {
  player: PlayerWithAge; team: Team | null; number: number | null;
  season: { year: number; total: PlayerSeasonStats | null; byCompetition: PlayerSeasonStats[] };
  metrics: { competition: Competition; peers: number; rows: MetricRow[] } | null;
  matches: { fixtureId: string; kickoff: string; opponent: Team; wasHome: boolean; score: { home: number | null; away: number | null }; rating: number; started: boolean; goals: number; assists: number }[];
  career: { season: number; team: Team; competition: Competition; appearances: number; minutes: number; goals: number; assists: number; rating: number | null }[];
  transfers: TransferRow[]; trophies: { league: string; country: string | null; season: string; place: string }[];
  injuries: { type: string; reason: string | null; date: string | null }[];
}
export interface Comparison { metrics: MetricDef[]; players: { player: PlayerWithAge; team: Team | null; competition: Competition | null; total: PlayerSeasonStats | null; values: { key: string; value: number | null; percentile: number | null }[] }[] }

/* ---------- Phase 4 response types ---------- */

export interface PublicUser {
  id: string; email: string | null; displayName: string | null; country: string | null; lang: string; timeZone: string;
  anonymous: boolean; hasPassword: boolean; apple: boolean; google: boolean; onboarded: boolean; createdAt: string;
}
export interface AuthResult { token: string; user: PublicUser; merged: boolean }
export interface FollowList {
  teams: { team: Team; alerts: AlertSwitches | null }[];
  competitions: { competition: Competition; alerts: AlertSwitches | null }[];
  players: { player: PlayerWithAge; alerts: AlertSwitches | null }[];
  fixtures: { fixture: Fixture; alerts: AlertSwitches | null }[];
}
export type FeedFixture = Fixture & { competitionName: string };
export interface Feed {
  counts: { teams: number; competitions: number; players: number; fixtures: number };
  live: FeedFixture[]; upcoming: FeedFixture[]; results: FeedFixture[]; news: NewsArticle[];
  players: { player: PlayerWithAge; last: { fixture: Fixture; rating: number | null } | null }[];
}
export interface InboxItem { id: string; type: AlertType; title: string; body: string; data: Record<string, string> | null; createdAt: string; read: boolean }
export interface Onboarding {
  localCountry: string | null; competitions: Competition[];
  teams: { team: Team; competitionId: string }[]; players: { player: PlayerWithAge; team: Team | null; rating: number | null }[];
}

/* ---------- Phase 5 response types ---------- */

export interface WinProbSeriesPoint { m: number; h: number; d: number; a: number; sh: number; sa: number }
export interface WinProbability { now: WinProb; prematch: WinProb; deserved: (WinProb & { verdict: 'home' | 'draw' | 'away' }) | null; series: WinProbSeriesPoint[] }
export interface AskSource { kind: 'team' | 'player' | 'competition' | 'fixture'; id: string; name: string }
export interface AskAnswer { answer: string | null; sources: AskSource[]; remaining: number | null; disabled?: boolean }
export interface AskTurn { role: 'user' | 'assistant'; text: string }
export interface ChatPage { open: boolean; messages: ChatMessageView[] }
export interface FanRatings { open: boolean; finished: boolean; players: { playerId: string; name: string; teamId: string; position: Pos | null; algorithm: number | null; fans: number | null; votes: number; mine: number | null }[] }
export interface MyPrediction { home: number; away: number; points: number | null; exact: boolean | null; outcome: boolean | null }
export interface PredictionView { mine: MyPrediction | null; crowd: { count: number; home: number; draw: number; away: number } }
export interface PredictableFixture { fixture: { id: string; kickoff: string; competition: string; home: { id: string; name: string; logoUrl: string | null }; away: { id: string; name: string; logoUrl: string | null } }; mine: MyPrediction | null }
export interface PredictionLeague { id: string; name: string; code: string; members: number; owner: boolean }
export interface Leaderboard { league: { id: string; name: string; code: string } | null; rows: LeaderboardRow[] }
export interface FantasyPlayer { playerId: string; name: string; position: Pos | null; teamId: string; teamName: string; price: number; avgRating: number | null; apps: number }
export interface FantasyEntryView { gameweek: string; editable: boolean; captainId: string; players: (FantasyPlayer & { points: number; captain: boolean })[]; points: number; cost: number }
export interface FantasyState { budget: number; current: string; next: string; deadline: string; currentEntry: FantasyEntryView | null; nextEntry: FantasyEntryView | null }
export interface FantasyBoard { gameweek: string; final: boolean; rows: { userId: string; name: string; points: number; rank: number }[] }
export type MyStats = PersonalStats & { recapPath: string };

/** Sends one API request and parses JSON (or returns null for 204). Each app supplies its own (base URL, auth, caching). */
export type ApiRequest = <T>(path: string, init?: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown }) => Promise<T>;
/** @deprecated use ApiRequest */
export type ApiGet = ApiRequest;

const enc = encodeURIComponent;
const qs = (o: Record<string, string | number | undefined | null>) => {
  const e = Object.entries(o).filter(([, v]) => v != null && v !== '');
  return e.length ? `?${e.map(([k, v]) => `${k}=${enc(String(v))}`).join('&')}` : '';
};

/** Typed client for the Pitchside REST API, shared by the mobile and web apps. */
export function createApi(get: ApiRequest) {
  const send = <T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown) => get<T>(path, { method, body });
  return {
    config: () => get<{ provider: string; flags: FeatureFlags }>('/v1/config'),
    fixtures: (date: string, tz: string) => get<CompetitionFixtures[]>(`/v1/fixtures?date=${date}&tz=${encodeURIComponent(tz)}`),
    match: (id: string) => get<MatchDetail & MatchCenterExtras & { competition: Competition }>(`/v1/fixtures/${enc(id)}`),
    preview: (id: string) => get<MatchPreview>(`/v1/fixtures/${enc(id)}/preview`),
    competitions: (q?: string) => get<Competition[]>(`/v1/competitions${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    standings: (id: string, view: 'all' | 'home' | 'away' = 'all') => get<{ season: string | null; rows: StandingRow[]; lines?: TableLine[] }>(`/v1/competitions/${enc(id)}/standings?view=${view}`),
    competition: (id: string) => get<Competition>(`/v1/competitions/${enc(id)}`),
    competitionFixtures: (id: string) => get<{ rounds: { round: string; fixtures: Fixture[] }[] }>(`/v1/competitions/${enc(id)}/fixtures`),
    leaders: (id: string) => get<Record<'goals' | 'assists' | 'goalContrib' | 'rating' | 'cleanSheets' | 'yellow', LeaderEntry[]> & { season: number }>(`/v1/competitions/${enc(id)}/leaders`),
    teamOfTheWeek: (id: string) => get<{ from: string; to: string; entries: { player: LineupPlayer; teamId: string; team: Team | null; fixtureId: string; x: number; y: number }[] }>(`/v1/competitions/${enc(id)}/team-of-the-week`),
    team: (id: string) => get<TeamOverview>(`/v1/teams/${enc(id)}`),
    teamFixtures: (id: string) => get<{ results: (Fixture & { competitionName: string })[]; upcoming: (Fixture & { competitionName: string })[] }>(`/v1/teams/${enc(id)}/fixtures`),
    teamTransfers: (id: string) => get<{ in: TransferRow[]; out: TransferRow[] }>(`/v1/teams/${enc(id)}/transfers`),
    teamInjuries: (id: string) => get<{ id: string; player: PlayerWithAge | null; type: string; reason: string | null; date: string | null }[]>(`/v1/teams/${enc(id)}/injuries`),
    player: (id: string) => get<PlayerProfile>(`/v1/players/${enc(id)}`),
    compare: (ids: string[]) => get<Comparison>(`/v1/players/compare?ids=${ids.map(encodeURIComponent).join(',')}`),
    search: (q: string) => get<{ query: string; hits: SearchHit[] }>(`/v1/search?q=${encodeURIComponent(q)}&limit=25`),

    // Accounts. Sending the current (guest) token lets the server upgrade or merge it.
    authProviders: () => get<{ email: boolean; apple: boolean; google: boolean }>('/v1/auth/providers'),
    anonymous: (b: { lang?: string; timeZone?: string; country?: string | null }) => send<AuthResult>('POST', '/v1/auth/anonymous', b),
    register: (b: { email: string; password: string; displayName?: string }) => send<AuthResult>('POST', '/v1/auth/register', b),
    login: (b: { email: string; password: string }) => send<AuthResult>('POST', '/v1/auth/login', b),
    signInApple: (b: { identityToken: string; fullName?: string }) => send<AuthResult>('POST', '/v1/auth/apple', b),
    signInGoogle: (b: { idToken: string }) => send<AuthResult>('POST', '/v1/auth/google', b),
    logout: () => send<null>('POST', '/v1/auth/logout'),
    changePassword: (b: { current?: string; next: string }) => send<null>('POST', '/v1/auth/password', b),
    deleteAccount: () => send<null>('DELETE', '/v1/auth/account'),

    me: () => get<{ user: PublicUser; prefs: NotificationPrefs }>('/v1/me'),
    updateMe: (b: Partial<{ displayName: string; country: string | null; lang: string; timeZone: string; prefs: Partial<NotificationPrefs>; onboarded: boolean }>) =>
      send<{ user: PublicUser; prefs: NotificationPrefs }>('PATCH', '/v1/me', b),
    follows: () => get<FollowList>('/v1/me/follows'),
    follow: (kind: FollowKind, id: string, alerts?: AlertSwitches | null) => send<{ kind: FollowKind; id: string; alerts: AlertSwitches | null }>('PUT', `/v1/me/follows/${kind}/${enc(id)}`, alerts !== undefined ? { alerts } : {}),
    unfollow: (kind: FollowKind, id: string) => send<null>('DELETE', `/v1/me/follows/${kind}/${enc(id)}`),
    followMany: (items: { kind: FollowKind; id: string }[]) => send<{ added: number; skipped: number }>('POST', '/v1/me/follows', { items }),
    registerDevice: (b: { token: string; provider: 'fcm' | 'apns' | 'log'; platform: 'ios' | 'android' | 'web' }) => send<{ id: string }>('POST', '/v1/me/devices', b),
    removeDevice: (token: string) => send<null>('DELETE', `/v1/me/devices/${enc(token)}`),
    inbox: () => get<{ unread: number; items: InboxItem[] }>('/v1/me/notifications'),
    markRead: (ids?: string[]) => send<{ updated: number }>('POST', '/v1/me/notifications/read', { ids }),
    feed: () => get<Feed>('/v1/me/feed'),
    calendar: () => get<{ url: string; webcal: string }>('/v1/me/calendar'),
    rotateCalendar: () => send<{ url: string; webcal: string }>('POST', '/v1/me/calendar/rotate'),
    onboarding: (country?: string | null) => get<Onboarding>(`/v1/onboarding${qs({ country })}`),

    news: (o: { scope?: 'all' | 'following'; kind?: 'news' | 'transfer'; lang?: string; team?: string; player?: string; competition?: string; before?: string; limit?: number } = {}) =>
      get<{ articles: NewsArticle[]; next: string | null }>(`/v1/news${qs(o)}`),
    article: (id: string) => get<NewsArticle>(`/v1/news/${enc(id)}`),
    /* Phase 5 */
    insight: (fixtureId: string, lang = 'en') => get<Insight>(`/v1/fixtures/${enc(fixtureId)}/insight${qs({ lang })}`),
    winProbability: (fixtureId: string) => get<WinProbability>(`/v1/fixtures/${enc(fixtureId)}/win-probability`),
    ask: (question: string, history: AskTurn[] = [], lang = 'en') => send<AskAnswer>('POST', '/v1/ask', { question, history, lang }),
    chat: (fixtureId: string, before?: string) => get<ChatPage>(`/v1/fixtures/${enc(fixtureId)}/chat${qs({ before })}`),
    postChat: (fixtureId: string, text: string) => send<ChatMessageView>('POST', `/v1/fixtures/${enc(fixtureId)}/chat`, { text }),
    reportChat: (messageId: string) => send<{ ok: true }>('POST', `/v1/chat/${enc(messageId)}/report`),
    fanRatings: (fixtureId: string) => get<FanRatings>(`/v1/fixtures/${enc(fixtureId)}/ratings`),
    rate: (fixtureId: string, ratings: Record<string, number>) => send<FanRatings>('PUT', `/v1/fixtures/${enc(fixtureId)}/ratings`, { ratings }),
    prediction: (fixtureId: string) => get<PredictionView>(`/v1/fixtures/${enc(fixtureId)}/prediction`),
    predict: (fixtureId: string, home: number, away: number) => send<MyPrediction>('PUT', `/v1/fixtures/${enc(fixtureId)}/prediction`, { home, away }),
    toPredict: () => get<PredictableFixture[]>('/v1/me/predictions/upcoming'),
    myLeagues: () => get<PredictionLeague[]>('/v1/me/leagues'),
    createLeague: (name: string) => send<{ id: string; name: string; code: string }>('POST', '/v1/leagues', { name }),
    joinLeague: (code: string) => send<{ id: string; name: string; code: string }>('POST', '/v1/leagues/join', { code }),
    leaveLeague: (id: string) => send<null>('DELETE', `/v1/leagues/${enc(id)}/membership`),
    leaderboard: (league?: string) => get<Leaderboard>(`/v1/leaderboard${qs({ league })}`),
    fantasyPlayers: () => get<FantasyPlayer[]>('/v1/fantasy/players'),
    fantasy: () => get<FantasyState>('/v1/me/fantasy'),
    saveFantasy: (playerIds: string[], captainId: string) => send<FantasyState>('PUT', '/v1/me/fantasy', { playerIds, captainId }),
    fantasyBoard: (gameweek?: string) => get<FantasyBoard>(`/v1/fantasy/leaderboard${qs({ gameweek })}`),
    watched: (fixtureId: string) => send<{ counted: boolean }>('POST', `/v1/me/watched/${enc(fixtureId)}`),
    myStats: () => get<MyStats>('/v1/me/stats'),
    rotateRecap: () => send<{ recapPath: string }>('POST', '/v1/me/recap/rotate'),
    entitlements: () => get<Entitlements>('/v1/me/entitlements'),
    devPro: () => send<Entitlements>('POST', '/v1/me/dev/pro'),
    registerLiveActivity: (token: string, kind: 'start' | 'update', fixtureId?: string) => send<{ ok: true }>('POST', '/v1/me/live-activities', { token, kind, fixtureId }),
    endLiveActivity: (token: string) => send<{ ok: true }>('DELETE', `/v1/me/live-activities/${enc(token)}`),
    pinLiveCard: (fixtureId: string, on: boolean) => send<{ pinned: boolean }>('PUT', `/v1/fixtures/${enc(fixtureId)}/live-card`, { on }),

    transfers: (o: { scope?: 'all' | 'following'; status?: 'rumour' | 'confirmed'; lang?: string; limit?: number } = {}) => get<{ items: TransferItem[] }>(`/v1/transfers${qs(o)}`),
  };
}

export type PitchsideApi = ReturnType<typeof createApi>;
