// Life chapters ("Bab hidup"): a named stretch of life (Kuliah, Kerja di Jakarta, Jadi orang tua).
// A chapter has a month range and its own tag (#kuliah, made from its name when it is created); the
// pages carrying that tag, in any book, are the chapter; a page gets it in its own tag field, where
// chapter tags wear their chapter's colour. It also keeps its own short story and a few milestones.
import { h, esc, uid, todayStr, monthShort, formatShort, snippet, debounce, cleanTag } from '../util.js';
import { t, locale } from '../i18n.js';
import { listItems, getItem, saveItem, deleteItem, allEntries, getBody, getBook, onStoreChange, tagEntries } from '../store.js';
import { applyCover, coverFaceHtml, spineHtml, inkFor, coverChoicesHtml, paintCoverChoices } from '../cover.js';
import { BOOK_COLORS } from '../backgrounds.js';
import { compressImage, pickFile } from '../image.js';
import { moodOf } from '../moods.js';
import { icon, openSheet, confirmSheet, toast } from '../ui.js';

const K = 'chapters';
const thisMonth = () => todayStr().slice(0, 7);
const MS_MAX = 40;

// oldest first, like a life told in order
export const chapterList = () => listItems(K).sort((a, b) => a.start.localeCompare(b.start) || (a.end || '9999').localeCompare(b.end || '9999'));

// the cover helpers expect a book (the id gives the spine its height)
const asBook = (ch) => ({ id: ch.id, name: ch.title, color: ch.color || BOOK_COLORS[5], cover: ch.cover || { pattern: 'polos', photo: null, sticker: '' } });

const ym = (s) => {
  const [y, m] = s.split('-').map(Number);
  return { y, m0: m - 1 };
};
const monthLabel = (s) => {
  const { y, m0 } = ym(s);
  return `${monthShort(m0)} ${y}`;
};
export function rangeLabel(ch, short = false) {
  if (short) {
    const a = ch.start.slice(0, 4);
    const b = ch.end ? ch.end.slice(0, 4) : t('ch.now');
    return a === b ? a : `${a}–${b}`;
  }
  return `${monthLabel(ch.start)} – ${ch.end ? monthLabel(ch.end) : t('ch.now')}`;
}
function lengthLabel(ch) {
  const a = ym(ch.start);
  const b = ym(ch.end || thisMonth());
  const months = (b.y - a.y) * 12 + (b.m0 - a.m0) + 1;
  return t('ch.length', Math.floor(months / 12), months % 12);
}

export const inChapter = (ch, date) => date.slice(0, 7) >= ch.start && date.slice(0, 7) <= (ch.end || thisMonth());
const hasTag = (e, tag) => !!tag && (e.tags || []).includes(tag);
export const pagesOf = (ch) => allEntries().filter((e) => hasTag(e, ch.tag)).sort((a, b) => a.date.localeCompare(b.date));
// the chapter a tag belongs to, and the colours its tag chips wear
export const chapterOfTag = (tag) => listItems(K).find((ch) => ch.tag === tag) || null;
export const chapterChipStyle = (ch) => `--cc:${ch.color || BOOK_COLORS[5]};--ct:${inkFor(ch.color || BOOK_COLORS[5])}`;

// a chapter's own tag, from its name: "Kerja di Jakarta" → kerja-di-jakarta (another chapter has it → -2)
function newChapterTag(title) {
  const base = cleanTag(title) || 'bab';
  const taken = new Set(listItems(K).map((c) => c.tag));
  let tag = base;
  for (let i = 2; taken.has(tag); i++) tag = `${base.slice(0, 27)}-${i}`;
  return tag;
}

// chapters from before tags (v0.12) took every page in their months; they get their tag, and those
// pages get it too, so nothing leaves them. Runs at start and when chapters arrive from another device.
let tagging = null;
async function tagEachOldChapter() {
  for (const ch of chapterList()) {
    if (ch.tag) continue;
    const tag = newChapterTag(ch.title);
    await tagEntries(tag, { add: allEntries().filter((e) => inChapter(ch, e.date)).map((e) => e.id) });
    await saveItem(K, { id: ch.id, tag });
  }
}
export function tagOldChapters() {
  // one run at a time; cleared only after it is stored, so a later call starts a fresh run
  if (!tagging) tagging = tagEachOldChapter().finally(() => (tagging = null));
  return tagging;
}

