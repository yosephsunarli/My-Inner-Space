// Bookshelf: diary books stand on wooden shelves. Tap one: it slides out, turns to show its
// cover, and "Buka buku" swings the cover open into that book's calendar.
import { h, esc, debounce, formatShort } from '../util.js';
import { t } from '../i18n.js';
import { liveBooks, getBook, createBook, updateBook, deleteBook, entriesOfBook, onStoreChange } from '../store.js';
import { applyCover, coverFaceHtml, spineHtml, spineHeight, coverOf, COVER_PATTERNS, STICKERS } from '../cover.js';
import { PRESETS, BOOK_COLORS, applyBg } from '../backgrounds.js';
import { compressImage, pickFile } from '../image.js';
import { icon, openSheet, confirmSheet, toast } from '../ui.js';
import { chaptersBlockHtml, paintChapterCovers, chapterSheet } from './chapter.js';
import { letterboxHtml } from './letters.js';

const W = 220; // 3D book size in px
const H = 300;
const D = 64;
const GAP = 3;
const DECOR = ['🪴', 'stack', '🕯️', '🧸', 'stack2', '⏰', '🌵'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function bookMeta(b) {
  const list = entriesOfBook(b.id);
  if (!list.length) return t('shelf.empty');
  return t('shelf.meta', list.length, formatShort(list[list.length - 1].date));
}

function bookHtml() {
  return `<div class="b3d" style="--w:${W}px;--h:${H}px;--d:${D}px">
    <div class="b3d-face b3d-back"></div>
    <div class="b3d-face b3d-spine"></div>
    <div class="b3d-face b3d-pages"></div>
    <div class="b3d-face b3d-top"></div>
    <div class="b3d-face b3d-bottom"></div>
    <div class="b3d-first paper"><span class="fp-name"></span></div>
    <div class="b3d-cover"><div class="b3d-cover-out cface"></div><div class="b3d-cover-in"></div></div>
  </div>`;
}

function paintBook(el, b) {
  const out = el.querySelector('.b3d-cover-out');
  applyCover(out, b);
  out.innerHTML = coverFaceHtml(b);
  const spine = el.querySelector('.b3d-spine');
  applyCover(spine, b);
  spine.innerHTML = spineHtml(b);
  applyCover(el.querySelector('.b3d-back'), b);
  el.querySelector('.b3d-cover-in').style.setProperty('--bc', b.color);
  const first = el.querySelector('.b3d-first');
  applyBg(first, b.bg);
  first.querySelector('.fp-name').textContent = b.name;
}

export function renderShelf(root, app) {
  const view = h(`<div class="view shelf-view">
    <h1 class="page-title">${esc(t('shelf.title'))}</h1>
    <div class="bookcase"><div class="bookcase-inner"></div></div>
    <div class="shelf-extra"></div>
  </div>`);
  root.appendChild(view);
  const inner = view.querySelector('.bookcase-inner');
  const extra = view.querySelector('.shelf-extra');

  // life chapters + the letterbox
  function drawExtra() {
    extra.innerHTML = chaptersBlockHtml() + letterboxHtml();
    paintChapterCovers(extra);
  }
  let stage = null; // the open "look at the cover" overlay

  function draw() {
    const books = liveBooks();
    const width = Math.max(240, inner.clientWidth - 16);
    const items = books.map((b) => {
      const ht = spineHeight(b);
      return { b, ht, w: Math.round((D * ht) / H) };
    });
    items.push({ add: true, ht: 150, w: 34 });
    const rows = [[]];
    let used = 0;
    for (const it of items) {
      if (used + it.w > width && rows[rows.length - 1].length) {
        rows.push([]);
        used = 0;
      }
      rows[rows.length - 1].push(it);
      used += it.w + GAP;
    }
    while (rows.length < 3) rows.push([]);

    inner.innerHTML = rows
      .map((row, i) => {
        const spines = row
          .map((it) =>
            it.add
              ? `<button class="spine add" data-act="new" style="height:${it.ht}px;width:${it.w}px" aria-label="${esc(t('shelf.newAria'))}">${icon('plus')}<span class="sp-name">${esc(t('book.new'))}</span></button>`
              : `<button class="spine ${it.b.id === app.bookId ? 'current' : ''}" data-book="${it.b.id}" style="height:${it.ht}px;width:${it.w}px"
                  aria-label="${esc(it.b.name)}, ${esc(bookMeta(it.b))}">${spineHtml(it.b)}${it.b.id === app.bookId ? '<i class="ribbon"></i>' : ''}</button>`,
          )
          .join('');
        const rowW = row.reduce((s, it) => s + it.w + GAP, 0);
        const d = DECOR[i % DECOR.length];
        const decor =
          width - rowW < 70
            ? ''
            : d.startsWith('stack')
              ? `<span class="decor stack ${d}" aria-hidden="true"><i></i><i></i><i></i></span>`
              : `<span class="decor" aria-hidden="true">${d}</span>`;
        return `<div class="shelf-row">${spines}${decor}</div><div class="plank"></div>`;
      })
      .join('');
    for (const it of items) if (!it.add) applyCover(inner.querySelector(`[data-book="${it.b.id}"]`), it.b);
  }

  // ---------------- cover stage ----------------
  function openStage(id, spineEl, { thenEdit = false } = {}) {
    if (stage) return;
    const b = getBook(id);
    const r = spineEl.getBoundingClientRect();
    const el = h(`<div class="stage" role="dialog" aria-modal="true" aria-label="${esc(t('shelf.cover'))}">
      <div class="stage-dim" data-a="close"></div>
      <div class="stage-book" data-a="open" title="${esc(t('shelf.tapOpen'))}">${bookHtml()}</div>
      <div class="stage-info">
        <h2 class="st-name"></h2>
        <div class="st-actions">
          <button class="btn ghost" data-a="edit">${icon('palette')} ${esc(t('shelf.editCover'))}</button>
          <button class="btn primary" data-a="open">${icon('book')} ${esc(t('shelf.open'))}</button>
        </div>
      </div>
      <button class="icon-btn st-close" data-a="close" aria-label="${esc(t('common.close'))}">${icon('close')}</button>
    </div>`);
    document.body.appendChild(el);
    const b3d = el.querySelector('.b3d');
    const holder = el.querySelector('.stage-book');
    const paint = () => {
      const bk = getBook(id);
      if (!bk) return closeStage(true);
      paintBook(b3d, bk);
      el.querySelector('.st-name').textContent = bk.name;
    };
    paint();

    // where the book sits on screen, and how big
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const s = Math.min(1, (vh - 300) / H, (vw - 70) / W);
    const cy = Math.max(70 + (H * s) / 2, Math.min(vh * 0.4, vh - 250 - (H * s) / 2));
    holder.style.top = cy + 'px';
    const dx = r.left + r.width / 2 - vw / 2;
    const dy = r.top + r.height / 2 - cy;
    const k = r.height / H;
    const pose = {
      start: `translate(${dx}px, ${dy}px) scale(${k}) rotateY(90deg) rotateX(0deg)`,
      lift: `translate(${dx}px, ${dy - 22}px) scale(${k * 1.1}) rotateY(90deg) rotateX(0deg)`,
      end: `translate(0px, 0px) scale(${s}) rotateY(16deg) rotateX(3deg)`,
    };
    stage = { el, b3d, id, spineEl, pose, s, paint, detached: false, watcher: closeWatcher(() => closeStage()) };
    spineEl.style.visibility = 'hidden';
    document.addEventListener('keydown', onKey);

    if (calm()) {
      b3d.style.transform = pose.end;
      el.classList.add('in', 'idle');
      if (thenEdit) openBookEditor(app, id);
      return;
    }
    b3d.style.transform = pose.start;
    requestAnimationFrame(() => el.classList.add('in'));
    const anim = b3d.animate([{ transform: pose.start }, { transform: pose.lift, offset: 0.28 }, { transform: pose.end }], {
      duration: 860,
      easing: 'cubic-bezier(.3,.7,.2,1)',
      fill: 'forwards',
    });
    anim.finished.then(() => {
      if (stage?.el !== el) return;
      b3d.style.transform = pose.end;
      anim.cancel();
      el.classList.add('idle');
      if (thenEdit) openBookEditor(app, id);
    });
  }

  async function closeStage(instant = false) {
    if (!stage) return;
    const { el, b3d, spineEl, pose, watcher } = stage;
    stage = null;
    watcher?.destroy();
    document.removeEventListener('keydown', onKey);
    el.classList.remove('in', 'idle');
    if (!instant && !calm() && document.body.contains(spineEl)) {
      const anim = b3d.animate([{ transform: pose.end }, { transform: pose.lift, offset: 0.7 }, { transform: pose.start }], {
        duration: 560,
        easing: 'cubic-bezier(.5,0,.3,1)',
        fill: 'forwards',
      });
      await anim.finished.catch(() => {});
    }
    spineEl.style.visibility = '';
    el.remove();
    if (!stage) draw(); // the cover may have changed while it was out
  }

  async function openBook() {
    if (!stage) return;
    const st = stage;
    const { el, b3d, s, id } = st;
    st.detached = true; // survives the route change, fades out over the calendar
    st.watcher?.destroy();
    document.removeEventListener('keydown', onKey);
    app.setBook(id);
    if (calm()) {
      el.remove();
      return app.go('#/');
    }
    const so = Math.min(s, (window.innerWidth - 28) / (2 * W));
    el.classList.remove('idle');
    el.classList.add('opening');
    b3d.style.transition = 'transform .8s cubic-bezier(.45,.05,.2,1)';
    b3d.style.transform = `translate(${(W * so) / 2}px, 0px) scale(${so}) rotateY(0deg) rotateX(0deg)`;
    await wait(820);
    b3d.style.transition = 'transform .5s cubic-bezier(.6,0,.4,1), opacity .45s .05s';
    b3d.style.transform = `translate(0px, 0px) scale(${so * 3.2}) rotateY(0deg) rotateX(0deg)`;
    el.classList.add('zoom');
    await wait(460);
    stage = null;
    app.go('#/');
    await wait(60);
    el.classList.add('gone');
    await wait(320);
    el.remove();
  }

  function onKey(e) {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) closeStage();
  }

  // ---------------- events ----------------
  view.addEventListener('click', async (e) => {
    const sp = e.target.closest('[data-book]');
    if (sp) return openStage(sp.dataset.book, sp);
    const ch = e.target.closest('[data-chapter]');
    if (ch) return app.go(`#/bab/${ch.dataset.chapter}`);
    if (e.target.closest('[data-act=letters]')) return app.go('#/surat');
    if (e.target.closest('[data-act=newChapter]')) {
      const c = await chapterSheet();
      if (!c) return;
      app.sync.soon();
      return app.go(`#/bab/${c.id}`);
    }
    if (e.target.closest('[data-act=new]')) {
      const res = await newBookSheet();
      if (!res) return;
      const b = res.kind === 'dream' ? await createBook({ name: res.name, kind: 'dream' }) : await createBook({ name: res.name, bg: getBook(app.bookId)?.bg });
      app.sync.soon();
      draw();
      const spine = inner.querySelector(`[data-book="${b.id}"]`);
      if (spine) openStage(b.id, spine, { thenEdit: true });
    }
  });
  const onStage = (e) => {
    if (!stage || !stage.el.contains(e.target)) return;
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'close') closeStage();
    if (a === 'open' && stage.el.classList.contains('idle')) openBook();
    if (a === 'edit') openBookEditor(app, stage.id);
  };
  document.addEventListener('click', onStage);

  const unsub = onStoreChange((d) => {
    if (d.list) drawExtra();
    if (!d.books && !d.entry) return;
    if (stage) stage.paint();
    else draw();
  });
  const onResize = debounce(() => !stage && draw(), 150);
  window.addEventListener('resize', onResize);

  draw();
  drawExtra();
  return {
    redraw: () => (stage ? stage.paint() : draw()),
    cleanup: () => {
      unsub();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('click', onStage);
      document.removeEventListener('keydown', onKey);
      stage?.watcher?.destroy();
      if (stage && !stage.detached) stage.el.remove();
      stage = null;
    },
  };
}

