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

// 2026-12-06 leak: 15 Card Factory sides befriending the same outside account at once each opened a
// connection for it; only the last stayed in the map, the others were never closed (15 000 sockets)
test('plain connections: callers at once for one account share one socket, none is left open', async () => {
  const { FriendNetwork } = require('../src/main/services/friend-network.cjs');
  const { createWorld } = require('./fake-trade-game.cjs');
  const { createSocket } = createWorld({ A: { name: 'A' } });
  const made = [];
  const counting = (url, opts) => { const s = createSocket(url, opts); made.push(s); return s; };
  const store = { getAccounts: () => [{ id: 'A', name: 'A' }], getAccountProfile: () => ({ accounts: { A: { userId: 'A' } } }) };
  const sessions = { get: async a => { await new Promise(r => setTimeout(r, 5)); return { userId: a.id, cookieHeader: 'c' }; } };
  const fn = new FriendNetwork({ store, sessions, createSocket: counting, activity: { add() {} } });
  const got = await Promise.all(Array.from({ length: 15 }, () => fn.plain('A')));
  assert.strictEqual(new Set(got.map(e => e.gs)).size, 1);
  assert.strictEqual(made.length, 1);
  fn.closeAll();
});
