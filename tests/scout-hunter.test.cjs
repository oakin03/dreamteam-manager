const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { ScoutHunter } = require('../src/main/services/scout-hunter.cjs');

// Fake game: boards and friend lists read anonymously; a registered socket signs from its own board
// and lists; friend signings and friendships go through a fake friend network.
// cooldownMs: time until the boards reset; friend Scouts can be signed only in the last 10 minutes
// (game 2026-12), so the default is inside the window; 30 min = outside it
function setup({ accounts, boards, friends, funds, watch, attempts = {}, items = {}, after = {}, refresh = undefined, cooldownMs = 5 * 60e3, extra = {} }) {
  const calls = [];
  const cooldownEnd = Date.now() + cooldownMs;
  const createSocket = () => {
    const s = new EventEmitter(); s.off = s.removeListener; s.close = () => {}; s.disconnect = () => {}; s.connected = true;
    const push = (ev, data) => setTimeout(() => EventEmitter.prototype.emit.call(s, ev, data), 1);
    s.timeout = () => ({ emit: (event, p, cb) => setTimeout(() => {
      calls.push([event, p?.userId, p?.playerId]);
      if (event === 'getFreeAgent') return cb(null, { freeAgents: boards[p.userId] || [], attemptsLeft: attempts[p.userId] ?? 0, cooldownEnds: cooldownEnd });
      if (event === 'CallBackFreeAgent') { if (!(attempts[p.userId] > 0)) return cb(null, { success: false, error: 'No attempts left' }); attempts[p.userId]--; return cb(null, { success: true, freeAgents: after[p.userId] || [], attemptsLeft: attempts[p.userId] }); }
      if (event === 'getCallbackItem') return cb(null, { success: true, quantity: items[p.userId] || 0 });
      if (event === 'useCallbackItem') { if (!(items[p.userId] > 0)) return cb(null, { success: false, error: 'No callback items' }); items[p.userId]--; return cb(null, { success: true, freeAgents: after[p.userId] || [], callbackItems: items[p.userId] }); }
      if (event === 'getFriendsBootstrap') return cb(null, { success: true, friends: (friends[p.userId] || []).map(id => ({ id, teamName: id.toUpperCase() })) });
      if (event === 'signFreeAgent') return cb(null, { success: true });
      if (event === 'firePlayer') return cb(null, { success: true });
      if (event === 'getTeamOptimized') return cb(null, { userId: p.userId, players: { starters: [1, 2, 3, 4, 5].map(i => ({ id: 'x' + i })), bench: [{ id: 'x6' }] } });
      cb(null, { success: false });
    }, 1) });
    s.emit = (event, payload) => {
      calls.push([event, payload?.userId, payload?.playerId]);
      if (event === 'register') push('registrationSuccess', { success: true });
      if (event === 'getUserBasicInfo') { const acc = payload.userId.slice(1); push('userBasicInfo', { success: true, id: payload.userId, funds: funds[acc] ?? 0 }); }
      if (event === 'market:sellPlayer') push('market:sellResult', { success: true });
      return true;
    };
    setTimeout(() => EventEmitter.prototype.emit.call(s, 'connect'), 1);
    return s;
  };
  const profile = { mainAccountId: 'M', accounts: Object.fromEntries(accounts.map(a => [a.id, { userId: 'u' + a.id, level: a.level }])) };
  let data = { watch, running: false, warnings: [], ...(refresh ? { refresh } : {}), ...extra };
  const store = {
    getAccounts: () => accounts.map(a => ({ id: a.id, name: a.id, ...(a.role ? { role: a.role } : {}) })),
    getAccountProfile: () => profile,
    getScoutHunter: () => data, saveScoutHunter: v => { data = JSON.parse(JSON.stringify(v)); },
    getPlayersData: () => ({ players: [] })
  };
  const signed = [], befriended = [], listed = [], logs = [];
  const friendNet = {
    fundsAndRoster: async id => ({ funds: funds[id] ?? 0, total: 6, ids: new Set() }),
    signFrom: async (buyer, owner, pid) => { signed.push([buyer, owner, pid]); return { success: true }; },
    _befriend: async (a, b) => { befriended.push([a, b]); },
    closeAll() {}
  };
  const svc = new ScoutHunter({
    store, activity: { add: e => logs.push(e) }, sessions: { get: async a => ({ userId: 'u' + a.id, cookieHeader: 'c' }) }, friendNet, createSocket,
    priceOf: () => ({ price: 999, currency: 'TIX' }), recordListed: e => listed.push(e), tickMs: 1e9
  });
  svc.timer = setInterval(() => {}, 1e9);
  return { svc, calls, signed, befriended, listed, logs, boards, data: () => data };
}
const P = (id, price = 300) => ({ id, name: id.toUpperCase(), baseSalary: price, isSigned: false });
const W = (playerId, lv30 = false) => ({ playerId, name: playerId, lv30, qty: null, bought: 0, enabled: true });

