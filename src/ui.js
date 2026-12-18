// UI helpers: icons, bottom sheets, confirm, toast.
import { h, esc, personKey, personHue, initials } from './util.js';
import { t, getLang } from './i18n.js';

const P = {
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  chart: '<path d="M4 19.5h16"/><path d="M5.5 15.5 10 11l3 3 5.5-6"/><circle cx="18.5" cy="8" r="1"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  pen: '<path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5 4 20z"/><path d="M13.5 7l3 3"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  left: '<path d="M14.5 6l-6 6 6 6"/>',
  right: '<path d="M9.5 6l6 6-6 6"/>',
  more: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  bold: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
  italic: '<path d="M10 5h8M6 19h8M14 5l-4 14"/>',
  underline: '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/>',
  heading: '<path d="M6 5v14M16 5v14M6 12h10"/><path d="M19.5 19v-5l-1.5 1"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.2V12l3.2 2"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  check: '<rect x="3.5" y="4" width="6" height="6" rx="1.2"/><path d="m4.8 7 1.4 1.4L8.6 5.6M13 7h7.5M13 17h7.5"/><rect x="3.5" y="14" width="6" height="6" rx="1.2"/>',
  quote: '<path d="M5 18c2.5-1 3.5-3 3.5-6V7H4v5h4.5M14 18c2.5-1 3.5-3 3.5-6V7H13v5h4.5"/>',
  highlight: '<path d="m9 14 7.5-7.5a2 2 0 0 1 3 3L12 17l-4 1z"/><path d="M4 21h9"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5-5 4 4 3-3 4.5 4.5"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  bulb: '<path d="M9 17.5h6M10 20.5h4"/><path d="M12 3.5a5.5 5.5 0 0 0-3.2 10c.6.5 1 1.2 1 2v.5h4.4V15.5c0-.8.4-1.5 1-2A5.5 5.5 0 0 0 12 3.5z"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.1-1.6-1.1-2.7 0-1 .8-1.6 1.8-1.6h2.2a3.8 3.8 0 0 0 3.8-3.9c0-4.1-3.8-7.1-8.5-7.1z"/><circle cx="7.5" cy="11" r="1.1"/><circle cx="10.5" cy="7.5" r="1.1"/><circle cx="15" cy="7.8" r="1.1"/>',
  undo: '<path d="M9 8H15a5 5 0 0 1 0 10H8"/><path d="m9 4-4 4 4 4"/>',
  redo: '<path d="M15 8H9a5 5 0 0 0 0 10h7"/><path d="m15 4 4 4-4 4"/>',
  trash: '<path d="M4.5 7h15M10 11v6M14 11v6M6 7l1 12.5h10L18 7M9.5 7V4.5h5V7"/>',
  cloud: '<path d="M7 18.5h10.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18.5z"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  book: '<path d="M5 4.5h11a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z"/><path d="M5 17.5a2 2 0 0 1 2-2h11"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  fire: '<path d="M12 21c-3.6 0-6-2.4-6-5.7 0-3.3 2.4-4.8 3.4-8.3.9 1.4 1.4 2.4 1.6 3.8C12.6 9 13.6 6.3 13.2 3c3 2.2 4.8 6.2 4.8 10.6C18 18 15.4 21 12 21z"/>',
  backspace: '<path d="M9 5h11v14H9l-6-7z"/><path d="m12.5 9.5 5 5M17.5 9.5l-5 5"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14"/>',
  upload: '<path d="M12 16V5M7 9.5l5-5 5 5M5 19.5h14"/>',
  share: '<path d="M12 14.5v-11M8 7.5l4-4 4 4"/><path d="M8.5 10.5H6v10h12v-10h-2.5"/>',
  plusbox: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.5v7M8.5 12h7"/>',
  refresh: '<path d="M19 12a7 7 0 1 1-2-4.9"/><path d="M19.5 4.5V8H16"/>',
  save: '<path d="M5 4.5h11.2l2.8 2.8V19.5H5z"/><path d="M8.5 4.5v4.5h6.5V4.5M8 19.5v-6h8v6"/>',
  type: '<path d="M4 18.5 8.5 6h1L14 18.5M5.6 14.5h6.8"/><path d="M15.5 11.2a2.6 2.6 0 0 1 4.6 1.6v5.7M20.1 15c-3.5-.6-5.1.4-5.1 2 0 1 .8 1.7 1.9 1.7 1.6 0 3.2-1.2 3.2-3.2"/>',
  layers: '<path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8z"/><path d="M3.5 12l8.5 4.5 8.5-4.5"/><path d="M3.5 16l8.5 4.5 8.5-4.5"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/>',
  flag: '<path d="M5.5 21V4"/><path d="M5.5 4.5h11l-2.2 4 2.2 4h-11"/>',
  coffee: '<path d="M4.5 9h12v5.5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M16.5 10.5h1.5a2.5 2.5 0 0 1 0 5h-1.8"/><path d="M8.5 3.5c-.8 1 .8 2-.1 3M12 3.5c-.8 1 .8 2-.1 3"/>',
  calendarPlus: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4M12 12.5v5M9.5 15h5"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M3 9h18M12 9v11M12 9c-1.5-3.5-5.5-4-5.5-1.5C6.5 9 12 9 12 9zm0 0c1.5-3.5 5.5-4 5.5-1.5C17.5 9 12 9 12 9z"/>',
  size: '<path d="M3.5 7.5V5.5h10v2M8.5 5.5V19M6.5 19h4"/><path d="M14.5 12.5V11h6.5v1.5M17.75 11v8M16.25 19h3"/>',
  user: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20.5a7 7 0 0 1 14 0"/>',
  star: '<path d="M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8L12 16.9l-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z"/>',
  hash: '<path d="M9.5 4 8 20M16 4l-1.5 16M5 9h15M4 15h15"/>',
  cloudsun: '<path d="M8 4.5v1.2M3.9 6.2l.9.9M2.5 10.5h1.2M12.1 7.1l.9-.9"/><path d="M5.6 12.6a3.5 3.5 0 1 1 6.2-3.2"/><path d="M8.5 19.5h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 8.5 19.5z"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="m16 10.5 5-3v9l-5-3z"/>',
  check2: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  sticker: '<path d="M14.5 20.5H7A3.5 3.5 0 0 1 3.5 17V7A3.5 3.5 0 0 1 7 3.5h10A3.5 3.5 0 0 1 20.5 7v7.5z"/><path d="M14.5 20.5v-3a3 3 0 0 1 3-3h3"/><path d="M9 9.5v.5M15 9.5v.5M8.8 13.6c.9.8 1.9 1.2 3.2 1.2"/>',
  wave: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/>',
  folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  sparkle: '<path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  brush: '<path d="M20 4.2c-2.6 1.4-6.9 5.6-8.8 8.4l1.9 1.9c2.8-1.9 7-6.2 8.4-8.8L20 4.2z"/><path d="M10.4 13.6c-2.2-.3-3.8 1.2-3.9 3.2-.1 1.4-.8 2.3-2 2.7 2.5 1.3 5.7.8 7-1.1.8-1.2.7-2.5-1.1-4.8z"/>',
  marker: '<path d="M14.5 4.5l5 5-7.8 7.8-5-5z"/><path d="M6.7 12.3 5 17.6l1.4 1.4 5.3-1.7"/><path d="M4 21h7"/>',
  eraser: '<path d="M8.5 19.5 3.8 14.8a1.6 1.6 0 0 1 0-2.3l8.7-8.7a1.6 1.6 0 0 1 2.3 0l5.4 5.4a1.6 1.6 0 0 1 0 2.3l-8.3 8z"/><path d="M8.5 19.5H20M7.8 8.5l7.7 7.7"/>',
  bucket: '<path d="M5 11.5 11.5 5l7 7-5.2 5.2a2 2 0 0 1-2.8 0L5.4 12.1"/><path d="M5 11.5h13.5"/><path d="M9 3.5l2.5 1.5"/><path d="M20.5 15.5c.9 1.3 1.4 2.3 1.4 3a1.4 1.4 0 0 1-2.8 0c0-.7.5-1.7 1.4-3z"/>',
  line: '<path d="M5 19 19 5"/><circle cx="5" cy="19" r="1.4"/><circle cx="19" cy="5" r="1.4"/>',
  square: '<rect x="4.5" y="4.5" width="15" height="15" rx="1.5"/>',
  circle: '<ellipse cx="12" cy="12" rx="8" ry="7.5"/>',
  pattern: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M3.5 9.2h17M3.5 14.8h17M9.2 3.5v17M14.8 3.5v17"/>',
};

