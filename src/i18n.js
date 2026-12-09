// App language (Indonesian / English). Only the app's own words are translated; whatever the
// user writes in the diary stays as written. Strings live in strings.js as [id, en] pairs.
import { S } from './strings.js';

const ls = typeof localStorage !== 'undefined' ? localStorage : null;
let lang = ls?.getItem('lembar.lang') === 'en' ? 'en' : 'id';
const subs = new Set();

export const LANGS = ['id', 'en'];
export const getLang = () => lang;
export const locale = () => (lang === 'en' ? 'en-GB' : 'id-ID');

export function setLang(l) {
  const next = l === 'en' ? 'en' : 'id';
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  if (next === lang) return;
  lang = next;
  ls?.setItem('lembar.lang', lang);
  for (const f of subs) f(lang);
}
export function onLangChange(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

// t('key') → text; t('key', n, ...) when the entry is a function (counts, names, plurals).
export function t(key, ...args) {
  const pair = S[key];
  if (!pair) {
    if (typeof console !== 'undefined') console.warn('[i18n] missing', key);
    return key;
  }
  const v = pair[lang === 'en' ? 1 : 0];
  return typeof v === 'function' ? v(...args) : v;
}