test('scout hunter: own board → the owner signs and lists it; the bought table knows the board', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: {}, funds: { A: 1000 }, watch: [W('p1')] });
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.ok(h.calls.some(c => c[0] === 'signFreeAgent' && c[1] === 'uA'));
  assert.ok(h.calls.some(c => c[0] === 'market:sellPlayer' && c[1] === 'uA'));
  assert.equal(h.listed.length, 1);
  assert.equal(h.listed[0].source, 'scout');
  assert.equal(h.listed[0].from, 'A');
  assert.equal(h.data().watch[0].bought, 1);
});

test('scout hunter: Lv30+ ticked → a Lv30+ friend with the TK signs off the board', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: { uB: ['uA'] }, funds: { A: 1000, B: 1000 }, watch: [W('p1', true)] });
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.deepEqual(h.signed, [['B', 'uA', 'p1']]);
  assert.ok(!h.calls.some(c => c[0] === 'signFreeAgent'), 'the Lv15 owner does not sign');
});

test("scout hunter: someone else's board with no Lv30+ friend → not signed, a warning", async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'M', level: 40 }], boards: { uX: [P('p1')] }, friends: { uA: ['uX'] }, funds: { A: 1000 }, watch: [W('p1', true)] });
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.equal(h.signed.length, 0);
  assert.equal(h.data().warnings[0].reason, 'noLv30');
});

test('scout hunter: own board without TK and no friend → an account with the TK befriends it (never Main) and signs', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'C', level: 20 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: {}, funds: { A: 10, C: 1000, M: 5000 }, watch: [W('p1')] });
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.deepEqual(h.befriended, [['C', 'A']]);
  assert.deepEqual(h.signed, [['C', 'uA', 'p1']]);
});

test('scout hunter: Lv30+ on our board, Main is the only Lv30+ that can sign → Main befriends the owner and signs', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: {}, funds: { A: 1000, B: 10, M: 5000 }, watch: [W('p1', true)] });
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.deepEqual(h.befriended, [['M', 'A']]);
  assert.deepEqual(h.signed, [['M', 'uA', 'p1']]);
});

test('scout hunter: Lv30+ on our board, another Lv30+ can sign → it befriends, not Main', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: {}, funds: { A: 1000, B: 1000, M: 5000 }, watch: [W('p1', true)] });
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.deepEqual(h.befriended, [['B', 'A']]);
});

test('scout hunter: refresh options are off by default — no callback is spent', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }], boards: { uA: [P('zz')] }, friends: {}, funds: { A: 1000 }, watch: [W('p1')], attempts: { uA: 3 }, items: { uA: 5 }, after: { uA: [P('p1')] } });
  assert.deepEqual(h.svc.snapshot().refresh, { free: false, items: false, freeAccounts: [], itemAccounts: [] });
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.equal(h.calls.filter(c => ['CallBackFreeAgent', 'useCallbackItem'].includes(c[0])).length, 0);
  assert.equal(h.signed.length + h.calls.filter(c => c[0] === 'signFreeAgent').length, 0);
});

test('scout hunter: daily refresh on a chosen account → new board checked at once, the player is signed', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 15 }], boards: { uA: [P('zz')], uB: [P('zz')] }, friends: {}, funds: { A: 1000, B: 1000 }, watch: [W('p1')], attempts: { uA: 3, uB: 3 }, after: { uA: [P('p1')], uB: [P('p1')] }, refresh: { free: true, items: false, freeAccounts: ['A'], itemAccounts: [] } });
  await h.svc.tick();
  await h.svc.refreshRun;
  clearInterval(h.svc.timer);
  assert.equal(h.calls.filter(c => c[0] === 'CallBackFreeAgent').length, 1, 'only the chosen account refreshes');
  assert.deepEqual(h.calls.filter(c => c[0] === 'CallBackFreeAgent').map(c => c[1]), ['uA']);
  assert.ok(h.calls.some(c => c[0] === 'signFreeAgent' && c[1] === 'uA' && c[2] === 'p1'));
});

