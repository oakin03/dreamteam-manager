// Pazar · move picked listings to an account (user 2026-12-17)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ListingMove } = require('../src/main/services/listing-move.cjs');

function acc(userId, { roster = [], funds = 10000, cancel = () => ({ success: true }) } = {}) {
  const calls = [];
  return {
    userId, calls, rosterIds: [...roster],
    conn: { call: async (event, p) => { calls.push([event, p]); return event === 'market:cancelPlayerListing' ? cancel(p) : { success: true }; } },
    async roster() { return { players: { starters: this.rosterIds.map(id => ({ id })), bench: [] } }; },
    async funds() { return funds; },
    async sell(playerId, price, currency) { calls.push(['sell', playerId, price, currency]); this.rosterIds = this.rosterIds.filter(x => x !== playerId); return { success: true }; },
    close() {}
  };
}
function setup() {
  const logs = [];
  const lm = new ListingMove({ store: { getAccounts: () => [{ id: 'S', name: 'Seller' }, { id: 'T', name: 'Target' }] }, activity: { add: e => logs.push(e) }, sessions: null, createSocket: null, rowsOf: () => [] });
  lm.run = { targetId: 'T', target: 'Target', items: [] };
  return { lm, logs };
}
const item = () => ({ ticketId: 't1', playerId: 'p1', name: 'Jokic', sourceId: 'S', source: 'Seller', price: 700, currency: 'TIX', salary: 2350, status: 'queued', error: null });

test('listing move: taken back, traded, listed on the target at the same price and currency', async () => {
  const { lm } = setup();
  const src = acc('uS', { roster: ['a', 'b', 'c', 'd', 'e', 'f'] }), tgt = acc('uT', { roster: ['x', 'y', 'z', 'w', 'v'] });
  lm._trade = async () => { tgt.rosterIds.push('p1'); return { ok: true }; };
  const it = item();
  await lm._one(it, src, tgt);
  assert.equal(it.status, 'moved');
  assert.deepEqual(src.calls.map(c => c[0]), ['market:cancelPlayerListing']);
  assert.deepEqual(tgt.calls.filter(c => c[0] === 'sell')[0], ['sell', 'p1', 700, 'TIX']);
});

test('listing move: a failed trade lists the player again on the seller at the old price; a full target leaves it on the market', async () => {
  const { lm } = setup();
  const src = acc('uS'), tgt = acc('uT');
  lm._trade = async () => ({ ok: false, message: 'No joinedRoomData from the game.' });
  const it = item();
  await lm._one(it, src, tgt);
  assert.equal(it.status, 'restored');
  assert.deepEqual(src.calls.filter(c => c[0] === 'sell')[0], ['sell', 'p1', 700, 'TIX']);
  assert.ok(!tgt.calls.some(c => c[0] === 'sell'));
  const full = acc('uT2', { roster: Array.from({ length: 11 }, (_, i) => 'r' + i) });
  const it2 = item();
  let traded = false;
  lm._trade = async () => { traded = true; return { ok: true }; };
  await lm._one(it2, acc('uS2'), full);
  assert.equal(traded, false);
  assert.equal(it2.status, 'failed');
  assert.match(it2.error, /roster is full/);
});

test('listing move: a listing that cannot be taken back is left alone; not enough TK on the target → not taken off the market', async () => {
  const { lm } = setup();
  const src = acc('uS', { cancel: () => ({ success: false, message: 'Listing not found' }) });
  const it = item();
  lm._trade = async () => ({ ok: true });
  await lm._one(it, src, acc('uT'));
  assert.equal(it.status, 'failed');
  assert.ok(!src.calls.some(c => c[0] === 'sell'), 'nothing to list again');
  const poor = acc('uT', { funds: 100 });
  const it2 = item();
  const src2 = acc('uS');
  await lm._one(it2, src2, poor);
  assert.equal(it2.status, 'failed');
  assert.match(it2.error, /TK/);
  assert.ok(!src2.calls.some(c => c[0] === 'market:cancelPlayerListing'), 'left on the market');
});

