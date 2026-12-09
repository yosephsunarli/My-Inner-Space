// Audio clips inside a diary page: record with the microphone or pick a file.
// The clip is kept inside the page (data URL, like photos), so it is saved, backed up and synced with it.
import { Node } from '@tiptap/core';
import { t, locale } from './i18n.js';
import { esc } from './util.js';
import { icon, openSheet, toast } from './ui.js';

export const AUDIO_MAX_MB = 4;
export const REC_MAX_SEC = 300;
export const recordSupported = typeof window !== 'undefined' && !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

const clock = (sec) => {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const readAsDataUrl = (blob) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
// data: URL -> blob: URL, so players do not have to read a long data URL
function blobUrl(src) {
  const m = /^data:([^,]*?)(;base64)?,(.*)$/s.exec(src || '');
  if (!m) return src || '';
  const mime = m[1].split(';')[0] || 'audio/webm';
  let bytes;
  if (m[2]) {
    const bin = atob(m[3]);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } else bytes = new TextEncoder().encode(decodeURIComponent(m[3]));
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}
const probeDuration = (src) =>
  new Promise((res) => {
    const a = new Audio();
    const done = (v) => res(Number.isFinite(v) ? v : 0);
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done(0);
    setTimeout(() => done(0), 4000);
    a.src = src;
  });

// ---------- the editor node: a small player card ----------
export const AudioNode = Node.create({
  name: 'audio',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return { src: { default: null }, title: { default: '' }, duration: { default: 0 } };
  },
  parseHTML() {
    return [
      {
        tag: 'div[data-audio]',
        getAttrs: (el) => ({ src: el.getAttribute('data-src'), title: el.getAttribute('data-title') || '', duration: Number(el.getAttribute('data-duration')) || 0 }),
      },
    ];
  },
  renderHTML({ node }) {
    return ['div', { 'data-audio': '', 'data-src': node.attrs.src, 'data-title': node.attrs.title, 'data-duration': String(node.attrs.duration || 0) }];
  },
  renderText: () => '',
  addNodeView() {
    return ({ node, getPos, editor }) => {
      let cur = node;
      const dom = document.createElement('div');
      dom.className = 'aud';
      dom.contentEditable = 'false';
      dom.innerHTML = `
        <button type="button" class="aud-play" aria-label="${esc(t('aud.play'))}">${icon('play')}</button>
        <div class="aud-main">
          <span class="aud-title"></span>
          <div class="aud-bar" role="slider" tabindex="0" aria-label="${esc(t('aud.seek'))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
        </div>
        <span class="aud-time"></span>
        <button type="button" class="aud-x" aria-label="${esc(t('aud.remove'))}">${icon('close')}</button>`;
      const playBtn = dom.querySelector('.aud-play');
      const bar = dom.querySelector('.aud-bar');
      const fill = bar.querySelector('i');
      const timeEl = dom.querySelector('.aud-time');
      const audio = new Audio();
      audio.preload = 'metadata';
      // the clip is loaded the first time it is played or scrubbed, not when the page opens
      let loaded = null;
      const load = () => {
        if (loaded === cur.attrs.src) return;
        if (audio.src.startsWith('blob:')) URL.revokeObjectURL(audio.src);
        loaded = cur.attrs.src;
        try {
          audio.src = blobUrl(loaded);
        } catch {
          audio.src = loaded || '';
        }
      };
      const dur = () => (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : cur.attrs.duration || 0);
      const paint = () => {
        dom.querySelector('.aud-title').textContent = cur.attrs.title || t('aud.clip');
        const d = dur();
        const p = d ? Math.min(1, audio.currentTime / d) : 0;
        fill.style.width = `${p * 100}%`;
        bar.setAttribute('aria-valuenow', String(Math.round(p * 100)));
        timeEl.textContent = audio.paused && !audio.currentTime ? clock(d) : clock(audio.currentTime);
        const playing = !audio.paused;
        playBtn.innerHTML = icon(playing ? 'pause' : 'play');
        playBtn.setAttribute('aria-label', t(playing ? 'aud.pause' : 'aud.play'));
        dom.classList.toggle('playing', playing);
      };
      for (const ev of ['timeupdate', 'play', 'pause', 'loadedmetadata', 'durationchange']) audio.addEventListener(ev, paint);
      audio.addEventListener('ended', () => {
        audio.currentTime = 0;
        paint();
      });
      playBtn.addEventListener('click', () => {
        if (audio.paused) {
          for (const a of document.querySelectorAll('.aud.playing')) if (a !== dom) a.querySelector('.aud-play')?.click(); // one clip at a time
          load();
          audio.play().catch(() => toast(t('aud.cantPlay')));
        } else audio.pause();
      });
      const seek = (clientX) => {
        load();
        const r = bar.getBoundingClientRect();
        const d = dur();
        if (d) audio.currentTime = Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * d;
        paint();
      };
      bar.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        seek(e.clientX);
        const move = (ev) => seek(ev.clientX);
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });
      bar.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          load();
          audio.currentTime = Math.max(0, Math.min(dur(), audio.currentTime + (e.key === 'ArrowRight' ? 5 : -5)));
          paint();
        }
      });
      dom.querySelector('.aud-x').addEventListener('click', () => {
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos == null) return;
        audio.pause();
        editor.chain().focus().deleteRange({ from: pos, to: pos + cur.nodeSize }).run();
      });
      paint();
      return {
        dom,
        update(n) {
          if (n.type !== cur.type) return false;
          const changed = n.attrs.src !== cur.attrs.src;
          cur = n;
          if (changed && loaded !== null) {
            audio.pause();
            load();
          }
          paint();
          return true;
        },
        stopEvent: (e) => !!e.target.closest?.('button, .aud-bar'),
        ignoreMutation: () => true,
        destroy() {
          audio.pause();
          if (audio.src.startsWith('blob:')) URL.revokeObjectURL(audio.src);
          audio.removeAttribute('src');
        },
      };
    };
  },
});

