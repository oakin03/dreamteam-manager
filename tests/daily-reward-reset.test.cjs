const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { AppStore } = require('../src/main/services/store.cjs');
const { DailyRewardService, nextDailyResetAt, waitMsOf, rewardText, retryAfterMs } = require('../src/main/services/daily-reward-service.cjs');

// A fake game socket: answers dailyRewards:* from a small tier model. Like the live game
// (2026-10-25) a claim on a socket that is not registered answers 'User ID is required'.
function fakeGame({ tier = 1, ready = true, waitMs = 600000, claimReply = null } = {}) {
  const game = { tier, ready, emits: [], claims: 0 };
  game.createSocket = () => {
    const socket = new EventEmitter();
    socket.connected = true;
    socket.close = () => {};
    socket.emit = (event, payload) => {
      if (['connect', 'dailyRewards:progressResult', 'dailyRewards:claimResult', 'registrationSuccess'].includes(event)) return EventEmitter.prototype.emit.call(socket, event, payload);
      game.emits.push({ event, payload });
      setImmediate(() => {
        if (event === 'register') { socket.registered = true; EventEmitter.prototype.emit.call(socket, 'registrationSuccess', { success: true }); return; }
        if (event === 'dailyRewards:claim' && !socket.registered) { EventEmitter.prototype.emit.call(socket, 'dailyRewards:claimResult', { success: false, error: 'User ID is required' }); return; }
        if (event === 'dailyRewards:getProgress') {
          const done = game.tier > 6;
          EventEmitter.prototype.emit.call(socket, 'dailyRewards:progressResult', { success: true, data: {
            currentTier: Math.min(game.tier, 6), isComplete: done, isReadyToClaim: !done && game.ready,
            timeUntilClaim: game.ready ? 0 : waitMs, totalTiers: 6, nextClaimTime: game.ready ? null : new Date(Date.now() + waitMs).toISOString()
          } });
        } else if (event === 'dailyRewards:claim') {
          game.claims++;
          let reply = claimReply;
          if (!reply) {
            const claimed = game.tier;
            game.tier++;
            game.ready = false;
            reply = { success: true, data: { currentTier: claimed, isComplete: claimed >= 6, rewards: [{ type: 'ITEM', amount: 2, item: { name: 'Energy Drink' } }] } };
          }
          EventEmitter.prototype.emit.call(socket, 'dailyRewards:claimResult', reply);
        }
      });
      return true;
    };
    setImmediate(() => EventEmitter.prototype.emit.call(socket, 'connect'));
    return socket;
  };
  return game;
}

function fixture(t, game) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtm-reward-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new AppStore(dir);
  store.saveAccounts([{ id: 'main', name: 'Main' }]);
  const events = [];
  const service = (savedStore = store) => new DailyRewardService({
    store: savedStore,
    activity: { add: e => events.push(e) },
    engine: { states: () => ({}) },
    sessions: { get: async () => ({ userId: 'u1', cookieHeader: 'c=1' }), invalidate: () => {} },
    createSocket: game?.createSocket,
    onChanged: () => {}
  });
  return { dir, store, service, events, account: store.getAccounts()[0] };
}

test('Reset is 19:00 Türkiye time, including a new day after the boundary', () => {
  assert.equal(new Date(nextDailyResetAt(Date.parse('2026-05-01T15:59:00Z'))).toISOString(), '2026-05-01T16:00:10.000Z');
  assert.equal(new Date(nextDailyResetAt(Date.parse('2026-05-01T16:00:20Z'))).toISOString(), '2026-05-02T16:00:10.000Z');
});

test('Progress, rewards and refusals are read from the socket replies', () => {
  assert.equal(waitMsOf({ isReadyToClaim: true }), 0);
  assert.equal(waitMsOf({ nextClaimTime: '2026-01-01T00:10:00Z' }, Date.parse('2026-01-01T00:00:00Z')), 600000);
  assert.equal(waitMsOf({ timeUntilClaim: 5000 }), 5000);
  assert.equal(waitMsOf({}), null);
  assert.equal(rewardText([{ type: 'XP', amount: 500 }, { type: 'ITEM', amount: 2, item: { name: 'Energy Drink' } }]), '500 XP, 2 Energy Drink');
  assert.equal(retryAfterMs({ error: 'Please wait 12 seconds' }), 12000);
  assert.equal(retryAfterMs({ error: 'Rate limit', retryAfter: 30 }), 30000);
});

