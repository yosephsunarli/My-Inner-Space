import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { S } from '../src/strings.js';
import { t, setLang, getLang } from '../src/i18n.js';
import { _lists } from '../src/prompts.js';
import { MOODS } from '../src/moods.js';
import { PRESETS } from '../src/backgrounds.js';
import { COVER_PATTERNS } from '../src/cover.js';
import { FONTS, SIZES } from '../src/textstyle.js';
import { formatLong } from '../src/util.js';

const srcFiles = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js') && !p.endsWith('strings.js')) srcFiles.push(p);
  }
})(fileURLToPath(new URL('../src', import.meta.url)));

test('every text key used in the app has Indonesian and English', () => {
  const used = new Set();
  for (const f of srcFiles) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bt\('([a-zA-Z0-9]+\.[a-zA-Z0-9.]*)'/g)) used.add(m[1]);
  assert.ok(used.size > 200, 'found the keys');
  const missing = [...used].filter((k) => !k.endsWith('.') && !(k in S));
  assert.deepEqual(missing, []);
});

test('each entry is an [id, en] pair of the same kind', () => {
  for (const [k, v] of Object.entries(S)) {
    assert.ok(Array.isArray(v) && v.length === 2, k);
    assert.equal(typeof v[0], typeof v[1], k);
    if (Array.isArray(v[0])) assert.equal(v[0].length, v[1].length, k);
  }
});

test('lists built from keys have both languages', () => {
  for (const x of [...MOODS, ...PRESETS, ...COVER_PATTERNS, ...FONTS, ...SIZES]) {
    const label = x.label ?? x.name;
    assert.ok(label && !label.includes('.'), `${x.key || x.id} → ${label}`);
  }
  assert.equal(_lists.ID.length, _lists.EN.length, 'every question is translated');
});

test('switching language changes the words, not the diary', () => {
  const before = getLang();
  setLang('en');
  assert.equal(formatLong('2026-12-09'), 'Wednesday, 9 December 2026');
  assert.equal(t('home.monthCount', 1, 'May'), '1 page in May');
  assert.equal(MOODS[0].label, 'Amazing');
  setLang('id');
  assert.equal(formatLong('2026-12-09'), 'Rabu, 9 Desember 2026');
  assert.equal(t('home.monthCount', 3, 'Mei'), '3 catatan di Mei');
  setLang(before);
});
