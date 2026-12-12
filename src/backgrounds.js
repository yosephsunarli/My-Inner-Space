// Paper backgrounds. A background value is either
//   { type: 'preset', id: 'garis' }
//   { type: 'photo', data: 'data:image/webp;base64,...', veil: 0.55 }   (veil = paper wash over the photo)
// An entry with bg = null follows its book's background.

import { t } from './i18n.js';

const preset = (id, ink = 'dark') => ({
  id,
  ink,
  get name() {
    return t('bg.' + id);
  },
});
export const PRESETS = ['garis', 'krem', 'titik', 'kotak', 'antik', 'kraft', 'langit', 'sakura', 'mint', 'senja']
  .map((id) => preset(id))
  .concat(preset('malam', 'light'))
  // scenery and colorful papers
  .concat(['laut', 'pantai', 'gunung', 'bukit', 'pelangi', 'konfeti', 'aurora'].map((id) => preset(id)))
  // more everyday papers (v0.12.5)
  .concat(['tulis', 'lavender', 'piknik', 'bintang', 'tapak', 'awan', 'kopi', 'hujan'].map((id) => preset(id)));

export const DEFAULT_BG = { type: 'preset', id: 'garis' };

export function resolveBg(entryBg, book) {
  return entryBg || book?.bg || DEFAULT_BG;
}

// Apply a background to a "paper" element.
export function applyBg(el, bg) {
  for (const c of [...el.classList]) if (c.startsWith('paper-')) el.classList.remove(c);
  el.style.removeProperty('--photo');
  el.style.removeProperty('--veil');
  if (bg?.type === 'photo' && bg.data) {
    el.classList.add('paper-photo');
    el.style.setProperty('--photo', `url("${bg.data}")`);
    el.style.setProperty('--veil', String(bg.veil ?? 0.55));
    return;
  }
  const p = PRESETS.find((x) => x.id === bg?.id) || PRESETS[0];
  el.classList.add(`paper-${p.id}`);
  if (p.ink === 'light') el.classList.add('paper-ink-light');
}

export function bgLabel(bg) {
  if (!bg) return t('bg.follow');
  if (bg.type === 'photo') return t('bg.photo');
  return (PRESETS.find((p) => p.id === bg.id) || PRESETS[0]).name;
}

export const BOOK_COLORS = ['#c0643f', '#b8862f', '#7d9a7e', '#5f8fae', '#8b6fa8', '#c06b86', '#6d5b4b', '#3f6f6a', '#2f3b55', '#8f2f3a', '#e3b7a0', '#a9c4d8', '#d9c27a', '#efe4cf'];
