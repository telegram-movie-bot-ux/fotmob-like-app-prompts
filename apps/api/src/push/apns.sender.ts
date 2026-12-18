import { Logger } from '@nestjs/common';
import { connect, type ClientHttp2Session } from 'node:http2';
import { importPKCS8, SignJWT } from 'jose';
import type { PushMessage, PushSender, SendResult } from './types';

/** Apple Push Notification service over HTTP/2 with a token-based (.p8) key. */
export class ApnsSender implements PushSender {
  readonly provider = 'apns' as const;
  private readonly log = new Logger('APNs');
  private session: ClientHttp2Session | null = null;
  private jwt: { token: string; at: number } | null = null;

  constructor(private readonly cfg: { keyP8: string; keyId: string; teamId: string; bundleId: string; baseUrl: string }) {}

  /** Apple wants the provider token refreshed between 20 and 60 minutes. */
  private async providerToken(): Promise<string> {
    if (this.jwt && Date.now() - this.jwt.at < 40 * 60_000) return this.jwt.token;
    const key = await importPKCS8(this.cfg.keyP8, 'ES256');
    const token = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: this.cfg.keyId }).setIssuer(this.cfg.teamId).setIssuedAt().sign(key);
    this.jwt = { token, at: Date.now() };
    return token;
  }

  private conn(): ClientHttp2Session {
    if (this.session && !this.session.closed && !this.session.destroyed) return this.session;
    this.session = connect(this.cfg.baseUrl);
    this.session.on('error', (e) => { this.log.warn(`connection error: ${e.message}`); this.session = null; });
    this.session.on('goaway', () => { this.session = null; });
    this.session.unref();
    return this.session;
  }

  close() { this.session?.close(); this.session = null; }

  async send(token: string, msg: PushMessage): Promise<SendResult> {
    const headers: Record<string, string> = {
      'apns-topic': this.cfg.bundleId, 'apns-push-type': 'alert', 'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + (msg.ttlSeconds ?? 3600)),
    };
    if (msg.collapseKey) headers['apns-collapse-id'] = msg.collapseKey.slice(0, 64);
    const payload = { aps: { alert: { title: msg.title, body: msg.body }, sound: 'default', ...(msg.threadId ? { 'thread-id': msg.threadId } : {}) }, ...msg.data };
    return this.post(token, headers, payload);
  }

  /**
   * ActivityKit push: starts (push-to-start token), updates or ends a Live Activity.
   * Priority 5 for routine updates (Apple budgets priority 10), 10 for goals, kick-off and full time.
   */
  sendLiveActivity(token: string, aps: Record<string, unknown>, urgent: boolean): Promise<SendResult> {
    return this.post(token, {
      'apns-topic': `${this.cfg.bundleId}.push-type.liveactivity`, 'apns-push-type': 'liveactivity', 'apns-priority': urgent ? '10' : '5',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 600),
    }, { aps: { timestamp: Math.floor(Date.now() / 1000), ...aps } });
  }

  private async post(token: string, extra: Record<string, string>, body: unknown): Promise<SendResult> {
    try {
      const headers: Record<string, string> = { ':method': 'POST', ':path': `/3/device/${token}`, authorization: `bearer ${await this.providerToken()}`, ...extra };
      const payload = JSON.stringify(body);
      const { status, reason } = await new Promise<{ status: number; reason?: string }>((resolve, reject) => {
        const req = this.conn().request(headers);
        let status = 0, text = '';
        req.setTimeout(10_000, () => req.close());
        req.on('response', (h) => { status = Number(h[':status']); });
        req.on('data', (d) => { text += d; });
        req.on('end', () => resolve({ status, reason: text ? (JSON.parse(text) as { reason?: string }).reason : undefined }));
        req.on('error', reject);
        req.end(payload);
      });
      if (status === 200) return 'ok';
      if (status === 410 || reason === 'BadDeviceToken' || reason === 'Unregistered' || reason === 'DeviceTokenNotForTopic') return 'dead-token';
      if (reason === 'ExpiredProviderToken' || reason === 'InvalidProviderToken') this.jwt = null;
      this.log.warn(`send failed: ${status} ${reason ?? ''}`);
      return 'error';
    } catch (e) {
      this.log.warn(`send failed: ${(e as Error).message}`);
      return 'error';
    }
  }
}
