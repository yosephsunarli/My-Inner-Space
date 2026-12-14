import { t } from './i18n.js';
import { isPlayApp } from './install.js';
// Google sign-in with Google Identity Services.
// Two ways, picked when signing in:
//   - with the sign-in helper (Netlify Function /api/google-token, which knows the client secret):
//     Google's "code" flow on Google's own sign-in page. The tap opens that page in a new window
//     (or this one, when windows are blocked); it sends the code back to /auth.html, which hands it
//     to this page; the helper trades it for a sealed refresh token that stays on this phone, and
//     new access tokens are fetched with it whenever needed, so syncing never needs a tap.
//     No Google script is loaded for this (it is ~110 KB: too much for a 10 KB/s line).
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
let helperValue = null; // what the helper said about itself (null: no answer yet)
let refreshing = null;
const GIS_URL = 'https://accounts.google.com/gsi/client';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// a sync or sign-in that failed because the line is bad, not because access was taken away
const netError = (msg) => Object.assign(new Error(msg), { network: true });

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
    .then((d) => {
      helperValue = !!d.ready;
      return helperValue;
    })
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

// sign in on Google's own page (needs the helper; assumed there until it says otherwise)
const pageFlow = () => !!AUTH_URL && helperValue !== false;

// warm up before a sign-in button can be tapped, so Google's window opens right inside the tap
export function prepare() {
  if (!CLIENT_ID) return;
  useHelper();
  if (!pageFlow()) loadGis().catch(() => {});
}

export const gisReady = () => !!window.google?.accounts?.oauth2;

function addGisScript() {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GIS_URL;
    s.async = true;
    s.onload = () => (gisReady() ? resolve() : reject(new Error('gis-empty')));
    s.onerror = () => {
      s.remove();
      reject(new Error('gis-error'));
    };
    document.head.appendChild(s);
  });
}
// After the script failed 3 times: no internet, a line too bad to reach Google, or Google is reachable
// but only its sign-in script is refused (an ad blocker, Brave Shields, a filtering DNS).
async function whyGisFailed() {
  if (!navigator.onLine) return t('g.loadOffline');
  try {
    await Promise.race([fetch('https://www.google.com/generate_204', { mode: 'no-cors', cache: 'no-store' }), sleep(8000).then(() => Promise.reject(new Error('slow')))]);
    return t('g.loadBlocked');
  } catch {
    return t('g.loadFail');
  }
}
// Google's sign-in script. A slow or shaky line often loses one try, so it gets three.
export function loadGis() {
  if (gisReady()) return Promise.resolve();
  gisPromise ||= (async () => {
    try {
      for (let i = 0; i < 3; i++) {
        try {
          return await addGisScript();
        } catch {
          if (gisReady()) return; // an earlier, slower try finished after all
          if (i < 2) await sleep(1500 * (i + 1));
        }
      }
      throw new Error(await whyGisFailed());
    } finally {
      gisPromise = null; // loaded (gisReady() answers from now on), or the next tap tries again
    }
  })();
  return gisPromise;
}

// A sign-in button shows a small spinner in place of the G until Google's script is here, so the
// tap can open Google's window at once.
export function armSignIn(root) {
  if (!CLIENT_ID || !root) return;
  prepare();
  if (pageFlow() || gisReady()) return;
  const btns = [...root.querySelectorAll('.btn.google')];
  btns.forEach((b) => b.classList.add('warming'));
  const done = () => btns.forEach((b) => b.classList.remove('warming'));
  loadGis().then(done, done);
}

// ---------- sign-in on Google's own page ----------
const PENDING_KEY = 'lembar.oauth'; // { state, at, hash } of the sign-in this browser started
const RESULT_KEY = 'lembar.oauthResult'; // { code, state, error } left by /auth.html
const AUTH_PAGE = '/auth.html';
let waiter = null; // the connect() waiting in this window
let startedHere = null; // state of the sign-in this window opened (other open tabs leave its answer alone)
let gotResult = false;
let completing = null;
let onSignedIn = null; // (account, error, hash) for a sign-in that finished outside connect()

export const onPageSignIn = (fn) => {
  onSignedIn = fn;
};
function readJSON(k) {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null');
  } catch {
    return null;
  }
}
const randomState = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' })[c]);

// Opens Google's sign-in page. Must run inside the tap, before anything is awaited, or the window is blocked.
function startPageSignIn({ hint, sameWindowOk }) {
  const state = randomState();
  startedHere = state;
  localStorage.setItem(PENDING_KEY, JSON.stringify({ state, at: Date.now(), hash: location.hash || '#/' }));
  localStorage.removeItem(RESULT_KEY);
  const params = { client_id: CLIENT_ID, redirect_uri: location.origin + AUTH_PAGE, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state };
  if (hint) params.login_hint = hint;
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams(params);
  // an iPhone home-screen app opens new windows in Safari, which can't hand the code back, and the Play Store
  // app would put Google's page in a second tab: both use this window
  const win = navigator.standalone === true || isPlayApp() ? null : window.open(url, 'lembar-google');
  if (!win) {
    if (!sameWindowOk) {
      localStorage.removeItem(PENDING_KEY);
      return Promise.reject(new Error(t('g.tapAgain')));
    }
    location.assign(url); // comes back through /auth.html; this page finishes the sign-in when it opens again
    return new Promise(() => {});
  }
  gotResult = false;
  return new Promise((resolve, reject) => {
    waiter?.reject(new Error(t('g.popupClosed')));
    const me = {};
    // back here with no answer from Google's window: take it as closed (a late answer still signs in)
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      setTimeout(() => {
        if (!gotResult && waiter === me) {
          waiter = null;
          me.reject(new Error(t('g.popupClosed')));
        }
      }, 4000);
    };
    const done = () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
    me.resolve = (v) => (done(), resolve(v));
    me.reject = (e) => (done(), reject(e));
    waiter = me;
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
  });
}

