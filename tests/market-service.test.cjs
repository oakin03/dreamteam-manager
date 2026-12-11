const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { MarketService, listingRow } = require('../src/main/services/market-service.cjs');

const USER = 'u1';
function ticket(id, status, { price = 20, mode = 'APK_TICKET', playerId = `p-${id}`, name = `Player ${id}` } = {}) {
  return { id, playerId, price, paymentMode: mode, signedSalary: 48, status, createdAt: '2026-10-01T00:00:00Z',
    player: { id: playerId, name, visualName: name, rating: 'd-', position: 'SG', baseSalary: 50, newBaseSalary: 48 } };
}

// Fake /socket/ game server for one user. `opts` shape the replies.
function fakeGame(tickets, opts = {}) {
  const calls = [];
  const state = { tickets: [...tickets], roster: new Set(opts.roster || []), cooldownOnce: new Set(opts.cooldownOnce || []), dropAuthOnce: new Set(opts.dropAuthOnce || []), kickOnce: new Set(opts.kickOnce || []), registers: 0 };
  const WRITES = new Set(['market:settleTicket', 'market:cancelPlayerListing', 'market:sellPlayer']);
  const createSocket = () => {
    const s = new EventEmitter();
    s.close = () => { s.closed = true; };
    s.off = s.removeListener;
    const emit = EventEmitter.prototype.emit.bind(s);
    const reply = (event, data) => setTimeout(() => !s.closed && emit(event, data), 1);
    s.registered = false;
    s.timeout = () => ({ emit: (event, p, cb) => {
      calls.push({ event, payload: p });
      // the already-owned room-maker: a Scout player, fired again afterwards
      if (event === 'getFreeAgent') return setTimeout(() => cb(null, { freeAgents: (opts.scout || []).filter(a => !state.roster.has(a.id)) }), 1);
      if (event === 'signFreeAgent') state.roster.add(p.playerId);
      if (event === 'firePlayer') state.roster.delete(p.playerId);
      setTimeout(() => cb(null, { success: true }), 1);
    } });
    s.emit = (event, payload) => {
      calls.push({ event, payload });
      // Like the game: writes only work on a socket registered as the user.
      if (event === 'register') { s.registered = payload?.userId === USER; state.registers++; return reply('registrationSuccess'); }
      // Another sign-in took the account over: this socket gets no reply any more.
      if (WRITES.has(event) && state.kickOnce.has(event)) { state.kickOnce.delete(event); s.kicked = true; }
      if (s.kicked) return true;
      if (WRITES.has(event) && state.dropAuthOnce.has(event)) { state.dropAuthOnce.delete(event); s.registered = false; }
      if (WRITES.has(event) && !s.registered) return reply(replyName(event), { success: false, type: 'player', message: 'Authentication required' });
      if (state.cooldownOnce.has(event)) { state.cooldownOnce.delete(event); return reply(replyName(event), { success: false, message: 'Please wait 1 seconds before trying again.', retryAfter: 1 }); }
      if (event === 'market:getMyPlayerListings') {
        const start = (payload.page - 1) * 8;
        return reply('market:myPlayerListingsData', { tickets: state.tickets.slice(start, start + 8), total: state.tickets.length });
      }
      if (event === 'market:settleTicket') {
        const t = state.tickets.find(x => x.id === payload.ticketId);
        state.tickets = state.tickets.filter(x => x !== t);
        return reply('market:settleResult', { success: true, type: 'PLAYER', paymentMode: t.paymentMode, payout: Math.floor(t.price * 0.85), fee: t.price - Math.floor(t.price * 0.85) });
      }
      if (event === 'market:cancelPlayerListing') {
        const t = state.tickets.find(x => x.id === payload.ticketId);
        if (state.roster.has(t.playerId)) return reply('cancelResult', { success: false, type: 'player', message: 'You already own this player.' });
        state.tickets = state.tickets.filter(x => x !== t);
        state.roster.add(t.playerId);
        return reply('cancelResult', { success: true, type: 'player', playerId: t.playerId });
      }
      if (event === 'market:sellPlayer') {
        if (opts.sellFails?.includes(payload.playerId)) return reply('market:sellResult', { success: false, message: 'Salary cap exceeded' });
        if (opts.busyOnce?.includes(payload.playerId) && !(state.busyDone ||= new Set()).has(payload.playerId)) { state.busyDone.add(payload.playerId); return reply('market:sellResult', { success: false, message: 'Item is currently being processed by another operation.' }); }
        state.roster.delete(payload.playerId);
        state.tickets.unshift(ticket(`new-${payload.playerId}${state.tickets.some(t => t.id === `new-${payload.playerId}`) ? `-${state.tickets.length}` : ""}`, 'LISTED', { price: payload.price, mode: payload.paymentMode, playerId: payload.playerId }));
        state.tickets[0].createdAt = new Date().toISOString(); // a new listing is made now, as in the game
        return reply('market:sellResult', { type: 'player', success: true, playerId: payload.playerId, promoted: null });
      }
      if (event === 'getUserBasicInfo') return reply('userBasicInfo', { success: true, autoPKTickets: 120, ticket: 7, funds: 5000, level: 39, salaryCap: 9000, totalSalaryUsed: 1000 });
      // Roster for the already-owned workaround: the roster set padded to opts.rosterSize (5).
      if (event === 'equipment:getUserPlayerAndInventory') {
        const ids = [...state.roster]; for (let i = 1; ids.length < (opts.rosterSize ?? 5); i++) ids.push('r' + i);
        return reply('equipment:userPlayerAndInventory', { players: ids.map((id, i) => ({ playerId: id, slot: i < 5 ? ['PG', 'SG', 'SF', 'PF', 'C'][i] : null, benchSlot: i >= 5 ? i - 4 : null })) });
      }
      return true;
    };
    setTimeout(() => emit('connect'), 1);
    return s;
  };
  return { createSocket, calls, state };
}
const replyName = event => ({ 'market:settleTicket': 'market:settleResult', 'market:cancelPlayerListing': 'cancelResult', 'market:sellPlayer': 'market:sellResult' })[event];

