import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { hashPassword, newToken, tokenHash, verifyPassword } from './passwords';
import { IdTokenVerifier } from './id-token';

test('passwords hash with a salt and verify', async () => {
  const a = await hashPassword('correct horse'), b = await hashPassword('correct horse');
  assert.notEqual(a, b);
  assert.equal(await verifyPassword('correct horse', a), true);
  assert.equal(await verifyPassword('wrong', a), false);
  assert.equal(await verifyPassword('x', 'garbage'), false);
  const t = newToken();
  assert.equal(tokenHash(t.token), t.hash);
  assert.ok(t.token.length >= 40);
});

test('Apple and Google ID tokens: issuer, audience and signature are checked', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
  const keys = createLocalJWKSet({ keys: [jwk] });
  const v = new IdTokenVerifier({ appleAudiences: ['app.pitchside'], googleAudiences: ['web-client.apps.googleusercontent.com'] }, keys, keys);
  const sign = (claims: Record<string, unknown>, iss: string, aud: string, key = privateKey) =>
    new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(iss).setAudience(aud).setSubject('user-1').setIssuedAt().setExpirationTime('5m').sign(key);

  const apple = await v.apple(await sign({ email: 'a@example.com', email_verified: 'true' }, 'https://appleid.apple.com', 'app.pitchside'));
  assert.deepEqual(apple, { sub: 'user-1', email: 'a@example.com', emailVerified: true, name: null });
  const google = await v.google(await sign({ email: 'g@example.com', email_verified: true, name: 'Gee' }, 'https://accounts.google.com', 'web-client.apps.googleusercontent.com'));
  assert.equal(google.name, 'Gee');

  await assert.rejects(v.apple(await sign({}, 'https://appleid.apple.com', 'other.app')));
  await assert.rejects(v.google(await sign({}, 'https://evil.example', 'web-client.apps.googleusercontent.com')));
  const other = await generateKeyPair('RS256');
  await assert.rejects(v.apple(await sign({}, 'https://appleid.apple.com', 'app.pitchside', other.privateKey)));
  await assert.rejects(new IdTokenVerifier({ appleAudiences: [], googleAudiences: [] }, keys, keys).apple('x'), /not configured/);
});