test('A ready tier is claimed over the socket, then the next timer is waited', async t => {
  const game = fakeGame({ tier: 3, ready: true, waitMs: 1200000 });
  const { service, events, account } = fixture(t, game);
  const svc = service();
  const result = await svc.checkOrClaim(account, new AbortController().signal);
  assert.equal(game.claims, 1);
  assert.deepEqual(game.emits.find(e => e.event === 'dailyRewards:claim').payload, { userId: 'u1' });
  assert.ok(result.delayMs > 1200000 - 5000 && result.delayMs < 1200000 + 5000);
  assert.equal(svc.snapshot().main.status, 'waiting');
  assert.ok(events.some(e => e.code === 'dw.claimed' && e.params.tier === 3 && e.params.rewards === '2 Energy Drink'));
  assert.equal(game.emits.filter(e => e.event === 'register').length, 1, 'registers once for the claim');
  assert.ok(!events.some(e => e.code === 'dw.refused'));
});

test('Sixth claim holds the account until the reset and survives a restart', async t => {
  const game = fakeGame({ tier: 6, ready: true });
  const { service, store, dir, events, account } = fixture(t, game);
  const result = await service().checkOrClaim(account, new AbortController().signal);
  assert.ok(result.delayMs > 1000);
  assert.ok(events.some(e => e.code === 'dw.completed'));
  const saved = store.getDailyRewards().accounts.main;
  assert.equal(saved.reason, 'completed');
  store.flush(); // the app writes pending saves on quit
  const restarted = service(new AppStore(dir));
  assert.equal(restarted.snapshot().main.status, 'completed');
});

test('A refused claim waits as long as the server asks', async t => {
  const game = fakeGame({ tier: 2, ready: true, claimReply: { success: false, error: 'Please wait 20 seconds before claiming' } });
  const { service, events, account } = fixture(t, game);
  const result = await service().checkOrClaim(account, new AbortController().signal);
  assert.equal(result.delayMs, 21500);
  assert.ok(events.some(e => e.code === 'dw.refused'));
});

test('An already complete day only waits for the reset', async t => {
  const game = fakeGame({ tier: 7 });
  const { service, account } = fixture(t, game);
  const svc = service();
  await svc.checkOrClaim(account, new AbortController().signal);
  assert.equal(game.claims, 0);
  assert.equal(svc.snapshot().main.status, 'completed');
});

test('Accounts without Auto Play are collected too, unless turned off or everything is stopped (one group, no worker each)', async t => {
  const { store } = fixture(t, fakeGame({ tier: 7 }));
  store.saveAccounts([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'n', name: 'New', signupPending: true }]);
  let paused = false;
  const svc = new DailyRewardService({ store, activity: { add() {} }, engine: { states: () => ({}) }, sessions: {}, isPaused: () => paused, staggerMs: 0, onChanged() {} });
  svc.runGroup = signal => new Promise(r => signal.addEventListener('abort', r));
  await svc.sync();
  assert.deepEqual(svc.followerIds(), ['a', 'b'], 'no entry for an unfinished signup');
  assert.equal(svc.workers.size, 0, 'nobody has a waiter of their own');
  assert.ok(svc.group, 'one shared waiter');
  paused = true;
  await svc.sync();
  assert.deepEqual(svc.followerIds(), [], 'Stop all automations stops them');
  paused = false;
  store.saveSettings({ ...store.getSettings(), dailyRewardIdle: false });
  await svc.sync();
  assert.deepEqual(svc.followerIds(), [], 'setting off: only Auto Play accounts');
  await svc.stop();
});

