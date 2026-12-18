import test from 'node:test';
import assert from 'node:assert/strict';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { toStore, fromStore, placeFor, isTime, nowTime, PageDoc, MomentNode } from '../src/timeline.js';

const p = (text) => ({ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) });
const page = {
  type: 'doc',
  content: [
    p('Pagi'),
    { type: 'moment', attrs: { time: '19:19' }, content: [{ type: 'image', attrs: { src: 'data:image/png;base64,AA==' } }, p('Mmmm fresh')] },
    { type: 'moment', attrs: { time: '19:20' }, content: [p('Tralala')] },
    { type: 'blockquote', content: [p('kutipan biasa')] },
    p(),
  ],
};

test('a timeline is stored as quotes with a time, and comes back as it was', () => {
  const stored = toStore(page);
  assert.deepEqual(stored.content.map((n) => n.type), ['paragraph', 'blockquote', 'blockquote', 'blockquote', 'paragraph']);
  assert.equal(page.content[1].type, 'moment', 'the page itself is not changed');
  assert.deepEqual(fromStore(stored), page);
  for (const x of [null, undefined, '', { type: 'doc' }]) assert.equal(fromStore(x), x);
});

test('versions from before the timeline can still read the page', () => {
  const old = getSchema([StarterKit, Image.configure({ allowBase64: true })]);
  const doc = old.nodeFromJSON(toStore(page)); // throws on a block it does not know
  doc.check();
  assert.equal(doc.textContent, 'PagiMmmm freshTralalakutipan biasa');
  assert.throws(() => old.nodeFromJSON(page));
});

test('moments stand only at the top of the page, and an empty line is the normal one', () => {
  const now = getSchema([StarterKit.configure({ document: false }), PageDoc, MomentNode, Image]);
  now.nodeFromJSON(page).check();
  const nested = { type: 'doc', content: [{ type: 'moment', attrs: { time: '10:00' }, content: [{ type: 'moment', attrs: { time: '11:00' }, content: [p('x')] }] }] };
  assert.throws(() => now.nodeFromJSON(nested).check());
  assert.equal(now.nodes.doc.contentMatch.defaultType.name, 'paragraph');
});

test('a moment goes to the place its time asks for', () => {
  const day = ['07:05', '12:30', '19:20'];
  assert.equal(placeFor(day, 2, '06:10'), 0);
  assert.equal(placeFor(day, 0, '13:00'), 1);
  assert.equal(placeFor(day, 0, '23:00'), 2);
  assert.equal(placeFor(day, 1, '12:45'), 1);
  assert.equal(placeFor(day, 1, '07:05'), 1);
  assert.equal(placeFor(day, 2, '00:30'), 2, 'after midnight is still the same night');
  assert.equal(placeFor(['09:00'], 0, '08:00'), 0);
});

test('times', () => {
  assert.ok(isTime('00:00') && isTime('23:59'));
  for (const x of ['24:00', '9:00', '12:60', '', null, 900]) assert.ok(!isTime(x));
  assert.equal(nowTime(new Date(2026, 11, 18, 7, 5)), '07:05');
});
