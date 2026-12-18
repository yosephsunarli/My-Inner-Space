// Local database (IndexedDB) + in-memory index. Everything is written here first, so the app
// works offline; sync.js later copies changes to Google Drive.
//
// stores:
//   books    { id, name, color, cover, bg, auto, createdAt, updatedAt, deleted }   (cover: see cover.js)
//   entries  { id, bookId, date, title, mood, text, tags, people, fav, place, weather, words, hasImage, hasAudio, createdAt, updatedAt,
//              dirty, deleted, driveId, syncedU }      (small: kept in memory for calendar/search/stats)
//              tags = what the user put in the page's tag field (cleaned, see util.cleanTags)
//   bodies   { id, content, bg, stickers, drawing }    (editor JSON incl. images + audio: loaded on demand;
//              stickers: see util.cleanStickers; drawing: a sketchbook page's picture, see util.cleanDrawing)
//   media    { id, blob, type, bytes, createdAt, driveId }   videos, kept apart from the page that shows
//              them (a "video" node in the content names its media id; entries list them in meta.media)
//   meta     key/value
//   chapters { id, title, start 'YYYY-MM', end 'YYYY-MM'|null, color, cover, story, milestones[{id,date,text}],
//              createdAt, updatedAt, deleted, dirty }      life chapters (see views/chapter.js)
//   letters  { id, text, writtenOn, openOn 'YYYY-MM-DD', openedAt, createdAt, updatedAt, deleted, dirty }
//              letters to the future self (see views/letters.js)
//   prefs    { id: 'shelf', wood, color, decor, photos, ... }   how the bookcase looks (see shelflook.js);
//              kept in meta under 'prefs.<id>', so it needed no new object store
// chapters, letters and prefs are small "lists": each syncs as one Drive file, merged item by item.
import { openDB } from 'idb';
import { uid, extractTags, cleanTags, countWords, cleanStickers, cleanDrawing, cleanPeople, cleanPerson, personKey, TAG_MAX } from './util.js';
import { DEFAULT_BG, BOOK_COLORS } from './backgrounds.js';
import { DEFAULT_COVER } from './cover.js';
import { t } from './i18n.js';
import { S } from './strings.js';
import { cleanPlace, cleanWeather } from './weather.js';

const events = new EventTarget();
export function onStoreChange(fn) {
  const f = (e) => fn(e.detail || {});
  events.addEventListener('change', f);
  return () => events.removeEventListener('change', f);
}
function emit(detail) {
  events.dispatchEvent(new CustomEvent('change', { detail }));
}

let db = null;
const books = new Map();
const entries = new Map();
export const LIST_KEYS = ['chapters', 'letters', 'prefs'];
const lists = { chapters: new Map(), letters: new Map(), prefs: new Map() };
const listPut = (key, x) => (key === 'prefs' ? db.put('meta', x, 'prefs.' + x.id) : db.put(key, x));
const listDrop = (key, id) => (key === 'prefs' ? db.delete('meta', 'prefs.' + id) : db.delete(key, id));
async function listLoad(key) {
  if (key !== 'prefs') return db.getAll(key);
  const keys = (await db.getAllKeys('meta')).filter((k) => String(k).startsWith('prefs.'));
  return Promise.all(keys.map((k) => db.get('meta', k)));
}

export async function initStore() {
  db = await openDB('lembar', 3, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore('entries', { keyPath: 'id' });
        d.createObjectStore('bodies', { keyPath: 'id' });
        d.createObjectStore('books', { keyPath: 'id' });
        d.createObjectStore('meta');
      }
      if (oldVersion < 2) d.createObjectStore('media', { keyPath: 'id' });
      if (oldVersion < 3) {
        d.createObjectStore('chapters', { keyPath: 'id' });
        d.createObjectStore('letters', { keyPath: 'id' });
      }
    },
  });
  for (const k of LIST_KEYS) for (const x of await listLoad(k)) lists[k].set(x.id, x);
  for (const b of await db.getAll('books')) books.set(b.id, b);
  for (const e of await db.getAll('entries')) entries.set(e.id, e);
  if (!liveBooks().length) await createBook({ name: t('book.default'), auto: true });
}

