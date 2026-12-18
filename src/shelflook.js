// How the bookcase looks: what it is made of (wood, paint, rattan, iron) and the ornaments on its shelves.
// Kept as the list item prefs/shelf (store.js), so it follows the user to their other devices:
//   { wood: 'jati', color: '#rrggbb' (for wood 'cat'), decor: { <shelf>: [ornament, ...] }, photos: { <id>: dataURL } }
// shelves: b0, b1... (books), c0, c1... (life chapters), lt (letters). A shelf that is not in `decor`
// has its ready-made ornament; an empty list is a shelf the user wants bare.
// An ornament is its id, or 'foto:<id>' for a frame with one of the user's own photos.
import { getItem, saveItem } from './store.js';
import { inkFor } from './cover.js';
import { t } from './i18n.js';
import { esc, uid } from './util.js';

export const DECOR_MAX = 5; // per shelf; narrow shelves hold fewer (see shelf.js)
const PHOTO_MAX = 8;

// ---------------- what the bookcase is made of ----------------
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, n) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * n).toString(16).padStart(2, '0')).join('')}`;
const light = (hex) => inkFor(hex) === inkFor('#ffffff');

// painted wood: every part is a shade of one colour
function painted(c) {
  const deep = light(c) ? 0.14 : 0.3;
  const dark = '#1d120a';
  return { frame: c, edge: mix(c, dark, deep + 0.06), back: mix(c, dark, deep), back2: mix(c, dark, deep + 0.05), top: mix(c, '#ffffff', 0.28), front: mix(c, dark, 0.07) };
}
const WOODS = {
  jati: { frame: '#9a6a43', edge: '#7b5133', back: '#6a4329', back2: '#5f3b23', top: '#b98553', front: '#8d5d38' },
  ek: { frame: '#d3ab7a', edge: '#b0865a', back: '#b58b5e', back2: '#a97f53', top: '#e8c99c', front: '#c69a68' },
  walnut: { frame: '#5d3f2d', edge: '#3f291c', back: '#3f2a1e', back2: '#362318', top: '#7d5942', front: '#553827' },
  mahoni: { frame: '#8c402d', edge: '#64291c', back: '#5c271b', back2: '#4f2016', top: '#ad5c43', front: '#7c3726' },
  rotan: { kind: 'rattan', frame: '#bf9059', edge: '#946b3a', back: '#ecd8b0', back2: '#d6b47f', top: '#dcb67f', front: '#b28349' },
  besi: { kind: 'metal', frame: '#33343a', edge: '#1f2024', back: '#ddd0bc', back2: '#33343a', top: '#bd8a58', front: '#92643b' },
  besiputih: { kind: 'metal', frame: '#f6f3ee', edge: '#c9c3b8', back: '#d8c8b2', back2: '#f6f3ee', top: '#ffffff', front: '#dfdad1' },
  emas: { kind: 'metal marble', frame: '#cfa658', edge: '#a67c33', back: '#eadbc6', back2: '#cfa658', top: '#ffffff', front: '#ece7e0' },
};
export const WOOD_IDS = Object.keys(WOODS);
export const PAINT = 'cat'; // painted in look.color: one of these, or any other from the colour wheel
export const PAINTS = ['#f1eadf', '#dfaea6', '#c06b86', '#c0643f', '#8f2f3a', '#d9c27a', '#b8862f', '#9db08f', '#3f6f6a', '#a9c4d8', '#5f8fae', '#3d4d6b', '#8b6fa8'];
const NAMED = { putih: '#f1eadf', sage: '#9db08f', pink: '#dfaea6', dongker: '#3d4d6b' }; // v1.1.0 saved these as materials
export const isHex = (s) => /^#[0-9a-f]{6}$/i.test(s || '');

// paints an element (the bookcase, a swatch) with a material
export function applyWood(el, look) {
  const id = look.wood === PAINT && isHex(look.color) ? PAINT : WOODS[look.wood] ? look.wood : 'jati';
  const w = id === PAINT ? { kind: 'paint', ...painted(look.color) } : WOODS[id];
  for (const k of ['frame', 'edge', 'back', 'back2', 'top', 'front']) el.style.setProperty(`--w-${k}`, w[k]);
  el.style.setProperty('--w-on', inkFor(w.back));
  el.style.setProperty('--w-sh', light(w.back) ? 0.16 : 0.35);
  el.classList.remove('wd-wood', 'wd-paint', 'wd-rattan', 'wd-metal', 'wd-marble');
  el.classList.add('wd', ...(w.kind || 'wood').split(' ').map((k) => `wd-${k}`));
}

// ---------------- ornaments ----------------
// Drawn as small SVGs (w x h, standing on the bottom edge), so they look the same on every phone.
const el = (tag, at, inner = '') => `<${tag} ${Object.entries(at).map(([k, v]) => `${k}="${v}"`).join(' ')}>${inner}</${tag}>`;
const p = (d, fill, more = {}) => el('path', { d, fill, ...more });
const ln = (d, stroke, w = 1.5, more = {}) => el('path', { d, fill: 'none', stroke, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...more });
const c = (cx, cy, r, fill, more = {}) => el('circle', { cx, cy, r, fill, ...more });
const ov = (cx, cy, rx, ry, fill, more = {}) => el('ellipse', { cx, cy, rx, ry, fill, ...more });
const r = (x, y, width, height, rx, fill, more = {}) => el('rect', { x, y, width, height, rx, fill, ...more });
const n1 = (v) => Number(v.toFixed(1));
// a leaf from (x, y), l long, pointing at angle a (0 = right, -90 = up)
const leaf = (x, y, l, a, fill, rib = 'rgba(255,255,255,.35)', fat = 0.34) =>
  `<g transform="translate(${x} ${y}) rotate(${a})">${p(`M0 0C${n1(l * 0.22)} ${n1(-l * fat)} ${n1(l * 0.7)} ${n1(-l * fat)} ${l} 0C${n1(l * 0.7)} ${n1(l * fat)} ${n1(l * 0.22)} ${n1(l * fat)} 0 0z`, fill)}${ln(`M${n1(l * 0.1)} 0H${n1(l * 0.82)}`, rib, 0.9)}</g>`;
const heartLeaf = (x, y, s, a, fill) =>
  `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})">${p('M0 0C-3 -4 -9 -3 -8.5 3C-8 8 -3 11 0 15C3 11 8 8 8.5 3C9 -3 3 -4 0 0z', fill)}${ln('M0 1V11', 'rgba(255,255,255,.4)', 1)}</g>`;