test('scout hunter: callback items only after the free attempts are gone, and only when allowed', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }], boards: { uA: [P('zz')] }, friends: {}, funds: { A: 1000 }, watch: [W('p1')], attempts: { uA: 0 }, items: { uA: 2 }, after: { uA: [P('zz')] }, refresh: { free: true, items: true, freeAccounts: ['A'], itemAccounts: ['A'] } });
  await h.svc.tick();
  await h.svc.refreshRun;
  clearInterval(h.svc.timer);
  assert.equal(h.calls.filter(c => c[0] === 'CallBackFreeAgent').length, 0);
  assert.equal(h.calls.filter(c => c[0] === 'useCallbackItem').length, 2, 'every item, one after another');
});

test('scout hunter: a board with a wanted player is not refreshed', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }], boards: { uA: [P('p1')] }, friends: {}, funds: { A: 1000 }, watch: [W('p1')], attempts: { uA: 3 }, refresh: { free: true, items: false, freeAccounts: ['A'], itemAccounts: [] } });
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.equal(h.calls.filter(c => c[0] === 'CallBackFreeAgent').length, 0);
});

test('scout hunter: setRefresh keeps only known accounts', () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }], boards: {}, friends: {}, funds: {}, watch: [W('p1')] });
  clearInterval(h.svc.timer);
  const snap = h.svc.setRefresh({ free: true, freeAccounts: ['A', 'X', 'A'] });
  assert.deepEqual(snap.refresh.freeAccounts, ['A']);
  assert.equal(snap.refresh.free, true);
  assert.equal(snap.refresh.items, false);
});

test("scout hunter: Main's signing goes to a side account (on by default) and the side lists it; off → Main lists", async () => {
  const run = async (option) => {
    const h = setup({ accounts: [{ id: 'M', level: 40 }, { id: 'S', level: 20 }], boards: { uM: [P('p1')] }, friends: {}, funds: { M: 5000, S: 10 }, watch: [W('p1')] });
    if (option === false) h.svc.setOption({ mainToSide: false });
    const handed = [];
    h.svc._toSide = async (mainId, player) => { handed.push([mainId, player.id]); return 'S'; };
    await h.svc.tick();
    clearInterval(h.svc.timer);
    return { h, handed };
  };
  const on = await run(undefined);
  assert.deepEqual(on.handed, [['M', 'p1']]);
  assert.ok(on.h.calls.some(c => c[0] === 'market:sellPlayer' && c[1] === 'uS'), 'the side lists');
  assert.equal(on.h.listed[0].accountId, 'S');
  const off = await run(false);
  assert.deepEqual(off.handed, []);
  assert.ok(off.h.calls.some(c => c[0] === 'market:sellPlayer' && c[1] === 'uM'), 'Main lists');
});

test('scout hunter: the player is in every fitting roster → the already-owned way, a side before Main', async () => {
  const h = setup({ accounts: [{ id: 'M', level: 40 }, { id: 'B', level: 20 }, { id: 'O', level: 20 }], boards: { uX: [P('p1')] }, friends: { uM: ['uX'], uB: ['uX'] }, funds: { M: 9000, B: 1000 }, watch: [W('p1')] });
  // every account already has p1 in its roster
  h.svc._stats = async ids => new Map(ids.map(id => [id, { funds: { M: 9000, B: 1000, O: 0 }[id], total: 8, ids: new Set(['p1']) }]));
  const calls = [];
  h.svc._buyAndList = async (f, buyer, via, ownerAcc, price, opts) => { calls.push({ buyer, via, swap: opts?.swap }); };
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.deepEqual(calls, [{ buyer: 'B', via: 'friend', swap: true }]);
});

test('scout hunter: a friend Scout outside its 10-minute window → waits (no refusal, no warning); at the window it is signed once', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: { uB: ['uA'] }, funds: { A: 10, B: 1000 }, watch: [W('p1', true)], cooldownMs: 30 * 60e3 });
  await h.svc.tick();
  assert.equal(h.signed.length, 0, 'not signed outside the window');
  const w = h.svc.snapshot().waiting;
  assert.equal(w.length, 1);
  assert.equal(w[0].buyer, 'B');
  assert.equal(w[0].owner, 'A');
  assert.ok(w[0].opensAt > Date.now() + 19 * 60e3 && w[0].opensAt < Date.now() + 21 * 60e3, 'opens 20 minutes before the reset');
  assert.deepEqual(h.data().warnings, []);
  assert.ok(h.svc.waitTimer, 'one timer is armed');
  // a second scan must not queue it again or ask again
  h.svc.boards.clear();
  await h.svc.tick();
  assert.equal(h.svc.snapshot().waiting.length, 1);
  // the window opens
  const d = h.data(); d.waiting[0].opensAt = Date.now() - 1; h.svc._save(d);
  await h.svc._runWaiting();
  clearInterval(h.svc.timer); clearTimeout(h.svc.waitTimer);
  assert.deepEqual(h.signed, [['B', 'uA', 'p1']]);
  assert.equal(h.svc.snapshot().waiting.length, 0);
  assert.equal(h.listed.length, 1);
  assert.equal(h.svc.snapshot().opened.length, 0, 'a signed player leaves the table at once');
});

