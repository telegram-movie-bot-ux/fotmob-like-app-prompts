/** Free vs Pro. The server is the source of truth (store receipts arrive through RevenueCat). */
export type Plan = 'free' | 'pro';
export interface Entitlements { plan: Plan; proUntil: string | null; ads: boolean; askPerDay: number | null; advancedStats: boolean }

export const FREE_ASK_PER_DAY = 5;

export function entitlementsFor(proUntil: Date | null, now = new Date()): Entitlements {
  const pro = !!proUntil && proUntil.getTime() > now.getTime();
  return { plan: pro ? 'pro' : 'free', proUntil: proUntil?.toISOString() ?? null, ads: !pro, askPerDay: pro ? null : FREE_ASK_PER_DAY, advancedStats: pro };
}
