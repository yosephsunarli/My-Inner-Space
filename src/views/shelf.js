// Bookshelf: diary books stand on wooden shelves. Tap one: it slides out, turns to show its
// cover, and "Buka buku" swings the cover open into that book's calendar.
import { h, esc, debounce, formatShort } from '../util.js';
import { t } from '../i18n.js';
import { liveBooks, getBook, getBook as getStoredBook, createBook, updateBook, deleteBook, entriesOfBook, onStoreChange, newBookLook, getItem } from '../store.js';
import { applyCover, coverFaceHtml, spineHtml, spineHeight, coverOf, coverChoicesHtml, paintCoverChoices } from '../cover.js';
import { PRESETS, applyBg } from '../backgrounds.js';
import { compressImage, pickFile } from '../image.js';
import { icon, openSheet, confirmSheet, toast, closeWatcher, calm } from '../ui.js';
import { chapterList, chapterBook, chapterSpineHtml, paintChapterCovers, chapterSheet } from './chapter.js';
import { letterShelfHtml } from './letters.js';
import { decoPanel } from './shelfdeco.js';
import { shelfLook, applyWood, chosenOrnaments, readyOrnament, fitOrnaments, ornamentHtml, ornamentWidth, isHanging } from '../shelflook.js';

const W = 220; // 3D book size in px
const H = 300;
const D = 64;
const GAP = 3;
const K_MIN = 0.7; // how small the books may get so the bookcase fits on a short screen
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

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
    <div class="shelf-head"><h1 class="page-title">${esc(t('shelf.title'))}</h1>
      <button class="btn ghost deco-btn" data-act="deco">${icon('brush')} ${esc(t('deco.btn'))}</button></div>
    <div class="bookcase"><div class="bookcase-inner"></div></div>
  </div>`);
  root.appendChild(view);
  const inner = view.querySelector('.bookcase-inner');
  let stage = null; // the open "look at the cover" overlay
  let deco = null; // the open "decorate" panel
  let shelves = {}; // what stands on each shelf now: { b0: { items, cap } }, for the panel

  // fills shelves left to right; a new shelf starts when the next spine does not fit. roomFor(i) is
  // the width the books get on shelf i (what the user put there keeps its place)
  function pack(items, roomFor) {
    const rows = [[]];
    let used = 0;
    for (const it of items) {
      if (used + it.w > roomFor(rows.length - 1) && rows[rows.length - 1].length) {
        rows.push([]);
        used = 0;
      }
      rows[rows.length - 1].push(it);
      used += it.w + GAP;
    }
    return rows;
  }

  // On a short screen the books and shelves get smaller (k, not below K_MIN) so the whole bookcase
  // fits without scrolling; if it cannot fit even then, it stays full size and the page scrolls.
  const bookcase = view.querySelector('.bookcase');
  const room = () => {
    const main = view.parentElement;
    const padB = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
    return window.innerHeight - (bookcase.getBoundingClientRect().top + window.scrollY) - padB;
  };
  let fitFor = null; // the room the bookcase was last fitted into
  function draw() {
    const space = room();
    fitFor = Math.round(space);
    build(1);
    let need = bookcase.offsetHeight;
    if (need <= space) return;
    let k = 1;
    // what grows with k is each shelf's height above its top gap; the rest (planks, gaps, frame) stays
    const gap = parseFloat(getComputedStyle(inner.querySelector('.shelf-row')).paddingTop) || 0;
    for (let i = 0; i < 3 && need > space; i++) {
      const grows = [...inner.querySelectorAll('.shelf-row')].reduce((n, row) => n + row.offsetHeight - gap, 0);
      const next = Math.floor(((k * (space - (need - grows))) / grows) * 1000) / 1000;
      if (!(next >= K_MIN)) {
        if (k < 1) build(1);
        return;
      }
      k = Math.min(k - 0.001, next);
      build(k);
      need = bookcase.offsetHeight;
    }
  }
  function build(k) {
    const look = shelfLook();
    applyWood(bookcase, look);
    bookcase.style.setProperty('--k', k);
    const width = Math.max(240, inner.clientWidth - 16);
    // ornaments may take half a shelf; next to the letters, what their pile and note leave
    const capOf = (row) => (row === 'lt' ? Math.max(ornamentWidth('foto', k), width - 200) : width / 2);
    const picked = (row) => {
      const list = chosenOrnaments(look, row);
      return list && fitOrnaments(list, capOf(row), k);
    };
    const widthOf = (list) => list.reduce((n, x) => n + ornamentWidth(x, k), 0);
    const roomFor = (kind) => (i) => width - widthOf(picked(kind + i) || []);
    shelves = {};
    // shorter books are a little thinner too (not as much, so their names still fit)
    const size = (b, min, max) => {
      const full = spineHeight(b, min, max);
      return { ht: Math.round(full * k), w: Math.round(((D * full) / H) * Math.sqrt(k)) };
    };
    const addSlot = (act, aria, label) => ({
      w: 34,
      html: `<button class="spine add" data-act="${act}" style="height:${Math.round(150 * k)}px;width:34px" aria-label="${esc(aria)}">${icon('plus')}<span class="sp-name">${esc(label)}</span></button>`,
    });
    const books = liveBooks().map((b) => {
      const { ht, w } = size(b);
      const cur = b.id === app.bookId;
      return {
        w,
        html: `<button class="spine ${cur ? 'current' : ''}" data-book="${b.id}" style="height:${ht}px;width:${w}px" aria-label="${esc(b.name)}, ${esc(bookMeta(b))}">${spineHtml(b)}${cur ? '<i class="ribbon"></i>' : ''}</button>`,
      };
    });
    books.push(addSlot('new', t('shelf.newAria'), t('book.new')));
    const chapters = chapterList().map((ch) => {
      // a little taller than books: the year sticker takes the foot of the spine
      const { ht, w } = size(chapterBook(ch), 150, 172);
      return { w, html: chapterSpineHtml(ch, ht, w) };
    });
    chapters.push(addSlot('newChapter', t('ch.new'), t('ch.new')));

    // the books' shelves, then the life chapters' and the letters' shelves, each of those with a brass tag
    // a shelf the user never touched has its ready-made ornament, if there is room
    const ornaments = (row, free) => {
      const ready = readyOrnament(row);
      const items = picked(row) || (ready && ornamentWidth(ready, k) + 6 <= free ? [ready] : []);
      shelves[row] = { items, cap: capOf(row), k };
      const standing = items.filter((x) => !isHanging(x));
      return {
        hanging: items.filter(isHanging).map((x) => ornamentHtml(x, look)).join(''), // behind the books
        standing: standing.length ? `<button class="decor" data-act="deco" aria-label="${esc(t('deco.title'))}">${standing.map((x) => ornamentHtml(x, look, k)).join('')}</button>` : '',
      };
    };
    const shelf = (row, key, cls = '') => {
      const o = ornaments(key, width - row.reduce((n, it) => n + it.w + GAP, 0));
      return `<div class="shelf-row ${cls}" data-row="${key}">${o.hanging}${row.map((it) => it.html).join('')}${o.standing}</div>`;
    };
    const plank = (ic, key) => `<div class="plank">${key ? `<span class="plank-tag">${icon(ic)}${esc(t(key))}</span>` : ''}</div>`;
    const bookRows = pack(books, roomFor('b'));
    const chRows = pack(chapters, roomFor('c'));
    const lastCh = chRows.length - 1;
    inner.innerHTML =
      bookRows.map((row, i) => shelf(row, 'b' + i) + plank()).join('') +
      chRows.map((row, i) => shelf(row, 'c' + i, 'ch-shelf') + (i === lastCh ? plank('layers', 'ch.title') : plank())).join('') +
      shelf([{ w: 200, html: letterShelfHtml() }], 'lt', 'lt-shelf') + plank('mail', 'lt.title');
    for (const b of liveBooks()) applyCover(inner.querySelector(`[data-book="${b.id}"]`), b);
    paintChapterCovers(inner);
    deco?.sync();
  }

  // ---------------- cover stage ----------------
  // a book or a life chapter comes off the shelf the same way; a chapter opens into its own page
  const lookOf = (kind, id) => {
    if (kind !== 'chapter') return getBook(id);
    const ch = getItem('chapters', id);
    return ch && { ...chapterBook(ch), bg: getBook(app.bookId)?.bg };
  };
  function openStage(id, spineEl, { thenEdit = false, kind = 'book' } = {}) {
    if (stage) return;
    const r = spineEl.getBoundingClientRect();
    const el = h(`<div class="stage" role="dialog" aria-modal="true" aria-label="${esc(t('shelf.cover'))}">
      <div class="stage-dim" data-a="close"></div>
      <div class="stage-book" data-a="open" title="${esc(t('shelf.tapOpen'))}">${bookHtml()}</div>
      <div class="stage-info">
        <h2 class="st-name"></h2>
        <div class="st-actions">
          <button class="btn ghost" data-a="edit">${icon('palette')} ${esc(t('shelf.editCover'))}</button>
          <button class="btn primary" data-a="open">${icon('book')} ${esc(t(kind === 'chapter' ? 'ch.open' : 'shelf.open'))}</button>
        </div>
      </div>
      <button class="icon-btn st-close" data-a="close" aria-label="${esc(t('common.close'))}">${icon('close')}</button>
    </div>`);
    document.body.appendChild(el);
    const b3d = el.querySelector('.b3d');
    const holder = el.querySelector('.stage-book');
    const paint = () => {
      const bk = lookOf(kind, id);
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
    stage = { el, b3d, id, kind, spineEl, pose, s, paint, detached: false, watcher: closeWatcher(() => closeStage()) };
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
    const { el, b3d, s, id, kind } = st;
    st.detached = true; // survives the route change, fades out over the calendar (or the chapter)
    st.watcher?.destroy();
    document.removeEventListener('keydown', onKey);
    const to = kind === 'chapter' ? `#/bab/${id}` : '#/';
    if (kind !== 'chapter') app.setBook(id);
    if (calm()) {
      el.remove();
      return app.go(to);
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
    app.go(to);
    await wait(60);
    el.classList.add('gone');
    await wait(320);
    el.remove();
  }

  function onKey(e) {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) closeStage();
  }

  // ---------------- the letters: the top envelope flies out of the pile and opens ----------------
  let flying = null;
  async function openLetters(pile) {
    if (flying || stage) return;
    const env = pile.querySelector('.env:last-of-type');
    if (calm() || !env) return app.go('#/surat');
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.round(Math.min(280, vw * 0.7));
    const ht = Math.round(w / 1.52);
    const cy = Math.round(vh * 0.46);
    const r = env.getBoundingClientRect();
    const tilt = parseFloat(/rotate\((-?[\d.]+)deg\)/.exec(env.style.transform)?.[1]) || 0;
    const k = env.offsetWidth / w;
    const dx = r.left + r.width / 2 - vw / 2;
    const dy = r.top + r.height / 2 - cy;
    const el = h(`<div class="stage lt-stage" aria-hidden="true"><div class="stage-dim"></div>
      <div class="lf" style="left:${(vw - w) / 2}px;top:${cy - ht / 2}px;width:${w}px;height:${ht}px">
        <i class="lf-back"></i><span class="lf-paper"><i></i><i></i><i></i><i></i><i></i></span><i class="lf-front"></i><i class="lf-flap"></i>${env.classList.contains('blank') ? '' : '<i class="lf-seal"></i>'}
      </div></div>`);
    document.body.appendChild(el);
    const fly = el.querySelector('.lf');
    const me = (flying = { el, gone: false });
    const live = () => flying === me && !me.gone;
    env.style.visibility = 'hidden';
    const finish = async () => {
      if (!live()) return;
      me.gone = true; // outlives the shelf: it fades out over the letters page
      app.go('#/surat');
      await wait(60);
      el.classList.add('gone');
      await wait(340);
      el.remove();
      if (flying === me) flying = null;
    };
    el.addEventListener('click', finish); // a tap skips the rest
    requestAnimationFrame(() => el.classList.add('in'));
    const start = `translate(${dx}px, ${dy}px) scale(${k}) rotate(${tilt}deg)`;
    const lift = `translate(${dx}px, ${dy - 24}px) scale(${k * 1.15}) rotate(${tilt}deg)`;
    const anim = fly.animate([{ transform: start }, { transform: lift, offset: 0.25 }, { transform: 'none' }], {
      duration: 580,
      easing: 'cubic-bezier(.3,.7,.2,1)',
      fill: 'forwards',
    });
    await anim.finished.catch(() => {});
    if (!live()) return;
    el.classList.add('open'); // the seal pops, the flap opens, the letter slides out
    await wait(1150);
    if (!live()) return;
    el.classList.add('zoom');
    await wait(340);
    finish();
  }

  // ---------------- decorating: the panel at the bottom, the bookcase live above it ----------------
  function openDeco(row) {
    deco = decoPanel({
      app,
      view,
      row,
      shelf: (key) => shelves[key],
      rowEl: (key) => inner.querySelector(`[data-row="${key}"]`),
      onClose: () => (deco = null),
    });
  }

  // ---------------- events ----------------
  view.addEventListener('click', async (e) => {
    const row = e.target.closest('.shelf-row')?.dataset.row;
    if (deco) return row && deco.select(row); // decorating: a tap picks the shelf, the books stay shut
    if (e.target.closest('[data-act=deco]')) return openDeco(row);
    const sp = e.target.closest('[data-book]');
    if (sp) return openStage(sp.dataset.book, sp);
    const ch = e.target.closest('[data-chapter]');
    if (ch) return openStage(ch.dataset.chapter, ch, { kind: 'chapter' });
    const pile = e.target.closest('[data-act=letters]');
    if (pile) return openLetters(pile);
    if (e.target.closest('[data-act=newChapter]')) {
      const c = await chapterSheet();
      if (!c) return;
      app.sync.soon();
      draw();
      const spine = inner.querySelector(`[data-chapter="${c.id}"]`);
      return spine ? openStage(c.id, spine, { kind: 'chapter' }) : app.go(`#/bab/${c.id}`);
    }
    if (e.target.closest('[data-act=new]')) {
      const b = await newBookEditor(app);
      if (!b) return;
      draw();
      const spine = inner.querySelector(`[data-book="${b.id}"]`);
      if (spine) openStage(b.id, spine);
    }
  });
  const onStage = (e) => {
    if (!stage || !stage.el.contains(e.target)) return;
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'close') closeStage();
    if (a === 'open' && stage.el.classList.contains('idle')) openBook();
    if (a === 'edit') stage.kind === 'chapter' ? editChapter(stage.id) : openBookEditor(app, stage.id);
  };
  async function editChapter(id) {
    const r = await chapterSheet(id);
    if (!r) return;
    app.sync.soon();
    if (r.deleted) toast(t('ch.deleted')); // the stage closes itself when the chapter is gone
  }
  document.addEventListener('click', onStage);

  const unsub = onStoreChange((d) => {
    if (!d.books && !d.entry && !d.list) return;
    if (stage) stage.paint();
    else draw();
  });
  const onResize = debounce(() => !stage && draw(), 150);
  window.addEventListener('resize', onResize);
  // the room is only right once the screen is up (its own bottom space, the install bar), and changes
  // when something above the bookcase comes or goes: fit again then
  let refit = 0;
  const frame = new ResizeObserver(() => {
    cancelAnimationFrame(refit);
    refit = requestAnimationFrame(() => {
      if (!stage && view.isConnected && Math.round(room()) !== fitFor) draw();
    });
  });
  frame.observe(document.body);
  if (view.parentElement) frame.observe(view.parentElement, { box: 'border-box' });

  build(1);
  requestAnimationFrame(() => !stage && view.isConnected && draw()); // before the first paint
  return {
    redraw: () => (stage ? stage.paint() : draw()),
    cleanup: () => {
      unsub();
      frame.disconnect();
      cancelAnimationFrame(refit);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('click', onStage);
      document.removeEventListener('keydown', onKey);
      deco?.close(true);
      stage?.watcher?.destroy();
      if (stage && !stage.detached) stage.el.remove();
      stage = null;
      if (flying && !flying.gone) flying.el.remove();
      flying = null;
    },
  };
}

