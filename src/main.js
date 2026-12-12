import '@fontsource/caveat/500.css';
import '@fontsource/caveat/700.css';
import '@fontsource/lora/400.css';
import '@fontsource/lora/400-italic.css';
import '@fontsource/lora/600.css';
import '@fontsource-variable/nunito/index.css';
import '@fontsource/patrick-hand/400.css';
import '@fontsource/indie-flower/400.css';
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/700.css';
import './styles.css';

import { h, esc, todayStr, isDateStr } from './util.js';
import { initStore, liveBooks, getBook, getItem, createBook, syncAdapter, pendingCount, onStoreChange, resetSyncState, wipeAll, relabelAutoBooks, getMedia, gcMedia } from './store.js';
import { t, getLang, setLang, locale } from './i18n.js';
import * as google from './google.js';
import { createDrive } from './drive.js';
import { createSyncManager } from './sync.js';
import { hasPin, clearPin, autoLockMs } from './pin.js';
import { showPinPad, forgotPinFlow } from './lock.js';
import { icon, openSheet, toast, langToggle } from './ui.js';
import { setVideoSource } from './video.js';
import { renderHome } from './views/home.js';
import { renderEntry } from './views/entry.js';
import { renderSearch } from './views/search.js';
import { renderStats } from './views/stats.js';
import { renderSettings } from './views/settings.js';
import { renderShelf } from './views/shelf.js';
import { renderChapter, tagOldChapters, chapterList, chapterBook } from './views/chapter.js';
import { renderLetters } from './views/letters.js';
import { renderRecap } from './views/recap.js';
import { renderSideCal } from './views/sidecal.js';
import { applyCover } from './cover.js';
import { showTour, closeTour } from './tour.js';
import { canInstall, install, onInstallChange } from './install.js';

const root = document.getElementById('app');

// ---------------- look (theme + text size) ----------------
const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
function applyLook() {
  const theme = localStorage.getItem('lembar.theme') || 'auto';
  const dark = theme === 'dark' || (theme === 'auto' && darkMq.matches);
  document.documentElement.dataset.mode = dark ? 'dark' : 'light';
  document.documentElement.dataset.size = localStorage.getItem('lembar.size') || 'm';
  document.documentElement.dataset.motion = localStorage.getItem('lembar.motion') === 'off' ? 'off' : 'on';
  document.querySelectorAll('meta[name=theme-color]').forEach((x) => x.remove());
  const m = document.createElement('meta');
  m.name = 'theme-color';
  m.content = dark ? '#1c1713' : '#efe6d6';
  document.head.appendChild(m);
}
darkMq.addEventListener?.('change', applyLook);
applyLook();

// Keep the editor toolbar above the on-screen keyboard where the browser doesn't resize for it (iOS).
if (window.visualViewport) {
  const vv = window.visualViewport;
  const onVV = () => {
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty('--kb', kb + 'px');
    document.documentElement.classList.toggle('kb-open', kb > 80);
  };
  vv.addEventListener('resize', onVV);
  vv.addEventListener('scroll', onVV);
}

// ---------------- app state ----------------
const app = {
  bookId: null,
  month: todayStr().slice(0, 7),
  sync: null,
  go: (hash, opts) => go(hash, opts),
  back() {
    if (depth() > 0) history.back();
    else go(homeHash());
  },
  setBook(id) {
    if (!getBook(id)) return;
    app.bookId = id;
    localStorage.setItem('lembar.book', id);
    renderHeader();
  },
  applyLook,
  showTour: () => maybeTour(0),
  shortcuts: () => shortcutsSheet(),
  async install() {
    const r = await install();
    if (r === 'ios') iosInstallSteps();
  },
  async setLang(l) {
    if (l === getLang()) return;
    setLang(l);
    await relabelAutoBooks();
    renderShellText();
    route();
  },
  async connectGoogle() {
    await google.connect();
    renderHeader();
    await app.sync.run({ interactive: false });
    const s = app.sync.state();
    if (s.status === 'ok') toast(s.lastStats?.down ? t('toast.connectedDown', s.lastStats.down) : t('toast.connected'), 3500);
  },
  async signOut(wipe) {
    google.disconnect();
    if (wipe) await wipeAll();
    else await resetSyncState();
    ensureBook();
    app.sync.refresh();
    renderHeader();
    toast(wipe ? t('toast.outWiped') : t('toast.outKept'));
  },
};