// /auth.html left Google's answer: trade the code once. Live messages are for the window that opened
// Google's page; a window that is just opening (it went to Google itself, or was reloaded) takes it from storage.
function takeResult(r, { live = false } = {}) {
  const pending = readJSON(PENDING_KEY);
  if (!pending || !r || r.state !== pending.state || completing) return false;
  if (live && r.state !== startedHere) return false;
  startedHere = null;
  localStorage.removeItem(RESULT_KEY);
  localStorage.removeItem(PENDING_KEY);
  if (Date.now() - pending.at > 30 * 60_000) return false;
  gotResult = true;
  const settle = (acc, err) => {
    const w = waiter;
    waiter = null;
    if (w) return err ? w.reject(err) : w.resolve(acc);
    onSignedIn?.(acc, err, pending.hash);
  };
  completing = finishPageSignIn(r)
    .then(
      (acc) => settle(acc, null),
      (err) => settle(null, err),
    )
    .finally(() => {
      completing = null;
    });
  return true;
}
async function finishPageSignIn(r) {
  if (r.error || !r.code) throw new Error(r.error === 'access_denied' ? t('g.cancelled') : t('g.failed'));
  let data = null;
  for (let i = 0; !data; i++) {
    try {
      data = await helper({ action: 'exchange', code: r.code, via: 'page' });
    } catch (e) {
      if (e.status) throw new Error(e.code === 'scope' ? t('g.scope') : t('g.failed'));
      if (i >= 3) throw netError(t('g.slowSignIn')); // a bad line: four tries over ~12 s
      await sleep(2000 * (i + 1));
    }
  }
  if (data.seal) localStorage.setItem(SEAL_KEY, data.seal);
  else localStorage.removeItem(SEAL_KEY);
  keepToken(data.access_token, data.expires_in);
  let acc = data.account;
  if (!acc?.email) {
    const info = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${token.t}` } }).then((x) => x.json());
    acc = { email: info.email, name: info.name || info.given_name || info.email, picture: info.picture || '' };
  }
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(acc));
  return acc;
}
// a sign-in that came back to this page (after Google's page used this window, or this tab was reloaded)
export function pickUpPageSignIn() {
  return takeResult(readJSON(RESULT_KEY));
}
if (typeof window !== 'undefined') {
  try {
    new BroadcastChannel('lembar-auth').onmessage = (e) => takeResult(e.data, { live: true });
  } catch {
    /* old browser: the storage event below still works */
  }
  window.addEventListener('storage', (e) => {
    if (e.key === RESULT_KEY && e.newValue) takeResult(readJSON(RESULT_KEY), { live: true });
  });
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
  if (pageFlow()) return startPageSignIn({ sameWindowOk: true }); // nothing awaited before: the window opens inside the tap
  // no helper (local development): the 1-hour token flow in Google's script popup.
  // A browser lets a tap open a window only for a moment (about 1 s on iPhone, 5 s elsewhere): when
  // Google had to be fetched first and that took long, ask for one more tap instead of a blocked window
  const warm = gisReady();
  const started = Date.now();
  await loadGis();
  if (!warm && Date.now() - started > 1200) throw new Error(t('g.tapAgain'));
  let acc = null;
  const tok = await requestToken({ prompt: 'consent' });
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
    refreshing ||= renewWithSeal().finally(() => {
      refreshing = null;
    });
    const fresh = await refreshing;
    if (fresh?.network) {
      // the line is bad, the sign-in is fine: no Google window, just say so (a tap tries again)
      if (interactive) throw netError(t('g.slowSync'));
      return null;
    }
    if (fresh) return fresh;
  }
  if (!interactive) return null;
  // signed in before the helper existed (or its access was removed): sign in again on Google's page
  if (pageFlow()) {
    await startPageSignIn({ hint: account()?.email, sameWindowOk: false });
    return token.t;
  }
  await loadGis();
  return requestToken({ prompt: '', hint: account()?.email });
}

// A new access token from the sealed refresh token; a lost request is tried once more.
// Returns the token, null when access was taken away (sign in again), or { network: true }.
async function renewWithSeal() {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await helper({ action: 'refresh', seal: sealed() });
      return keepToken(r.access_token, r.expires_in);
    } catch (e) {
      if (e.status === 401) {
        localStorage.removeItem(SEAL_KEY); // access was removed: sign in again with a tap
        return null;
      }
      // no answer at all, or Netlify timed out: a bad line; anything else means the helper itself is off
      if (e.status && e.status !== 502 && e.status !== 504) return null;
      if (i === 0) await sleep(1500);
    }
  }
  return { network: true };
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
