// Sync logic between two "devices" and a fake Google Drive appDataFolder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { syncOnce, entryFileName, createSyncManager } from '../src/sync.js';
import { createDrive } from '../src/drive.js';

let clock = 1_000_000;
const tick = () => (clock += 1000);

function fakeDrive() {
  const files = new Map();
  let n = 0;
  const calls = { create: 0, update: 0, remove: 0, download: 0 };
  return {
    files,
    calls,
    async list() {
      return [...files.values()].map(({ id, name, appProperties }) => ({ id, name, appProperties }));
    },
    async download(id) {
      calls.download++;
      return JSON.parse(files.get(id).content);
    },
    async create(name, appProperties, data) {
      calls.create++;
      const id = 'f' + ++n;
      files.set(id, { id, name, appProperties, content: JSON.stringify(data) });
      return { id };
    },
    async update(id, appProperties, data) {
      calls.update++;
      const f = files.get(id);
      files.set(id, { ...f, appProperties, content: JSON.stringify(data) });
      return { id };
    },
    async remove(id) {
      calls.remove++;
      files.delete(id);
    },
  };
}

// In-memory version of store.js's syncAdapter plus the few writes the UI does.
function device(name) {
  const entries = new Map();
  const bodies = new Map();
  const books = new Map();
  const autoBook = { id: `auto-${name}`, name: 'Diari Harian', auto: true, createdAt: tick(), updatedAt: clock, deleted: false };
  books.set(autoBook.id, autoBook);
  const d = {
    entries,
    bodies,
    books,
    autoBook,
    allEntriesRaw: () => [...entries.values()],
    rawEntry: (id) => entries.get(id) || null,
    getBody: async (id) => bodies.get(id) || null,
    async markEntrySynced(id, driveId, u) {
      const c = entries.get(id);
      if (!c) return;
      entries.set(id, { ...c, driveId, syncedU: u, dirty: c.updatedAt === u ? false : c.dirty });
    },
    async applyRemoteEntry(p, driveId) {
      entries.set(p.meta.id, { ...p.meta, dirty: false, deleted: false, driveId, syncedU: p.meta.updatedAt });
      bodies.set(p.meta.id, { id: p.meta.id, ...p.body });
    },
    async purgeEntry(id) {
      entries.delete(id);
      bodies.delete(id);
    },
    allBooksRaw: () => [...books.values()],
    hasEntries: (bookId) => [...entries.values()].some((e) => !e.deleted && e.bookId === bookId),
    async applyRemoteBooks(list) {
      for (const b of list) books.set(b.id, b);
    },
    async purgeBook(id) {
      books.delete(id);
    },
    // UI-side helpers
    write(bookId, date, title, text = '') {
      const id = `${bookId}_${date}`;
      const prev = entries.get(id);
      entries.set(id, {
        id, bookId, date, title, text, mood: null, tags: [], words: 0, hasImage: false,
        createdAt: prev?.createdAt || tick(), updatedAt: tick(), dirty: true, deleted: false,
        driveId: prev?.driveId || null, syncedU: prev?.syncedU || 0,
      });
      bodies.set(id, { id, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }, bg: null });
      const b = books.get(bookId);
      if (b?.auto) books.set(bookId, { ...b, auto: false, updatedAt: tick() });
      return id;
    },
    remove(id) {
      const e = entries.get(id);
      if (e.driveId) entries.set(id, { ...e, deleted: true, dirty: true, updatedAt: tick() });
      else entries.delete(id);
      bodies.delete(id);
    },
    live: () => [...entries.values()].filter((e) => !e.deleted),
    liveBooks: () => [...books.values()].filter((b) => !b.deleted),
  };
  return d;
}

test('first device uploads books and entries', async () => {
  const drive = fakeDrive();
  const a = device('a');
  a.write(a.autoBook.id, '2026-12-01', 'Hari pertama', 'halo');
  a.write(a.autoBook.id, '2026-12-02', 'Hari kedua', 'dunia');
  const stats = await syncOnce({ drive, store: a });
  assert.equal(stats.up, 2);
  assert.equal(drive.files.size, 3); // books.json + 2 entries
  assert.ok([...drive.files.values()].some((f) => f.name === 'books.json'));
  assert.ok(a.live().every((e) => !e.dirty && e.driveId));
  // second sync does nothing
  const again = await syncOnce({ drive, store: a });
  assert.deepEqual([again.up, again.down, again.books], [0, 0, 0]);
});