test('scout hunter: when the window opens and the player is gone, it leaves the waiting table (nothing signed)', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: { uB: ['uA'] }, funds: { A: 10, B: 1000 }, watch: [W('p1', true)], cooldownMs: 30 * 60e3 });
  await h.svc.tick();
  assert.equal(h.svc.snapshot().waiting.length, 1);
  h.boards.uA = [];
  const d = h.data(); d.waiting[0].opensAt = Date.now() - 1; h.svc._save(d);
  await h.svc._runWaiting();
  clearInterval(h.svc.timer); clearTimeout(h.svc.waitTimer);
  assert.equal(h.signed.length, 0);
  assert.equal(h.svc.snapshot().waiting.length, 0);
  assert.equal(h.svc.snapshot().opened[0]?.result, 'gone');
});

test('scout hunter: the game still refuses (window not open) → it goes back to waiting, not to the warnings', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: { uB: ['uA'] }, funds: { A: 10, B: 1000 }, watch: [W('p1', true)] });
  h.svc.friendNet.signFrom = async () => ({ success: false, message: "You can sign from a friend's board only in the last 10 minutes before it resets. Opens in 3 min." });
  await h.svc.tick();
  clearInterval(h.svc.timer); clearTimeout(h.svc.waitTimer);
  const w = h.svc.snapshot().waiting;
  assert.equal(w.length, 1);
  assert.ok(w[0].opensAt > Date.now() + 2 * 60e3 && w[0].opensAt < Date.now() + 4 * 60e3);
  assert.deepEqual(h.data().warnings, []);
});

test('scout hunter: work accounts — an account outside the choice is not a buyer and its Scout is not watched', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'C', level: 20 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')], uC: [P('p1')] }, friends: {}, funds: { A: 1000, C: 1000 }, watch: [W('p1')] });
  h.svc.setAccounts({ work: ['C'] });
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.ok(h.calls.some(c => c[0] === 'signFreeAgent' && c[1] === 'uC'));
  assert.ok(!h.calls.some(c => c[0] === 'signFreeAgent' && c[1] === 'uA'));
  assert.ok(!h.calls.some(c => c[0] === 'getFreeAgent' && c[1] === 'uA'), "A's Scout is not read");
  assert.equal(h.svc.snapshot().listers, null);
  assert.throws(() => h.svc.setAccounts({ work: [] }));
  assert.equal(h.svc.setAccounts({ work: ['A', 'C', 'M'] }).work, null, 'everyone is remembered as null');
});

test('scout hunter: a buyer that may not list hands the player to a lister, which lists it; no lister → it stays unlisted with an error', async () => {
  const run = async lister => {
    const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'L', level: 15 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: {}, funds: { A: 1000, L: 0 }, watch: [W('p1')] });
    h.svc.setAccounts({ listers: ['L'] });
    h.svc._toSide = async () => lister;
    await h.svc.tick();
    clearInterval(h.svc.timer);
    return h;
  };
  const ok = await run('L');
  assert.ok(ok.calls.some(c => c[0] === 'market:sellPlayer' && c[1] === 'uL'), 'the lister lists');
  assert.ok(!ok.calls.some(c => c[0] === 'market:sellPlayer' && c[1] === 'uA'));
  assert.equal(ok.listed[0].accountId, 'L');
  const bad = await run(null);
  assert.ok(!bad.calls.some(c => c[0] === 'market:sellPlayer'), 'not listed on a non-lister');
  assert.equal(bad.data().warnings[0]?.reason, 'error');
});

test('scout hunter: roles — only accounts of the chosen work roles are read; the role choice replaces the old account lists', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15, role: 'spender' }, { id: 'C', level: 20, role: 'dummy' }, { id: 'M', level: 40 }], boards: { uA: [P('p1')], uC: [P('p1')] }, friends: {}, funds: { A: 1000, C: 1000 }, watch: [W('p1')] });
  h.svc.setAccounts({ work: ['A'] });
  const snap = h.svc.setAccounts({ workRoles: ['dummy'] });
  assert.equal(snap.work, null);
  assert.deepEqual(snap.workRoles, ['dummy']);
  h.svc.setAccounts({ listerRoles: [] });
  clearInterval(h.svc.timer); h.svc.timer = null;
  assert.throws(() => h.svc.start(), /at least one role/, 'an empty role list cannot start');
  h.svc.setAccounts({ listerRoles: null });
  h.svc.timer = setInterval(() => {}, 1e9);
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.ok(h.calls.some(c => c[0] === 'getFreeAgent' && c[1] === 'uC'));
  assert.ok(!h.calls.some(c => c[0] === 'getFreeAgent' && c[1] === 'uA'), "a spender's Scout is not read");
});

