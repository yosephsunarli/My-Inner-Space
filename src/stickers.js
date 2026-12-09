// Stickers and photos stuck on a diary page: emoji die-cuts, washi tape and printed photos.
// A sticker is { id, v, x, y, s, r } (see util.cleanStickers); a photo has v 'photo' plus src (a data URL)
// and a (height / width). x, y and s are in page-width units, so the page looks the same on a phone and on a laptop.
// Tap a sticker to pick it up, then drag it; the round handle resizes and turns it, the × removes it.
import { t } from './i18n.js';
import { esc, uid, cleanStickers, STICKER_MAX } from './util.js';
import { icon, openSheet, toast, scrollHints } from './ui.js';

export const TAPES = {
  pink: 'repeating-linear-gradient(45deg, #f4a7b9 0 7px, #f8c4d1 7px 14px)',
  mint: 'repeating-linear-gradient(-45deg, #9ed8c3 0 6px, #c2e8d9 6px 12px)',
  sky: 'radial-gradient(circle at 6px 6px, #fff 1.6px, transparent 2.2px) 0 0 / 12px 12px, #9cc7ea',
  sun: 'repeating-linear-gradient(90deg, #f6cf62 0 10px, #fae29a 10px 20px)',
  lilac: 'radial-gradient(circle at 5px 5px, #b393d6 1.8px, transparent 2.4px) 0 0 / 11px 11px, #ddd0f0',
  kraft: 'repeating-linear-gradient(0deg, rgba(120, 80, 40, 0.18) 0 2px, transparent 2px 6px), #d2b48c',
  grid: 'linear-gradient(rgba(255,255,255,.55) 1px, transparent 1px) 0 0 / 8px 8px, linear-gradient(90deg, rgba(255,255,255,.55) 1px, transparent 1px) 0 0 / 8px 8px, #f19c83',
};

export const PACKS = [
  { id: 'cute', items: ['🐱', '🐶', '🐰', '🐻', '🐼', '🦊', '🐥', '🐸', '🐨', '🐹', '🦄', '🐧', '🐝', '🦋', '🐢', '🐳'] },
  { id: 'face', items: ['😊', '😂', '🥹', '🥰', '😴', '😭', '😤', '🤯', '🥳', '😎', '🤗', '😇', '🙈', '🤔', '😋', '🫠'] },
  { id: 'love', items: ['❤️', '💖', '💕', '💌', '💝', '💐', '🫶', '✨', '💫', '🌟', '🎀', '💋', '🩷', '🤍', '💜', '💛'] },
  { id: 'nature', items: ['🌸', '🌷', '🌻', '🌼', '🍀', '🌿', '🌈', '☀️', '🌙', '⭐', '☁️', '🌧️', '❄️', '🌊', '🍁', '🌵'] },
  { id: 'food', items: ['☕', '🧋', '🍰', '🍩', '🍦', '🍓', '🍉', '🍑', '🍜', '🍕', '🍔', '🍪', '🍫', '🍞', '🍣', '🥐'] },
  { id: 'fun', items: ['🎉', '🎈', '🎁', '🎂', '🏆', '🎵', '📸', '✈️', '🏖️', '🎮', '📚', '✏️', '💡', '🧸', '🎧', '📌'] },
  { id: 'tape', items: Object.keys(TAPES).map((k) => `tape:${k}`) },
];

const isTape = (v) => v.startsWith('tape:');

function inner(v) {
  if (isTape(v)) return `<i class="stk-tape" style="background:${TAPES[v.slice(5)] || TAPES.pink}"></i>`;
  return `<span class="stk-e">${esc(v)}</span>`;
}

// ---------- picking a sticker ----------
export function stickerSheet(onPick) {
  let pack = PACKS[0].id;
  const s = openSheet({
    title: t('stk.title'),
    className: 'stk-sheet',
    body: '<div class="stk-tabs-wrap"><div class="stk-tabs" role="tablist"></div></div><div class="stk-grid"></div>',
  });
  const tabs = s.body.querySelector('.stk-tabs');
  const hints = scrollHints(s.body.querySelector('.stk-tabs-wrap'), tabs);
  const grid = s.body.querySelector('.stk-grid');
  const draw = () => {
    tabs.innerHTML = PACKS.map(
      (p) => `<button role="tab" aria-selected="${p.id === pack}" class="${p.id === pack ? 'on' : ''}" data-pack="${p.id}">${esc(t('stk.pack.' + p.id))}</button>`,
    ).join('');
    const items = PACKS.find((p) => p.id === pack).items;
    grid.className = `stk-grid ${pack === 'tape' ? 'tapes' : ''}`;
    grid.innerHTML = items.map((v) => `<button class="stk-pick" data-v="${esc(v)}" aria-label="${esc(isTape(v) ? t('stk.pack.tape') : v)}">${inner(v)}</button>`).join('');
    hints.update();
  };
  draw();
  s.body.addEventListener('click', (e) => {
    const p = e.target.closest('[data-pack]');
    if (p) {
      pack = p.dataset.pack;
      return draw();
    }
    const b = e.target.closest('[data-v]');
    if (!b) return;
    s.close();
    onPick(b.dataset.v);
  });
}