function ensureBook() {
  if (!getBook(app.bookId)) app.bookId = liveBooks()[0]?.id || null;
}

// ---------------- shell ----------------
const shell = h(`<div class="shell">
  <header class="appbar">
    <button class="book-switch"></button>
    <span class="lang-slot"></span>
    <button class="sync-chip" aria-live="polite"></button>
  </header>
  <div class="install-bar" hidden>
    <img class="ib-icon" src="/icon-192.png" alt="">
    <span class="ib-text"></span>
    <button class="btn primary ib-go"></button>
    <button class="icon-btn ib-x">${icon('close')}</button>
  </div>
  <main class="main"></main>
  <nav class="tabbar"></nav>
</div>`);
const main = shell.querySelector('.main');
const bookBtn = shell.querySelector('.book-switch');
const chip = shell.querySelector('.sync-chip');
const tabbar = shell.querySelector('.tabbar');
const langSlot = shell.querySelector('.lang-slot');
langSlot.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lang]');
  if (b) app.setLang(b.dataset.lang);
});
const TABS = [
  ['rak', '#/rak', 'book', 'tab.shelf'],
  ['home', '#/', 'calendar', 'tab.home'],
  ['cari', '#/cari', 'search', 'tab.search'],
  ['mood', '#/mood', 'chart', 'tab.mood'],
  ['atur', '#/atur', 'settings', 'tab.settings'],
];

// everything in the frame that has words (called again after a language switch)
function renderShellText() {
  bookBtn.setAttribute('aria-label', t('shell.switchBook'));
  tabbar.setAttribute('aria-label', t('shell.nav'));
  langSlot.innerHTML = langToggle('mini');
  tabbar.innerHTML = `<span class="tb-brand" aria-hidden="true"><img src="/icon-192.png" alt="">My Inner Space</span>` + TABS.map(([id, href, ic, key]) => `<a href="${href}" data-tab="${id}" title="${esc(t(key))}">${icon(ic)}<span>${esc(t(key))}</span></a>`).join('');
  renderHeader();
  renderInstallBar();
  if (app.sync) renderChip(app.sync.state());
}

// ---------------- install as an app ----------------
// A slim bar on every screen while the browser can install the app, except the writing page and
// the full-screen recap (it would push the paper down while typing); × hides it for good (Atur keeps a button).
const NO_INSTALL_BAR = new Set(['tulis', 'rekap']);
const installBar = shell.querySelector('.install-bar');
function renderInstallBar() {
  installBar.querySelector('.ib-text').textContent = t('inst.bar');
  installBar.querySelector('.ib-go').textContent = t('inst.go');
  installBar.querySelector('.ib-x').setAttribute('aria-label', t('inst.hide'));
  installBar.hidden = !(canInstall() && !localStorage.getItem('lembar.installHide') && current && !NO_INSTALL_BAR.has(current.name));
}
installBar.addEventListener('click', (e) => {
  if (e.target.closest('.ib-go')) app.install();
  if (e.target.closest('.ib-x')) {
    localStorage.setItem('lembar.installHide', '1');
    renderInstallBar();
  }
});
onInstallChange((what) => {
  renderInstallBar();
  if (what === 'installed') toast(t('inst.done'));
});
function iosInstallSteps() {
  openSheet({
    title: t('inst.iosTitle'),
    body: `<ol class="inst-steps">
      <li><span class="is-n">1</span><span>${t('inst.ios1')}</span>${icon('share')}</li>
      <li><span class="is-n">2</span><span>${t('inst.ios2')}</span>${icon('plusbox')}</li></ol>`,
  });
}