test('a new device downloads everything and drops its own empty default book', async () => {
  const drive = fakeDrive();
  const a = device('a');
  a.write(a.autoBook.id, '2026-12-01', 'Dari A', 'isi');
  await syncOnce({ drive, store: a });

  const b = device('b');
  const stats = await syncOnce({ drive, store: b });
  assert.equal(stats.down, 1);
  assert.deepEqual(b.liveBooks().map((x) => x.id), [a.autoBook.id]);
  assert.equal(b.live()[0].title, 'Dari A');
  assert.equal(b.bodies.get(b.live()[0].id).content.content[0].content[0].text, 'isi');
});

test('edits travel both ways; newest edit wins a conflict', async () => {
  const drive = fakeDrive();
  const a = device('a');
  const id = a.write(a.autoBook.id, '2026-12-03', 'v1');
  await syncOnce({ drive, store: a });
  const b = device('b');
  await syncOnce({ drive, store: b });

  b.write(a.autoBook.id, '2026-12-03', 'v2 dari B');
  await syncOnce({ drive, store: b });
  await syncOnce({ drive, store: a });
  assert.equal(a.entries.get(id).title, 'v2 dari B');

  // both edit offline; A edits later, so A wins
  b.write(a.autoBook.id, '2026-12-03', 'v3 B');
  a.write(a.autoBook.id, '2026-12-03', 'v3 A (lebih baru)');
  await syncOnce({ drive, store: b }); // B uploads first
  await syncOnce({ drive, store: a }); // A is newer than remote: uploads
  await syncOnce({ drive, store: b }); // B gets A's
  assert.equal(a.entries.get(id).title, 'v3 A (lebih baru)');
  assert.equal(b.entries.get(id).title, 'v3 A (lebih baru)');
  assert.equal([...drive.files.values()].filter((f) => f.name === entryFileName(id)).length, 1);
});

test('remote newer than a local unsynced edit replaces it', async () => {
  const drive = fakeDrive();
  const a = device('a');
  const id = a.write(a.autoBook.id, '2026-12-04', 'awal');
  await syncOnce({ drive, store: a });
  const b = device('b');
  await syncOnce({ drive, store: b });
  a.write(a.autoBook.id, '2026-12-04', 'A duluan');
  b.write(a.autoBook.id, '2026-12-04', 'B belakangan');
  await syncOnce({ drive, store: b });
  await syncOnce({ drive, store: a });
  assert.equal(a.entries.get(id).title, 'B belakangan');
  assert.equal(a.entries.get(id).dirty, false);
});

test('deletes reach the other device', async () => {
  const drive = fakeDrive();
  const a = device('a');
  const id = a.write(a.autoBook.id, '2026-12-05', 'hapus aku');
  a.write(a.autoBook.id, '2026-12-06', 'tetap');
  await syncOnce({ drive, store: a });
  const b = device('b');
  await syncOnce({ drive, store: b });
  assert.equal(b.live().length, 2);

  a.remove(id);
  const s1 = await syncOnce({ drive, store: a });
  assert.equal(s1.delRemote, 1);
  assert.equal(a.entries.has(id), false); // tombstone purged
  const s2 = await syncOnce({ drive, store: b });
  assert.equal(s2.delLocal, 1);
  assert.deepEqual(b.live().map((e) => e.title), ['tetap']);
});

test('an entry deleted elsewhere but edited here again is kept and re-uploaded', async () => {
  const drive = fakeDrive();
  const a = device('a');
  const id = a.write(a.autoBook.id, '2026-12-07', 'x');
  await syncOnce({ drive, store: a });
  const b = device('b');
  await syncOnce({ drive, store: b });
  a.remove(id);
  await syncOnce({ drive, store: a });
  b.write(a.autoBook.id, '2026-12-07', 'B masih nulis');
  const s = await syncOnce({ drive, store: b });
  assert.equal(s.up, 1);
  await syncOnce({ drive, store: a });
  assert.equal(a.entries.get(id).title, 'B masih nulis');
});

