// Google sign-in helper for My Inner Space (Netlify Function, /api/google-token).
//
// The browser signs in with Google's "code" flow and sends the one-time code here. This function
// trades it for an access token (1 hour) and a refresh token, using the OAuth client secret that only
// the server knows. The refresh token is NOT stored on the server: it is sealed (AES-256-GCM, key
// derived from the client secret) and handed back to the phone, which keeps the sealed blob. When the
// access token runs out, the phone sends the blob back and gets a fresh access token, so syncing keeps
// going without a tap. No database, nothing to clean up; signing out revokes the token at Google.
//
// Netlify environment variables:
//   GOOGLE_CLIENT_SECRET   (secret, required)  the OAuth client's secret from Google Cloud
//   VITE_GOOGLE_CLIENT_ID  (or GOOGLE_CLIENT_ID) the same client ID the app uses
//   TOKEN_KEY              (optional) own sealing key; changing it signs every phone out of the helper
//
// POST JSON { action: 'exchange', code, via } -> { access_token, expires_in, seal, account }
//           (via 'page': Google's sign-in page sent the code back to <this site>/auth.html; otherwise
//            the code came from the older GIS popup, redirect_uri 'postmessage')
//           { action: 'refresh', seal }  -> { access_token, expires_in }
//           { action: 'revoke', seal }   -> { ok: true }
// GET -> { ready } (whether the secret is set, so the app knows which sign-in to use)
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const LOCAL_ORIGINS = ['http://localhost:5180', 'http://localhost:5181', 'http://localhost:8888'];

const b64u = (buf) => Buffer.from(buf).toString('base64url');

export function sealKey(env) {
  const base = env.TOKEN_KEY || env.GOOGLE_CLIENT_SECRET || '';
  if (!base) return null;
  return Buffer.from(hkdfSync('sha256', base, 'my-inner-space', 'google-refresh-token-v1', 32));
}
export function seal(key, data) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(data), 'utf8'), c.final()]);
  return 'v1.' + b64u(Buffer.concat([iv, c.getAuthTag(), ct]));
}
export function unseal(key, blob) {
  if (typeof blob !== 'string' || !blob.startsWith('v1.') || blob.length > 4000) return null;
  try {
    const raw = Buffer.from(blob.slice(3), 'base64url');
    const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8'));
  } catch {
    return null;
  }
}
// the id_token comes straight from Google over TLS in the same response, so its payload is trusted here
function idTokenInfo(idToken) {
  try {
    const p = JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString('utf8'));
    return { email: p.email || '', name: p.name || p.given_name || p.email || '', picture: p.picture || '' };
  } catch {
    return null;
  }
}

export function createHandler({ env = process.env, fetchImpl = (...a) => fetch(...a) } = {}) {
  const clientId = (env.GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const secret = (env.GOOGLE_CLIENT_SECRET || '').trim();
  const key = sealKey({ ...env, GOOGLE_CLIENT_SECRET: secret });
  const ready = !!(clientId && secret && key);
  const allowed = new Set([env.URL, env.DEPLOY_PRIME_URL, env.DEPLOY_URL, ...LOCAL_ORIGINS].filter(Boolean));

  const google = async (url, params) => {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, body };
  };

  return async function handler(req) {
    const origin = req.headers.get('origin') || '';
    const cors = allowed.has(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    const json = (status, data) =>
      new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors } });

    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' },
      });
    }
    if (req.method === 'GET') return json(200, { ready });
    if (req.method !== 'POST') return json(405, { error: 'method' });
    // browsers always send Origin on POST; only this site (and local development) may use the helper
    if (!allowed.has(origin)) return json(403, { error: 'origin' });
    if (!ready) return json(503, { error: 'not-configured' });

    let input;
    try {
      input = await req.json();
    } catch {
      return json(400, { error: 'bad-request' });
    }

    if (input?.action === 'exchange') {
      if (typeof input.code !== 'string' || input.code.length > 2048) return json(400, { error: 'bad-request' });
      const r = await google(TOKEN_URL, {
        code: input.code,
        client_id: clientId,
        client_secret: secret,
        // must match the address Google sent the code to: this site's /auth.html (the Origin was checked above)
        redirect_uri: input.via === 'page' ? `${origin}/auth.html` : 'postmessage',
        grant_type: 'authorization_code',
      });
      if (!r.ok) return json(400, { error: r.body.error || 'exchange-failed' });
      if (!String(r.body.scope || '').split(' ').includes(DRIVE_SCOPE)) return json(400, { error: 'scope' });
      const account = idTokenInfo(r.body.id_token);
      return json(200, {
        access_token: r.body.access_token,
        expires_in: r.body.expires_in || 3600,
        seal: r.body.refresh_token ? seal(key, { r: r.body.refresh_token, e: account?.email || '' }) : null,
        account,
      });
    }

    if (input?.action === 'refresh' || input?.action === 'revoke') {
      const data = unseal(key, input.seal);
      if (!data?.r) return json(401, { error: 'expired' });
      if (input.action === 'revoke') {
        await google(REVOKE_URL, { token: data.r }).catch(() => null);
        return json(200, { ok: true });
      }
      const r = await google(TOKEN_URL, { refresh_token: data.r, client_id: clientId, client_secret: secret, grant_type: 'refresh_token' });
      // invalid_grant: the person removed the app's access, changed their password, or the token aged out
      if (!r.ok) return json(r.body.error === 'invalid_grant' ? 401 : 502, { error: r.body.error === 'invalid_grant' ? 'expired' : 'refresh-failed' });
      return json(200, { access_token: r.body.access_token, expires_in: r.body.expires_in || 3600 });
    }

    return json(400, { error: 'bad-request' });
  };
}

let cached = null;
export default async (req) => {
  cached ||= createHandler();
  return cached(req);
};

export const config = { path: '/api/google-token' };
