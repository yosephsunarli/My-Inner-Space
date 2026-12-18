// Two-way sync between the local store and the app's hidden folder in the user's Google Drive.
//
// Drive layout (appDataFolder, invisible in the Drive UI, only this app can read it):
//   books.json              { v, books: [...] }                appProperties { k: 'b', u }
//   entry_<entryId>.json    { v, meta: {...}, body: {...} }    appProperties { k: 'e', id, u }
//   chapters.json           { v, items: [...] }                appProperties { k: 'l', key, u }
//   letters.json            (same, for letters)
//   prefs.json              (same, for how the bookcase looks)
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
export const LIST_FILES = ['chapters', 'letters', 'prefs'];
export const listFileName = (key) => `${key}.json`;
const MEDIA_KEEP_MS = 7 * 86400000;

function entryPayload(meta, body) {
  const { dirty, deleted, driveId, syncedU, ...m } = meta;
  return { v: 1, meta: m, body: { content: body?.content ?? null, bg: body?.bg ?? null, stickers: body?.stickers ?? [], drawing: body?.drawing ?? null } };
}

export function mergeBooks(local, remote) {
  const map = new Map();
  for (const b of [...remote, ...local]) {
    const cur = map.get(b.id);
    if (!cur || cur.updatedAt < b.updatedAt) map.set(b.id, b);
  }
  return [...map.values()];
}

// Runs fn over items, n at a time. On a bad line some fail: the rest still go (each one done is kept),
// and the failures are returned. An AuthError stops it all: nothing more can be done without a token.
async function pool(items, n, fn) {
  let i = 0;
  let fatal = null;
  const failed = [];
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length && !fatal) {
      const item = items[i++];
      try {
        await fn(item);
      } catch (e) {
        if (e instanceof AuthError) fatal = e;
        else failed.push(e);
      }
    }
  });
  await Promise.all(workers);
  if (fatal) throw fatal;
  return failed;
}

// a weak line (where the browser can tell): one request at a time, and videos wait for a better one
export function slowLine() {
  const c = typeof navigator !== 'undefined' ? navigator.connection : null;
  return !!c && (c.saveData === true || /2g/.test(c.effectiveType || '') || (c.downlink > 0 && c.downlink < 1));
}