test('never-synced local delete is simply gone; edit during upload stays dirty', async () => {
  const drive = fakeDrive();
  const a = device('a');
  const id = a.write(a.autoBook.id, '2026-12-08', 'draft');
  a.remove(id);
  await syncOnce({ drive, store: a });
  assert.equal([...drive.files.values()].filter((f) => f.name.startsWith('entry_')).length, 0);

  const id2 = a.write(a.autoBook.id, '2026-12-09', 'satu');
  const realUpdate = drive.create;
  drive.create = async (...args) => {
    const r = await realUpdate(...args);
    a.write(a.autoBook.id, '2026-12-09', 'diketik saat upload'); // user keeps typing
    return r;
  };
  await syncOnce({ drive, store: a });
  drive.create = realUpdate;
  assert.equal(a.entries.get(id2).dirty, true);
  await syncOnce({ drive, store: a });
  assert.equal(a.entries.get(id2).dirty, false);
  const f = [...drive.files.values()].find((x) => x.name === entryFileName(id2));
  assert.equal(JSON.parse(f.content).meta.title, 'diketik saat upload');
});

test('duplicate remote files are collapsed to the newest', async () => {
  const drive = fakeDrive();
  const a = device('a');
  const id = `${a.autoBook.id}_2026-12-10`;
  const mk = (title, u) => ({ v: 1, meta: { id, bookId: a.autoBook.id, date: '2026-12-10', title, text: '', createdAt: 1, updatedAt: u }, body: { content: null, bg: null } });
  await drive.create(entryFileName(id), { k: 'e', id, u: '5' }, mk('lama', 5));
  await drive.create(entryFileName(id), { k: 'e', id, u: '9' }, mk('baru', 9));
  await syncOnce({ drive, store: a });
  assert.equal([...drive.files.values()].filter((f) => f.name === entryFileName(id)).length, 1);
  assert.equal(a.entries.get(id).title, 'baru');
});

test('book changes merge by updatedAt', async () => {
  const drive = fakeDrive();
  const a = device('a');
  a.write(a.autoBook.id, '2026-12-11', 'isi');
  await syncOnce({ drive, store: a });
  const b = device('b');
  await syncOnce({ drive, store: b });
  // A renames the book, B adds a new one
  a.books.set(a.autoBook.id, { ...a.books.get(a.autoBook.id), name: 'Jurnal', updatedAt: tick() });
  b.books.set('book-2', { id: 'book-2', name: 'Kerja', auto: false, createdAt: tick(), updatedAt: clock, deleted: false });
  await syncOnce({ drive, store: a });
  await syncOnce({ drive, store: b });
  await syncOnce({ drive, store: a });
  const names = (d) => d.liveBooks().map((x) => x.name).sort();
  assert.deepEqual(names(a), ['Jurnal', 'Kerja']);
  assert.deepEqual(names(b), ['Jurnal', 'Kerja']);
});

// ---------- the real Drive client against a fake fetch ----------
function fakeFetch(handler) {
  const log = [];
  const fn = async (url, opts = {}) => {
    log.push({ url, ...opts });
    const r = handler(url, opts);
    return {
      ok: r.status < 400,
      status: r.status,
      headers: { get: (k) => (r.headers || {})[k] || null },
      json: async () => r.json,
      text: async () => JSON.stringify(r.json || ''),
    };
  };
  fn.log = log;
  return fn;
}

test('drive client: paging, multipart upload, auth errors', async () => {
  const f = fakeFetch((url) => {
    if (url.includes('uploadType=multipart')) return { status: 200, json: { id: 'new' } };
    if (url.includes('/drive/v3/files?') && !url.includes('pageToken')) return { status: 200, json: { files: [{ id: '1', name: 'a' }], nextPageToken: 'p2' } };
    if (url.includes('pageToken=p2')) return { status: 200, json: { files: [{ id: '2', name: 'b' }] } };
    if (url.includes('/files/gone')) return { status: 404, json: {} };
    return { status: 401, json: {} };
  });
  const drive = createDrive(async () => 'tok', f);
  const files = await drive.list();
  assert.deepEqual(files.map((x) => x.id), ['1', '2']);
  assert.ok(f.log[0].url.includes('spaces=appDataFolder'));
  assert.equal(f.log[0].headers.Authorization, 'Bearer tok');

  const res = await drive.create('entry_x.json', { k: 'e', id: 'x', u: '1' }, { hello: 'dunia' });
  assert.equal(res.id, 'new');
  const up = f.log.at(-1);
  assert.equal(up.method, 'POST');
  assert.match(up.headers['Content-Type'], /^multipart\/related; boundary=/);
  assert.ok(up.body.includes('"parents":["appDataFolder"]'));
  assert.ok(up.body.includes('{"hello":"dunia"}'));

  await drive.remove('gone'); // 404 is fine
  await assert.rejects(() => drive.download('other'), { name: 'AuthError' });
  const noTok = createDrive(async () => null, f);
  await assert.rejects(() => noTok.list(), { name: 'AuthError' });
});

