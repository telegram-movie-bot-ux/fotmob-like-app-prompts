'use server';
import { cookies, headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FollowKind } from '@pitchside/core';
import { apiAs, apiFrom, ApiError, TOKEN_COOKIE } from '../lib/api';
import { getToken } from '../lib/session';

const safeNext = (v: FormDataEntryValue | null) => {
  const s = typeof v === 'string' ? v : '';
  return s.startsWith('/') && !s.startsWith('//') ? s : '/following';
};

async function keep(token: string) {
  (await cookies()).set(TOKEN_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 180,
  });
}

/** Result of a failed attempt; the typed email and name come back so the form can refill them (React resets forms after an action). */
export type AuthState = { error: string | null; email?: string; displayName?: string };

/** Sign in or create an account; on success sets the httpOnly session cookie and goes on. */
export async function authenticate(_prev: AuthState, form: FormData): Promise<AuthState> {
  const mode = form.get('mode') === 'up' ? 'up' : 'in';
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || undefined;
  const api = apiFrom(ip);
  const fail = (error: string): AuthState => ({ error, email, displayName: String(form.get('displayName') ?? '') });
  try {
    const r = mode === 'up'
      ? await api.register({ email, password, displayName: String(form.get('displayName') ?? '').trim() || undefined })
      : await api.login({ email, password });
    await keep(r.token);
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    if (status === 401) return fail('Wrong email or password.');
    if (status === 409) return fail('There is already an account with this email. Sign in instead.');
    if (status === 429) return fail('Too many attempts. Try again in a few minutes.');
    return fail(e instanceof ApiError ? e.message : 'Could not reach the server.');
  }
  redirect(safeNext(form.get('next')));
}

export async function signOut() {
  const token = await getToken();
  if (token) await apiAs(token).logout().catch(() => {});
  (await cookies()).delete(TOKEN_COOKIE);
  redirect('/');
}

/** Follow or unfollow from a team, league or player page. Signed-out users go to sign in first. */
export async function toggleFollow(form: FormData) {
  const kind = String(form.get('kind')) as FollowKind;
  const id = String(form.get('id'));
  const back = safeNext(form.get('back'));
  const token = await getToken();
  if (!token) redirect(`/login?next=${encodeURIComponent(back)}`);
  const me = apiAs(token);
  if (form.get('on') === '1') await me.unfollow(kind, id); else await me.follow(kind, id);
  revalidatePath(back);
}
