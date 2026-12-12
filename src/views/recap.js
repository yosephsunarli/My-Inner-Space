// Year recap ("Rekap"): the year told in swipeable story cards, built only from the user's own data
// on this device (no AI, nothing sent anywhere). The current year opens from 1 December; past years
// any time. One summary picture can be shared.
import { h, esc, todayStr, monthName, monthShort, formatShort, streaks, peopleIndex, peopleRanked } from '../util.js';
import { t, locale } from '../i18n.js';
import { MOODS, moodOf } from '../moods.js';
import { weatherKind } from '../weather.js';
import { allEntries, getBook, getBody } from '../store.js';
import { chapterList, photosOf, isDrawing } from './chapter.js';
import { letterList } from './letters.js';
import { icon, avatar, toast } from '../ui.js';

// years that have a recap: past years with pages, and this year once December starts
export function recapYears(today = todayStr()) {
  const now = today.slice(0, 4);
  const years = new Set(allEntries().map((e) => e.date.slice(0, 4)));
  if (today.slice(5, 7) !== '12') years.delete(now);
  return [...years].filter((y) => y <= now).sort().reverse();
}

export function recapRowHtml(today = todayStr()) {
  const years = recapYears(today);
  if (!years.length) return '';
  const now = today.slice(0, 4);
  return `<div class="recap-row">${years
    .map((y) => `<button class="recap-btn ${y === now ? 'hot' : ''}" data-recap="${y}">${y === now ? `${icon('sparkle')} ${esc(t('rc.title', y))}` : esc(y)}</button>`)
    .join('')}</div>`;
}

