import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export interface IdentityClaims { sub: string; email: string | null; emailVerified: boolean; name: string | null }

const APPLE_ISS = 'https://appleid.apple.com';
const GOOGLE_ISS = ['https://accounts.google.com', 'accounts.google.com'];

/**
 * Verifies "Sign in with Apple" and Google ID tokens against each issuer's
 * published keys. Key sets are injectable so tests can sign their own tokens.
 */
export class IdTokenVerifier {
  constructor(
    private readonly cfg: { appleAudiences: string[]; googleAudiences: string[] },
    private readonly appleKeys: JWTVerifyGetKey = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys')),
    private readonly googleKeys: JWTVerifyGetKey = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
  ) {}

  get appleEnabled() { return this.cfg.appleAudiences.length > 0; }
  get googleEnabled() { return this.cfg.googleAudiences.length > 0; }

  async apple(token: string): Promise<IdentityClaims> {
    if (!this.appleEnabled) throw new Error('Sign in with Apple is not configured');
    const { payload } = await jwtVerify(token, this.appleKeys, { issuer: APPLE_ISS, audience: this.cfg.appleAudiences, algorithms: ['RS256'] });
    return { sub: String(payload.sub), email: (payload.email as string) ?? null, emailVerified: payload.email_verified === true || payload.email_verified === 'true', name: null };
  }

  async google(token: string): Promise<IdentityClaims> {
    if (!this.googleEnabled) throw new Error('Google sign-in is not configured');
    const { payload } = await jwtVerify(token, this.googleKeys, { issuer: GOOGLE_ISS, audience: this.cfg.googleAudiences, algorithms: ['RS256'] });
    return { sub: String(payload.sub), email: (payload.email as string) ?? null, emailVerified: payload.email_verified === true, name: (payload.name as string) ?? null };
  }
}

export const ID_TOKEN_VERIFIER = Symbol('ID_TOKEN_VERIFIER');
