import type { Fixture, MatchEvent, MatchStatus, Score } from './domain';

/**
 * Real-time protocol between API and clients (Socket.IO).
 * Clients join rooms; the server only sends what changed.
 */
export const WS_NAMESPACE = '/live';

export const rooms = {
  /** Every live match change (Matches tab). */
  allLive: 'live:all',
  fixture: (id: string) => `fixture:${id}`,
  team: (id: string) => `team:${id}`,
  competition: (id: string) => `competition:${id}`,
};

export interface ClientToServer {
  subscribe: (room: string) => void;
  unsubscribe: (room: string) => void;
}

/** Only the fields that changed; `id` is always present. */
export type FixturePatch = Pick<Fixture, 'id' | 'competitionId'> & Partial<{
  status: MatchStatus;
  minute: number | null;
  addedMinute: number | null;
  score: Score;
  halfTimeScore: Score;
  penaltyScore: Score;
}>;

export interface ServerToClient {
  'fixture:patch': (patch: FixturePatch) => void;
  'fixture:events': (payload: { fixtureId: string; added: MatchEvent[] }) => void;
  /** Fires on a goal so clients can animate; also derivable from events. */
  'fixture:goal': (payload: { fixtureId: string; teamId: string; score: Score; event: MatchEvent | null }) => void;
}

/** Redis pub/sub channel used between ingest worker and WebSocket gateway. */
export const LIVE_CHANNEL = 'pitchside:live';

export type LiveMessage =
  | { kind: 'patch'; patch: FixturePatch; homeTeamId: string; awayTeamId: string }
  | { kind: 'events'; fixtureId: string; competitionId: string; homeTeamId: string; awayTeamId: string; added: MatchEvent[] }
  | { kind: 'goal'; fixtureId: string; competitionId: string; teamId: string; homeTeamId: string; awayTeamId: string; score: Score; event: MatchEvent | null };

/** Redis channel for non-live triggers (news) that may produce notifications. */
export const ALERT_CHANNEL = 'pitchside:alerts';
export type AlertSignal = { kind: 'news'; articleId: string };

/* ---------- Match chat ---------- */

/** Redis channel for chat; every API instance relays it to the `chat:<fixtureId>` room. */
export const CHAT_CHANNEL = 'pitchside:chat';
export const chatRoom = (fixtureId: string) => `chat:${fixtureId}`;

export interface ChatMessageView { id: string; fixtureId: string; userId: string; name: string; text: string; createdAt: string; pro: boolean }
export type ChatSignal =
  | { kind: 'message'; message: ChatMessageView }
  | { kind: 'hidden'; fixtureId: string; messageId: string };
