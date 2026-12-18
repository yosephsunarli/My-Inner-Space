import test from 'node:test';
import assert from 'node:assert/strict';
import { scrollFor } from '../src/keyboard.js';

const view = { from: 56, to: 441 };
const line = (top, settle = false) => ({ top, bottom: top + 22, settle, ...view });

test('a line in plain sight stays where it is while typing', () => {
  assert.equal(scrollFor(line(100)), 0);
  assert.equal(scrollFor(line(380)), 0);
});

test('a line under the toolbar or the keyboard comes up, one under the top bar comes down', () => {
  const by = scrollFor(line(472));
  assert.ok(472 - by >= view.from && 494 - by <= view.to, String(by));
  const down = scrollFor(line(20));
  assert.ok(down < 0 && 20 - down >= view.from, String(down));
});

test('when the keyboard has just opened there is room left to write on', () => {
  for (const top of [330, 420, 700, 2000]) {
    const at = top - scrollFor(line(top, true));
    assert.ok(at >= view.from && at < view.from + 0.5 * (view.to - view.from), `${top} -> ${at}`);
    assert.equal(scrollFor(line(at, true)), 0, 'and it stands still after that');
  }
  assert.equal(scrollFor(line(120, true)), 0);
});

test('odd sizes do no harm', () => {
  assert.equal(scrollFor({ top: 10, bottom: 30, from: 100, to: 90 }), 0);
  const by = scrollFor({ top: 300, bottom: 340, from: 56, to: 110 });
  assert.ok(300 - by >= 56 && 340 - by <= 110, String(by));
});