const flame = (x, y, s = 1) =>
  `<g class="o-flame" style="transform-origin:${x}px ${y}px">${c(x, y - 6 * s, 13 * s, '#ffcf6b', { opacity: 0.14 })}${c(x, y - 6 * s, 8 * s, '#ffcf6b', { opacity: 0.2 })}${p(`M${x} ${y - 14 * s}C${x + 5 * s} ${y - 7 * s} ${x + 4 * s} ${y} ${x} ${y}C${x - 4 * s} ${y} ${x - 5 * s} ${y - 7 * s} ${x} ${y - 14 * s}z`, '#f7a73c')}${p(`M${x} ${y - 8 * s}C${x + 2.4 * s} ${y - 4 * s} ${x + 2 * s} ${y - 0.6} ${x} ${y - 0.6}C${x - 2 * s} ${y - 0.6} ${x - 2.4 * s} ${y - 4 * s} ${x} ${y - 8 * s}z`, '#fff0b8')}</g>`;
const SH = 'rgba(40,20,8,.16)'; // the shaded side
const HI = 'rgba(255,255,255,.35)';

const FRAME_VIEW = `${r(11, 11, 40, 50, 0, '#bcd7dd')}${c(40, 24, 5.5, '#ffe3a1')}${p('M11 46L24 30L35 43L42 36L51 45V61H11z', '#7fa08a')}${p('M11 52C22 46 36 56 51 50V61H11z', '#587c66')}`;

