// Weather & place values a page keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { kindFromCode, cleanPlace, cleanWeather, weatherLine, weatherEmoji } from '../src/weather.js';

test('weather codes become simple kinds', () => {
  assert.equal(kindFromCode(0), 'clear');
  assert.equal(kindFromCode(2), 'partly');
  assert.equal(kindFromCode(3), 'cloudy');
  assert.equal(kindFromCode(45), 'fog');
  assert.equal(kindFromCode(53), 'drizzle');
  assert.equal(kindFromCode(63), 'rain');
  assert.equal(kindFromCode(81), 'rain');
  assert.equal(kindFromCode(75), 'snow');
  assert.equal(kindFromCode(95), 'storm');
});

test('a place keeps a short name and a rounded position only', () => {
  assert.deepEqual(cleanPlace({ name: '  Tanah Abang, Jakarta ', lat: -6.21544, lon: 106.81234, street: 'x' }), { name: 'Tanah Abang, Jakarta', lat: -6.22, lon: 106.81 });
  assert.deepEqual(cleanPlace({ name: 'Rumah nenek', lat: null, lon: null }), { name: 'Rumah nenek', lat: null, lon: null });
  assert.equal(cleanPlace({ name: '' }), null);
  assert.equal(cleanPlace(null), null);
  assert.equal(cleanPlace({ name: 'x', lat: 200, lon: 5 }).lat, null);
});

test('weather keeps a known kind, a whole temperature and night', () => {
  assert.deepEqual(cleanWeather({ k: 'rain', t: 27.6, night: true, extra: 1 }), { k: 'rain', t: 28, night: true });
  assert.deepEqual(cleanWeather({ k: 'clear' }), { k: 'clear' });
  assert.equal(cleanWeather({ k: 'lava' }), null);
  assert.deepEqual(cleanWeather({ k: 'fog', t: NaN }), { k: 'fog' });
  assert.equal(weatherEmoji({ k: 'clear', night: true }), '🌙');
  assert.equal(weatherLine({ name: 'Bandung' }, { k: 'rain', t: 22 }), '🌧️ 22° · Bandung');
  assert.equal(weatherLine(null, { k: 'cloudy' }), '☁️');
});
