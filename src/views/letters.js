// Letters to the future self. A letter is sealed until its opening day: the app will not show
// the words before then (a soft seal: no server, the text is in the user's own data like a page).
// On the day it shows on the first screen; a Google Calendar link can remind the user too.
import { h, esc, todayStr, formatShort, formatLong, parseDate, dateStr, addDays } from '../util.js';
import { t } from '../i18n.js';
import { listItems, getItem, saveItem, deleteItem, onStoreChange } from '../store.js';
import { icon, openSheet, confirmSheet, toast } from '../ui.js';

const K = 'letters';
const DRAFT = 'lembar.letterDraft';
const TEXT_MAX = 20000;

export const letterList = () => listItems(K).sort((a, b) => a.openOn.localeCompare(b.openOn) || a.createdAt - b.createdAt);
export const isSealed = (l, today = todayStr()) => l.openOn > today;
export const dueLetters = (today = todayStr()) => letterList().filter((l) => !isSealed(l, today) && !l.openedAt);

const daysUntil = (date) => Math.round((parseDate(date) - parseDate(todayStr())) / 86400000);

// "in a month", "in a year"... from today
function laterDate(months) {
  const d = parseDate(todayStr());
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return dateStr(d);
}
const CHOICES = [
  ['1m', 1],
  ['6m', 6],
  ['1y', 12],
  ['5y', 60],
];

export function calendarLink(l) {
  const d = l.openOn.replaceAll('-', '');
  const next = addDays(l.openOn, 1).replaceAll('-', '');
  const q = new URLSearchParams({ action: 'TEMPLATE', text: t('lt.calTitle'), dates: `${d}/${next}`, details: `${location.origin}/#/surat` });
  return `https://calendar.google.com/calendar/render?${q}`;
}

// ---------------- the letter shelf in the bookcase ----------------
// one envelope per unopened letter (up to four, a blank one when there are none) and a note saying
// what waits; a letter whose day has come wiggles
export function letterShelfHtml() {
  const all = letterList();
  const sealed = all.filter((l) => isSealed(l));
  const due = dueLetters();
  const waiting = sealed.length + due.length;
  const line = due.length
    ? `<b>${esc(t('lt.ready', due.length))}</b>`
    : sealed.length
      ? `<b>${esc(t('lt.sealedN', sealed.length))}</b><small>${esc(t('lt.next', formatShort(sealed[0].openOn)))}</small>`
      : `<b>${esc(t('lt.write'))}</b>`;
  const n = Math.max(1, Math.min(4, waiting));
  const tilt = [-4, 3, -2, 4];
  const envs = Array.from({ length: n }, (_, i) => `<i class="env ${waiting ? '' : 'blank'}" style="bottom:${i * 7}px;transform:rotate(${tilt[i]}deg)"></i>`).join('');
  return `<button class="lt-pile ${due.length ? 'due' : ''}" data-act="letters" aria-label="${esc(t('lt.title'))}">
    <span class="lt-stack" aria-hidden="true" style="height:${50 + (n - 1) * 7}px">${envs}${due.length ? `<span class="lb-badge">${due.length}</span>` : ''}</span>
    <span class="lt-note">${line}</span>
  </button>`;
}