// ---------- adding a clip ----------
const pickAudioFile = () =>
  new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*';
    input.onchange = () => resolve(input.files?.[0] || null);
    input.click();
  });

function bestMime() {
  const opts = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'];
  return opts.find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
}

// onAudio({ src, title, duration }) is called once with the finished clip.
export function audioSheet({ onAudio, beforeRecord }) {
  let rec = null; // { mr, stream, chunks, started, timer, cancelled, meter }
  const s = openSheet({
    title: t('aud.title'),
    className: 'aud-sheet',
    body: `<div class="rec">
        ${recordSupported ? `<button class="rec-btn" data-a="rec" aria-label="${esc(t('aud.record'))}"><span class="rec-dot"></span></button>` : ''}
        <div class="rec-time" aria-live="polite">${recordSupported ? `0:00 <small>/ ${clock(REC_MAX_SEC)}</small>` : ''}</div>
        <div class="rec-label">${recordSupported ? esc(t('aud.record')) : ''}</div>
      </div>
      <button class="btn ghost wide" data-a="file">${icon('folder')} ${esc(t('aud.file', AUDIO_MAX_MB))}</button>`,
    onClose: () => stop(true),
  });
  const btn = s.body.querySelector('.rec-btn');
  const timeEl = s.body.querySelector('.rec-time');
  const labelEl = s.body.querySelector('.rec-label');
  const fileBtn = s.body.querySelector('[data-a=file]');

  const tick = () => {
    const sec = (Date.now() - rec.started) / 1000;
    timeEl.innerHTML = `${clock(sec)} <small>/ ${clock(REC_MAX_SEC)}</small>`;
    if (sec >= REC_MAX_SEC) stop(false);
  };
  // how loud the microphone is right now: drives the ring around the button, and tells a silent mic apart
  function levelMeter(stream, ctx) {
    const m = { peak: 0, frames: 0, raf: 0, stop() {} };
    if (!ctx) return m;
    try {
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      const srcNode = ctx.createMediaStreamSource(stream);
      srcNode.connect(an);
      const buf = new Float32Array(an.fftSize);
      let shown = 0;
      const loop = () => {
        an.getFloatTimeDomainData(buf);
        let p = 0;
        for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]));
        if (ctx.state === 'running') {
          m.frames++;
          m.peak = Math.max(m.peak, p);
        }
        shown = Math.max(p, shown * 0.85); // falls back slowly so the ring does not flicker
        btn?.style.setProperty('--lvl', Math.min(1, Math.sqrt(shown) * 1.4).toFixed(3));
        m.raf = requestAnimationFrame(loop);
      };
      loop();
      m.stop = () => {
        cancelAnimationFrame(m.raf);
        srcNode.disconnect();
        btn?.style.removeProperty('--lvl');
        ctx.close().catch(() => {});
      };
    } catch {
      /* no meter: recording still works */
    }
    return m;
  }

  async function start() {
    beforeRecord?.();
    // made inside the tap, so the browser lets it run
    let ctx = null;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      ctx.resume?.().catch(() => {});
    } catch {
      ctx = null;
    }
    let stream;
    try {
      // no echo cancelling: nothing plays while recording, and on phones it can switch the speaker to call mode
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    } catch {
      ctx?.close().catch(() => {});
      return toast(t('aud.noMic'), 4000);
    }
    const mime = bestMime();
    const mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 });
    rec = { mr, stream, chunks: [], started: Date.now(), cancelled: false, meter: levelMeter(stream, ctx) };
    mr.ondataavailable = (e) => e.data.size && rec?.chunks.push(e.data);
    mr.onstop = async () => {
      const r = rec;
      rec = null;
      clearInterval(r.timer);
      r.meter.stop();
      for (const tr of r.stream.getTracks()) tr.stop();
      resetButton();
      if (r.cancelled || !r.chunks.length) return;
      const duration = (Date.now() - r.started) / 1000;
      if (duration < 0.6) return;
      // the meter heard nothing at all (muted or wrong microphone): keeping it would only give a silent clip
      if (r.meter.frames > 20 && r.meter.peak < 0.004) return toast(t('aud.silent'), 5000);
      try {
        const blob = new Blob(r.chunks, { type: mr.mimeType || mime || 'audio/webm' });
        const src = await readAsDataUrl(blob);
        const tm = new Date().toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
        onAudio({ src, title: t('aud.recTitle', tm), duration: Math.round(duration * 10) / 10 });
        s.close();
      } catch {
        toast(t('aud.fail'));
      }
    };
    mr.start(1000);
    rec.timer = setInterval(tick, 250);
    btn.classList.add('on');
    btn.setAttribute('aria-label', t('aud.stop'));
    btn.innerHTML = icon('stop');
    labelEl.textContent = t('aud.stop');
    fileBtn.hidden = true;
  }
  function resetButton() {
    if (!btn || !s.body.isConnected) return;
    btn.classList.remove('on');
    btn.setAttribute('aria-label', t('aud.record'));
    btn.innerHTML = '<span class="rec-dot"></span>';
    labelEl.textContent = t('aud.record');
    timeEl.innerHTML = `0:00 <small>/ ${clock(REC_MAX_SEC)}</small>`;
    fileBtn.hidden = false;
  }
  function stop(cancel) {
    if (!rec) return;
    rec.cancelled = cancel;
    if (rec.mr.state !== 'inactive') rec.mr.stop();
  }
  s.body.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'rec') return rec ? stop(false) : start();
    if (a === 'file') {
      const f = await pickAudioFile();
      if (!f) return;
      if (!/^audio\//.test(f.type) && !/\.(mp3|m4a|aac|wav|ogg|oga|opus|webm|flac)$/i.test(f.name)) return toast(t('aud.fail'));
      if (f.size > AUDIO_MAX_MB * 1024 * 1024) return toast(t('aud.tooBig', AUDIO_MAX_MB), 4000);
      try {
        toast(t('aud.adding'), 1500);
        const src = await readAsDataUrl(f);
        const duration = await probeDuration(src);
        onAudio({ src, title: f.name.replace(/\.[^.]+$/, '').slice(0, 60), duration: Math.round(duration * 10) / 10 });
        s.close();
      } catch {
        toast(t('aud.fail'));
      }
    }
  });
}