function service(game) {
  const logs = [];
  const merges = [];
  const account = { id: 'a1', name: 'Trophy' };
  const s = new MarketService({
    store: { getAccounts: () => [account] }, activity: { add: e => logs.push(e) },
    accountProfile: { merge: (id, d) => merges.push([id, d]) }, onChanged: () => {},
    sessions: { get: async () => ({ userId: USER, cookieHeader: 'session=x' }) },
    createSocket: game.createSocket, minRetryMs: 0, writeTimeoutMs: 80, checkCooldown: false
  });
  return { s, logs, merges };
}

test('listingRow maps a My Listings ticket', () => {
  assert.deepEqual(listingRow(ticket('t1', 'EXPIRED', { price: 66, mode: 'TICKET' }), 'a1'), {
    ticketId: 't1', playerId: 'p-t1', accountId: 'a1', name: 'Player t1', grade: 'D-', position: 'SG',
    salary: 48, base: 48, basePct: 0, price: 66, currency: 'TIX', status: 'EXPIRED', createdAt: '2026-10-01T00:00:00Z'
  });
});

test('scan reads every page and counts listed / sold / expired', async () => {
  const tickets = [...Array.from({ length: 10 }, (_, i) => ticket(`l${i}`, 'LISTED')), ticket('s1', 'SOLD'), ...Array.from({ length: 6 }, (_, i) => ticket(`e${i}`, 'EXPIRED'))];
  const game = fakeGame(tickets);
  const { s, logs } = service(game);
  const snap = await s.scan(['a1']);
  assert.deepEqual(snap.accounts.a1.counts, { listed: 10, sold: 1, expired: 6, total: 17 });
  assert.deepEqual(game.calls.filter(c => c.event === 'market:getMyPlayerListings').map(c => c.payload.page), [1, 2, 3]);
  assert.ok(game.calls.every(c => !c.payload || c.payload.userId === undefined || c.payload.userId === USER));
  assert.equal(snap.accounts.a1.sold[0].ticketId, 's1');
  assert.equal(snap.busy, false);
  assert.ok(logs.some(l => l.code === 'mk.scanned'));
});

