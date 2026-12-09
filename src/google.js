import { t } from './i18n.js';
// Google sign-in with Google Identity Services.
// Two ways, picked when signing in:
//   - with the sign-in helper (Netlify Function /api/google-token, which knows the client secret):
//     Google's "code" flow. The helper returns a sealed refresh token that stays on this phone, and
//     new access tokens are fetched with it whenever needed, so syncing never needs a tap.
//   - without it (helper not set up, e.g. local development): the token flow. Access tokens last
//     1 hour; after that one tap (the sync chip, or saving) asks Google again.
const CLIENT_ID = (import.meta.env?.VITE_GOOGLE_CLIENT_ID || '').trim();
const AUTH_URL = (import.meta.env?.VITE_AUTH_URL || (import.meta.env?.PROD ? '/api/google-token' : '')).trim();
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata openid email profile';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const ACCOUNT_KEY = 'lembar.google';
const TOKEN_KEY = 'lembar.token';
const SEAL_KEY = 'lembar.gseal';

let gisPromise = null;
let token = readToken();
let helperReady = null; // Promise<boolean>
let refreshing = null;

function readToken() {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
    return t && t.exp > Date.now() + 30_000 ? t : null;
  } catch {
    return null;
  }
}

export const isConfigured = () => !!CLIENT_ID;

export function account() {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
  } catch {
    return null;
  }
}
export const isConnected = () => !!account();
const sealed = () => localStorage.getItem(SEAL_KEY) || '';
// true when a sync can get a token without a tap (a valid token, or the helper can renew it)
export const canSync = () => hasToken() || (!!sealed() && !!AUTH_URL);

async function helper(body) {
  const res = await fetch(AUTH_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { status: res.status, code: data.error });
  return data;
}
function useHelper() {
  if (!AUTH_URL) return Promise.resolve(false);
  helperReady ||= fetch(AUTH_URL, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : { ready: false }))
    .then((d) => !!d.ready)
    .catch(() => {
      helperReady = null; // offline: ask again next time
      return false;
    });
  return helperReady;
}
function keepToken(accessToken, expiresIn) {
  token = { t: accessToken, exp: Date.now() + Number(expiresIn || 3600) * 1000 };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  return token.t;
}
export function hasToken() {
  if (token && token.exp > Date.now() + 30_000) return true;
  token = null;
  return false;
}
export function forgetToken() {
  token = null;
  localStorage.removeItem(TOKEN_KEY);
}

// warm up before a sign-in button can be tapped, so Google's popup opens right inside the tap
export function prepare() {
  if (!CLIENT_ID) return;
  useHelper();
  loadGis().catch(() => {});
}

export function loadGis() {
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      if (window.google?.accounts?.oauth2) return resolve();
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        gisPromise = null;
        reject(new Error(t('g.loadFail')));
      };
      document.head.appendChild(s);
    });
  }
  return gisPromise;
}

// Google's popup for the code flow; resolves with a one-time code for the helper
function requestCode({ hint }) {
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initCodeClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      ux_mode: 'popup',
      login_hint: hint || undefined,
      callback: (r) => (r.error ? reject(new Error(r.error_description || r.error)) : resolve(r.code)),
      error_callback: (e) => {
        const map = { popup_closed: t('g.popupClosed'), popup_failed_to_open: t('g.popupBlocked') };
        reject(new Error(map[e?.type] || t('g.failed')));
      },
    });
    client.requestCode();
  });
}
async function signInWithHelper(hint) {
  const code = await requestCode({ hint });
  let r;
  try {
    r = await helper({ action: 'exchange', code });
  } catch (e) {
    throw new Error(e.code === 'scope' ? t('g.scope') : t('g.failed'));
  }
  if (r.seal) localStorage.setItem(SEAL_KEY, r.seal);
  else localStorage.removeItem(SEAL_KEY);
  keepToken(r.access_token, r.expires_in);
  return r.account;
}

function requestToken({ prompt, hint }) {
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      login_hint: hint || undefined,
      callback: (r) => {
        if (r.error) return reject(new Error(r.error_description || r.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, DRIVE_SCOPE)) {
          return reject(new Error(t('g.scope')));
        }
        token = { t: r.access_token, exp: Date.now() + Number(r.expires_in || 3600) * 1000 };
        localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
        resolve(token.t);
      },
      error_callback: (e) => {
        const map = {
          popup_closed: t('g.popupClosed'),
          popup_failed_to_open: t('g.popupBlocked'),
        };
        reject(new Error(map[e?.type] || t('g.failed')));
      },
    });
    client.requestAccessToken({ prompt });
  });
}

// Must be called from a click/tap handler (browsers block popups otherwise).
export async function connect() {
  if (!CLIENT_ID) throw new Error(t('g.noClient'));
  const [, viaHelper] = await Promise.all([loadGis(), useHelper()]);
  let acc = viaHelper ? await signInWithHelper() : null;
  const tok = viaHelper ? token.t : await requestToken({ prompt: 'consent' });
  if (!acc?.email) {
    const info = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${tok}` } }).then((r) => r.json());
    acc = { email: info.email, name: info.name || info.given_name || info.email, picture: info.picture || '' };
  }
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(acc));
  return acc;
}

// Returns a valid access token, or null. With interactive=true (inside a tap) it may show
// Google's popup, which closes by itself when consent was already given.
export async function getToken({ interactive = false } = {}) {
  if (hasToken()) return token.t;
  if (!isConnected() || !CLIENT_ID) return null;
  if (sealed() && AUTH_URL) {
    refreshing ||= helper({ action: 'refresh', seal: sealed() })
      .then((r) => keepToken(r.access_token, r.expires_in))
      .catch((e) => {
        if (e.status === 401) localStorage.removeItem(SEAL_KEY); // access was removed: sign in again with a tap
        return null;
      })
      .finally(() => {
        refreshing = null;
      });
    const fresh = await refreshing;
    if (fresh) return fresh;
  }
  if (!interactive) return null;
  await loadGis();
  // signed in before the helper existed (or its token was revoked): move to the helper on this tap
  if (await useHelper()) {
    await signInWithHelper(account()?.email);
    return token.t;
  }
  return requestToken({ prompt: '', hint: account()?.email });
}

// Confirms the person at the screen can sign in to the same Google account (used by "Lupa PIN").
export async function verifySameAccount() {
  const acc = account();
  if (!acc) return false;
  await loadGis();
  const tok = await requestToken({ prompt: 'select_account', hint: acc.email });
  const info = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${tok}` } }).then((r) => r.json());
  return info.email === acc.email;
}

export function disconnect() {
  const t = token?.t;
  const s = sealed();
  if (s && AUTH_URL) helper({ action: 'revoke', seal: s }).catch(() => {});
  localStorage.removeItem(SEAL_KEY);
  forgetToken();
  localStorage.removeItem(ACCOUNT_KEY);
  localStorage.removeItem('lembar.lastSync');
  if (t && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t, () => {});
}

export function currentTokenValue() {
  return hasToken() ? token.t : null;
}
