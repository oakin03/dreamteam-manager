const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CardFactoryService } = require('../src/main/services/card-factory-service.cjs');
const { createWorld, player } = require('./fake-trade-game.cjs');
const { FriendNetwork } = require('../src/main/services/friend-network.cjs');

// T = target, A / B = sides, O = one of our accounts outside the run
function setup(users, opts = {}) {
  const { world, createSocket } = createWorld(users);
  const ids = Object.keys(users);
  const accs = ids.map(id => ({ id, name: users[id].name || id }));
  let saved = opts.saved || null;
  const logs = [];
  const store = {
    getAccounts: () => accs,
    getAccountProfile: () => ({ accounts: Object.fromEntries(ids.map(id => [id, { userId: id }])) }),
    getCardMetadata: () => opts.meta || {},
    getCardFactory: () => saved, saveCardFactory: v => { saved = JSON.parse(JSON.stringify(v)); }
  };
  const sessions = { get: async a => ({ userId: a.id, cookieHeader: 'c' }) };
  const friendNet = opts.friends ? new FriendNetwork({ store, sessions, createSocket, activity: { add: e => logs.push(e) }, onChanged() {} }) : null;
  const paused = [];
  const svc = new CardFactoryService({ store, activity: { add: e => logs.push(e) }, sessions, createSocket, friendNet, pauseAccount: async id => { paused.push(id); return async () => paused.push('resume:' + id); }, usedElsewhere: opts.usedElsewhere || (() => false), roomDetails: opts.roomDetails, timing: { stepMs: 0, idleMs: 50, makeRetryMs: [20, 40], makeGapMs: 0 } });
  return { world, svc, logs, saved: () => saved, paused };
}
const cheap = (id, price = 40) => player(id, price);
const codes = logs => logs.map(l => l.code);

test('Kart Fabrikası: sides sign the cheap players, trade them to the target, the target makes them cards; stops at the goal', async () => {
  const { world, svc, logs, saved, paused } = setup({
    T: { funds: 100000, lists: [[cheap('t1')]] },
    A: { funds: 5000, lists: [[cheap('a1'), cheap('a2', 70), player('dear', 900), cheap('a3', 71)]] },
    B: { funds: 5000, lists: [[cheap('b1'), cheap('b2')]] }
  });
  const r = await svc.start({ targetId: 'T', sideIds: ['A', 'B'], maxPrice: 70, goal: 5, parallel: 3 });
  assert.ok(!r.tkShort, JSON.stringify(r.tkShort));
  await svc.done;
  const snap = svc.snapshot();
  assert.equal(snap.run.status, 'done', JSON.stringify(snap.run.error));
  assert.equal(snap.made, 5);
  assert.equal(world.users.T.made.length, 5);
  assert.ok(!world.users.T.made.includes('dear') && !world.users.T.made.includes('a3'), 'never above the max price');
  assert.ok(!world.users.A.bench.length && !world.users.B.bench.length, 'nothing left on the sides');
  assert.ok(world.trades >= 2, 'traded to the target');
  assert.ok(codes(logs).includes('cf.done'));
  assert.equal(saved().made, 5, 'the count is saved');
  await svc.resuming;
  assert.ok(paused.includes('A') && paused.includes('resume:A'), 'other services step aside and come back');
});

for (const [label, details, expectName, expectPw] of [
  ['uses the room details entered in Auto Trade', () => ({ description: 'AT room', password: 'atpass1' }), 'AT room', 'atpass1'],
  ['falls back to its own room details when Auto Trade has none', () => null, 'Kart', null]
]) {
  test(`Kart Fabrikası: ${label}`, async () => {
    const { world, svc } = setup({
      T: { funds: 100000, lists: [[]] },
      A: { funds: 5000, lists: [[cheap('a1'), cheap('a2')]] }
    }, { roomDetails: details });
    await svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 2, parallel: 1 });
    await svc.done;
    const created = world.calls.filter(c => c.event === 'createTradeRoom' || /createTradeRoom|createRoom/i.test(c.event));
    assert.ok(created.length >= 1, 'a room was created: ' + [...new Set(world.calls.map(c => c.event))].join(','));
    for (const c of created) {
      assert.equal(c.payload.description, expectName);
      if (expectPw) assert.equal(c.payload.password, expectPw);
      else assert.ok(c.payload.password && c.payload.password !== 'atpass1');
    }
  });
}