test('claim settles every sold listing, reads the balance from the game and rescans', async () => {
  const game = fakeGame([ticket('s1', 'SOLD', { price: 20 }), ticket('s2', 'SOLD', { price: 100, mode: 'TICKET' }), ticket('l1', 'LISTED')]);
  const { s, logs, merges } = service(game);
  const snap = await s.claim(['a1']);
  assert.deepEqual(game.calls.filter(c => c.event === 'market:settleTicket').map(c => c.payload.ticketId), ['s1', 's2']);
  const last = snap.accounts.a1.lastClaim;
  assert.equal(last.claimed, 2);
  assert.deepEqual(last.payout, { APK: 17, TIX: 85 });
  assert.deepEqual(merges.at(-1), ['a1', { apk: 120, tix: 7, tk: 5000, level: 39 }]);
  assert.equal(snap.accounts.a1.counts.sold, 0);
  assert.ok(logs.some(l => l.code === 'mk.claimDone' && l.params.apk === 17 && l.params.tix === 85));
});

test('a cooldown reply is waited out and the write repeated', async () => {
  const game = fakeGame([ticket('s1', 'SOLD')], { cooldownOnce: ['market:settleTicket'] });
  const { s } = service(game);
  const t0 = Date.now();
  const snap = await s.claim(['a1']);
  assert.equal(game.calls.filter(c => c.event === 'market:settleTicket').length, 2);
  assert.ok(Date.now() - t0 >= 1000, 'waited retryAfter');
  assert.equal(snap.accounts.a1.lastClaim.claimed, 1);
});

test('relist removes and lists only the selected players (expired or listed) with the chosen price and currency', async () => {
  const game = fakeGame([ticket('l1', 'LISTED', { price: 300 }), ticket('e1', 'EXPIRED', { price: 200 }), ticket('e2', 'EXPIRED', { price: 999, mode: 'TICKET' }), ticket('e3', 'EXPIRED'), ticket('s1', 'SOLD')]);
  const { s, logs } = service(game);
  const loaded = await s.loadRelist(['a1']);
  assert.deepEqual(Object.keys(loaded.relist.rows).sort(), ['e1', 'e2', 'e3', 'l1'], 'listed and expired, never sold');
  const snap = await s.relistPlayers([{ ticketId: 'e1', price: 200, currency: 'APK' }, { ticketId: 'e2', price: 450, currency: 'APK' }, { ticketId: 'l1', price: 250, currency: 'TIX' }]);
  const writes = game.calls.filter(c => c.event === 'market:cancelPlayerListing' || c.event === 'market:sellPlayer');
  assert.deepEqual(writes.map(c => [c.event, c.payload.ticketId || c.payload.playerId, c.payload.price, c.payload.paymentMode]), [
    ['market:cancelPlayerListing', 'e1', undefined, undefined],
    ['market:sellPlayer', 'p-e1', 200, 'APK_TICKET'],
    ['market:cancelPlayerListing', 'e2', undefined, undefined],
    ['market:sellPlayer', 'p-e2', 450, 'APK_TICKET'],
    ['market:cancelPlayerListing', 'l1', undefined, undefined],
    ['market:sellPlayer', 'p-l1', 250, 'TICKET']
  ]);
  assert.deepEqual(Object.values(snap.relist.lastRun).map(r => r.state), ['listed', 'listed', 'listed']);
  assert.deepEqual(snap.relist.report, { total: 3, listed: 3, owned: 0, failed: 0, removedNotListed: 0, stopped: 0 });
  // The account was scanned again: the new listings are there with their prices.
  const after = Object.values(snap.relist.rows).filter(r => r.status === 'LISTED').map(r => [r.playerId, r.price, r.currency]).sort();
  assert.deepEqual(after, [['p-e1', 200, 'APK'], ['p-e2', 450, 'APK'], ['p-l1', 250, 'TIX']]);
  assert.equal(snap.relist.rows.e3.state, 'ready');
  assert.ok(logs.some(l => l.code === 'mk.relisted' && l.params.price === 450));
});

