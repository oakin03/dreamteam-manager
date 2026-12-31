const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createWorld, player } = require('./fake-trade-game.cjs');
const { TkTransferService, pickListings, whyNot } = require('../src/main/services/tk-transfer-service.cjs');

function setup(users) {
  const { world, createSocket } = createWorld(users);
  const logs = [];
  let settings = {};
  const accounts = Object.keys(users).map(id => ({ id, name: users[id].name || id }));
  const store = { getAccounts: () => accounts, getSettings: () => settings, saveSettings: v => { settings = v; } };
  const sessions = { get: async account => ({ userId: account.id, cookieHeader: 'c=1' }) };
  const svc = new TkTransferService({ store, activity: { add: e => logs.push(e) }, sessions, createSocket, timing: { buyGapMs: 0 } });
  return { world, svc, logs, settings: () => settings };
}
const listing = (id, salary, price) => ({ player: player(id, salary, { name: id }), price });

test('picks the side listings main may buy: APK, player price (TK, what a trade moves), not owned, one copy, within the side TK', () => {
  // `value` is the player's price (baseSalary): the TK a trade moves (user 2026-11-28); salary is ignored
  const t = (playerId, value, price, extra = {}) => ({ ticketId: 'x' + playerId + price, playerId, name: playerId, value, salary: 1, price, currency: 'APK', status: 'LISTED', ...extra });
  const picks = pickListings([
    t('a', 900, 40), t('a', 900, 30), t('b', 100, 20), t('c', 700, 60), t('d', 500, 20, { currency: 'TIX' }),
    t('e', 600, 20), t('f', 800, 20), t('g', 300, 20, { status: 'SOLD' }), t('h', 400, 20)
  ], { minSalary: 200, maxApk: 50, mainOwned: new Set(['f']), count: 5, sideFunds: 1600 });
  assert.deepEqual(picks.map(p => p.playerId), ['a', 'e']); // a 900 + e 600 = 1500; h 400 would pass 1600
});

test('TK transfer buys from the richest side that can pay, trades back, relists and stops after the target', async () => {
  const { world, svc, logs, settings } = setup({
    main: { name: 'Main', funds: 100, apk: 1000 },
    poor: { name: 'Poor', funds: 700, market: [listing('q1', 800, 25)] },
    rich: { name: 'Rich', funds: 5000, market: [listing('p1', 600, 30), listing('p2', 500, 30), listing('p3', 100, 30), listing('p4', 700, 999)] }
  });
  await svc.runAndWait({ mainId: 'main', sideIds: ['poor', 'rich'], minSalary: 200, maxApk: 50, targetTk: 2500 });
  const r = settings().tkTransferReport;
  assert.equal(r.reason, 'target');
  assert.equal(r.transferred, 3300);           // 3 rounds × (600 + 500)
  assert.equal(r.apkSpent, 180);
  assert.equal(world.users.main.funds, 3400);
  assert.equal(world.users.rich.funds, 1700);
  assert.equal(world.users.poor.funds, 700, 'the side without enough TK is skipped');
  assert.equal(world.users.main.bench.length, 0, 'main keeps none of the bought players');
  const listed = world.tickets.filter(t => t.sellerId === 'rich' && t.status === 'LISTED').map(t => [t.playerId, t.price]).sort();
  assert.deepEqual(listed, [['p1', 30], ['p2', 30], ['p3', 30], ['p4', 999]]);
  assert.ok(world.users.rich.apk > 0, 'the side claimed its sales');
  assert.ok(logs.some(l => l.code === 'tk.doneTarget'));
  assert.equal(r.items.length, 6, 'every bought player is listed with its round');
  assert.deepEqual([...new Set(r.items.map(i => i.status))], ['relisted']);
  assert.deepEqual(r.items.slice(0, 2).map(i => [i.round, i.side, i.name]), [[3, 'Rich', 'p1'], [3, 'Rich', 'p2']]);
});

test('TK transfer stops with an APK warning when main cannot pay any more', async () => {
  const { svc, logs, settings } = setup({
    main: { name: 'Main', funds: 0, apk: 50 },
    side: { name: 'Side', funds: 9000, market: [listing('p1', 600, 30), listing('p2', 500, 30)] }
  });
  await svc.runAndWait({ mainId: 'main', sideIds: ['side'], minSalary: 0, maxApk: 40, targetTk: 99999 });
  const r = settings().tkTransferReport;
  assert.equal(r.reason, 'apk');
  assert.equal(r.transferred, 600);
  assert.ok(logs.some(l => l.code === 'tk.apkOut'));
});