test('Kart Fabrikası: does not start when the target TK does not cover the rest at the max price', async () => {
  const { svc, logs } = setup({ T: { funds: 300, lists: [[]] }, A: { funds: 5000, lists: [[cheap('a1')]] } });
  const r = await svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 10 });
  assert.ok(r.tkShort, 'refused');
  assert.equal(r.tkShort.need, 700);
  assert.equal(r.tkShort.covers, 4);
  assert.equal(svc.isRunning(), false);
  assert.ok(codes(logs).includes('cf.tkShort'));
});

test('Kart Fabrikası: "continue" goes on from the saved count; Make batches a full bench', async () => {
  const list = Array.from({ length: 12 }, (_, i) => cheap('p' + i, 30));
  const { world, svc } = setup({
    T: { funds: 100000, lists: [[]] },
    A: { funds: 5000, lists: [list.slice(0, 6)] },
    B: { funds: 5000, lists: [list.slice(6)] }
  }, { saved: { made: 30, holds: {}, targetHold: [] } });
  await svc.start({ targetId: 'T', sideIds: ['A', 'B'], maxPrice: 70, goal: 42, parallel: 2 });
  await svc.done;
  assert.equal(svc.snapshot().made, 42, '30 before + 12 now');
  assert.ok((world.calls.filter(c => c.event === 'starcard:makeStarCards').length) <= 4, 'batched Makes');
});

test('Kart Fabrikası: accounts Auto Trade uses are refused; a side holding players from before joins the run', async () => {
  const a = setup({ T: { funds: 100000, lists: [[]] }, A: { funds: 5000, lists: [[]] } }, { usedElsewhere: id => id === 'A' });
  await assert.rejects(a.svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 1 }), /Auto Trade is using/);

  const { world, svc } = setup({
    T: { funds: 100000, lists: [[]] },
    A: { funds: 5000, lists: [[]] },
    H: { funds: 5000, bench: [cheap('h1')], lists: [[]] }
  }, { saved: { made: 0, holds: { H: [{ id: 'h1', name: 'h1', salary: 40 }] }, targetHold: [] } });
  await svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 1, parallel: 2 });
  await svc.done;
  assert.deepEqual(world.users.T.made, ['h1'], "H's player was traded and made a card");
});

test('Kart Fabrikası: free callbacks only, then friends\' boards', async () => {
  const { world, svc } = setup({
    T: { funds: 100000, lists: [[]] },
    A: { funds: 5000, attempts: 1, lists: [[player('x', 500)], [cheap('cb1')]], friends: ['F'] },
    F: { funds: 5000, lists: [[cheap('f1')]], friends: ['A'] }
  }, { friends: true });
  await svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 2, parallel: 2 });
  await svc.done;
  assert.deepEqual(world.users.T.made.sort(), ['cb1', 'f1']);
  assert.ok(!world.calls.some(c => c.event === 'useCallbackItem'), 'never a Callback item');
});

test('Kart Fabrikası: a friend board outside its 10-minute window is not signed from (no refusal), the own callback is', async () => {
  const { world, svc } = setup({
    T: { funds: 100000, lists: [[]] },
    A: { funds: 5000, attempts: 1, lists: [[player('x', 500)], [cheap('cb1')]], friends: ['F'] },
    F: { funds: 5000, lists: [[cheap('f1')]], friends: ['A'] }
  }, { friends: true });
  world.options.friendRefreshesIn = 1500;
  await svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 1, parallel: 2 });
  await svc.done;
  assert.deepEqual(world.users.T.made, ['cb1'], 'only the own callback player');
  assert.equal((world.friendSigns || []).length, 0, 'no friend signing was tried');
});