export async function syncOnce({ drive, store, onProgress = () => {}, slow = false }) {
  const stats = { up: 0, down: 0, delRemote: 0, delLocal: 0, books: 0, lists: 0, mediaUp: 0, mediaDel: 0, mediaLater: 0 };
  const files = await drive.list();

  const remoteEntries = new Map();
  const remoteMedia = new Map();
  let booksFile = null;
  const listFiles = new Map();
  const dupes = [];
  for (const f of files) {
    const u = Number(f.appProperties?.u || 0);
    const rf = { ...f, u };
    const listKey = LIST_FILES.find((k) => f.name === listFileName(k));
    if (listKey) {
      const prev = listFiles.get(listKey);
      if (!prev || u > prev.u) {
        if (prev) dupes.push(prev);
        listFiles.set(listKey, rf);
      } else dupes.push(rf);
    } else if (f.name === BOOKS_FILE) {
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
  for (const d of dupes) await drive.remove(d.id).catch((e) => {
    if (e instanceof AuthError) throw e; // otherwise: removed next time
  });

  // ---- books first: entries refer to them ----
  let remoteBooks = [];
  if (booksFile) remoteBooks = (await drive.download(booksFile.id, booksFile.size))?.books || [];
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

  // ---- lists (chapters, letters, prefs): one small file each, merged item by item like the books ----
  // The file is only downloaded when another device changed it since this one last saw it.
  for (const key of store.listRaw ? LIST_FILES : []) {
    const file = listFiles.get(key) || null;
    const local = store.listRaw(key);
    let merged = local;
    if (file && file.u !== (await store.listU(key))) {
      const remote = (await drive.download(file.id, file.size))?.items || [];
      merged = mergeBooks(local, remote);
      const lmap = new Map(local.map((x) => [x.id, x]));
      const toLocal = merged.filter((x) => !lmap.get(x.id) || lmap.get(x.id).updatedAt < x.updatedAt);
      if (toLocal.length) await store.applyRemoteList(key, toLocal);
      stats.lists += toLocal.length;
      const rmap = new Map(remote.map((x) => [x.id, x]));
      if (!merged.some((x) => !rmap.get(x.id) || rmap.get(x.id).updatedAt < x.updatedAt)) {
        await store.markListSynced(key, merged, file.u); // what this device already sent counts as sent
        continue;
      }
    } else if (file ? !local.some((x) => x.dirty) : !local.length) continue;
    const items = merged.map(({ dirty, ...x }) => x);
    const u = Math.max(Date.now(), (file?.u || 0) + 1); // never the stamp it replaces, even within one ms
    const props = { k: 'l', key, u: String(u) };
    if (file) await drive.update(file.id, props, { v: 1, items });
    else await drive.create(listFileName(key), props, { v: 1, items });
    await store.markListSynced(key, items, u);
    stats.lists++;
  }

  // ---- entries ----
  const download = async (r) => {
    const payload = await drive.download(r.id, r.size);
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
  // pages only on Drive (a new phone): the newest first, so recent days are there even if the line gives up
  const onlyRemote = [...remoteEntries].filter(([id]) => !seen.has(id)).sort((a, b) => b[1].u - a[1].u);
  for (const [, r] of onlyRemote) jobs.push(() => download(r));

  let done = 0;
  const failed = await pool(jobs, slow ? 1 : 4, async (job) => {
    try {
      await job();
    } finally {
      onProgress(++done, jobs.length);
    }
  });

  // ---- videos: after the pages, so we know which ones are still used ----
  if (store.allMediaRaw && drive.createBlob) {
    const used = store.referencedMedia();
    const mediaJobs = [];
    for (const m of await store.allMediaRaw()) {
      if (!used.has(m.id) || remoteMedia.has(m.id)) continue;
      if (slow) {
        stats.mediaLater++; // megabytes at a few KB/s would never finish; it stays on this phone until the line is better
        continue;
      }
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
    failed.push(...(await pool(mediaJobs, slow ? 1 : 2, (job) => job())));
  }
  if (failed.length) {
    // what went through is kept; the rest is tried again on the next sync
    const e = failed.find((x) => !x.network) || failed[0];
    throw Object.assign(e, { left: failed.length, stats });
  }
  return stats;
}

// Keeps track of sync state for the UI and decides when to sync.
// status: 'local' (not connected) | 'syncing' | 'ok' | 'needs-tap' | 'offline' | 'error'
const RETRY_WAITS = [20_000, 60_000, 180_000, 600_000]; // after a failed sync, the next tries start by themselves

export function createSyncManager({ drive, store, auth, pending = () => 0, isOnline = () => navigator.onLine, isSlow = slowLine, retryWaits = RETRY_WAITS }) {
  let status = auth.isConnected() ? 'needs-tap' : 'local';
  let error = null;
  let progress = null; // { done, total } while pages are going back and forth
  let fails = 0;
  let retryTimer = null;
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
  // a bad line or a busy Google: try again by itself, waiting longer each time
  function retryLater() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (canRun()) run();
    }, retryWaits[Math.min(fails, retryWaits.length - 1)]);
    fails++;
  }
  const failedOn = (e) => {
    const err = e?.network ? Object.assign(new Error(e.left ? t('sync.slowLeft', e.left) : t('sync.slow')), { network: true, cause: e }) : e;
    if (isOnline()) retryLater(); // first, so the chip already says it will try again
    set(isOnline() ? 'error' : 'offline', err);
  };
  async function run({ interactive = false, retried = false } = {}) {
    if (!auth.isConnected()) return set('local');
    if (!isOnline()) return set('offline');
    if (running) {
      again = true;
      return running;
    }
    clearTimeout(retryTimer);
    retryTimer = null;
    let token = null;
    try {
      token = await auth.getToken({ interactive });
    } catch (e) {
      console.warn('token', e);
      if (e?.network) return failedOn(e); // a bad line, the sign-in is fine
    }
    if (!token) return set('needs-tap');
    set('syncing');
    running = (async () => {
      try {
        lastStats = await syncOnce({
          drive,
          store,
          slow: isSlow(),
          onProgress: (done, total) => {
            progress = { done, total };
            set('syncing');
          },
        });
        lastSync = Date.now();
        localStorage.setItem('lembar.lastSync', String(lastSync));
        fails = 0;
        progress = null;
        set('ok');
      } catch (e) {
        if (e instanceof AuthError) {
          auth.forgetToken();
          set('needs-tap');
          // the token ran out mid-sync: if it can be renewed without a tap, go again (once)
          if (!retried && (auth.canSync?.() ?? false)) again = true;
        } else {
          console.error('sync', e);
          failedOn(e);
        }
      } finally {
        running = null;
        progress = null;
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
    state: () => ({ status, error, lastSync, lastStats, pending: pending(), progress, retrying: !!retryTimer }),
    subscribe(fn) {
      listeners.add(fn);
      fn(api.state());
      return () => listeners.delete(fn);
    },
    refresh: () => set(auth.isConnected() ? (status === 'local' ? 'needs-tap' : status) : 'local'),
  };
  return api;
}
