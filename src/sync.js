// Two-way sync between the local store and the app's hidden folder in the user's Google Drive.
//
// Drive layout (appDataFolder, invisible in the Drive UI, only this app can read it):
//   books.json              { v, books: [...] }                appProperties { k: 'b', u }
//   entry_<entryId>.json    { v, meta: {...}, body: {...} }    appProperties { k: 'e', id, u }
//   media_<mediaId>         a video (binary)                   appProperties { k: 'm', id, c }
//     uploaded once, when a page uses it; downloaded only when it is played on another device;
//     removed a week after no page uses it any more (c = when it was made)
// `u` = the entry's updatedAt, so a listing tells us what changed without downloading files.
//
// Rules: last write wins (by updatedAt). A local entry that was synced before (has driveId) and is
// no longer on Drive was deleted on another device, so it is removed here too, unless it was
// edited again locally since. Local deletions are tombstones until the Drive file is gone.

import { debounce } from './util.js';
import { t } from './i18n.js';

export class AuthError extends Error {
  constructor(msg = t('g.expired')) {
    super(msg);
    this.name = 'AuthError';
  }
}

export const BOOKS_FILE = 'books.json';
export const entryFileName = (id) => `entry_${id}.json`;
export const mediaFileName = (id) => `media_${id}`;
const MEDIA_KEEP_MS = 7 * 86400000;

function entryPayload(meta, body) {
  const { dirty, deleted, driveId, syncedU, ...m } = meta;
  return { v: 1, meta: m, body: { content: body?.content ?? null, bg: body?.bg ?? null, stickers: body?.stickers ?? [] } };
}

export function mergeBooks(local, remote) {
  const map = new Map();
  for (const b of [...remote, ...local]) {
    const cur = map.get(b.id);
    if (!cur || cur.updatedAt < b.updatedAt) map.set(b.id, b);
  }
  return [...map.values()];
}

