import type { ID, Score } from './domain';

/* ---------- What can be followed, and what it can alert about ---------- */

export type FollowKind = 'team' | 'competition' | 'player' | 'fixture';

export type AlertType =
  | 'reminder'      // 30 minutes before kick-off
  | 'kickoff'
  | 'lineups'
  | 'goal'
  | 'redCard'
  | 'var'
  | 'penaltyMissed'
  | 'halfTime'
  | 'fullTime'
  | 'playerGoal'    // a followed player scores
  | 'playerAssist'
  | 'playerSubOn'
  | 'transfer'      // confirmed transfer involving a followed team or player
  | 'news';         // breaking news about something followed

export const MATCH_ALERTS: readonly AlertType[] = ['reminder', 'kickoff', 'lineups', 'goal', 'redCard', 'var', 'penaltyMissed', 'halfTime', 'fullTime'];
export const PLAYER_ALERTS: readonly AlertType[] = ['playerGoal', 'playerAssist', 'playerSubOn', 'transfer', 'news'];

/** Which alert types make sense for each kind of follow. */
export const ALERTS_FOR_KIND: Record<FollowKind, readonly AlertType[]> = {
  team: [...MATCH_ALERTS, 'transfer', 'news'],
  competition: MATCH_ALERTS,
  player: PLAYER_ALERTS,
  fixture: MATCH_ALERTS,
};

export type AlertSwitches = Partial<Record<AlertType, boolean>>;

/**
 * Defaults when a user hasn't changed anything. Followed leagues stay quiet
 * (they'd be noisy); teams, players and individually followed matches alert.
 */
export const DEFAULT_ALERTS: Record<FollowKind, AlertSwitches> = {
  team: { reminder: false, kickoff: true, lineups: true, goal: true, redCard: true, var: true, penaltyMissed: true, halfTime: true, fullTime: true, transfer: true, news: false },
  competition: { reminder: false, kickoff: false, lineups: false, goal: false, redCard: false, var: false, penaltyMissed: false, halfTime: false, fullTime: false },
  player: { playerGoal: true, playerAssist: true, playerSubOn: true, transfer: true, news: false },
  fixture: { reminder: true, kickoff: true, lineups: true, goal: true, redCard: true, var: true, penaltyMissed: true, halfTime: true, fullTime: true },
};

export interface QuietHours { enabled: boolean; start: string; end: string } // "HH:MM" in the user's time zone

/** Account-wide notification settings. */
export interface NotificationPrefs {
  /** Master switch per alert type; a type off here is off everywhere. */
  types: Record<AlertType, boolean>;
  quietHours: QuietHours;
  /** Hide scores in notification text (spoiler-free). */
  hideScores: boolean;
}

export const ALL_ALERT_TYPES: readonly AlertType[] = [...MATCH_ALERTS, ...PLAYER_ALERTS];

export const defaultPrefs = (): NotificationPrefs => ({
  types: Object.fromEntries(ALL_ALERT_TYPES.map((t) => [t, t !== 'news'])) as Record<AlertType, boolean>,
  quietHours: { enabled: false, start: '23:00', end: '07:00' },
  hideScores: false,
});

/** Merges stored (possibly partial or old) prefs over the defaults. */
export function normalizePrefs(raw: unknown): NotificationPrefs {
  const d = defaultPrefs();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<NotificationPrefs>;
  const types = { ...d.types };
  for (const t of ALL_ALERT_TYPES) if (typeof r.types?.[t] === 'boolean') types[t] = r.types[t]!;
  const q = r.quietHours;
  const hhmm = (v: unknown, fb: string) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : fb);
  return {
    types,
    quietHours: { enabled: !!q?.enabled, start: hhmm(q?.start, d.quietHours.start), end: hhmm(q?.end, d.quietHours.end) },
    hideScores: !!r.hideScores,
  };
}

/* ---------- Quiet hours ---------- */

/** Minutes since local midnight in a time zone. */
export function localMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

/** True when `at` falls in the quiet window (which may cross midnight). */
export function inQuietHours(q: QuietHours, at: Date, timeZone: string): boolean {
  if (!q.enabled) return false;
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const start = toMin(q.start), end = toMin(q.end), now = localMinutes(at, timeZone);
  if (start === end) return false;
  return start < end ? now >= start && now < end : now >= start || now < end;
}

