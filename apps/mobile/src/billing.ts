/**
 * Store purchases (web build / not configured). The native build uses billing.native.ts (RevenueCat).
 * Pro on the web follows the account: buy it in the iOS or Android app and it applies everywhere.
 */
export interface ProPackage { id: string; title: string; price: string; period: string | null }
export const billingAvailable = false;
export async function initBilling(_userId: string | null): Promise<void> {}
export async function proPackages(): Promise<ProPackage[]> { return []; }
export async function buyPro(_id: string): Promise<'bought' | 'cancelled'> { throw new Error('Purchases are only available in the iOS and Android apps.'); }
export async function restorePro(): Promise<void> {}