test('Kart Fabrikası: a finished run stays until Sıfırla; Sıfırla clears the count and the result, keeps the settings and the held players', async () => {
  const { svc, saved } = setup({
    T: { funds: 100000, lists: [[]] },
    A: { funds: 5000, lists: [[cheap('a1'), cheap('a2')]] }
  });
  await svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 2, parallel: 1 });
  await svc.done;
  assert.equal(svc.snapshot().run.status, 'done');
  assert.equal(svc.snapshot().made, 2);
  await assert.rejects(svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 2 }), /already reached/);
  assert.equal(svc.snapshot().run.status, 'done', 'the finished result is still there');
  svc.data.holds = { A: [{ id: 'h9', name: 'h9', salary: 40 }] }; // a player still on a side
  const r = svc.resetCount();
  assert.equal(r.made, 0);
  assert.equal(r.run, null);
  assert.equal(saved().made, 0);
  assert.equal(saved().config.goal, 2, 'settings kept');
  assert.equal(saved().config.targetId, 'T');
  assert.equal(saved().holds.A.length, 1, 'held players kept');
});

test('Kart Fabrikası: "Start from 0" checks TK from 0, and a TK-short refusal keeps the old count', async () => {
  const { svc } = setup({ T: { funds: 300, lists: [[]] }, A: { funds: 5000, lists: [[]] } }, { saved: { made: 8, holds: {}, targetHold: [] } });
  const plain = await svc.tkCheck({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 10 });
  assert.equal(plain.remaining, 2);
  assert.equal(plain.ok, true);
  const fresh = await svc.tkCheck({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 10 }, { fresh: true });
  assert.equal(fresh.remaining, 10);
  assert.equal(fresh.ok, false);
  const r = await svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 10 }, { fresh: true });
  assert.ok(r.tkShort);
  assert.equal(svc.snapshot().made, 8, 'not started: the count is not lost');
});

test('Kart Fabrikası (several targets): Sıfırla resets every target, also one no longer chosen', async () => {
  const { CardFactoryMulti } = require('../src/main/services/card-factory-service.cjs');
  const accs = [{ id: 'T' }, { id: 'U' }, { id: 'A' }];
  let saved = { multi: true, config: { targetIds: ['T'], targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 5, parallel: 2 }, byTarget: { T: { made: 5, run: { status: 'done', accounts: {}, config: { goal: 5 } } }, U: { made: 3, run: { status: 'stopped', accounts: {}, config: { goal: 5 } } } } };
  const logs = [];
  const m = new CardFactoryMulti({ store: { getAccounts: () => accs, getCardFactory: () => saved, saveCardFactory: v => { saved = JSON.parse(JSON.stringify(v)); } }, activity: { add: e => logs.push(e) } });
  assert.equal(m.snapshot().targets[0].run.status, 'done', 'kept over a restart');
  const r = m.resetCount();
  assert.equal(r.made, 0);
  assert.equal(saved.byTarget.T.made, 0);
  assert.equal(saved.byTarget.T.run, null);
  assert.equal(saved.byTarget.U.made, 0, 'the target not chosen now is reset too');
  assert.equal(saved.config.goal, 5);
  assert.ok(logs.some(l => l.code === 'cf.reset' && l.params.made === 8));
});

test('Kart Fabrikası (several targets): a reached end time stops the run and empties the end-time box', async () => {
  const { CardFactoryMulti } = require('../src/main/services/card-factory-service.cjs');
  let saved = { multi: true, config: { targetIds: ['T'], targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 5, parallel: 2, endTime: '21:30' }, byTarget: {} };
  const logs = [];
  let stopped = 0;
  const m = new CardFactoryMulti({ store: { getAccounts: () => [{ id: 'T' }, { id: 'A' }], getCardFactory: () => saved, saveCardFactory: v => { saved = JSON.parse(JSON.stringify(v)); } }, activity: { add: e => logs.push(e) } });
  m.isRunning = () => true;
  m.stop = () => { stopped++; };
  m._endReached();
  assert.equal(stopped, 1);
  assert.equal(saved.config.endTime, null, 'the used end time is cleared');
  assert.equal(m.snapshot().config.endTime, null);
  assert.equal(saved.config.goal, 5, 'the rest of the settings stay');
  assert.ok(logs.some(l => l.code === 'cf.endReached'));
});

