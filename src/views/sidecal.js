// Wide screens: a small calendar and the month's pages beside the writing page, so another day
// opens in place (the address is replaced, so back still goes home). Hidden on phones by CSS.
import { esc, todayStr, dateStr, daysInMonth, dayShort, monthName, snippet } from '../util.js';
import { t } from '../i18n.js';
import { moodOf } from '../moods.js';
import { entriesOfBook, getBook, onStoreChange } from '../store.js';
import { icon } from '../ui.js';

export function renderSideCal(box, app, date) {
  const today = todayStr();
  let month = date.slice(0, 7);

  function draw() {
    const book = getBook(app.bookId);
    if (!book) return;
    const [y, m] = month.split('-').map(Number);
    const m0 = m - 1;
    const list = entriesOfBook(book.id);
    const byDate = new Map(list.map((e) => [e.date, e]));
    const first = new Date(y, m0, 1).getDay();
    let cells = '';
    for (let i = 0; i < first; i++) cells += '<span class="cell blank"></span>';
    for (let d = 1; d <= daysInMonth(y, m0); d++) {
      const ds = dateStr(new Date(y, m0, d));
      const e = byDate.get(ds);
      const mood = e && moodOf(e.mood);
      const cls = ['cell', ds === today && 'today', ds === date && 'sel', e && 'has', ds > today && 'future', new Date(y, m0, d).getDay() === 0 && 'sun'].filter(Boolean).join(' ');
      cells += `<button class="${cls}" data-date="${ds}" ${ds > today ? 'disabled' : ''} aria-label="${d} ${esc(monthName(m0))}${e ? ', ' + esc(e.title || t('home.hasNote')) : ''}" ${ds === date ? 'aria-current="date"' : ''}>
        <span class="cd">${d}</span>${mood ? `<span class="cm">${mood.emoji}</span>` : e ? icon(e.drawn ? 'brush' : 'pen', 'cpen') : ''}${e?.fav ? icon('star', 'cfav') : ''}</button>`;
    }
    const pages = list.filter((e) => e.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date));
    box.innerHTML = `
      <section class="cal paper paper-krem side-cal">
        <div class="cal-head">
          <button class="icon-btn" data-side="prev" aria-label="${esc(t('home.prevMonth'))}">${icon('left')}</button>
          <span class="cal-title">${monthName(m0)} <span>${y}</span></span>
          <button class="icon-btn" data-side="next" aria-label="${esc(t('home.nextMonth'))}" ${month >= today.slice(0, 7) ? 'disabled' : ''}>${icon('right')}</button>
        </div>
        <div class="cal-week">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<span class="${i === 0 ? 'sun' : ''}">${dayShort(i)}</span>`).join('')}</div>
        <div class="cal-grid">${cells}</div>
      </section>
      ${
        pages.length
          ? `<div class="side-list">${pages
              .map((e) => {
                const md = moodOf(e.mood);
                return `<button class="sl-row ${e.date === date ? 'on' : ''}" data-date="${e.date}">
              <b>${Number(e.date.slice(8))}</b><span><span class="sl-title">${esc(e.title || t('common.untitled'))}</span><small>${esc(snippet(e.text, 60))}</small></span>${md ? `<i>${md.emoji}</i>` : ''}</button>`;
              })
              .join('')}</div>`
          : ''
      }`;
  }

  const onClick = (e) => {
    const s = e.target.closest('[data-side]');
    if (s) {
      const [y, m] = month.split('-').map(Number);
      const d = new Date(y, m - 1 + (s.dataset.side === 'prev' ? -1 : 1), 1);
      const key = dateStr(d).slice(0, 7);
      if (key > today.slice(0, 7)) return;
      month = key;
      return draw();
    }
    const day = e.target.closest('[data-date]');
    if (day && !day.disabled && day.dataset.date !== date) app.go(`#/tulis/${day.dataset.date}`);
  };
  box.addEventListener('click', onClick);
  // moods, titles and stars follow the page being written
  let timer = null;
  const unsub = onStoreChange((d) => {
    if (!d.entry && !d.books) return;
    clearTimeout(timer);
    timer = setTimeout(draw, 250);
  });
  draw();
  return () => {
    clearTimeout(timer);
    unsub();
    box.removeEventListener('click', onClick);
  };
}
