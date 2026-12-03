const { test } = require('node:test');
const assert = require('node:assert/strict');
const { watchAlerts } = require('../src/main/services/watch-alerts.cjs');

test('watch alerts: a watched player that fell to Base or lost ≥10% is reported; others not', () => {
  const players = [
    { id: 'a', name: 'A', value: 50, base: 50, previous: 52, change: -2, isBase: true },
    { id: 'b', name: 'B', value: 90, base: 40, previous: 100, change: -10, isBase: false },
    { id: 'c', name: 'C', value: 95, base: 40, previous: 100, change: -5, isBase: false },
    { id: 'd', name: 'D', value: 10, base: 10, previous: 20, change: -10, isBase: true }
  ];
  const prev = new Map([['a', { isBase: false }], ['d', { isBase: true }]]);
  const watch = ['a', 'b', 'c'].map(id => ({ playerId: id }));
  assert.deepEqual(watchAlerts(watch, players, prev).map(h => [h.name, h.becameBase, h.dropped]), [['A', true, false], ['B', false, true]]);
});
