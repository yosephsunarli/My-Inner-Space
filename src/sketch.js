// The drawing on a sketchbook page ("Buku gambar"). The picture is kept as one image (webp, or png
// where the browser cannot make webp), SK_W units wide and h tall, on a see-through background so the
// page's paper (or the pattern picked for this canvas: lines, dots, squares) shows behind it.
// While the page is open the strokes are kept too, so they can be undone and redone.
//
// Draw mode: one finger (or a stylus or the mouse) draws, two fingers scroll the page, Done leaves.
// Tools: pen, brush (thicker when a stylus presses harder; with a finger, thinner when fast),
// highlighter, eraser, paint bucket, line, box and circle, in 12 colours or any other, 3 sizes.
import { t } from './i18n.js';
import { esc, SK_W, SK_H0, SK_STEP, SK_HMAX, SKETCH_BGS } from './util.js';
import { icon, openSheet, confirmSheet, scrollHints, closeWatcher } from './ui.js';
import { floodFill } from './floodfill.js';

const COLORS = ['#2b2420', '#ffffff', '#8a8079', '#e5484d', '#f28c28', '#f5c400', '#46a758', '#12a594', '#3b82f6', '#8e4ec6', '#e93d82', '#8b5a2b'];
const TOOLS = [
  ['pen', 'pen', 'sk.pen'],
  ['brush', 'brush', 'sk.brush'],
  ['marker', 'marker', 'sk.marker'],
  ['eraser', 'eraser', 'sk.eraser'],
  ['fill', 'bucket', 'sk.fill'],
  ['line', 'line', 'sk.line'],
  ['rect', 'square', 'sk.rect'],
  ['ellipse', 'circle', 'sk.ellipse'],
];
const SIZES = { pen: [4, 9, 18], brush: [6, 14, 28], marker: [18, 32, 56], eraser: [18, 40, 84], fill: [4, 9, 18], line: [4, 9, 18], rect: [4, 9, 18], ellipse: [4, 9, 18] };
const SHAPES = new Set(['line', 'rect', 'ellipse']);
const MARKER_ALPHA = 0.42;
const UNDO_MAX = 40; // older steps are pressed into the picture
const PREF = 'lembar.sk';

const readPref = () => {
  try {
    const p = JSON.parse(localStorage.getItem(PREF) || '{}');
    return {
      tool: SIZES[p.tool] ? p.tool : 'pen',
      color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : COLORS[0],
      size: [0, 1, 2].includes(p.size) ? p.size : 1,
    };
  } catch {
    return { tool: 'pen', color: COLORS[0], size: 1 };
  }
};
const clampH = (h) => Math.min(SK_HMAX, Math.max(SK_H0, Math.round(Number(h) || SK_H0)));

// ---------- drawing a step onto a canvas (used live, to redo, and after an undo) ----------
// a smooth path through the points: curves between the midpoints, so it looks the same however it is drawn
function pathOf(pts) {
  const p = new Path2D();
  p.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) p.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
  const last = pts[pts.length - 1];
  p.lineTo(last.x, last.y);
  return p;
}
function dot(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
  ctx.fill();
}
function strokeWhole(ctx, pts, color, width) {
  if (pts.length === 1) return dot(ctx, pts[0].x, pts[0].y, width / 2, color);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(pathOf(pts));
}
// a brush stroke changes width along the way: one short curve per point, each with its own width
function brushPiece(ctx, pts, i, color) {
  const a = pts[i - 1];
  const b = pts[i];
  const from = i === 1 ? a : { x: (pts[i - 2].x + a.x) / 2, y: (pts[i - 2].y + a.y) / 2 };
  const to = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  ctx.strokeStyle = color;
  ctx.lineWidth = (a.w + b.w) / 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.quadraticCurveTo(a.x, a.y, to.x, to.y);
  ctx.stroke();
}
function brushWhole(ctx, pts, color) {
  if (pts.length === 1) return dot(ctx, pts[0].x, pts[0].y, pts[0].w / 2, color);
  for (let i = 1; i < pts.length; i++) brushPiece(ctx, pts, i, color);
  const a = pts[pts.length - 2];
  const b = pts[pts.length - 1];
  ctx.lineWidth = b.w;
  ctx.beginPath();
  ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}
