const test = require('node:test');
const assert = require('node:assert');
const { InjuryGuard, isInjuryError, injuredNamesOf, planSwaps } = require('../src/main/services/injury-guard.cjs');

const MSG = 'Cannot start quick play: The following starter players are injured and not healed: Jaxson Hayes, Jusuf Nurkic. Please heal or replace them with healthy players.';
const P = (id, pos, slot, inj, o = 50, extra = {}) => ({ id, visualName: id, position: pos, slot, isInjured: inj, isHealed: false, offense: o, defense: o, __starter: Boolean(slot), ...extra });

test('the injury refusal is recognised and its names are read', () => {
  assert.ok(isInjuryError(MSG));
  assert.ok(!isInjuryError('Cannot start quick play: over the salary cap'));
  assert.deepStrictEqual(injuredNamesOf(MSG), ['Jaxson Hayes', 'Jusuf Nurkic']);
});

test('swap plan: the injured starter goes to the bench, a healthy player of that position comes in', () => {
  const plan = planSwaps([P('a', 'PG', 'PG', false), P('b', 'SG', 'SG', false), P('c', 'SF', 'SF', true), P('d', 'PF', 'PF', false), P('e', 'C', 'C', false), P('x', 'C', null, false, 90), P('y', 'SG/SF', null, false, 40)]);
  assert.deepStrictEqual(plan.swaps.map(w => `${w.out.id}->${w.in.id}`), ['c->y']);
  assert.deepStrictEqual(plan.starters.find(s => s.slot === 'SF'), { playerId: 'y', slot: 'SF' });
  assert.deepStrictEqual(plan.bench.map(b => b.playerId), ['x', 'c']);
});

test('swap plan: no healthy bench player, no plan; a healed player counts as healthy', () => {
  assert.strictEqual(planSwaps([P('a', 'PG', 'PG', true), P('x', 'C', null, true)]), null);
  const healed = P('a', 'PG', 'PG', true, 50, { isHealed: true, healedUntil: new Date(Date.now() + 3600e3).toISOString() });
  assert.strictEqual(planSwaps([healed, P('x', 'C', null, false)]), null);
});

function fakeService({ rosters, swapOk = true }) {
  const logs = [];
  const svc = new InjuryGuard({ store: { getAccounts: () => [{ id: 'A', name: 'Acc' }], getAccountProfile: () => ({ accounts: { A: { userId: 'u1' } } }), getSettings: () => ({}), saveSettings: () => {} }, activity: { add: e => logs.push(e.code) }, sessions: null });
  clearInterval(svc.timer);
  let n = 0;
  svc._roster = async () => rosters[Math.min(n++, rosters.length - 1)];
  svc._swap = async () => swapOk;
  return { svc, logs };
}

test('guard: a refusal is logged once, a swap clears the account at once', async () => {
  const hurtTeam = [P('a', 'PG', 'PG', true), P('x', 'PG', null, false)];
  const { svc, logs } = fakeService({ rosters: [hurtTeam] });
  const fixed = await svc.report('A', MSG, 'Auto Play');
  assert.strictEqual(fixed, true);
  assert.ok(!svc.isBlocked('A'));
  assert.deepStrictEqual(logs, ['inj.blocked', 'inj.cleared']);
});

test('guard: nothing to swap → the account waits, the same refusal is not logged again, waitClear resolves once healed', async () => {
  const hurtTeam = [P('a', 'PG', 'PG', true)];
  const { svc, logs } = fakeService({ rosters: [hurtTeam], swapOk: false });
  assert.strictEqual(await svc.report('A', MSG, 'Auto Play'), false);
  assert.strictEqual(await svc.report('A', MSG, 'Go-up'), false);
  assert.ok(svc.isBlocked('A'));
  assert.strictEqual(logs.filter(c => c === 'inj.blocked').length, 1);
  const waiting = svc.waitClear('A');
  svc._clear('A');
  assert.strictEqual(await waiting, true);
});