async function pool(items, n, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

export async function syncOnce({ drive, store, onProgress = () => {} }) {
  const stats = { up: 0, down: 0, delRemote: 0, delLocal: 0, books: 0, mediaUp: 0, mediaDel: 0 };
  const files = await drive.list();

  const remoteEntries = new Map();
  const remoteMedia = new Map();
  let booksFile = null;
  const dupes = [];
  for (const f of files) {
    const u = Number(f.appProperties?.u || 0);
    const rf = { ...f, u };
    if (f.name === BOOKS_FILE) {
      if (!booksFile || u > booksFile.u) {
        if (booksFile) dupes.push(booksFile);
        booksFile = rf;
      } else dupes.push(rf);
    } else if (f.name.startsWith('media_')) {
      remoteMedia.set(f.appProperties?.id || f.name.slice(6), rf);
    } else if (f.name.startsWith('entry_') && f.name.endsWith('.json')) {
      const id = f.appProperties?.id || f.name.slice(6, -5);
      const prev = remoteEntries.get(id);
      if (!prev || u > prev.u) {
        if (prev) dupes.push(prev);
        remoteEntries.set(id, rf);
      } else dupes.push(rf);
    }
  }
  // Two devices created the same file before either synced: keep the newest copy only.
  for (const d of dupes) await drive.remove(d.id);

  // ---- books first: entries refer to them ----
  let remoteBooks = [];
  if (booksFile) remoteBooks = (await drive.download(booksFile.id))?.books || [];
  const remoteIds = new Set(remoteBooks.map((b) => b.id));
  let localBooks = store.allBooksRaw();
  if (remoteBooks.some((b) => !b.deleted)) {
    // The untouched "Diari Harian" a fresh device makes on first start must not duplicate the real one.
    for (const b of localBooks) {
      if (b.auto && !remoteIds.has(b.id) && !store.hasEntries(b.id)) await store.purgeBook(b.id);
    }
    localBooks = store.allBooksRaw();
  }
  const merged = mergeBooks(localBooks, remoteBooks);
  const localMap = new Map(localBooks.map((b) => [b.id, b]));
  const remoteMap = new Map(remoteBooks.map((b) => [b.id, b]));
  const toLocal = merged.filter((b) => {
    const l = localMap.get(b.id);
    return !l || l.updatedAt < b.updatedAt;
  });
  if (toLocal.length) await store.applyRemoteBooks(toLocal);
  const booksChanged = merged.some((b) => {
    const r = remoteMap.get(b.id);
    return !r || r.updatedAt < b.updatedAt;
  });
  if (!booksFile || booksChanged) {
    const props = { k: 'b', u: String(Date.now()) };
    const payload = { v: 1, books: merged };
    if (booksFile) await drive.update(booksFile.id, props, payload);
    else await drive.create(BOOKS_FILE, props, payload);
    stats.books++;
  }

  // ---- entries ----
  const download = async (r) => {
    const payload = await drive.download(r.id);
    if (!payload?.meta?.id) return;
    await store.applyRemoteEntry(payload, r.id);
    stats.down++;
  };
  const upload = async (id, fileId) => {
    const body = await store.getBody(id);
    const meta = store.rawEntry(id); // fresh, in case it was edited meanwhile
    if (!meta || meta.deleted) return;
    const props = { k: 'e', id, u: String(meta.updatedAt) };
    const payload = entryPayload(meta, body);
    const f = fileId ? await drive.update(fileId, props, payload) : await drive.create(entryFileName(id), props, payload);
    await store.markEntrySynced(id, f.id, meta.updatedAt);
    stats.up++;
  };

  const jobs = [];
  const seen = new Set();
  for (const e of store.allEntriesRaw()) {
    seen.add(e.id);
    const r = remoteEntries.get(e.id);
    if (e.deleted) {
      jobs.push(async () => {
        if (r) {
          await drive.remove(r.id);
          stats.delRemote++;
        }
        await store.purgeEntry(e.id);
      });
    } else if (!r) {
      if (e.driveId && !e.dirty) {
        jobs.push(async () => {
          await store.purgeEntry(e.id);
          stats.delLocal++;
        });
      } else jobs.push(() => upload(e.id, null));
    } else if (e.dirty) {
      if (r.u > e.updatedAt) jobs.push(() => download(r));
      else jobs.push(() => upload(e.id, r.id));
    } else if (r.u > (e.syncedU || 0)) {
      jobs.push(() => download(r));
    } else if (e.driveId !== r.id) {
      jobs.push(() => store.markEntrySynced(e.id, r.id, e.updatedAt));
    }
  }
  for (const [id, r] of remoteEntries) if (!seen.has(id)) jobs.push(() => download(r));

  let done = 0;
  await pool(jobs, 4, async (job) => {
    await job();
    onProgress(++done, jobs.length);
  });

  // ---- videos: after the pages, so we know which ones are still used ----
  if (store.allMediaRaw && drive.createBlob) {
    const used = store.referencedMedia();
    const mediaJobs = [];
    for (const m of await store.allMediaRaw()) {
      if (!used.has(m.id) || remoteMedia.has(m.id)) continue;
      mediaJobs.push(async () => {
        const f = await drive.createBlob(mediaFileName(m.id), { k: 'm', id: m.id, c: String(m.createdAt) }, m.blob);
        await store.markMediaSynced(m.id, f.id);
        stats.mediaUp++;
      });
    }
    const old = Date.now() - MEDIA_KEEP_MS;
    for (const [id, f] of remoteMedia) {
      if (used.has(id) || Number(f.appProperties?.c || 0) > old) continue;
      mediaJobs.push(async () => {
        await drive.remove(f.id);
        stats.mediaDel++;
      });
    }
    await pool(mediaJobs, 2, (job) => job());
  }
  return stats;
}

// Keeps track of sync state for the UI and decides when to sync.
// status: 'local' (not connected) | 'syncing' | 'ok' | 'needs-tap' | 'offline' | 'error'
export function createSyncManager({ drive, store, auth, pending = () => 0, isOnline = () => navigator.onLine }) {
  let status = auth.isConnected() ? 'needs-tap' : 'local';
  let error = null;
  let lastSync = Number(localStorage.getItem('lembar.lastSync') || 0);
  let lastStats = null;
  let running = null;
  let again = false;
  const listeners = new Set();

  const set = (s, err = null) => {
    status = s;
    error = err;
    for (const fn of listeners) fn(api.state());
  };

  const canRun = () => (auth.canSync ? auth.canSync() : auth.hasToken());
  async function run({ interactive = false, retried = false } = {}) {
    if (!auth.isConnected()) return set('local');
    if (!isOnline()) return set('offline');
    if (running) {
      again = true;
      return running;
    }
    let token = null;
    try {
      token = await auth.getToken({ interactive });
    } catch (e) {
      console.warn('token', e);
      if (e?.network) return set(isOnline() ? 'error' : 'offline', e); // a bad line, the sign-in is fine
    }
    if (!token) return set('needs-tap');
    set('syncing');
    running = (async () => {
      try {
        lastStats = await syncOnce({ drive, store });
        lastSync = Date.now();
        localStorage.setItem('lembar.lastSync', String(lastSync));
        set('ok');
      } catch (e) {
        if (e instanceof AuthError) {
          auth.forgetToken();
          set('needs-tap');
          // the token ran out mid-sync: if it can be renewed without a tap, go again (once)
          if (!retried && (auth.canSync?.() ?? false)) again = true;
        } else {
          console.error('sync', e);
          set(isOnline() ? 'error' : 'offline', e);
        }
      } finally {
        running = null;
        if (again) {
          again = false;
          if (canRun()) run({ retried: status === 'needs-tap' });
        }
      }
    })();
    return running;
  }

  const soon = debounce(() => {
    if (canRun()) run();
    else if (auth.isConnected()) set('needs-tap');
  }, 2500);

  // a video made on another device: fetched from Drive the first time it is played here
  async function fetchMedia(id) {
    if (!auth.isConnected() || !isOnline() || !drive.findByName) return null;
    const token = await auth.getToken({ interactive: false }).catch(() => null);
    if (!token) return null;
    const f = await drive.findByName(mediaFileName(id));
    if (!f) return null;
    const blob = await drive.downloadBlob(f.id);
    return store.saveRemoteMedia(id, blob, f.id, Number(f.appProperties?.c) || Date.now());
  }

  const api = {
    run,
    soon,
    fetchMedia,
    state: () => ({ status, error, lastSync, lastStats, pending: pending() }),
    subscribe(fn) {
      listeners.add(fn);
      fn(api.state());
      return () => listeners.delete(fn);
    },
    refresh: () => set(auth.isConnected() ? (status === 'local' ? 'needs-tap' : status) : 'local'),
  };
  return api;
}