/* ---------- Deciding who gets an alert ---------- */

/** Something that happened, with every entity a user might follow it through. */
export interface AlertCandidate {
  type: AlertType;
  fixtureId: ID | null;
  competitionId: ID | null;
  teamIds: ID[];
  /** Players this alert is about (scorer, assister, sub, transferred player). */
  playerIds: ID[];
  /** Stable per event, so retries and repeated polls never send twice. */
  dedupeKey: string;
  /** When it happened (used for quiet hours). */
  at: Date;
}

export interface UserFollow { kind: FollowKind; entityId: ID; alerts: AlertSwitches | null }

/** The follows through which a candidate could reach a user, most specific first. */
export function matchingFollows(c: AlertCandidate, follows: UserFollow[]): UserFollow[] {
  const isPlayerAlert = PLAYER_ALERTS.includes(c.type) && c.type !== 'transfer' && c.type !== 'news';
  const order: FollowKind[] = isPlayerAlert ? ['player'] : c.type === 'transfer' || c.type === 'news' ? ['player', 'team'] : ['fixture', 'team', 'competition'];
  const ids: Record<FollowKind, ID[]> = {
    fixture: c.fixtureId ? [c.fixtureId] : [],
    team: c.teamIds,
    competition: c.competitionId ? [c.competitionId] : [],
    player: c.playerIds,
  };
  return order.flatMap((k) => follows.filter((f) => f.kind === k && ids[k].includes(f.entityId)));
}

export type Decision = { send: true; via: UserFollow } | { send: false; reason: 'not-following' | 'type-off' | 'follow-off' | 'quiet-hours' };

/**
 * Should this user get this alert? The account-wide switch must be on, and at
 * least one matching follow must allow it (its own setting, else the default
 * for its kind). Quiet hours drop the alert rather than delaying it: a goal
 * alert six hours late is noise.
 */
export function decide(c: AlertCandidate, follows: UserFollow[], prefs: NotificationPrefs, timeZone: string): Decision {
  const matches = matchingFollows(c, follows);
  if (!matches.length) return { send: false, reason: 'not-following' };
  if (!prefs.types[c.type]) return { send: false, reason: 'type-off' };
  const via = matches.find((f) => (f.alerts?.[c.type] ?? DEFAULT_ALERTS[f.kind][c.type]) === true);
  if (!via) return { send: false, reason: 'follow-off' };
  if (inQuietHours(prefs.quietHours, c.at, timeZone)) return { send: false, reason: 'quiet-hours' };
  return { send: true, via };
}

/* ---------- Text ---------- */

export interface AlertContext {
  home: string;
  away: string;
  score?: Score | null;
  minute?: number | null;
  player?: string | null;
  assist?: string | null;
  team?: string | null;
  detail?: string | null;
  from?: string | null;
  to?: string | null;
  headline?: string | null;
}

export type AlertLang = 'en' | 'es';