test('a player already in the roster is reported, and a failed sale after removal is flagged', async () => {
  const game = fakeGame([ticket('e1', 'EXPIRED', { playerId: 'dup' }), ticket('e2', 'EXPIRED', { playerId: 'cap' })], { roster: ['dup'], sellFails: ['cap'] });
  const { s, logs } = service(game);
  await s.loadRelist(['a1']);
  const snap = await s.relistPlayers([{ ticketId: 'e1', price: 50, currency: 'TIX' }, { ticketId: 'e2', price: 50, currency: 'TIX' }]);
  assert.equal(snap.relist.rows.e1.state, 'owned');
  assert.match(snap.relist.rows.e1.message, /already own/);
  assert.equal(snap.relist.rows.e2.state, 'removedNotListed');
  assert.equal(snap.relist.rows.e2.message, 'Salary cap exceeded');
  assert.equal(snap.relist.report.owned, 1);
  assert.equal(snap.relist.report.removedNotListed, 1);
  assert.ok(logs.some(l => l.level === 'warning' && l.code === 'mk.relistSellFailed'));
  assert.equal(game.calls.filter(c => c.event === 'market:sellPlayer').length, 1, 'never sells an owned player twice');
  const rescanned = await s.scan(['a1']);
  assert.equal(rescanned.relist.rows.e2.state, 'removedNotListed', 'still shown after the next scan');
  assert.equal(rescanned.relist.rows.e1.state, 'owned');
});

test('invalid prices and an empty selection are refused before anything is sent', async () => {
  const game = fakeGame([ticket('e1', 'EXPIRED')]);
  const { s } = service(game);
  await s.loadRelist(['a1']);
  await assert.rejects(s.relistPlayers([{ ticketId: 'e1', price: 0, currency: 'APK' }]), /Invalid price/);
  await assert.rejects(s.relistPlayers([{ ticketId: 'e1', price: 10, currency: 'GOLD' }]), /Invalid currency/);
  await assert.rejects(s.relistPlayers([]), /Select at least one player/);
  assert.equal(game.calls.filter(c => c.event === 'market:cancelPlayerListing').length, 0);
});

test('stop during relist finishes the player in progress and leaves the rest untouched', async () => {
  const game = fakeGame([ticket('e1', 'EXPIRED'), ticket('e2', 'EXPIRED'), ticket('e3', 'EXPIRED')], { cooldownOnce: ['market:sellPlayer'] });
  const { s } = service(game);
  await s.loadRelist(['a1']);
  const run = s.relistPlayers(['e1', 'e2', 'e3'].map(ticketId => ({ ticketId, price: 30, currency: 'APK' })));
  // e1 is removed, then its sale waits out a cooldown: stop arrives meanwhile.
  await new Promise(r => setTimeout(r, 200));
  await s.stop();
  const snap = await run;
  assert.equal(snap.relist.rows.e1.state, 'listed', 'the removed player was still listed');
  assert.equal(snap.relist.rows.e2.state, 'stopped');
  assert.equal(snap.relist.rows.e3.state, 'stopped');
  assert.equal(game.calls.filter(c => c.event === 'market:cancelPlayerListing').length, 1);
});

test('only one market operation runs at a time', async () => {
  const game = fakeGame([ticket('s1', 'SOLD')], { cooldownOnce: ['market:settleTicket'] });
  const { s } = service(game);
  const first = s.claim(['a1']);
  await new Promise(r => setTimeout(r, 20));
  await assert.rejects(s.scan(['a1']), /Another Market operation is running/);
  await first;
});

test('the last 19:05 Turkey cutoff (00:05 Manila) is found correctly around the boundary', () => {
  const { lastExpiryCutoff } = require('../src/main/services/market-service.cjs');
  // 19:15 TR (16:15 UTC) -> today's 19:05; 19:03 TR -> yesterday's.
  assert.equal(new Date(lastExpiryCutoff(Date.parse('2026-10-20T16:15:00Z'))).toISOString(), '2026-10-20T16:05:00.000Z');
  assert.equal(new Date(lastExpiryCutoff(Date.parse('2026-10-20T16:03:00Z'))).toISOString(), '2026-10-19T16:05:00.000Z');
  assert.equal(new Date(lastExpiryCutoff(Date.parse('2026-10-20T01:00:00Z'))).toISOString(), '2026-10-19T16:05:00.000Z');
});

