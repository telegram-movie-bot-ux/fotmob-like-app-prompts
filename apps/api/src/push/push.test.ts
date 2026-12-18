import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttp2 } from 'node:http2';
import { createServer, type IncomingMessage } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { decodeProtectedHeader, decodeJwt } from 'jose';
import { FcmSender } from './fcm.sender';
import { ApnsSender } from './apns.sender';

const body = (req: IncomingMessage) => new Promise<string>((r) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => r(b)); });

test('FCM: gets an OAuth token once, sends v1 message, maps dead tokens', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  let tokenCalls = 0; const sent: any[] = [];
  const srv = createServer(async (req, res) => {
    const b = await body(req);
    if (req.url === '/token') {
      tokenCalls++;
      const assertion = new URLSearchParams(b).get('assertion')!;
      const claims = decodeJwt(assertion);
      assert.equal(claims.iss, 'svc@proj.iam.gserviceaccount.com');
      assert.equal(claims.scope, 'https://www.googleapis.com/auth/firebase.messaging');
      res.end(JSON.stringify({ access_token: 'at-1', expires_in: 3600 }));
      return;
    }
    assert.equal(req.headers.authorization, 'Bearer at-1');
    assert.equal(req.url, '/v1/projects/proj/messages:send');
    const m = JSON.parse(b).message; sent.push(m);
    if (m.token === 'dead') { res.statusCode = 404; res.end(JSON.stringify({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } })); return; }
    res.end(JSON.stringify({ name: 'projects/proj/messages/1' }));
  }).listen(0);
  const port = (srv.address() as { port: number }).port;
  const fcm = new FcmSender({ serviceAccountJson: JSON.stringify({ project_id: 'proj', client_email: 'svc@proj.iam.gserviceaccount.com', private_key: pem }), baseUrl: `http://localhost:${port}`, tokenUrl: `http://localhost:${port}/token` });
  const msg = { title: 'Goal!', body: 'Yilmaz 67\'', data: { fixtureId: 'f1' }, collapseKey: 'score-f1' };
  assert.equal(await fcm.send('tok-1', msg), 'ok');
  assert.equal(await fcm.send('dead', msg), 'dead-token');
  assert.equal(tokenCalls, 1);
  assert.equal(sent[0].notification.title, 'Goal!');
  assert.equal(sent[0].android.collapse_key, 'score-f1');
  assert.equal(sent[0].android.notification.channel_id, 'match-events');
  assert.deepEqual(sent[0].data, { fixtureId: 'f1' });
  srv.close();
});

test('APNs: ES256 provider token, headers, payload, dead tokens', async () => {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const seen: { headers: Record<string, unknown>; payload: any }[] = [];
  const srv = createHttp2();
  srv.on('stream', (stream, headers) => {
    let b = ''; stream.on('data', (d) => (b += d));
    stream.on('end', () => {
      seen.push({ headers, payload: JSON.parse(b) });
      const dead = String(headers[':path']).endsWith('/gone');
      stream.respond({ ':status': dead ? 410 : 200 });
      stream.end(dead ? JSON.stringify({ reason: 'Unregistered' }) : '');
    });
  });
  await new Promise<void>((r) => srv.listen(0, r));
  const port = (srv.address() as { port: number }).port;
  const apns = new ApnsSender({ keyP8: pem, keyId: 'KEY123', teamId: 'TEAM456', bundleId: 'app.pitchside', baseUrl: `http://localhost:${port}` });
  const msg = { title: 'Kick-off', body: 'A vs B', data: { fixtureId: 'f1' }, threadId: 'f1', collapseKey: 'score-f1' };
  assert.equal(await apns.send('abc', msg), 'ok');
  assert.equal(await apns.send('gone', msg), 'dead-token');
  const h = seen[0].headers;
  assert.equal(h[':path'], '/3/device/abc');
  assert.equal(h['apns-topic'], 'app.pitchside');
  assert.equal(h['apns-push-type'], 'alert');
  assert.equal(h['apns-collapse-id'], 'score-f1');
  const jwt = String(h.authorization).replace('bearer ', '');
  assert.deepEqual(decodeProtectedHeader(jwt), { alg: 'ES256', kid: 'KEY123' });
  assert.equal(decodeJwt(jwt).iss, 'TEAM456');
  assert.deepEqual(seen[0].payload.aps.alert, { title: 'Kick-off', body: 'A vs B' });
  assert.equal(seen[0].payload.aps['thread-id'], 'f1');
  assert.equal(seen[0].payload.fixtureId, 'f1');
  apns.close(); srv.close();
});
