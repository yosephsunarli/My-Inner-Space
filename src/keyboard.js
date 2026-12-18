// The on-screen keyboard. Android makes the page smaller for it, iOS lays it over the page; either way
// the line being written has to stay in sight, above the keyboard and the editor's toolbar.
const NOT_TEXT = /^(button|submit|reset|checkbox|radio|range|color|file|image|date|month|time)$/;
const isField = (el) => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !NOT_TEXT.test(el.type)));

// Where to scroll so that a line (top, bottom) sits well between `from` and `to`. While typing, only
// when the line is out of sight or about to be. When the keyboard has just opened (`settle`), a line in
// the lower half moves up, so there is room to write on.
export function scrollFor({ top, bottom, from, to, settle = false }) {
  const room = to - from;
  const high = bottom - top;
  if (room <= 0) return 0;
  const gap = Math.min(high, Math.max(0, (room - high) / 2));
  if (top < from + 4) return Math.round(top - from - gap);
  if (bottom + gap / 2 > to) return Math.round(settle ? top - from - room * 0.35 : bottom + gap - to);
  if (settle && bottom > from + room * 0.6) return Math.round(top - from - room * 0.35);
  return 0;
}

// the line the cursor is on inside a textarea: the same words in a copy that can be measured
const COPY = ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'textTransform', 'tabSize'];
function areaLine(el) {
  const cs = getComputedStyle(el);
  const copy = document.createElement('div');
  for (const k of COPY) copy.style[k] = cs[k];
  copy.style.cssText += ';position:absolute;visibility:hidden;left:-9999px;top:0;white-space:pre-wrap;overflow-wrap:break-word;';
  copy.textContent = el.value.slice(0, el.selectionEnd ?? el.value.length);
  const mark = document.createElement('span');
  mark.textContent = '\u200b';
  copy.append(mark);
  document.body.append(copy);
  const top = el.getBoundingClientRect().top + mark.offsetTop - el.scrollTop;
  const bottom = top + mark.offsetHeight;
  copy.remove();
  return { top, bottom };
}

function lineOf(el) {
  if (el.tagName === 'TEXTAREA') return areaLine(el);
  if (!el.isContentEditable) return el.getBoundingClientRect();
  const sel = getSelection();
  if (!sel.rangeCount || !el.contains(sel.focusNode)) return null;
  const r = document.createRange();
  r.setStart(sel.focusNode, sel.focusOffset);
  const box = r.getClientRects()[0];
  if (box?.height) return box;
  // an empty line has no box of its own
  let n = sel.focusNode.nodeType === 1 ? sel.focusNode.childNodes[sel.focusOffset] || sel.focusNode : sel.focusNode.parentElement;
  if (n.nodeType !== 1) n = n.parentElement;
  if (n === el) return null;
  const b = n.getBoundingClientRect();
  const lh = parseFloat(getComputedStyle(n).lineHeight) || 24;
  return { top: b.top, bottom: Math.min(b.bottom, b.top + lh) };
}

function scrollerOf(el) {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null; // the page itself
}

function keepInSight(settle) {
  const el = document.activeElement;
  if (!isField(el)) return;
  const line = lineOf(el);
  if (!line) return;
  const vv = window.visualViewport;
  let from = vv ? vv.offsetTop : 0;
  let to = from + (vv ? vv.height : innerHeight);
  const box = scrollerOf(el);
  if (box) {
    const b = box.getBoundingClientRect();
    const head = box.querySelector(':scope > .sheet-head');
    from = Math.max(from, b.top + (head ? head.offsetHeight : 0));
    to = Math.min(to, b.bottom);
  }
  if (!el.closest('dialog')) {
    const bar = document.querySelector('.topbar');
    if (bar) from = Math.max(from, bar.getBoundingClientRect().bottom);
    const tools = document.querySelector('.toolbar');
    if (tools?.offsetHeight) to = Math.min(to, tools.getBoundingClientRect().top);
  }
  const by = scrollFor({ top: line.top, bottom: line.bottom, from, to, settle });
  if (by) (box || window).scrollBy({ top: by, behavior: 'instant' });
}

export function watchKeyboard() {
  const root = document.documentElement;
  const vv = window.visualViewport;
  const touch = matchMedia('(pointer: coarse)');
  let last = vv ? vv.height : innerHeight;
  let full = last; // the height without a keyboard
  let wide = innerWidth;
  let settleUntil = 0;
  let pressing = false;
  let frame = 0;
  let timers = [];

  const keep = () => {
    if (frame || !touch.matches) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      keepInSight(performance.now() < settleUntil);
    });
  };
  // the keyboard slides in over a moment: look again until it stands still
  const settle = () => {
    settleUntil = performance.now() + 900;
    timers.forEach(clearTimeout);
    timers = [60, 250, 450, 800].map((ms) => setTimeout(keep, ms));
  };
  const calm = () => {
    settleUntil = 0;
    timers.forEach(clearTimeout);
  };

  const measure = () => {
    const high = vv.height;
    if (innerWidth !== wide) full = 0; // turned around
    wide = innerWidth;
    full = Math.max(full, high);
    const over = Math.max(0, innerHeight - high - vv.offsetTop); // what lies over the page (iOS)
    root.style.setProperty('--kb', over + 'px');
    const open = full - high > 120 && isField(document.activeElement);
    root.classList.toggle('kb-over', over > 80);
    root.classList.toggle('kb-open', open);
    // only a big step is a keyboard; the browser's own bars come and go while scrolling
    if (open && last - high > 80) settle();
    last = high;
  };
  if (vv) {
    vv.addEventListener('resize', measure);
    vv.addEventListener('scroll', measure);
  }
  document.addEventListener('focusin', (e) => isField(e.target) && settle());
  document.addEventListener('focusout', calm);
  // a finger on the page is looking around or picking words: leave the page where it is
  addEventListener('touchstart', () => (pressing = true), { passive: true });
  addEventListener('touchmove', calm, { passive: true });
  for (const k of ['touchend', 'touchcancel']) addEventListener(k, () => (pressing = false), { passive: true });
  document.addEventListener('input', keep);
  document.addEventListener('selectionchange', () => !pressing && getSelection().isCollapsed && keep());
}