// ---------------- books ----------------
export function liveBooks() {
  return [...books.values()].filter((b) => !b.deleted).sort((a, b) => a.createdAt - b.createdAt);
}
export function getBook(id) {
  const b = books.get(id);
  return b && !b.deleted ? b : null;
}
// the look a new book starts with: a dream book is night blue with stars, a diary takes a colour no
// other book has yet
export function newBookLook(kind, { bg } = {}) {
  if (kind === 'dream') return { color: '#2f3b55', cover: { pattern: 'bintang', photo: null, sticker: '🌙' }, bg: { type: 'preset', id: 'langit' } };
  if (kind === 'sketch') return { color: '#d9c27a', cover: { pattern: 'polka', photo: null, sticker: '🎨' }, bg: { type: 'preset', id: 'krem' } };
  const used = new Set(liveBooks().map((b) => b.color));
  return { color: BOOK_COLORS.find((c) => !used.has(c)) || BOOK_COLORS[0], cover: { ...DEFAULT_COVER }, bg: bg || DEFAULT_BG };
}
export async function createBook({ name, color, bg, cover, auto = false, kind }) {
  const now = Date.now();
  const look = newBookLook(kind);
  const b = {
    id: uid(),
    name: (name || t('book.new')).trim().slice(0, 40),
    color: color || look.color,
    bg: bg || look.bg,
    cover: cover || look.cover,
    auto,
    createdAt: now,
    updatedAt: now,
    deleted: false,
  };
  if (kind === 'dream' || kind === 'sketch') b.kind = kind;
  await db.put('books', b);
  books.set(b.id, b);
  emit({ books: true });
  return b;
}
export async function updateBook(id, patch) {
  const b = books.get(id);
  if (!b) return null;
  const nb = { ...b, ...patch, auto: false, updatedAt: Date.now() };
  await db.put('books', nb);
  books.set(id, nb);
  emit({ books: true });
  return nb;
}
// Books still wearing a name the app gave them ("Diari Harian" / "Daily Diary", "Buku baru" /
// "New book") follow the app language. A name the user typed is never touched.
export async function relabelAutoBooks() {
  for (const b of [...books.values()]) {
    if (b.deleted) continue;
    const key = ['book.default', 'book.new', 'book.dream'].find((k) => S[k]?.includes(b.name));
    if (!key || b.name === t(key)) continue;
    const nb = { ...b, name: t(key) };
    await db.put('books', nb);
    books.set(b.id, nb);
  }
  emit({ books: true });
}

export async function deleteBook(id) {
  for (const e of entriesOfBook(id)) await deleteEntry(e.id, { silent: true });
  await updateBook(id, { deleted: true, bg: DEFAULT_BG });
}

// ---------------- entries ----------------
export const entryId = (bookId, date) => `${bookId}_${date}`;

export function getEntry(id) {
  const e = entries.get(id);
  return e && !e.deleted ? e : null;
}
export function entriesOfBook(bookId) {
  return [...entries.values()].filter((e) => !e.deleted && e.bookId === bookId).sort((a, b) => (a.date < b.date ? 1 : -1));
}
export function allEntries() {
  return [...entries.values()].filter((e) => !e.deleted && getBook(e.bookId));
}
export function hasEntries(bookId) {
  return [...entries.values()].some((e) => !e.deleted && e.bookId === bookId);
}
export async function getBody(id) {
  return (await db.get('bodies', id)) || null;
}

export function hasImageIn(content) {
  return JSON.stringify(content || {}).includes('"type":"image"');
}
export function hasAudioIn(content) {
  return JSON.stringify(content || {}).includes('"type":"audio"');
}
// media ids of the videos in a page
export function mediaIn(content) {
  const out = new Set();
  JSON.stringify(content || {}, (k, v) => {
    if (v && v.type === 'video' && typeof v.attrs?.mid === 'string') out.add(v.attrs.mid);
    return v;
  });
  return [...out];
}

