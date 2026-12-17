const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PkGate, UNLIMITED } = require('../src/main/services/pk-gate.cjs');

function make({ roles, settings = {}, now = () => Date.parse('2026-12-14T06:00:00Z') }) {
  let s = { ...settings };
  const store = { getSettings: () => s, saveSettings: next => { s = next; } };
  const ids = Object.keys(roles);
  const gate = new PkGate({ store, roleOf: id => roles[id], accounts: () => ids.map(id => ({ id })), now });
  return { gate, store, settings: () => s };
}
const tick = () => new Promise(r => setImmediate(r));

test('defaults: Main / 2. Main / Side unlimited while they fit, customers 0, other roles 5', () => {
  const roles = { m: 'main', m2: 'main2', s1: 'side', s2: 'side', s3: 'side', c: 'customer', d: 'dummy' };
  const { gate } = make({ roles, settings: { autoPlayPk: { slots: 4 } } });
  const c = gate.counts();
  assert.equal(c.m, UNLIMITED); assert.equal(c.m2, UNLIMITED);
  assert.equal(c.s1, UNLIMITED); assert.equal(c.s2, UNLIMITED);
  assert.equal(c.s3, 5, 'no place left: the next Side gets 5');
  assert.equal(c.c, 0); assert.equal(c.d, 5);
});

test('at most `slots` accounts can be unlimited; slots are 1..20', () => {
  const { gate } = make({ roles: { a: 'dummy', b: 'dummy', c: 'dummy' }, settings: { autoPlayPk: { slots: 2 } } });
  gate.setCounts(['a', 'b'], -1);
  assert.throws(() => gate.setCounts(['c'], -1), e => e.code === 'tooManyUnlimited');
  assert.throws(() => gate.setConfig({ slots: 1 }), e => e.code === 'slotsBelowUnlimited');
  gate.setConfig({ slots: 50 });
  assert.equal(gate.config().slots, 20);
});

test('places: unlimited first, then one counted account plays all its matches before the next', async () => {
  const roles = { u: 'main', d1: 'dummy', d2: 'dummy' };
  const { gate } = make({ roles, settings: { autoPlayPk: { slots: 2, counts: { u: -1, d1: 2, d2: 2 } } } });
  const got = [];
  const waits = {};
  for (const id of ['d2', 'd1', 'u']) gate.acquire(id, { onWait: w => { waits[id] = w; } }).then(() => got.push(id));
  await tick();
  assert.deepEqual(got.sort(), ['d1', 'u'], 'unlimited + the first Dummy in account order');
  assert.equal(waits.d2.state, 'queue');
  gate.addPlayed('d1');
  assert.equal(gate.addPlayed('d1'), 0, 'd1 played its 2');
  gate.release('d1');
  await tick();
  assert.ok(got.includes('d2'), 'the place goes to the next Dummy');
  // a played-out account waits without a place
  let d1Again = false;
  gate.acquire('d1', { onWait: w => { waits.d1 = w; } }).then(() => { d1Again = true; });
  gate.release('d2');
  await tick();
  assert.equal(d1Again, false);
  assert.equal(waits.d1.state, 'done');
  gate.setCounts(['d1'], 3); // raised: it plays on
  await tick();
  assert.equal(d1Again, true);
});

test('role order and "counted first" when every place is unlimited', async () => {
  const roles = { a: 'dummy', b: 'spender', u: 'main' };
  const { gate } = make({ roles, settings: { autoPlayPk: { slots: 1, counts: { u: -1, a: 5, b: 5 }, roleOrder: ['spender', 'dummy'], fullMode: 'countFirst' } } });
  const got = [];
  for (const id of ['u', 'a', 'b']) gate.acquire(id).then(() => got.push(id));
  await tick();
  assert.deepEqual(got, ['b'], 'counted first, Harcayıcı before Dummy');
});