// ---------- a new player for an injured starter (user 2026-11-24) ----------
const { EventEmitter } = require('node:events');
function replaceWorld() {
  const calls = [];
  const ctl = { limited: 0 }; // the next N roster reads answer "Too many requests. Please slow down."
  const cool = { u2: Date.now() + 5 * 60 * 1000 }; // userId -> cooldownEnds of that Scout board (u2: inside its 10-minute window)
  const sal = (id, pos, slot, salary, extra = {}) => ({ id, visualName: id, position: pos, signedSalary: salary, baseSalary: salary, ...extra });
  const starters = [sal('pg', 'PG', 'PG', 1000), sal('sg', 'SG', 'SG', 1000), sal('hurt', 'SF', 'SF', 900, { isInjured: true }), sal('pf', 'PF', 'PF', 1000), sal('c', 'C', 'C', 1000)];
  const bench = [sal('b1', 'C', null, 300)];
  const boards = {
    u1: [{ id: 'own-sf', name: 'Own SF', position: 'SF/PF', baseSalary: 1200 }, { id: 'too-dear', name: 'Too Dear', position: 'SF', baseSalary: 2000 }, { id: 'wrong-pos', name: 'Wrong', position: 'PG', baseSalary: 1600 }],
    u2: [{ id: 'other-sf', name: 'Other SF', position: 'SF', baseSalary: 1500 }, { id: 'hurt-sf', name: 'Hurt SF', position: 'SF', baseSalary: 1650, isInjured: true }]
  };
  const createSocket = () => {
    const s = new EventEmitter();
    s.off = s.removeListener; s.connected = true;
    s.close = () => { s.closed = true; };
    const local = EventEmitter.prototype.emit.bind(s);
    const reply = (name, data) => setTimeout(() => !s.closed && local(name, data), 1);
    s.emit = (event, payload) => {
      calls.push({ event, payload });
      if (event === 'getUserBasicInfo') reply('userBasicInfo', { salaryCap: 6000, funds: 50000 });
      if (event === 'market:sellPlayer') reply('market:sellResult', { success: true });
      if (event === 'getItemCount') reply('itemCountData', { itemId: payload.itemId, quantity: 0 });
      return true;
    };
    s.timeout = () => ({ emit: (event, payload, cb) => {
      calls.push({ event, payload });
      let r = { success: true };
      if (event === 'getTeamOptimized') r = ctl.limited > 0 ? (ctl.limited--, { success: false, rateLimited: true, message: 'Too many requests. Please slow down.' }) : { players: { starters, bench } };
      if (event === 'getFreeAgent') r = { freeAgents: boards[payload.userId] || [], cooldownEnds: cool[payload.userId] };
      if (event === 'getUserActiveMatch') r = { success: true, match: null };
      setTimeout(() => cb(null, r), 1);
    } });
    setTimeout(() => local('connect'), 1);
    return s;
  };
  const friends = { befriended: [], signed: [], removed: [] };
  const friendNet = { friendsOf: async () => ({ ids: new Set() }), board: async () => null, _befriend: async (a, b) => friends.befriended.push([a, b]), _unfriend: async (a, u) => friends.removed.push([a, u]), signFrom: async (a, u, pid) => { friends.signed.push([a, u, pid]); return { success: true }; } };
  const settings = {};
  const logs = [];
  const svc = new InjuryGuard({
    store: { getAccounts: () => [{ id: 'A', name: 'Acc' }, { id: 'B', name: 'Other' }], getAccountProfile: () => ({ accounts: { A: { userId: 'u1' }, B: { userId: 'u2' } } }), getSettings: () => settings, saveSettings: v => Object.assign(settings, v) },
    activity: { add: e => logs.push(e.code) }, sessions: { get: async () => ({ userId: 'u1', cookieHeader: 'c=1' }) }, createSocket, friendNet
  });
  clearInterval(svc.timer);
  return { svc, calls, friends, settings, logs, cool, boards, ctl };
}