// Save (create or replace) the entry for one book + date.
export async function saveEntry(bookId, date, { title, mood, tags = [], content, text, bg, stickers, drawing, place, weather, people = [], fav = false }) {
  const id = entryId(bookId, date);
  const dr = cleanDrawing(drawing);
  const prev = entries.get(id);
  const now = Math.max(Date.now(), (prev?.updatedAt || 0) + 1);
  const meta = {
    id,
    bookId,
    date,
    title: (title || '').slice(0, 120),
    mood: mood || null,
    text: text || '',
    tags: cleanTags(tags),
    people: cleanPeople(people),
    fav: !!fav,
    place: cleanPlace(place),
    weather: cleanWeather(weather),
    words: countWords(text),
    hasImage: hasImageIn(content) || (stickers || []).some((x) => x?.v === 'photo') || !!dr?.src,
    drawn: !!dr?.src,
    hasAudio: hasAudioIn(content),
    media: mediaIn(content),
    createdAt: prev && !prev.deleted ? prev.createdAt : now,
    updatedAt: now,
    dirty: true,
    deleted: false,
    driveId: prev?.driveId || null,
    syncedU: prev?.syncedU || 0,
  };
  const tx = db.transaction(['entries', 'bodies'], 'readwrite');
  tx.objectStore('entries').put(meta);
  tx.objectStore('bodies').put({ id, content: content || null, bg: bg || null, stickers: cleanStickers(stickers), drawing: dr });
  await tx.done;
  entries.set(id, meta);
  const book = books.get(bookId);
  if (book?.auto) await updateBook(bookId, {}); // the default book is now "real" (see sync)
  emit({ entry: id });
  return meta;
}

// A person's new name on every page that has them ("Mama" -> "Ibu"); joins two people when the new
// name is already used. Returns how many pages changed.
export async function renamePerson(fromKey, toName) {
  const name = cleanPerson(toName);
  if (!name) return 0;
  const now = Date.now();
  const tx = db.transaction('entries', 'readwrite');
  let n = 0;
  for (const e of [...entries.values()]) {
    if (e.deleted || !(e.people || []).some((p) => personKey(p) === fromKey)) continue;
    const next = {
      ...e,
      people: cleanPeople(e.people.map((p) => (personKey(p) === fromKey ? name : p))),
      updatedAt: Math.max(now, (e.updatedAt || 0) + 1),
      dirty: true,
    };
    tx.store.put(next);
    entries.set(e.id, next);
    n++;
  }
  await tx.done;
  if (n) emit({ entry: '*' });
  return n;
}

// puts one tag on some pages and takes it off others (a life chapter's pages); a page that already
// has the most tags it can hold is left as it is. Returns how many pages changed.
export async function tagEntries(tag, { add = [], remove = [] } = {}) {
  const now = Date.now();
  const tx = db.transaction('entries', 'readwrite');
  let n = 0;
  const put = (e, tags) => {
    const next = { ...e, tags, updatedAt: Math.max(now, (e.updatedAt || 0) + 1), dirty: true };
    tx.store.put(next);
    entries.set(e.id, next);
    n++;
  };
  for (const id of add) {
    const e = entries.get(id);
    const tags = e?.tags || [];
    if (e && !e.deleted && !tags.includes(tag) && tags.length < TAG_MAX) put(e, [...tags, tag]);
  }
  for (const id of remove) {
    const e = entries.get(id);
    if (e && !e.deleted && (e.tags || []).includes(tag)) put(e, e.tags.filter((x) => x !== tag));
  }
  await tx.done;
  if (n) emit({ entry: '*' });
  return n;
}

