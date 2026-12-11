const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ApkTransferService, planTransfers } = require('../src/main/services/apk-transfer-service.cjs');
const { createWorld, player } = require('./fake-trade-game.cjs');
const { FriendNetwork } = require('../src/main/services/friend-network.cjs');

function setup(users, { roles = {}, accountRoles = {}, isBusy = () => false } = {}) {
  const { world, createSocket } = createWorld(users);
  const logs = [];
  const ids = Object.keys(users);
  const accs = ids.map(id => ({ id, name: users[id].name || id, ...(accountRoles[id] ? { role: accountRoles[id] } : {}) }));
  let settings = {};
  const store = {
    getAccounts: () => accs,
    getAccountProfile: () => ({ mainAccountId: 'M', accounts: Object.fromEntries(ids.map(id => [id, { userId: id }])) }),
    getCardMetadata: () => ({ players: Object.fromEntries(Object.entries(roles).map(([pid, r]) => [`id:${pid}`, { roleIds: [].concat(r) }])) }),
    getSettings: () => settings, saveSettings: v => { settings = v; }
  };
  const sessions = { get: async a => ({ userId: a.id, cookieHeader: 'c' }) };
  const friendNet = new FriendNetwork({ store, sessions, createSocket, activity: { add: e => logs.push(e) }, onChanged() {} });
  const profile = {};
  const accountProfile = { merge: (id, patch) => { profile[id] = { ...(profile[id] || {}), ...patch }; } };
  const svc = new ApkTransferService({ store, activity: { add: e => logs.push(e) }, sessions, friendNet, accountProfile, createSocket, onChanged() {}, isBusy, timing: { gapMs: 0 } });
  return { world, svc, logs, settings: () => settings, profile };
}

test('plan: one transfer per side and currency at its whole balance; under the minimum or a full roster is skipped', () => {
  const { transfers, skipped } = planTransfers([
    { id: 'A', apk: 1000, tix: 50, rosterTotal: 7 },
    { id: 'B', apk: 99, tix: 300, rosterTotal: 7 },
    { id: 'C', apk: 500, tix: 500, rosterTotal: 10 }
  ], { mode: 'both', minApk: 100, minTix: 100 });
  assert.deepEqual(transfers.map(t => [t.sideId, t.currency, t.price]), [['A', 'APK', 1000], ['B', 'TIX', 300], ['C', 'APK', 500]]);
  assert.deepEqual(skipped.map(s => [s.sideId, s.currency, s.reason]).sort(), [['A', 'TIX', 'belowMin'], ['B', 'APK', 'belowMin'], ['C', 'TIX', 'rosterFull']]);
});

test('APK transfer: main Scout first (no Callback), then a friend\'s Scout; every side buys its own listing; main claims, fees counted', async () => {
  const { world, svc, settings, profile } = setup({
    M: { funds: 5000, apk: 0, lists: [[player('p1', 40), player('p2', 45), player('big', 900), player('carded', 30)]], friends: ['F'] },
    F: { funds: 1, lists: [[player('f1', 30)]], friends: ['M'] },
    A: { funds: 1, apk: 1000, lists: [[]] }, B: { funds: 1, apk: 800, lists: [[]] }, C: { funds: 1, apk: 50, lists: [[]] }, D: { funds: 1, apk: 600, lists: [[]] }
  }, { roles: { carded: 'card' } });
  await svc.runAndWait({ mainId: 'M', sideIds: ['A', 'B', 'C', 'D'], mode: 'APK', minApk: 100, maxTk: 50, useSpenders: false });
  const r = settings().apkTransferReport;
  assert.equal(r.reason, 'done', JSON.stringify(r.error));
  assert.deepEqual(r.transfers.map(t => [t.sideId, t.price, t.status]), [['A', 1000, 'claimed'], ['B', 800, 'claimed'], ['D', 600, 'claimed']]);
  assert.deepEqual(r.transfers.map(t => t.playerId), ['p1', 'p2', 'f1'], 'Scout first, then the friend\'s board; the Kart player is never used');
  assert.equal(r.transfers[2].source, 'friend:F');
  assert.ok(r.accounts.C.skipped.some(s => s.reason === 'belowMin'));
  const fee = p => Math.ceil(p * 0.05);
  assert.equal(world.users.M.apk, 2400 - fee(1000) - fee(800) - fee(600));
  assert.equal(r.totals.APK.received, world.users.M.apk);
  assert.equal(r.totals.APK.fee, fee(1000) + fee(800) + fee(600));
  assert.deepEqual([world.users.A.apk, world.users.B.apk, world.users.C.apk, world.users.D.apk], [0, 0, 50, 0]);
  assert.equal(r.accounts.M.after.apk, world.users.M.apk, 'balances read again at the end');
  assert.ok(!world.users.M.signed.has('big'));
  // the whole app sees the new balances (account profile)
  assert.equal(profile.M.apk, world.users.M.apk);
  assert.deepEqual(['A', 'B', 'C', 'D'].map(id => profile[id].apk), [0, 0, 50, 0]);
});