function shapeOf(op) {
  const p = new Path2D();
  const { a, b } = op;
  if (op.t === 'line') {
    p.moveTo(a.x, a.y);
    p.lineTo(b.x, b.y);
  } else if (op.t === 'rect') {
    p.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  } else {
    p.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
  }
  return p;
}
function drawShape(ctx, op) {
  ctx.strokeStyle = op.c;
  ctx.lineWidth = op.s;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(shapeOf(op));
}

export function applyOp(ctx, op) {
  ctx.save();
  if (op.t === 'pen') strokeWhole(ctx, op.pts, op.c, op.s);
  else if (op.t === 'brush') brushWhole(ctx, op.pts, op.c);
  else if (op.t === 'marker') {
    ctx.globalAlpha = MARKER_ALPHA; // one path, so where the stroke crosses itself it does not get darker
    strokeWhole(ctx, op.pts, op.c, op.s);
  } else if (op.t === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    strokeWhole(ctx, op.pts, '#000', op.s);
  } else if (op.t === 'fill') floodFill(ctx, op.x, op.y, op.c);
  else if (SHAPES.has(op.t)) drawShape(ctx, op);
  else if (op.t === 'clear') ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

let webpOk = null;
function encode(canvas) {
  if (webpOk !== false) {
    const url = canvas.toDataURL('image/webp', 0.9);
    webpOk = url.startsWith('data:image/webp');
    if (webpOk) return url;
  }
  return canvas.toDataURL('image/png');
}
function isBlank(canvas) {
  const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i]) return false;
  return true;
}
// the nearest box that scrolls (the page, or the column it sits in on a wide screen)
function scrollerOf(el) {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight) return n;
  }
  return document.scrollingElement || document.documentElement;
}