test('scout hunter: Stop with "sign the waiting ones" — no scanning, the waiting player is signed at its window, then it stops by itself', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: { uB: ['uA'] }, funds: { A: 10, B: 1000 }, watch: [W('p1', true)], cooldownMs: 30 * 60e3 });
  await h.svc.tick();
  assert.equal(h.svc.snapshot().waiting.length, 1);
  const s = h.svc.stop({ keepWaiting: true });
  assert.equal(s.running, false);
  assert.equal(s.draining, true);
  assert.equal(h.data().draining, true);
  const d = h.data(); d.waiting[0].opensAt = Date.now() - 1; h.svc._save(d);
  await h.svc._runWaiting();
  clearTimeout(h.svc.waitTimer);
  assert.deepEqual(h.signed, [['B', 'uA', 'p1']]);
  assert.equal(h.listed.length, 1, 'listed in drain too');
  assert.equal(h.svc.snapshot().draining, false, 'stops by itself when the list is empty');
  assert.equal(h.data().draining, false);
});

test('scout hunter: drain does not end (connections closed) while a round is still signing and listing', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: { uB: ['uA'] }, funds: { A: 10, B: 1000 }, watch: [W('p1', true)], cooldownMs: 30 * 60e3 });
  await h.svc.tick();
  h.svc.stop({ keepWaiting: true });
  let closed = 0; h.svc.friendNet.closeAll = () => { closed++; };
  const orig = h.svc.friendNet.signFrom;
  h.svc.friendNet.signFrom = async (...a) => { await new Promise(r => setTimeout(r, 80)); return orig.apply(h.svc.friendNet, a); };
  const d = h.data(); d.waiting[0].opensAt = Date.now() - 1; h.svc._save(d);
  const round = h.svc._runWaiting();
  await new Promise(r => setTimeout(r, 20));
  h.svc._armWait(); // something re-arms in the middle (waiting list is empty now)
  assert.equal(h.svc.snapshot().draining, true, 'still draining while it signs');
  assert.equal(closed, 0);
  h.svc.stop({ keepWaiting: true }); // stop pressed again mid-round: not a full stop
  assert.equal(closed, 0);
  await round;
  clearTimeout(h.svc.waitTimer);
  assert.deepEqual(h.signed, [['B', 'uA', 'p1']]);
  assert.equal(h.listed.length, 1, 'listed before the drain ended');
  assert.equal(h.svc.snapshot().draining, false);
  assert.equal(closed, 1);
});

test('scout hunter: Stop without keeping → the waiting list stays and the next Start looks at it first', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: { uB: ['uA'] }, funds: { A: 10, B: 1000 }, watch: [W('p1', true)], cooldownMs: 30 * 60e3 });
  await h.svc.tick();
  h.svc.stop();
  assert.equal(h.svc.snapshot().waiting.length, 1, 'kept');
  const d = h.data(); d.waiting[0].opensAt = Date.now() - 1; h.svc._save(d);
  h.svc.start();
  for (let i = 0; i < 100 && !h.signed.length; i++) await new Promise(r => setTimeout(r, 20));
  h.svc.stop();
  clearTimeout(h.svc.waitTimer);
  assert.deepEqual(h.signed, [['B', 'uA', 'p1']]);
});

