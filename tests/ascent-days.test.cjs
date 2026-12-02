const test = require('node:test');
const assert = require('node:assert/strict');
const { record, totals, dayOf, selectByLosses } = require('../src/main/services/ascent-days.cjs');

// 19:00 TR = 16:00 UTC
const at = (iso) => Date.parse(iso);

test('the game day turns at 19:00 TR', () => {
  assert.equal(dayOf(at('2026-12-03T15:59:00Z')), '2026-12-03'); // 18:59 TR
  assert.equal(dayOf(at('2026-12-03T16:00:00Z')), '2026-12-04'); // 19:00 TR
});

test('only the last 3 game days are kept', () => {
  let d = {};
  d = record(d, 'a', false, at('2026-12-01T10:00:00Z'));
  d = record(d, 'a', true, at('2026-12-02T10:00:00Z'));
  d = record(d, 'a', false, at('2026-12-03T10:00:00Z'));
  d = record(d, 'a', false, at('2026-12-03T12:00:00Z'));
  assert.deepEqual(totals(d, at('2026-12-03T12:00:00Z')).a, { w: 1, l: 3, days: { '2026-12-01': { w: 0, l: 1 }, '2026-12-02': { w: 1, l: 0 }, '2026-12-03': { w: 0, l: 2 } } });
  // the next game day (19:00 TR) drops 12-01
  d = record(d, 'a', true, at('2026-12-03T16:30:00Z'));
  assert.deepEqual(Object.keys(d.a).sort(), ['2026-12-02', '2026-12-03', '2026-12-04']);
  assert.equal(totals(d, at('2026-12-03T16:30:00Z')).a.l, 2);
  // old days vanish from the totals even before a new record
  assert.equal(totals(d, at('2026-12-10T00:00:00Z')).a.l, 0);
});

test('selection: losses >= N', () => {
  const tot = { a: { l: 3 }, b: { l: 4 }, c: { l: 6 }, d: { l: 0 } };
  assert.deepEqual(selectByLosses(tot, 4), ['b', 'c']);
  assert.deepEqual(selectByLosses(tot, 1), ['a', 'b', 'c']);
  assert.deepEqual(selectByLosses(tot, 6), ['c']);
});