// the life chapter whose page is open, if any
const openChapterId = () => (location.hash.match(/^#\/bab\/([^/?]+)/) || [])[1];

// the name up top: the open chapter's on a chapter page (the menu ticks it too), else the book's
function renderHeader() {
  const ch = openChapterId() && getItem('chapters', openChapterId());
  const b = ch ? chapterBook(ch) : getBook(app.bookId);
  if (!b) return;
  bookBtn.innerHTML = `<span class="book-spine"></span><span class="bs-name">${esc(b.name)}</span>${icon('down', 'bs-caret')}`;
  applyCover(bookBtn.querySelector('.book-spine'), b);
}

function renderChip(s) {
  const map = {
    local: [icon('save'), t('chip.local'), 'local'],
    syncing: ['<span class="spin"></span>', s.progress?.total > 2 ? t('chip.syncingN', s.progress.done, s.progress.total) : t('chip.syncing'), 'busy'],
    ok: [icon('cloud'), s.pending ? t('chip.waiting') : t('chip.saved'), 'ok'],
    'needs-tap': [icon('cloud'), t('chip.tap'), 'warn'],
    offline: [icon('cloud'), t('chip.offline'), 'muted'],
    error: s.error?.network && s.retrying ? [icon('cloud'), t('chip.retry'), 'muted'] : [icon('cloud'), t('chip.error'), 'warn'],
  };
  const [ic, text, cls] = map[s.status] || map.local;
  chip.className = `sync-chip ${cls}`;
  chip.innerHTML = `${ic}<span>${text}</span>`;
  chip.title = s.status === 'ok' && s.lastSync ? t('chip.last', new Date(s.lastSync).toLocaleTimeString(locale())) : '';
}

// "Di HP ini": say what it means instead of jumping straight to settings
function explainLocal() {
  const can = google.isConfigured();
  const sh = openSheet({
    title: t('local.title'),
    body: `<p class="sheet-msg">${t('local.msg')}</p>
      <p class="sheet-msg">${can ? t('local.can') : t('local.cannot')}</p>
      ${can ? `<button class="btn google wide" data-a="google"><span class="g-logo">G</span> ${esc(t('acc.signIn'))}</button>` : ''}
      <button class="btn ghost wide" data-a="atur">${esc(t('local.openSettings'))}</button>`,
  });
  if (can) google.armSignIn(sh.body);
  sh.body.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-a]')?.dataset.a;
    if (!act) return;
    sh.close();
    if (act === 'atur') return app.go('#/atur');
    try {
      await app.connectGoogle();
    } catch (err) {
      toast(err.message || t('g.failed'), 4000);
    }
  });
}

chip.addEventListener('click', () => {
  const s = app.sync.state();
  if (s.status === 'local') return explainLocal();
  app.sync.run({ interactive: true }).then(() => {
    const st = app.sync.state();
    if (st.status === 'ok') toast(st.lastStats && (st.lastStats.down || st.lastStats.up) ? t('toast.synced', st.lastStats.up, st.lastStats.down) : t('toast.allSynced'));
    if (st.status === 'error') toast(st.error?.message || t('chip.error'), 4000);
  });
});