test('scheduled relist lists only yesterday\'s expired listings, at the same price and currency', async () => {
  const at = iso => ({ ...ticket('x', 'EXPIRED'), createdAt: iso });
  const game = fakeGame([
    { ...at('2026-10-19T20:00:00Z'), id: 'yday1', playerId: 'p1', price: 200, paymentMode: 'APK_TICKET' },
    { ...at('2026-10-20T10:00:00Z'), id: 'yday2', playerId: 'p2', price: 999, paymentMode: 'TICKET' },
    { ...at('2026-10-18T12:00:00Z'), id: 'old', playerId: 'p3', price: 50, paymentMode: 'APK_TICKET' },
    { ...ticket('l1', 'LISTED'), createdAt: '2026-10-20T17:00:00Z' }
  ]);
  const { s, logs } = service(game);
  const snap = await s.relistRecent(['a1'], { now: Date.parse('2026-10-20T16:15:00Z') });
  const sells = game.calls.filter(c => c.event === 'market:sellPlayer').map(c => [c.payload.playerId, c.payload.price, c.payload.paymentMode]);
  assert.deepEqual(sells, [['p1', 200, 'APK_TICKET'], ['p2', 999, 'TICKET']]);
  assert.equal(snap.relist.rows.old.state, 'ready', 'older expired listing kept as stock');
  assert.equal(snap.relist.report.listed, 2);
  assert.ok(logs.some(l => l.code === 'mk.relistRecentPicked' && l.params.count === 2 && l.params.skipped === 1));
});

test('market writes register the socket first, and register again when the game drops it', async () => {
  const game = fakeGame([ticket('e1', 'EXPIRED')], { dropAuthOnce: ['market:sellPlayer'] });
  const { s } = service(game);
  await s.loadRelist(['a1']);
  const snap = await s.relistPlayers([{ ticketId: 'e1', price: 30, currency: 'APK' }]);
  assert.equal(snap.relist.lastRun.e1.state, 'listed');
  const events = game.calls.map(c => c.event).filter(e => e === 'register' || e.startsWith('market:sell') || e.startsWith('market:cancel'));
  // loading the relist list reads anonymously (no register); only the write job registers
  assert.deepEqual(events, ['register', 'market:cancelPlayerListing', 'market:sellPlayer', 'register', 'market:sellPlayer']);
});

test('listing kind: on sale, was on sale yesterday, or stock', () => {
  const { listingKind } = require('../src/main/services/market-service.cjs');
  const now = Date.parse('2026-10-20T16:15:00Z'); // 19:15 TR, just after today's expiry
  assert.equal(listingKind({ status: 'LISTED', createdAt: '2026-10-01T00:00:00Z' }, now), 'onSale');
  assert.equal(listingKind({ status: 'EXPIRED', createdAt: '2026-10-19T20:00:00Z' }, now), 'recent');
  assert.equal(listingKind({ status: 'EXPIRED', createdAt: '2026-10-19T16:04:00Z' }, now), 'stock');
  // made between 19:05 and 19:10 yesterday: on sale until today's expiry (was stock before 2026-11-17)
  assert.equal(listingKind({ status: 'EXPIRED', createdAt: '2026-10-19T16:07:00Z' }, now), 'recent');
  assert.equal(listingKind({ status: 'SOLD', createdAt: '2026-10-19T20:00:00Z' }, now), null);
});

test('a socket taken over by another sign-in (no reply) is reconnected and the sale repeated', async () => {
  const game = fakeGame([ticket('e1', 'EXPIRED'), ticket('e2', 'EXPIRED')], { kickOnce: ['market:sellPlayer'] });
  const { s, logs } = service(game);
  await s.loadRelist(['a1']);
  const snap = await s.relistPlayers([{ ticketId: 'e1', price: 30, currency: 'APK' }, { ticketId: 'e2', price: 30, currency: 'APK' }]);
  assert.deepEqual(Object.values(snap.relist.lastRun).map(r => r.state), ['listed', 'listed']);
  assert.ok(logs.some(l => l.code === 'mk.reconnected'));
  assert.ok(!logs.some(l => l.code === 'mk.failed'));
});


