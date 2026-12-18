import { createApi } from '@pitchside/core';
import { API_URL } from './config';
import { getToken } from './token';

export type { Comparison, Feed, FeedFixture, FollowList, InboxItem, LeaderEntry, PlayerProfile, PlayerWithAge, PublicUser, TeamOverview, TransferRow } from '@pitchside/core';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** Called when the server rejects our token (e.g. account deleted elsewhere). */
let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

export const api = createApi(async <T,>(path: string, init?: { method?: string; body?: unknown }): Promise<T> => {
  const token = getToken();
  const res = await fetch(`${API_URL}${path}`, {
    method: init?.method ?? 'GET',
    headers: { ...(init?.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 401 && token && !path.startsWith('/v1/auth/')) onUnauthorized?.();
  if (!res.ok) {
    const msg = await res.json().then((j: { message?: string | string[] }) => (Array.isArray(j.message) ? j.message[0] : j.message)).catch(() => null);
    throw new ApiError(res.status, msg ?? `${res.status} ${path}`);
  }
  return (res.status === 204 ? null : await res.json()) as T;
});

export const qk = {
  fixtures: (date: string, tz: string) => ['fixtures', date, tz] as const,
  match: (id: string) => ['match', id] as const,
  preview: (id: string) => ['preview', id] as const,
  standings: (id: string) => ['standings', id] as const,
  config: ['config'] as const,
  competitions: ['competitions'] as const,
  me: ['me'] as const,
  feed: ['feed'] as const,
  inbox: ['inbox'] as const,
  follows: ['follows'] as const,
};