// ---------------- cover + book editor (also used from Atur) ----------------
const KINDS = [
  ['diary', '', 'book.kindDiary'],
  ['dream', '🌙', 'book.kindDream'],
  ['sketch', '🎨', 'book.kindSketch'],
];
// a new book: kind (diary or dreams), name and cover in one sheet; resolves the new book or null
export function newBookEditor(app) {
  return new Promise((resolve) => {
    const kind = 'diary';
    const draft = { id: 'new', kind, name: '', ...newBookLook(kind, { bg: getBook(app.bookId)?.bg }) };
    openBookEditor(app, null, { draft, onDone: resolve });
  });
}

export function openBookEditor(app, id, { showOpen = false, draft = null, onDone } = {}) {
  const isNew = !!draft;
  let created = null;
  const s = openSheet({
    title: t(isNew ? 'book.new' : 'ce.title'),
    className: 'cover-sheet',
    body: '<div class="ce"></div>',
    onClose: () => {
      if (!isNew) saveTypedName();
      onDone?.(created);
    },
  });
  const box = s.body.querySelector('.ce');
  const getBook = (x) => (isNew ? draft : getStoredBook(x));

  const save = async (patch) => {
    if (isNew) return void Object.assign(draft, patch);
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
    box.innerHTML = `
      <div class="ce-preview"><div class="ce-cover cface"></div></div>
      ${
        isNew
          ? `<div class="field"><span>${esc(t('book.kind'))}</span><div class="seg" data-kind>
        ${KINDS.map(([k, e, key]) => `<button class="${(b.kind || 'diary') === k ? 'on' : ''}" data-kind-v="${k}">${e ? `${e} ` : ''}${esc(t(key))}</button>`).join('')}</div></div>`
          : ''
      }
      ${showOpen ? `<button class="btn primary wide" data-a="open">${icon('book')} ${esc(t('ce.openThis'))}</button>` : ''}
      <label class="field"><span>${esc(t('ce.name'))}</span><input data-f="name" maxlength="40" value="${esc(b.name)}" autocomplete="off" ${isNew ? `placeholder="${esc(t('shelf.namePh'))}" required` : ''}></label>
      ${coverChoicesHtml(b)}
      <div class="field"><span>${esc(t('ce.pageBg'))}</span><div class="swatches small">
        ${PRESETS.map((p) => `<button class="swatch ${b.bg?.type === 'preset' && b.bg.id === p.id ? 'on' : ''}" data-bg="${p.id}"><span class="sw paper-${p.id}"></span><small>${esc(p.name)}</small></button>`).join('')}
        <button class="swatch ${b.bg?.type === 'photo' ? 'on' : ''}" data-bg="photo"><span class="sw sw-photo">${icon('image')}</span><small>${esc(t('bg.photo'))}</small></button>
      </div></div>
      ${isNew ? `<div class="ce-foot"><button class="btn primary wide ce-create" data-a="create">${esc(t('shelf.create'))}</button></div>` : ''}
      ${!isNew && liveBooks().length > 1 ? `<button class="menu-item danger" data-a="delete">${icon('trash')}<span>${esc(t('ce.delete'))}</span></button>` : ''}`;
    paintPreview();
    paintCoverChoices(box, b);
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
    const a0 = e.target.closest('[data-a]')?.dataset.a;
    const at = (sel) => e.target.closest(sel);
    const kv = at('[data-kind-v]')?.dataset.kindV;
    if (isNew && kv && kv !== (draft.kind || 'diary')) {
      // the other kind's look; a dream book or a sketchbook gets its name ready, anything typed stays
      const ready = { dream: t('book.dream'), sketch: t('book.sketch') };
      const name = Object.values(ready).includes(draft.name) ? '' : draft.name;
      Object.assign(draft, { kind: kv, ...newBookLook(kv, { bg: getStoredBook(app.bookId)?.bg }), name: name || ready[kv] || '' });
      return paint();
    }
    if (a0 === 'create') {
      const input = box.querySelector('[data-f=name]');
      const name = input.value.trim();
      if (!name) {
        input.focus();
        return input.reportValidity();
      }
      created = await createBook({ name, kind: draft.kind === 'diary' ? undefined : draft.kind, color: draft.color, cover: draft.cover, bg: draft.bg });
      app.sync.soon();
      return s.close();
    }
    if (at('[data-color]')) {
      await save({ color: at('[data-color]').dataset.color });
      return paint();
    }
    if (at('[data-pattern]')) {
      await save({ cover: { ...coverOf(b), pattern: at('[data-pattern]').dataset.pattern, photo: null } });
      return paint();
    }
    if (at('[data-sticker]')) {
      await save({ cover: { ...coverOf(b), sticker: at('[data-sticker]').dataset.sticker } });
      return paint();
    }
    const bgEl = at('[data-bg]');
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
    const a = at('[data-a]')?.dataset.a;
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