// all image sources in a page's editor JSON
// every photo on a page: the photos pinned on it (what the photo button, paste and drop add) and,
// from older pages, pictures inside the text
// a page's pictures: a sketchbook page's drawing first, then the photos on it
export function photosOf(body) {
  const pinned = (body?.stickers || []).filter((x) => x?.v === 'photo' && x.src).map((x) => x.src);
  return [...(body?.drawing?.src ? [body.drawing.src] : []), ...pinned, ...imagesIn(body?.content)];
}
export const isDrawing = (body, src) => !!src && body?.drawing?.src === src;
export function imagesIn(content, out = []) {
  if (!content || typeof content !== 'object') return out;
  if (content.type === 'image' && content.attrs?.src) out.push(content.attrs.src);
  for (const c of content.content || []) imagesIn(c, out);
  return out;
}

// ---------------- the chapter shelf in the bookcase ----------------
// a chapter stands like a book: its name down the spine, the year it began on a library sticker
export const chapterBook = (ch) => asBook(ch);
export function chapterSpineHtml(ch, ht, w) {
  return `<button class="spine ch-spine" data-chapter="${ch.id}" style="height:${ht}px;width:${w}px" aria-label="${esc(ch.title)}, ${esc(rangeLabel(ch))}">${spineHtml(asBook(ch))}<span class="sp-year">${ch.start.slice(0, 4)}</span></button>`;
}
export function paintChapterCovers(root) {
  for (const el of root.querySelectorAll('.ch-spine[data-chapter]')) {
    const ch = getItem(K, el.dataset.chapter);
    if (ch) applyCover(el, asBook(ch));
  }
}

