import { BadRequestException, ConflictException, HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type Redis from 'ioredis';
import type { User } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { REDIS } from '../common/redis';
import { CONFIG, type AppConfig } from '../config';
import { hashPassword, newToken, tokenHash, verifyPassword } from './passwords';
import { ID_TOKEN_VERIFIER, IdTokenVerifier, type IdentityClaims } from './id-token';

export interface AuthResult { token: string; user: PublicUser; merged: boolean }
export type PublicUser = ReturnType<typeof publicUser>;

export const publicUser = (u: User) => ({
  id: u.id, email: u.email, displayName: u.displayName, country: u.country, lang: u.lang, timeZone: u.timeZone,
  anonymous: !u.email && !u.appleSub && !u.googleSub, hasPassword: !!u.passwordHash, apple: !!u.appleSub, google: !!u.googleSub,
  onboarded: !!u.onboardedAt, createdAt: u.createdAt.toISOString(),
});

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.trim().slice(0, max) : '');

@Injectable()
export class AuthService {
  constructor(
    private readonly db: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(CONFIG) private readonly cfg: AppConfig,
    @Inject(ID_TOKEN_VERIFIER) private readonly idTokens: IdTokenVerifier,
  ) {}

  get providers() { return { email: true, apple: this.idTokens.appleEnabled, google: this.idTokens.googleEnabled }; }

  /** Looks up a bearer token; refreshes its last-used time at most hourly. */
  async userForToken(token: string): Promise<User | null> {
    const s = await this.db.session.findUnique({ where: { tokenHash: tokenHash(token) }, include: { user: true } });
    if (!s || s.expiresAt < new Date()) return null;
    if (Date.now() - s.lastUsedAt.getTime() > 3_600_000) {
      await this.db.session.update({ where: { id: s.id }, data: { lastUsedAt: new Date(), expiresAt: this.expiry() } });
    }
    return s.user;
  }

  private expiry() { return new Date(Date.now() + this.cfg.auth.sessionDays * 86_400_000); }

  private async session(userId: string): Promise<string> {
    const { token, hash } = newToken();
    await this.db.session.create({ data: { userId, tokenHash: hash, expiresAt: this.expiry() } });
    return token;
  }

  async anonymous(input: { lang?: unknown; timeZone?: unknown; country?: unknown }): Promise<AuthResult> {
    const user = await this.db.user.create({ data: this.profileFields(input) });
    return { token: await this.session(user.id), user: publicUser(user), merged: false };
  }

  profileFields(input: { lang?: unknown; timeZone?: unknown; country?: unknown; displayName?: unknown }) {
    const out: { lang?: string; timeZone?: string; country?: string | null; displayName?: string | null } = {};
    const lang = clean(input.lang, 10);
    if (lang) out.lang = /^es\b/i.test(lang) ? 'es' : 'en';
    const tz = clean(input.timeZone, 64);
    if (tz) { try { new Intl.DateTimeFormat('en', { timeZone: tz }); out.timeZone = tz; } catch { /* ignore bad zone */ } }
    if (input.country !== undefined) out.country = /^[A-Za-z]{2}$/.test(clean(input.country, 2)) ? clean(input.country, 2).toUpperCase() : null;
    if (input.displayName !== undefined) out.displayName = clean(input.displayName, 60) || null;
    return out;
  }

