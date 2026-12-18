// First-visit tutorial: a short spotlight tour of a screen's main buttons, shown once per screen.
import { h, esc } from './util.js';
import { t } from './i18n.js';

const KEY = 'lembar.tour.';
export const tourSeen = (name) => !!localStorage.getItem(KEY + name);
export function resetTours() {
  for (const k of Object.keys(localStorage)) if (k.startsWith(KEY)) localStorage.removeItem(k);
}

// What each screen's tour points at. `el` is a selector (or a list, for one spotlight around
// several things); a step whose target isn't on screen is left out.
const TOURS = {
  home: [
    { el: '.cal', k: 'cal' },
    { el: '.fab', k: 'fab' },
    { el: '.appbar .book-switch', k: 'book' },
    { el: '.appbar .sync-chip', k: 'chip' },
  ],
  rak: [
    { el: '.bookcase', k: 'shelf' },
    { el: '.spine.add', k: 'newBook' },
    { el: '.ch-shelf', k: 'chapters' },
    { el: '.lt-shelf', k: 'letters' },
    { el: '.deco-btn', k: 'deco' },
  ],
  cari: [
    { el: '.search-box', k: 'search' },
    { el: '.filter-chips', k: 'filter' },
  ],
  mood: [
    { el: '.filter-row', k: 'month' },
    { el: '.tiles', k: 'tiles' },
  ],
  atur: [
    { el: '[data-tour=acc]', k: 'acc' },
    { el: '[data-tour=pin]', k: 'pin' },
    { el: '[data-tour=backup]', k: 'backup' },
  ],
  tulis: [
    { el: '.mood-btn', k: 'mood' },
    { el: '.fav-btn', k: 'fav' },
    { el: ['.tag-field:not(.people-field)', '.people-field'], k: 'tags' },
    { el: '[data-tool=timeline]', k: 'timeline' },
    { el: '.toolbar-inner', k: 'tools' },
  ],
};

const shown = (el) => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
const targets = (sel) => [].concat(sel).map((s) => document.querySelector(s)).filter(shown);

function unionRect(els) {
  const rs = els.map((e) => e.getBoundingClientRect());
  const left = Math.min(...rs.map((r) => r.left));
  const top = Math.min(...rs.map((r) => r.top));
  return { left, top, width: Math.max(...rs.map((r) => r.right)) - left, height: Math.max(...rs.map((r) => r.bottom)) - top };
}

let open = null;
export const tourOpen = () => !!open;
export function closeTour() {
  open?.end();
}

// Shows the tour for a screen once. Returns false if there's nothing to show.
export function showTour(name) {
  if (open || tourSeen(name) || !TOURS[name]) return false;
  const steps = TOURS[name].filter((s) => targets(s.el).length);
  if (!steps.length) return false;
  localStorage.setItem(KEY + name, '1');

  const dlg = h(`<dialog class="tour" aria-label="${esc(t('tour.label'))}">
    <div class="tour-hole"></div>
    <div class="tour-card">
      <div class="tour-dots" aria-hidden="true">${steps.map(() => '<i></i>').join('')}</div>
      <h2 class="tour-title"></h2>
      <p class="tour-text"></p>
      <div class="tour-btns">
        <button class="btn ghost" data-a="skip">${esc(t('tour.skip'))}</button>
        <button class="btn primary" data-a="next"></button>
      </div>
    </div>
  </dialog>`);
  const hole = dlg.querySelector('.tour-hole');
  const card = dlg.querySelector('.tour-card');
  const titleEl = dlg.querySelector('.tour-title');
  const textEl = dlg.querySelector('.tour-text');
  const nextBtn = dlg.querySelector('[data-a=next]');
  const skipBtn = dlg.querySelector('[data-a=skip]');
  let i = 0;
  let raf = 0;

  // spotlight the target and put the card where it fits: below it, above it, or at the bottom
  function place() {
    const els = targets(steps[i].el);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    card.style.top = card.style.bottom = '';
    if (!els.length) {
      Object.assign(hole.style, { left: vw / 2 + 'px', top: vh / 2 + 'px', width: '0px', height: '0px' });
      card.style.top = Math.max(12, (vh - card.offsetHeight) / 2) + 'px';
      return;
    }
    const pad = 6;
    const r = unionRect(els);
    const box = {
      left: Math.max(4, r.left - pad),
      top: Math.max(4, r.top - pad),
      right: Math.min(vw - 4, r.left + r.width + pad),
      bottom: Math.min(vh - 4, r.top + r.height + pad),
    };
    Object.assign(hole.style, { left: box.left + 'px', top: box.top + 'px', width: box.right - box.left + 'px', height: box.bottom - box.top + 'px' });
    const ch = card.offsetHeight;
    const gap = 14;
    const below = vh - box.bottom - gap;
    const above = box.top - gap;
    if (below >= ch + 12 && below >= above) card.style.top = box.bottom + gap + 'px';
    else if (above >= ch + 12) card.style.bottom = vh - box.top + gap + 'px';
    else card.style.bottom = 'calc(14px + env(safe-area-inset-bottom, 0px))';
  }
  const replace = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(place);
  };

  function paint() {
    const s = steps[i];
    titleEl.textContent = t(`tour.${name}.${s.k}`);
    textEl.textContent = t(`tour.${name}.${s.k}.txt`);
    nextBtn.textContent = i === steps.length - 1 ? t('tour.done') : t('tour.next');
    skipBtn.hidden = i === steps.length - 1;
    dlg.querySelectorAll('.tour-dots i').forEach((d, n) => d.classList.toggle('on', n === i));
    dlg.querySelector('.tour-dots').hidden = steps.length < 2;
    const els = targets(s.el);
    const r = els.length && unionRect(els);
    if (r && (r.top < 60 || r.top + r.height > window.innerHeight - 80)) els[0].scrollIntoView({ block: 'center' });
    card.classList.remove('in');
    void card.offsetWidth;
    card.classList.add('in');
    place();
  }

  function end() {
    if (!open) return;
    open = null;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', replace);
    window.removeEventListener('scroll', replace, true);
    dlg.classList.add('out');
    setTimeout(() => {
      try {
        dlg.close();
      } catch {
        /* ignore */
      }
      dlg.remove();
    }, 180);
  }

  dlg.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'skip') end();
    if (a === 'next') {
      if (i === steps.length - 1) return end();
      i++;
      paint();
    }
  });
  // Esc, or the phone's back button
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    end();
  });
  window.addEventListener('resize', replace);
  window.addEventListener('scroll', replace, true);

  open = { end };
  document.body.appendChild(dlg);
  dlg.showModal();
  nextBtn.focus();
  paint();
  return true;
}