// ID | EN switch; the screen showing it handles clicks on [data-lang] (app.setLang).
// animations off: the user's own switch (Atur → Tampilan, kept per device) or the system's "reduce motion"
export const calm = () => document.documentElement.dataset.motion === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const langToggle = (cls = '') =>
  `<div class="lang-toggle ${cls}" role="group" aria-label="Bahasa / Language">${['id', 'en']
    .map((l) => `<button class="${getLang() === l ? 'on' : ''}" data-lang="${l}" aria-pressed="${getLang() === l}">${l.toUpperCase()}</button>`)
    .join('')}</div>`;

export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
}

// the phone's back button closes something on the screen (a cover, draw mode) instead of leaving it
export function closeWatcher(onClose) {
  if (!('CloseWatcher' in window)) return null;
  try {
    const w = new window.CloseWatcher();
    w.onclose = onClose;
    return w;
  } catch {
    return null;
  }
}

// ---------- sideways-scrolling rows ----------
// Adds arrows on the edges of wrap (which holds the scroller) while there is more to see on that side.
// The arrows can be tapped. Returns { update, destroy }; call update after changing the row's content.
export function scrollHints(wrap, scroller) {
  wrap.classList.add('hs');
  wrap.insertAdjacentHTML(
    'beforeend',
    `<button type="button" class="hs-arrow left" data-hs="-1" tabindex="-1" aria-hidden="true">${icon('left')}</button><button type="button" class="hs-arrow right" data-hs="1" tabindex="-1" aria-hidden="true">${icon('right')}</button>`,
  );
  const update = () => {
    wrap.classList.toggle('more-left', scroller.scrollLeft > 4);
    wrap.classList.toggle('more-right', scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 4);
  };
  const onClick = (e) => {
    const a = e.target.closest('[data-hs]');
    if (a && a.parentElement === wrap) scroller.scrollBy({ left: Number(a.dataset.hs) * scroller.clientWidth * 0.7, behavior: calm() ? 'auto' : 'smooth' });
  };
  scroller.addEventListener('scroll', update, { passive: true });
  wrap.addEventListener('click', onClick);
  const ro = new ResizeObserver(update);
  ro.observe(scroller);
  update();
  return {
    update,
    destroy() {
      ro.disconnect();
      scroller.removeEventListener('scroll', update);
      wrap.removeEventListener('click', onClick);
    },
  };
}

