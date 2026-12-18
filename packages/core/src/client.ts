import type {
  AlertSwitches, AlertType, FollowKind, NewsArticle, NotificationPrefs, TransferItem,
  Competition, CompetitionFixtures, FeatureFlags, Fixture, FormEntry, InjuryRecord, LineupPlayer, MatchCenterExtras, MatchDetail, MatchPreview, MetricDef,
  MetricRow, Player, PlayerSeasonStats, Position, SearchHit, StandingRow, TableLine, Team,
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
    transfers: (o: { scope?: 'all' | 'following'; status?: 'rumour' | 'confirmed'; lang?: string; limit?: number } = {}) => get<{ items: TransferItem[] }>(`/v1/transfers${qs(o)}`),
  };
}

export type PitchsideApi = ReturnType<typeof createApi>;