test('drive client: big entries use a resumable upload', async () => {
  const f = fakeFetch((url, opts) => {
    if (url.includes('uploadType=resumable')) return { status: 200, json: {}, headers: { Location: 'https://upload.example/session1' } };
    if (url === 'https://upload.example/session1' && opts.method === 'PUT') return { status: 200, json: { id: 'big' } };
    return { status: 500, json: {} };
  });
  const drive = createDrive(async () => 'tok', f);
  const huge = { img: 'x'.repeat(5 * 1024 * 1024) };
  const r = await drive.update('big', { k: 'e', u: '2' }, huge);
  assert.equal(r.id, 'big');
  assert.equal(f.log[0].method, 'PATCH');
  assert.equal(f.log[1].method, 'PUT');
});

test('videos: uploaded once while a page uses them, removed from Drive a week after no page does', async () => {
  const drive = fakeDrive();
  drive.createBlob = async (name, appProperties, blob) => {
    drive.calls.create++;
    const id = 'm' + drive.files.size + '_' + name;
    drive.files.set(id, { id, name, appProperties, content: JSON.stringify({ bytes: blob.size }) });
    return { id };
  };
  const a = device('a');
  const media = new Map([
    ['v1', { id: 'v1', blob: { size: 10 }, createdAt: 0, driveId: null }],
    ['v2', { id: 'v2', blob: { size: 20 }, createdAt: 0, driveId: null }], // never used by a page
  ]);
  const used = new Set(['v1']);
  Object.assign(a, {
    allMediaRaw: async () => [...media.values()],
    referencedMedia: () => used,
    async markMediaSynced(id, driveId) {
      media.set(id, { ...media.get(id), driveId });
    },
  });
  a.write(a.autoBook.id, '2026-12-04', 'Ada video');
  const s1 = await syncOnce({ drive, store: a });
  assert.equal(s1.mediaUp, 1);
  assert.ok([...drive.files.values()].some((f) => f.name === 'media_v1' && f.appProperties.k === 'm'));
  assert.ok(![...drive.files.values()].some((f) => f.name === 'media_v2'));
  assert.ok(media.get('v1').driveId);

  const s2 = await syncOnce({ drive, store: a });
  assert.equal(s2.mediaUp, 0); // already there

  used.clear(); // the page no longer shows it (made long ago, so past the week)
  const s3 = await syncOnce({ drive, store: a });
  assert.equal(s3.mediaDel, 1);
  assert.ok(![...drive.files.values()].some((f) => f.name.startsWith('media_')));
});

// ---------- a weak line (a phone on 4G at ~10 KB/s) ----------

test('drive client: a dropped or busy request is tried again; a hard error is not', async () => {
  let n = 0;
  const f = fakeFetch((url) => {
    n++;
    if (url.includes('pageSize') && n === 1) throw new TypeError('Failed to fetch');
    if (url.includes('pageSize') && n === 2) return { status: 503, json: {} };
    if (url.includes('pageSize')) return { status: 200, json: { files: [{ id: '1', name: 'a' }] } };
    if (url.includes('/files/missing')) return { status: 404, json: {} };
    return { status: 200, json: {} };
  });
  const drive = createDrive(async () => 'tok', f, { waits: [1, 1, 1] });
  assert.deepEqual((await drive.list()).map((x) => x.id), ['1']);
  assert.equal(n, 3);
  n = 0;
  await assert.rejects(() => drive.download('missing'), (e) => e.status === 404 && !e.network);
  assert.equal(n, 1); // no point asking again

  const dead = fakeFetch(() => {
    throw new TypeError('Failed to fetch');
  });
  const gone = createDrive(async () => 'tok', dead, { waits: [1, 1, 1] });
  await assert.rejects(() => gone.list(), (e) => e.network === true);
  assert.equal(dead.log.length, 4); // the first try and three more
});