test('relist of an already-owned player: another own listing makes room, the roster copy is parked, the listing relisted, all restored', async () => {
  // dup is in the roster and also listed; "other" is another own listing (on sale) to take back.
  const game = fakeGame([ticket('e1', 'EXPIRED', { playerId: 'dup' }), ticket('l9', 'LISTED', { playerId: 'other', price: 77 })], { roster: ['dup'], scout: [{ id: 'sc1', name: 'Scout Filler', baseSalary: 10 }] });
  const { s, logs } = service(game);
  await s.loadRelist(['a1']);
  const snap = await s.relistPlayers([{ ticketId: 'e1', price: 55, currency: 'APK' }]);
  assert.equal(snap.relist.lastRun.e1.state, 'listed');
  const live = game.state.tickets.filter(t => t.status === 'LISTED').map(t => [t.playerId, t.price]).sort();
  assert.deepEqual(live, [['dup', 55], ['other', 77]], 'dup relisted at the new price, the other listing untouched');
  assert.ok(!game.state.roster.has('sc1'), 'the Scout room-maker was fired again');
  assert.ok(game.state.roster.has('dup'), 'the original is back in the roster');
  assert.ok(logs.some(l => l.code === 'os.restored'));
});

test('take off market brings the players back; take off and fire also fires them', async () => {
  const game = fakeGame([ticket('l1', 'LISTED'), ticket('l2', 'LISTED'), ticket('e1', 'EXPIRED')]);
  const { s, logs } = service(game);
  await s.loadRelist(['a1']);
  const off = await s.removePlayers(['l1']);
  assert.equal(off.removed, 1);
  assert.equal(off.fired, 0);
  assert.ok(game.state.roster.has('p-l1'));
  assert.ok(!game.calls.some(c => c.event === 'firePlayer'));
  const fire = await s.removePlayers(['l2', 'e1'], { fire: true });
  assert.equal(fire.fired, 2);
  assert.deepEqual(game.calls.filter(c => c.event === 'firePlayer').map(c => c.payload.playerId), ['p-l2', 'p-e1']);
  assert.ok(logs.some(l => l.code === 'mk.fired'));
  await assert.rejects(() => s.removePlayers([]), /Select at least one/);
});

test('a sale answered "being processed" right after the cancel is tried again (2026-11-17)', async () => {
  const game = fakeGame([ticket('e1', 'EXPIRED', { price: 40 })], { busyOnce: ['p-e1'] });
  const { s, logs } = service(game);
  await s.loadRelist(['a1']);
  const snap = await s.relistPlayers([{ ticketId: 'e1', price: 40, currency: 'APK' }]);
  assert.equal(game.calls.filter(c => c.event === 'market:sellPlayer').length, 2);
  assert.equal(snap.relist.report.listed, 1);
  assert.ok(!logs.some(l => l.code === 'mk.relistSellFailed'));
});

test('scan: an account that never answers is given up after the time limit (with its step); the others finish and the job ends', async () => {
  const game = fakeGame([ticket('l1', 'LISTED')]);
  const logs = [];
  const accs = [{ id: 'a1', name: 'Trophy' }, { id: 'a2', name: 'Stuck' }];
  const s = new MarketService({
    store: { getAccounts: () => accs }, activity: { add: e => logs.push(e) }, onChanged: () => {},
    // a2's sign-in never comes back
    sessions: { get: async a => (a.id === 'a2' ? new Promise(() => {}) : { userId: USER, cookieHeader: 'session=x' }) },
    createSocket: game.createSocket, minRetryMs: 0, writeTimeoutMs: 80, checkCooldown: false, accountTimeoutMs: 300
  });
  const t0 = Date.now();
  await s.scan(['a1', 'a2']);
  assert.ok(Date.now() - t0 < 3000, 'the job did not hang');
  const failed = logs.find(l => l.code === 'mk.failed' && l.accountName === 'Stuck');
  assert.ok(failed && /step: login/.test(failed.message), failed?.message);
  assert.ok(logs.some(l => l.code === 'mk.scanned' && l.accountName === 'Trophy'));
  const done = logs.find(l => l.code === 'mk.jobDone');
  assert.equal(done.params.done, 1);
  assert.equal(done.params.failed, 1);
  assert.equal(s.snapshot().busy, false, 'the next scan can start');
});