const count = (arr) => {
  const m = new Map();
  for (const x of arr) if (x) m.set(x, (m.get(x) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
};

export function yearStats(year, today = todayStr()) {
  const list = allEntries()
    .filter((e) => e.date.startsWith(year))
    .sort((a, b) => a.date.localeCompare(b.date));
  const isDream = (e) => getBook(e.bookId)?.kind === 'dream';
  const dreams = list.filter(isDream);
  const days = new Set(list.map((e) => e.date));
  const end = `${year}-12-31` < today ? `${year}-12-31` : today;
  const months = Array.from({ length: 12 }, (_, i) => list.filter((e) => Number(e.date.slice(5, 7)) === i + 1).length);
  const topMonth = months.indexOf(Math.max(...months));
  const withMood = list.filter((e) => moodOf(e.mood));
  const moods = count(withMood.map((e) => e.mood));
  // the month that felt best: highest average mood, with at least three moods in it
  let bestMonth = -1;
  let bestAvg = 0;
  for (let i = 0; i < 12; i++) {
    const ms = withMood.filter((e) => Number(e.date.slice(5, 7)) === i + 1);
    if (ms.length < 3) continue;
    const avg = ms.reduce((s, e) => s + moodOf(e.mood).score, 0) / ms.length;
    if (avg > bestAvg) [bestAvg, bestMonth] = [avg, i];
  }
  const longest = list.reduce((a, e) => ((e.words || 0) > (a?.words || 0) ? e : a), null);
  const ys = `${year}-01`;
  const ye = `${year}-12`;
  const chapters = chapterList().filter((ch) => ch.start <= ye && (ch.end || today.slice(0, 7)) >= ys);
  const milestones = chapters.flatMap((ch) => (ch.milestones || []).filter((m) => m.date.startsWith(year)));
  const letters = letterList();
  return {
    year,
    list,
    pages: list.length,
    days: days.size,
    words: list.reduce((s, e) => s + (e.words || 0), 0),
    longestStreak: streaks(days, end).longest,
    months,
    topMonth,
    moods,
    moodCount: withMood.length,
    bestMonth,
    longest: longest?.words ? longest : null,
    people: peopleRanked(peopleIndex(list.filter((e) => !isDream(e)))).slice(0, 3),
    tags: count(list.filter((e) => !isDream(e)).flatMap((e) => e.tags || [])).slice(0, 8),
    places: count(list.map((e) => e.place?.name)).slice(0, 3),
    weather: count(list.map((e) => e.weather?.k).filter((k) => weatherKind(k)))[0] || null,
    favs: list.filter((e) => e.fav),
    photoPages: list.filter((e) => e.hasImage),
    dreams: dreams.length,
    dreamTags: count(dreams.flatMap((e) => e.tags || [])).slice(0, 3),
    chapters,
    milestones,
    lettersWritten: letters.filter((l) => l.writtenOn.startsWith(year)).length,
    lettersOpened: letters.filter((l) => l.openedAt && l.openOn.startsWith(year)).length,
  };
}

const num = (n) => Number(n).toLocaleString(locale());

function cards(s, today) {
  const out = [];
  const card = (theme, body, extra = '') => out.push(`<section class="rc-card rc-${theme}" ${extra}><div class="rc-in">${body}</div></section>`);
  card(
    'dusk',
    `<p class="rc-kicker">${esc(t('rc.kicker'))}</p><h2 class="rc-year">${s.year}</h2>
     <p class="rc-big">${num(s.pages)}</p><p class="rc-label">${esc(t('rc.pages'))}</p>
     <p class="rc-line">${esc(t('rc.days', s.days))}</p>`,
  );
  card(
    'gold',
    `<p class="rc-kicker">${esc(t('rc.wordsK'))}</p><p class="rc-big">${num(s.words)}</p><p class="rc-label">${esc(t('rc.words'))}</p>
     ${s.words >= 300 ? `<p class="rc-line">${esc(t('rc.novel', num(Math.round(s.words / 300))))}</p>` : ''}
     ${s.longest ? `<div class="rc-note"><small>${esc(t('rc.longest'))}</small><b>${esc(s.longest.title || t('common.untitled'))}</b><small>${esc(formatShort(s.longest.date))} · ${esc(t('rc.wordsN', num(s.longest.words)))}</small></div>` : ''}`,
  );
  const max = Math.max(1, ...s.months);
  card(
    'mint',
    `<p class="rc-kicker">${esc(t('rc.rhythm'))}</p>
     <div class="rc-bars" role="img" aria-label="${esc(s.months.map((n, i) => `${monthName(i)} ${n}`).join(', '))}">${s.months
       .map((n, i) => `<span class="rc-bar ${i === s.topMonth && n ? 'top' : ''}"><i style="height:${Math.max(3, (n / max) * 100)}%"></i><small>${esc(monthShort(i).slice(0, 1))}</small></span>`)
       .join('')}</div>
     <p class="rc-line"><b>${esc(monthName(s.topMonth))}</b> · ${esc(t('rc.topMonth', s.months[s.topMonth]))}</p>
     <p class="rc-line">${icon('fire')} ${esc(t('rc.streak', s.longestStreak))}</p>`,
  );
  if (s.moods.length) {
    const top = moodOf(s.moods[0][0]);
    card(
      'rose',
      `<p class="rc-kicker">${esc(t('rc.moodK'))}</p><p class="rc-emoji">${top.emoji}</p><p class="rc-label">${esc(top.label)}</p>
       <p class="rc-line">${esc(t('rc.moodDays', s.moods[0][1]))}</p>
       <div class="rc-chips">${s.moods
         .slice(1, 4)
         .map(([k, n]) => `<span>${moodOf(k).emoji} ${esc(moodOf(k).label)} · ${n}</span>`)
         .join('')}</div>
       ${s.bestMonth >= 0 ? `<p class="rc-line">${esc(t('rc.bestMonth', monthName(s.bestMonth)))}</p>` : ''}`,
    );
  }
  if (s.people.length) {
    card(
      'sky',
      `<p class="rc-kicker">${esc(t('rc.peopleK'))}</p>
       <ol class="rc-people">${s.people.map((p) => `<li>${avatar(p.name, 'big')}<b>${esc(p.name)}</b><small>${esc(t('rc.inPages', p.count))}</small></li>`).join('')}</ol>`,
    );
  }
  if (s.tags.length || s.places.length || s.weather) {
    card(
      'dusk',
      `${s.tags.length ? `<p class="rc-kicker">${esc(t('rc.tagsK'))}</p><div class="rc-tags">${s.tags.map(([x, n], i) => `<span class="${i < 2 ? 'big' : ''}">#${esc(x)} <small>${n}</small></span>`).join('')}</div>` : ''}
       ${s.places.length ? `<p class="rc-kicker">${esc(t('rc.placesK'))}</p><div class="rc-chips">${s.places.map(([x, n]) => `<span>${icon('pin')} ${esc(x)} · ${n}</span>`).join('')}</div>` : ''}
       ${s.weather ? `<p class="rc-line">${weatherKind(s.weather[0]).e} ${esc(t('rc.weather', t('wx.' + s.weather[0]), s.weather[1]))}</p>` : ''}`,
    );
  }
  if (s.photoPages.length) {
    card(
      'gold',
      `<p class="rc-kicker">${esc(t('rc.photosK'))}</p><div class="rc-photos"></div><p class="rc-line">${esc(t('rc.photoPages', s.photoPages.length))}</p>`,
      'data-photos',
    );
  }
  if (s.favs.length) {
    card(
      'rose',
      `<p class="rc-kicker">${esc(t('rc.favK'))}</p><p class="rc-big">${s.favs.length}</p><p class="rc-label">${esc(t('rc.favs'))}</p>
       <ul class="rc-list">${s.favs
         .slice(0, 4)
         .map((e) => `<li>${icon('star')} <span>${esc(e.title || t('common.untitled'))}</span><small>${esc(formatShort(e.date))}</small></li>`)
         .join('')}</ul>`,
    );
  }
  if (s.dreams) {
    card(
      'night',
      `<p class="rc-kicker">${esc(t('rc.dreamK'))}</p><p class="rc-emoji">🌙</p><p class="rc-big">${s.dreams}</p><p class="rc-label">${esc(t('rc.dreams'))}</p>
       ${s.dreamTags.length ? `<div class="rc-chips">${s.dreamTags.map(([x, n]) => `<span>#${esc(x)} · ${n}</span>`).join('')}</div>` : ''}`,
    );
  }
  if (s.chapters.length || s.milestones.length || s.lettersWritten || s.lettersOpened) {
    card(
      'mint',
      `${s.chapters.length ? `<p class="rc-kicker">${esc(t('rc.chaptersK'))}</p><div class="rc-chips">${s.chapters.map((c) => `<span>${icon('layers')} ${esc(c.title)}</span>`).join('')}</div>` : ''}
       ${
         s.milestones.length
           ? `<ul class="rc-list">${s.milestones
               .sort((a, b) => a.date.localeCompare(b.date))
               .slice(0, 5)
               .map((m) => `<li>${icon('flag')} <span>${esc(m.text)}</span><small>${esc(formatShort(m.date))}</small></li>`)
               .join('')}</ul>`
           : ''
       }
       ${s.lettersWritten ? `<p class="rc-line">${icon('mail')} ${esc(t('rc.lettersW', s.lettersWritten))}</p>` : ''}
       ${s.lettersOpened ? `<p class="rc-line">${icon('mail')} ${esc(t('rc.lettersO', s.lettersOpened))}</p>` : ''}`,
    );
  }
  const now = today.slice(0, 4) === s.year;
  card(
    'night',
    `<p class="rc-kicker">${esc(t('rc.kicker'))} ${s.year}</p>
     <h2 class="rc-bye">${esc(now ? t('rc.byeNow', Number(s.year) + 1) : t('rc.byePast', s.year))}</h2>
     <p class="rc-line">${esc(t('rc.thanks'))}</p>
     <div class="rc-actions"><button class="btn primary" data-act="share">${icon('share')} ${esc(t('rc.share'))}</button>
     <button class="btn ghost" data-act="close">${esc(t('rc.done'))}</button></div>`,
  );
  return out;
}

// ---------------- the summary picture ----------------
async function shareImage(s) {
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  try {
    await Promise.all(['700 200px Caveat', '800 60px Nunito', '600 40px Nunito'].map((f) => document.fonts.load(f)));
  } catch {
    /* system fonts then */
  }
  const ui = "'Nunito Variable', Nunito, system-ui, sans-serif";
  const hand = "Caveat, 'Segoe Print', cursive";
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#f2a65a');
  bg.addColorStop(0.55, '#c0643f');
  bg.addColorStop(1, '#6d3a5a');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // soft paper dots
  g.fillStyle = 'rgba(255,255,255,0.07)';
  for (let y = 40; y < H; y += 48) for (let x = (y / 48) % 2 ? 24 : 48; x < W; x += 48) g.fillRect(x, y, 4, 4);

  g.fillStyle = '#fff';
  g.textAlign = 'left';
  g.font = `800 44px ${ui}`;
  g.globalAlpha = 0.85;
  g.fillText(t('rc.kicker').toUpperCase(), 90, 150);
  g.globalAlpha = 1;
  g.font = `700 300px ${hand}`;
  g.fillText(s.year, 76, 400);

  const tiles = [
    [num(s.pages), t('rc.pages')],
    [num(s.days), t('rc.daysShort')],
    [num(s.words), t('rc.words')],
    [num(s.longestStreak), t('rc.streakShort')],
  ];
  tiles.forEach(([v, label], i) => {
    const x = 90 + (i % 2) * 460;
    const y = 520 + Math.floor(i / 2) * 250;
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.beginPath();
    g.roundRect(x - 20, y - 20, 420, 210, 32);
    g.fill();
    g.fillStyle = '#fff';
    g.font = `800 96px ${ui}`;
    g.fillText(v, x + 10, y + 100, 380);
    g.font = `700 38px ${ui}`;
    g.globalAlpha = 0.9;
    g.fillText(label, x + 10, y + 158, 380);
    g.globalAlpha = 1;
  });
  if (s.moods.length) {
    const top = moodOf(s.moods[0][0]);
    g.font = `110px ${ui}`;
    g.fillText(top.emoji, 90, 1140);
    g.font = `800 50px ${ui}`;
    g.fillText(top.label, 240, 1095, 740);
    g.font = `600 36px ${ui}`;
    g.globalAlpha = 0.9;
    g.fillText(t('rc.moodK'), 240, 1145, 740);
    g.globalAlpha = 1;
  }
  g.font = `700 40px ${hand}`;
  g.globalAlpha = 0.85;
  g.fillText('My Inner Space', 90, 1270);
  g.textAlign = 'right';
  g.font = `600 30px ${ui}`;
  g.fillText(location.host, W - 90, 1270);
  g.globalAlpha = 1;

  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const file = new File([blob], `rekap-${s.year}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: t('rc.title', s.year) });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(t('rc.saved'));
}

// ---------------- the story ----------------
export function renderRecap(root, app, year) {
  const today = todayStr();
  if (!recapYears(today).includes(year)) {
    app.go('#/mood', { replace: true });
    return () => {};
  }
  const s = yearStats(year, today);
  const list = cards(s, today);
  const view = h(`<div class="recap-view" role="dialog" aria-label="${esc(t('rc.title', year))}">
    <div class="rc-progress">${list.map(() => '<i><b></b></i>').join('')}</div>
    <button class="icon-btn rc-x" data-act="close" aria-label="${esc(t('common.close'))}">${icon('close')}</button>
    <div class="rc-track">${list.join('')}</div>
    <button class="rc-nav prev" data-act="prev" aria-label="${esc(t('rc.prev'))}">${icon('left')}</button>
    <button class="rc-nav next" data-act="next" aria-label="${esc(t('rc.next'))}">${icon('right')}</button>
  </div>`);
  root.appendChild(view);
  document.documentElement.classList.add('in-recap');
  const track = view.querySelector('.rc-track');
  const bars = [...view.querySelectorAll('.rc-progress i')];
  let alive = true;
  let at = 0;

  const go = (i) => {
    const n = Math.max(0, Math.min(list.length - 1, i));
    track.scrollTo({ left: n * track.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const mark = () => {
    at = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    bars.forEach((b, i) => b.classList.toggle('done', i <= at));
    view.querySelector('.rc-nav.prev').hidden = at === 0;
    view.querySelector('.rc-nav.next').hidden = at === list.length - 1;
  };
  track.addEventListener('scroll', () => requestAnimationFrame(mark), { passive: true });

  view.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') return app.back();
    if (act === 'prev') return go(at - 1);
    if (act === 'next') return go(at + 1);
    if (act === 'share') return shareImage(s).catch(() => toast(t('rc.cantShare')));
    // like stories: a tap on the left edge goes back, anywhere else on a card goes on
    if (e.target.closest('button, a') || !e.target.closest('.rc-card')) return;
    if (e.clientX < window.innerWidth * 0.28) go(at - 1);
    else go(at + 1);
  });
  const onKey = (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'ArrowRight') go(at + 1);
    if (e.key === 'ArrowLeft') go(at - 1);
    if (e.key === 'Escape') app.back();
  };
  document.addEventListener('keydown', onKey);

  // up to six photos of the year, loaded once the cards are up
  (async () => {
    const box = view.querySelector('[data-photos] .rc-photos');
    if (!box) return;
    let n = 0;
    const pick = [...s.photoPages].sort(() => Math.random() - 0.5);
    for (const e of pick) {
      const body = await getBody(e.id);
      if (!alive) return;
      const src = photosOf(body)[0];
      if (!src) continue;
      const img = h('<img alt="" loading="lazy">');
      img.src = src;
      img.classList.toggle('is-drawing', isDrawing(body, src));
      box.appendChild(img);
      if (++n >= 6) return;
    }
  })();

  requestAnimationFrame(mark);
  return () => {
    alive = false;
    document.removeEventListener('keydown', onKey);
    document.documentElement.classList.remove('in-recap');
  };
}