// the book list sheet, with the life chapters under the books; each says what it is (diary, dream
// journal, chapter). Picking a book re-opens the current screen (a page opens the same date in that
// book); picking a chapter opens its page.
const kindBadge = (kind) => {
  const [ic, key] = { diary: ['pen', 'kind.diary'], dream: ['sparkle', 'kind.dream'], sketch: ['brush', 'kind.sketch'], chapter: ['layers', 'kind.chapter'] }[kind];
  return `<span class="kind-badge k-${kind}">${icon(ic)}${esc(t(key))}</span>`;
};
function pickBook() {
  const books = liveBooks();
  const chapters = chapterList();
  const onChapter = openChapterId();
  const row = (attr, id, name, kind, current) => `<button class="menu-item pick-row ${current ? 'current' : ''}" ${attr}="${id}">
        <span class="book-spine" data-spof="${id}"></span><span class="pr-name">${esc(name)}</span>${kindBadge(kind)}</button>`;
  const s = openSheet({
    title: t(chapters.length ? 'shell.booksChapters' : 'set.books'),
    body: `<div class="menu">${books.map((b) => row('data-book', b.id, b.name, b.kind === 'dream' || b.kind === 'sketch' ? b.kind : 'diary', b.id === app.bookId && !onChapter)).join('')}
      ${chapters.length ? `<hr class="pick-sep">${chapters.map((ch) => row('data-chapter', ch.id, ch.title, 'chapter', ch.id === onChapter)).join('')}` : ''}
      <a class="menu-item" href="#/rak">${icon('book')}<span>${esc(t('shell.toShelf'))}<small>${esc(t('shell.toShelfSub'))}</small></span></a></div>`,
  });
  for (const b of books) applyCover(s.body.querySelector(`[data-spof="${b.id}"]`), b);
  for (const ch of chapters) applyCover(s.body.querySelector(`[data-spof="${ch.id}"]`), chapterBook(ch));
  s.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-book]');
    const ch = e.target.closest('[data-chapter]');
    if (b) {
      app.setBook(b.dataset.book);
      if (onChapter) go('#/');
      else route();
    }
    if (ch) go(`#/bab/${ch.dataset.chapter}`);
    if (b || ch || e.target.closest('a')) s.close();
  });
}
app.pickBook = pickBook;
bookBtn.addEventListener('click', () => pickBook());

// ---------------- history: the phone's back button works like an app's ----------------
// The history stays short: start screen → another tab → a page (→ what a page links to).
// Back from a tab lands on the start screen; back on the start screen leaves the app.
const homeView = () => (localStorage.getItem('lembar.start') === 'rak' ? 'rak' : 'home');
const homeHash = () => (homeView() === 'rak' ? '#/rak' : '#/');
const viewOf = (hash) => (hash || '').replace(/^#\/?/, '').split(/[/?]/)[0] || 'home';
const depth = () => history.state?.d ?? 0;
let quiet = 0; // stepping back several entries at once; the stops on the way aren't shown

function jumpBack(to) {
  const d = depth();
  if (d <= to) return Promise.resolve();
  quiet++;
  return new Promise((res) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener('popstate', done);
      res();
    };
    const timer = setTimeout(done, 700);
    window.addEventListener('popstate', done);
    history.go(to - d);
  }).finally(() => quiet--);
}

function setHash(hash, push) {
  const d = depth();
  if (push) history.pushState({ d: d + 1 }, '', hash);
  else history.replaceState({ d }, '', hash);
  route();
}

// moves inside the app: open a page, follow a link on a screen
async function go(hash, { replace = false } = {}) {
  if (location.hash === hash) return route();
  const to = viewOf(hash);
  if (to === homeView() && !hash.includes('?')) {
    await jumpBack(0);
    if (location.hash !== hash) history.replaceState({ d: depth() }, '', hash);
    return route();
  }
  setHash(hash, !(replace || (to === 'tulis' && viewOf(location.hash) === 'tulis')));
}

// the tab bar: tabs replace each other instead of piling up
async function switchTab(hash) {
  if (location.hash === hash) return;
  if (viewOf(hash) === homeView()) return go(hash);
  await jumpBack(1);
  setHash(hash, depth() === 0);
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#/"]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  switchTab(a.getAttribute('href'));
});