test('2026-12-28 rate limit: a "Please slow down" read is asked again; one that stays refused keeps the last roster (no empty one)', async () => {
  const { GameSocket } = require('../src/main/services/game-socket.cjs');
  const wait = GameSocket.rateWaitMs; GameSocket.rateWaitMs = 1;
  try {
    const { svc, ctl } = replaceWorld();
    ctl.limited = 2;
    await svc.scan(['A']);
    assert.ok(svc.teams.A.players.some(p => p.id === 'hurt' && p.hurt), 'read after the wait');
    assert.equal(ctl.limited, 0);
    ctl.limited = 99;
    await svc.scan(['A']);
    assert.ok(svc.teams.A.players.some(p => p.id === 'hurt' && p.hurt), 'the injured player stays listed');
    assert.match(svc.teams.A.error, /slow down/);
  } finally { GameSocket.rateWaitMs = wait; }
});

test('replace: the most expensive healthy player of that position within the cap (injured salary off); our other account becomes a friend first; the injured one waits at 999999 TIX', async () => {
  const { svc, calls, friends, settings, logs } = replaceWorld();
  const r = await svc.replace(['A'], 'park');
  // room = 6000 − (5200 − 900) = 1700: Other SF (1500) beats Own SF (1200); Too Dear, the PG and the injured one are left out
  assert.deepStrictEqual(friends.befriended, [['A', 'B']]);
  assert.deepStrictEqual(friends.signed, [['A', 'u2', 'other-sf']]);
  assert.deepStrictEqual(friends.removed, [['A', 'u2']], 'the friendship made for the signing is removed again (user 2026-12-22)');
  const sell = calls.find(c => c.event === 'market:sellPlayer');
  assert.deepStrictEqual([sell.payload.playerId, sell.payload.price, sell.payload.paymentMode], ['hurt', 999999, 'TICKET']);
  const lineup = calls.filter(c => c.event === 'updatePlayerPositions').pop();
  assert.ok(lineup.payload.starters.some(s => s.playerId === 'other-sf' && s.slot === 'SF'), 'the new one plays SF');
  assert.deepStrictEqual(settings.injuryParked.map(p => [p.playerId, p.replacedBy]), [['hurt', 'Other SF']]);
  assert.ok(logs.includes('inj.replaced'));
  assert.ok(!calls.some(c => c.event === 'register'), 'nobody is signed out: no register');
  assert.ok(r.results.A);
  // the game fires / sells only bench players: the injured one leaves after the new one took its slot
  const order = calls.map(c => c.event);
  assert.ok(order.lastIndexOf('updatePlayerPositions') < order.indexOf('market:sellPlayer'), 'lineup first, then the market');
  assert.ok(lineup.payload.bench.some(b => b.playerId === 'hurt'), 'the injured one went to the bench');
});

test('replace: a friend / other-account Scout outside its 10-minute window is not signed from; the own Scout is used', async () => {
  const { svc, calls, friends, cool } = replaceWorld();
  cool.u2 = Date.now() + 25 * 60e3; // B's board resets in 25 min: its window opens in 15
  await svc.replace(['A'], 'fire');
  assert.deepStrictEqual(friends.signed, [], 'no friend signing outside the window');
  const own = calls.find(c => c.event === 'signFreeAgent');
  assert.strictEqual(own.payload.playerId, 'own-sf', 'the own Scout (1200) instead of the better Other SF (1500)');
});

test('replace: the fitting players are only on a closed friend window → reported clearly (inj.friendWindow), nothing signed', async () => {
  const { svc, calls, friends, cool, boards, logs } = replaceWorld();
  boards.u1 = [];
  cool.u2 = Date.now() + 25 * 60e3;
  const r = await svc.replace(['A'], 'fire');
  assert.deepStrictEqual(friends.signed, []);
  assert.ok(!calls.some(c => c.event === 'signFreeAgent'));
  assert.ok(logs.includes('inj.friendWindow'));
  assert.strictEqual(r.results.A.ok, false);
});