test('the daily count starts again at the game\'s reset (midnight Manila) and survives a restart', () => {
  let t = Date.parse('2026-12-14T15:00:00Z'); // 23:00 Manila
  const roles = { d: 'dummy' };
  const { gate, settings } = make({ roles, now: () => t });
  gate.addPlayed('d'); gate.addPlayed('d');
  gate.flush();
  const again = new PkGate({ store: { getSettings: settings, saveSettings() {} }, roleOf: () => 'dummy', accounts: () => [{ id: 'd' }], now: () => t });
  assert.equal(again.playedOf('d'), 2, 'a stop and start does not reset it');
  t = Date.parse('2026-12-14T16:01:00Z'); // 00:01 Manila
  assert.equal(again.playedOf('d'), 0);
  assert.equal(again.remaining('d'), 5);
});

test('a stopped account leaves the line', async () => {
  const { gate } = make({ roles: { a: 'dummy', b: 'dummy' }, settings: { autoPlayPk: { slots: 1 } } });
  const ac = new AbortController();
  await gate.acquire('a');
  const p = gate.acquire('b', { signal: ac.signal });
  ac.abort();
  await assert.rejects(p, e => e.name === 'AbortError');
  assert.deepEqual(gate.snapshot().waiting, []);
});

test('21 accounts at once: 20 get a place, the 21st waits until one of them ends its turn', async () => {
  const roles = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`a${i + 1}`, 'dummy']));
  const { gate } = make({ roles });
  const got = [];
  const waits = {};
  for (const id of Object.keys(roles)) gate.acquire(id, { onWait: w => { waits[id] = w; } }).then(() => got.push(id));
  await tick();
  assert.equal(got.length, 20);
  assert.equal(got.includes('a21'), false);
  assert.deepEqual(waits.a21, { state: 'queue', pos: 1 });
  for (let i = 0; i < 5; i++) gate.addPlayed('a1');
  gate.release('a1');
  await tick();
  assert.equal(got.length, 21);
  assert.equal(got[20], 'a21', 'the 21st plays once the first has played its 5');
});

test('places turned off: every started account plays, the daily counts still apply', async () => {
  const roles = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`a${i + 1}`, 'dummy']));
  const { gate } = make({ roles, settings: { autoPlayPk: { enabled: false, counts: { a25: 0 } } } });
  const got = [];
  for (const id of Object.keys(roles)) gate.acquire(id).then(() => got.push(id));
  await tick();
  assert.equal(got.length, 24, 'all but the one with 0 matches');
});

test('an unlimited account still in its daily routine keeps a place; a counted one that came first waits', async () => {
  const { gate } = make({ roles: { u: 'main', d: 'dummy' }, settings: { autoPlayPk: { slots: 1, counts: { u: -1, d: 5 } } } });
  gate.join('u'); gate.join('d');
  let dGot = false, uGot = false;
  gate.acquire('d').then(() => { dGot = true; });
  await tick();
  assert.equal(dGot, false, 'the place is kept for the unlimited account');
  gate.acquire('u').then(() => { uGot = true; });
  await tick();
  assert.equal(uGot, true);
  // the unlimited account hits the daily PK limit: the counted one plays meanwhile
  gate.release('u'); gate.setAway('u', true);
  await tick();
  assert.equal(dGot, true);
});

test('a Friendly / Group Match refused for the IP limit waits for a place, then runs', async () => {
  const { gate } = make({ roles: { a: 'dummy', b: 'dummy' }, settings: { autoPlayPk: { slots: 1 } } });
  await gate.acquire('a');
  let ran = 0;
  const p = gate.withPlace('b', async () => { ran++; return 'ok'; });
  await tick();
  assert.equal(ran, 0, 'no place free');
  assert.equal(await gate.withPlace('a', async () => 'own'), 'own', 'an account holding a place uses it');
  gate.release('a');
  assert.equal(await p, 'ok');
  assert.equal(gate.snapshot().holders.length, 0, 'the place is given back');
});

test('Quick Play daily PK limit: wakes at 19:10:30 TR, retries every 5 min in the first hour of the day', () => {
  const { _limitRetryAt: at } = require('../default-tasks/task1-quick-play/index.cjs');
  const t = s => Date.parse(s);
  assert.equal(at(t('2026-12-13T15:00:00Z')), t('2026-12-13T16:10:30Z'), 'before the reset: 19:10:30 TR');
  assert.equal(at(t('2026-12-13T16:00:40Z')), t('2026-12-13T16:05:40Z'), 'still refused right after midnight: 5 min, not a whole day');
  assert.equal(at(t('2026-12-13T16:59:00Z')), t('2026-12-13T17:04:00Z'));
  assert.equal(at(t('2026-12-13T17:30:00Z')), t('2026-12-14T16:10:30Z'), 'limit reached during the day: next reset');
});

