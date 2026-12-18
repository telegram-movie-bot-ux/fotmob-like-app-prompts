import { Platform } from 'react-native';
import Purchases, { type PurchasesPackage } from 'react-native-purchases';
import type { ProPackage } from './billing';

/**
 * Pitchside Pro through RevenueCat (App Store / Google Play). The RevenueCat user id is our
 * account id, so the server's webhook knows whose Pro to switch on. Public SDK keys only:
 * EXPO_PUBLIC_REVENUECAT_IOS_KEY / EXPO_PUBLIC_REVENUECAT_ANDROID_KEY.
 */
const KEY = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
export const billingAvailable = !!KEY;
let configured = false;
let packages: PurchasesPackage[] = [];

export async function initBilling(userId: string | null) {
  if (!KEY || !userId) return;
  if (!configured) { Purchases.configure({ apiKey: KEY, appUserID: userId }); configured = true; }
  else await Purchases.logIn(userId);
}

export async function proPackages(): Promise<ProPackage[]> {
  if (!configured) return [];
  const o = await Purchases.getOfferings();
  packages = o.current?.availablePackages ?? [];
  return packages.map((p) => ({ id: p.identifier, title: p.product.title, price: p.product.priceString, period: p.product.subscriptionPeriod ?? null }));
}

export async function buyPro(id: string): Promise<'bought' | 'cancelled'> {
  const p = packages.find((x) => x.identifier === id);
  if (!p) throw new Error('That plan is no longer available.');
  try { await Purchases.purchasePackage(p); return 'bought'; }
  catch (e) { if ((e as { userCancelled?: boolean }).userCancelled) return 'cancelled'; throw e; }
}

export async function restorePro() { if (configured) await Purchases.restorePurchases(); }
