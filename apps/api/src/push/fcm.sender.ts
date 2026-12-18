import { Logger } from '@nestjs/common';
import { importPKCS8, SignJWT } from 'jose';
import type { PushMessage, PushSender, SendResult } from './types';

interface ServiceAccount { project_id: string; client_email: string; private_key: string }

/** Firebase Cloud Messaging HTTP v1, authorised with a service account. */
export class FcmSender implements PushSender {
  readonly provider = 'fcm' as const;
  private readonly log = new Logger('FCM');
  private readonly sa: ServiceAccount;
  private access: { token: string; until: number } | null = null;

  constructor(private readonly cfg: { serviceAccountJson: string; baseUrl: string; tokenUrl: string }, private readonly fetchFn: typeof fetch = fetch) {
    this.sa = JSON.parse(cfg.serviceAccountJson) as ServiceAccount;
    if (!this.sa.project_id || !this.sa.client_email || !this.sa.private_key) throw new Error('FCM service account JSON is missing project_id, client_email or private_key');
  }

  private async accessToken(): Promise<string> {
    if (this.access && this.access.until > Date.now() + 60_000) return this.access.token;
    const key = await importPKCS8(this.sa.private_key, 'RS256');
    const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuer(this.sa.client_email).setAudience(this.cfg.tokenUrl)
      .setIssuedAt().setExpirationTime('1h').sign(key);
    const res = await this.fetchFn(this.cfg.tokenUrl, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    });
    if (!res.ok) throw new Error(`FCM auth failed: ${res.status}`);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    this.access = { token: j.access_token, until: Date.now() + j.expires_in * 1000 };
    return j.access_token;
  }

  async send(token: string, msg: PushMessage): Promise<SendResult> {
    try {
      const res = await this.fetchFn(`${this.cfg.baseUrl}/v1/projects/${this.sa.project_id}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${await this.accessToken()}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: msg.title, body: msg.body },
            data: msg.data,
            android: {
              priority: msg.quiet ? 'normal' : 'high',
              ttl: `${msg.ttlSeconds ?? 3600}s`,
              ...(msg.collapseKey ? { collapse_key: msg.collapseKey } : {}),
              notification: {
                channel_id: msg.channelId ?? 'match-events',
                ...(msg.collapseKey ? { tag: msg.collapseKey } : {}),
                ...(msg.quiet ? { notification_priority: 'PRIORITY_LOW', default_sound: false, default_vibrate_timings: false } : {}),
              },
            },
          },
        }),
      });
      if (res.ok) return 'ok';
      const err = (await res.json().catch(() => ({}))) as { error?: { status?: string; details?: { errorCode?: string }[] } };
      const code = err.error?.details?.find((d) => d.errorCode)?.errorCode ?? err.error?.status;
      if (res.status === 404 || code === 'UNREGISTERED' || (res.status === 400 && code === 'INVALID_ARGUMENT')) return 'dead-token';
      if (res.status === 401) this.access = null;
      this.log.warn(`send failed: ${res.status} ${code ?? ''}`);
      return 'error';
    } catch (e) {
      this.log.warn(`send failed: ${(e as Error).message}`);
      return 'error';
    }
  }
}