// 1145 accounts in line (user 2026-12-14 "uygulama yanıt vermiyor"): a place given back must not
// stall the main process (it ran counts() with a role search per account for every waiting account)
test('a release with ~1150 accounts in line stays fast', async () => {
  const list = Array.from({ length: 1150 }, (_, i) => ({ id: 'a' + i, role: i < 20 ? 'side' : 'dummy' }));
  let s = { autoPlayPk: { slots: 20 } };
  const store = { getSettings: () => s, saveSettings: next => { s = next; } };
  const gate = new PkGate({ store, roleOf: id => list.find(a => a.id === id).role, accounts: () => list });
  const all = list.map(a => gate.acquire(a.id));
  await tick();
  const t = Date.now();
  for (let i = 0; i < 20; i++) { gate.release('a' + i); await tick(); }
  assert.ok(Date.now() - t < 1500, `20 releases took ${Date.now() - t} ms`);
  assert.equal(gate.holders.size, 20);
  void all;
});

test('IP routes: every route has its own unlimited limit; defaults fill each route', () => {
  let s = { autoPlayPk: { slots: 2 } };
  const route = { s1: 'p1', s2: 'p1', s3: 'p1' };
  const gate = new PkGate({ store: { getSettings: () => s, saveSettings: n => { s = n; } }, roleOf: () => 'side', accounts: () => ['h1', 'h2', 'h3', 's1', 's2', 's3'].map(id => ({ id })), routeOf: id => route[id] || null });
  const c = gate.counts();
  assert.deepEqual(['h1', 'h2', 'h3'].map(id => c[id]), [UNLIMITED, UNLIMITED, 5], 'home: 2 unlimited');
  assert.deepEqual(['s1', 's2', 's3'].map(id => c[id]), [UNLIMITED, UNLIMITED, 5], 'the server: 2 more');
  assert.throws(() => gate.setCounts(['s3'], -1), e => e.code === 'tooManyUnlimited');
  gate.setCounts(['h1'], 3);
  gate.setCounts(['h3'], -1); // home has room again
  const snap = gate.snapshot();
  assert.equal(snap.routes.home.unlimited, 2);
  assert.equal(snap.routes.p1.unlimited, 2);
  assert.equal(snap.routeOf.s1, 'p1');
});

test('closer ("son sonsuz"): its count becomes 5, plays it in line, then goes on while nobody of its route waits', async () => {
  let s = { autoPlayPk: { slots: 1, counts: { a: 1, b: 1, c: 1 } } };
  const gate = new PkGate({ store: { getSettings: () => s, saveSettings: n => { s = n; } }, roleOf: () => 'dummy', accounts: () => ['a', 'b', 'c'].map(id => ({ id })) });
  gate.setCloser('home', 'c');
  assert.equal(gate.counts().c, 5);
  assert.throws(() => gate.setCloser('p9', 'c'), /does not go out/);
  for (let i = 0; i < 5; i++) gate.addPlayed('c');
  const got = [];
  const tick = () => new Promise(r => setImmediate(r));
  gate.acquire('c').then(() => got.push('c'));
  await tick(); await tick();
  assert.deepEqual(got, ['c'], 'its own 5 played and nobody waits: it plays on');
  assert.equal(gate.remaining('c'), 1);
  gate.acquire('a').then(() => got.push('a'));
  await tick(); await tick();
  assert.equal(gate.remaining('c'), 0, 'a waits with a match left: c gives the place back after its match');
  gate.release('c');
  await tick(); await tick();
  assert.deepEqual(got, ['c', 'a']);
  gate.addPlayed('a'); gate.release('a');
  gate.acquire('c').then(() => got.push('c2'));
  await tick(); await tick();
  assert.deepEqual(got, ['c', 'a', 'c2'], 'nobody else waits: c plays on again');
  gate.setCloser('home', null);
  assert.equal(gate.remaining('c'), 0, 'not the closer any more: done for the day');
});