test('main APK below every usable listing: stops at once, no side signs in (user 2026-12-31: the sides were signed in one by one)', async () => {
  const { svc, settings } = setup({
    main: { name: 'Main', funds: 0, apk: 25 },
    a: { name: 'A', funds: 9000, market: [listing('a1', 600, 30)] },
    b: { name: 'B', funds: 8000, market: [listing('b1', 600, 35)] },
    c: { name: 'C', funds: 7000, market: [listing('c1', 600, 40)] }
  });
  const paused = [];
  svc.pauseAccounts = async ids => { paused.push(...ids); return async () => {}; };
  await svc.runAndWait({ mainId: 'main', sideIds: ['a', 'b', 'c'], minSalary: 0, maxApk: 50, targetTk: 99999 });
  assert.equal(settings().tkTransferReport.reason, 'apk');
  assert.deepEqual(paused.filter(id => id !== 'main'), [], 'no side signed in');
});

test('TK transfer refuses values outside the allowed ranges', async () => {
  const { svc } = setup({ main: {}, side: {} });
  await assert.rejects(svc.runAndWait({ mainId: 'main', sideIds: ['side'], minSalary: 3000, maxApk: 30, targetTk: 10 }), /0 and 2500/);
  await assert.rejects(svc.runAndWait({ mainId: 'main', sideIds: ['side'], minSalary: 100, maxApk: 10, targetTk: 10 }), /at least 20/);
  await assert.rejects(svc.runAndWait({ mainId: 'main', sideIds: [], minSalary: 100, maxApk: 30, targetTk: 10 }), /side account/);
});

test('a player the side already holds is never bought (the trade back would fail as a duplicate)', async () => {
  const { world, svc, settings } = setup({
    main: { name: 'Main', funds: 0, apk: 500 },
    side: { name: 'Side', funds: 9000, bench: [player('p1', 600, { name: 'p1' })], market: [listing('p1', 600, 30), listing('p2', 500, 30)] }
  });
  await svc.runAndWait({ mainId: 'main', sideIds: ['side'], minSalary: 0, maxApk: 40, targetTk: 500 });
  assert.equal(settings().tkTransferReport.reason, 'target');
  assert.ok(world.tickets.some(t => t.playerId === 'p1' && t.status === 'LISTED'), 'p1 stays listed');
  assert.ok(!world.users.main.bench.length);
});

test('TK transfer to several targets: the sides are split, one with nothing usable is left out, each target runs on its own', async () => {
  const { world, svc, logs, settings } = setup({
    m1: { name: 'M1', funds: 0, apk: 1000 },
    m2: { name: 'M2', funds: 0, apk: 1000 },
    a: { name: 'A', funds: 5000, market: [listing('a1', 600, 30), listing('a2', 500, 30)] },
    b: { name: 'B', funds: 4000, market: [listing('b1', 700, 30)] },
    poor: { name: 'Poor', funds: 100, market: [listing('q1', 800, 25)] },
    none: { name: 'None', funds: 9000, market: [] }
  });
  await svc.runAndWait({ mainIds: ['m1', 'm2'], sideIds: ['a', 'b', 'poor', 'none'], minSalary: 0, maxApk: 50, targetTk: 1000 });
  const r = settings().tkTransferReport;
  assert.equal(r.multi, true);
  assert.equal(r.runs.length, 2, 'one run per target');
  const sidesOf = m => r.runs.find(x => x.config.mainId === m).config.sideIds;
  assert.deepEqual([...sidesOf('m1'), ...sidesOf('m2')].sort(), ['a', 'b'], 'Poor (not the TK) and None (no listing) are left out');
  assert.notDeepEqual(sidesOf('m1'), sidesOf('m2'));
  assert.ok(world.users.m1.funds >= 1000 && world.users.m2.funds >= 700, 'both targets got TK');
  assert.ok(logs.some(l => l.code === 'tk.sidesLeftOut'));
});

test('sides are read without signing in; only the side that is used signs in and has its Auto Play paused, and gets it back', async () => {
  const { svc, settings } = setup({
    main: { name: 'Main', funds: 100, apk: 1000 },
    idle1: { name: 'Idle1', funds: 50 },
    idle2: { name: 'Idle2', funds: 60 },
    rich: { name: 'Rich', funds: 5000, market: [listing('p1', 600, 30)] }
  });
  const paused = [], resumed = [];
  svc.pauseAccounts = async ids => { paused.push(...ids); return async () => { resumed.push(...ids); }; };
  await svc.runAndWait({ mainId: 'main', sideIds: ['idle1', 'idle2', 'rich'], minSalary: 0, maxApk: 50, targetTk: 500 });
  assert.equal(settings().tkTransferReport.reason, 'target');
  assert.deepEqual(paused.filter(id => id !== 'main'), ['rich'], 'the sides with nothing to move never sign in');
  await new Promise(r => setTimeout(r, 10));
  assert.ok(resumed.includes('rich'));
});

test('whyNot counts why no listing is usable: under the minimum, over the APK, a player main has', () => {
  const L = (playerId, value, price, extra = {}) => ({ ticketId: playerId + price, playerId, name: 'P' + playerId, value, price, currency: 'APK', status: 'LISTED', ...extra });
  const w = whyNot([L('a', 2410, 20), L('b', 2500, 20), L('b', 2500, 20), L('c', 2500, 50), L('d', 2500, 20, { status: 'EXPIRED' })],
    { minSalary: 2471, maxApk: 21, mainOwned: new Set(['b']) });
  assert.deepEqual(w, { listed: 4, apk: 1, low: 1, top: 2410, owned: 2, names: ['Pb'] });
});