test('APK transfer: Scouts are not enough → a spender signs and trades them to main; main never fills up', async () => {
  const many = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`S${i}`, { funds: 1, apk: 200 + i, lists: [[]] }]));
  const { world, svc, settings } = setup({
    M: { funds: 5000, apk: 0, lists: [[player('p1', 40)]], friends: [], bench: [player('x1', 900), player('x2', 900), player('x3', 900), player('x4', 900), player('x5', 900)] },
    SP: { funds: 3000, lists: [[player('s1', 30), player('s2', 35), player('s3', 20), player('s4', 25), player('s5', 22), player('s6', 21), player('s7', 24)]], friends: [] },
    ...many
  }, { accountRoles: { SP: 'spender' } });
  await svc.runAndWait({ mainId: 'M', sideIds: Object.keys(many), mode: 'APK', minApk: 100, maxTk: 50, useSpenders: true });
  const r = settings().apkTransferReport;
  assert.equal(r.reason, 'done', JSON.stringify(r.error || r.transfers.filter(t => t.status !== 'claimed')));
  assert.equal(r.transfers.length, 8);
  assert.ok(r.transfers.filter(t => String(t.source).startsWith('spender:')).length >= 6, 'the rest came from the spender');
  assert.ok(world.users.M.starters.length + world.users.M.bench.length <= 11);
  assert.ok(Object.keys(many).every(id => world.users[id].apk === 0));
});

test('APK transfer: every other account helps (spenders, ordinary accounts), never one that buys in this transfer; accounts Auto Trade uses are skipped', async () => {
  // S0 is a side with cheap players on its Scout: it buys while main lists, so it never helps (user 2026-12-10)
  const many = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`S${i}`, { funds: i === 0 ? 3000 : 1, apk: 200 + i, lists: [i === 0 ? [player('x1', 20), player('x2', 20)] : []] }]));
  const { world, svc, settings, logs } = setup({
    M: { funds: 5000, apk: 0, lists: [[]], friends: [] },
    SP: { funds: 3000, apk: 30, lists: [[player('s1', 30), player('s2', 35), player('s3', 20)]], friends: [] },
    H: { funds: 3000, lists: [[player('h1', 30), player('h2', 32), player('h3', 31), player('h4', 33)]], friends: [] },
    BUSY: { funds: 3000, lists: [[player('b1', 10), player('b2', 10), player('b3', 10)]], friends: [] },
    ...many
  }, { accountRoles: { SP: 'spender' }, isBusy: id => id === 'BUSY' });
  await svc.runAndWait({ mainId: 'M', sideIds: ['SP', ...Object.keys(many)], mode: 'APK', minApk: 100, maxTk: 50, useSpenders: true });
  const r = settings().apkTransferReport;
  assert.equal(r.reason, 'done', JSON.stringify(r.error || r.transfers.filter(t => t.status !== 'claimed')));
  assert.equal(r.transfers.length, 6);
  assert.ok(!r.transfers.some(t => String(t.source).includes('S0')), 'a buying side never helps');
  const src = r.transfers.map(t => String(t.source));
  assert.ok(src.some(x => x === 'spender:SP') && src.some(x => x === 'spender:H'), src.join());
  assert.ok(!src.some(x => x.includes('BUSY')), 'Auto Trade accounts are left alone');
  assert.ok(logs.some(l => l.code === 'apk.helpers'));
});

