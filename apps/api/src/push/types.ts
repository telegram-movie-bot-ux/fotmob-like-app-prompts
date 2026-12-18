export interface PushMessage {
  title: string;
  body: string;
  /** String-only key/values delivered to the app (e.g. fixtureId for the tap target). */
  data: Record<string, string>;
  /** Replaces an older notification with the same key (e.g. live score of one match). */
  collapseKey?: string;
  /** Groups notifications for one match together. */
  threadId?: string;
  /** Drop if not delivered within this many seconds. */
  ttlSeconds?: number;
  /** Android notification channel (default 'match-events'). */
  channelId?: string;
  /** Low-priority and silent: used for the live-score card that updates in place. */
  quiet?: boolean;
}

export type SendResult = 'ok' | 'dead-token' | 'error';

export interface PushSender {
  readonly provider: 'fcm' | 'apns' | 'log';
  send(token: string, msg: PushMessage): Promise<SendResult>;
}
