import test from 'node:test';
import assert from 'node:assert/strict';
import { streaks, memoryDates, extractTags, addMonthsExact, addDays, isDateStr, formatLong, countWords, snippet } from '../src/util.js';
import { pickPrompt, promptText, PROMPT_COUNT } from '../src/prompts.js';

test('streaks: current run counts from today or yesterday', () => {
  const s = new Set(['2026-12-07', '2026-12-08', '2026-12-09']);
  assert.deepEqual(streaks(s, '2026-12-09'), { current: 3, longest: 3, wroteToday: true });
  assert.deepEqual(streaks(s, '2026-12-10'), { current: 3, longest: 3, wroteToday: false });
  assert.equal(streaks(s, '2026-12-11').current, 0);
  const s2 = new Set(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-02-28', '2026-03-01']);
  assert.deepEqual(streaks(s2, '2026-03-01'), { current: 2, longest: 4, wroteToday: true });
  assert.deepEqual(streaks(new Set(), '2026-03-01'), { current: 0, longest: 0, wroteToday: false });
});

test('memory dates skip days that do not exist', () => {
  const m = memoryDates('2026-03-31');
  const labels = Object.fromEntries(m.map((x) => [x.label, x.date]));
  assert.equal(labels['Seminggu lalu'], '2026-03-24');
  assert.equal(labels['Sebulan lalu'], undefined); // 31 Feb
  assert.equal(labels['Setahun lalu'], '2025-03-31');
  assert.equal(memoryDates('2028-02-29').find((x) => x.label === 'Setahun lalu'), undefined);
  assert.equal(addMonthsExact('2026-12-09', -12), '2025-12-09');
});

test('tags, dates and text helpers', () => {
  assert.deepEqual(extractTags('Hari ini #Kerja lalu #liburan_bali, email a#b, #kerja lagi'), ['kerja', 'liburan_bali']);
  assert.deepEqual(extractTags('#sedih\n#bahagia'), ['sedih', 'bahagia']);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(isDateStr('2026-02-30'), false);
  assert.equal(isDateStr('2026-12-09'), true);
  assert.equal(formatLong('2026-12-09'), 'Rabu, 9 Desember 2026');
  assert.equal(countWords('  satu dua\ntiga '), 3);
  assert.equal(snippet('a'.repeat(200), 10).length, 10);
});

test('the surprise question is stable for a date and skips recent ones', () => {
  const a = pickPrompt('2026-12-09');
  assert.equal(a, pickPrompt('2026-12-09'));
  assert.ok(Number.isInteger(a) && a >= 0 && a < PROMPT_COUNT);
  assert.ok(promptText(a).length > 10);
  const recent = Array.from({ length: PROMPT_COUNT - 1 }, (_, i) => i).filter((i) => i !== 7);
  assert.equal(pickPrompt('2026-12-09', [...recent, a].filter((i) => i !== 7)), 7, 'only unused question left');
  assert.ok(Number.isInteger(pickPrompt('2026-12-09', Array.from({ length: PROMPT_COUNT }, (_, i) => i))), 'all used: still picks one');
});

test('tag field cleans what people type', async () => {
  const { cleanTag, cleanTags, TAG_MAX } = await import('../src/util.js');
  assert.equal(cleanTag('#Liburan Bali'), 'liburan-bali');
  assert.equal(cleanTag('  Kerja!! '), 'kerja');
  assert.equal(cleanTag('#'), '');
  assert.deepEqual(cleanTags(['Ngopi', '#ngopi', 'jalan-jalan', '']), ['ngopi', 'jalan-jalan']);
  assert.equal(cleanTags(Array.from({ length: 15 }, (_, i) => 'tag' + i)).length, TAG_MAX);
});

test('another writing prompt is never the same one twice in a row', async () => {
  const { randomPrompt, PROMPT_COUNT } = await import('../src/prompts.js');
  let p = 0;
  for (let k = 0; k < 200; k++) {
    const n = randomPrompt(p);
    assert.ok(n !== p && n >= 0 && n < PROMPT_COUNT);
    p = n;
  }
});

test('stickers from storage or another device are cleaned and capped', async () => {
  const { cleanStickers, STICKER_MAX } = await import('../src/util.js');
  assert.deepEqual(cleanStickers(null), []);
  assert.deepEqual(cleanStickers('nope'), []);
  const [a] = cleanStickers([{ id: 'a1', v: '🌸', x: 1.7, y: -3, s: 5, r: 400 }]);
  assert.deepEqual(a, { id: 'a1', v: '🌸', x: 1, y: 0, s: 0.9, r: 180 });
  const [b] = cleanStickers([{ v: 'tape:mint', x: 'x', y: NaN }]);
  assert.equal(b.v, 'tape:mint');
  assert.equal(b.x, 0.5);
  assert.equal(b.y, 0.5);
  assert.ok(b.id.length > 0);
  assert.equal(cleanStickers([{ x: 1 }, { v: 7 }, { v: 'x'.repeat(40) }]).length, 0);
  // photos keep their picture and shape; anything that is not an image is dropped
  const src = 'data:image/webp;base64,AAAA';
  const [p] = cleanStickers([{ id: 'p1', v: 'photo', src, a: 1.5, x: 0.5, y: 2, s: 2, r: 3 }]);
  assert.deepEqual(p, { id: 'p1', v: 'photo', x: 0.5, y: 2, s: 1, r: 3, src, a: 1.5 });
  assert.equal(cleanStickers([{ v: 'photo' }, { v: 'photo', src: 'javascript:alert(1)' }, { v: 'photo', src: 'https://x.test/a.png' }]).length, 0);
  assert.equal(cleanStickers([{ v: 'photo', src, s: 0.01 }])[0].s, 0.2);
  const many = Array.from({ length: STICKER_MAX + 5 }, () => ({ v: '⭐' }));
  assert.equal(cleanStickers(many).length, STICKER_MAX);
});
