import { t } from './i18n.js';
// Google sign-in with Google Identity Services (token model, no backend).
// Access tokens last 1 hour and GIS cannot renew them silently without a click, so:
//   - while a token is valid, sync runs on its own;
//   - after that, one tap (the sync chip, or saving) asks Google again; the popup closes by itself.
const CLIENT_ID = (import.meta.env?.VITE_GOOGLE_CLIENT_ID || '').trim();
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata openid email profile';
const ACCOUNT_KEY = 'lembar.google';
const TOKEN_KEY = 'lembar.token';

let gisPromise = null;
let token = readToken();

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
export function hasToken() {
  if (token && token.exp > Date.now() + 30_000) return true;
  token = null;
  return false;
}
export function forgetToken() {
  token = null;
  localStorage.removeItem(TOKEN_KEY);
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

function requestToken({ prompt, hint }) {
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      login_hint: hint || undefined,
      callback: (r) => {
        if (r.error) return reject(new Error(r.error_description || r.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, 'https://www.googleapis.com/auth/drive.appdata')) {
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
  await loadGis();
  const t = await requestToken({ prompt: 'consent' });
  const info = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${t}` } }).then((r) => r.json());
  const acc = { email: info.email, name: info.name || info.given_name || info.email, picture: info.picture || '' };
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(acc));
  return acc;
}

// Returns a valid access token, or null. With interactive=true (inside a tap) it may show
// Google's popup, which closes by itself when consent was already given.
export async function getToken({ interactive = false } = {}) {
  if (hasToken()) return token.t;
  if (!interactive || !isConnected() || !CLIENT_ID) return null;
  await loadGis();
  return requestToken({ prompt: '', hint: account()?.email });
}

// Confirms the person at the screen can sign in to the same Google account (used by "Lupa PIN").
export async function verifySameAccount() {
  const acc = account();
  if (!acc) return false;
  await loadGis();
  const t = await requestToken({ prompt: 'select_account', hint: acc.email });
  const info = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${t}` } }).then((r) => r.json());
  return info.email === acc.email;
}

export function disconnect() {
  const t = token?.t;
  forgetToken();
  localStorage.removeItem(ACCOUNT_KEY);
  localStorage.removeItem('lembar.lastSync');
  if (t && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t, () => {});
}

export function currentTokenValue() {
  return hasToken() ? token.t : null;
}