test('decisions: per player — the starter with "list" is replaced and listed, "none" players are untouched, a bench player is fired directly', async () => {
  const { svc, calls } = replaceWorld();
  svc.priceOf = () => ({ price: 5000, currency: 'TIX' });
  const noneRes = await svc.replace(['A'], 'fire', new Map([['A:hurt', 'none']]));
  assert.ok(!calls.some(c => c.event === 'signFreeAgent' || c.event === 'market:sellPlayer' || c.event === 'firePlayer'), 'nothing happens');
  assert.ok(noneRes.results.A);
  const r = await svc.replace(['A'], 'fire', new Map([['A:hurt', 'list']]));
  const sell = calls.find(c => c.event === 'market:sellPlayer');
  assert.deepStrictEqual([sell.payload.playerId, sell.payload.price], ['hurt', 5000]);
  assert.ok(r.results.A);
});

test('decision table: a "list" row with a typed price (user 2026-12-11) is listed at that price, not the Auto Trade one', async () => {
  const { svc, calls } = replaceWorld();
  svc.priceOf = () => ({ price: 20, currency: 'APK' });
  await svc.replace(['A'], 'fire', new Map([['A:hurt', { action: 'list', price: 1234, currency: 'TIX' }]]));
  const sell = calls.find(c => c.event === 'market:sellPlayer');
  assert.deepStrictEqual([sell.payload.playerId, sell.payload.price, sell.payload.paymentMode], ['hurt', 1234, 'TICKET']);
});

test('fire: a player with items on is unequipped first, then fired (2026-12-17: injured players stayed on the bench)', async () => {
  const { InjuryGuard } = require('../src/main/services/injury-guard.cjs');
  const calls = [];
  let equipped = true;
  const c = { userId: 'u1', own: false, gs: {
    ack: async (event, p) => { calls.push(event); if (event === 'firePlayer') return equipped ? { success: false, error: 'Please unequip all items before firing this player' } : { success: true }; return { success: true }; },
    call: async (event) => { calls.push(event); if (event === 'equipment:unequipSelected') equipped = false; return { success: true }; }
  } };
  const r = await InjuryGuard.prototype._fire.call({ _write: InjuryGuard.prototype._write, _unequip: InjuryGuard.prototype._unequip, _unskill: InjuryGuard.prototype._unskill }, c, 'p1');
  assert.equal(r.success, true);
  assert.deepEqual(calls, ['firePlayer', 'equipment:unequipSelected', 'firePlayer']);
  // a refusal that is not about items is not retried
  const c2 = { userId: 'u1', own: false, gs: { ack: async () => ({ success: false, error: 'Player not found' }), call: async () => { throw new Error('should not unequip'); } } };
  const r2 = await InjuryGuard.prototype._fire.call({ _write: InjuryGuard.prototype._write, _unequip: InjuryGuard.prototype._unequip, _unskill: InjuryGuard.prototype._unskill }, c2, 'p1');
  assert.equal(r2.success, false);
});

test('list: items come off before selling, a busy item is tried again (2026-12-22: injured stayed on the bench)', async () => {
  const { InjuryGuard } = require('../src/main/services/injury-guard.cjs');
  const calls = [];
  let equipped = true, busy = 1;
  const c = { userId: 'u1', own: false, gs: {
    call: async (event) => {
      calls.push(event);
      if (event === 'equipment:unequipSelected') { equipped = false; return { success: true }; }
      if (equipped) return { success: false, message: 'Player must unequip all items before selling.' };
      if (busy-- > 0) return { success: false, message: 'Item is currently being processed by another operation.' };
      return { success: true };
    }
  } };
  const r = await InjuryGuard.prototype._sell.call({ _unequip: InjuryGuard.prototype._unequip, _unskill: InjuryGuard.prototype._unskill }, c, 'p1', 100, 'TIX');
  assert.equal(r.success, true);
  assert.deepEqual(calls, ['market:sellPlayer', 'equipment:unequipSelected', 'market:sellPlayer', 'market:sellPlayer']);
});