  /** 10 attempts per 10 minutes per email and per IP. */
  private async throttle(keys: string[]) {
    for (const k of keys) {
      const n = await this.redis.multi().incr(`auth:rl:${k}`).expire(`auth:rl:${k}`, 600, 'NX').exec();
      if (Number(n?.[0]?.[1]) > 10) throw new HttpException('Too many attempts, try again in a few minutes', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async register(body: { email?: unknown; password?: unknown; displayName?: unknown }, current: User | null, ip: string): Promise<AuthResult> {
    const email = clean(body.email, 320).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!EMAIL_RE.test(email)) throw new BadRequestException('Enter a valid email address');
    if (password.length < 8 || password.length > 200) throw new BadRequestException('Password must be at least 8 characters');
    await this.throttle([`ip:${ip}`]);
    if (await this.db.user.findUnique({ where: { email } })) throw new ConflictException('An account with this email already exists. Sign in instead.');
    const data = { email, passwordHash: await hashPassword(password), ...this.profileFields({ displayName: body.displayName }) };
    // Upgrade the guest account in place, so follows and devices carry over.
    const user = current && !current.email && !current.appleSub && !current.googleSub
      ? await this.db.user.update({ where: { id: current.id }, data })
      : await this.db.user.create({ data });
    return { token: await this.session(user.id), user: publicUser(user), merged: false };
  }

  async login(body: { email?: unknown; password?: unknown }, current: User | null, ip: string): Promise<AuthResult> {
    const email = clean(body.email, 320).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    await this.throttle([`ip:${ip}`, `email:${email}`]);
    const user = email ? await this.db.user.findUnique({ where: { email } }) : null;
    const ok = user?.passwordHash ? await verifyPassword(password, user.passwordHash) : (await hashPassword('timing-equaliser'), false);
    if (!user || !ok) throw new UnauthorizedException('Wrong email or password');
    return this.signInto(user, current);
  }

  async withApple(body: { identityToken?: unknown; fullName?: unknown }, current: User | null): Promise<AuthResult> {
    const claims = await this.idTokens.apple(clean(body.identityToken, 8192)).catch((e) => { throw new UnauthorizedException(`Apple sign-in failed: ${(e as Error).message}`); });
    return this.withIdentity('appleSub', claims, clean(body.fullName, 60) || null, current);
  }

  async withGoogle(body: { idToken?: unknown }, current: User | null): Promise<AuthResult> {
    const claims = await this.idTokens.google(clean(body.idToken, 8192)).catch((e) => { throw new UnauthorizedException(`Google sign-in failed: ${(e as Error).message}`); });
    return this.withIdentity('googleSub', claims, claims.name, current);
  }

  private async withIdentity(field: 'appleSub' | 'googleSub', c: IdentityClaims, name: string | null, current: User | null): Promise<AuthResult> {
    let user = await this.db.user.findUnique({ where: field === 'appleSub' ? { appleSub: c.sub } : { googleSub: c.sub } });
    // Link to an existing email account only when the provider has verified the address.
    if (!user && c.email && c.emailVerified) {
      const byEmail = await this.db.user.findUnique({ where: { email: c.email.toLowerCase() } });
      if (byEmail) user = await this.db.user.update({ where: { id: byEmail.id }, data: { [field]: c.sub } });
    }
    if (user) return this.signInto(user, current);
    const data = { [field]: c.sub, email: c.email && c.emailVerified ? c.email.toLowerCase() : null, displayName: name };
    if (current && !current.email && !current.appleSub && !current.googleSub) {
      user = await this.db.user.update({ where: { id: current.id }, data });
    } else {
      user = await this.db.user.create({ data });
    }
    return { token: await this.session(user.id), user: publicUser(user), merged: false };
  }

  /** Signs into an existing account; a guest's follows and devices move across and the guest is removed. */
  private async signInto(user: User, current: User | null): Promise<AuthResult> {
    let merged = false;
    if (current && current.id !== user.id && !current.email && !current.appleSub && !current.googleSub) {
      const follows = await this.db.follow.findMany({ where: { userId: current.id } });
      await this.db.$transaction([
        this.db.follow.createMany({ data: follows.map((f) => ({ ...f, userId: user.id, alerts: f.alerts ?? undefined })), skipDuplicates: true }),
        this.db.device.updateMany({ where: { userId: current.id }, data: { userId: user.id } }),
        this.db.user.delete({ where: { id: current.id } }),
      ]);
      merged = follows.length > 0;
    }
    return { token: await this.session(user.id), user: publicUser(user), merged };
  }

  async logout(token: string) { await this.db.session.deleteMany({ where: { tokenHash: tokenHash(token) } }); }

  async changePassword(user: User, body: { current?: unknown; next?: unknown }) {
    const next = typeof body.next === 'string' ? body.next : '';
    if (next.length < 8 || next.length > 200) throw new BadRequestException('Password must be at least 8 characters');
    if (user.passwordHash && !(await verifyPassword(typeof body.current === 'string' ? body.current : '', user.passwordHash))) throw new UnauthorizedException('Current password is wrong');
    await this.db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } });
  }

  /** Deletes the account and everything tied to it (required by the app stores). */
  /** Removes the account and everything tied to it. Leagues the user owned pass to their longest-standing member. */
  async deleteAccount(user: User) {
    await this.db.$transaction(async (tx) => {
      await tx.predictionLeagueMember.deleteMany({ where: { userId: user.id } });
      await tx.chatReport.deleteMany({ where: { userId: user.id } });
      for (const l of await tx.predictionLeague.findMany({ where: { ownerId: user.id }, include: { members: { orderBy: { joinedAt: 'asc' }, take: 1 } } })) {
        if (l.members[0]) await tx.predictionLeague.update({ where: { id: l.id }, data: { ownerId: l.members[0].userId } });
        else await tx.predictionLeague.delete({ where: { id: l.id } });
      }
      await tx.user.delete({ where: { id: user.id } });
    });
  }
}