test('scout hunter: per-item entries are only counted; one summary line per window (+ one on stop) with grouped reasons', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'M', level: 40 }], boards: { uA: [P('p1'), P('p2')] }, friends: {}, funds: { A: 1000 }, watch: [W('p1'), W('p2')] });
  const tallied = [];
  h.svc.activity.tally = (code) => tallied.push(code);
  h.svc.sum = null;
  // one window = one summary: drive the log hook directly
  h.svc._log('success', 'bought', { player: 'P1' }, 'bought', 'A');
  h.svc._log('success', 'bought', { player: 'P2' }, 'bought', 'A');
  h.svc._log('success', 'listed', { player: 'P1' }, 'listed', 'A');
  h.svc._log('warning', 'notBought', { player: 'P3', reason: 'no TK' }, 'x');
  h.svc._log('warning', 'notBought', { player: 'P4', reason: 'no TK' }, 'x');
  h.svc._log('warning', 'notBought', { player: 'P5', reason: 'roster full' }, 'x');
  h.svc._log('error', 'ownedRestoreFailed', { player: 'P6', error: 'gone' }, 'x');
  h.svc._log('info', 'queued', { player: 'P7' }, 'x');
  h.svc._log('info', 'waitDropped', { player: 'P8' }, 'x');
  assert.equal(h.logs.length, 0, 'no per-item line is written');
  assert.ok(tallied.includes('sh.bought') && tallied.includes('sh.notBought'));
  h.svc._log('info', 'stopped', {}, 'Scout Avcısı stopped');
  const lines = h.logs.filter(l => l.code === 'run.summary');
  assert.equal(lines.length, 1);
  assert.equal(h.logs.length, 2, 'summary + stopped');
  const p = lines[0].params;
  assert.deepEqual(p.items.map(i => [i.k, i.n]).sort(), [['bought', 2], ['listed', 1], ['waiting', 1]]);
  assert.equal(p.failN, 4);
  assert.deepEqual(p.reasons.map(r => [r.r, r.n]).sort(), [['gone', 1], ['no TK', 2], ['roster full', 1]]);
  assert.equal(p.names.length, 4);
  h.svc._log('info', 'stopped', {}, 'again');
  assert.equal(h.logs.filter(l => l.code === 'run.summary').length, 1, 'nothing new → no second summary');
  h.svc.stop(); clearInterval(h.svc.timer);
});

test('scout hunter plans: old ticks become "Plan 1"; a new player is ticked only in the active plan; remove leaves every plan', () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }], boards: {}, friends: {}, funds: {}, watch: [W('p1'), { ...W('p2'), enabled: false }] });
  clearInterval(h.svc.timer);
  let s = h.svc.snapshot();
  assert.deepEqual(s.plans.map(p => [p.name, p.count]), [['Plan 1', 1]]);
  assert.deepEqual(s.watch.map(w => w.enabled), [true, false]);
  s = h.svc.plan({ op: 'add' });
  assert.equal(s.plans.length, 2);
  assert.equal(s.activePlan, s.plans[1].id);
  assert.equal(s.plans[1].name, 'Plan 2');
  assert.equal(s.plans[1].count, 1, 'copied the active plan ticks');
  s = h.svc.addWatch([{ id: 'p3', name: 'P3' }]);
  assert.deepEqual(s.plans.map(p => p.count), [1, 2]);
  s = h.svc.plan({ op: 'select', id: s.plans[0].id });
  assert.equal(s.watch.find(w => w.playerId === 'p3').enabled, false);
  s = h.svc.removeWatch(['p1']);
  assert.ok(h.data().plans.every(p => !p.enabled.p1));
  assert.deepEqual(s.plans.map(p => p.count), [0, 1]);
});

test('scout hunter plans: the active plan decides the wanted list; select all / none; delete rules', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: {}, funds: { A: 1000 }, watch: [W('p1'), W('p2')] });
  clearInterval(h.svc.timer);
  h.svc.plan({ op: 'add' });                     // Plan 2 active
  h.svc.plan({ op: 'tick', on: false, ids: ['p1', 'p2'] });
  assert.equal(h.svc._wanted({ id: 'p1' }), null);
  h.svc.timer = null;
  assert.throws(() => h.svc.start(), /at least one player/);
  h.svc.plan({ op: 'tick', on: true, ids: ['p2', 'zz'] });
  assert.equal(h.svc._wanted({ id: 'p1' }), null);
  assert.ok(h.svc._wanted({ id: 'p2' }));
  assert.deepEqual(Object.keys(h.data().plans[1].enabled), ['p2'], 'unknown ids are ignored');
  h.svc.plan({ op: 'select', id: 'p1' });
  assert.ok(h.svc._wanted({ id: 'p1' }), 'Plan 1 kept its ticks');
  h.svc.plan({ op: 'rename', id: 'p2', name: '  Gece  ' });
  assert.equal(h.svc.snapshot().plans[1].name, 'Gece');
  h.svc.plan({ op: 'delete', id: 'p1' });
  assert.equal(h.svc.snapshot().activePlan, 'p2', 'deleting the active plan activates the first left');
  assert.throws(() => h.svc.plan({ op: 'delete', id: 'p2' }), /last plan/);
  h.svc.timer = setInterval(() => {}, 1e9);
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.equal(h.signed.length + h.calls.filter(c => c[0] === 'signFreeAgent').length, 0, 'p1 is not ticked in the active plan');
});