test('drive client: a request that hangs is given up and tried again', async () => {
  let n = 0;
  const f = async (url, opts) => {
    n++;
    if (n === 1) {
      // hangs until the client gives up on it
      return new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    }
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ files: [] }) };
  };
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms) => realSetTimeout(fn, ms > 1000 ? 5 : ms); // the 60 s limit, made short
  try {
    const drive = createDrive(async () => 'tok', f, { waits: [1] });
    assert.deepEqual(await drive.list(), []);
    assert.equal(n, 2);
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
});

test('a page lost on a bad line does not undo the others; the next sync brings the rest', async () => {
  const drive = fakeDrive();
  const a = device('a');
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']) a.write(a.autoBook.id, d, 'Hari ' + d);
  await syncOnce({ drive, store: a });

  const b = device('b');
  const realDownload = drive.download;
  const lost = [...drive.files.values()].find((f) => f.name.includes('2026-12-02')).id;
  drive.download = async (id, size) => {
    if (id === lost) throw Object.assign(new TypeError('Failed to fetch'), { network: true });
    return realDownload(id, size);
  };
  const seen = [];
  await assert.rejects(
    () => syncOnce({ drive, store: b, onProgress: (d, t) => seen.push(`${d}/${t}`) }),
    (e) => e.network === true && e.left === 1,
  );
  assert.equal(b.live().length, 3); // the other three are here and kept
  assert.deepEqual(seen, ['1/4', '2/4', '3/4', '4/4']);
  drive.download = realDownload;
  const s = await syncOnce({ drive, store: b });
  assert.equal(s.down, 1); // only the missing one
  assert.equal(b.live().length, 4);
});

test('a new phone gets the newest pages first', async () => {
  const drive = fakeDrive();
  const a = device('a');
  for (const d of ['2026-10-01', '2026-12-09', '2026-11-15']) a.write(a.autoBook.id, d, d);
  await syncOnce({ drive, store: a });
  const b = device('b');
  const order = [];
  const realApply = b.applyRemoteEntry;
  b.applyRemoteEntry = async (p, id) => {
    order.push(p.meta.date);
    return realApply(p, id);
  };
  await syncOnce({ drive, store: b, slow: true });
  assert.deepEqual(order, ['2026-11-15', '2026-12-09', '2026-10-01']); // last written first
});

test('on a slow line videos wait on the phone; pages still sync', async () => {
  const drive = fakeDrive();
  drive.createBlob = async () => assert.fail('no video upload on a slow line');
  const a = device('a');
  Object.assign(a, {
    allMediaRaw: async () => [{ id: 'v1', blob: { size: 5_000_000 }, createdAt: 0, driveId: null }],
    referencedMedia: () => new Set(['v1']),
    markMediaSynced: async () => {},
  });
  a.write(a.autoBook.id, '2026-12-05', 'Ada video');
  const s = await syncOnce({ drive, store: a, slow: true });
  assert.equal(s.up, 1);
  assert.equal(s.mediaLater, 1);
});

test('sync manager: after a failed sync on a bad line it tries again by itself', async () => {
  const drive = fakeDrive();
  const a = device('a');
  a.write(a.autoBook.id, '2026-12-06', 'Satu');
  let down = 2; // the line drops the first two listings
  const realList = drive.list;
  drive.list = async () => {
    if (down-- > 0) throw Object.assign(new TypeError('Failed to fetch'), { network: true });
    return realList();
  };
  const store = new Map();
  globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const auth = { isConnected: () => true, getToken: async () => 'tok', hasToken: () => true, canSync: () => true, forgetToken() {} };
  const m = createSyncManager({ drive, store: a, auth, isOnline: () => true, isSlow: () => false, retryWaits: [5, 5] });
  const states = [];
  m.subscribe((s) => states.push(s.status + (s.retrying ? '+retry' : '')));
  await m.run();
  assert.equal(m.state().status, 'error');
  assert.equal(m.state().error.network, true);
  assert.equal(m.state().retrying, true);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(m.state().status, 'ok');
  assert.equal(m.state().retrying, false);
  assert.ok(a.live().every((e) => !e.dirty));
  assert.deepEqual(states.filter((s) => s.startsWith('error')), ['error+retry', 'error+retry']);
});

