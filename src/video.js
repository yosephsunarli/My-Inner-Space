// Video clips inside a diary page. A video is big, so it is NOT kept inside the page like photos and
// audio: the file goes to its own "media" store (and its own Drive file), and the page only holds
// a small card { mid, poster, duration, w, h }. The poster is a small picture of the first frame, so the
// card looks right even on a device that has not fetched the video yet.
import { Node } from '@tiptap/core';
import { t } from './i18n.js';
import { esc } from './util.js';
import { icon, toast } from './ui.js';

export const VIDEO_MAX_MB = 100;

// where a video's file comes from: set by main.js (local store first, then Drive)
let source = async () => null;
export const setVideoSource = (fn) => {
  source = fn;
};

const clock = (sec) => {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// duration, size and a poster picture of a video file; null when this browser can't read it
export function probeVideo(blob, { maxW = 480 } = {}) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 15000);
    let info = null;
    v.onloadedmetadata = () => {
      const duration = Number.isFinite(v.duration) ? v.duration : 0;
      info = { duration, w: v.videoWidth || 16, h: v.videoHeight || 9, poster: null };
      v.currentTime = Math.min(0.4, duration / 3 || 0);
    };
    v.onseeked = () => {
      try {
        const scale = Math.min(1, maxW / (v.videoWidth || maxW));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round((v.videoWidth || 16) * scale));
        c.height = Math.max(1, Math.round((v.videoHeight || 9) * scale));
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        info.poster = c.toDataURL('image/jpeg', 0.72);
      } catch {
        /* no picture: the card shows a plain frame */
      }
      clearTimeout(timer);
      finish(info);
    };
    v.onerror = () => {
      clearTimeout(timer);
      finish(info);
    };
    v.src = url;
  });
}

// ---------- the editor node ----------
export const VideoNode = Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return { mid: { default: null }, poster: { default: null }, duration: { default: 0 }, w: { default: 16 }, h: { default: 9 } };
  },
  parseHTML() {
    return [
      {
        tag: 'div[data-video]',
        getAttrs: (el) => ({
          mid: el.getAttribute('data-mid'),
          poster: el.getAttribute('data-poster'),
          duration: Number(el.getAttribute('data-duration')) || 0,
          w: Number(el.getAttribute('data-w')) || 16,
          h: Number(el.getAttribute('data-h')) || 9,
        }),
      },
    ];
  },
  renderHTML({ node }) {
    const a = node.attrs;
    return ['div', { 'data-video': '', 'data-mid': a.mid, 'data-poster': a.poster, 'data-duration': String(a.duration || 0), 'data-w': String(a.w), 'data-h': String(a.h) }];
  },
  renderText: () => '',
  addNodeView() {
    return ({ node, getPos, editor }) => {
      let cur = node;
      const dom = document.createElement('div');
      dom.className = 'vid';
      dom.contentEditable = 'false';
      dom.innerHTML = `<div class="vid-box">
          <img class="vid-poster" alt="">
          <button type="button" class="vid-play" aria-label="${esc(t('vid.play'))}">${icon('play')}</button>
          <span class="vid-time"></span>
          <button type="button" class="vid-x" aria-label="${esc(t('vid.remove'))}">${icon('close')}</button>
        </div>`;
      const box = dom.querySelector('.vid-box');
      const poster = dom.querySelector('.vid-poster');
      const playBtn = dom.querySelector('.vid-play');
      let video = null;
      let url = '';
      const paint = () => {
        const { w, h, duration } = cur.attrs;
        // portrait videos stay narrower so they don't fill the whole screen
        const ratio = w > 0 && h > 0 ? w / h : 16 / 9;
        box.style.aspectRatio = String(ratio);
        dom.classList.toggle('tall', ratio < 1);
        if (cur.attrs.poster) poster.src = cur.attrs.poster;
        else poster.removeAttribute('src');
        dom.querySelector('.vid-time').textContent = clock(duration);
      };
      const stop = () => {
        if (!video) return;
        video.pause();
        video.remove();
        video = null;
        if (url) URL.revokeObjectURL(url);
        url = '';
        dom.classList.remove('on');
      };
      playBtn.addEventListener('click', async () => {
        if (video) return;
        dom.classList.add('loading');
        let rec = null;
        try {
          rec = await source(cur.attrs.mid);
        } catch {
          rec = null;
        }
        dom.classList.remove('loading');
        if (!rec?.blob) return toast(t('vid.missing'), 4500);
        for (const other of document.querySelectorAll('.vid.on video')) other.pause();
        for (const a of document.querySelectorAll('.aud.playing .aud-play')) a.click();
        url = URL.createObjectURL(rec.blob);
        video = document.createElement('video');
        video.className = 'vid-player';
        video.controls = true;
        video.playsInline = true;
        video.src = url;
        if (cur.attrs.poster) video.poster = cur.attrs.poster;
        box.appendChild(video);
        dom.classList.add('on');
        video.play().catch(() => {});
        video.addEventListener('error', () => {
          toast(t('vid.cantPlay'), 4500);
          stop();
        });
      });
      dom.querySelector('.vid-x').addEventListener('click', () => {
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos == null) return;
        stop();
        editor.chain().focus().deleteRange({ from: pos, to: pos + cur.nodeSize }).run();
      });
      paint();
      return {
        dom,
        update(n) {
          if (n.type !== cur.type) return false;
          if (n.attrs.mid !== cur.attrs.mid) stop();
          cur = n;
          paint();
          return true;
        },
        stopEvent: (e) => !!e.target.closest?.('button, video'),
        ignoreMutation: () => true,
        destroy: stop,
      };
    };
  },
});