// One game with its own tier model per user (u-<account id>): ready / waiting, a claim starts a 20 minute timer.
function fakeWorld(users) {
  const world = { users, claims: [] };
  world.createSocket = () => {
    const socket = new EventEmitter();
    socket.connected = true;
    socket.close = () => {};
    socket.emit = (event, payload) => {
      if (['connect', 'dailyRewards:progressResult', 'dailyRewards:claimResult', 'registrationSuccess'].includes(event)) return EventEmitter.prototype.emit.call(socket, event, payload);
      setImmediate(() => {
        const u = world.users[payload?.userId];
        if (event === 'register') { socket.registered = true; EventEmitter.prototype.emit.call(socket, 'registrationSuccess', { success: true }); return; }
        if (event === 'dailyRewards:getProgress') {
          const left = Math.max(0, u.readyAt - Date.now());
          EventEmitter.prototype.emit.call(socket, 'dailyRewards:progressResult', { success: true, data: { currentTier: u.tier, isComplete: false, isReadyToClaim: left === 0, timeUntilClaim: left, totalTiers: 6, nextClaimTime: left ? new Date(u.readyAt).toISOString() : null } });
        } else if (event === 'dailyRewards:claim') {
          if (!socket.registered) { EventEmitter.prototype.emit.call(socket, 'dailyRewards:claimResult', { success: false, error: 'User ID is required' }); return; }
          world.claims.push(payload.userId);
          u.tier++; u.readyAt = Date.now() + 1200000;
          EventEmitter.prototype.emit.call(socket, 'dailyRewards:claimResult', { success: true, data: { currentTier: u.tier - 1, isComplete: false, rewards: [] } });
        }
      });
      return true;
    };
    setImmediate(() => EventEmitter.prototype.emit.call(socket, 'connect'));
    return socket;
  };
  return world;
}

