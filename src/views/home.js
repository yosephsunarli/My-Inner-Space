// Home: month calendar with mood emojis, writing streak, memories, and this month's pages.
import { h, esc, todayStr, parseDate, dateStr, daysInMonth, dayShort, monthName, streaks, memoryDates, snippet, formatShort } from '../util.js';
import { weatherLine } from '../weather.js';
import { t } from '../i18n.js';
import { moodOf } from '../moods.js';
import { entriesOfBook, allEntries, getEntry, entryId, getBook, setFav } from '../store.js';
import { icon, monthPicker } from '../ui.js';
import { dueBannerHtml, openLetter } from './letters.js';

export function renderHome(root, app) {
  const today = todayStr();
  const view = h(`<div class="view home"></div>`);
  root.appendChild(view);

  function draw() {
    const book = getBook(app.bookId);
    const [y, m] = app.month.split('-').map(Number);
    const m0 = m - 1;
    const list = entriesOfBook(book.id);
    const byDate = new Map(list.map((e) => [e.date, e]));
    const first = new Date(y, m0, 1).getDay(); // 0 = Sunday
    const n = daysInMonth(y, m0);

    let cells = '';
    for (let i = 0; i < first; i++) cells += '<span class="cell blank"></span>';
    for (let d = 1; d <= n; d++) {
      const ds = dateStr(new Date(y, m0, d));
      const e = byDate.get(ds);
      const mood = e && moodOf(e.mood);
      const cls = ['cell', ds === today && 'today', e && 'has', ds > today && 'future', new Date(y, m0, d).getDay() === 0 && 'sun'].filter(Boolean).join(' ');
      const label = `${d} ${monthName(m0)}${e ? `, ${e.title || t('home.hasNote')}${mood ? ', ' + t('home.moodIs', mood.label) : ''}${e.fav ? ', ' + t('fav.is') : ''}` : ''}`;
      cells += `<button class="${cls}" data-date="${ds}" ${ds > today ? 'disabled' : ''} aria-label="${esc(label)}">
        <span class="cd">${d}</span>${mood ? `<span class="cm">${mood.emoji}</span>` : e ? icon(e.drawn ? 'brush' : 'pen', 'cpen') : ''}${e?.fav ? icon('star', 'cfav') : ''}</button>`;
    }

    // streak counts days with a page in any book
    const allDates = new Set(allEntries().map((e) => e.date));
    const st = streaks(allDates, today);

    const monthEntries = list.filter((e) => e.date.startsWith(app.month));
    const mems = memoryDates(today)
      .map((md) => ({ ...md, e: byDate.get(md.date) }))
      .filter((x) => x.e)
      .slice(0, 3);
    const todayEntry = getEntry(entryId(book.id, today));
    const older = list.filter((e) => e.date < today);

    view.innerHTML = `${dueBannerHtml()}
      <div class="home-side">
      <section class="cal paper paper-krem" aria-label="${esc(t('tab.home'))}">
        <div class="cal-head">
          <button class="icon-btn" data-act="prev" aria-label="${esc(t('home.prevMonth'))}">${icon('left')}</button>
          <button class="cal-title" data-act="pick" aria-label="${esc(t('pick.open'))}: ${esc(monthName(m0))} ${y}">${monthName(m0)} <span>${y}</span>${icon('down', 'cal-caret')}</button>
          <button class="icon-btn" data-act="next" aria-label="${esc(t('home.nextMonth'))}" ${app.month >= today.slice(0, 7) ? 'disabled' : ''}>${icon('right')}</button>
        </div>
        <div class="cal-week">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<span class="${i === 0 ? 'sun' : ''}">${dayShort(i)}</span>`).join('')}</div>
        <div class="cal-grid">${cells}</div>
      </section>

      <section class="streak ${st.current ? '' : 'zero'}">
        <span class="streak-ic">${icon('fire')}</span>
        <div><strong>${st.current ? t('home.streak', st.current) : t('home.streakStart')}</strong>
        <small>${st.current && !st.wroteToday ? t('home.keepStreak') + ' · ' : ''}${t('home.record', st.longest)}</small></div>
      </section>
      </div>
      <div class="home-main">

      ${
        mems.length || older.length >= 5
          ? `<section class="block">
        <h3 class="block-title">${icon('sparkle')} ${t('home.memories')}</h3>
        ${mems.map((x) => memoryCard(x.label, x.e)).join('')}
        ${older.length >= 5 ? `<button class="btn ghost wide" data-act="random">${t('home.randomMemory')}</button>` : ''}
      </section>`
          : ''
      }

      ${
        monthEntries.length
          ? `<section class="block">
        <h3 class="block-title">${icon('book')} ${t('home.monthCount', monthEntries.length, monthName(m0))}</h3>
        <div class="entry-list">${monthEntries.map(entryCard).join('')}</div>
      </section>`
          : ''
      }
      </div>

      <button class="fab" data-date="${today}">${icon(book.kind === 'sketch' ? 'brush' : 'pen')}<span>${book.kind === 'dream' ? t('dream.write') : book.kind === 'sketch' ? t(todayEntry ? 'sk.keepDrawing' : 'sk.drawToday') : todayEntry ? t('home.continueToday') : t('home.writeToday')}</span></button>`;
  }

  function memoryCard(label, e) {
    const mood = moodOf(e.mood);
    return `<button class="mem-card" data-date="${e.date}">
      <span class="mem-label">${esc(label)} · ${esc(formatShort(e.date))}${e.weather || e.place?.name ? ` · ${esc(weatherLine(e.place, e.weather))}` : ''}</span>
      <span class="mem-title">${mood ? mood.emoji + ' ' : ''}${esc(e.title || t('common.untitled'))}${e.fav ? icon('star', 'mem-fav') : ''}</span>
      <span class="mem-snip">${esc(snippet(e.text, 110))}</span></button>`;
  }

  function entryCard(e) {
    const d = parseDate(e.date);
    const mood = moodOf(e.mood);
    const media = (e.drawn ? icon('brush', 'ec-img') : e.hasImage ? icon('image', 'ec-img') : '') + (e.hasAudio ? icon('wave', 'ec-img') : '') + (e.media?.length ? icon('video', 'ec-img') : '');
    return `<div class="entry-card">
      <button class="ec-star${e.fav ? ' on' : ''}" data-fav="${e.id}" aria-pressed="${!!e.fav}" aria-label="${esc(t(e.fav ? 'fav.remove' : 'fav.add'))}">${icon('star')}</button>
      <button class="ec-open" data-date="${e.date}">
      <span class="ec-date"><b>${d.getDate()}</b><small>${dayShort(d.getDay())}</small></span>
      <span class="ec-main"><span class="ec-title">${esc(e.title || t('common.untitled'))}</span>
      <span class="ec-snip">${esc(snippet(e.text, 90)) || `<i>${t('home.onlyPhoto')}</i>`}</span></span>
      ${mood || media ? `<span class="ec-side">${mood ? `<span class="ec-mood" title="${esc(mood.label)}">${mood.emoji}</span>` : ''}${media ? `<span class="ec-media">${media}</span>` : ''}</span>` : ''}
    </button></div>`;
  }

  function shiftMonth(delta) {
    const [y, m] = app.month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    const key = dateStr(d).slice(0, 7);
    if (key > today.slice(0, 7)) return;
    app.month = key;
    draw();
  }

  view.addEventListener('click', (e) => {
    const letter = e.target.closest('[data-letter]');
    if (letter) return openLetter(app, letter.dataset.letter);
    const star = e.target.closest('[data-fav]');
    if (star) {
      const on = !star.classList.contains('on');
      star.classList.toggle('on', on); // right away; the save follows
      star.setAttribute('aria-pressed', String(on));
      star.setAttribute('aria-label', t(on ? 'fav.remove' : 'fav.add'));
      setFav(star.dataset.fav, on); // the store's change redraws this screen, calendar stars included
      return;
    }
    const dEl = e.target.closest('[data-date]');
    if (dEl && !dEl.disabled) return app.go(`#/tulis/${dEl.dataset.date}`);
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'prev') shiftMonth(-1);
    if (act === 'next') shiftMonth(1);
    if (act === 'pick') {
      const first = allEntries().reduce((a, x) => (x.date < a ? x.date : a), today);
      monthPicker({
        month: app.month,
        max: today.slice(0, 7),
        minYear: Math.min(2000, Number(first.slice(0, 4))),
        onPick: (key) => {
          app.month = key;
          draw();
        },
      });
    }
    if (act === 'random') {
      const older = entriesOfBook(app.bookId).filter((x) => x.date < today);
      const pick = older[Math.floor(Math.random() * older.length)];
      if (pick) app.go(`#/tulis/${pick.date}`);
    }
  });

  // swipe the calendar to change month
  let sx = null;
  let sy = null;
  view.addEventListener('touchstart', (e) => {
    if (!e.target.closest('.cal')) return;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
  }, { passive: true });
  view.addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    sx = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) shiftMonth(dx < 0 ? 1 : -1);
  });

  draw();
  return { redraw: draw };
}
