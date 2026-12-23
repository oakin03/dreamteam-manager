const test = require('node:test');
const assert = require('node:assert');
const guard = require('../src/main/services/customer-guard.cjs');

function fakeStore({ accounts, defs, users }) {
  let settings = { accountRoleDefs: defs };
  let list = accounts;
  return {
    getSettings: () => settings, saveSettings: s => { settings = s; },
    getAccounts: () => list, saveAccounts: a => { list = a; },
    getAccountProfile: () => ({ accounts: users })
  };
}

test('customer guard: inert until configured, then defaults (sign-ins + Daily Reward on, the rest off)', () => {
  guard._reset();
  assert.equal(guard.allows('c1', 'pvp'), true);
  assert.equal(guard.blockedEvent('findPvpMatch', 'u1'), null);
  const store = fakeStore({
    accounts: [{ id: 'c1', name: 'Cust1', role: 'old' }, { id: 's1', name: 'Side1', role: null }],
    defs: [{ id: 'main', name: 'Main' }, { id: 'old', name: 'Müşteri', color: '#123456' }],
    users: { c1: { userId: 'u1' }, s1: { userId: 'u2' } }
  });
  guard.configure({ store, activity: { add() {} }, onChanged() {} });
  // the custom "Müşteri" role became the fixed one, with its colour
  assert.equal(store.getAccounts()[0].role, 'customer');
  assert.deepEqual(store.getSettings().accountRoleDefs.map(d => d.id), ['main', 'customer']);
  assert.equal(store.getSettings().accountRoleDefs[1].color, '#123456');
  assert.deepEqual(guard.customerIds(), ['c1']);
  assert.equal(guard.allows('c1', 'dailyReward'), true);
  assert.equal(guard.allows('c1', 'signIn'), true);
  assert.equal(guard.allows('c1', 'signIn600'), true);
  assert.equal(guard.allows('c1', 'tournament'), true);
  for (const k of ['tasks', 'friendly', 'group', 'pvp', 'big3', 'ots', 'draft']) assert.equal(guard.allows('c1', k), false, k);
  assert.equal(guard.allows('s1', 'pvp'), true);
  assert.deepEqual(guard.filter(['c1', 's1'], 'pvp'), ['s1']);
  assert.deepEqual(guard.withoutCustomers(['c1', 's1']), ['s1']);
  // the socket safety net: by the event and the customer's user id only
  assert.match(guard.blockedEvent('findPvpMatch', 'u1'), /Müşteri/);
  assert.equal(guard.blockedEvent('findPvpMatch', 'u2'), null);
  assert.equal(guard.blockedEvent('quickPlay', 'u1'), null);
  assert.equal(guard.blockedEvent('claimSignInReward', 'u1'), null);
  // the work done for a customer is never blocked (user 2026-12-12): TK/APK/TIX transfer, synthesis,
  // activation, Auto Trade, Trading Hall, market and Card Factory events
  for (const e of ['CallBackFreeAgent', 'acceptTrade', 'cancelTradeRoom', 'confirmTrade', 'createTradeRoom', 'firePlayer', 'getCallbackItem', 'getFreeAgent', 'signFreeAgent', 'joinTradeRoom', 'selectTradePlayers', 'useCallbackItem', 'market:sellPlayer', 'market:getMyPlayerListings', 'market:buyPlayer', 'market:getMarketPlayers', 'starcard:activateCard', 'starcard:makeStarCards', 'starcard:synthesize', 'starcard:getUserStarCards'])
    assert.equal(guard.blockedEvent(e, 'u1'), null, e);
  guard.set('pvp', true);
  assert.equal(guard.allows('c1', 'pvp'), true);
  assert.equal(guard.blockedEvent('findPvpMatch', 'u1'), null);
  // never saved: a new start is back at the defaults
  guard.configure({ store, activity: { add() {} }, onChanged() {} });
  assert.equal(guard.allows('c1', 'pvp'), false);
  guard._reset();
});

test('GameSocket refuses a switched-off event of a customer before sending it', async () => {
  guard._reset();
  const { GameSocket } = require('../src/main/services/game-socket.cjs');
  const store = fakeStore({ accounts: [{ id: 'c1', name: 'Cust1', role: 'customer' }], defs: [{ id: 'customer', name: 'Müşteri' }], users: { c1: { userId: 'u1' } } });
  guard.configure({ store, activity: { add() {} }, onChanged() {} });
  let sent = 0;
  const socket = { on() {}, off() {}, emit() { sent++; }, timeout() { return { emit: () => { sent++; } }; } };
  const gs = new GameSocket(socket);
  await assert.rejects(gs.ack('claimDailyTaskReward', { userId: 'u1', taskId: 't' }), /Müşteri/);
  await assert.rejects(gs.call('dailySlot:spin', { userId: 'u1' }, 'dailySlot:spinResult'), /Müşteri/);
  assert.equal(sent, 0);
  guard._reset();
});