// 2026-12-03 (user: "Pazar tarama yaparken yavaş"): reads need no sign-in, so a scan of many accounts
// shares a few anonymous sockets (one request in flight each) instead of one signed-in, registered
// socket per account; a claim signs in only the accounts that have something sold.
function multiGame(byUser) {
  const calls = []; let sockets = 0; let maxInFlight = 0;
  const createSocket = (url, options) => {
    sockets++;
    const s = new EventEmitter();
    s.cookie = options?.extraHeaders?.Cookie || null;
    s.close = () => { s.closed = true; };
    s.off = s.removeListener;
    s.connected = true;
    let inFlight = 0;
    const emit = EventEmitter.prototype.emit.bind(s);
    s.timeout = () => ({ emit: (event, p, cb) => setTimeout(() => cb(null, { success: true }), 1) });
    s.emit = (event, payload) => {
      calls.push({ event, payload, cookie: s.cookie });
      if (event === 'register') { s.user = payload.userId; setTimeout(() => emit('registrationSuccess'), 1); return true; }
      if (event === 'market:getMyPlayerListings') {
        inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
        const all = byUser[payload.userId] || []; const start = (payload.page - 1) * 8;
        setTimeout(() => { inFlight--; if (!s.closed) emit('market:myPlayerListingsData', { tickets: all.slice(start, start + 8), total: all.length }); }, 2);
        return true;
      }
      if (event === 'market:settleTicket') {
        if (!s.user) { setTimeout(() => emit('market:settleResult', { success: false, message: 'Authentication required' }), 1); return true; }
        const list = byUser[s.user]; const t = list.find(x => x.id === payload.ticketId); list.splice(list.indexOf(t), 1);
        setTimeout(() => emit('market:settleResult', { success: true, paymentMode: t.paymentMode, payout: 10, fee: 1 }), 1);
        return true;
      }
      if (event === 'getUserBasicInfo') { setTimeout(() => emit('userBasicInfo', { success: true, autoPKTickets: 5, ticket: 1, funds: 9, level: 30 }), 1); return true; }
      return true;
    };
    setTimeout(() => emit('connect'), 1);
    return s;
  };
  return { createSocket, calls, sockets: () => sockets, maxInFlight: () => maxInFlight };
}

test('scan of many accounts: anonymous reads on a few sockets, no sign-in, no register, results per account', async () => {
  const byUser = {};
  const accs = Array.from({ length: 60 }, (_, i) => ({ id: `a${i}`, name: `Acc${i}` }));
  accs.forEach((a, i) => { byUser[`u${i}`] = Array.from({ length: i % 20 }, (_, k) => ticket(`${a.id}-t${k}`, k % 5 === 0 ? 'SOLD' : (k % 3 ? 'LISTED' : 'EXPIRED'))); });
  const game = multiGame(byUser);
  let signIns = 0;
  const profile = { accounts: Object.fromEntries(accs.map((a, i) => [a.id, { userId: `u${i}` }])) };
  const s = new MarketService({
    store: { getAccounts: () => accs, getAccountProfile: () => profile }, activity: { add: () => {} }, onChanged: () => {},
    sessions: { get: async () => { signIns++; return { userId: 'x', cookieHeader: 'c' }; } },
    createSocket: game.createSocket, checkCooldown: false, readSockets: 4
  });
  const snap = await s.scan(accs.map(a => a.id));
  assert.equal(signIns, 0, 'no sign-in for a read');
  assert.equal(game.sockets(), 4, 'only the read sockets were opened');
  assert.ok(game.calls.every(c => c.event !== 'register' && !c.cookie), 'anonymous, never registered');
  assert.ok(game.maxInFlight() <= 4, 'one request in flight per socket');
  accs.forEach((a, i) => {
    const total = i % 20;
    assert.equal(snap.accounts[a.id].counts.total, total, a.name);
    assert.equal(snap.accounts[a.id].sold.every(r => r.ticketId.startsWith(`${a.id}-`)), true, 'rows belong to their own account');
  });
  const relistRows = Object.values(snap.relist.rows);
  assert.equal(relistRows.length, Object.values(byUser).flat().filter(t => t.status !== 'SOLD').length);
  assert.ok(relistRows.every(r => r.ticketId.startsWith(`${r.accountId}-`)));
});

