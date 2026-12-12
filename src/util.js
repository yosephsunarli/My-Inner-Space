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
// ---------- people on a page ----------
// Names as the person typed them ("Ayu", "Tante Ani"); one person = one key (case and accents ignored).
export const PEOPLE_MAX = 20;
export const personKey = (name) =>
  (name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
export function cleanPerson(raw) {
  return (typeof raw === 'string' ? raw : '')
    .replace(/^@+/, '')
    .replace(/[^\p{L}\p{N}\p{Emoji_Presentation}\s.'’-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
    .trim();
}
export function cleanPeople(list) {
  const out = [];
  const seen = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    const c = cleanPerson(x);
    const k = personKey(c);
    if (!c || seen.has(k)) continue;
    seen.add(k);
    out.push(c);
  }
  return out.slice(0, PEOPLE_MAX);
}
// Everyone written about: key -> { key, name, count, first, last, ids } (the newest spelling is shown)
export function peopleIndex(list) {
  const map = new Map();
  const sorted = [...list].filter((e) => !e.deleted).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const e of sorted) {
    for (const name of e.people || []) {
      const key = personKey(name);
      if (!key) continue;
      let p = map.get(key);
      if (!p) map.set(key, (p = { key, name, count: 0, first: e.date, last: e.date, ids: [] }));
      p.name = name;
      p.count++;
      p.last = e.date;
      p.ids.push(e.id);
    }
  }
  return map;
}
// people sorted for lists: most pages first, then most recent
export const peopleRanked = (index) => [...index.values()].sort((a, b) => b.count - a.count || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0) || a.name.localeCompare(b.name));
// a colour of their own for each person's badge (a well-mixed hash, so "Ayu" and "Ayu L" differ)
export function personHue(key) {
  let h = 2166136261;
  for (const ch of key || '') {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return (h >>> 0) % 360;
}
export function initials(name) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  const first = (w) => [...w][0] || '';
  return (first(parts[0] || '') + (parts.length > 1 ? first(parts[parts.length - 1]) : '')).toUpperCase();
}

// Stickers on a page: { id, v, x, y, s, r }. x, y (centre) and s (width) are in page-width units so a
// page looks the same on any screen; r is degrees. v is an emoji, a tape id like 'tape:pink' or a word sticker like 'lbl:today'.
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

// The drawing on a sketchbook page: { w, h, bg, src }. w is always SK_W and h is SK_H0 (pages made
// longer in v0.12.4 keep their h, up to SK_HMAX). bg is the pattern behind it; src is the picture (webp or png).
export const SK_W = 1200;
export const SK_H0 = 1500;
export const SK_HMAX = 6000;
export const SKETCH_BGS = ['plain', 'lines', 'dots', 'grid'];
export const SKETCH_MAX_CHARS = 8_000_000;
export function cleanDrawing(d) {
  if (!d || typeof d !== 'object') return null;
  const src = typeof d.src === 'string' && d.src.startsWith('data:image/') && d.src.length <= SKETCH_MAX_CHARS ? d.src : null;
  const h = Number.isFinite(d.h) ? Math.min(SK_HMAX, Math.max(SK_H0, Math.round(d.h))) : SK_H0;
  const bg = SKETCH_BGS.includes(d.bg) ? d.bg : 'plain';
  if (!src && h === SK_H0 && bg === 'plain') return null;
  return { w: SK_W, h, bg, src };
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