// ---------- bottom sheet (uses <dialog> so focus/Esc/back work) ----------
export function openSheet({ title = '', body, className = '', onClose } = {}) {
  const dlg = h(`<dialog class="sheet ${className}">
    <div class="sheet-grip" aria-hidden="true"></div>
    <header class="sheet-head"><h2>${esc(title)}</h2>
      <button class="icon-btn sheet-x" aria-label="${t('common.close')}">${icon('close')}</button></header>
    <div class="sheet-body"></div>
  </dialog>`);
  const bodyEl = dlg.querySelector('.sheet-body');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body) bodyEl.appendChild(body);
  document.body.appendChild(dlg);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    dlg.classList.add('closing');
    setTimeout(() => {
      try {
        dlg.close();
      } catch {
        /* ignore */
      }
      dlg.remove();
      onClose?.();
    }, 160);
  };
  dlg.querySelector('.sheet-x').addEventListener('click', close);
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) close(); // backdrop
  });
  dlg.showModal();
  return { el: dlg, body: bodyEl, close };
}

// ---------- month + year picker ----------
// month and max are 'YYYY-MM'. Months after max can't be picked. onPick gets 'YYYY-MM'.
export function monthPicker({ month, max, minYear = 2000, onPick }) {
  let year = Number(month.slice(0, 4));
  const maxYear = Number(max.slice(0, 4));
  minYear = Math.min(minYear, year);
  const body = h('<div class="mp"></div>');
  const sheet = openSheet({ title: t('pick.title'), body, className: 'mp-sheet' });
  const paint = () => {
    const months = t('date.monthsShort');
    body.innerHTML = `
      <div class="mp-year">
        <button class="icon-btn" data-y="-1" aria-label="${esc(t('pick.prevYear'))}" ${year <= minYear ? 'disabled' : ''}>${icon('left')}</button>
        <strong aria-live="polite">${year}</strong>
        <button class="icon-btn" data-y="1" aria-label="${esc(t('pick.nextYear'))}" ${year >= maxYear ? 'disabled' : ''}>${icon('right')}</button>
      </div>
      <div class="mp-grid">${months
        .map((name, i) => {
          const key = `${year}-${String(i + 1).padStart(2, '0')}`;
          return `<button class="mp-m ${key === month ? 'on' : ''} ${key === max ? 'now' : ''}" data-m="${key}" ${key > max ? 'disabled' : ''} aria-label="${esc(t('date.months')[i])} ${year}">${esc(name)}</button>`;
        })
        .join('')}</div>
      ${month !== max ? `<button class="btn ghost wide" data-m="${max}">${esc(t('home.thisMonth'))}</button>` : ''}`;
  };
  paint();
  body.addEventListener('click', (e) => {
    const y = e.target.closest('[data-y]');
    if (y && !y.disabled) {
      year += Number(y.dataset.y);
      return paint();
    }
    const m = e.target.closest('[data-m]');
    if (m && !m.disabled) {
      sheet.close();
      onPick(m.dataset.m);
    }
  });
  return sheet;
}

