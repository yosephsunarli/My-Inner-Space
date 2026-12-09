// Search every page in every book, by words or #tag.
import { h, esc, debounce, formatShort } from '../util.js';
import { t } from '../i18n.js';
import { moodOf } from '../moods.js';
import { allEntries, getBook, liveBooks } from '../store.js';
import { icon } from '../ui.js';
import { inkFor } from '../cover.js';

const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function highlight(text, terms, max = 160) {
  const t = (text || '').replace(/\s+/g, ' ').trim();
  const nt = norm(t);
  let at = -1;
  for (const term of terms) {
    const i = nt.indexOf(term);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  let start = at > 50 ? at - 40 : 0;
  let piece = t.slice(start, start + max);
  let out = esc(piece);
  for (const term of terms) {
    if (!term) continue;
    // highlight on the normalised copy, map back by index (same length after NFD strip for Latin)
    const np = norm(piece);
    let idx = 0;
    const parts = [];
    let last = 0;
    while ((idx = np.indexOf(term, idx)) >= 0) {
      parts.push(esc(piece.slice(last, idx)), `<mark>${esc(piece.slice(idx, idx + term.length))}</mark>`);
      last = idx + term.length;
      idx = last;
    }
    if (parts.length) {
      parts.push(esc(piece.slice(last)));
      out = parts.join('');
      break; // one term highlighted is enough for a snippet
    }
  }
  return (start > 0 ? '…' : '') + out + (start + max < t.length ? '…' : '');
}

export function renderSearch(root, app, initialQuery = '') {
  const view = h(`<div class="view search-view">
    <h1 class="page-title">${esc(t('tab.search'))}</h1>
    <label class="search-box">${icon('search')}<input type="search" placeholder="${esc(t('search.ph'))}" aria-label="${esc(t('search.label'))}" enterkeyhint="search"></label>
    <div class="tag-cloud"></div>
    <div class="results" aria-live="polite"></div>
  </div>`);
  root.appendChild(view);
  const input = view.querySelector('input');
  const cloud = view.querySelector('.tag-cloud');
  const results = view.querySelector('.results');
  const multiBook = liveBooks().length > 1;

  function drawTags(activeTag) {
    const counts = new Map();
    for (const e of allEntries()) for (const t of e.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
    const tags = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 40);
    cloud.innerHTML = tags.length
      ? tags.map(([t, n]) => `<button class="tag ${activeTag === t ? 'on' : ''}" data-tag="${esc(t)}">#${esc(t)} <small>${n}</small></button>`).join('')
      : '';
  }

  function run() {
    const q = input.value.trim();
    const words = norm(q).split(/\s+/).filter(Boolean);
    const tagTerms = words.filter((w) => w.startsWith('#')).map((w) => w.slice(1));
    const textTerms = words.filter((w) => !w.startsWith('#'));
    drawTags(tagTerms.length === 1 && !textTerms.length ? tagTerms[0] : null);
    if (!words.length) {
      results.innerHTML = '';
      return;
    }
    const found = allEntries()
      .filter((e) => {
        if (tagTerms.length && !tagTerms.every((t) => (e.tags || []).some((x) => norm(x) === t))) return false;
        const hay = norm(`${e.title}\n${e.text}`);
        return textTerms.every((t) => hay.includes(t));
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    const terms = textTerms.length ? textTerms : tagTerms.map((t) => '#' + t);
    results.innerHTML = found.length
      ? `<p class="hint">${t('search.found', found.length)}</p>` +
        found
          .slice(0, 200)
          .map((e) => {
            const mood = moodOf(e.mood);
            const bk = getBook(e.bookId);
            return `<button class="result" data-book="${e.bookId}" data-date="${e.date}">
            <span class="r-top"><span>${esc(formatShort(e.date))}</span>${multiBook ? `<span class="r-book" style="--bc:${bk.color};--ct:${inkFor(bk.color)}">${esc(bk.name)}</span>` : ''}${mood ? `<span>${mood.emoji}</span>` : ''}</span>
            <span class="r-title">${highlight(e.title || t('common.untitled'), terms, 80)}</span>
            <span class="r-snip">${highlight(e.text, terms)}</span></button>`;
          })
          .join('')
      : `<p class="empty">${t('search.none', esc(q))}</p>`;
  }
  const runSoon = debounce(run, 150);

  input.addEventListener('input', runSoon);
  view.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tag]');
    if (t) {
      input.value = input.value.trim() === '#' + t.dataset.tag ? '' : '#' + t.dataset.tag;
      return run();
    }
    const r = e.target.closest('.result');
    if (r) {
      app.setBook(r.dataset.book);
      app.go(`#/tulis/${r.dataset.date}`);
    }
  });

  input.value = initialQuery;
  run();
  if (!initialQuery) setTimeout(() => input.focus({ preventScroll: true }), 60);
}
