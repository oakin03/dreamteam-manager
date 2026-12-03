const test = require('node:test');
const assert = require('node:assert');
const { AutoTradeEngine } = require('../src/main/services/auto-trade-engine.cjs');

// user 2026-12-03: a friend's Scout window belongs to the board; after one "only in the last 10 minutes"
// refusal the other players of that board are not tried one by one
test('a window refusal shuts the whole friend board until it opens', () => {
  let now = 1_000_000;
  const e = Object.create(AutoTradeEngine.prototype);
  e.now = () => now;
  assert.strictEqual(e._boardShut('u1'), false);
  assert.strictEqual(e._shutBoard('u1', { success: false, message: 'not available' }), false);
  assert.strictEqual(e._boardShut('u1'), false);
  assert.strictEqual(e._shutBoard('u1', { success: false, message: "You can sign from a friend's board only in the last 10 minutes before it resets. Opens in 3 min." }), true);
  assert.strictEqual(e._boardShut('u1'), true);
  assert.strictEqual(e._boardShut('u2'), false);
  assert.ok(e._boardSeen.get('u1') >= now + 3 * 60 * 1000);
  now += 3 * 60 * 1000 + 6000;
  assert.strictEqual(e._boardShut('u1'), false);
});