test('APK transfer: cardMoved on → the players that moved to the sides come back to main and become cards before the sales are claimed', async () => {
  const { world, svc, settings, logs } = setup({
    M: { funds: 5000, apk: 0, lists: [[player('p1', 40), player('p2', 45)]], friends: [] },
    A: { funds: 1, apk: 1000, lists: [[]] }, B: { funds: 1, apk: 800, lists: [[]] }
  });
  await svc.runAndWait({ mainId: 'M', sideIds: ['A', 'B'], mode: 'APK', minApk: 100, maxTk: 50, useSpenders: false, cardMoved: true });
  const r = settings().apkTransferReport;
  assert.equal(r.reason, 'done', JSON.stringify(r.error));
  assert.ok(r.transfers.every(t => t.status === 'claimed' && t.card === true), JSON.stringify(r.transfers.map(t => [t.status, t.card])));
  assert.deepEqual(world.users.M.made.sort(), ['p1', 'p2']);
  for (const id of ['A', 'B']) assert.equal(world.users[id].bench.length, 0, 'nothing stays on the side');
  assert.ok(logs.some(l => l.code === 'apk.cardsDone' && l.params.cards === 2));
  // option off: the players stay on the sides
  const off = setup({ M: { funds: 5000, apk: 0, lists: [[player('p1', 40)]], friends: [] }, A: { funds: 1, apk: 1000, lists: [[]] } });
  await off.svc.runAndWait({ mainId: 'M', sideIds: ['A'], mode: 'APK', minApk: 100, maxTk: 50, useSpenders: false });
  assert.equal(off.world.users.M.made.length, 0);
});

// user 2026-12-06/10: 172 sides took over an hour to buy (each read every page of main's listings);
// now a side buys the moment main has listed its player, while main goes on listing
test('APK transfer: a side buys as soon as its listing is up, main lists on meanwhile; no full read per buy', async () => {
  const sides = Array.from({ length: 12 }, (_, i) => 'S' + i);
  const { world, svc, settings } = setup({
    M: { funds: 5000, apk: 0, lists: [sides.map((s, i) => player('p' + i, 30))] },
    ...Object.fromEntries(sides.map(s => [s, { funds: 1, apk: 500, lists: [[]] }]))
  });
  await svc.runAndWait({ mainId: 'M', sideIds: sides, mode: 'APK', minApk: 100, maxTk: 50, useSpenders: false });
  const r = settings().apkTransferReport;
  assert.equal(r.reason, 'done', JSON.stringify(r.error));
  assert.equal(r.transfers.filter(t => t.status === 'claimed').length, 12);
  const idx = ev => world.calls.map((c, i) => c.event === ev ? i : -1).filter(i => i >= 0);
  const buys = idx('market:buyPlayer'), sells = idx('market:sellPlayer');
  assert.equal(buys.length, 12);
  assert.ok(buys[0] < sells[sells.length - 1], 'the first buy came before main listed the last player');
  const reads = idx('market:getMyPlayerListings').filter(i => i < buys[buys.length - 1]).length;
  assert.ok(reads <= 12 * 3 + 4, `main's listings read ${reads} times for 12 transfers`);
});

test('limit: main gets exactly the limit after the fees; the richest sides give all, the last only what is missing, the rest are left out', () => {
  const { planTransfers, normalizeConfig, netOf } = require('../src/main/services/apk-transfer-service.cjs');
  const sides = [{ id: 's1', apk: 500, rosterTotal: 5 }, { id: 's2', apk: 1000, rosterTotal: 5 }, { id: 's3', apk: 900, rosterTotal: 5 }, { id: 's4', apk: 800, rosterTotal: 5 }, { id: 's5', apk: 700, rosterTotal: 5 }, { id: 's6', apk: 300, rosterTotal: 5 }];
  const { transfers, skipped } = planTransfers(sides, normalizeConfig({ mode: 'APK', minApk: 100, limitApk: 3250 }));
  assert.equal(transfers.reduce((n, t) => n + netOf(t.price), 0), 3250, 'exactly the limit after the fees');
  assert.deepEqual(transfers.map(t => t.sideId).sort(), ['s1', 's2', 's3', 's4', 's5']);
  const part = transfers.find(t => t.partial);
  assert.equal(part?.sideId, 's1', 'the last one gives only what is missing (950+855+760+665 = 3230, +20 net)');
  assert.equal(part.price, 23);
  assert.deepEqual(skipped.map(s => [s.sideId, s.reason]), [['s6', 'overLimit']]);
  // no limit: every side, whole balance
  const all = planTransfers(sides, normalizeConfig({ mode: 'APK', minApk: 100 }));
  assert.equal(all.transfers.length, 6);
  assert.ok(all.transfers.every(t => !t.partial));
  // not enough on the sides: everything goes
  const short = planTransfers(sides, normalizeConfig({ mode: 'APK', minApk: 100, limitApk: 99999 }));
  assert.equal(short.transfers.length, 6);
});