// name + kind (diary or dreams) of a new book; resolves { name, kind } or null
function newBookSheet() {
  return new Promise((resolve) => {
    let result = null;
    let kind = 'diary';
    const s = openSheet({
      title: t('book.new'),
      body: `<form class="stack">
        <div class="field"><span>${esc(t('book.kind'))}</span><div class="seg" data-kind>
          <button type="button" class="on" data-v="diary">${esc(t('book.kindDiary'))}</button><button type="button" data-v="dream">🌙 ${esc(t('book.kindDream'))}</button></div></div>
        <label class="field"><span>${esc(t('ce.name'))}</span>
        <input name="v" placeholder="${esc(t('shelf.namePh'))}" maxlength="40" autocomplete="off" required></label>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-a="no">${esc(t('common.cancel'))}</button>
        <button class="btn primary">${esc(t('shelf.create'))}</button></div></form>`,
      onClose: () => resolve(result),
    });
    const form = s.body.querySelector('form');
    const input = form.querySelector('input');
    setTimeout(() => input.focus(), 50);
    form.querySelector('[data-kind]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      kind = b.dataset.v;
      for (const x of form.querySelectorAll('[data-kind] button')) x.classList.toggle('on', x === b);
      // a dream book gets a name ready; anything typed stays
      if (kind === 'dream' && !input.value.trim()) input.value = t('book.dream');
      if (kind === 'diary' && input.value === t('book.dream')) input.value = '';
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (name) result = { name, kind };
      s.close();
    });
    form.querySelector('[data-a=no]').addEventListener('click', () => s.close());
  });
}