// ---------------- write ----------------
export function writeLetter(app) {
  let draft = {};
  try {
    draft = JSON.parse(localStorage.getItem(DRAFT) || '{}');
  } catch {
    /* ignore */
  }
  let choice = draft.choice || '1y';
  let custom = draft.custom || laterDate(24);
  const s = openSheet({
    title: t('lt.new'),
    className: 'letter-sheet',
    body: `<form class="stack">
      <div class="letter-paper paper paper-krem">
        <div class="lp-head">${esc(formatLong(todayStr()))}</div>
        <textarea class="lp-text" name="text" maxlength="${TEXT_MAX}" placeholder="${esc(t('lt.ph'))}"></textarea>
      </div>
      <div class="field"><span>${esc(t('lt.openOn'))}</span>
        <div class="lt-when">${CHOICES.map(([k]) => `<button type="button" data-c="${k}">${esc(t('lt.in.' + k))}</button>`).join('')}<button type="button" data-c="custom">${esc(t('lt.in.custom'))}</button></div>
        <input type="date" name="custom" class="lt-custom" min="${addDays(todayStr(), 1)}" value="${custom}" hidden>
        <small class="lt-date"></small>
      </div>
      <button class="btn primary wide">${icon('mail')} ${esc(t('lt.seal'))}</button>
    </form>`,
  });
  const form = s.body.querySelector('form');
  const ta = form.querySelector('textarea');
  ta.value = draft.text || '';
  const openOn = () => (choice === 'custom' ? custom : laterDate(CHOICES.find(([k]) => k === choice)[1]));
  const keep = () => localStorage.setItem(DRAFT, JSON.stringify({ text: ta.value, choice, custom }));
  function paint() {
    for (const b of form.querySelectorAll('[data-c]')) b.classList.toggle('on', b.dataset.c === choice);
    form.querySelector('.lt-custom').hidden = choice !== 'custom';
    form.querySelector('.lt-date').textContent = t('lt.opensOn', formatLong(openOn()));
  }
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    choice = b.dataset.c;
    paint();
    keep();
  });
  form.addEventListener('input', (e) => {
    if (e.target.name === 'custom' && e.target.value) {
      custom = e.target.value;
      paint();
    }
    keep();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = ta.value.trim();
    if (!text) return ta.focus();
    const when = openOn();
    if (!(when > todayStr())) return toast(t('lt.badDate'));
    const l = await saveItem(K, { text, writtenOn: todayStr(), openOn: when, openedAt: null });
    localStorage.removeItem(DRAFT);
    app.sync.soon();
    s.close();
    setTimeout(() => sealedSheet(l, true), 200);
  });
  paint();
  setTimeout(() => ta.focus(), 60);
}

// ---------------- a sealed letter ----------------
function sealedSheet(l, fresh = false) {
  const n = daysUntil(l.openOn);
  const s = openSheet({
    title: t(fresh ? 'lt.sealedTitle' : 'lt.sealedOne'),
    body: `<div class="lt-sealed">
      <div class="envelope sealed" aria-hidden="true"><span class="env-flap"></span><span class="env-seal">${icon('lock')}</span></div>
      <p class="lt-until"><b>${esc(formatLong(l.openOn))}</b><small>${esc(t('lt.daysLeft', n))} · ${esc(t('lt.writtenOn', formatShort(l.writtenOn)))}</small></p>
      <a class="btn ghost wide" href="${esc(calendarLink(l))}" target="_blank" rel="noopener">${icon('calendarPlus')} ${esc(t('lt.cal'))}</a>
      ${fresh ? `<button class="btn primary wide" data-a="ok">${esc(t('lt.done'))}</button>` : `<button class="menu-item danger" data-a="del">${icon('trash')}<span>${esc(t('lt.delete'))}</span></button>`}
    </div>`,
  });
  s.body.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'ok') s.close();
    if (a === 'del') {
      const ok = await confirmSheet({ title: t('lt.deleteQ'), message: t('lt.deleteMsg'), ok: t('ce.deleteOk'), danger: true });
      if (!ok) return;
      await deleteItem(K, l.id);
      s.close();
    }
  });
}

// ---------------- open / read ----------------
export async function openLetter(app, id) {
  const l = getItem(K, id);
  if (!l) return;
  if (isSealed(l)) return sealedSheet(l);
  const first = !l.openedAt;
  if (first) {
    await saveItem(K, { id, openedAt: Date.now() });
    app.sync.soon();
  }
  const s = openSheet({
    title: t('lt.fromPast'),
    className: 'letter-sheet',
    body: `<div class="lt-read ${first ? 'opening' : ''}">
      ${first ? `<div class="envelope" aria-hidden="true"><span class="env-flap"></span><span class="env-seal">${icon('lock')}</span></div>` : ''}
      <article class="letter-paper paper paper-krem">
        <div class="lp-head">${esc(formatLong(l.writtenOn))}</div>
        <div class="lp-body"></div>
      </article>
      <button class="menu-item danger" data-a="del">${icon('trash')}<span>${esc(t('lt.delete'))}</span></button>
    </div>`,
  });
  s.body.querySelector('.lp-body').textContent = l.text;
  s.body.addEventListener('click', async (e) => {
    if (e.target.closest('[data-a]')?.dataset.a !== 'del') return;
    const ok = await confirmSheet({ title: t('lt.deleteQ'), message: t('lt.deleteMsg'), ok: t('ce.deleteOk'), danger: true });
    if (!ok) return;
    await deleteItem(K, l.id);
    app.sync.soon();
    s.close();
  });
}