test('our accounts whose role is not chosen are not read as a friend\'s Scout', () => {
  const { ScoutHunter } = require('../src/main/services/scout-hunter.cjs');
  const accounts = [{ id: 'w', name: 'Work', role: 'side' }, { id: 'k', name: 'Kartc1', role: 'dummy' }];
  const profile = { accounts: { w: { userId: 'uw' }, k: { userId: 'uk' } } };
  const h = new ScoutHunter({ store: { getAccounts: () => accounts, getAccountProfile: () => profile, getSettings: () => ({}), saveSettings() {} }, activity: { add() {}, tally() {} }, sessions: {}, friendNet: {}, roleOf: id => accounts.find(a => a.id === id).role });
  h._data = () => ({ workRoles: ['side'] });
  h.friendsBy = new Map([['w', new Set(['uk', 'stranger'])]]);
  assert.deepEqual([...h._owners()].sort(), ['stranger', 'uw']);
});

// user 2026-12-11: friend Scout windows opening together all chose the same buyer (Main), each saw
// room on the same old read and the game took them all (4-5 over a full bench): one signing at a time
// per buyer, each on a fresh read of its roster
test('Scout Avcısı: signings of one buyer go one at a time on a fresh roster read; a full bench takes no more', async () => {
  const { ScoutHunter } = require('../src/main/services/scout-hunter.cjs');
  const accounts = [{ id: 'm', name: 'Main', role: 'side' }];
  const profile = { accounts: { m: { userId: 'um' } } };
  const h = new ScoutHunter({ store: { getAccounts: () => accounts, getAccountProfile: () => profile, getSettings: () => ({}), saveSettings() {} }, activity: { add() {}, tally() {} }, sessions: {}, friendNet: {}, roleOf: () => 'side' });
  let total = 9; const signed = [];
  h._data = () => ({ workRoles: ['side'], watch: [], waiting: [] });
  h._workIds = () => accounts;
  h._accountOfUser = u => (u === 'um' ? 'm' : null);
  h.friendsBy = new Map();
  h._stats = async ids => new Map(ids.map(id => [id, { funds: 1000, total, ids: new Set() }]));
  h._warn = () => {};
  h._buyAndList = async f => { await new Promise(r => setTimeout(r, 20)); total++; signed.push(f.agent.id); };
  const find = i => ({ ownerUser: 'um', renew: 1, inWindow: true, agent: { id: 'p' + i, name: 'P' + i, baseSalary: 10 }, watch: { playerId: 'w' } });
  await Promise.all([1, 2, 3, 4, 5].map(i => h._handle(find(i))));
  assert.equal(total, 11, 'the roster stops at 11');
  assert.equal(signed.length, 2);
});

// 2026-12-13: refreshing runs apart from the scan, accounts in parallel, every item one after another
test('scout hunter: items are spent one after another until a wanted player shows up, then it is signed and the refreshing stops', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }], boards: { uA: [P('zz')] }, friends: {}, funds: { A: 1000 }, watch: [W('p1')], attempts: { uA: 0 }, items: { uA: 5 }, after: { uA: [P('zz')] }, refresh: { free: true, items: true, freeAccounts: ['A'], itemAccounts: ['A'] } });
  let used = 0;
  const orig = h.svc._reg.bind(h.svc);
  h.svc._reg = async id => { const r = await orig(id); const ack = r.gs.ack.bind(r.gs); r.gs.ack = async (ev, p, o) => { const res = await ack(ev, p, o); if (ev === 'useCallbackItem' && ++used === 2) res.freeAgents = [P('p1')]; return res; }; return r; };
  await h.svc.tick();
  await h.svc.refreshRun;
  clearInterval(h.svc.timer);
  assert.equal(used, 2, 'the third item is not spent while the wanted player is on the board');
  assert.ok(h.calls.some(c => c[0] === 'signFreeAgent' && c[1] === 'uA' && c[2] === 'p1'));
});

test('scout hunter: accounts refresh in parallel and the scan does not wait for them', async () => {
  const ids = ['A', 'B', 'C'];
  const h = setup({ accounts: ids.map(id => ({ id, level: 15 })), boards: { uA: [P('zz')], uB: [P('zz')], uC: [P('zz')] }, friends: {}, funds: { A: 1, B: 1, C: 1 }, watch: [W('p1')], attempts: { uA: 1, uB: 1, uC: 1 }, after: {}, refresh: { free: true, items: false, freeAccounts: ids, itemAccounts: [] } });
  let live = 0, peak = 0;
  const orig = h.svc._reg.bind(h.svc);
  h.svc._reg = async id => { live++; peak = Math.max(peak, live); await new Promise(r => setTimeout(r, 30)); const r = await orig(id); const close = r.gs.close.bind(r.gs); r.gs.close = () => { live--; close(); }; return r; };
  const t0 = Date.now();
  await h.svc.tick();
  assert.ok(h.svc.refreshRun, 'refreshing goes on after the scan returned');
  await h.svc.refreshRun;
  clearInterval(h.svc.timer);
  assert.equal(peak, 3);
  assert.equal(h.calls.filter(c => c[0] === 'CallBackFreeAgent').length, 3);
  assert.ok(Date.now() - t0 < 2000);
});

