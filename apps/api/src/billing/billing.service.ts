import { timingSafeEqual } from 'node:crypto';
import { ForbiddenException, Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import type { User } from '@prisma/client';
import type Redis from 'ioredis';
import { entitlementsFor } from '@pitchside/core';
import { CONFIG, type AppConfig } from '../config';
import { PrismaService } from '../common/prisma.service';
import { REDIS } from '../common/redis';

/** The fields of a RevenueCat webhook event that Pitchside uses. */
export interface RevenueCatEvent {
  id: string;
  type: string;
  app_user_id: string;
  original_app_user_id?: string;
  aliases?: string[];
  transferred_from?: string[];
  transferred_to?: string[];
  entitlement_ids?: string[] | null;
  expiration_at_ms?: number | null;
  environment?: 'SANDBOX' | 'PRODUCTION';
}

const GRANTS = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE', 'SUBSCRIPTION_EXTENDED', 'TEMPORARY_ENTITLEMENT_GRANT']);
const ENDS = new Set(['EXPIRATION']);

const safeEqual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/**
 * Pro comes from App Store / Google Play purchases made through RevenueCat. The app
 * logs in to RevenueCat with the Pitchside user id, so webhook events name our user.
 * A cancellation keeps Pro until the paid period ends; EXPIRATION ends it.
 */
@Injectable()
export class BillingService {
  private readonly log = new Logger('Billing');
  constructor(private readonly db: PrismaService, @Inject(REDIS) private readonly redis: Redis, @Inject(CONFIG) private readonly cfg: AppConfig) {}

  entitlements(user: User) { return entitlementsFor(user.proUntil); }

  async webhook(authorization: string | undefined, body: { event?: RevenueCatEvent }) {
    const secret = this.cfg.billing.revenueCatWebhookSecret;
    if (!secret) throw new ForbiddenException('RevenueCat webhook is not configured');
    const given = (authorization ?? '').replace(/^Bearer\s+/i, '');
    if (!safeEqual(given, secret)) throw new UnauthorizedException();
    const e = body?.event;
    if (!e?.id || !e.type) return { ok: true, ignored: 'no event' };
    if (!(await this.redis.set(`rc:event:${e.id}`, '1', 'EX', 7 * 86_400, 'NX'))) return { ok: true, duplicate: true };

    if (e.type === 'TRANSFER') {
      const from = e.transferred_from ?? [], to = e.transferred_to ?? [];
      const source = await this.db.user.findFirst({ where: { id: { in: from } } });
      if (source?.proUntil) {
        await this.db.user.updateMany({ where: { id: { in: to } }, data: { proUntil: source.proUntil } });
        await this.db.user.update({ where: { id: source.id }, data: { proUntil: null } });
      }
      return { ok: true };
    }
    const ours = (e.entitlement_ids ?? []).includes(this.cfg.billing.entitlement);
    if (!ours && !ENDS.has(e.type)) return { ok: true, ignored: 'other entitlement' };
    const ids = [e.app_user_id, e.original_app_user_id, ...(e.aliases ?? [])].filter((x): x is string => !!x);
    const user = await this.db.user.findFirst({ where: { id: { in: ids } } });
    if (!user) { this.log.warn(`event ${e.type} for unknown user`); return { ok: true, ignored: 'unknown user' }; }
    if (GRANTS.has(e.type)) {
      // Lifetime / non-expiring purchases come without an expiry.
      const until = e.expiration_at_ms ? new Date(e.expiration_at_ms) : new Date(Date.now() + 100 * 365 * 86_400_000);
      await this.db.user.update({ where: { id: user.id }, data: { proUntil: until } });
    } else if (ENDS.has(e.type)) {
      await this.db.user.update({ where: { id: user.id }, data: { proUntil: e.expiration_at_ms ? new Date(e.expiration_at_ms) : new Date() } });
    }
    return { ok: true };
  }

  /** Development only (DEV_GRANT_PRO): 30 days of Pro for the caller, to test Pro screens without a store. */
  async devGrant(user: User) {
    if (!this.cfg.devGrantPro) throw new ForbiddenException();
    const updated = await this.db.user.update({ where: { id: user.id }, data: { proUntil: new Date(Date.now() + 30 * 86_400_000) } });
    return entitlementsFor(updated.proUntil);
  }
}
