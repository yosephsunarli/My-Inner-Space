import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inkFor, coverOf, spineHeight, COVER_PATTERNS, coverFaceHtml, DEFAULT_COVER } from '../src/cover.js';
import { BOOK_COLORS } from '../src/backgrounds.js';

const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('spine text picks the readable ink on every preset cover colour', () => {
  for (const c of BOOK_COLORS) assert.ok(contrast(c, inkFor(c)) >= 3.5, `${c} → ${inkFor(c)} only ${contrast(c, inkFor(c)).toFixed(2)}`);
  assert.equal(inkFor('#2f3b55'), '#fffaf0');
  assert.equal(inkFor('#efe4cf'), '#2b2018');
});

test('books made before covers existed get the default cover', () => {
  assert.deepEqual(coverOf({ id: 'x', name: 'Lama', color: '#c0643f' }), DEFAULT_COVER);
  assert.equal(coverOf({ cover: { sticker: '🌸' } }).pattern, 'linen');
  assert.ok(COVER_PATTERNS.some((p) => p.id === DEFAULT_COVER.pattern));
});

test('spine height is stable per book and inside the range', () => {
  const b = { id: 'abc123' };
  assert.equal(spineHeight(b), spineHeight({ id: 'abc123' }));
  for (const id of ['a', 'zz', 'book_42', 'Ünïcode']) {
    const h = spineHeight({ id });
    assert.ok(h >= 132 && h <= 172, `${id}: ${h}`);
  }
});

test('cover label escapes the book name', () => {
  const html = coverFaceHtml({ name: '<b>x</b>', cover: { sticker: '⭐' } });
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
  assert.ok(html.includes('⭐'));
});