// star or unstar a page from a list, without opening it
export async function setFav(id, fav) {
  const e = entries.get(id);
  if (!e || e.deleted || !!e.fav === !!fav) return;
  const next = { ...e, fav: !!fav, updatedAt: Math.max(Date.now(), (e.updatedAt || 0) + 1), dirty: true };
  await db.put('entries', next);
  entries.set(id, next);
  emit({ entry: id });
}

export async function deleteEntry(id, { silent = false } = {}) {
  const e = entries.get(id);
  if (!e) return;
  const tx = db.transaction(['entries', 'bodies'], 'readwrite');
  tx.objectStore('bodies').delete(id);
  if (e.driveId) {
    // keep a tombstone until the file is removed from Drive
    const t = { ...e, deleted: true, dirty: true, updatedAt: Date.now(), text: '', title: '' };
    tx.objectStore('entries').put(t);
    entries.set(id, t);
  } else {
    tx.objectStore('entries').delete(id);
    entries.delete(id);
  }
  await tx.done;
  if (!silent) emit({ entry: id });
}

export function pendingCount() {
  let n = [...entries.values()].filter((e) => e.dirty).length;
  for (const k of LIST_KEYS) for (const x of lists[k].values()) if (x.dirty) n++;
  return n;
}

// ---------------- lists: chapters, letters, prefs ----------------
export function listItems(key) {
  return [...lists[key].values()].filter((x) => !x.deleted);
}
export function getItem(key, id) {
  const x = lists[key].get(id);
  return x && !x.deleted ? x : null;
}
// creates (no id) or updates (patch merged into the stored item)
export async function saveItem(key, item) {
  const now = Date.now();
  const cur = item.id ? lists[key].get(item.id) : null;
  const next = { ...(cur || { id: uid(), createdAt: now, deleted: false }), ...item, updatedAt: Math.max(now, (cur?.updatedAt || 0) + 1), dirty: true };
  await listPut(key, next);
  lists[key].set(next.id, next);
  emit({ list: key, item: next.id });
  return next;
}
export async function deleteItem(key, id) {
  const cur = lists[key].get(id);
  if (!cur) return;
  // a tombstone with no content, so the other devices learn it is gone
  const next = { id, createdAt: cur.createdAt, updatedAt: Math.max(Date.now(), cur.updatedAt + 1), deleted: true, dirty: true };
  await listPut(key, next);
  lists[key].set(id, next);
  emit({ list: key, item: id });
}

// ---------------- meta ----------------
export async function getMeta(key) {
  return db.get('meta', key);
}
export async function setMeta(key, value) {
  return db.put('meta', value, key);
}

// ---------------- backup ----------------
export async function exportAll() {
  const out = { app: 'lembar', v: 1, exportedAt: new Date().toISOString(), books: liveBooks(), entries: [] };
  for (const k of LIST_KEYS) out[k] = listItems(k).map(({ dirty, ...x }) => x);
  for (const e of allEntries()) {
    const body = await getBody(e.id);
    out.entries.push({ meta: cleanMeta(e), body: { content: body?.content || null, bg: body?.bg || null, stickers: body?.stickers || [], drawing: body?.drawing || null } });
  }
  out.media = [];
  for (const id of referencedMedia()) {
    const m = await getMedia(id);
    if (m) out.media.push({ id, type: m.type, createdAt: m.createdAt, data: await blobToDataUrl(m.blob) });
  }
  return out;
}
export async function importAll(data) {
  if (data?.app !== 'lembar' || !Array.isArray(data.books) || !Array.isArray(data.entries)) throw new Error(t('backup.notLembar'));
  let nb = 0;
  let ne = 0;
  for (const b of data.books) {
    const cur = books.get(b.id);
    if (!cur || cur.updatedAt < b.updatedAt) {
      const nbk = { ...b, auto: false, updatedAt: Math.max(Date.now(), b.updatedAt) };
      await db.put('books', nbk);
      books.set(b.id, nbk);
      nb++;
    }
  }
  for (const m of Array.isArray(data.media) ? data.media : []) {
    if (typeof m?.id !== 'string' || typeof m.data !== 'string' || (await getMedia(m.id))) continue;
    try {
      await putMedia(await (await fetch(m.data)).blob(), { id: m.id, createdAt: m.createdAt || Date.now() });
    } catch {
      /* a broken video does not stop the rest of the backup */
    }
  }
  for (const { meta, body } of data.entries) {
    const cur = entries.get(meta.id);
    if (cur && !cur.deleted && cur.updatedAt >= meta.updatedAt) continue;
    const tags = meta.tags || extractTags(`${meta.title || ''}\n${meta.text || ''}`); // backups from before the tag field
    await saveEntry(meta.bookId, meta.date, { title: meta.title, mood: meta.mood, tags, content: body?.content, text: meta.text, bg: body?.bg, stickers: body?.stickers, drawing: body?.drawing, place: meta.place, weather: meta.weather, people: meta.people, fav: meta.fav });
    ne++;
  }
  for (const k of LIST_KEYS) {
    for (const x of Array.isArray(data[k]) ? data[k] : []) {
      if (typeof x?.id !== 'string' || x.deleted) continue;
      const cur = lists[k].get(x.id);
      if (cur && cur.updatedAt >= x.updatedAt) continue;
      const n = { ...x, updatedAt: Math.max(Date.now(), x.updatedAt || 0), dirty: true };
      await listPut(k, n);
      lists[k].set(n.id, n);
    }
  }
  emit({ books: true, entry: '*', list: '*' });
  return { books: nb, entries: ne };
}