// user 2026-12-06: no Make limit of our own; a refused Make waits and is tried again, the run goes on
test('Kart Fabrikası: Makes are not held to 8 a minute; a refused Make is tried again and the run does not stop', async () => {
  const list = Array.from({ length: 80 }, (_, i) => cheap('m' + i, 30));
  const sides = 'ABCDEFGH'.split('');
  const { world, svc, logs } = setup({
    T: { funds: 100000, lists: [[]] },
    ...Object.fromEntries(sides.map((s, i) => [s, { funds: 5000, lists: [list.slice(i * 10, i * 10 + 10)] }]))
  });
  world.options.makeFailsTimes = 3;
  const t0 = Date.now();
  await svc.start({ targetId: 'T', sideIds: sides, maxPrice: 70, goal: 80, parallel: 8 });
  await svc.done;
  const snap = svc.snapshot();
  assert.equal(snap.run.status, 'done', JSON.stringify(snap.run.error));
  assert.equal(snap.made, 80);
  assert.ok((world.makeCalls || []).length > 8, 'more than 8 Makes: ' + (world.makeCalls || []).length);
  assert.ok(Date.now() - t0 < 55000, 'no minute-long Make waits (8 a minute would take over a minute here)');
  assert.ok(!logs.some(l => l.code === 'cf.targetFull'), 'not stopped');
});

// user 2026-12-06: the target scouts its friends too, but a side can trade into it meanwhile
test('Kart Fabrikası: the target reads the boards of its friends and holds no lock while it scouts', async () => {
  const { world, svc } = setup({
    T: { funds: 100000, lists: [[]], friends: ['F'] },
    F: { funds: 0, lists: [[cheap('f1'), cheap('f2')]], friends: ['T'] },
    A: { funds: 5000, lists: [[cheap('a1')]] }
  }, { friends: true });
  world.options.friendRefreshesIn = 120;
  await svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 3, parallel: 2 });
  await svc.done;
  assert.equal(svc.snapshot().made, 3);
  assert.ok(world.users.T.made.includes('f1') && world.users.T.made.includes('f2'), 'signed off the friend by the target: ' + world.users.T.made);
});

// user 2026-12-06: Stop finishes the started players (traded + made, counted), nothing new is signed
test('Kart Fabrikası: Stop finishes the started players first, then stops', async () => {
  const list = Array.from({ length: 30 }, (_, i) => cheap('s' + i, 30));
  const { world, svc, logs } = setup({
    T: { funds: 100000, lists: [[]] },
    A: { funds: 5000, lists: [list.slice(0, 10), list.slice(10, 20)], attempts: 1 },
    B: { funds: 5000, lists: [list.slice(20)] }
  });
  const add = svc.activity.add;
  let asked = false;
  svc.activity.add = e => { add(e); if (!asked && logs.filter(l => l.code === 'cf.signed').length >= 3) { asked = true; svc.stop(); } };
  await svc.start({ targetId: 'T', sideIds: ['A', 'B'], maxPrice: 70, goal: 1000, parallel: 2 });
  await svc.done;
  const snap = svc.snapshot();
  assert.equal(snap.run.status, 'stopped', JSON.stringify(snap.run.error));
  const signed = logs.filter(l => l.code === 'cf.signed').length;
  assert.equal(snap.made, signed, 'every signed player became a card');
  assert.equal(world.users.T.made.length, signed);
  assert.equal(snap.onSides + snap.onTarget, 0, 'nothing left half done');
  assert.ok(logs.some(l => l.code === 'cf.finishing') && logs.some(l => l.code === 'cf.finished'));
});

test('Kart Fabrikası: "finish the started players" trades and makes only what is held, signs nothing new', async () => {
  const held = [cheap('h1', 30), cheap('h2', 30), cheap('h3', 30)];
  const { world, svc } = setup({
    T: { funds: 100000, lists: [[]] },
    A: { funds: 5000, bench: held, lists: [[cheap('new1', 30)]] }
  }, { saved: { made: 10, holds: { A: held.map(p => ({ id: p.id, name: p.id, salary: 30 })) }, targetHold: [], config: { targetId: 'T', sideIds: [], maxPrice: 70, goal: 10, parallel: 2 } } });
  await svc.start({ targetId: 'T', sideIds: [], maxPrice: 70, goal: 10, parallel: 2 }, { finishOnly: true });
  await svc.done;
  assert.equal(svc.snapshot().made, 13, '10 + the 3 held');
  assert.deepEqual([...world.users.T.made].sort(), ['h1', 'h2', 'h3']);
  assert.ok(!world.users.A.signed.has('new1'), 'nothing new signed');
});