const ORNAMENTS = {
  tanaman: {
    w: 60,
    h: 86,
    draw: () =>
      leaf(30, 60, 36, -160, '#4f7f5b') + leaf(30, 60, 36, -20, '#4f7f5b') + leaf(30, 60, 46, -128, '#5f9068') + leaf(30, 60, 46, -52, '#5f9068') + leaf(30, 60, 54, -90, '#72a377') + leaf(29, 60, 34, -108, '#86b587') + leaf(31, 60, 32, -70, '#86b587') +
      p('M17 66H43L40 86H20z', '#c0643f') + p('M33 66H43L40 86H32z', SH) + r(14, 58, 32, 9, 2, '#d2764f') + r(14, 58, 32, 3, 1.5, HI),
  },
  sukulen: {
    w: 48,
    h: 46,
    draw: () =>
      [-168, -12, -145, -35, -120, -60].map((a, i) => leaf(24, 27, i < 2 ? 19 : 22, a, i < 4 ? '#6f9f86' : '#85b398', 'rgba(255,255,255,.25)', 0.3)).join('') + [-100, -80, -128, -52].map((a) => leaf(24, 27, 17, a, '#a5cdb2', 'rgba(255,255,255,.4)', 0.34)).join('') + leaf(24, 27, 13, -90, '#c9e3cd', 'rgba(220,120,120,.5)', 0.36) +
      p('M8 26H40L37 41Q36 46 31 46H17Q12 46 11 41z', '#f3e9d9') + p('M28 26H40L37 41Q36 46 31 46H26z', SH) + ln('M10.5 33Q14 36 17.5 33T24.5 33T31.5 33T38 33', '#c98a6a', 1.6),
  },
  kaktus: {
    w: 46,
    h: 74,
    draw: () =>
      ln('M17 42H10.5V29', '#5c8f68', 9) + ln('M29 35H36.5V21', '#5c8f68', 9) + r(14, 10, 18, 50, 9, '#6ba176') + p('M25 10.5A9 9 0 0 1 32 19V58H25z', SH) + ln('M19 17V54M23 14V54M27.5 17V54M10.5 30V38M36.5 22V31', 'rgba(255,255,255,.4)', 1.1, { 'stroke-dasharray': '1.5 4' }) +
      c(19.5, 9, 3.6, '#ef9fb0') + c(26.5, 9, 3.6, '#ef9fb0') + c(23, 5.5, 3.8, '#f5b9c5') + c(23, 8.5, 2.2, '#ffe08a') +
      p('M12 58H34L31.5 74H14.5z', '#dca544') + p('M25 58H34L31.5 74H25z', SH) + r(10, 53, 26, 7, 2, '#e8b95f') + r(10, 53, 26, 2.4, 1.2, HI),
  },
  sirih: {
    w: 62,
    h: 52,
    draw: () =>
      ln('M20 28C8 24 5 40 8 54C10 66 5 72 8 84', '#5e8c5c', 1.8) + ln('M42 28C56 24 58 38 55 50C53 58 57 62 55 70', '#5e8c5c', 1.8) +
      p('M16 30H46L43 48Q42 52 38 52H24Q20 52 19 48z', '#f4ece0') + p('M34 30H46L43 48Q42 52 38 52H33z', SH) + r(14, 26, 34, 6, 2, '#fffaf1') +
      heartLeaf(31, 8, 1.15, 180, '#7cae72') + heartLeaf(20, 15, 1.05, 130, '#649a61') + heartLeaf(42, 15, 1.05, -130, '#649a61') + heartLeaf(24, 20, 1, 25, '#8dbd7f') + heartLeaf(38, 20, 1, -25, '#8dbd7f') + heartLeaf(31, 17, 1.1, 0, '#9bca8a') +
      heartLeaf(9, 35, 0.85, 40, '#7cae72') + heartLeaf(7, 49, 0.85, -35, '#8dbd7f') + heartLeaf(9, 62, 0.75, 35, '#649a61') + heartLeaf(6.5, 73, 0.7, -25, '#8dbd7f') + heartLeaf(8, 83, 0.6, 5, '#9bca8a') +
      heartLeaf(55, 33, 0.85, -40, '#8dbd7f') + heartLeaf(56, 46, 0.8, 30, '#649a61') + heartLeaf(54, 57, 0.7, -30, '#7cae72') + heartLeaf(55, 69, 0.6, 0, '#9bca8a'),
  },
  bunga: {
    w: 52,
    h: 98,
    draw: () => {
      const tulip = (x, y, a, f1, f2) => `<g transform="translate(${x} ${y}) rotate(${a})">${p('M-7 -13C-9 -3 -6 2 0 2C6 2 9 -3 7 -13L3.5 -8L0 -15L-3.5 -8z', f1)}${p('M0 -15L3.5 -8L7 -13C9 -3 6 2 0 2C3 -3 3 -9 0 -15z', f2)}</g>`;
      return (
        ln('M26 66C24 50 16 38 12 28M26 66C26 48 27 34 27 20M26 66C29 52 37 42 41 32', '#6f9a67', 2) + leaf(24, 58, 24, -128, '#7fab74') + leaf(28, 60, 24, -48, '#6f9a67') + leaf(26, 50, 18, -70, '#93bd86') +
        tulip(12, 27, -16, '#e79aa0', '#d9808a') + tulip(27, 18, 2, '#f2c36b', '#e2ab49') + tulip(41, 31, 16, '#f0b3a4', '#e0988a') +
        p('M19 62H33C33 70 41 74 41 84C41 93 35 98 26 98C17 98 11 93 11 84C11 74 19 70 19 62z', '#8fa8b5') + p('M28 62H33C33 70 41 74 41 84C41 93 35 98 26 98C33 92 33 74 28 70z', SH) + r(17, 59, 18, 5, 2.5, '#a6bcc7') + ln('M14.5 83Q20 87 26 83T37.5 83', 'rgba(255,255,255,.6)', 1.6)
      );
    },
  },
  lilin: {
    w: 54,
    h: 62,
    draw: () =>
      ov(27, 58.5, 25, 3.5, '#b98d45') + ov(27, 57, 25, 3.2, '#d9b063') + r(9, 22, 15, 35, 3, '#f6ead3') + p('M18 22H21Q24 22 24 25V54Q24 57 21 57H18z', SH) + p('M9 25Q9 22 12 22H21Q24 22 24 25V30Q22 33 20.5 29Q18 35 16 30Q12 33 9 28z', '#fff7e6') + ln('M16.5 22V18', '#5b4636', 1.4) + flame(16.5, 19) +
      r(28, 36, 20, 21, 4, '#d99a93') + p('M40 36H44Q48 36 48 40V53Q48 57 44 57H40z', SH) + r(31, 42, 14, 9, 1.5, '#fbf1e0') + ln('M34 46.5H42', '#c98a80', 1.4) + ln('M38 36V33', '#5b4636', 1.4) + flame(38, 33.5, 0.8),
  },
  lampu: {
    w: 62,
    h: 98,
    draw: () =>
      `<g class="o-glow">${c(31, 42, 46, '#ffd98a', { opacity: 0.1 })}${c(31, 42, 35, '#ffd98a', { opacity: 0.13 })}${c(31, 42, 24, '#ffe3a6', { opacity: 0.16 })}</g>` +
      r(28.5, 46, 5, 44, 2, '#b98d45') + p('M31.5 46H33.5V90H31.5z', SH) + ov(31, 93, 17, 5, '#a67c38') + ov(31, 91, 17, 4.4, '#d0a457') + c(31, 66, 5, '#d0a457') +
      p('M18 10H44L57 48H5z', '#f8e2b4') + p('M36 10H44L57 48H42z', 'rgba(150,90,30,.13)') + p('M18 10H25L17 48H5z', HI) + r(17, 8, 28, 3.6, 1.5, '#e2bd78') + r(4, 46, 54, 4, 2, '#e2bd78') + ln('M50 51V62', '#a67c38', 1) + c(50, 63.5, 1.8, '#d0a457'),
  },
  jam: {
    w: 56,
    h: 64,
    // tells the time it was drawn at
    draw: () => {
      const d = new Date();
      const hand = (deg, len, w) => ln(`M28 36L${n1(28 + Math.sin((deg * Math.PI) / 180) * len)} ${n1(36 - Math.cos((deg * Math.PI) / 180) * len)}`, '#3a2e27', w);
      return (
        ln('M14 56L10 62M42 56L46 62', '#8a6a3a', 3.4) + p('M6 17A10 10 0 0 1 24 9z', '#d9ab57') + p('M50 17A10 10 0 0 0 32 9z', '#c4954a') + ln('M28 13V6M24 5H32', '#8a6a3a', 2.6) +
        c(28, 36, 23, '#b8573a') + p('M28 13A23 23 0 0 1 28 59A27 27 0 0 0 28 13z', SH) + c(28, 36, 18, '#fdf5e4') + [0, 90, 180, 270].map((a) => `<g transform="rotate(${a} 28 36)">${ln('M28 21V24', '#8d7a68', 1.8)}</g>`).join('') +
        hand(((d.getHours() % 12) + d.getMinutes() / 60) * 30, 8.5, 2.6) + hand(d.getMinutes() * 6, 13, 1.8) + c(28, 36, 1.9, '#b8573a')
      );
    },
  },
  foto: {
    w: 62,
    h: 74,
    draw: (src) =>
      r(3, 3, 56, 67, 2.5, '#8d6138') + r(3, 3, 56, 67, 2.5, 'none', { stroke: '#b98a58', 'stroke-width': 2 }) + r(8, 8, 46, 57, 1, '#fbf5ea') + (src ? `<svg x="11" y="11" width="40" height="51" viewBox="0 0 40 51"><image href="${esc(src)}" width="40" height="51" preserveAspectRatio="xMidYMid slice"/></svg>` : FRAME_VIEW) + p('M8 8H54L8 46z', 'rgba(255,255,255,.1)') + r(12, 69, 8, 5, 1, '#6d4827') + r(42, 69, 8, 5, 1, '#6d4827'),
  },
  kamera: {
    w: 64,
    h: 48,
    draw: () =>
      r(10, 3, 10, 6, 2, '#b9a88f') + p('M23 8L27 2H39L43 8z', '#d8c8ae') + r(2, 8, 60, 38, 5, '#e6d7bd') + r(2, 17, 60, 20, 0, '#6d4a36') + p('M2 37H62V41A5 5 0 0 1 57 46H7A5 5 0 0 1 2 41z', '#d2c1a3') + r(47, 10.5, 10, 5, 1.5, '#a9cdd6') + c(9, 12.8, 2, '#c0643f') +
      c(32, 28, 15, '#3b312b') + c(32, 28, 12, '#5a4c43') + c(32, 28, 8.5, '#26333c') + c(32, 28, 5, '#4d7386') + c(29, 25, 2.2, 'rgba(255,255,255,.75)') + r(2, 8, 60, 3, 1.5, HI),
  },
  radio: {
    w: 78,
    h: 58,
    draw: () =>
      ln('M60 14L72 1', '#a9a198', 1.8) + c(72, 1.8, 1.8, '#d8d0c4') + ln('M22 14V8Q22 5 25 5H49Q52 5 52 8V14', '#8a5d38', 3) + r(2, 13, 74, 42, 7, '#a8653f') + p('M66 13H69A7 7 0 0 1 76 20V48A7 7 0 0 1 69 55H66z', SH) + r(6, 17, 66, 34, 4, '#f2e4c9') +
      r(10, 21, 30, 26, 3, '#7c5a3f') + ln('M14 26H36M14 30H36M14 34H36M14 38H36M14 42H36', '#c9a57c', 1.5) + r(45, 21, 23, 9, 2, '#fff8e8') + ln('M48 25.5H65', '#b79c7c', 1, { 'stroke-dasharray': '1 2.2' }) + ln('M55 22.5V28.5', '#c0392b', 1.5) +
      c(50.5, 40, 5.5, '#c0643f') + ln('M50.5 40V36', '#fff1d9', 1.4) + c(63.5, 40, 5.5, '#5f8fae') + ln('M63.5 40L66.5 37.4', '#fff1d9', 1.4) + r(10, 54, 9, 4, 1.5, '#5d3d27') + r(59, 54, 9, 4, 1.5, '#5d3d27'),
  },
  globe: {
    w: 58,
    h: 80,
    draw: () =>
      ln('M45 12A27 27 0 0 1 33 60', '#b98d45', 3.4) + r(26.5, 58, 5, 14, 2, '#b98d45') + ov(29, 76, 16, 4, '#7c5133') + ov(29, 73.6, 16, 3.6, '#a06e45') + c(28, 33, 23, '#8fbccb') +
      p('M11 22C16 14 25 11 30 14C32 18 25 21 25 25C25 29 17 27 15 31C13 33 9 28 11 22z', '#8bb074') + p('M18 38C23 35 29 38 28 43C28 47 23 49 21 53C17 50 15 42 18 38z', '#9dc084') + p('M36 18C41 17 47 23 48 29C50 35 45 41 41 41C37 39 41 34 37 31C33 28 33 20 36 18z', '#8bb074') +
      p('M28 10A23 23 0 0 1 28 56A30 30 0 0 0 28 10z', 'rgba(30,50,80,.13)') + ov(20, 20, 6, 3.6, 'rgba(255,255,255,.4)', { transform: 'rotate(-38 20 20)' }) + c(44, 12.5, 2.2, '#d9b063'),
  },
  kucing: {
    w: 58,
    h: 68,
    draw: () =>
      p('M13 68C6 50 14 34 29 34C44 34 52 50 45 68z', '#e0a15c') + p('M34 35C47 38 51 53 45 68H36C42 56 41 44 34 35z', SH) + p('M21 68C18 54 23 46 29 46C35 46 40 54 37 68z', '#fbeeda') + ln('M13.5 52L19 53.5M13.5 59L18.5 59.5M44.5 52L39 53.5M44.5 59L39.5 59.5', '#b97a38', 2.2) +
      `<g class="o-tail" style="transform-origin:44px 63px">${ln('M44 63C55 63 55 72 52 80C50.500 85 46 86 44 83', '#e0a15c', 6.4)}${ln('M46.500 85.500Q45 85 44 83', '#fbeeda', 6)}</g>` +
      p('M13 22L11.500 4L25 12z', '#e0a15c') + p('M45 22L46.500 4L33 12z', '#e0a15c') + p('M15.500 17L14.800 8.500L21 12.500z', '#f0b8a6') + p('M42.500 17L43.200 8.500L37 12.500z', '#f0b8a6') + ov(29, 24, 18.5, 15.5, '#e8ad6a') + ln('M29 9.500V15M24 10.500L25 15.500M34 10.500L33 15.500', '#b97a38', 2.2) +
      ov(29, 30, 9, 6.4, '#fbeeda') + ln('M17.500 24Q20.500 27.500 23.500 24M34.500 24Q37.500 27.500 40.500 24', '#4a3528', 1.8) + p('M27 27.500H31L29 30z', '#d9756b') + ln('M29 30Q28.500 33 25.800 32.500M29 30Q29.500 33 32.200 32.500', '#4a3528', 1.2) + c(16, 29, 2.6, '#ee9d8c', { opacity: 0.55 }) + c(42, 29, 2.6, '#ee9d8c', { opacity: 0.55 }) +
      p('M20 38Q29 43.500 38 38L37.500 41.500Q29 46.500 20.500 41.500z', '#5f8fae') + c(29, 45, 2.8, '#f2c14e') + ov(23, 66, 5, 2.6, '#fbeeda') + ov(35, 66, 5, 2.6, '#fbeeda'),
  },
  beruang: {
    w: 58,
    h: 66,
    draw: () =>
      ov(11, 45, 6, 10, '#a9764a', { transform: 'rotate(28 11 45)' }) + ov(47, 45, 6, 10, '#a9764a', { transform: 'rotate(-28 47 45)' }) + ov(29, 49, 17.5, 16.5, '#b98457') + ov(29, 51, 10.5, 10.5, '#ecd2ab') +
      c(15, 9.500, 7, '#b98457') + c(43, 9.500, 7, '#b98457') + c(15, 9.500, 3.7, '#ecd2ab') + c(43, 9.500, 3.7, '#ecd2ab') + ov(29, 20, 18, 16, '#c08c5e') + ov(29, 25.500, 8.500, 6.600, '#f3dfc0') + c(21.500, 18, 2.100, '#3a2a20') + c(36.500, 18, 2.100, '#3a2a20') + ov(29, 22.800, 3.200, 2.200, '#3a2a20') + ln('M29 25V27.500M26 28.500Q29 30.500 32 28.500', '#3a2a20', 1.2) +
      c(17, 24, 2.6, '#e79a88', { opacity: 0.5 }) + c(41, 24, 2.6, '#e79a88', { opacity: 0.5 }) + p('M29 37L18.500 33V42.500zM29 37L39.500 33V42.500z', '#c14f43') + c(29, 37.600, 3, '#a33d33') +
      c(14, 59, 7, '#a9764a') + c(44, 59, 7, '#a9764a') + c(14, 59.500, 4, '#ecd2ab') + c(44, 59.500, 4, '#ecd2ab'),
  },
  cangkir: {
    w: 56,
    h: 60,
    draw: () =>
      `<g class="o-steam">${ln('M19 20C14 15 23 12 18 5M29 21C24 15 34 11 28 3', 'rgba(255,255,255,.75)', 2.400)}</g>` + ov(25, 57, 24, 3, '#8d6138') + ov(25, 55.600, 24, 2.800, '#b98a58') + ln('M41 33H46Q51 33 51 39T46 45H40', '#6f9f95', 4.600) + p('M7 26H43V45Q43 55 33 55H17Q7 55 7 45z', '#86b5aa') + p('M32 26H43V45Q43 55 33 55H27Q35 50 32 26z', SH) +
      ov(25, 26, 18, 3.800, '#a5cdc3') + ov(25, 26.600, 15, 2.700, '#6b432b') + p('M25 47.500C19 43.500 17 40.500 18.400 37.600C19.800 35 23.400 35.500 25 38.400C26.600 35.500 30.200 35 31.600 37.600C33 40.500 31 43.500 25 47.500z', '#fdf3e2'),
  },
  bolasalju: {
    w: 54,
    h: 66,
    draw: () =>
      c(27, 27, 25, '#bcd9e4') + p('M5 38C14 33 40 33 49 38A25 25 0 0 1 5 38z', '#ffffff') + p('M11 37L17.500 21L24 37z', '#4f7f5b') + p('M12.800 31L17.500 17L22.200 31z', '#639470') + r(26, 27, 15, 12, 0.500, '#c9694a') + p('M23.500 28L33.500 18.500L43.500 28z', '#fdfdfd') + r(31, 32, 5, 7, 0.500, '#f7d98a') + r(36, 20, 3, 5, 0, '#a14f36') +
      `<g class="o-snow">${[[10, 18], [17, 9], [27, 8], [37, 11], [44, 20], [30, 15], [8, 28], [45, 30], [23, 22]].map(([x, y], i) => c(x, y, i % 2 ? 1.300 : 1.700, '#ffffff')).join('')}</g>` +
      c(27, 27, 24.500, 'none', { stroke: 'rgba(255,255,255,.7)', 'stroke-width': 1.400 }) + ln('M9 18A20 20 0 0 1 18 9', 'rgba(255,255,255,.9)', 2.600) + p('M9 49H45L49 62Q49.500 66 46 66H8Q4.500 66 5 62z', '#8d5d3b') + p('M34 49H45L49 62Q49.500 66 46 66H36z', SH) + r(10, 47, 34, 4, 2, '#b5804f') + r(19, 55, 16, 6, 1, '#e2c07a'),
  },
  tumpuk: {
    w: 74,
    h: 50,
    draw: () => {
      const bk = (x, y, w, h, f, f2) => r(x, y, w, h, 2, f) + r(x + w - 9, y + 2, 9, h - 4, 0.5, '#f7ecd6') + ln(`M${x + w - 8} ${n1(y + h / 2)}H${x + w - 1}`, '#d9c7a5', 0.9) + r(x + 7, y, 3, h, 0, f2) + r(x + w - 18, y, 2.4, h, 0, f2) + r(x, y + h - 3, w - 9, 3, 1, SH);
      return bk(3, 38, 68, 12, '#b05632', '#e6b98f') + bk(8, 27, 60, 11, '#5f8fae', '#cfe2ec') + bk(5, 17, 62, 10, '#c9a24d', '#f3dfae') + bk(12, 7, 50, 10, '#7d9a7e', '#d7e6d2') + p('M44 7V14L46.500 11.800L49 14V7z', '#c14f43');
    },
  },
  perahu: {
    w: 66,
    h: 80,
    draw: () =>
      r(31, 4, 3, 54, 1.5, '#7c5133') + p('M36 8C52 20 58 36 57 50H36z', '#f8efdd') + p('M50 24C55 33 57.500 42 57 50H48z', SH) + p('M29 14C18 26 11 38 9 50H29z', '#d98a6a') + ln('M36 22C42 23 47 24 51 26M36 35H56M29 28L20 29M29 39H14', 'rgba(120,80,40,.28)', 1.100) + p('M34 4L45 7.500L34 11z', '#5f8fae') +
      p('M4 54H62C60 64 52 70 44 70H22C14 70 6 64 4 54z', '#9a6a43') + p('M42 54H62C60 64 52 70 44 70H36C42 66 43 60 42 54z', SH) + r(4, 52, 58, 4.500, 2, '#c39062') + ln('M9 61H57', 'rgba(255,240,215,.35)', 1.300) + r(16, 69, 5, 9, 1, '#6d4827') + r(45, 69, 5, 9, 1, '#6d4827') + r(11, 76, 44, 4, 1.500, '#8d6138'),
  },
};