// the start screen is always the bottom entry, so back from anywhere ends there
function seedHistory() {
  if (history.state?.d != null) return;
  const want = location.hash && location.hash !== '#' ? location.hash : homeHash();
  if (viewOf(want) === homeView() && !want.includes('?')) return history.replaceState({ d: 0 }, '', want);
  history.replaceState({ d: 0 }, '', homeHash());
  history.pushState({ d: 1 }, '', want);
}

// ---------------- router ----------------
let current = null; // { name, cleanup, redraw }
let routing = Promise.resolve();
let routedHash = null;

function route() {
  routedHash = location.hash;
  routing = routing.then(doRoute).catch((e) => console.error(e));
}

async function doRoute() {
  const [path, qs] = (location.hash.replace(/^#/, '') || '/').split('?');
  const params = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean);
  ensureBook();

  closeTour();
  if (current?.cleanup) await current.cleanup();
  current = null;
  main.innerHTML = '';
  window.scrollTo(0, 0);

  let name = parts[0] || 'home';
  if (name === 'mimpi' || name === 'hari-ini') {
    let b = name === 'mimpi' ? liveBooks().find((x) => x.kind === 'dream') : getBook(app.bookId);
    if (!b) b = await createBook({ name: t('book.dream'), kind: 'dream' });
    app.setBook(b.id);
    go(`#/tulis/${todayStr()}`, { replace: true });
    return;
  }
  if (name === 'tulis') {
    const date = parts[1];
    if (!isDateStr(date) || date > todayStr()) {
      go('#/', { replace: true });
      return;
    }
    app.month = date.slice(0, 7);
    const split = h('<div class="split"><aside class="split-side"></aside><div class="split-main"></div></div>');
    main.appendChild(split);
    const sideDone = renderSideCal(split.querySelector('.split-side'), app, date);
    const entryDone = renderEntry(split.querySelector('.split-main'), app, date);
    current = {
      name,
      cleanup: async () => {
        sideDone();
        await entryDone();
      },
    };
  } else if (name === 'cari') {
    renderSearch(main, app, params.get('q') || '', { person: params.get('p'), fav: params.get('fav') === '1' });
    current = { name };
  } else if (name === 'mood') {
    const v = renderStats(main, app);
    current = { name, redraw: v.redraw, cleanup: v.cleanup };
  } else if (name === 'rak') {
    const v = renderShelf(main, app);
    current = { name, redraw: v.redraw, cleanup: v.cleanup };
  } else if (name === 'bab' && parts[1]) {
    current = { name, cleanup: renderChapter(main, app, parts[1]) };
  } else if (name === 'surat') {
    current = { name, cleanup: renderLetters(main, app) };
  } else if (name === 'rekap' && /^\d{4}$/.test(parts[1] || '')) {
    current = { name, cleanup: renderRecap(main, app, parts[1]) };
  } else if (name === 'atur') {
    const v = renderSettings(main, app);
    current = { name, redraw: v.redraw, cleanup: v.cleanup };
  } else {
    name = 'home';
    const v = renderHome(main, app);
    current = { name, redraw: v.redraw };
  }
  shell.dataset.view = name;
  const tab = { bab: 'rak', surat: 'rak', rekap: 'mood' }[name] || name;
  for (const a of shell.querySelectorAll('[data-tab]')) a.classList.toggle('on', a.dataset.tab === tab);
  renderHeader();
  renderInstallBar();
  maybeTour();
}

// ---------------- first-visit tutorial ----------------
// Once per screen, after it has settled, when nothing else is on top of it.
let tourTimer = null;
function maybeTour(delay = 650) {
  clearTimeout(tourTimer);
  tourTimer = setTimeout(() => {
    if (!current || locked || closeWelcome || document.querySelector('dialog[open], .stage, .welcome')) return;
    showTour(current.name);
  }, delay);
}

// ---------------- keyboard (PC, tablet with a keyboard) ----------------
//   /  or Ctrl+K   search          N   write today        ← →   previous / next month
//   ?              this list       Ctrl+S on a page: save now (in entry.js)      Esc closes sheets
const typing = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
async function openSearch() {
  if (current?.name !== 'cari') await switchTab('#/cari');
  await routing;
  main.querySelector('.search-box input')?.focus();
}
function shortcutsSheet() {
  const mod = MAC ? '⌘' : 'Ctrl';
  const k = (...keys) => keys.map((x) => `<kbd>${esc(x)}</kbd>`).join(' ');
  const rows = [
    [`${k('/')} · ${k(mod, 'K')}`, t('kb.search')],
    [k('N'), t('kb.write')],
    [`${k('←')} ${k('→')}`, t('kb.month')],
    [k(mod, 'S'), t('kb.save')],
    [k('Esc'), t('kb.close')],
    [k('?'), t('kb.help')],
  ];
  openSheet({ title: t('kb.title'), body: `<dl class="kb-list">${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>` });
}
document.addEventListener('keydown', (e) => {
  if (locked || e.defaultPrevented || e.isComposing) return;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const busy = document.querySelector('dialog[open], .stage, .recap-view, .welcome');
  if (mod && !e.altKey && !e.shiftKey && key === 'k') {
    e.preventDefault();
    if (!busy) openSearch();
    return;
  }
  if (busy || mod || e.altKey || typing(e.target)) return;
  if (key === '/') {
    e.preventDefault();
    openSearch();
  } else if (key === '?') {
    e.preventDefault();
    shortcutsSheet();
  } else if (key === 'n' && current?.name !== 'tulis') {
    e.preventDefault();
    go(`#/tulis/${todayStr()}`);
  } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const b = main.querySelector(`[data-act=${key === 'ArrowLeft' ? 'prev' : 'next'}]`);
    if (b && !b.disabled) {
      e.preventDefault();
      b.click();
    }
  }
});