// After signing out: forget every link to Drive files, so nothing is mistaken for
// "deleted on another device" if a different account signs in later. Everything stays here
// and is uploaded again to whichever account connects next.
export async function resetSyncState() {
  for (const e of [...entries.values()]) {
    if (e.deleted) {
      await syncAdapter.purgeEntry(e.id);
      continue;
    }
    const n = { ...e, driveId: null, syncedU: 0, dirty: true };
    await db.put('entries', n);
    entries.set(e.id, n);
  }
  for (const k of LIST_KEYS) {
    await db.delete('meta', 'listU.' + k);
    for (const x of [...lists[k].values()]) {
      if (x.deleted) {
        await listDrop(k, x.id);
        lists[k].delete(x.id);
        continue;
      }
      const n = { ...x, dirty: true };
      await listPut(k, n);
      lists[k].set(x.id, n);
    }
  }
  emit({ entry: '*', list: '*' });
}

export async function wipeAll() {
  const all = ['entries', 'bodies', 'books', 'meta', 'media', 'chapters', 'letters'];
  const tx = db.transaction(all, 'readwrite');
  for (const s of all) tx.objectStore(s).clear();
  await tx.done;
  entries.clear();
  books.clear();
  for (const k of LIST_KEYS) lists[k].clear();
  await createBook({ name: t('book.default'), auto: true });
  emit({ books: true, entry: '*', list: '*' });
}

export function cleanMeta(e) {
  const { dirty, deleted, driveId, syncedU, ...rest } = e;
  return rest;
}

// ---------------- media (videos) ----------------
const blobToDataUrl = (blob) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
export async function putMedia(blob, { id = uid(), createdAt = Date.now(), driveId = null } = {}) {
  const rec = { id, blob, type: blob.type || 'video/mp4', bytes: blob.size, createdAt, driveId };
  await db.put('media', rec);
  return rec;
}
export async function getMedia(id) {
  return (id && (await db.get('media', id))) || null;
}
export function referencedMedia() {
  const used = new Set();
  for (const e of entries.values()) if (!e.deleted) for (const m of e.media || []) used.add(m);
  return used;
}
// Videos no page uses any more are dropped after a grace period (so undo, or a page saved a moment
// later, still finds them). Runs at start-up, never while a page is open.
export async function gcMedia(graceMs = 2 * 86400000) {
  const used = referencedMedia();
  const old = Date.now() - graceMs;
  let n = 0;
  for (const m of await db.getAll('media')) {
    if (used.has(m.id) || m.createdAt > old) continue;
    await db.delete('media', m.id);
    n++;
  }
  return n;
}