// the note on the first screen when a letter's day has come
export function dueBannerHtml() {
  const due = dueLetters();
  if (!due.length) return '';
  const l = due[0];
  return `<button class="letter-due" data-letter="${l.id}">
    <span class="ld-env" aria-hidden="true"></span>
    <span class="ld-text"><b>${esc(t('lt.arrived'))}</b><small>${esc(t('lt.writtenOn', formatShort(l.writtenOn)))}${due.length > 1 ? ' · ' + esc(t('lt.more', due.length - 1)) : ''}</small></span>
    ${icon('right', 'ld-go')}
  </button>`;
}

// ---------------- the letters page ----------------
export function renderLetters(root, app) {
  const view = h('<div class="view letters-view"></div>');
  root.appendChild(view);
  const today = todayStr();

  function draw() {
    const all = letterList();
    const due = all.filter((l) => !isSealed(l, today) && !l.openedAt);
    const sealed = all.filter((l) => isSealed(l, today));
    const opened = all.filter((l) => l.openedAt).sort((a, b) => b.openOn.localeCompare(a.openOn));
    const env = (l, cls) => `<button class="lt-item ${cls}" data-letter="${l.id}">
      <span class="lt-env" aria-hidden="true">${cls === 'sealed' ? icon('lock') : ''}</span>
      <span class="lt-info"><b>${esc(cls === 'sealed' ? t('lt.opensShort', formatShort(l.openOn)) : t('lt.writtenOn', formatShort(l.writtenOn)))}</b>
      <small>${esc(cls === 'sealed' ? t('lt.daysLeft', daysUntil(l.openOn)) + ' · ' + t('lt.writtenOn', formatShort(l.writtenOn)) : cls === 'due' ? t('lt.readyOne') : t('lt.openedOn', formatShort(l.openOn)))}</small></span></button>`;
    view.innerHTML = `
      <div class="ch-top">
        <button class="icon-btn" data-act="back" aria-label="${esc(t('common.back'))}">${icon('back')}</button>
        <span class="ch-kicker">${esc(t('lt.title'))}</span><span class="icon-btn" aria-hidden="true"></span>
      </div>
      <button class="btn primary wide lt-write" data-act="write">${icon('pen')} ${esc(t('lt.new'))}</button>
      ${due.length ? `<section class="block"><h3 class="block-title">${icon('sparkle')} ${esc(t('lt.secDue'))}</h3>${due.map((l) => env(l, 'due')).join('')}</section>` : ''}
      ${sealed.length ? `<section class="block"><h3 class="block-title">${icon('lock')} ${esc(t('lt.secSealed'))}</h3>${sealed.map((l) => env(l, 'sealed')).join('')}</section>` : ''}
      ${opened.length ? `<section class="block"><h3 class="block-title">${icon('mail')} ${esc(t('lt.secOpened'))}</h3>${opened.map((l) => env(l, 'opened')).join('')}</section>` : ''}
      ${all.length ? '' : `<div class="lt-empty"><div class="envelope" aria-hidden="true"><span class="env-flap"></span></div></div>`}`;
  }

  view.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'back') return app.back();
    if (act === 'write') return writeLetter(app);
    const l = e.target.closest('[data-letter]');
    if (l) openLetter(app, l.dataset.letter);
  });
  const unsub = onStoreChange((d) => {
    if (d.list === K || d.list === '*') draw();
  });
  draw();
  return () => unsub();
}