// back/forward (the phone's back button) and typed addresses
window.addEventListener('hashchange', () => {
  if (quiet || location.hash === routedHash) return;
  route();
});

// redraw list-like views when data changes (e.g. after a sync)
let redrawTimer = null;
onStoreChange((d) => {
  if (d.books) ensureBook();
  if (d.books || d.list === 'chapters' || d.list === '*') renderHeader();
  clearTimeout(redrawTimer);
  redrawTimer = setTimeout(() => {
    if (current?.redraw && current.name !== 'atur' && current.name !== 'rak') current.redraw();
    else if (current?.name === 'atur' && d.books && d.remote) current.redraw();
  }, 120);
});

// ---------------- lock ----------------
let locked = false;
function lock() {
  if (locked || !hasPin()) return;
  locked = true;
  closeTour();
  document.documentElement.classList.add('is-locked');
  showPinPad({
    mode: 'unlock',
    onDone: () => {
      locked = false;
      document.documentElement.classList.remove('is-locked');
      maybeTour();
    },
    onForgot: (closePad) =>
      forgotPinFlow(
        {
          isConnected: google.isConnected,
          verify: google.verifySameAccount,
          wipe: async () => {
            await wipeAll();
            google.disconnect();
            ensureBook();
            route();
          },
          clearPin,
        },
        () => {
          closePad();
          locked = false;
          document.documentElement.classList.remove('is-locked');
        },
      ),
  });
}
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
    if (autoLockMs() === 0) lock();
  } else {
    if (hiddenAt && Date.now() - hiddenAt >= autoLockMs()) lock();
    if (google.canSync()) app.sync.soon();
  }
});

