// Mood page: numbers for the month, mood counts, the mood line, and a year in colour.
import { h, esc, dateStr, daysInMonth, monthName, monthShort, todayStr, streaks, formatShort, parseDate, dayName, peopleIndex, peopleRanked, personKey } from '../util.js';
import { t, locale } from '../i18n.js';
import { MOODS, moodOf, scoreLabel } from '../moods.js';
import { entriesOfBook, allEntries, getBook } from '../store.js';
import { icon, monthPicker, avatar } from '../ui.js';
import { recapRowHtml } from './recap.js';

const SCORE_EMOJI = ['', '😭', '😔', '😐', '😄', '🤩'];

export function renderStats(root, app) {
  const today = todayStr();
  const view = h('<div class="view stats-view"></div>');
  root.appendChild(view);
  const tip = h('<div class="chart-tip" role="tooltip" hidden></div>');
  document.body.appendChild(tip);

  function draw() {
    const book = getBook(app.bookId);
    const [y, m] = app.month.split('-').map(Number);
    const m0 = m - 1;
    const list = entriesOfBook(book.id);
    const monthList = list.filter((e) => e.date.startsWith(app.month));
    const withMood = monthList.filter((e) => moodOf(e.mood));
    const words = monthList.reduce((s, e) => s + (e.words || 0), 0);
    const st = streaks(new Set(allEntries().map((e) => e.date)), today);

    // counts per mood
    const counts = MOODS.map((md) => ({ md, n: withMood.filter((e) => e.mood === md.key).length })).filter((x) => x.n);
    counts.sort((a, b) => b.n - a.n);
    const top = counts[0];
    const avg = withMood.length ? withMood.reduce((s, e) => s + moodOf(e.mood).score, 0) / withMood.length : null;
    const people = peopleRanked(peopleIndex(monthList)).slice(0, 8);

    view.innerHTML = `
      <h1 class="page-title">${esc(t('tab.mood'))}</h1>
      ${recapRowHtml(today)}
      <div class="filter-row">
        <button class="icon-btn" data-act="prev" aria-label="${esc(t('home.prevMonth'))}">${icon('left')}</button>
        <button class="fr-label" data-act="pick" aria-label="${esc(t('pick.open'))}: ${esc(monthName(m0))} ${y}">${monthName(m0)} ${y}${icon('down', 'fr-caret')}</button>
        <button class="icon-btn" data-act="next" aria-label="${esc(t('home.nextMonth'))}" ${app.month >= today.slice(0, 7) ? 'disabled' : ''}>${icon('right')}</button>
      </div>

      <div class="tiles">
        <div class="tile"><small>${t('stats.notes')}</small><b>${monthList.length}</b><span>${t('stats.thisMonth')}</span></div>
        <div class="tile"><small>${t('stats.words')}</small><b>${words.toLocaleString(locale())}</b><span>${t('stats.thisMonth')}</span></div>
        <div class="tile"><small>${t('stats.streak')}</small><b>${st.current}</b><span>${t('stats.streakSub', st.longest)}</span></div>
        <div class="tile"><small>${t('stats.top')}</small><b>${top ? top.md.emoji : '–'}</b><span>${top ? esc(top.md.label) : t('stats.noMood')}</span></div>
      </div>

      <section class="card">
        <h2 class="card-title">${t('stats.moodMonth')}</h2>
        ${
          counts.length
            ? `<div class="bars" role="list">${counts
                .map(
                  (c) => `<div class="bar-row" role="listitem" tabindex="0" data-tip="${esc(t('stats.daysOf', c.n, c.md.label))}">
                <span class="bar-label"><span class="bl-emoji">${c.md.emoji}</span>${esc(c.md.label)}</span>
                <span class="bar-track"><span class="bar-fill" style="width:${(c.n / top.n) * 100}%"></span></span>
                <span class="bar-val">${c.n}</span></div>`,
                )
                .join('')}</div>`
            : `<p class="empty">${t('stats.noMoodMonth')}</p>`
        }
      </section>

      ${people.length ? peopleCard(people, monthList) : ''}

      <section class="card">
        <h2 class="card-title">${t('stats.line')} ${avg ? `<small>${t('stats.avg')} ${SCORE_EMOJI[Math.round(avg)]} ${esc(scoreLabel(Math.round(avg)).toLowerCase())}</small>` : ''}</h2>
        <div class="line-wrap">${withMood.length ? lineChart(y, m0, withMood) : `<p class="empty">${t('stats.lineEmpty')}</p>`}</div>
        ${
          withMood.length
            ? `<details class="table-view"><summary>${t('stats.asTable')}</summary><table><thead><tr><th>${t('stats.date')}</th><th>${t('tab.mood')}</th><th>${t('stats.title')}</th></tr></thead><tbody>${withMood
                .slice()
                .sort((a, b) => (a.date > b.date ? 1 : -1))
                .map((e) => `<tr><td>${esc(formatShort(e.date))}</td><td>${moodOf(e.mood).emoji} ${esc(moodOf(e.mood).label)}</td><td>${esc(e.title || '–')}</td></tr>`)
                .join('')}</tbody></table></details>`
            : ''
        }
      </section>

      <section class="card">
        <h2 class="card-title">${t('stats.year')} <small>${y}</small></h2>
        ${yearGrid(y, list)}
        <div class="legend" aria-label="${esc(t('stats.legend'))}">${[1, 2, 3, 4, 5]
          .map((s) => `<span><i class="lg-sw" style="background:var(--mood-${s})"></i>${scoreLabel(s)}</span>`)
          .join('')}<span><i class="lg-sw empty"></i>${t('stats.empty')}</span></div>
      </section>`;
  }

  // who you wrote about this month, and the mood you were in most on those pages
  function peopleCard(people, monthList) {
    const rows = people.map((p) => {
      const counts = new Map();
      for (const e of monthList) if (moodOf(e.mood) && (e.people || []).some((x) => personKey(x) === p.key)) counts.set(e.mood, (counts.get(e.mood) || 0) + 1);
      const top = moodOf([...counts].sort((a, b) => b[1] - a[1])[0]?.[0]);
      return `<button class="ppl-row" data-act="person" data-key="${esc(p.key)}">${avatar(p.name)}<span class="pr-name">${esc(p.name)}</span>${top ? `<span class="pr-mood" title="${esc(t('ppl.moodWith', top.label.toLowerCase()))}">${top.emoji}</span>` : ''}<span class="pr-n">${esc(t('ppl.pages', p.count))}</span></button>`;
    });
    return `<section class="card"><h2 class="card-title">${t('ppl.month')}</h2><div class="ppl-list">${rows.join('')}</div></section>`;
  }

  function lineChart(y, m0, items) {
    const n = daysInMonth(y, m0);
    const W = 340;
    const H = 180;
    const L = 30;
    const R = 10;
    const T = 12;
    const B = 26;
    const x = (d) => L + ((d - 1) / Math.max(1, n - 1)) * (W - L - R);
    const yy = (s) => T + ((5 - s) / 4) * (H - T - B);
    const pts = items
      .map((e) => ({ d: parseDate(e.date).getDate(), s: moodOf(e.mood).score, e }))
      .sort((a, b) => a.d - b.d);
    // connect only consecutive days; a gap day breaks the line
    let path = '';
    pts.forEach((p, i) => {
      const prev = pts[i - 1];
      path += `${prev && prev.d === p.d - 1 ? 'L' : 'M'}${x(p.d).toFixed(1)},${yy(p.s).toFixed(1)}`;
    });
    const grid = [1, 2, 3, 4, 5]
      .map((s) => `<line class="gl" x1="${L}" x2="${W - R}" y1="${yy(s)}" y2="${yy(s)}"/><text class="ylab" x="${L - 8}" y="${yy(s) + 5}" text-anchor="end">${SCORE_EMOJI[s]}</text>`)
      .join('');
    const ticks = [1, 8, 15, 22, n].map((d) => `<text class="xlab" x="${x(d)}" y="${H - 6}" text-anchor="middle">${d}</text>`).join('');
    const dots = pts.map((p) => `<circle class="dot" cx="${x(p.d)}" cy="${yy(p.s)}" r="4.5"/>`).join('');
    return `<svg class="line-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('stats.lineLabel', monthName(m0)))}">
      ${grid}${ticks}<path class="ln" d="${path}"/>${dots}
      <line class="xhair" y1="${T}" y2="${H - B}" x1="0" x2="0" hidden/>
      <rect class="hit" x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"
        data-pts='${JSON.stringify(pts.map((p) => ({ d: p.d, x: x(p.d), date: p.e.date })))}'/>
    </svg>`;
  }

  function yearGrid(y, list) {
    const byDate = new Map(list.filter((e) => e.date.startsWith(String(y))).map((e) => [e.date, e]));
    let rows = '';
    for (let mm = 0; mm < 12; mm++) {
      const n = daysInMonth(y, mm);
      let cells = '';
      for (let d = 1; d <= 31; d++) {
        if (d > n) {
          cells += '<span class="yc none"></span>';
          continue;
        }
        const ds = dateStr(new Date(y, mm, d));
        const e = byDate.get(ds);
        const md = e && moodOf(e.mood);
        cells += md
          ? `<span class="yc" style="background:var(--mood-${md.score})" data-date="${ds}" tabindex="-1"></span>`
          : `<span class="yc ${e ? 'written' : ''} ${ds > today ? 'future' : ''}" ${e ? `data-date="${ds}"` : ''}></span>`;
      }
      rows += `<div class="yrow"><span class="ym">${monthShort(mm)}</span><div class="ycells">${cells}</div></div>`;
    }
    return `<div class="year-grid" role="img" aria-label="${esc(t('stats.yearLabel', y))}">${rows}</div>`;
  }

  // ---------- tooltips (hover and tap) ----------
  function showTip(text, clientX, clientY) {
    tip.textContent = '';
    for (const [i, line] of text.split('\n').entries()) {
      const s = document.createElement(i === 0 ? 'strong' : 'span');
      s.textContent = line;
      tip.appendChild(s);
    }
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, clientX - r.width / 2)) + 'px';
    tip.style.top = Math.max(8, clientY - r.height - 14) + 'px';
  }
  const hideTip = () => {
    tip.hidden = true;
    const xh = view.querySelector('.xhair');
    if (xh) xh.setAttribute('hidden', '');
  };
  function entryTip(date) {
    const e = entriesOfBook(app.bookId).find((x) => x.date === date);
    if (!e) return null;
    const md = moodOf(e.mood);
    const d = parseDate(date);
    return `${md ? md.emoji + ' ' + md.label : t('stats.noMoodTip')}\n${dayName(d.getDay())}, ${formatShort(date)}${e.title ? '\n' + e.title : ''}`;
  }

  function onPointer(ev) {
    const hit = ev.target.closest?.('.hit');
    if (hit) {
      const svg = hit.ownerSVGElement;
      const pts = JSON.parse(hit.dataset.pts);
      const pt = svg.createSVGPoint();
      pt.x = ev.clientX;
      pt.y = ev.clientY;
      const loc = pt.matrixTransform(svg.getScreenCTM().inverse());
      let best = null;
      for (const p of pts) if (!best || Math.abs(p.x - loc.x) < Math.abs(best.x - loc.x)) best = p;
      if (!best || Math.abs(best.x - loc.x) > 24) return hideTip();
      const xh = svg.querySelector('.xhair');
      xh.removeAttribute('hidden');
      xh.setAttribute('x1', best.x);
      xh.setAttribute('x2', best.x);
      const t = entryTip(best.date);
      if (t) showTip(t, ev.clientX, ev.clientY);
      return;
    }
    const cell = ev.target.closest?.('.yc[data-date]');
    if (cell) {
      const t = entryTip(cell.dataset.date);
      const r = cell.getBoundingClientRect();
      if (t) showTip(t, r.left + r.width / 2, r.top);
      return;
    }
    const bar = ev.target.closest?.('[data-tip]');
    if (bar) {
      const r = bar.getBoundingClientRect();
      showTip(bar.dataset.tip, r.left + r.width / 2, r.top + 6);
      return;
    }
    if (ev.type !== 'pointermove') hideTip();
  }
  view.addEventListener('pointermove', onPointer);
  view.addEventListener('pointerdown', onPointer);
  view.addEventListener('pointerleave', hideTip);
  view.addEventListener('focusin', onPointer);
  window.addEventListener('scroll', hideTip, { passive: true });

  view.addEventListener('click', (e) => {
    const rc = e.target.closest('[data-recap]');
    if (rc) return app.go(`#/rekap/${rc.dataset.recap}`);
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    hideTip();
    if (act === 'person') return app.go(`#/cari?p=${encodeURIComponent(e.target.closest('[data-key]').dataset.key)}`);
    if (act === 'pick') {
      const first = allEntries().reduce((a, x) => (x.date < a ? x.date : a), today);
      return monthPicker({
        month: app.month,
        max: today.slice(0, 7),
        minYear: Math.min(2000, Number(first.slice(0, 4))),
        onPick: (key) => {
          app.month = key;
          draw();
        },
      });
    }
    const [y, m] = app.month.split('-').map(Number);
    const d = new Date(y, m - 1 + (act === 'prev' ? -1 : 1), 1);
    const key = dateStr(d).slice(0, 7);
    if (key > today.slice(0, 7)) return;
    app.month = key;
    hideTip();
    draw();
  });

  draw();
  return {
    redraw: draw,
    cleanup: () => {
      tip.remove();
      window.removeEventListener('scroll', hideTip);
    },
  };
}
