// The Netlify sign-in helper, with a fake Google token server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, sealKey, seal, unseal } from '../netlify/functions/google-token.mjs';

const SITE = 'https://myinnerspace.netlify.app';
const env = { GOOGLE_CLIENT_SECRET: 'test-secret', VITE_GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com', URL: SITE };
const idToken = (p) => `x.${Buffer.from(JSON.stringify(p)).toString('base64url')}.y`;

function fakeGoogle() {
  const calls = [];
  let revoked = false;
  const fetchImpl = async (url, opts) => {
    const p = Object.fromEntries(new URLSearchParams(opts.body));
    calls.push({ url, p });
    const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.endsWith('/revoke')) {
      revoked = true;
      return res(200, {});
    }
    assert.equal(p.client_secret, 'test-secret');
    if (p.grant_type === 'authorization_code') {
      if (p.code !== 'good-code') return res(400, { error: 'invalid_grant' });
      assert.ok(p.redirect_uri === 'postmessage' || p.redirect_uri === `${SITE}/auth.html`, p.redirect_uri);
      return res(200, {
        access_token: 'at-1', expires_in: 3599, refresh_token: 'rt-secret',
        scope: 'openid https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/userinfo.email',
        id_token: idToken({ email: 'a@example.com', name: 'Ayu', picture: 'https://pic' }),
      });
    }
    if (p.grant_type === 'refresh_token') {
      if (revoked || p.refresh_token !== 'rt-secret') return res(400, { error: 'invalid_grant' });
      return res(200, { access_token: 'at-2', expires_in: 3599 });
    }
    return res(400, { error: 'unsupported' });
  };
  return { fetchImpl, calls };
}
const post = (h, body, origin = SITE) => h(new Request(`${SITE}/api/google-token`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body) }));

test('seal hides the refresh token and only the same key opens it', () => {
  const k = sealKey(env);
  const s = seal(k, { r: 'rt-secret' });
  assert.ok(!s.includes('rt-secret'));
  assert.deepEqual(unseal(k, s), { r: 'rt-secret' });
  assert.equal(unseal(sealKey({ GOOGLE_CLIENT_SECRET: 'other' }), s), null);
  assert.equal(unseal(k, s.slice(0, -2) + 'AA'), null);
  assert.equal(unseal(k, 'junk'), null);
});

test('sign in, renew without a tap, then sign out', async () => {
  const g = fakeGoogle();
  const h = createHandler({ env, fetchImpl: g.fetchImpl });
  assert.deepEqual(await (await h(new Request(`${SITE}/api/google-token`))).json(), { ready: true });

  const r1 = await post(h, { action: 'exchange', code: 'good-code' });
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get('access-control-allow-origin'), SITE);
  const d1 = await r1.json();
  assert.equal(d1.access_token, 'at-1');
  assert.deepEqual(d1.account, { email: 'a@example.com', name: 'Ayu', picture: 'https://pic' });
  assert.ok(d1.seal && !d1.seal.includes('rt-secret'));

  const d2 = await (await post(h, { action: 'refresh', seal: d1.seal })).json();
  assert.equal(d2.access_token, 'at-2');

  assert.equal((await post(h, { action: 'revoke', seal: d1.seal })).status, 200);
  const r3 = await post(h, { action: 'refresh', seal: d1.seal });
  assert.equal(r3.status, 401);
  assert.equal((await r3.json()).error, 'expired');
});

test('a code from Google\'s own sign-in page is traded with this site\'s /auth.html', async () => {
  const g = fakeGoogle();
  const h = createHandler({ env, fetchImpl: g.fetchImpl });
  const d = await (await post(h, { action: 'exchange', code: 'good-code', via: 'page' })).json();
  assert.equal(d.access_token, 'at-1');
  assert.equal(g.calls.at(-1).p.redirect_uri, `${SITE}/auth.html`);
  await post(h, { action: 'exchange', code: 'good-code' });
  assert.equal(g.calls.at(-1).p.redirect_uri, 'postmessage');
});

test('refuses other sites, bad codes, forged seals, and works only when configured', async () => {
  const g = fakeGoogle();
  const h = createHandler({ env, fetchImpl: g.fetchImpl });
  assert.equal((await post(h, { action: 'exchange', code: 'good-code' }, 'https://evil.example')).status, 403);
  assert.equal((await post(h, { action: 'exchange', code: 'bad' })).status, 400);
  assert.equal((await post(h, { action: 'refresh', seal: 'v1.AAAA' })).status, 401);
  assert.equal((await post(h, { action: 'refresh', seal: 'v1.AAAA' }, 'http://localhost:5180')).status, 401); // local dev allowed in
  const off = createHandler({ env: { URL: SITE }, fetchImpl: g.fetchImpl });
  assert.deepEqual(await (await off(new Request(`${SITE}/api/google-token`))).json(), { ready: false });
  assert.equal((await post(off, { action: 'refresh', seal: 'x' })).status, 503);
});
