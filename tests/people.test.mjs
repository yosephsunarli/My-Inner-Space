// People on a page: cleaning names, one key per person, and the list of everyone written about.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPerson, cleanPeople, personKey, peopleIndex, peopleRanked, initials, personHue, PEOPLE_MAX } from '../src/util.js';

test('names are cleaned but keep their spelling', () => {
  assert.equal(cleanPerson('  @Tante   Ani '), 'Tante Ani');
  assert.equal(cleanPerson("O'Brien"), "O'Brien");
  assert.equal(cleanPerson('Ayu <script>'), 'Ayu script');
  assert.equal(cleanPerson('Zoë'), 'Zoë');
  assert.equal(cleanPerson(42), '');
  assert.equal(cleanPerson('x'.repeat(60)).length, 40);
});

test('one person = one key, whatever the case or accents', () => {
  assert.equal(personKey('Zoë'), personKey('zoe'));
  assert.equal(personKey(' Tante  Ani '), 'tante ani');
  assert.deepEqual(cleanPeople(['Ayu', 'ayu', 'AYU ', 'Budi', '', null]), ['Ayu', 'Budi']);
  assert.equal(cleanPeople(Array.from({ length: 30 }, (_, i) => `P${i}`)).length, PEOPLE_MAX);
  assert.deepEqual(cleanPeople('Ayu'), []);
});

test('everyone written about, newest spelling, most pages first', () => {
  const list = [
    { id: 'a', date: '2026-01-02', people: ['ayu', 'Budi'] },
    { id: 'b', date: '2026-03-05', people: ['Ayu'] },
    { id: 'c', date: '2026-02-01', people: ['Citra'], deleted: true },
    { id: 'd', date: '2026-02-10', people: ['Budi', 'Ayu'] },
  ];
  const idx = peopleIndex(list);
  assert.equal(idx.size, 2);
  const ayu = idx.get('ayu');
  assert.equal(ayu.name, 'Ayu');
  assert.equal(ayu.count, 3);
  assert.equal(ayu.first, '2026-01-02');
  assert.equal(ayu.last, '2026-03-05');
  assert.deepEqual(ayu.ids, ['a', 'd', 'b']);
  assert.deepEqual(peopleRanked(idx).map((p) => p.name), ['Ayu', 'Budi']);
});

test('initials and a steady colour per person', () => {
  assert.equal(initials('Tante Ani'), 'TA');
  assert.equal(initials('ayu'), 'A');
  assert.equal(initials('Maria de la Cruz'), 'MC');
  assert.equal(personHue('ayu'), personHue('ayu'));
  assert.ok(personHue('ayu') >= 0 && personHue('ayu') < 360);
});