test('Kart Fabrikası: many sides at once never sign past the goal', async () => {
  const sides = 'ABCDEF'.split('');
  const { world, svc } = setup({
    T: { funds: 100000, lists: [[]] },
    ...Object.fromEntries(sides.map(s => [s, { funds: 5000, lists: [[1, 2, 3, 4, 5].map(i => cheap(s + i, 30))] }]))
  });
  await svc.start({ targetId: 'T', sideIds: sides, maxPrice: 70, goal: 7, parallel: 6 });
  await svc.done;
  const signedTotal = sides.reduce((n, s) => n + world.users[s].signed.size, 0);
  assert.equal(svc.snapshot().made, 7);
  assert.equal(signedTotal, 7, 'exactly the goal was signed');
});

// user 2026-12-06: Hazırlık makes chosen bench players into cards, also ones the factory never signed
test('Kart Fabrikası: Hazırlık trades and makes the chosen bench players (side and target) and counts them', async () => {
  const mine = [cheap('m1', 30), cheap('m2', 30)];
  const { world, svc } = setup({
    T: { funds: 100000, bench: [cheap('t1', 30)], lists: [[]] },
    A: { funds: 5000, bench: [...mine, cheap('keep', 30)], lists: [[cheap('new1', 30)]] }
  }, { saved: { made: 4, holds: {}, targetHold: [], config: { targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 100, parallel: 2 } } });
  assert.equal(svc.addPicks({ A: mine.map(p => ({ id: p.id, name: p.id, salary: 30 })), T: [{ id: 't1', name: 't1', salary: 30 }] }, 'T'), 3);
  await svc.start({ targetId: 'T', sideIds: [], maxPrice: 70, goal: 100, parallel: 2 }, { finishOnly: true });
  await svc.done;
  assert.equal(svc.snapshot().made, 7, '4 + the 3 chosen ' + JSON.stringify([...world.users.T.made]) + JSON.stringify(svc.snapshot().run?.error));
  assert.deepEqual([...world.users.T.made].sort(), ['m1', 'm2', 't1']);
  assert.ok(!world.users.A.signed.has('new1'), 'nothing new signed');
});

test('Kart Fabrikası: Hazırlık with only target bench players makes them at once', async () => {
  const { world, svc } = setup({ T: { funds: 100000, bench: [cheap('t1', 30), cheap('t2', 30)], lists: [[]] }, A: { funds: 5000, lists: [[]] } },
    { saved: { made: 0, holds: {}, targetHold: [], config: { targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 100, parallel: 2 } } });
  svc.addPicks({ T: [{ id: 't1' }, { id: 't2' }] }, 'T');
  const t0 = Date.now();
  await svc.start({ targetId: 'T', sideIds: [], maxPrice: 70, goal: 100, parallel: 2 }, { finishOnly: true });
  await svc.done;
  assert.equal(svc.snapshot().made, 2);
  assert.ok(Date.now() - t0 < 20000);
});

// 2026-12-08: the target's connection died after a game restart and every side's turn failed until
// the run was restarted by hand: a lost connection now has the target checked and signed in again
test('Kart Fabrikası: a dead target connection is signed in again once, a live one is left alone', async () => {
  const { svc, logs } = setup({ T: { funds: 100000, lists: [[]] }, A: { funds: 5000, lists: [[]] } });
  svc.data.run = { config: { targetId: 'T', sideIds: ['A'] } };
  let opened = 0, closed = 0;
  const dead = { funds: () => Promise.reject(new Error('Signed in elsewhere; the game closed this connection.')), close: () => { closed++; } };
  svc.conns.set('T', dead);
  svc._openNow = async id => { opened++; const c = { funds: async () => 1, close() {} }; svc.conns.set(id, c); return c; };
  await Promise.all([svc._checkTarget(null), svc._checkTarget(null), svc._checkTarget(null)]);
  assert.equal(closed, 1); assert.equal(opened, 1, 'one sign-in for many failing sides');
  assert.ok(logs.some(l => l.code === 'cf.targetReopened'));
  svc._targetCheckedAt = 0;
  await svc._checkTarget(null);
  assert.equal(opened, 1, 'a live target is not signed in again');
});