// ---------------- create / edit ----------------
// resolves the saved chapter, or null
export function chapterSheet(id = null) {
  return new Promise((resolve) => {
    const cur = id ? getItem(K, id) : null;
    const d = {
      title: cur?.title || '',
      start: cur?.start || thisMonth(),
      end: cur ? cur.end : null,
      color: cur?.color || BOOK_COLORS[(chapterList().length * 3 + 1) % BOOK_COLORS.length],
      cover: { pattern: 'polos', photo: null, sticker: '', ...(cur?.cover || {}) },
    };
    let result = null;
    const s = openSheet({ title: t(cur ? 'ch.edit' : 'ch.new'), className: 'cover-sheet', body: '<form class="ce ch-form"></form>', onClose: () => resolve(result) });
    const form = s.body.querySelector('form');

    function paintPreview() {
      const pv = form.querySelector('.ce-cover');
      const b = asBook({ ...d, title: form.querySelector('[name=title]')?.value.trim() || d.title || ' ' });
      applyCover(pv, b);
      pv.innerHTML = coverFaceHtml(b);
    }
    function paint() {
      const now = thisMonth();
      form.innerHTML = `
        <div class="ce-preview"><div class="ce-cover cface"></div></div>
        <label class="field"><span>${esc(t('ch.name'))}</span><input name="title" maxlength="40" value="${esc(d.title)}" placeholder="${esc(t('ch.namePh'))}" autocomplete="off" required></label>
        <div class="ch-dates">
          <label class="field"><span>${esc(t('ch.from'))}</span><input type="month" name="start" value="${d.start}" max="${now}" required></label>
          <label class="field"><span>${esc(t('ch.to'))}</span><input type="month" name="end" value="${d.end || ''}" max="${now}" ${d.end ? '' : 'disabled'}></label>
        </div>
        <label class="check"><input type="checkbox" name="ongoing" ${d.end ? '' : 'checked'}><span>${esc(t('ch.ongoing'))}</span></label>
        ${coverChoicesHtml(asBook(d))}
        ${cur ? `<button type="button" class="menu-item danger" data-a="delete">${icon('trash')}<span>${esc(t('ch.delete'))}</span></button>` : ''}
        <div class="ce-foot"><button class="btn primary wide">${esc(t(cur ? 'common.save' : 'ch.create'))}</button></div>`;
      paintPreview();
      paintCoverChoices(form, asBook(d));
    }
    const keepTyped = () => {
      const f = new FormData(form);
      d.title = (f.get('title') || '').toString();
      d.start = (f.get('start') || d.start).toString();
      if (!form.querySelector('[name=ongoing]').checked) d.end = (f.get('end') || d.end || d.start).toString();
    };

    form.addEventListener('input', (e) => {
      if (e.target.name === 'title') paintPreview();
      // any other colour: follow the picker live, redraw the choices when it closes
      if (e.target.dataset.f === 'color') {
        d.color = e.target.value;
        e.target.closest('.color').style.setProperty('--c', d.color);
        paintPreview();
      }
    });
    form.addEventListener('change', (e) => {
      if (e.target.dataset.f === 'color') {
        keepTyped();
        d.color = e.target.value;
        return paint();
      }
      if (e.target.name !== 'ongoing') return;
      const end = form.querySelector('[name=end]');
      end.disabled = e.target.checked;
      if (e.target.checked) {
        d.end = null;
        end.value = '';
      } else end.value = d.end || thisMonth();
    });
    form.addEventListener('click', async (e) => {
      const b = e.target.closest('button[type=button]');
      if (!b) return;
      keepTyped();
      if (b.dataset.color) d.color = b.dataset.color;
      if (b.dataset.pattern) d.cover = { ...d.cover, pattern: b.dataset.pattern, photo: null };
      if (b.dataset.sticker !== undefined) d.cover = { ...d.cover, sticker: b.dataset.sticker };
      const a = b.dataset.a;
      if (a === 'photo') {
        const f = await pickFile();
        if (!f) return;
        try {
          // chapters travel together in one small file, so their photos stay small
          const { dataUrl } = await compressImage(f, { max: 560, quality: 0.72 });
          d.cover = { ...d.cover, photo: dataUrl };
        } catch (err) {
          return toast(err.message);
        }
      }
      if (a === 'nophoto') d.cover = { ...d.cover, photo: null };
      if (a === 'delete') {
        const ok = await confirmSheet({ title: t('ch.deleteQ', cur.title), message: t('ch.deleteMsg'), ok: t('ch.deleteOk'), danger: true });
        if (!ok) return;
        await deleteItem(K, cur.id);
        result = { deleted: true };
        return s.close();
      }
      paint();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      keepTyped();
      const title = d.title.trim();
      if (!title) return;
      if (d.end && d.end < d.start) return toast(t('ch.badRange'));
      result = await saveItem(K, { ...(cur ? { id: cur.id } : { story: '', milestones: [], tag: newChapterTag(title) }), title, start: d.start, end: d.end, color: d.color, cover: d.cover });
      s.close();
    });
    // no focus on the name: on a phone the keyboard would cover the cover choices (same as a new book)
    paint();
  });
}

// ---------------- milestone ----------------
function milestoneSheet(ch, ms = null) {
  return new Promise((resolve) => {
    let result = null;
    const s = openSheet({
      title: t(ms ? 'ms.edit' : 'ms.add'),
      body: `<form class="stack">
        <label class="field"><span>${esc(t('ms.when'))}</span><input type="date" name="date" value="${ms?.date || (ch.end ? ch.start + '-01' : todayStr())}" max="${todayStr()}" required></label>
        <label class="field"><span>${esc(t('ms.what'))}</span><input name="text" maxlength="80" value="${esc(ms?.text || '')}" placeholder="${esc(t('ms.ph'))}" autocomplete="off" required></label>
        <div class="sheet-actions">${ms ? `<button type="button" class="btn ghost" data-a="del">${icon('trash')} ${esc(t('common.delete'))}</button>` : ''}<button class="btn primary">${esc(t('common.save'))}</button></div></form>`,
      onClose: () => resolve(result),
    });
    const form = s.body.querySelector('form');
    if (!ms) setTimeout(() => form.querySelector('[name=text]').focus(), 50);
    form.querySelector('[data-a=del]')?.addEventListener('click', () => {
      result = { del: true };
      s.close();
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const date = form.date.value;
      const text = form.text.value.trim();
      if (!date || !text) return;
      result = { date, text };
      s.close();
    });
  });
}

