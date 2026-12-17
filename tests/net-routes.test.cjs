// IP routes (user 2026-12-17): chosen accounts go out through other IPs; every IP has its own PK places
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { NetRoutes, prepareScript } = require('../src/main/services/net-routes.cjs');
const { PkGate } = require('../src/main/services/pk-gate.cjs');
const { GameSocket } = require('../src/main/services/game-socket.cjs');

function store(proxies) {
  let s = { netRoutes: { proxies } };
  return {
    getSettings: () => s, saveSettings: n => { s = n; },
    getAccountProfile: () => ({ accounts: { a1: { userId: 'u1' }, a2: { userId: 'u2' }, a3: { userId: 'u3' } } })
  };
}
const fakeSpawn = () => { const c = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = () => {}; return c; };

test('routes: an account goes out through its server; others use the home IP; a disabled server routes nothing', () => {
  const r = new NetRoutes({ store: store([{ id: 'p1', name: 'Oracle 1', host: '1.2.3.4', user: 'opc', keyPath: 'k', enabled: true, accountIds: ['a1'] }, { id: 'p2', host: '5.6.7.8', enabled: false, accountIds: ['a2'] }]), spawnImpl: fakeSpawn });
  assert.equal(r.routeOf('a1'), 'p1');
  assert.equal(r.routeOf('a2'), null);
  assert.equal(r.routeOf('a3'), null);
  assert.equal(r.routeOfUser('u1'), 'p1');
  const agent = r.agentForUser('u1');
  assert.ok(agent && /127\.0\.0\.1:\d+/.test(String(agent.proxy?.href || agent.proxy)), 'a proxy agent on a local port');
  assert.equal(r.agentForUser('u3'), null);
  assert.equal(typeof r.fetchFor('a1'), 'function');
  assert.equal(r.fetchFor('a3'), null);
  assert.deepEqual(Object.keys(r.browserProxy('a1')), ['server']);
  r.stop();
});

test('routes: saving keeps an account on one server only', () => {
  const r = new NetRoutes({ store: store([]), spawnImpl: fakeSpawn, now: () => 1 });
  const snap = r.save([{ id: 'p1', host: '1.1.1.1', keyPath: '', accountIds: ['a1', 'a2'] }, { id: 'p2', host: '2.2.2.2', keyPath: '', accountIds: ['a2', 'a3'] }, { id: 'p3', host: '' }]);
  assert.deepEqual(snap.proxies.map(p => [p.id, p.accountIds]), [['p1', ['a1', 'a2']], ['p2', ['a3']]]);
  assert.match(prepareScript('opc'), /dtproxy\.service[\s\S]*127\.0\.0\.1/);
  r.stop();
});

test('PK places: every IP route has its own places', async () => {
  let s = { autoPlayPk: { slots: 2, counts: { h1: -1, h2: -1, h3: -1, o1: -1, o2: -1 } } };
  const route = { o1: 'p1', o2: 'p1' };
  const gate = new PkGate({ store: { getSettings: () => s, saveSettings: n => { s = n; } }, roleOf: () => 'side', accounts: () => ['h1', 'h2', 'h3', 'o1', 'o2'].map(id => ({ id })), routeOf: id => route[id] || null });
  const got = [];
  for (const id of ['h1', 'h2', 'h3', 'o1', 'o2']) gate.acquire(id).then(() => got.push(id));
  await new Promise(r => setImmediate(r)); await new Promise(r => setImmediate(r));
  assert.deepEqual(got.sort(), ['h1', 'h2', 'o1', 'o2'], 'home has 2 places, the server 2 more; h3 waits');
  gate.release('o1');
  await new Promise(r => setImmediate(r));
  assert.ok(!got.includes('h3'), "a server's free place is not the home IP's");
  gate.release('h1');
  await new Promise(r => setImmediate(r));
  assert.ok(got.includes('h3'));
});

test('game sockets: a signed-in socket of a routed user gets its agent, an anonymous one does not', async () => {
  const seen = [];
  const createSocket = (url, options) => { seen.push(options); const s = new EventEmitter(); s.connected = true; s.close = () => {}; s.disconnect = () => {}; s.off = s.removeListener; setTimeout(() => s.emit('connect'), 1); return s; };
  const agent = { tag: 'proxy' };
  GameSocket.routeAgent = uid => (uid === 'u1' ? agent : null);
  try {
    const a = await GameSocket.open({ createSocket, cookie: 'c=1', userId: 'u1' });
    const b = await GameSocket.open({ createSocket });
    const c = await GameSocket.open({ createSocket, cookie: 'c=2', userId: 'u2' });
    a.close(); b.close(); c.close();
    assert.equal(seen[0].agent, agent);
    assert.equal(seen[1].agent, undefined);
    assert.equal(seen[2].agent, undefined);
  } finally { GameSocket.routeAgent = null; }
});