// user 2026-12-15: a card count per target; a target that reaches its count gives its free side
// accounts to the targets still running
test('Kart Fabrikası (several targets): a count per target and the sides of a finished target go to the others', async () => {
  const { CardFactoryMulti } = require('../src/main/services/card-factory-service.cjs');
  const accs = [{ id: 'Y', name: 'Yozgat' }, { id: 'E', name: 'Eithan' }, { id: 'O', name: 'OdunSpor' }, ...['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id, name: id }))];
  let saved = { multi: true, config: null, byTarget: {} };
  const logs = [];
  const m = new CardFactoryMulti({ store: { getAccounts: () => accs, getCardFactory: () => saved, saveCardFactory: v => { saved = JSON.parse(JSON.stringify(v)); } }, activity: { add: e => logs.push(e) } });
  const started = {};
  const finishers = {};
  // children that run until told to finish
  for (const tid of ['Y', 'E', 'O']) {
    const c = m._child(tid);
    c.start = async cfg => {
      started[tid] = { goal: cfg.goal, sides: [...cfg.sideIds] };
      c.controller = new AbortController();
      c.finishing = false;
      c.data.run = { status: 'running', config: { ...cfg, sideIds: [...cfg.sideIds] }, accounts: {} };
      c._ids = [tid, ...cfg.sideIds]; c._readyAt = new Map();
      c.done = new Promise(res => { finishers[tid] = (status = 'done') => { c.data.run.status = status; c.controller = null; res(); }; });
      return c.snapshot();
    };
  }
  await m.start({ targetIds: ['Y', 'E', 'O'], sideIds: ['a', 'b', 'c', 'd', 'e', 'f'], maxPrice: 70, goal: 100, goals: { Y: 30, E: 500 }, parallel: 2 });
  assert.equal(started.Y.goal, 30);
  assert.equal(started.E.goal, 500);
  assert.equal(started.O.goal, 100, 'no own count: the general one');
  assert.deepEqual(saved.config.goals, { Y: 30, E: 500 });
  const ySides = started.Y.sides;
  assert.ok(ySides.length >= 1);
  // Yozgat reaches its count: its sides go to Eithan and OdunSpor
  m.children.get('Y').data.holds = {};
  finishers.Y('done');
  await new Promise(r => setTimeout(r, 10));
  const eNow = m.children.get('E').data.run.config.sideIds, oNow = m.children.get('O').data.run.config.sideIds;
  for (const id of ySides) assert.ok(eNow.includes(id) || oNow.includes(id), id + ' went on');
  assert.equal(eNow.length + oNow.length, 6);
  assert.ok(logs.some(l => l.code === 'cf.sidesMoved'));
  // a stopped target (not done) gives nothing; after Stop nothing moves
  m.stop();
  finishers.O('stopped');
  await new Promise(r => setTimeout(r, 10));
  assert.equal(m.children.get('E').data.run.config.sideIds.length, eNow.length);
});

test('Kart Fabrikası: "Kart rolündeki oyuncuları da ekle" signs the Kart role players whatever their price; the TK warning can be passed', async () => {
  const users = {
    T: { funds: 1000, lists: [[]] },
    A: { funds: 5000, lists: [[cheap('a1'), player('dear', 900), cheap('a3', 71)]] }
  };
  const { world, svc, logs } = setup(users, { meta: { players: { 'id:dear': { roleIds: ['card'] }, 'id:a3': { roleIds: ['sellable'] } } } });
  const short = await svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 30, parallel: 1, cardRole: true });
  assert.ok(short.tkShort, 'the TK check still warns');
  await svc.start({ targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 2, parallel: 1, cardRole: true }, { force: true });
  await svc.done;
  assert.deepEqual([...world.users.T.made].sort(), ['a1', 'dear'], 'the Kart role player above the max price too; not the 71 one without the role');
  assert.ok(logs.some(l => l.code === 'cf.startCardRole'));
});
