// Search every page in every book, by words, #tag or @person; filter to favourites or to one person
// (that person's card shows how often you wrote about them and your mood on those pages).
import { h, esc, debounce, formatShort, parseDate, monthShort, personKey, cleanPerson, peopleIndex, peopleRanked } from '../util.js';
import { t } from '../i18n.js';
import { moodOf } from '../moods.js';
import { allEntries, getBook, liveBooks, renamePerson } from '../store.js';
import { icon, avatar, personChip, promptSheet, toast } from '../ui.js';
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

// "@tante ani" and "@tanteani" both find Tante Ani
const compact = (s) => s.replace(/[\s'’.-]+/g, '');

export function renderSearch(root, app, initialQuery = '', { person = null, fav = false } = {}) {
  const sel = { person: person || null, fav: !!fav };
  const view = h(`<div class="view search-view">
    <h1 class="page-title">${esc(t('tab.search'))}</h1>
    <label class="search-box">${icon('search')}<input type="search" placeholder="${esc(t('search.ph'))}" aria-label="${esc(t('search.label'))}" enterkeyhint="search"></label>
    <div class="filter-chips" role="group" aria-label="${esc(t('ppl.label'))}"></div>
    <div class="tag-cloud"></div>
    <div class="results" aria-live="polite"></div>
  </div>`);
  root.appendChild(view);
  const input = view.querySelector('input');
  const cloud = view.querySelector('.tag-cloud');
  const chips = view.querySelector('.filter-chips');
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

  // favourites first, then everyone written about (most pages first), in one row that scrolls sideways
  function drawChips(index) {
    const nFav = allEntries().filter((e) => e.fav).length;
    const ppl = peopleRanked(index).slice(0, 40);
    if (sel.person && index.has(sel.person) && !ppl.some((p) => p.key === sel.person)) ppl.unshift(index.get(sel.person));
    chips.innerHTML =
      (nFav || sel.fav
        ? `<button class="tag fav-chip ${sel.fav ? 'on' : ''}" data-fav aria-pressed="${sel.fav}">${icon('star')}${esc(t('fav.title'))} <small>${nFav}</small></button>`
        : '') +
      ppl
        .map((p) => personChip(p.name, ` <small>${p.count}</small>`, `tag ${sel.person === p.key ? 'on' : ''}`, `data-person="${esc(p.key)}" aria-pressed="${sel.person === p.key}"`, 'button'))
        .join('');
    chips.hidden = !chips.innerHTML;
  }

  function personCard(p) {
    const theirs = allEntries().filter((e) => (e.people || []).some((x) => personKey(x) === p.key));
    const moods = new Map();
    for (const e of theirs) if (moodOf(e.mood)) moods.set(e.mood, (moods.get(e.mood) || 0) + 1);
    const top = [...moods].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const first = parseDate(p.first);
    return `<div class="person-card">
      ${avatar(p.name, 'big')}
      <div class="pcard-main"><b>${esc(p.name)}</b>
        <small>${esc(t('ppl.pages', p.count))} · ${esc(t('ppl.since', `${monthShort(first.getMonth())} ${first.getFullYear()}`))}</small>
        ${top.length ? `<span class="pcard-moods">${top.map(([k, n]) => `<span title="${esc(moodOf(k).label)}">${moodOf(k).emoji}<small>${n}</small></span>`).join('')}</span>` : ''}
      </div>
      <button class="icon-btn" data-act="rename" data-key="${esc(p.key)}" aria-label="${esc(t('ppl.rename'))}">${icon('pen')}</button>
    </div>`;
  }

  function run() {
    const q = input.value.trim();
    const words = norm(q).split(/\s+/).filter(Boolean);
    const tagTerms = words.filter((w) => w.startsWith('#')).map((w) => w.slice(1)).filter(Boolean);
    const pplTerms = words.filter((w) => w.startsWith('@')).map((w) => compact(w.slice(1))).filter(Boolean);
    const textTerms = words.filter((w) => !w.startsWith('#') && !w.startsWith('@'));
    const index = peopleIndex(allEntries());
    if (sel.person && !index.has(sel.person)) sel.person = null;
    drawTags(tagTerms.length === 1 && !textTerms.length ? tagTerms[0] : null);
    drawChips(index);
    if (!words.length && !sel.person && !sel.fav) {
      results.innerHTML = '';
      return;
    }
    // one person in focus: picked from the row, or the only one an @word matches
    let focus = sel.person;
    if (!focus && pplTerms.length === 1) {
      const hits = [...index.keys()].filter((k) => compact(k).includes(pplTerms[0]));
      if (hits.length === 1) focus = hits[0];
    }
    const found = allEntries()
      .filter((e) => {
        if (sel.fav && !e.fav) return false;
        const keys = (e.people || []).map(personKey);
        if (sel.person && !keys.includes(sel.person)) return false;
        if (pplTerms.length && !pplTerms.every((p) => keys.some((k) => compact(k).includes(p)))) return false;
        if (tagTerms.length && !tagTerms.every((t) => (e.tags || []).some((x) => norm(x) === t))) return false;
        const hay = norm(`${e.title}\n${e.text}\n${(e.people || []).join('\n')}`);
        return textTerms.every((t) => hay.includes(t));
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    const terms = textTerms.length ? textTerms : tagTerms.map((t) => '#' + t);
    results.innerHTML =
      (focus && index.has(focus) ? personCard(index.get(focus)) : '') +
      (found.length
      ? `<p class="hint">${t('search.found', found.length)}</p>` +
        found
          .slice(0, 200)
          .map((e) => {
            const mood = moodOf(e.mood);
            const bk = getBook(e.bookId);
            return `<button class="result" data-book="${e.bookId}" data-date="${e.date}">
            <span class="r-top"><span>${esc(formatShort(e.date))}</span>${multiBook ? `<span class="r-book" style="--bc:${bk.color};--ct:${inkFor(bk.color)}">${esc(bk.name)}</span>` : ''}${mood ? `<span>${mood.emoji}</span>` : ''}${e.fav ? icon('star', 'r-fav') : ''}${e.people?.length ? `<span class="r-ppl">${e.people.slice(0, 4).map((n) => avatar(n, 'mini')).join('')}</span>` : ''}</span>
            <span class="r-title">${highlight(e.title || t('common.untitled'), terms, 80)}</span>
            <span class="r-snip">${highlight(e.text, terms)}</span></button>`;
          })
          .join('')
      : q
        ? `<p class="empty">${t('search.none', esc(q))}</p>`
        : '');
  }
  const runSoon = debounce(run, 150);

  input.addEventListener('input', runSoon);
  async function rename(key) {
    const p = peopleIndex(allEntries()).get(key);
    if (!p) return;
    const name = await promptSheet({ title: t('ppl.renameTitle', p.name), label: t('ppl.name'), value: p.name });
    if (!name || !cleanPerson(name) || cleanPerson(name) === p.name) return;
    const n = await renamePerson(key, name);
    if (n) {
      toast(t('ppl.renamed', n));
      app.sync.soon();
    }
    sel.person = personKey(cleanPerson(name));
    input.value = input.value.replace(/(^|\s)@\S+/g, ' ').trim();
    run();
  }

  view.addEventListener('click', (e) => {
    const fv = e.target.closest('[data-fav]');
    if (fv) {
      sel.fav = !sel.fav;
      return run();
    }
    const pp = e.target.closest('[data-person]');
    if (pp) {
      sel.person = sel.person === pp.dataset.person ? null : pp.dataset.person;
      return run();
    }
    const rn = e.target.closest('[data-act=rename]');
    if (rn) return rename(rn.dataset.key);
    const t = e.target.closest('[data-tag]');
    if (t) {
      input.value = input.value.trim() === '#' + t.dataset.tag ? '' : '#' + t.dataset.tag;
      return run();
    }
    const r = e.target.closest('.result');
    if (r) {
      // so the phone's back button comes back to the same search
      const qs = new URLSearchParams();
      if (input.value.trim()) qs.set('q', input.value.trim());
      if (sel.person) qs.set('p', sel.person);
      if (sel.fav) qs.set('fav', '1');
      history.replaceState(history.state, '', `#/cari${qs.size ? '?' + qs : ''}`);
      app.setBook(r.dataset.book);
      app.go(`#/tulis/${r.dataset.date}`);
    }
  });

  input.value = initialQuery;
  run();
  if (!initialQuery && !sel.person && !sel.fav) setTimeout(() => input.focus({ preventScroll: true }), 60);
}