export function confirmSheet({ title, message, ok = t('common.yes'), cancel = t('common.cancel'), danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    const s = openSheet({
      title,
      body: `${message ? `<p class="sheet-msg">${message}</p>` : ''}
        <div class="sheet-actions"><button class="btn ghost" data-a="no">${esc(cancel)}</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" data-a="yes">${esc(ok)}</button></div>`,
      onClose: () => resolve(result),
    });
    s.body.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      result = a === 'yes';
      s.close();
    });
  });
}

export function promptSheet({ title, label, value = '', ok = t('common.save'), placeholder = '', maxlength = 40 }) {
  return new Promise((resolve) => {
    let result = null;
    const s = openSheet({
      title,
      body: `<form class="stack">
        <label class="field"><span>${esc(label)}</span>
        <input name="v" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="${maxlength}" autocomplete="off" required></label>
        <div class="sheet-actions"><button type="button" class="btn ghost" data-a="no">${esc(t('common.cancel'))}</button>
        <button class="btn primary">${esc(ok)}</button></div></form>`,
      onClose: () => resolve(result),
    });
    const form = s.body.querySelector('form');
    const input = form.querySelector('input');
    setTimeout(() => input.focus(), 50);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      result = input.value.trim() || null;
      s.close();
    });
    form.querySelector('[data-a=no]').addEventListener('click', () => s.close());
  });
}

// ---------- people ----------
// A person chip: a round badge with their initials in a colour of their own, then the name.
export function personChip(name, extra = '', cls = 'tag', attrs = '', tag = 'span') {
  const key = personKey(name);
  return `<${tag} class="${cls} pchip" style="--ph:${personHue(key)}" ${attrs}>${avatar(name)}<span class="pc-name">${esc(name)}</span>${extra}</${tag}>`;
}
export const avatar = (name, cls = '') => `<span class="pav ${cls}" style="--ph:${personHue(personKey(name))}" aria-hidden="true">${esc(initials(name))}</span>`;

// ---------- toast ----------
let toastEl = null;
let toastTimer = null;
export function toast(msg, ms = 2600) {
  if (!toastEl) {
    toastEl = h('<div class="toast" role="status" aria-live="polite"></div>');
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}
