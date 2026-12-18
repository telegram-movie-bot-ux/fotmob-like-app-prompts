import { defaultFlags, type FeatureFlags } from '@pitchside/core';

const bool = (v: string | undefined, d: boolean) => (v == null || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase()));
const num = (v: string | undefined, d: number) => (v == null || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

export interface AppConfig {
  port: number;
  databaseUrl: string;
  redisUrl: string;
  provider: 'api-football' | 'mock';
  apiFootball: { key: string; baseUrl: string; maxPerMinute: number; maxPerDay: number; leagues: number[] };
  mockSpeed: number;
  livePollSeconds: number;
  daysBack: number;
  daysAhead: number;
  ingestEnabled: boolean;
  flags: FeatureFlags;
  /** Public base URL of this API (for calendar links). */
  publicUrl: string;
  /** Express 'trust proxy': which callers may set X-Forwarded-For (the web server, a load balancer). */
  trustProxy: string;
  auth: { sessionDays: number; appleAudiences: string[]; googleAudiences: string[] };
  push: {
    fcm: { serviceAccountJson: string; baseUrl: string; tokenUrl: string } | null;
    apns: { keyP8: string; keyId: string; teamId: string; bundleId: string; production: boolean; baseUrl: string } | null;
    /** Log pushes instead of sending them (development). */
    logOnly: boolean;
  };
  news: { feeds: NewsFeedConfig[]; mock: boolean; refreshMinutes: number };
  /** AI match insights and Ask Pitchside. Off (template text, no chat model) without a key. */
  ai: { enabled: boolean; model: string; askPerDayPro: number };
  /** RevenueCat webhook: shared secret in the Authorization header, and the entitlement that means Pro. */
  billing: { revenueCatWebhookSecret: string | null; entitlement: string };
  /** Lets a developer grant Pro to their own account without a store purchase. Never set in production. */
  devGrantPro: boolean;
}

export interface NewsFeedConfig { name: string; url: string; lang: string; tier: 'high' | 'medium' | 'low' }

const list = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** A secret given inline, as base64, or as a file path. */
function secret(v: string | undefined): string {
  if (!v) return '';
  if (v.startsWith('-----BEGIN') || v.trim().startsWith('{')) return v;
  if (v.startsWith('base64:')) return Buffer.from(v.slice(7), 'base64').toString('utf8');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  try { return require('node:fs').readFileSync(v, 'utf8'); } catch { return ''; }
}

function feeds(v: string | undefined): NewsFeedConfig[] {
  if (!v) return [];
  try {
    const arr = JSON.parse(v) as Partial<NewsFeedConfig>[];
    return arr.filter((f) => f.url && f.name).map((f) => ({ name: f.name!, url: f.url!, lang: f.lang ?? 'en', tier: f.tier === 'high' || f.tier === 'low' ? f.tier : 'medium' }));
  } catch { throw new Error('NEWS_FEEDS must be a JSON array of {name,url,lang,tier}'); }
}

export function loadConfig(env = process.env): AppConfig {
  const provider = (env.DATA_PROVIDER ?? 'mock') as AppConfig['provider'];
  if (provider !== 'mock' && provider !== 'api-football') throw new Error(`Unknown DATA_PROVIDER "${provider}"`);
  return {
    port: num(env.PORT, 4000),
    databaseUrl: env.DATABASE_URL ?? '',
    redisUrl: env.REDIS_URL ?? 'redis://localhost:6379',
    provider,
    apiFootball: {
      key: env.API_FOOTBALL_KEY ?? '',
      baseUrl: env.API_FOOTBALL_BASE_URL || 'https://v3.football.api-sports.io',
      maxPerMinute: num(env.API_FOOTBALL_MAX_PER_MINUTE, 10),
      maxPerDay: num(env.API_FOOTBALL_MAX_PER_DAY, 100),
      leagues: (env.API_FOOTBALL_LEAGUES ?? '').split(',').map((s) => parseInt(s.trim(), 10)).filter((n) => !Number.isNaN(n)),
    },
    mockSpeed: num(env.MOCK_SPEED, 1),
    livePollSeconds: Math.max(5, num(env.LIVE_POLL_SECONDS, 15)),
    daysBack: num(env.FIXTURE_DAYS_BACK, 1),
    daysAhead: num(env.FIXTURE_DAYS_AHEAD, 3),
    ingestEnabled: bool(env.INGEST_ENABLED, true),
    flags: {
      ...defaultFlags,
      xg: bool(env.FEATURE_XG, false),
      shotMap: bool(env.FEATURE_SHOT_MAP, false),
      momentum: bool(env.FEATURE_MOMENTUM, false),
      // Match text always works: written by AI with a key, from templates without one.
      aiInsights: bool(env.FEATURE_AI_INSIGHTS, true),
      ask: bool(env.AI_ENABLED, !!env.ANTHROPIC_API_KEY),
      socialChat: bool(env.FEATURE_CHAT, true),
      fantasy: bool(env.FEATURE_FANTASY, true),
      predictions: bool(env.FEATURE_PREDICTIONS, true),
    },
    trustProxy: env.TRUST_PROXY ?? 'loopback',
    publicUrl: (env.PUBLIC_URL ?? `http://localhost:${num(env.PORT, 4000)}`).replace(/\/$/, ''),
    auth: { sessionDays: num(env.SESSION_DAYS, 180), appleAudiences: list(env.APPLE_CLIENT_IDS), googleAudiences: list(env.GOOGLE_CLIENT_IDS) },
    push: (() => {
      const sa = secret(env.FCM_SERVICE_ACCOUNT);
      const p8 = secret(env.APNS_KEY);
      return {
        fcm: sa ? { serviceAccountJson: sa, baseUrl: env.FCM_BASE_URL || 'https://fcm.googleapis.com', tokenUrl: env.FCM_TOKEN_URL || 'https://oauth2.googleapis.com/token' } : null,
        apns: p8 && env.APNS_KEY_ID && env.APNS_TEAM_ID && env.APNS_BUNDLE_ID ? {
          keyP8: p8, keyId: env.APNS_KEY_ID, teamId: env.APNS_TEAM_ID, bundleId: env.APNS_BUNDLE_ID, production: bool(env.APNS_PRODUCTION, false),
          baseUrl: env.APNS_BASE_URL || (bool(env.APNS_PRODUCTION, false) ? 'https://api.push.apple.com' : 'https://api.sandbox.push.apple.com'),
        } : null,
        logOnly: bool(env.PUSH_LOG_ONLY, !sa && !p8),
      };
    })(),
    news: { feeds: feeds(env.NEWS_FEEDS), mock: bool(env.NEWS_MOCK, provider === 'mock'), refreshMinutes: Math.max(5, num(env.NEWS_REFRESH_MINUTES, 15)) },
    ai: { enabled: bool(env.AI_ENABLED, !!env.ANTHROPIC_API_KEY), model: env.AI_MODEL || 'claude-opus-5-5', askPerDayPro: Math.max(1, num(env.AI_ASK_PER_DAY_PRO, 200)) },
    billing: { revenueCatWebhookSecret: env.REVENUECAT_WEBHOOK_SECRET || null, entitlement: env.REVENUECAT_ENTITLEMENT || 'pro' },
    devGrantPro: bool(env.DEV_GRANT_PRO, false) && env.NODE_ENV !== 'production',
  };
}

export const CONFIG = Symbol('CONFIG');