// ---------- the layer on the page ----------
const isPhoto = (st) => st.v === 'photo';
const kind = (st) => (isPhoto(st) ? 'is-photo' : isTape(st.v) ? 'is-tape' : '');
const handles = (st) =>
  `<button class="stk-x" data-stk-x aria-label="${esc(t(isPhoto(st) ? 'stk.removePhoto' : 'stk.remove'))}">${icon('close')}</button><span class="stk-h" data-stk-h aria-hidden="true"></span>`;
// biggest and smallest size, as a share of the page width
const sizeRange = (st) => (isPhoto(st) ? [0.2, 1] : [0.06, 0.9]);

export function createStickerLayer(page, { onChange }) {
  const layer = document.createElement('div');
  layer.className = 'sticker-layer';
  page.appendChild(layer);
  let list = [];
  let sel = null; // id of the picked-up sticker
  let W = page.clientWidth || 1;
  const els = new Map(); // id -> element, kept between redraws so photos are not decoded again

  const find = (id) => list.find((x) => x.id === id);
  const place = (el, st) => {
    el.style.left = `${st.x * W}px`;
    el.style.top = `${st.y * W}px`;
    el.style.width = `${st.s * W}px`;
    el.style.transform = `translate(-50%, -50%) rotate(${st.r}deg)`;
    if (!isPhoto(st)) el.style.setProperty('--sz', `${st.s * W * 0.8}px`);
  };
  // the page grows so a photo or sticker put low on it is never cut off
  const grow = () => {
    let bottom = 0;
    for (const st of list) {
      const el = els.get(st.id);
      if (!el) continue;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const rad = (st.r * Math.PI) / 180;
      const half = (w * Math.abs(Math.sin(rad)) + h * Math.abs(Math.cos(rad))) / 2;
      bottom = Math.max(bottom, st.y * W + half);
    }
    if (bottom > 0) page.style.setProperty('--stk-min', `${Math.ceil(bottom + 26)}px`);
    else page.style.removeProperty('--stk-min');
  };
  const render = () => {
    const ids = new Set(list.map((x) => x.id));
    for (const [id, el] of els) {
      if (ids.has(id)) continue;
      el.remove();
      els.delete(id);
    }
    list.forEach((st, i) => {
      let el = els.get(st.id);
      if (!el) {
        el = document.createElement('div');
        el.dataset.stk = st.id;
        el.tabIndex = 0;
        el.setAttribute('role', 'img');
        el.setAttribute('aria-label', t(isPhoto(st) ? 'stk.photo' : 'stk.label'));
        el.innerHTML = isPhoto(st)
          ? `<img class="stk-photo" src="${esc(st.src)}" alt="" draggable="false" style="aspect-ratio:${(1 / st.a).toFixed(4)}">`
          : inner(st.v);
        els.set(st.id, el);
      }
      el.className = `pstk ${kind(st)} ${st.id === sel ? 'on' : ''}`;
      const shown = el.querySelector('[data-stk-x]');
      if (st.id === sel && !shown) el.insertAdjacentHTML('beforeend', handles(st));
      if (st.id !== sel && shown) el.querySelectorAll('[data-stk-x], [data-stk-h]').forEach((n) => n.remove());
      // only move an element when the order really changed (moving one drops a finger that holds it)
      if (layer.children[i] !== el) layer.insertBefore(el, layer.children[i] || null);
      place(el, st);
    });
    grow();
  };
  const select = (id) => {
    if (sel === id) return;
    sel = id;
    render();
  };
  const remove = (id) => {
    list = list.filter((x) => x.id !== id);
    sel = null;
    render();
    onChange(list);
  };

  // drag to move; drag the handle to resize + turn
  let drag = null;
  layer.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-stk]');
    if (!el) return;
    const st = find(el.dataset.stk);
    if (!st) return;
    if (e.target.closest('[data-stk-x]')) {
      e.preventDefault();
      return remove(st.id);
    }
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    if (e.target.closest('[data-stk-h]')) {
      e.preventDefault();
      drag = { mode: 'turn', st, cx, cy, d0: Math.hypot(e.clientX - cx, e.clientY - cy) || 1, a0: Math.atan2(e.clientY - cy, e.clientX - cx), s0: st.s, r0: st.r, moved: false };
    } else if (st.id === sel || e.pointerType === 'mouse') {
      // a sticker that is not picked up lets a finger scroll the page; tap it first, then drag
      e.preventDefault();
      if (st.id !== sel) select(st.id);
      drag = { mode: 'move', st, px: e.clientX, py: e.clientY, x0: st.x, y0: st.y, moved: false };
    } else {
      drag = { mode: 'tap', st, px: e.clientX, py: e.clientY };
      return;
    }
    els.get(st.id)?.setPointerCapture?.(e.pointerId);
  });
  layer.addEventListener('pointermove', (e) => {
    if (!drag || drag.mode === 'tap') return;
    const st = drag.st;
    if (drag.mode === 'move') {
      // a little room below the page, so dragging down makes the page longer
      const maxY = (page.offsetHeight + 40) / W;
      st.x = Math.min(1, Math.max(0, drag.x0 + (e.clientX - drag.px) / W));
      st.y = Math.min(maxY, Math.max(0, drag.y0 + (e.clientY - drag.py) / W));
    } else {
      const d = Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy);
      const a = Math.atan2(e.clientY - drag.cy, e.clientX - drag.cx);
      const [lo, hi] = sizeRange(st);
      st.s = Math.min(hi, Math.max(lo, drag.s0 * (d / drag.d0)));
      let r = drag.r0 + ((a - drag.a0) * 180) / Math.PI;
      r = ((((r + 180) % 360) + 360) % 360) - 180;
      st.r = Math.abs(r) < 3 ? 0 : Math.round(r); // snaps straight near 0°
    }
    drag.moved = true;
    const el = els.get(st.id);
    if (el) place(el, st);
    grow();
  });
  const end = (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.mode === 'tap') {
      if (Math.hypot(e.clientX - d.px, e.clientY - d.py) < 8) select(d.st.id);
      return;
    }
    if (d.moved) onChange(list);
  };
  layer.addEventListener('pointerup', end);
  layer.addEventListener('pointercancel', () => {
    if (drag?.moved) onChange(list);
    drag = null;
  });
  layer.addEventListener('keydown', (e) => {
    const el = e.target.closest('[data-stk]');
    if (el && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      remove(el.dataset.stk);
    }
  });
  layer.addEventListener('focusin', (e) => {
    const el = e.target.closest('[data-stk]');
    if (el && !e.target.closest('button')) select(el.dataset.stk);
  });
  // tapping anywhere else puts the sticker down
  const away = (e) => {
    if (sel && !e.target.closest?.('[data-stk]')) select(null);
  };
  document.addEventListener('pointerdown', away, true);
  const ro = new ResizeObserver(() => {
    const w = page.clientWidth || 1;
    if (Math.abs(w - W) < 0.5) return;
    W = w;
    for (const st of list) {
      const el = els.get(st.id);
      if (el) place(el, st);
    }
    grow();
  });
  ro.observe(page);

  return {
    set(items) {
      list = cleanStickers(items);
      render();
    },
    get: () => list.map((x) => ({ ...x })),
    count: () => list.length,
    // a new sticker or photo lands in the middle of what is on screen, slightly tilted, already picked up
    add(v, { src, a } = {}) {
      if (list.length >= STICKER_MAX) return toast(t('stk.full', STICKER_MAX));
      W = page.clientWidth || W;
      const pr = page.getBoundingClientRect();
      const tb = document.querySelector('.toolbar')?.getBoundingClientRect().top ?? window.innerHeight;
      const midY = (Math.max(pr.top, 60) + Math.min(pr.bottom, tb)) / 2 - pr.top;
      const photo = v === 'photo';
      const st = {
        id: uid(),
        v,
        x: photo ? 0.5 : 0.5 + (Math.random() - 0.5) * 0.3,
        y: Math.max(0.1, midY / W),
        s: photo ? (a > 1.15 ? 0.55 : 0.72) : isTape(v) ? 0.38 : 0.2,
        r: Math.round((Math.random() - 0.5) * (photo ? 8 : isTape(v) ? 30 : 24)),
        ...(photo ? { src, a } : {}),
      };
      list = [...list, st];
      sel = st.id;
      render();
      onChange(list);
    },
    destroy() {
      document.removeEventListener('pointerdown', away, true);
      ro.disconnect();
      layer.remove();
    },
  };
}