test('listing move by hand: the seller opens a room; somebody else joins → opened again; the target joins → given, the user lists', async () => {
  const { lm } = setup();
  lm.store.getAccountProfile = () => ({ accounts: { T: { userId: 'uT' } } });
  lm.run = { targetId: 'T', target: 'Target', mode: 'manual', room: null, items: [] };
  const { EventEmitter } = require('node:events');
  const socket = new EventEmitter();
  let rooms = 0;
  const guests = ['uX', 'uT'];
  const src = acc('uS', { roster: ['a', 'b', 'c', 'd', 'e'] });
  src.rosterIds.push('p1');
  src.account = { id: 'S' };
  src.socket = socket;
  src.conn.ack = async (event, p) => (event === 'getTeamOptimized' && p.userId === 'uT' ? { players: { starters: [{ id: 'x' }], bench: [] } } : {});
  src.createRoom = async () => `room${++rooms}`;
  src.expect = async (event, match) => { const d = { roomId: `room${rooms}`, guestId: guests.shift(), hostPlayers: [{ id: 'p1' }] }; return match(d) ? d : null; };
  const given = [];
  src.select = (roomId, sel) => given.push(sel.map(p => p.id));
  src.accept = () => { src.rosterIds = src.rosterIds.filter(x => x !== 'p1'); };
  src.cancelRoom = () => {};
  const it = item();
  await lm._manual([it], src);
  assert.equal(it.status, 'given', it.error);
  assert.equal(rooms, 2, 'the wrong guest made it open a new room');
  assert.deepEqual(given, [['p1']]);
  assert.ok(!src.calls.some(c => c[0] === 'sell'), 'the user lists it, not the app');
});

