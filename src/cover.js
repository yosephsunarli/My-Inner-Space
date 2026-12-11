// Book covers: colour + motif (or own photo) + optional sticker, with the name on a paper label.
// book.cover = { pattern: 'linen', photo: null | dataURL, sticker: '' }   (book.color stays separate)
import { esc } from './util.js';
import { t } from './i18n.js';
import { BOOK_COLORS } from './backgrounds.js';
import { icon } from './ui.js';

export const COVER_PATTERNS = ['linen', 'polos', 'kulit', 'polka', 'garis', 'kotak', 'bunga', 'bintang', 'marmer'].map((id) => ({
  id,
  get name() {
    return t('pattern.' + id);
  },
}));

export const STICKERS = ['', '🌸', '🌻', '🍀', '⭐', '🌙', '☕', '🐱', '🐶', '🎧', '✈️', '📷', '💼', '❤️', '🌈', '🦋'];

export const DEFAULT_COVER = { pattern: 'linen', photo: null, sticker: '' };

export function coverOf(book) {
  return { ...DEFAULT_COVER, ...(book?.cover || {}) };
}

const LIGHT_INK = '#fffaf0';
const DARK_INK = '#2b2018';

function luminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 0.2;
  const n = parseInt(m[1], 16);
  const lin = (c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

// Dark or light text: whichever has more contrast on the cover colour.
export function inkFor(hex) {
  const L = luminance(hex);
  const vsLight = (luminance(LIGHT_INK) + 0.05) / (L + 0.05);
  const vsDark = (L + 0.05) / (luminance(DARK_INK) + 0.05);
  return vsDark > vsLight ? DARK_INK : LIGHT_INK;
}

// Motifs drawn as SVG, tinted to suit the cover (light marks on dark covers, brown on light ones).
const svgUrl = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
const SVG = "xmlns='http://www.w3.org/2000/svg'";
function flower(cx, cy, r) {
  let out = '';
  for (let k = 0; k < 5; k++) {
    const t = (k * 72 - 90) * (Math.PI / 180);
    out += `<circle cx='${(cx + Math.cos(t) * r * 1.25).toFixed(1)}' cy='${(cy + Math.sin(t) * r * 1.25).toFixed(1)}' r='${r}'/>`;
  }
  return out;
}
function star(cx, cy, R) {
  const pts = [];
  for (let k = 0; k < 10; k++) {
    const t = (k * 36 - 90) * (Math.PI / 180);
    const r = k % 2 ? R * 0.45 : R;
    pts.push(`${(cx + Math.cos(t) * r).toFixed(1)},${(cy + Math.sin(t) * r).toFixed(1)}`);
  }
  return `<polygon points='${pts.join(' ')}'/>`;
}
function motif(id, rgb) {
  const f = `rgb(${rgb})`;
  const [r, g, b] = rgb.split(',').map((x) => (x / 255).toFixed(3));
  if (id === 'bunga')
    return svgUrl(`<svg ${SVG} width='44' height='44'><g fill='${f}' fill-opacity='.42'>${flower(11, 11, 3.2)}${flower(33, 33, 2.6)}</g><g fill='#ffd76a' fill-opacity='.9'><circle cx='11' cy='11' r='2'/><circle cx='33' cy='33' r='1.6'/></g></svg>`);
  if (id === 'bintang')
    return svgUrl(`<svg ${SVG} width='48' height='48'><g fill='${f}' fill-opacity='.5'>${star(12, 13, 6)}${star(36, 35, 4)}<circle cx='37' cy='11' r='1.2'/><circle cx='10' cy='37' r='1'/><circle cx='24' cy='25' r='.8'/></g></svg>`);
  if (id === 'marmer')
    return svgUrl(`<svg ${SVG} width='260' height='360'><filter id='m'><feTurbulence type='turbulence' baseFrequency='.006 .016' numOctaves='5' seed='7'/><feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} -5.5 0 0 0 1.25'/></filter><rect width='100%' height='100%' filter='url(#m)'/></svg>`);
  if (id === 'kulit')
    return svgUrl(`<svg ${SVG} width='140' height='140'><filter id='k'><feTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='2' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .9 0 0 0 -.33'/></filter><rect width='100%' height='100%' filter='url(#k)'/></svg>`);
  return null;
}

// Paint an element (spine, cover face, swatch) with a book's cover.
export function applyCover(el, book, override = {}) {
  if (!el) return;
  const c = { ...coverOf(book), ...override };
  const color = override.color || book.color;
  const ink = inkFor(color);
  const ov = ink === DARK_INK ? '70,45,25' : '255,255,255';
  el.style.setProperty('--bc', color);
  el.style.setProperty('--ct', ink);
  el.style.setProperty('--ov', ov);
  for (const cl of [...el.classList]) if (cl.startsWith('cv-')) el.classList.remove(cl);
  el.classList.add('cv', 'cv-' + (c.photo ? 'photo' : c.pattern));
  // marble veins stay pale on most colours; only very light covers get grey veins
  const tint = c.pattern === 'marmer' ? (luminance(color) > 0.45 ? '120,105,90' : '255,255,255') : ov;
  const pat = c.photo ? `url("${c.photo}")` : motif(c.pattern, tint);
  if (pat) el.style.setProperty('--cpat', pat);
  else el.style.removeProperty('--cpat');
}

export function coverFaceHtml(book) {
  const c = coverOf(book);
  return `<span class="cv-label"><span>${esc(book.name)}</span></span>${c.sticker ? `<span class="cv-sticker">${c.sticker}</span>` : ''}`;
}

export function spineHtml(book) {
  const c = coverOf(book);
  return `<span class="sp-name">${esc(book.name)}</span>${c.sticker ? `<span class="sp-sticker">${c.sticker}</span>` : ''}`;
}

// Deterministic "random" height per book so the shelf looks natural but stays the same.
export function spineHeight(book, min = 132, max = 172) {
  let n = 0;
  for (const ch of book.id) n = (n * 33 + ch.charCodeAt(0)) >>> 0;
  return min + (n % (max - min + 1));
}

// Colour (+ any other colour), motif or own photo, and sticker: the same choices for a book's cover
// and a life chapter's. The sheet handles the clicks: [data-color], [data-f=color], [data-pattern],
// [data-a=photo], [data-a=nophoto], [data-sticker].
export function coverChoicesHtml(item) {
  const c = coverOf(item);
  const custom = !BOOK_COLORS.includes(item.color);
  return `
      <div class="field"><span>${esc(t('ce.color'))}</span><div class="colors">
        ${BOOK_COLORS.map((col) => `<button type="button" class="color ${item.color === col ? 'on' : ''}" style="--c:${col}" data-color="${col}" aria-label="${esc(t('ce.colorN', col))}"></button>`).join('')}
        <label class="color custom ${custom ? 'on' : ''}" style="--c:${item.color}" title="${esc(t('ce.otherColor'))}"><input type="color" value="${item.color}" data-f="color" aria-label="${esc(t('ce.otherColor'))}"></label>
      </div></div>
      <div class="field"><span>${esc(t('ce.pattern'))}</span><div class="patterns">
        ${COVER_PATTERNS.map((p) => `<button type="button" class="pat ${!c.photo && c.pattern === p.id ? 'on' : ''}" data-pattern="${p.id}"><span class="pat-sw"></span><small>${esc(p.name)}</small></button>`).join('')}
        <button type="button" class="pat ${c.photo ? 'on' : ''}" data-a="photo"><span class="pat-sw ${c.photo ? 'has-photo' : 'sw-photo'}">${c.photo ? '' : icon('image')}</span><small>${esc(c.photo ? t('ce.changePhoto') : t('bg.photo'))}</small></button>
      </div>
      ${c.photo ? `<button type="button" class="btn ghost wide" data-a="nophoto">${esc(t('ce.noPhoto'))}</button>` : ''}</div>
      <div class="field"><span>${esc(t('ce.sticker'))}</span><div class="stickers">
        ${STICKERS.map((st) => `<button type="button" class="stk ${c.sticker === st ? 'on' : ''}" data-sticker="${st}" aria-label="${st || esc(t('ce.noSticker'))}">${st || `<small>${esc(t('ce.none'))}</small>`}</button>`).join('')}
      </div></div>`;
}
// paints the motif tiles in the item's colour (and its photo tile)
export function paintCoverChoices(box, item) {
  for (const el of box.querySelectorAll('.pat[data-pattern]')) applyCover(el.querySelector('.pat-sw'), item, { pattern: el.dataset.pattern, photo: null });
  if (coverOf(item).photo) applyCover(box.querySelector('.pat-sw.has-photo'), item);
}
