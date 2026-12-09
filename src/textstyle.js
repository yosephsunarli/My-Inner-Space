// Fonts and sizes a writer can mix inside one page (toolbar buttons Aa and size).
// They are stored as marks in the editor JSON: { type: 'font', attrs: { font: 'caveat' } } and
// { type: 'size', attrs: { size: 'l' } }. No mark = the default (Lora, medium).
import { t } from './i18n.js';

export const DEFAULT_FONT = 'lora';
export const DEFAULT_SIZE = 'm';

// scale evens out how big each typeface looks at the same font-size
export const FONTS = [
  { id: 'lora', family: "'Lora', Georgia, serif", scale: 1 },
  { id: 'nunito', family: "'Nunito Variable', 'Nunito', system-ui, sans-serif", scale: 0.98 },
  { id: 'patrick', family: "'Patrick Hand', 'Segoe Print', cursive", scale: 1.14 },
  { id: 'caveat', family: "'Caveat', 'Segoe Print', cursive", scale: 1.32 },
  { id: 'indie', family: "'Indie Flower', 'Segoe Print', cursive", scale: 1.06 },
  { id: 'courier', family: "'Courier Prime', 'Courier New', monospace", scale: 0.98 },
].map((f) => ({
  ...f,
  get name() {
    return t('font.' + f.id);
  },
}));

export const SIZES = [
  { id: 's', em: 0.86 },
  { id: 'm', em: 1 },
  { id: 'l', em: 1.22 },
  { id: 'xl', em: 1.5 },
].map((z) => ({
  ...z,
  get name() {
    return t('size.' + z.id);
  },
}));

export const fontOf = (id) => FONTS.find((f) => f.id === id) || FONTS[0];
export const sizeOf = (id) => SIZES.find((z) => z.id === id) || SIZES[1];

// CSS for the marks inside the editor. line-height: 0 keeps bigger letters from pushing the
// following lines off the lined-paper grid.
export const MARK_CSS = [
  ...FONTS.map((f) => `.ProseMirror [data-font="${f.id}"]{font-family:${f.family};font-size:${f.scale}em}`),
  ...SIZES.map((z) => `.ProseMirror [data-size="${z.id}"]{font-size:${z.em}em}`),
  '.ProseMirror [data-font],.ProseMirror [data-size]{line-height:0}',
].join('\n');