// Hanging from the board above, behind the books: they take no room on the shelf.
const svgUrl = (w, h, body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`)}")`;
const swag = (w, d) => `M0 3Q${w / 2} ${d} ${w} 3`;
const onSwag = (w, d, n) => 3 * (1 - n) ** 2 + 2 * n * (1 - n) * d + 3 * n ** 2; // the y of the string n (0..1) along
const BULBS = ['#ffd37a', '#ffb59a', '#ffe9ac', '#f7c0c8'];
const bulbs = (halo) =>
  [0.1, 0.3, 0.5, 0.7, 0.9]
    .map((n, i) => {
      const x = n1(n * 130);
      const y = n1(onSwag(130, 26, n) + 6);
      return halo ? c(x, y, 10, BULBS[i % 4], { opacity: 0.16 }) + c(x, y, 6, BULBS[i % 4], { opacity: 0.35 }) : r(x - 1.5, y - 6.5, 3, 3.5, 0.8, '#4a3b30') + ov(x, y, 3, 3.9, BULBS[i % 4]) + c(x - 1, y - 1, 0.9, '#fff');
    })
    .join('');
const FLAGS = ['#d98a6a', '#f0d9a8', '#8fb09a', '#dfa3a3', '#8fb3d1', '#e3bd6b'];
const HANGING = {
  tumblr: () => `<span class="hang" style="background-image:${esc(svgUrl(130, 40, ln(swag(130, 26), '#4a3b30', 1.2) + bulbs(false)))}"><i class="o-twinkle" style="background-image:${esc(svgUrl(130, 40, bulbs(true)))}"></i></span>`,
  rambat: () => {
    const vines = [[8, 30], [27, 16], [44, 38], [64, 22], [84, 34], [103, 14], [121, 26]];
    const body = vines
      .map(([x, len], i) => ln(`M${x} 0Q${x + (i % 2 ? 3 : -3)} ${len / 2} ${x} ${len}`, '#5e8c5c', 1.2) + Array.from({ length: Math.floor(len / 6) }, (_, j) => leaf(x, 3 + j * 6, 9, j % 2 ? 30 : 150, ['#6fa06a', '#8dbd7f', '#5c8c5c'][(i + j) % 3], 'none', 0.36)).join('') + leaf(x, len - 1, 8, 90, '#9bca8a', 'none', 0.36))
      .join('');
    return `<span class="hang" style="background-image:${esc(svgUrl(130, 48, body))}"></span>`;
  },
  bendera: () => `<span class="hang" style="background-image:${esc(
    svgUrl(
      144,
      40,
      ln(swag(144, 20), '#8a6a4a', 1.3) +
        FLAGS.map((f, i) => {
          const a = (i + 0.12) / 6;
          const b = (i + 0.88) / 6;
          const [x1, x2] = [n1(a * 144), n1(b * 144)];
          const [y1, y2] = [n1(onSwag(144, 20, a)), n1(onSwag(144, 20, b))];
          return p(`M${x1} ${y1}L${x2} ${y2}L${n1((x1 + x2) / 2)} ${n1((y1 + y2) / 2 + 19)}z`, f) + (i % 2 ? c(n1((x1 + x2) / 2), n1((y1 + y2) / 2 + 6), 1.7, 'rgba(255,255,255,.75)') : '');
        }).join(''),
    ),
  )}"></span>`,
};

export const ORNAMENT_IDS = Object.keys(ORNAMENTS);
export const HANGING_IDS = Object.keys(HANGING);
const baseId = (item) => String(item).split(':')[0];
export const isHanging = (item) => !!HANGING[item];
const known = (item, look) => !!HANGING[item] || (item.startsWith('foto:') ? !!look.photos[item.slice(5)] : !!ORNAMENTS[item]);
export const ornamentName = (item) => t('orn.' + baseId(item));
export const ornamentWidth = (item, k = 1) => (isHanging(item) ? 0 : Math.round(ORNAMENTS[baseId(item)].w * k) + 8);

export function ornamentHtml(item, look, k = 1) {
  if (isHanging(item)) return HANGING[item]();
  const o = ORNAMENTS[baseId(item)];
  const src = item.startsWith('foto:') ? look.photos[item.slice(5)] : '';
  return `<svg class="orn" viewBox="0 0 ${o.w} ${o.h}" width="${Math.round(o.w * k)}" height="${Math.round(o.h * k)}" aria-hidden="true">${o.draw(src)}</svg>`;
}

// as many of a shelf's ornaments as fit in `room` px (hanging ones always do)
export function fitOrnaments(items, room, k) {
  let used = 0;
  return items.filter((x) => {
    const w = ornamentWidth(x, k);
    if (used + w > room) return false;
    used += w;
    return true;
  });
}

// ---------------- the user's choices ----------------
const READY = ['tanaman', 'tumpuk', 'lilin', 'beruang', 'perahu', 'jam', 'kaktus'];
export const readyOrnament = (row) => (row === 'lt' ? 'foto' : row[0] === 'b' ? READY[Number(row.slice(1)) % READY.length] : null);

export function shelfLook() {
  const x = getItem('prefs', 'shelf') || {};
  const named = NAMED[x.wood];
  return { wood: named ? PAINT : x.wood || 'jati', color: named || x.color || PAINTS[0], decor: x.decor || {}, photos: x.photos || {} };
}
// what the user put on a shelf, or null when they never touched it
export function chosenOrnaments(look, row) {
  const list = look.decor[row];
  return Array.isArray(list) ? list.filter((x) => typeof x === 'string' && known(x, look)) : null;
}
export const saveWood = (wood, color) => saveItem('prefs', { id: 'shelf', wood, ...(color ? { color } : {}) });
export async function saveOrnaments(row, items, newPhotos = {}) {
  const look = shelfLook();
  const decor = { ...look.decor, [row]: items };
  // photos no frame shows any more go away
  const used = new Set(Object.values(decor).flat().filter((x) => x.startsWith('foto:')).map((x) => x.slice(5)));
  const photos = Object.fromEntries(Object.entries({ ...look.photos, ...newPhotos }).filter(([id]) => used.has(id)));
  return saveItem('prefs', { id: 'shelf', decor, photos });
}
export const photosFull = () => Object.keys(shelfLook().photos).length >= PHOTO_MAX;
export const newPhotoId = () => uid();