// ---------------- the chapter page ----------------
export function renderChapter(root, app, id) {
  const view = h('<div class="view chapter-view"></div>');
  root.appendChild(view);
  let alive = true;
  let shown = 40; // pages listed before "more"
  let photoRun = 0;
  let pendingDraw = false;

  const saveStory = debounce((text) => {
    const ch = getItem(K, id);
    if (ch && (ch.story || '') !== text) saveItem(K, { id, story: text });
  }, 600);

  function draw() {
    const ch = getItem(K, id);
    if (!ch) {
      view.innerHTML = `<div class="ch-top"><button class="icon-btn" data-act="back" aria-label="${esc(t('common.back'))}">${icon('back')}</button></div><p class="empty">${esc(t('ch.gone'))}</p>`;
      return;
    }
    const pages = pagesOf(ch);
    const words = pages.reduce((s, e) => s + (e.words || 0), 0);
    const moods = new Map();
    for (const e of pages) if (moodOf(e.mood)) moods.set(e.mood, (moods.get(e.mood) || 0) + 1);
    const top = [...moods.entries()].sort((a, b) => b[1] - a[1])[0];
    const ms = [...(ch.milestones || [])].sort((a, b) => a.date.localeCompare(b.date));
    const multiBook = new Set(pages.map((e) => e.bookId)).size > 1;
    const list = [...pages].reverse().slice(0, shown);

    view.innerHTML = `
      <div class="ch-top">
        <button class="icon-btn" data-act="back" aria-label="${esc(t('common.back'))}">${icon('back')}</button>
        <span class="ch-kicker">${esc(t('ch.title'))}</span>
        <button class="icon-btn" data-act="edit" aria-label="${esc(t('ch.edit'))}">${icon('palette')}</button>
      </div>
      <div class="ch-hero">
        <div class="ch-hero-cover cface"></div>
        <div class="ch-hero-info">
          <h1 class="ch-name">${esc(ch.title)}</h1>
          <div class="ch-when">${esc(rangeLabel(ch))}</div>
          <div class="ch-len">${esc(lengthLabel(ch))}</div>
          ${ch.tag ? `<div class="ch-hashtag"><span class="tag is-ch" style="${chapterChipStyle(ch)}">${icon('layers')}#${esc(ch.tag)}</span></div>` : ''}
        </div>
      </div>
      <div class="tiles">
        <div class="tile"><small>${t('stats.notes')}</small><b>${pages.length.toLocaleString(locale())}</b></div>
        <div class="tile"><small>${t('stats.words')}</small><b>${words.toLocaleString(locale())}</b></div>
      </div>
      ${top ? `<p class="ch-mood">${moodOf(top[0]).emoji} ${esc(t('ch.topMood', moodOf(top[0]).label))}</p>` : ''}

      <section class="card">
        <h2 class="card-title">${icon('pen')} ${esc(t('ch.story'))}</h2>
        <textarea class="ch-story" rows="4" maxlength="4000" placeholder="${esc(t('ch.storyPh'))}">${esc(ch.story || '')}</textarea>
      </section>

      <section class="card">
        <h2 class="card-title">${icon('flag')} ${esc(t('ms.title'))}
          ${ms.length && ms.length < MS_MAX ? `<button class="icon-btn ms-add" data-act="ms-add" aria-label="${esc(t('ms.add'))}">${icon('plus')}</button>` : ''}</h2>
        ${
          ms.length
            ? `<ol class="ms-list">${ms
                .map((x) => `<li><button class="ms-item" data-ms="${x.id}"><span class="ms-date">${esc(formatShort(x.date))}</span><span class="ms-text">${esc(x.text)}</span></button></li>`)
                .join('')}</ol>`
            : `<button class="btn ghost wide" data-act="ms-add">${icon('plus')} ${esc(t('ms.add'))}</button>`
        }
      </section>

      <section class="block ch-photos-block" hidden>
        <h3 class="block-title">${icon('image')} ${esc(t('ch.photos'))}</h3>
        <div class="ch-photos"></div>
      </section>

      ${
        pages.length
          ? `<section class="block">
        <h3 class="block-title">${icon('book')} ${esc(t('ch.pages', pages.length))}</h3>
        ${list
          .map((e) => {
            const mood = moodOf(e.mood);
            const bk = getBook(e.bookId);
            return `<button class="result" data-book="${e.bookId}" data-date="${e.date}">
            <span class="r-top"><span>${esc(formatShort(e.date))}</span>${multiBook ? `<span class="r-book" style="--bc:${bk.color};--ct:${inkFor(bk.color)}">${esc(bk.name)}</span>` : ''}${mood ? `<span>${mood.emoji}</span>` : ''}${e.fav ? icon('star', 'r-fav') : ''}</span>
            <span class="r-title">${esc(e.title || t('common.untitled'))}</span>
            <span class="r-snip">${esc(snippet(e.text, 110))}</span></button>`;
          })
          .join('')}
        ${pages.length > shown ? `<button class="btn ghost wide" data-act="more">${esc(t('ch.more'))}</button>` : ''}
      </section>`
          : ''
      }`;
    const cv = view.querySelector('.ch-hero-cover');
    applyCover(cv, asBook(ch));
    cv.innerHTML = coverFaceHtml(asBook(ch));
    loadPhotos(pages);
  }

  // photos from the chapter's pages, newest first, loaded a page at a time
  async function loadPhotos(pages) {
    const run = ++photoRun;
    const box = view.querySelector('.ch-photos');
    const block = view.querySelector('.ch-photos-block');
    let n = 0;
    for (const e of [...pages].reverse()) {
      if (!e.hasImage) continue;
      const body = await getBody(e.id);
      if (!alive || run !== photoRun) return;
      for (const src of photosOf(body)) {
        const b = h(`<button class="ch-photo ${isDrawing(body, src) ? 'is-drawing' : ''}" data-book="${e.bookId}" data-date="${e.date}" aria-label="${esc(formatShort(e.date))}"><img alt="" loading="lazy"></button>`);
        b.querySelector('img').src = src;
        box.appendChild(b);
        block.hidden = false;
        if (++n >= 24) return;
      }
    }
  }

  const flushStory = () => {
    const ta = view.querySelector('.ch-story');
    if (ta) saveStory.flush(ta.value);
  };

  function safeDraw() {
    // never redraw under the user's fingers while they write the story
    if (document.activeElement?.classList.contains('ch-story')) {
      pendingDraw = true;
      return;
    }
    pendingDraw = false;
    draw();
  }

  view.addEventListener('input', (e) => {
    if (e.target.classList.contains('ch-story')) saveStory(e.target.value);
  });
  view.addEventListener('focusout', (e) => {
    if (!e.target.classList.contains('ch-story')) return;
    flushStory();
    if (pendingDraw) setTimeout(safeDraw, 0);
  });
  view.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'back') return app.back();
    if (act === 'edit') {
      const r = await chapterSheet(id);
      if (r) app.sync.soon();
      if (r?.deleted) {
        toast(t('ch.deleted'));
        return app.back();
      }
      return safeDraw();
    }
    if (act === 'more') {
      shown += 80;
      return draw();
    }
    const ch = getItem(K, id);
    if (!ch) return;
    const msEl = e.target.closest('[data-ms]');
    if (act === 'ms-add' || msEl) {
      const cur = msEl ? (ch.milestones || []).find((x) => x.id === msEl.dataset.ms) : null;
      const r = await milestoneSheet(ch, cur);
      if (!r) return;
      const fresh = getItem(K, id);
      let next = (fresh.milestones || []).filter((x) => x.id !== cur?.id);
      if (!r.del) next = [...next, { id: cur?.id || uid(), date: r.date, text: r.text }];
      await saveItem(K, { id, milestones: next.slice(0, MS_MAX) });
      app.sync.soon();
      return safeDraw();
    }
    const page = e.target.closest('[data-date][data-book]');
    if (page) {
      flushStory();
      app.setBook(page.dataset.book);
      app.go(`#/tulis/${page.dataset.date}`);
    }
  });

  const unsub = onStoreChange((d) => {
    if (d.list === K && !d.remote) {
      app.sync.soon();
      return;
    }
    if (d.entry || d.books || d.list === K || d.list === '*') safeDraw();
  });

  draw();
  return () => {
    alive = false;
    unsub();
    flushStory();
  };
}