// chapters + letters: the same device plus the list part of store.js's syncAdapter
function withLists(d) {
  const lists = { chapters: new Map(), letters: new Map(), prefs: new Map() };
  const listUs = {};
  return Object.assign(d, {
    lists,
    listRaw: (k) => [...lists[k].values()],
    listU: async (k) => listUs[k] || 0,
    async applyRemoteList(k, items) {
      for (const x of items) lists[k].set(x.id, { ...x, dirty: false });
    },
    async markListSynced(k, sent, u) {
      for (const x of sent) {
        const c = lists[k].get(x.id);
        if (c?.dirty && c.updatedAt === x.updatedAt) lists[k].set(x.id, { ...c, dirty: false });
      }
      listUs[k] = u;
    },
    put(k, id, data) {
      const c = lists[k].get(id);
      lists[k].set(id, { ...(c || { createdAt: tick() }), ...data, id, updatedAt: tick(), deleted: false, dirty: true });
    },
    del(k, id) {
      lists[k].set(id, { id, updatedAt: tick(), deleted: true, dirty: true });
    },
  });
}

test('chapters and letters sync item by item; an unchanged list file is not downloaded again', async () => {
  const drive = fakeDrive();
  const a = withLists(device('a'));
  const b = withLists(device('b'));
  a.put('chapters', 'c1', { title: 'Kuliah' });
  a.put('letters', 'l1', { text: 'halo', openOn: '2027-12-11' });
  await syncOnce({ drive, store: a });
  assert.ok([...drive.files.values()].some((f) => f.name === 'chapters.json'));
  assert.ok([...drive.files.values()].some((f) => f.name === 'letters.json'));
  assert.ok(a.listRaw('chapters').every((x) => !x.dirty));
  await syncOnce({ drive, store: b });
  assert.equal(b.lists.chapters.get('c1').title, 'Kuliah');
  assert.equal(b.lists.letters.get('l1').text, 'halo');

  // two phones change different chapters (and the same one): newest wins per chapter, nothing is lost
  a.put('chapters', 'c2', { title: 'Kerja' });
  b.put('chapters', 'c3', { title: 'Nikah' });
  b.put('chapters', 'c1', { title: 'Kuliah S1' });
  await syncOnce({ drive, store: a });
  await syncOnce({ drive, store: b });
  await syncOnce({ drive, store: a });
  for (const d of [a, b]) assert.deepEqual(d.listRaw('chapters').map((x) => x.title).sort(), ['Kerja', 'Kuliah S1', 'Nikah']);

  // a deletion travels
  a.del('letters', 'l1');
  await syncOnce({ drive, store: a });
  await syncOnce({ drive, store: b });
  assert.equal(b.lists.letters.get('l1').deleted, true);

  // nothing changed: only books.json is read again
  const before = drive.calls.download;
  const st = await syncOnce({ drive, store: a });
  assert.equal(drive.calls.download - before, 1);
  assert.equal(st.lists, 0);
});

test('how the bookcase looks follows the user: the last change wins, an untouched device sends nothing', async () => {
  const drive = fakeDrive();
  const a = withLists(device('a'));
  const b = withLists(device('b'));
  await syncOnce({ drive, store: b });
  assert.ok(![...drive.files.values()].some((f) => f.name === 'prefs.json'));
  a.put('prefs', 'shelf', { wood: 'walnut', decor: { b0: ['kucing'] } });
  await syncOnce({ drive, store: a });
  await syncOnce({ drive, store: b });
  assert.equal(b.lists.prefs.get('shelf').wood, 'walnut');
  b.put('prefs', 'shelf', { wood: 'besi' });
  await syncOnce({ drive, store: b });
  await syncOnce({ drive, store: a });
  assert.equal(a.lists.prefs.get('shelf').wood, 'besi');
  assert.deepEqual(a.lists.prefs.get('shelf').decor, { b0: ['kucing'] });
});
