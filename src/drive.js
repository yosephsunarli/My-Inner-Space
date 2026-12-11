// Minimal Google Drive v3 client for the app's hidden appDataFolder (scope drive.appdata).
import { AuthError } from './sync.js';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const MULTIPART_MAX = 4.5 * 1024 * 1024; // Drive's simple multipart upload limit is 5 MB
// A phone on a weak line loses requests now and then: each one is tried again after these waits
const WAITS = [2000, 5000, 12000];
const BUSY = [429, 500, 502, 503, 504]; // Google is busy for a moment: also worth another try
// a request that hangs is given up after 60 s plus the time its bytes take at 2 KB/s
const timeLimit = (bytes) => 60_000 + bytes / 2;

export function createDrive(getToken, fetchImpl = (...a) => fetch(...a), { waits = WAITS } = {}) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // read: what to take from the answer (inside the time limit and the tries); bytes: the size sent or expected
  async function req(url, opts = {}, { read = (r) => r, bytes = 0 } = {}) {
    for (let i = 0; ; i++) {
      const token = await getToken();
      if (!token) throw new AuthError();
      const stop = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = stop && setTimeout(() => stop.abort(), timeLimit(bytes));
      try {
        const res = await fetchImpl(url, { ...opts, ...(stop && { signal: stop.signal }), headers: { ...(opts.headers || {}), Authorization: `Bearer ${token}` } });
        if (res.status === 401) throw new AuthError();
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          const err = new Error(`Drive ${res.status}: ${text.slice(0, 300)}`);
          err.status = res.status;
          throw err;
        }
        return await read(res);
      } catch (e) {
        if (e instanceof AuthError) throw e;
        // no status: the line dropped, the request hung, or the answer came in cut off
        const again = !e.status || BUSY.includes(e.status) || (e.status === 403 && /rateLimitExceeded/.test(e.message));
        if (!again || i >= waits.length) {
          if (!e.status) e.network = true;
          throw e;
        }
        await sleep(waits[i]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  }
  const json = { read: (r) => r.json() };

  async function list() {
    const files = [];
    let pageToken = '';
    do {
      const qs = new URLSearchParams({
        spaces: 'appDataFolder',
        pageSize: '1000',
        fields: 'nextPageToken,files(id,name,appProperties,modifiedTime,size)',
      });
      if (pageToken) qs.set('pageToken', pageToken);
      const data = await req(`${API}/files?${qs}`, {}, json);
      files.push(...(data.files || []));
      pageToken = data.nextPageToken || '';
    } while (pageToken);
    return files;
  }

  async function download(id, size = 0) {
    return req(`${API}/files/${encodeURIComponent(id)}?alt=media`, {}, { read: (r) => r.json(), bytes: Number(size) || 0 });
  }

  async function upload(fileId, metadata, data) {
    const content = JSON.stringify(data);
    const size = new Blob([content]).size;
    const base = fileId ? `${UPLOAD}/files/${encodeURIComponent(fileId)}` : `${UPLOAD}/files`;
    const method = fileId ? 'PATCH' : 'POST';
    if (size <= MULTIPART_MAX) {
      const boundary = 'lembar' + Math.random().toString(36).slice(2);
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${content}\r\n--${boundary}--`;
      return req(
        `${base}?uploadType=multipart&fields=id`,
        { method, headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body },
        { ...json, bytes: size },
      );
    }
    // big entry (many photos): resumable upload, two requests
    const start = await req(`${base}?uploadType=resumable&fields=id`, {
      method,
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    });
    const location = start.headers.get('Location');
    if (!location) throw new Error('Drive: no upload URL');
    return req(location, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: content }, { ...json, bytes: size });
  }

  // a video: its own file, sent in one resumable upload
  async function createBlob(name, appProperties, blob) {
    const type = blob.type || 'application/octet-stream';
    const start = await req(`${UPLOAD}/files?uploadType=resumable&fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(blob.size) },
      body: JSON.stringify({ name, parents: ['appDataFolder'], mimeType: type, appProperties }),
    });
    const location = start.headers.get('Location');
    if (!location) throw new Error('Drive: no upload URL');
    return req(location, { method: 'PUT', headers: { 'Content-Type': type }, body: blob }, { ...json, bytes: blob.size });
  }
  async function findByName(name) {
    const qs = new URLSearchParams({
      spaces: 'appDataFolder',
      q: `name = '${name.replace(/['\\]/g, '')}'`,
      fields: 'files(id,name,appProperties)',
    });
    const data = await req(`${API}/files?${qs}`, {}, json);
    return data.files?.[0] || null;
  }

  return {
    list,
    download,
    createBlob,
    findByName,
    downloadBlob: (id) => req(`${API}/files/${encodeURIComponent(id)}?alt=media`, {}, { read: (r) => r.blob(), bytes: 20 * 1024 * 1024 }),
    create: (name, appProperties, data) => upload(null, { name, parents: ['appDataFolder'], mimeType: 'application/json', appProperties }, data),
    update: (id, appProperties, data) => upload(id, { appProperties }, data),
    async remove(id) {
      try {
        await req(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch (e) {
        if (e.status !== 404) throw e;
      }
    },
  };
}