// ---------------- adapter used by sync.js ----------------
export const syncAdapter = {
  allEntriesRaw: () => [...entries.values()],
  rawEntry: (id) => entries.get(id) || null,
  getBody,
  async markEntrySynced(id, driveId, u) {
    const cur = entries.get(id);
    if (!cur) return;
    const n = { ...cur, driveId, syncedU: u, dirty: cur.updatedAt === u ? false : cur.dirty };
    await db.put('entries', n);
    entries.set(id, n);
  },
  async applyRemoteEntry(payload, driveId) {
    const m = payload.meta;
    const meta = {
      ...m,
      tags: m.tags || extractTags(`${m.title || ''}\n${m.text || ''}`),
      words: m.words ?? countWords(m.text),
      hasImage: m.hasImage ?? (hasImageIn(payload.body?.content) || (payload.body?.stickers || []).some((x) => x?.v === 'photo') || !!payload.body?.drawing?.src),
      drawn: m.drawn ?? !!payload.body?.drawing?.src,
      hasAudio: m.hasAudio ?? hasAudioIn(payload.body?.content),
      media: m.media ?? mediaIn(payload.body?.content),
      place: cleanPlace(m.place),
      weather: cleanWeather(m.weather),
      people: cleanPeople(m.people),
      fav: !!m.fav,
      dirty: false,
      deleted: false,
      driveId,
      syncedU: m.updatedAt,
    };
    const tx = db.transaction(['entries', 'bodies'], 'readwrite');
    tx.objectStore('entries').put(meta);
    tx.objectStore('bodies').put({ id: m.id, content: payload.body?.content || null, bg: payload.body?.bg || null, stickers: cleanStickers(payload.body?.stickers), drawing: cleanDrawing(payload.body?.drawing) });
    await tx.done;
    entries.set(m.id, meta);
    emit({ entry: m.id, remote: true });
  },
  async purgeEntry(id) {
    const tx = db.transaction(['entries', 'bodies'], 'readwrite');
    tx.objectStore('entries').delete(id);
    tx.objectStore('bodies').delete(id);
    await tx.done;
    entries.delete(id);
    emit({ entry: id, remote: true });
  },
  allMediaRaw: () => db.getAll('media'),
  referencedMedia,
  getMedia,
  async markMediaSynced(id, driveId) {
    const m = await db.get('media', id);
    if (m) await db.put('media', { ...m, driveId });
  },
  saveRemoteMedia: (id, blob, driveId, createdAt) => putMedia(blob, { id, driveId, createdAt: createdAt || Date.now() }),
  allBooksRaw: () => [...books.values()],
  hasEntries,
  async applyRemoteBooks(list) {
    for (const b of list) {
      await db.put('books', b);
      books.set(b.id, b);
    }
    emit({ books: true, remote: true });
  },
  async purgeBook(id) {
    await db.delete('books', id);
    books.delete(id);
    emit({ books: true, remote: true });
  },
  // lists (chapters, letters, prefs)
  listRaw: (key) => [...lists[key].values()],
  listU: async (key) => Number((await db.get('meta', 'listU.' + key)) || 0),
  async applyRemoteList(key, items) {
    for (const x of items) {
      const n = { ...x, dirty: false };
      await listPut(key, n);
      lists[key].set(x.id, n);
    }
    if (items.length) emit({ list: key, remote: true });
  },
  // after an upload: what was sent is clean (unless it changed again meanwhile); u = the file's stamp
  async markListSynced(key, sent, u) {
    for (const x of sent) {
      const cur = lists[key].get(x.id);
      if (cur?.dirty && cur.updatedAt === x.updatedAt) {
        const n = { ...cur, dirty: false };
        await listPut(key, n);
        lists[key].set(x.id, n);
      }
    }
    await db.put('meta', u, 'listU.' + key);
  },
};
