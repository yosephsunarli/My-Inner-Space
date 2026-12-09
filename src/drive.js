// Minimal Google Drive v3 client for the app's hidden appDataFolder (scope drive.appdata).
import { AuthError } from './sync.js';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const MULTIPART_MAX = 4.5 * 1024 * 1024; // Drive's simple multipart upload limit is 5 MB

export function createDrive(getToken, fetchImpl = (...a) => fetch(...a)) {
  async function req(url, opts = {}) {
    const token = await getToken();
    if (!token) throw new AuthError();
    const res = await fetchImpl(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${token}` } });
    if (res.status === 401) throw new AuthError();
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const err = new Error(`Drive ${res.status}: ${text.slice(0, 300)}`);
      err.status = res.status;
      throw err;
    }
    return res;
  }

  async function list() {
    const files = [];
    let pageToken = '';
    do {
      const qs = new URLSearchParams({
        spaces: 'appDataFolder',
        pageSize: '1000',
        fields: 'nextPageToken,files(id,name,appProperties,modifiedTime)',
      });
      if (pageToken) qs.set('pageToken', pageToken);
      const data = await (await req(`${API}/files?${qs}`)).json();
      files.push(...(data.files || []));
      pageToken = data.nextPageToken || '';
    } while (pageToken);
    return files;
  }

  async function download(id) {
    const res = await req(`${API}/files/${encodeURIComponent(id)}?alt=media`);
    return res.json();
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
      const res = await req(`${base}?uploadType=multipart&fields=id`, {
        method,
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      });
      return res.json();
    }
    // big entry (many photos): resumable upload, two requests
    const start = await req(`${base}?uploadType=resumable&fields=id`, {
      method,
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    });
    const location = start.headers.get('Location');
    if (!location) throw new Error('Drive: no upload URL');
    const res = await req(location, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: content });
    return res.json();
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
    const res = await req(location, { method: 'PUT', headers: { 'Content-Type': type }, body: blob });
    return res.json();
  }
  async function findByName(name) {
    const qs = new URLSearchParams({
      spaces: 'appDataFolder',
      q: `name = '${name.replace(/['\\]/g, '')}'`,
      fields: 'files(id,name,appProperties)',
    });
    const data = await (await req(`${API}/files?${qs}`)).json();
    return data.files?.[0] || null;
  }

  return {
    list,
    download,
    createBlob,
    findByName,
    downloadBlob: async (id) => (await req(`${API}/files/${encodeURIComponent(id)}?alt=media`)).blob(),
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
