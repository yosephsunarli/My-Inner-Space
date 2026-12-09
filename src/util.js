// Small helpers shared by every part of the app. No DOM access here except el()/esc(),
// so the date and text helpers can run in Node tests too.
import { t } from './i18n.js';

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

// ---------- dates (always local time, stored as 'YYYY-MM-DD') ----------
const pad = (n) => String(n).padStart(2, '0');

export function dateStr(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function todayStr(now = new Date()) {
  return dateStr(now);
}
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function isDateStr(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  return dateStr(parseDate(s)) === s;
}
export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return dateStr(d);
}
// Same day-of-month `n` months earlier; null when that day does not exist (e.g. 31 Feb).
export function addMonthsExact(s, n) {
  const d = parseDate(s);
  const t = new Date(d.getFullYear(), d.getMonth() + n, d.getDate());
  return t.getDate() === d.getDate() ? dateStr(t) : null;
}
export function daysInMonth(y, m0) {
  return new Date(y, m0 + 1, 0).getDate();
}
export function monthKey(s) {
  return s.slice(0, 7);
}

export const monthName = (m0) => t('date.months')[m0];
export const monthShort = (m0) => t('date.monthsShort')[m0];
export const dayName = (d) => t('date.days')[d];
export const dayShort = (d) => t('date.daysShort')[d];

export function formatLong(s) {
  const d = parseDate(s);
  return `${dayName(d.getDay())}, ${d.getDate()} ${monthName(d.getMonth())} ${d.getFullYear()}`;
}
export function formatShort(s) {
  const d = parseDate(s);
  return `${d.getDate()} ${monthShort(d.getMonth())} ${d.getFullYear()}`;
}
export function formatTime(ms) {
  const d = new Date(ms);
  return `${pad(d.getHours())}.${pad(d.getMinutes())}`;
}
export function relativeAgo(ms, now = Date.now()) {
  const s = Math.round((now - ms) / 1000);
  if (s < 60) return t('ago.now');
  if (s < 3600) return t('ago.min', Math.floor(s / 60));
  if (s < 86400) return t('ago.hour', Math.floor(s / 3600));
  return t('ago.day', Math.floor(s / 86400));
}

// ---------- text ----------
const TAG_RE = /(^|[^\p{L}\p{N}_&])#([\p{L}\p{N}_-]{1,40})/gu;

export function extractTags(text) {
  const out = new Set();
  for (const m of (text || '').matchAll(TAG_RE)) out.add(m[2].toLowerCase());
  return [...out];
}
// A tag from the page's tag field: "#Liburan Bali" → "liburan-bali". At most TAG_MAX per page.
export const TAG_MAX = 10;
export function cleanTag(raw) {
  return (raw || '')
    .toLowerCase()
    .replace(/^#+/, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30);
}
export function cleanTags(list) {
  const out = [];
  for (const x of list || []) {
    const c = cleanTag(x);
    if (c && !out.includes(c)) out.push(c);
  }
  return out.slice(0, TAG_MAX);
}
// Stickers on a page: { id, v, x, y, s, r }. x, y (centre) and s (width) are in page-width units so a
// page looks the same on any screen; r is degrees. v is an emoji or a tape id like 'tape:pink'.
export const STICKER_MAX = 30;
export const PHOTO_MAX_CHARS = 3_000_000; // one photo's data URL (they are shrunk long before this)
export function cleanStickers(list) {
  if (!Array.isArray(list)) return [];
  const num = (n, lo, hi, d) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d);
  const okPhoto = (x) => typeof x.src === 'string' && x.src.startsWith('data:image/') && x.src.length <= PHOTO_MAX_CHARS;
  return list
    .filter((x) => x && typeof x.v === 'string' && x.v.length <= 24 && (x.v !== 'photo' || okPhoto(x)))
    .slice(0, STICKER_MAX)
    .map((x) => {
      const photo = x.v === 'photo';
      const st = {
        id: typeof x.id === 'string' && x.id ? x.id.slice(0, 40) : uid(),
        v: x.v,
        x: num(x.x, 0, 1, 0.5),
        y: num(x.y, 0, 60, 0.5),
        s: photo ? num(x.s, 0.2, 1, 0.7) : num(x.s, 0.06, 0.9, 0.2),
        r: num(x.r, -180, 180, 0),
      };
      if (photo) Object.assign(st, { src: x.src, a: num(x.a, 0.1, 10, 0.75) });
      return st;
    });
}

export function countWords(text) {
  const m = (text || '').trim().match(/\S+/g);
  return m ? m.length : 0;
}
export function snippet(text, max = 120) {
  const t = (text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

// ---------- streaks & memories (pure, used by home + stats) ----------
export function streaks(dateSet, today) {
  let current = 0;
  let d = dateSet.has(today) ? today : addDays(today, -1);
  while (dateSet.has(d)) {
    current++;
    d = addDays(d, -1);
  }
  const sorted = [...dateSet].filter((x) => x <= today).sort();
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const x of sorted) {
    run = prev && addDays(prev, 1) === x ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = x;
  }
  return { current, longest, wroteToday: dateSet.has(today) };
}

// Which past dates count as "memories" for `today`, newest first.
export function memoryDates(today) {
  const out = [{ date: addDays(today, -7), label: t('mem.week') }];
  const m1 = addMonthsExact(today, -1);
  if (m1) out.push({ date: m1, label: t('mem.month') });
  const m6 = addMonthsExact(today, -6);
  if (m6) out.push({ date: m6, label: t('mem.months6') });
  for (let y = 1; y <= 15; y++) {
    const dy = addMonthsExact(today, -12 * y);
    if (dy) out.push({ date: dy, label: t('mem.years', y) });
  }
  return out;
}

// ---------- misc ----------
export function debounce(fn, ms) {
  let t = null;
  const d = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => {
      t = null;
      fn(...args);
    }, ms);
  };
  d.flush = (...args) => {
    if (t) {
      clearTimeout(t);
      t = null;
      fn(...args);
    }
  };
  d.cancel = () => {
    clearTimeout(t);
    t = null;
  };
  d.pending = () => t !== null;
  return d;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
