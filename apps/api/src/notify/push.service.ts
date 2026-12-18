import { Inject, Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { CONFIG, type AppConfig } from '../config';
import { ApnsSender } from '../push/apns.sender';
import { FcmSender } from '../push/fcm.sender';
import { LogSender } from '../push/log.sender';
import type { PushMessage, PushSender } from '../push/types';

/** Routes each device to its push service and retires dead tokens. */
@Injectable()
export class PushService implements OnApplicationShutdown {
  private readonly log = new Logger('PushService');
  private readonly senders = new Map<string, PushSender>();
  private readonly logSender = new LogSender();

  constructor(@Inject(CONFIG) private readonly cfg: AppConfig, private readonly db: PrismaService) {
    if (cfg.push.fcm) { try { this.senders.set('fcm', new FcmSender(cfg.push.fcm)); } catch (e) { this.log.error((e as Error).message); } }
    if (cfg.push.apns) this.senders.set('apns', new ApnsSender(cfg.push.apns));
    this.log.log(`push: ${cfg.push.logOnly ? 'log only' : [...this.senders.keys()].join(', ') || 'no senders configured'}`);
  }

  get configured() { return { fcm: this.senders.has('fcm'), apns: this.senders.has('apns'), logOnly: this.cfg.push.logOnly }; }

  /** Sends to every active device; returns how many accepted it. */
  async sendToDevices(devices: { id: string; provider: string; token: string }[], msg: PushMessage): Promise<number> {
    let ok = 0;
    await Promise.all(devices.map(async (d) => {
      const sender = this.cfg.push.logOnly || d.provider === 'log' ? this.logSender : this.senders.get(d.provider);
      if (!sender) return;
      const r = await sender.send(d.token, msg);
      if (r === 'ok') ok++;
      else if (r === 'dead-token') await this.db.device.update({ where: { id: d.id }, data: { disabledAt: new Date() } }).catch(() => {});
    }));
    return ok;
  }

  /** Live Activity push (iOS). Logged only when push is in log mode or APNs isn't configured. */
  async liveActivity(token: string, aps: Record<string, unknown>, urgent: boolean) {
    const apns = this.senders.get('apns');
    if (this.cfg.push.logOnly || !(apns instanceof ApnsSender)) {
      this.log.log(`[LiveActivity] → ${token.slice(0, 10)}… ${String(aps.event)} ${JSON.stringify(aps['content-state'] ?? {})}`);
      return 'ok' as const;
    }
    return apns.sendLiveActivity(token, aps, urgent);
  }

  onApplicationShutdown() { for (const s of this.senders.values()) if (s instanceof ApnsSender) s.close(); }
}
