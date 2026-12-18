import { cookies } from 'next/headers';
import type { PublicUser } from '@pitchside/core';
import { apiAs, TOKEN_COOKIE } from './api';

export async function getToken(): Promise<string | null> {
  return (await cookies()).get(TOKEN_COOKIE)?.value ?? null;
}

/** The signed-in user, or null when signed out or the session has expired. */
export async function currentUser(): Promise<{ token: string; user: PublicUser } | null> {
  const token = await getToken();
  if (!token) return null;
  try { return { token, user: (await apiAs(token).me()).user }; } catch { return null; }
}