// the phone's back button closes the cover instead of leaving the screen
function closeWatcher(onClose) {
  if (!('CloseWatcher' in window)) return null;
  try {
    const w = new window.CloseWatcher();
    w.onclose = onClose;
    return w;
  } catch {
    return null;
  }
}

// ---------------- cover + book editor (also used from Atur) ----------------
export function openBookEditor(app, id, { showOpen = false } = {}) {
  const s = openSheet({ title: t('ce.title'), className: 'cover-sheet', body: '<div class="ce"></div>', onClose: saveTypedName });
  const box = s.body.querySelector('.ce');

  const save = async (patch) => {
    await updateBook(id, patch);
    app.sync.soon();
  };
  const saveName = debounce((name) => name.trim() && save({ name: name.trim() }), 400);
  function saveTypedName() {
    if (!saveName.pending()) return;
    saveName.cancel();
    const v = box.querySelector('[data-f=name]')?.value.trim();
    if (v) save({ name: v });
  }

  function paintPreview(override = {}) {
    const b = getBook(id);
    const pv = box.querySelector('.ce-cover');
    if (!b || !pv) return;
    const shown = { ...b, ...(override.name ? { name: override.name } : {}) };
    applyCover(pv, shown, override.color ? { color: override.color } : {});
    pv.innerHTML = coverFaceHtml(shown);
  }

  function paint() {
    const b = getBook(id);
    if (!b) return s.close();
    const c = coverOf(b);
    const custom = !BOOK_COLORS.includes(b.color);
    box.innerHTML = `
      <div class="ce-preview"><div class="ce-cover cface"></div></div>
      ${showOpen ? `<button class="btn primary wide" data-a="open">${icon('book')} ${esc(t('ce.openThis'))}</button>` : ''}
      <label class="field"><span>${esc(t('ce.name'))}</span><input data-f="name" maxlength="40" value="${esc(b.name)}" autocomplete="off"></label>
      <div class="field"><span>${esc(t('ce.color'))}</span><div class="colors">
        ${BOOK_COLORS.map((col) => `<button class="color ${b.color === col ? 'on' : ''}" style="--c:${col}" data-color="${col}" aria-label="${esc(t('ce.colorN', col))}"></button>`).join('')}
        <label class="color custom ${custom ? 'on' : ''}" style="--c:${b.color}" title="${esc(t('ce.otherColor'))}"><input type="color" value="${b.color}" data-f="color" aria-label="${esc(t('ce.otherColor'))}"></label>
      </div></div>
      <div class="field"><span>${esc(t('ce.pattern'))}</span><div class="patterns">
        ${COVER_PATTERNS.map((p) => `<button class="pat ${!c.photo && c.pattern === p.id ? 'on' : ''}" data-pattern="${p.id}"><span class="pat-sw"></span><small>${esc(p.name)}</small></button>`).join('')}
        <button class="pat ${c.photo ? 'on' : ''}" data-a="photo"><span class="pat-sw ${c.photo ? 'has-photo' : 'sw-photo'}">${c.photo ? '' : icon('image')}</span><small>${esc(c.photo ? t('ce.changePhoto') : t('bg.photo'))}</small></button>
      </div>
      ${c.photo ? `<button class="btn ghost wide" data-a="nophoto">${esc(t('ce.noPhoto'))}</button>` : ''}</div>
      <div class="field"><span>${esc(t('ce.sticker'))}</span><div class="stickers">
        ${STICKERS.map((st) => `<button class="stk ${c.sticker === st ? 'on' : ''}" data-sticker="${st}" aria-label="${st || esc(t('ce.noSticker'))}">${st || `<small>${esc(t('ce.none'))}</small>`}</button>`).join('')}
      </div></div>
      <div class="field"><span>${esc(t('ce.pageBg'))}</span><div class="swatches small">
        ${PRESETS.map((p) => `<button class="swatch ${b.bg?.type === 'preset' && b.bg.id === p.id ? 'on' : ''}" data-bg="${p.id}"><span class="sw paper-${p.id}"></span><small>${esc(p.name)}</small></button>`).join('')}
        <button class="swatch ${b.bg?.type === 'photo' ? 'on' : ''}" data-bg="photo"><span class="sw sw-photo">${icon('image')}</span><small>${esc(t('bg.photo'))}</small></button>
      </div></div>
      ${liveBooks().length > 1 ? `<button class="menu-item danger" data-a="delete">${icon('trash')}<span>${esc(t('ce.delete'))}</span></button>` : ''}`;
    paintPreview();
    for (const el of box.querySelectorAll('.pat[data-pattern]')) applyCover(el.querySelector('.pat-sw'), b, { pattern: el.dataset.pattern, photo: null });
    if (c.photo) applyCover(box.querySelector('.pat-sw.has-photo'), b);
  }

  box.addEventListener('input', (e) => {
    const f = e.target.dataset.f;
    if (f === 'name') {
      paintPreview({ name: e.target.value || ' ' });
      saveName(e.target.value);
    }
    if (f === 'color') {
      paintPreview({ color: e.target.value });
      e.target.closest('.color').style.setProperty('--c', e.target.value);
    }
  });
  box.addEventListener('change', async (e) => {
    if (e.target.dataset.f !== 'color') return;
    await save({ color: e.target.value });
    paint();
  });
  box.addEventListener('click', async (e) => {
    if (!e.target.closest('button, [data-a]')) return;
    const typed = box.querySelector('[data-f=name]')?.value.trim();
    if (typed && typed !== getBook(id)?.name) {
      saveName.cancel();
      await save({ name: typed });
    }
    const b = getBook(id);
    if (!b) return;
    const t = (sel) => e.target.closest(sel);
    if (t('[data-color]')) {
      await save({ color: t('[data-color]').dataset.color });
      return paint();
    }
    if (t('[data-pattern]')) {
      await save({ cover: { ...coverOf(b), pattern: t('[data-pattern]').dataset.pattern, photo: null } });
      return paint();
    }
    if (t('[data-sticker]')) {
      await save({ cover: { ...coverOf(b), sticker: t('[data-sticker]').dataset.sticker } });
      return paint();
    }
    const bgEl = t('[data-bg]');
    if (bgEl) {
      if (bgEl.dataset.bg === 'photo') {
        const f = await pickFile();
        if (!f) return;
        try {
          const { dataUrl } = await compressImage(f, { max: 1400, quality: 0.75 });
          await save({ bg: { type: 'photo', data: dataUrl, veil: 0.55 } });
        } catch (err) {
          return toast(err.message);
        }
      } else await save({ bg: { type: 'preset', id: bgEl.dataset.bg } });
      return paint();
    }
    const a = t('[data-a]')?.dataset.a;
    if (a === 'photo') {
      const f = await pickFile();
      if (!f) return;
      try {
        const { dataUrl } = await compressImage(f, { max: 900, quality: 0.78 });
        await save({ cover: { ...coverOf(b), photo: dataUrl } });
      } catch (err) {
        return toast(err.message);
      }
      return paint();
    }
    if (a === 'open') {
      app.setBook(id);
      s.close();
      return app.go('#/');
    }
    if (a === 'nophoto') {
      await save({ cover: { ...coverOf(b), photo: null } });
      return paint();
    }
    if (a === 'delete') {
      const n = entriesOfBook(id).length;
      const ok = await confirmSheet({
        title: t('ce.deleteQ', b.name),
        message: t('ce.deleteMsg', n),
        ok: t('ce.deleteOk'),
        danger: true,
      });
      if (!ok) return;
      await deleteBook(id);
      if (app.bookId === id) app.setBook(liveBooks()[0].id);
      app.sync.soon();
      s.close();
      toast(t('ce.deleted'));
    }
  });
  paint();
  return s;
}