test('listing move "Karta çevir": taken back, traded, the target makes the card (a "please wait" is waited out); a refused Make stays on the target', async () => {
  const { lm, logs } = setup();
  lm.run.mode = 'cards';
  const src = acc('uS'), tgt = acc('uT');
  let makes = 0;
  tgt.makeCards = async ids => { tgt.calls.push(['make', ids]); makes++; return makes === 1 ? { success: false, message: 'Please wait 0 seconds' } : { success: true }; };
  lm._trade = async () => { tgt.rosterIds.push('p1'); return { ok: true }; };
  const it = item();
  await lm._one(it, src, tgt);
  assert.equal(it.status, 'carded');
  assert.equal(makes, 2);
  assert.ok(!tgt.calls.some(c => c[0] === 'sell'), 'not listed');
  assert.ok(logs.some(l => l.code === 'lm.carded'));
  const tgt2 = acc('uT2');
  tgt2.makeCards = async () => ({ success: false, message: 'refused' });
  lm._trade = async () => ({ ok: true });
  const it2 = item();
  await lm._one(it2, acc('uS2'), tgt2);
  assert.equal(it2.status, 'failed');
  assert.match(it2.error, /target's roster/);
});

test('listing move: different players of one seller go in one trade (5 at most); the same player again waits for the next trade', () => {
  const { lm } = setup();
  const mk = (t, p) => ({ ...item(), ticketId: t, playerId: p });
  const b = lm._batches([mk('1', 'a'), mk('2', 'b'), mk('3', 'a'), mk('4', 'c'), mk('5', 'd'), mk('6', 'e'), mk('7', 'f'), mk('8', 'a')]);
  assert.deepEqual(b.map(x => x.map(i => i.ticketId)), [['1', '2', '4', '5', '6'], ['3', '7'], ['8']]);
});

test('listing move: a batch is one trade and one Make for all its players', async () => {
  const { lm } = setup();
  lm.run.mode = 'cards';
  const src = acc('uS'), tgt = acc('uT', { roster: ['x'] });
  const trades = [];
  lm._trade = async (s, t, ids) => { trades.push(ids); tgt.rosterIds.push(...ids); return { ok: true }; };
  const made = [];
  tgt.makeCards = async ids => { made.push(ids); return { success: true }; };
  const list = ['p1', 'p2', 'p3'].map((p, i) => ({ ...item(), ticketId: 't' + i, playerId: p, salary: 100 }));
  await lm._batch(list, src, tgt);
  assert.deepEqual(trades, [['p1', 'p2', 'p3']]);
  assert.deepEqual(made, [['p1', 'p2', 'p3']]);
  assert.ok(list.every(i => i.status === 'carded'));
});

test('listing move: "Please wait N seconds" when taking a listing back is waited out (live 2026-12-20)', async () => {
  const { lm } = setup();
  let n = 0;
  const src = acc('uS', { cancel: () => (++n === 1 ? { success: false, message: 'Please wait 0 seconds before trying again.' } : { success: true }) });
  const tgt = acc('uT');
  lm._trade = async () => { tgt.rosterIds.push('p1'); return { ok: true }; };
  const it = item();
  await lm._one(it, src, tgt);
  assert.equal(it.status, 'moved');
  assert.equal(src.calls.filter(c => c[0] === 'market:cancelPlayerListing').length, 2);
  // anything else is not retried
  let m = 0;
  const src2 = acc('uS', { cancel: () => { m++; return { success: false, message: 'Listing not found' }; } });
  const it2 = item();
  await lm._one(it2, src2, acc('uT'));
  assert.equal(it2.status, 'failed');
  assert.equal(m, 1);
});

test('listing move: "continue the rest" takes exactly the same listings (seller, player, salary); a player no longer listed is skipped', async () => {
  const { lm, logs } = setup();
  lm.run = null;
  const it = (t, p, salary, status) => ({ ...item(), ticketId: t, playerId: p, salary, status });
  lm.lastReport = { targetId: 'T', target: 'Target', mode: 'cards', items: [it('t1', 'p1', 2350, 'carded'), it('t2', 'p2', 1000, 'stopped'), it('t3', 'p3', 1200, 'failed'), it('t4', 'p4', 900, 'restored'), it('t5', 'p5', 800, 'failed')] };
  const row = (ticketId, playerId, salary, extra = {}) => ({ ticketId, playerId, accountId: 'S', base: salary, salary, price: 700, currency: 'TIX', status: 'LISTED', ...extra });
  const market = [row('t2', 'p2', 1000), row('t3', 'p3', 1200), row('n4', 'p4', 950), row('n4b', 'p4', 900), row('x5', 'p5', 800, { accountId: 'Other' })];
  lm.rowsOf = ids => market.filter(r => ids.includes(r.ticketId));
  lm.allRows = () => market;
  let started = null;
  lm.start = async a => { started = a; return {}; };
  assert.equal(lm._left().length, 4);
  await lm.retry();
  assert.deepEqual(started, { ticketIds: ['t2', 't3', 'n4b'], targetId: 'T', mode: 'cards' });
  assert.ok(logs.some(l => l.code === 'lm.retry' && l.params.gone === 1));
});

test('listing move: pause holds the run between trades, continue lets it go on', async () => {
  const { lm } = setup();
  lm.controller = new AbortController();
  lm.pause();
  let through = false;
  const held = lm._hold(lm.controller.signal).then(() => { through = true; });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(through, false);
  assert.equal(lm.snapshot().paused, true);
  lm.resume();
  await held;
  assert.equal(through, true);
});

test('listing move: a batch that lost the target connection goes back in the queue and is tried again on a new connection', async () => {
  const { lm } = setup();
  lm.store.getAccountProfile = () => ({ accounts: {} });
  lm.pauseAccounts = null;
  const deadT = { userId: 'uT', conn: { closed: true }, close() {} };
  const conns = [];
  lm._conn = async id => { const c = id === 'T' && !conns.some(x => x === 'T') ? deadT : { userId: 'u' + id, conn: { closed: false }, close() {} }; conns.push(id); return c; };
  let n = 0;
  lm._batch = async list => { n++; if (n === 1) { list.forEach(i => { i.status = 'failed'; i.error = 'No reply to getTeamOptimized.'; }); return; } list.forEach(i => { i.status = 'carded'; i.error = null; }); };
  lm.run = { targetId: 'T', target: 'Target', mode: 'cards', items: [item()] };
  lm.controller = new AbortController();
  await lm._go(lm.controller.signal);
  assert.equal(n, 2);
  assert.equal(lm.lastReport.items[0].status, 'carded');
});