test('a listing the game refuses to sell ("Server error while buying player") is left out and the run goes on (2026-12-22: stopped at ~300k)', async () => {
  const { world, svc, settings } = setup({
    main: { name: 'Main', funds: 100, apk: 1000 },
    rich: { name: 'Rich', funds: 5000, market: [listing('bad', 800, 30)] },
    other: { name: 'Other', funds: 3000, market: [listing('o1', 700, 30)] }
  });
  world.buyError = 'bad';
  await svc.runAndWait({ mainId: 'main', sideIds: ['rich', 'other'], minSalary: 200, maxApk: 50, targetTk: 700 });
  const r = settings().tkTransferReport;
  assert.equal(r.reason, 'target');
  assert.equal(r.transferred, 700);
});

test('the last listing the side cannot trade back for is bought too; the player goes to the richest side with no usable listing, listed there at the same price (user 2026-12-22)', async () => {
  const { world, svc, settings } = setup({
    main: { name: 'Main', funds: 100, apk: 1000 },
    seller: { name: 'Seller', funds: 600, market: [listing('a1', 500, 20), listing('a2', 700, 20)] },
    empty: { name: 'Empty', funds: 3000 },
    poor: { name: 'Poor', funds: 100 }
  });
  await svc.runAndWait({ mainId: 'main', sideIds: ['seller', 'empty', 'poor'], minSalary: 200, maxApk: 50, targetTk: 1200 });
  const r = settings().tkTransferReport;
  assert.equal(r.transferred, 1200);
  assert.equal(world.users.empty.funds, 2300, 'the receiver paid for a2');
  const listed = world.tickets.filter(t => t.status === 'LISTED').map(t => [t.sellerId, t.playerId, t.price]).sort();
  assert.deepEqual(listed, [['empty', 'a2', 20], ['seller', 'a1', 20]]);
  assert.equal(world.users.main.bench.length, 0);
});

test('sides with 17-59 APK sell first, closest to 60 first (user 2026-12-22)', async () => {
  const { svc, settings } = setup({
    main: { name: 'Main', funds: 100, apk: 1000 },
    rich: { name: 'Rich', funds: 9000, apk: 0, market: [listing('r1', 600, 20)] },
    m34: { name: 'M34', funds: 1000, apk: 34, market: [listing('m1', 600, 20)] },
    m51: { name: 'M51', funds: 1000, apk: 51, market: [listing('n1', 600, 20)] }
  });
  await svc.runAndWait({ mainId: 'main', sideIds: ['rich', 'm34', 'm51'], minSalary: 200, maxApk: 50, targetTk: 1800 });
  const r = settings().tkTransferReport;
  assert.deepEqual(r.items.map(i => i.side).reverse(), ['M51', 'M34', 'Rich']);
});

test('pause waits at the next safe point (nothing bought meanwhile) and resume goes on (user 2026-12-25)', async () => {
  const { world, svc, settings } = setup({
    main: { name: 'Main', funds: 0, apk: 1000 },
    side: { name: 'Side', funds: 9000, market: [listing('p1', 600, 30), listing('p2', 500, 30)] }
  });
  const run = svc.runAndWait({ mainId: 'main', sideIds: ['side'], minSalary: 0, maxApk: 40, targetTk: 1000 });
  svc.setPaused(true);
  await new Promise(r => setTimeout(r, 700));
  assert.equal(svc.snapshot().paused, true);
  assert.equal(svc.snapshot().run.step, 'paused');
  assert.equal(world.users.main.funds, 0, 'nothing moved while paused');
  svc.setPaused(false);
  await run;
  assert.equal(settings().tkTransferReport.reason, 'target');
  assert.equal(svc.snapshot().paused, false);
});

test('continue: an unfinished run goes on to the same target, the TK moved before counts (user 2026-12-25)', async () => {
  const { world, svc, settings } = setup({
    main: { name: 'Main', funds: 0, apk: 50 },
    side: { name: 'Side', funds: 9000, market: [listing('p1', 600, 30), listing('p2', 500, 30)] }
  });
  const cfg = { mainId: 'main', sideIds: ['side'], minSalary: 0, maxApk: 40, targetTk: 1500 };
  await svc.runAndWait(cfg);
  assert.equal(settings().tkTransferReport.reason, 'apk');
  assert.equal(svc.snapshot().canContinue, true);
  const carry = svc.carry();
  assert.deepEqual(carry, { main: 600 });
  world.users.main.apk += 200;
  await svc.runAndWait(cfg, { carry, save: false });
  const r = settings().tkTransferReport;
  assert.equal(r.reason, 'target');
  assert.ok(r.transferred >= 1500 && r.transferred < 1500 + 1100, 'counted on from 600, not from 0');
  assert.equal(settings().tkTransfer.targetTk, 1500);
  assert.equal(svc.snapshot().canContinue, false);
});