// ---------------- welcome (first run) ----------------
// The name and tagline are the brand: they stay in English in both languages.
const APP_NAME = 'My Inner Space';
const APP_TAGLINE = 'Every thought has a space.';
let closeWelcome = null; // set while the welcome screen is up
function welcome() {
  return new Promise((resolve) => {
    const el = h('<div class="welcome paper paper-garis"><div class="welcome-inner"></div></div>');
    closeWelcome = () => {
      closeWelcome = null;
      localStorage.setItem('lembar.welcomed', '1');
      el.classList.add('out');
      setTimeout(() => el.remove(), 250);
      resolve();
    };
    const inner = el.querySelector('.welcome-inner');
    const can = google.isConfigured();
    const paint = () => {
      inner.innerHTML = `
        ${langToggle('welcome-lang')}
        <h1 class="logo">${APP_NAME}</h1>
        <p class="brand-line">${APP_TAGLINE}</p>
        ${can ? `<button class="btn google wide" data-a="google"><span class="g-logo">G</span> ${esc(t('acc.signIn'))}</button>` : ''}
        <button class="btn ${can ? 'ghost' : 'primary'} wide" data-a="local">${esc(t('welcome.local'))}</button>
        <p class="hint center">${esc(can ? t('welcome.localHint') : t('welcome.localOnly'))}</p>`;
      google.armSignIn(inner);
    };
    paint();
    document.body.appendChild(el);
    el.addEventListener('click', async (e) => {
      const lang = e.target.closest('[data-lang]');
      if (lang) {
        await app.setLang(lang.dataset.lang);
        return paint();
      }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      if (a === 'google') {
        try {
          await app.connectGoogle();
        } catch (err) {
          toast(err.message || t('g.failed'), 4000);
          return;
        }
      }
      closeWelcome?.();
    });
  });
}

// ---------------- start ----------------
async function start() {
  setLang(getLang()); // sets <html lang>
  await initStore();
  setVideoSource(async (id) => (await getMedia(id)) || app.sync?.fetchMedia(id));
  gcMedia().catch(() => {}); // videos no page has used for a while
  await relabelAutoBooks(); // e.g. a book synced from a phone set to the other language
  await tagOldChapters().catch(() => {}); // chapters from before chapter tags
  app.bookId = localStorage.getItem('lembar.book');
  ensureBook();

  const drive = createDrive(() => google.currentTokenValue());
  app.sync = createSyncManager({ drive, store: syncAdapter, auth: google, pending: pendingCount });
  app.sync.subscribe(renderChip);
  onStoreChange((d) => {
    if (!d.remote) app.sync.soon();
    else if (d.list === 'chapters' || d.list === '*') tagOldChapters().catch(() => {}); // from a device on an older version
  });
  window.addEventListener('online', () => app.sync.soon());

  renderShellText();
  root.appendChild(shell);
  seedHistory();
  route();
  if (hasPin()) lock();
  // a Google sign-in that finished outside a tap's wait (this window went to Google's page, or the answer came late)
  google.onPageSignIn(async (acc, err, hash) => {
    if (err) return toast(err.message || t('g.failed'), 4000);
    localStorage.setItem('lembar.welcomed', '1');
    closeWelcome?.();
    if (hash && hash !== location.hash) go(hash);
    renderHeader();
    await app.sync.run({ interactive: false });
    const s = app.sync.state();
    if (s.status === 'ok') toast(s.lastStats?.down ? t('toast.connectedDown', s.lastStats.down) : t('toast.connected'), 3500);
  });
  if (google.pickUpPageSignIn()) localStorage.setItem('lembar.welcomed', '1');
  if (!localStorage.getItem('lembar.welcomed')) {
    await welcome();
    maybeTour(400);
  }

  if (google.isConnected()) {
    google.prepare(); // preload so a tap can open Google's popup instantly
    if (google.canSync()) app.sync.run();
  }

  if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

start().catch((e) => {
  console.error(e);
  root.innerHTML = `<div class="fatal"><h1>${esc(t('fatal.title'))}</h1><p>${esc(t('fatal.msg', e.message))}</p><p>${esc(t('fatal.reload'))}</p></div>`;
});

// exposed for automated tests only
if (import.meta.env.DEV) import('./store.js').then((store) => (window.__lembar = { app, google, store }));