test('every signed-in socket made anywhere (Auto Play Quick Play task too) takes its account route', () => {
  const sio = require('../src/main/services/sio.cjs');
  const { noteSession } = require('../src/main/services/game-socket.cjs');
  const agent = { tag: 'route-p1' };
  sio.setRouter(uid => (uid === 'u1' ? agent : null));
  try {
    noteSession('session=routed', 'u1');
    noteSession('session=home', 'u2');
    const a = sio.io('https://example.invalid', { autoConnect: false, extraHeaders: { Cookie: 'session=routed' } });
    const b = sio.io('https://example.invalid', { autoConnect: false, extraHeaders: { Cookie: 'session=home' } });
    const c = sio.io('https://example.invalid', { autoConnect: false });
    assert.equal(a.io.opts.agent, agent);
    assert.ok(!b.io.opts.agent);
    assert.ok(!c.io.opts.agent);
    a.close(); b.close(); c.close();
  } finally { sio.setRouter(null); }
});

test('routes: a server has several tunnels; an account keeps its lane, uses an open one when its own is down, one sign-in Chrome per server', () => {
  const { LANES, laneOf } = require('../src/main/services/net-routes.cjs');
  const ids = Array.from({ length: 200 }, (_, i) => `acc${i}`);
  const r = new NetRoutes({ store: store([{ id: 'p1', name: 'S1', host: '1.2.3.4', user: 'opc', keyPath: 'k', enabled: true, accountIds: ids }]), spawnImpl: fakeSpawn });
  for (let i = 0; i < LANES; i++) r._open({ id: 'p1', host: '1.2.3.4', user: 'opc', keyPath: 'k' }, i);
  for (const t of r.tunnels.values()) t.state = 'up';
  assert.equal(r.tunnels.size, LANES);
  const used = new Set(ids.map(id => r._urlForAccount(id)));
  assert.equal(used.size, LANES, 'accounts are spread over every lane');
  assert.equal(r._urlForAccount('acc7'), r._urlForAccount('acc7'), 'the same lane every time');
  const own = r.tunnels.get(`p1#${laneOf('acc7')}`); own.state = 'down';
  assert.notEqual(r._urlForAccount('acc7'), `http://127.0.0.1:${own.port}`, 'a closed lane falls to an open one of the same server');
  assert.equal(new Set(ids.map(id => r.fetchFor(id).proxyUrl)).size, 1, 'one token route per server');
  assert.equal(r.snapshot().proxies[0].state, 'up');
  r.stop();
});

test('routes: prepare keeps the free server from freezing (no hourly package cache, swap, proxy last to be killed)', () => {
  const s = prepareScript('opc');
  assert.match(s, /disable --now dnf-makecache\.timer/);
  assert.match(s, /OOMScoreAdjust=-900/);
  assert.match(s, /LimitNOFILE=1048576/);
  assert.match(s, /swapon/);
});

test('routes: online accounts and new sign-ins per IP (home included), one Activity line an hour', () => {
  const live = new Map([['u1', 2], ['u3', 1], ['stranger', 1]]);
  const lines = [];
  const r = new NetRoutes({ store: store([{ id: 'p1', name: 'S1', host: '1.2.3.4', keyPath: 'k', enabled: true, accountIds: ['a1', 'a2'] }]), activity: { add: e => lines.push(e) }, spawnImpl: fakeSpawn, liveUsers: () => live, watchMs: 0 });
  assert.deepEqual(r.onlineIds(), { home: ['a3'], p1: ['a1'] });
  r.noteLogin('a1'); r.noteLogin('a2'); r.noteLogin('a3');
  const snap = r.snapshot();
  assert.deepEqual(snap.online, { home: 1, p1: 1 });
  assert.deepEqual(snap.logins, { p1: 2, home: 1 });
  r.flushLogins();
  assert.equal(lines.length, 1);
  assert.equal(lines[0].code, 'nr.newLogins');
  assert.deepEqual([lines[0].params.total, lines[0].params.home, lines[0].params.servers], [3, 1, ' · S1 2']);
  r.flushLogins();
  assert.equal(lines.length, 1, 'nothing new: no line');
  r.stop();
});
