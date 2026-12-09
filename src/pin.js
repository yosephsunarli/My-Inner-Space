// App lock with a 4-digit PIN. Only a salted PBKDF2 hash is stored, on this device only.
// It locks the screen; it does not encrypt the data.
const KEY = 'lembar.pin';
const FAIL_KEY = 'lembar.pinFails';
export const PIN_LENGTH = 4;

const enc = new TextEncoder();
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => new Uint8Array(hex.match(/../g).map((x) => parseInt(x, 16)));

async function derive(pin, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 150_000 }, key, 256);
  return toHex(bits);
}

export const hasPin = () => !!localStorage.getItem(KEY);

export async function setPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  localStorage.setItem(KEY, JSON.stringify({ salt: toHex(salt), hash: await derive(pin, salt) }));
  localStorage.removeItem(FAIL_KEY);
}

export function clearPin() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(FAIL_KEY);
}

// After 5 wrong tries, wait 30 s, then 60 s, ...
export function lockoutRemaining() {
  const f = JSON.parse(localStorage.getItem(FAIL_KEY) || '{"n":0,"until":0}');
  return Math.max(0, f.until - Date.now());
}

export async function checkPin(pin) {
  const rec = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (!rec) return true;
  if (lockoutRemaining() > 0) return false;
  const ok = (await derive(pin, fromHex(rec.salt))) === rec.hash;
  const f = JSON.parse(localStorage.getItem(FAIL_KEY) || '{"n":0,"until":0}');
  if (ok) localStorage.removeItem(FAIL_KEY);
  else {
    f.n++;
    if (f.n >= 5) f.until = Date.now() + 30_000 * (f.n - 4);
    localStorage.setItem(FAIL_KEY, JSON.stringify(f));
  }
  return ok;
}

export function autoLockMs() {
  return Number(localStorage.getItem('lembar.autolock') ?? 60_000);
}
export function setAutoLockMs(ms) {
  localStorage.setItem('lembar.autolock', String(ms));
}