test('claim signs in and registers only the accounts that have a sold listing', async () => {
  const byUser = { u0: [ticket('s1', 'SOLD'), ticket('l1', 'LISTED')], u1: [ticket('l2', 'LISTED')], u2: [] };
  const accs = [0, 1, 2].map(i => ({ id: `a${i}`, name: `Acc${i}` }));
  const game = multiGame(byUser);
  const signedIn = [];
  const profile = { accounts: { a0: { userId: 'u0' }, a1: { userId: 'u1' }, a2: { userId: 'u2' } } };
  const s = new MarketService({
    store: { getAccounts: () => accs, getAccountProfile: () => profile }, activity: { add: () => {} }, onChanged: () => {},
    sessions: { get: async a => { signedIn.push(a.id); return { userId: profile.accounts[a.id].userId, cookieHeader: `c-${a.id}` }; } },
    createSocket: game.createSocket, checkCooldown: false, writeTimeoutMs: 200
  });
  const snap = await s.claim(accs.map(a => a.id));
  assert.deepEqual(signedIn, ['a0']);
  assert.deepEqual(game.calls.filter(c => c.event === 'register').map(c => c.payload.userId), ['u0']);
  assert.equal(snap.accounts.a0.lastClaim.claimed, 1);
  assert.equal(snap.accounts.a0.counts.sold, 0);
  assert.equal(snap.accounts.a1.lastClaim.claimed, 0);
  assert.equal(snap.accounts.a1.lastClaim.balance.apk, 5, 'balance still read for an account with nothing sold');
});

// user 2026-12-11: one account at a time per player made 25 accounts listing the same player wait for
// each other. Every account works at once; each starts its list at another place; a "being
// processed" answer is tried again after a short random wait.
test('relist: every account at the same time, lists start at different players, "being processed" is retried', async () => {
  const accounts = ['a1', 'a2', 'a3', 'a4'].map(id => ({ id, name: id }));
  const s = new MarketService({ store: { getAccounts: () => accounts }, activity: { add: () => {} }, onChanged: () => {}, sessions: { get: async () => ({ userId: USER }) }, createSocket: () => null, checkCooldown: false });
  for (const a of accounts) for (const n of ['Jokic', 'Other ' + a.id]) {
    const id = a.id + n;
    s.relist.rows[id] = { ticketId: id, accountId: a.id, name: n, playerId: 'p-' + n };
  }
  // the game: one operation per player at a time, 40 ms each
  const busy = new Set(); let running = 0; let most = 0; const first = []; let refused = 0;
  const op = async name => {
    if (busy.has(name)) { refused++; return { success: false, message: 'Item is currently being processed by another operation.' }; }
    busy.add(name); running++; most = Math.max(most, running);
    await new Promise(r => setTimeout(r, 40));
    busy.delete(name); running--;
    return { success: true, playerId: 'p-' + name };
  };
  s._connect = async () => ({ userId: USER, socket: {} });
  s._write = async (conn, event, payload) => op(event === 'market:cancelPlayerListing' ? payload.ticketId.replace(/^a\d/, '') : payload.playerId.replace(/^p-/, ''));
  const orig = s._relistOne.bind(s);
  s._relistOne = async (account, conn, item, signal) => { if (!first.some(f => f.startsWith(account.id))) first.push(account.id + ':' + item.row.name); return orig(account, conn, item, signal); };
  s._scanListings = async () => {};
  const t0 = Date.now();
  const snap = await s.relistPlayers(Object.keys(s.relist.rows).map(ticketId => ({ ticketId, price: 20, currency: 'APK' })));
  assert.equal(snap.relist.report.listed, 8, JSON.stringify(snap.relist.report));
  assert.equal(first.length, 4);
  assert.equal(first.filter(f => f.endsWith('Jokic')).length, 2, 'half the accounts start with their other player');
  assert.ok(most >= 3, 'several accounts work at the same moment');
  assert.ok(Date.now() - t0 < 8000);
});