const T: Record<AlertLang, Record<AlertType, (c: AlertContext, s: string) => [string, string]>> = {
  en: {
    reminder: (c) => [`${c.home} vs ${c.away}`, 'Kicks off in 30 minutes'],
    kickoff: (c) => [`${c.home} vs ${c.away}`, 'Kick-off!'],
    lineups: (c) => [`${c.home} vs ${c.away}`, 'Lineups are out'],
    goal: (c, s) => [`⚽ Goal! ${c.home} ${s} ${c.away}`, `${c.player ?? c.team ?? ''}${c.minute != null ? ` ${c.minute}'` : ''}${c.assist ? ` (assist ${c.assist})` : ''}`.trim()],
    redCard: (c) => [`🟥 Red card · ${c.home} vs ${c.away}`, `${c.player ?? ''}${c.team ? ` (${c.team})` : ''}${c.minute != null ? ` ${c.minute}'` : ''}`.trim()],
    var: (c) => [`📺 VAR · ${c.home} vs ${c.away}`, `${c.detail ?? 'VAR check'}${c.minute != null ? ` ${c.minute}'` : ''}`],
    penaltyMissed: (c) => [`Penalty missed · ${c.home} vs ${c.away}`, `${c.player ?? ''}${c.minute != null ? ` ${c.minute}'` : ''}`.trim()],
    halfTime: (c, s) => [`Half-time: ${c.home} ${s} ${c.away}`, ''],
    fullTime: (c, s) => [`Full-time: ${c.home} ${s} ${c.away}`, ''],
    playerGoal: (c, s) => [`⚽ ${c.player} scores!`, `${c.home} ${s} ${c.away}${c.minute != null ? ` · ${c.minute}'` : ''}`],
    playerAssist: (c, s) => [`🅰️ Assist for ${c.player}`, `${c.home} ${s} ${c.away}${c.minute != null ? ` · ${c.minute}'` : ''}`],
    playerSubOn: (c) => [`${c.player} comes on`, `${c.home} vs ${c.away}${c.minute != null ? ` · ${c.minute}'` : ''}`],
    transfer: (c) => [`✅ Transfer confirmed: ${c.player}`, `${c.from ?? '?'} → ${c.to ?? '?'}${c.detail ? ` (${c.detail})` : ''}`],
    news: (c) => [c.headline ?? 'News', c.detail ?? ''],
  },
  es: {
    reminder: (c) => [`${c.home} vs ${c.away}`, 'Empieza en 30 minutos'],
    kickoff: (c) => [`${c.home} vs ${c.away}`, '¡Comienza el partido!'],
    lineups: (c) => [`${c.home} vs ${c.away}`, 'Ya hay alineaciones'],
    goal: (c, s) => [`⚽ ¡Gol! ${c.home} ${s} ${c.away}`, `${c.player ?? c.team ?? ''}${c.minute != null ? ` ${c.minute}'` : ''}${c.assist ? ` (asistencia de ${c.assist})` : ''}`.trim()],
    redCard: (c) => [`🟥 Roja · ${c.home} vs ${c.away}`, `${c.player ?? ''}${c.team ? ` (${c.team})` : ''}${c.minute != null ? ` ${c.minute}'` : ''}`.trim()],
    var: (c) => [`📺 VAR · ${c.home} vs ${c.away}`, `${c.detail ?? 'Revisión del VAR'}${c.minute != null ? ` ${c.minute}'` : ''}`],
    penaltyMissed: (c) => [`Penalti fallado · ${c.home} vs ${c.away}`, `${c.player ?? ''}${c.minute != null ? ` ${c.minute}'` : ''}`.trim()],
    halfTime: (c, s) => [`Descanso: ${c.home} ${s} ${c.away}`, ''],
    fullTime: (c, s) => [`Final: ${c.home} ${s} ${c.away}`, ''],
    playerGoal: (c, s) => [`⚽ ¡Gol de ${c.player}!`, `${c.home} ${s} ${c.away}${c.minute != null ? ` · ${c.minute}'` : ''}`],
    playerAssist: (c, s) => [`🅰️ Asistencia de ${c.player}`, `${c.home} ${s} ${c.away}${c.minute != null ? ` · ${c.minute}'` : ''}`],
    playerSubOn: (c) => [`Entra ${c.player}`, `${c.home} vs ${c.away}${c.minute != null ? ` · ${c.minute}'` : ''}`],
    transfer: (c) => [`✅ Fichaje confirmado: ${c.player}`, `${c.from ?? '?'} → ${c.to ?? '?'}${c.detail ? ` (${c.detail})` : ''}`],
    news: (c) => [c.headline ?? 'Noticias', c.detail ?? ''],
  },
};

/**
 * Notification title and body. With `hideScores` the score is replaced by "–"
 * and goal alerts don't say who scored, so the lock screen spoils nothing.
 */
export function renderAlert(type: AlertType, ctx: AlertContext, lang: string, hideScores = false): { title: string; body: string } {
  const l: AlertLang = lang.startsWith('es') ? 'es' : 'en';
  const score = !hideScores && ctx.score && ctx.score.home != null ? `${ctx.score.home}-${ctx.score.away}` : '–';
  if (hideScores && (type === 'goal' || type === 'playerGoal' || type === 'playerAssist')) {
    return l === 'es' ? { title: `${ctx.home} vs ${ctx.away}`, body: 'Hay novedades en el marcador' } : { title: `${ctx.home} vs ${ctx.away}`, body: 'The score has changed' };
  }
  const [title, body] = T[l][type](ctx, score);
  return { title, body };
}