// value: { w, h, bg, src } or null. onChange gets the new value a moment after each change;
// onMode(true/false) when draw mode starts or ends. The tool bar goes into barHost.
export function createSketch(host, { value, onChange, onMode, barHost }) {
  let H = clampH(value?.h);
  let bg = SKETCH_BGS.includes(value?.bg) ? value.bg : 'plain';
  let { tool, color, size } = readPref();
  let on = false;
  let alive = true;
  const ops = [];
  const redos = [];

  host.innerHTML = `<div class="sk">
    <div class="sk-sheet" data-bg="${bg}">
      <canvas class="sk-main"></canvas><canvas class="sk-live"></canvas>
      <button type="button" class="sk-go" data-sk="start">${icon('brush')}<span>${esc(t('sk.draw'))}</span></button>
    </div>
    <button type="button" class="sk-more" data-sk="extend" hidden>${icon('plus')} ${esc(t('sk.extend'))}</button>
  </div>`;
  const sheet = host.querySelector('.sk-sheet');
  const main = host.querySelector('.sk-main');
  const live = host.querySelector('.sk-live');
  const moreBtn = host.querySelector('.sk-more');
  const mctx = main.getContext('2d', { willReadFrequently: true });
  const lctx = live.getContext('2d');
  let base = document.createElement('canvas'); // the picture as it was before the steps that can be undone

  const fit = () => {
    for (const c of [main, live, base]) {
      c.width = SK_W;
      c.height = H;
    }
    sheet.style.aspectRatio = `${SK_W} / ${H}`;
    moreBtn.hidden = !on || H >= SK_HMAX;
  };
  fit();
  const renderAll = () => {
    mctx.clearRect(0, 0, SK_W, H);
    mctx.drawImage(base, 0, 0);
    for (const op of ops) applyOp(mctx, op);
  };
  if (value?.src) {
    const img = new Image();
    img.onload = () => {
      if (!alive) return;
      base.getContext('2d').drawImage(img, 0, 0, SK_W, (img.naturalHeight / img.naturalWidth) * SK_W);
      renderAll();
    };
    img.src = value.src;
  }

  // ---------- saving: the picture a moment after the last change ----------
  let timer = null;
  let dirty = false;
  const current = () => ({ w: SK_W, h: H, bg, src: isBlank(main) ? null : encode(main) });
  const emit = () => {
    clearTimeout(timer);
    timer = null;
    if (!dirty || !alive) return;
    dirty = false;
    onChange(current());
  };
  const changed = () => {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(emit, 650);
    paintBar();
  };
  const commit = (op) => {
    ops.push(op);
    redos.length = 0;
    while (ops.length > UNDO_MAX) applyOp(base.getContext('2d', { willReadFrequently: true }), ops.shift());
    changed();
  };
  const undo = () => {
    if (!ops.length) return;
    redos.push(ops.pop());
    renderAll();
    changed();
  };
  const redo = () => {
    if (!redos.length) return;
    const op = redos.pop();
    ops.push(op);
    applyOp(mctx, op);
    changed();
  };
  const extend = () => {
    if (H >= SK_HMAX) return;
    const old = base;
    H = Math.min(SK_HMAX, H + SK_STEP);
    base = document.createElement('canvas');
    fit();
    base.getContext('2d').drawImage(old, 0, 0);
    renderAll();
    changed();
  };

  // ---------- the tool bar ----------
  const bar = document.createElement('nav');
  bar.className = 'sk-bar';
  bar.hidden = true;
  bar.setAttribute('aria-label', t('sk.tools'));
  const tb = (sk, ic, key, extra = '') => `<button type="button" class="tool" data-sk="${sk}" ${extra} aria-label="${esc(t(key))}" title="${esc(t(key))}">${icon(ic)}</button>`;
  bar.innerHTML = `
    <div class="skb-row">
      <div class="skb-wrap"><div class="skb-scroll">
        ${TOOLS.map(([id, ic, key]) => tb('tool', ic, key, `data-v="${id}"`)).join('')}
        <span class="tool-sep"></span>
        ${tb('undo', 'undo', 'entry.undo')}${tb('redo', 'redo', 'entry.redo')}
        <span class="tool-sep"></span>
        ${tb('bg', 'pattern', 'sk.bg')}${tb('clear', 'trash', 'sk.clear')}
      </div></div>
      <button type="button" class="skb-done" data-sk="done">${icon('check2')}<span>${esc(t('sk.done'))}</span></button>
    </div>
    <div class="skb-row skb-paint">
      <div class="skb-wrap"><div class="skb-scroll">
        ${[0, 1, 2].map((i) => `<button type="button" class="skb-size" data-sk="size" data-v="${i}" aria-label="${esc(t(['sk.sizeS', 'sk.sizeM', 'sk.sizeL'][i]))}"><i></i></button>`).join('')}
        <span class="tool-sep"></span>
        ${COLORS.map((c) => `<button type="button" class="skb-color" data-sk="color" data-v="${c}" style="--c:${c}" aria-label="${esc(t('sk.colorPick'))} ${c}"></button>`).join('')}
        <label class="skb-color skb-any" title="${esc(t('sk.colorAny'))}"><input type="color" data-sk="any" aria-label="${esc(t('sk.colorAny'))}">${icon('plus')}</label>
      </div></div>
    </div>`;
  barHost.appendChild(bar);
  const hints = [...bar.querySelectorAll('.skb-wrap')].map((w) => scrollHints(w, w.querySelector('.skb-scroll')));
  const savePref = () => localStorage.setItem(PREF, JSON.stringify({ tool, color, size }));
  function paintBar() {
    for (const b of bar.querySelectorAll('[data-sk=tool]')) b.classList.toggle('on', b.dataset.v === tool);
    for (const b of bar.querySelectorAll('[data-sk=color]')) b.classList.toggle('on', b.dataset.v.toLowerCase() === color.toLowerCase());
    const any = bar.querySelector('.skb-any');
    any.classList.toggle('on', !COLORS.includes(color.toLowerCase()));
    any.style.setProperty('--c', color);
    any.querySelector('input').value = color;
    for (const b of bar.querySelectorAll('[data-sk=size]')) {
      const i = Number(b.dataset.v);
      b.classList.toggle('on', i === size);
      const dotPx = [6, 11, 18][i];
      b.querySelector('i').style.cssText = `width:${dotPx}px;height:${dotPx}px;background:${tool === 'eraser' ? 'var(--ink-3)' : color};opacity:${tool === 'marker' ? 0.55 : 1}`;
    }
    bar.querySelector('[data-sk=undo]').disabled = !ops.length;
    bar.querySelector('[data-sk=redo]').disabled = !redos.length;
    live.style.opacity = tool === 'marker' ? String(MARKER_ALPHA) : '1';
    sheet.dataset.tool = tool;
  }
  paintBar();

  function bgSheet() {
    const opts = SKETCH_BGS.map(
      (k) => `<button type="button" class="sk-bgopt ${k === bg ? 'on' : ''}" data-bg="${k}"><span class="sk-bgprev paper" data-bg="${k}"></span><span>${esc(t('sk.bg_' + k))}</span></button>`,
    ).join('');
    const s = openSheet({ title: t('sk.bg'), body: `<div class="sk-bgs">${opts}</div>` });
    s.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bg]');
      if (!b) return;
      bg = b.dataset.bg;
      sheet.dataset.bg = bg;
      changed();
      s.close();
    });
  }

  bar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) e.preventDefault(); // no focus ring jump, no keyboard
  });
  bar.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sk]');
    if (!b) return;
    const k = b.dataset.sk;
    if (k === 'tool') tool = b.dataset.v;
    if (k === 'size') size = Number(b.dataset.v);
    if (k === 'color') {
      color = b.dataset.v;
      if (tool === 'eraser') tool = 'pen';
    }
    if (k === 'undo') return undo();
    if (k === 'redo') return redo();
    if (k === 'bg') return bgSheet();
    if (k === 'done') return exit();
    if (k === 'clear') {
      if (!ops.length && isBlank(main)) return;
      const ok = await confirmSheet({ title: t('sk.clearQ'), ok: t('sk.clearOk'), danger: true });
      if (!ok || !alive) return;
      const op = { t: 'clear' };
      applyOp(mctx, op);
      return commit(op);
    }
    savePref();
    paintBar();
  });
  bar.addEventListener('input', (e) => {
    if (e.target.dataset.sk !== 'any') return;
    color = e.target.value;
    if (tool === 'eraser') tool = 'pen';
    savePref();
    paintBar();
  });

  // ---------- drawing ----------
  let cur = null; // the stroke or shape being drawn
  const touches = new Map(); // fingers on the canvas, for two-finger scrolling
  let pan = null;
  const at = (e) => {
    const r = live.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * SK_W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
  };
  const widthFor = (e, p, prev) => {
    const s = SIZES.brush[size];
    if (e.pointerType === 'pen' && e.pressure > 0) return s * (0.25 + 1.5 * e.pressure);
    if (!prev) return s;
    // a finger or a mouse: faster is thinner, like a real brush
    const dt = Math.max(1, e.timeStamp - prev.ts);
    const v = Math.hypot(p.x - prev.x, p.y - prev.y) / dt;
    const target = s * Math.min(1.5, Math.max(0.4, 1.5 - v * 0.45));
    return prev.w * 0.6 + target * 0.4;
  };
  const addPoint = (e) => {
    const p = at(e);
    const pts = cur.pts;
    const last = pts[pts.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 1.2) return;
    p.ts = e.timeStamp;
    if (cur.t === 'brush') p.w = widthFor(e, p, last);
    pts.push(p);
    const n = pts.length;
    if (n < 2) return;
    if (cur.t === 'brush') return brushPiece(mctx, pts, n - 1, cur.c);
    if (cur.t === 'marker') {
      lctx.clearRect(0, 0, SK_W, H);
      return strokeWhole(lctx, pts, cur.c, cur.s);
    }
    // pen and eraser: the next short curve between midpoints, straight onto the picture
    const a = pts[n - 2];
    const from = n === 2 ? a : { x: (pts[n - 3].x + a.x) / 2, y: (pts[n - 3].y + a.y) / 2 };
    mctx.save();
    if (cur.t === 'eraser') mctx.globalCompositeOperation = 'destination-out';
    mctx.strokeStyle = cur.c;
    mctx.lineWidth = cur.s;
    mctx.lineCap = 'round';
    mctx.lineJoin = 'round';
    mctx.beginPath();
    mctx.moveTo(from.x, from.y);
    mctx.quadraticCurveTo(a.x, a.y, (a.x + p.x) / 2, (a.y + p.y) / 2);
    mctx.stroke();
    mctx.restore();
  };
  const cancelStroke = () => {
    if (!cur) return;
    cur = null;
    lctx.clearRect(0, 0, SK_W, H);
    renderAll(); // takes off whatever the stroke had drawn already
  };
  const finish = () => {
    const c = cur;
    cur = null;
    lctx.clearRect(0, 0, SK_W, H);
    if (!c) return;
    if (SHAPES.has(c.t)) {
      if (!c.b || Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y) < 3) return;
      const op = { t: c.t, a: c.a, b: c.b, c: c.c, s: c.s };
      applyOp(mctx, op);
      return commit(op);
    }
    const op = { t: c.t, pts: c.pts.map(({ x, y, w }) => (w ? { x, y, w } : { x, y })), c: c.c, s: c.s };
    if (op.pts.length === 1 || c.t === 'marker') {
      // a tap is a dot; the highlighter goes on in one piece
      applyOp(mctx, op);
    } else {
      // the last bit, from the last midpoint to where it lifted
      const a = op.pts[op.pts.length - 2];
      const b = op.pts[op.pts.length - 1];
      mctx.save();
      if (c.t === 'eraser') mctx.globalCompositeOperation = 'destination-out';
      mctx.strokeStyle = c.c;
      mctx.lineWidth = c.t === 'brush' ? b.w : c.s;
      mctx.lineCap = 'round';
      mctx.beginPath();
      mctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
      mctx.lineTo(b.x, b.y);
      mctx.stroke();
      mctx.restore();
    }
    commit(op);
  };

  live.addEventListener('pointerdown', (e) => {
    if (!on) return;
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size >= 2) {
        cancelStroke();
        const ys = [...touches.values()].map((p) => p.y);
        pan = { y: ys.reduce((a, b) => a + b, 0) / ys.length, box: scrollerOf(host) };
        return;
      }
    }
    if (e.button > 0 || cur || pan) return;
    e.preventDefault();
    try {
      live.setPointerCapture(e.pointerId); // the stroke goes on even when the finger leaves the canvas
    } catch {
      /* a pointer that is already gone */
    }
    const p = at(e);
    if (tool === 'fill') {
      const op = { t: 'fill', x: p.x, y: p.y, c: color };
      applyOp(mctx, op);
      return commit(op);
    }
    const s = SIZES[tool][size];
    if (SHAPES.has(tool)) {
      cur = { id: e.pointerId, t: tool, a: p, b: null, c: color, s };
      return;
    }
    cur = { id: e.pointerId, t: tool, pts: [], c: tool === 'eraser' ? '#000' : color, s };
    addPoint(e);
  });
  live.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pan) {
      const ys = [...touches.values()].map((p) => p.y);
      const y = ys.reduce((a, b) => a + b, 0) / ys.length;
      pan.box.scrollTop -= y - pan.y;
      pan.y = y;
      return;
    }
    if (!cur || e.pointerId !== cur.id) return;
    if (SHAPES.has(cur.t)) {
      cur.b = at(e);
      lctx.clearRect(0, 0, SK_W, H);
      drawShape(lctx, cur);
      return;
    }
    const evs = e.getCoalescedEvents?.(); // the points between two frames, for smooth fast strokes
    for (const ev of evs?.length ? evs : [e]) addPoint(ev);
  });
  const lift = (e) => {
    touches.delete(e.pointerId);
    if (pan) {
      if (!touches.size) pan = null;
      return;
    }
    if (cur && e.pointerId === cur.id) {
      if (e.type === 'pointercancel') cancelStroke();
      else finish();
    }
  };
  live.addEventListener('pointerup', lift);
  live.addEventListener('pointercancel', lift);
  sheet.addEventListener('click', (e) => {
    if (!on && (e.target.closest('[data-sk=start]') || e.target === live)) enter();
  });
  moreBtn.addEventListener('click', extend);

  const onKey = (e) => {
    if (!on || document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase();
    if (e.key === 'Escape') return exit();
    if (!(e.ctrlKey || e.metaKey)) return;
    if (k === 'z' && !e.shiftKey) {
      e.preventDefault();
      undo();
    } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
      e.preventDefault();
      redo();
    }
  };
  document.addEventListener('keydown', onKey);

  let watcher = null;
  function enter() {
    if (on) return;
    on = true;
    document.activeElement?.blur?.(); // the phone keyboard goes away
    watcher = closeWatcher(() => exit());
    host.querySelector('.sk').classList.add('on');
    bar.hidden = false;
    moreBtn.hidden = H >= SK_HMAX;
    paintBar();
    for (const h of hints) h.update();
    onMode?.(true);
  }
  function exit() {
    if (!on) return;
    cancelStroke();
    on = false;
    watcher?.destroy();
    watcher = null;
    host.querySelector('.sk').classList.remove('on');
    bar.hidden = true;
    moreBtn.hidden = true;
    emit();
    onMode?.(false);
  }

  return {
    enter,
    exit,
    isOn: () => on,
    flush: emit,
    destroy() {
      emit();
      alive = false;
      document.removeEventListener('keydown', onKey);
      watcher?.destroy();
      for (const h of hints) h.destroy();
      bar.remove();
    },
  };
}