test('scout hunter: a friend Scout window round pauses every refresh until it is over', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }], boards: { uA: [P('zz')] }, friends: {}, funds: { A: 1000 }, watch: [W('p1')], attempts: { uA: 0 }, items: { uA: 3 }, after: { uA: [P('zz')] }, refresh: { free: false, items: true, freeAccounts: [], itemAccounts: ['A'] } });
  h.svc._holdStart();
  await h.svc.tick();
  await new Promise(r => setTimeout(r, 60));
  assert.equal(h.calls.filter(c => c[0] === 'useCallbackItem').length, 0, 'nothing spent during the round');
  h.svc._holdEnd();
  await h.svc.refreshRun;
  clearInterval(h.svc.timer);
  assert.equal(h.calls.filter(c => c[0] === 'useCallbackItem').length, 3);
});

test('scout hunter: a secret signed is counted apart', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }], boards: { uA: [{ id: 'sec1', name: '?', baseSalary: 1500, isSecret: true, isSigned: false }] }, friends: {}, funds: { A: 5000 }, watch: [W('p1')] });
  h.svc.store.getPlayersData = () => ({ players: [{ id: 'p1', name: 'P1', value: 1500 }] });
  await h.svc.tick();
  clearInterval(h.svc.timer);
  const w = h.data().watch.find(x => x.playerId === 'p1');
  assert.equal(w.bought, 1);
  assert.equal(w.secretBought, 1);
});

test('scout hunter: a signing lost on the connection is tried again when the board is read again (user 2026-12-16)', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: { uB: ['uA'] }, funds: { A: 10, B: 1000 }, watch: [W('p1')] });
  h.svc.retryMs = 0;
  let fails = 1;
  const real = h.svc.friendNet.signFrom;
  h.svc.friendNet.signFrom = async (...a) => { if (fails-- > 0) throw new Error('No reply to signFriendFreeAgent.'); return real(...a); };
  await h.svc.tick();
  assert.equal(h.listed.length, 0, 'not signed the first time');
  assert.deepEqual(h.data().warnings, [], 'no warning for a retry');
  await h.svc.tick(); // the board is due again at once
  clearInterval(h.svc.timer);
  assert.deepEqual(h.signed, [['B', 'uA', 'p1']]);
  assert.equal(h.listed.length, 1);
  assert.equal(h.data().watch[0].bought, 1);
});

test('scout hunter: a refusal of the game is not tried again; a lost signing at most 3 times, then a warning', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: { uB: ['uA'] }, funds: { A: 10, B: 1000 }, watch: [W('p1')] });
  h.svc.retryMs = 0;
  let tries = 0;
  h.svc.friendNet.signFrom = async () => { tries++; throw new Error('Game socket disconnected.'); };
  for (let i = 0; i < 6; i++) await h.svc.tick();
  assert.equal(tries, 4, 'first try + 3 retries');
  assert.equal(h.data().warnings.length, 1);
  const h2 = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: { uB: ['uA'] }, funds: { A: 10, B: 1000 }, watch: [W('p1')] });
  h2.svc.retryMs = 0;
  let t2 = 0;
  h2.svc.friendNet.signFrom = async () => { t2++; return { success: false, message: 'This player has already been signed.' }; };
  for (let i = 0; i < 3; i++) await h2.svc.tick();
  clearInterval(h.svc.timer); clearInterval(h2.svc.timer);
  assert.equal(t2, 1);
});

test('scout hunter: no answer to the signing but the player is on the buyer → it is listed, not tried again', async () => {
  const h = setup({ accounts: [{ id: 'A', level: 15 }, { id: 'B', level: 35 }, { id: 'M', level: 40 }], boards: { uA: [P('p1')] }, friends: { uB: ['uA'] }, funds: { A: 10, B: 1000 }, watch: [W('p1')] });
  h.svc.retryMs = 0;
  let calls = 0;
  h.svc.friendNet.signFrom = async () => { calls++; throw new Error('No reply to signFriendFreeAgent.'); };
  h.svc._signedAnyway = async (buyer, pid) => buyer === 'B' && pid === 'p1';
  await h.svc.tick();
  await h.svc.tick();
  clearInterval(h.svc.timer);
  assert.equal(calls, 1);
  assert.equal(h.listed.length, 1);
  assert.equal(h.data().watch[0].bought, 1);
});
