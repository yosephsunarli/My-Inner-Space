import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanDrawing, SK_W, SK_H0, SK_HMAX } from '../src/util.js';
import { floodFill } from '../src/floodfill.js';

test('cleanDrawing: keeps a picture, its length and its paper; drops junk', () => {
  assert.equal(cleanDrawing(null), null);
  assert.equal(cleanDrawing('nope'), null);
  // nothing drawn, nothing changed: no drawing at all
  assert.equal(cleanDrawing({ h: SK_H0, bg: 'plain', src: null }), null);
  assert.deepEqual(cleanDrawing({ w: 5, h: 2250, bg: 'grid', src: 'data:image/webp;base64,AAA' }), { w: SK_W, h: 2250, bg: 'grid', src: 'data:image/webp;base64,AAA' });
  // a blank sheet that was made longer or given lines is kept, so the page opens the same way
  assert.deepEqual(cleanDrawing({ h: 3000, bg: 'lines' }), { w: SK_W, h: 3000, bg: 'lines', src: null });
  assert.deepEqual(cleanDrawing({ h: 99999, bg: 'stripes', src: 'https://x.test/a.png' }), { w: SK_W, h: SK_HMAX, bg: 'plain', src: null });
  assert.equal(cleanDrawing({ h: 10, src: 'javascript:alert(1)' }), null);
});

// a tiny fake canvas: W x H pixels, RGBA
function fakeCtx(W, H) {
  const data = new Uint8ClampedArray(W * H * 4);
  return {
    canvas: { width: W, height: H },
    getImageData: () => ({ data: new Uint8ClampedArray(data) }),
    putImageData: (img) => data.set(img.data),
    px: (x, y) => [...data.slice((y * W + x) * 4, (y * W + x) * 4 + 4)],
    set: (x, y, rgba) => data.set(rgba, (y * W + x) * 4),
  };
}

test('floodFill: fills the see-through space inside a box and stops at its lines', () => {
  const c = fakeCtx(10, 10);
  // a black box from (2,2) to (7,7)
  for (let i = 2; i <= 7; i++) for (const [x, y] of [[i, 2], [i, 7], [2, i], [7, i]]) c.set(x, y, [0, 0, 0, 255]);
  floodFill(c, 4, 4, '#ff0000');
  assert.deepEqual(c.px(4, 4), [255, 0, 0, 255]);
  assert.deepEqual(c.px(6, 6), [255, 0, 0, 255]);
  assert.deepEqual(c.px(2, 4), [0, 0, 0, 255], 'the line stays black');
  assert.equal(c.px(0, 0)[3], 0, 'outside the box stays see-through');
  assert.equal(c.px(9, 9)[3], 0);
});

test('floodFill: repaints a coloured area; same colour or outside the canvas does nothing', () => {
  const c = fakeCtx(4, 4);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) c.set(x, y, [0, 0, 255, 255]);
  floodFill(c, 0, 0, '#00ff00');
  assert.deepEqual(c.px(1, 3), [0, 255, 0, 255]);
  assert.equal(c.px(2, 3)[3], 0, 'the area does not grow into the see-through paper');
  // a soft (half see-through) blue edge pixel takes the new colour and keeps its softness
  const e = fakeCtx(3, 1);
  e.set(0, 0, [0, 0, 255, 255]);
  e.set(1, 0, [0, 0, 255, 120]);
  e.set(2, 0, [0, 0, 0, 255]);
  floodFill(e, 0, 0, '#00ff00');
  assert.deepEqual(e.px(1, 0), [0, 255, 0, 120]);
  assert.deepEqual(e.px(2, 0), [0, 0, 0, 255], 'a black line next to it stays black');
  const before = c.px(0, 0);
  floodFill(c, 0, 0, '#00ff00');
  assert.deepEqual(c.px(0, 0), before);
  floodFill(c, -1, 9, '#000000');
  assert.deepEqual(c.px(0, 0), before);
});
