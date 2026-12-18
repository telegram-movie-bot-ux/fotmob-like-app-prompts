import { createApi, type ApiRequest } from '@pitchside/core';

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
/** Name of the httpOnly cookie that holds the signed-in user's session token. */
export const TOKEN_COOKIE = 'ps_token';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** One request against the API. No caching here: the API already caches. */
function requester(token?: string, clientIp?: string): ApiRequest {
  return async <T,>(path: string, init: Parameters<ApiRequest>[1] = {}): Promise<T> => {
    const res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      cache: 'no-store',
      headers: { ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(clientIp ? { 'x-forwarded-for': clientIp } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    if (!res.ok) {
      const msg = await res.json().then((j: { message?: string | string[] }) => [j.message].flat().join(', ')).catch(() => '');
      throw new ApiError(res.status, msg || `${res.status} ${path}`);
    }
    return (res.status === 204 ? null : await res.json()) as T;
  };
}

/** Public client (no account). */
export const api = createApi(requester());
/** Client acting as the signed-in user. Server-side only: the token never reaches the browser's JavaScript. */
export const apiAs = (token: string) => createApi(requester(token));
/** Client that passes the visitor's IP on, so the API's per-IP sign-in limit applies per visitor, not to this server. */
export const apiFrom = (clientIp: string | undefined) => createApi(requester(undefined, clientIp));

/** Resolves to null when the API answers 404 (so pages can call notFound()). */
export async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try { return await p; } catch (e) { if ((e as { status?: number }).status === 404 || (e as { status?: number }).status === 400) return null; throw e; }
}