test('One leader waits; at its timer everybody claims at once, an account out of step gets a waiter of its own', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtm-reward-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new AppStore(dir);
  store.saveAccounts([{ id: 'm', name: 'M' }, { id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
  const profile = store.getAccountProfile?.() || {};
  store.getAccountProfile = () => ({ ...profile, realMainAccountId: 'm' });
  const world = fakeWorld({
    'u-m': { tier: 1, readyAt: 0 }, 'u-a': { tier: 1, readyAt: 0 }, 'u-b': { tier: 1, readyAt: 0 },
    'u-c': { tier: 2, readyAt: Date.now() + 3600000 } // claimed by hand, an hour to wait
  });
  const events = [];
  const svc = new DailyRewardService({
    store, activity: { add: e => events.push(e) }, engine: { states: () => ({}) },
    sessions: { get: async a => ({ userId: 'u-' + a.id, cookieHeader: 'c=1' }), invalidate() {} },
    createSocket: world.createSocket, onChanged() {}, sliceMs: 20, afterClaimMs: 5
  });
  await svc.sync();
  assert.equal(svc.pickLeader(['m', 'a', 'b', 'c']), 'a', 'the leader is not the Main');
  await new Promise(r => setTimeout(r, 400));
  assert.deepEqual([...world.claims].sort(), ['u-a', 'u-b', 'u-m'], 'everybody ready claimed once');
  assert.equal(svc.leaderId, 'a');
  assert.deepEqual([...svc.workers.keys()], ['c'], 'the account on another timer waits on its own');
  svc.batch.flush();
  const sum = events.filter(e => e.code === 'dw.sumOk');
  assert.equal(sum.length, 1, 'one summary line per wave');
  assert.equal(sum[0].message, 'Daily Reward collected 1/6 · 3 succeeded');
  assert.deepEqual([sum[0].params.ok, sum[0].params.tier], [3, 1]);
  assert.ok(!events.some(e => ['dw.refused', 'dw.failed', 'dw.busy'].includes(e.code)));
  assert.equal(svc.snapshot().m.status, 'waiting');
  await svc.stop();
});

test('A worker of its own ends when its timer is back in step with the leader', async t => {
  const { store } = fixture(t, fakeGame({ tier: 7 }));
  const svc = new DailyRewardService({ store, activity: { add() {} }, engine: { states: () => ({}) }, sessions: {}, onChanged() {} });
  svc.group = {};
  svc.leaderId = 'a';
  const at = Date.now() + 1200000;
  svc.leaderNextAt = at;
  svc.states.set('x', { status: 'waiting', nextAt: new Date(at + 30000).toISOString(), error: null });
  assert.equal(svc.inStep('x', at, {}), true);
  svc.states.set('x', { status: 'waiting', nextAt: new Date(at + 600000).toISOString(), error: null });
  assert.equal(svc.inStep('x', at, {}), false, 'another tier / hand-claimed');
  svc.states.set('x', { status: 'waiting', nextAt: new Date(at).toISOString(), error: 'cooldown' });
  assert.equal(svc.inStep('x', at, { retry: true }), false, 'a refused claim stays on its own');
});

test('The claim uses the registered connection another service already holds', async t => {
  const { GameSocket } = require('../src/main/services/game-socket.cjs');
  const game = fakeGame({ tier: 2, ready: true, waitMs: 600000 });
  const { service, account } = fixture(t, game);
  const borrowedCalls = [];
  const original = GameSocket.borrow;
  GameSocket.borrow = () => ({ call: async (event, payload) => { borrowedCalls.push(event); game.tier++; game.ready = false; return { success: true, data: { currentTier: 2, rewards: [] } }; } });
  t.after(() => { GameSocket.borrow = original; });
  await service().checkOrClaim(account, new AbortController().signal);
  assert.deepEqual(borrowedCalls, ['dailyRewards:claim']);
  assert.equal(game.emits.filter(e => e.event === 'register').length, 0, 'no own register');
});

test('A claim connection taken back by another sign-in is not a game outage and stays quiet', async t => {
  const { isKickError, isOutageError } = require('../src/main/services/daily-reward-service.cjs');
  const kicked = Object.assign(new Error('Signed in elsewhere; the game closed this connection.'), { code: 'KICKED' });
  assert.equal(isKickError(kicked), true);
  assert.equal(isOutageError(kicked), false);
  assert.equal(isKickError(new Error('Game socket disconnected.')), true);
  assert.equal(isOutageError(new Error('Game socket could not connect: websocket error')), true);
  const { isNetError } = require('../src/main/services/game-health.cjs');
  assert.equal(isNetError(kicked), false, 'gameHealth ignores kicks');

  const { store } = fixture(t, fakeGame({ tier: 7 }));
  const logs = [];
  let down = 0;
  const svc = new DailyRewardService({ store, activity: { add: e => logs.push(e) }, engine: { states: () => ({}) }, sessions: { get: async () => { throw kicked; }, invalidate() {} }, gameHealth: { isDown: () => false, reportDown: () => { down++; } }, onChanged() {} });
  const controller = new AbortController();
  const p = svc.runWorker('main', controller.signal).catch(() => {});
  await new Promise(r => setTimeout(r, 50));
  controller.abort();
  await p;
  assert.equal(down, 0, 'no game-down report');
  assert.ok(logs.some(l => l.code === 'dw.busy') && !logs.some(l => l.code === 'dw.failed'));
});

test('An account in an Auto Play match is not claimed on its own connection', async t => {
  const game = fakeGame({ tier: 2, ready: true });
  const { store } = fixture(t, game);
  const svc = new DailyRewardService({ store, activity: { add() {} }, engine: { states: () => ({ main: { status: 'running' } }) }, sessions: { get: async () => ({ userId: 'u1', cookieHeader: 'c=1' }) }, createSocket: game.createSocket, onChanged() {} });
  svc.inMatch = async () => true;
  const r = await svc.checkOrClaim(store.getAccounts()[0], new AbortController().signal);
  assert.equal(game.claims, 0);
  assert.equal(r.delayMs, 60000);
});

test('Another service signing the account in during the claim: its connection is used, no own register (no kick)', async t => {
  const { GameSocket } = require('../src/main/services/game-socket.cjs');
  const game = fakeGame({ tier: 2, ready: true, waitMs: 600000 });
  const { service, account } = fixture(t, game);
  const lateCalls = [];
  const original = GameSocket.borrow;
  let n = 0;
  // nobody holds the account at first; Market registers while the unregistered claim is answered
  GameSocket.borrow = () => (++n <= 2 ? null : { call: async event => { lateCalls.push(event); game.tier++; game.ready = false; return { success: true, data: { currentTier: 2, rewards: [] } }; } });
  t.after(() => { GameSocket.borrow = original; });
  await service().checkOrClaim(account, new AbortController().signal);
  assert.deepEqual(lateCalls, ['dailyRewards:claim']);
  assert.equal(game.emits.filter(e => e.event === 'register').length, 0, 'no own register');
});
