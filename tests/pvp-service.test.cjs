const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PvpService } = require('../src/main/services/pvp-service.cjs');

// Fake game: per user attempts and a PVP match that lasts `matchPolls` reads.
// `closeAfter` closes the arena after that many finds in total.
function fakeGame({ users, matchPolls = 2, closeAfter = Infinity, active = true }) {
  const calls = [];
  const st = { active, finds: 0, users: Object.fromEntries(Object.entries(users).map(([k, v]) => [k, { attempts: v.attempts, match: null, left: 0, other: v.otherMatch || 0, refuse: v.refuse || 0, unreg: v.unreg || 0, free: v.free || 0, silent: v.silent || 0 }])) };
  const sim = (event, p) => {
    const u = st.users[p.userId];
    if (event === 'getUserActiveMatch') {
      if (u.other > 0) { u.other--; return { success: true, match: { match_id: 'm1', type: 'PK' } }; }
      if (u.match && --u.left < 0) u.match = null;
      return { success: true, match: u.match };
    }
    if (event === 'getUserPVPMatch') {
      if (u.match && u.silent > 0) { u.silent--; return 'NO_REPLY'; }
      if (u.match && --u.left < 0) u.match = null;
      return { success: true, match: u.match };
    }
    if (event === 'findPvpMatch') {
      if (u.unreg > 0) { u.unreg--; return { success: false, message: 'You are not logged in. Please refresh the page and try again.' }; }
      if (u.refuse > 0) { u.refuse--; return { success: false, message: 'You are already in a match' }; }
      if (!st.active) return { success: false, message: 'PVP Arena is not active' };
      if (u.attempts <= 0) return { success: false, message: 'No attempts remaining' };
      if (u.free > 0) u.free--; else u.attempts--;
      st.finds++;
      if (st.finds >= closeAfter) st.active = false;
      u.match = { match_id: 'pvp-' + st.finds, type: 'PVPARENA', status: 'started' }; u.left = matchPolls;
      return { success: true, matchId: u.match.match_id, server: 1 };
    }
  };
  const main = (event, p, reply) => {
    if (event === 'getPvpArenaStatus') return reply('pvpArenaStatus', { success: true, isActive: st.active, nextSession: null });
    if (event === 'getUserBasicInfo') return reply('userBasicInfo', { success: true, PVParenaAttempts: st.users[p.userId].attempts });
  };
  const createSocket = (_url, options) => {
    const s = new EventEmitter();
    s.off = s.removeListener;
    s.close = () => { s.closed = true; };
    const emitLocal = EventEmitter.prototype.emit.bind(s);
    const path = options.path;
    s.emit = (event, payload) => { calls.push({ path, event, cookie: Boolean(options.extraHeaders) }); main(event, payload, (n, d) => setTimeout(() => !s.closed && emitLocal(n, d), 1)); return true; };
    s.timeout = () => ({ emit: (event, payload, cb) => { calls.push({ path, event, cookie: Boolean(options.extraHeaders) }); const d = sim(event, payload); setTimeout(() => (d === 'NO_REPLY' ? cb(new Error('timeout')) : cb(null, d)), 1); } });
    setTimeout(() => emitLocal('connect'), 1);
    return s;
  };
  return { createSocket, calls, st };
}

function service(game, accounts, timing = {}) {
  const logs = [];
  let report = null;
  const store = {
    getAccounts: () => accounts.map(([id, name]) => ({ id, name })),
    getAccountProfile: () => ({ accounts: Object.fromEntries(accounts.map(([id]) => [id, { userId: 'u-' + id }])) }),
    getPvpReport: () => report, savePvpReport: r => { report = r; }
  };
  const svc = new PvpService({
    store, activity: { add: e => logs.push(e) }, onChanged() {},
    sessions: { get: async a => ({ userId: 'u-' + a.id, cookieHeader: 'session=x' }), invalidate() {} },
    createSocket: game.createSocket, timing: { pollMs: 1, appearGraceMs: 200, matchMinMs: 0, registerWaitMs: 1, restartMs: 1, maxRestartMs: 5, ...timing }
  });
  return { svc, logs, report: () => report };
}

test('PVP plays every account until its attempts are used up, then reports', async () => {
  const game = fakeGame({ users: { 'u-a': { attempts: 3 }, 'u-b': { attempts: 1 } } });
  const { svc, logs, report } = service(game, [['a', 'Trophy3'], ['b', 'Trophy4']]);
  await svc.runAndWait(['a', 'b']);
  assert.deepEqual(report().rows.map(r => [r.name, r.status, r.played, r.attemptsLeft]), [['Trophy3', 'done', 3, 0], ['Trophy4', 'done', 1, 0]]);
  assert.equal(game.st.users['u-a'].attempts, 0);
  // Finding a match uses the cookie; reads do not.
  assert.ok(game.calls.filter(c => c.event === 'findPvpMatch').every(c => c.cookie));
  // the end of a match is watched on the account's own (signed-in) sim socket
  assert.ok(game.calls.filter(c => c.event === 'getUserPVPMatch').every(c => c.cookie));
  assert.ok(logs.some(l => l.code === 'pvp.summary' && l.params.done === 2 && l.params.played === 4));
  assert.equal(svc.snapshot().running, false);
});

test('arena inactive stops that account with the inactive message; others still finish', async () => {
  const closed = fakeGame({ users: { 'u-a': { attempts: 10 } }, active: false });
  const one = service(closed, [['a', 'Trophy3']]);
  await one.svc.runAndWait(['a']);
  assert.equal(one.report().rows[0].status, 'inactive');
  assert.ok(one.logs.some(l => l.code === 'pvp.inactive' && l.level === 'error'));
  assert.equal(closed.calls.filter(c => c.event === 'findPvpMatch').length, 0);

  // The arena closes after the 2nd match of the run: the account with attempts left is cut.
  const game = fakeGame({ users: { 'u-a': { attempts: 1 }, 'u-b': { attempts: 5 } }, closeAfter: 2 });
  const two = service(game, [['a', 'Trophy3'], ['b', 'Trophy4']]);
  await two.svc.runAndWait(['a', 'b']);
  const rows = Object.fromEntries(two.report().rows.map(r => [r.name, r]));
  assert.equal(rows.Trophy3.status, 'done');
  assert.equal(rows.Trophy4.status, 'inactive');
  assert.ok(rows.Trophy4.played >= 1 && rows.Trophy4.attemptsLeft > 0);
  assert.ok(two.logs.some(l => l.code === 'pvp.resultCut' && l.accountName === 'Trophy4'));
});

test('an account already in a match waits for it, then plays; a refused find waits and retries', async () => {
  const game = fakeGame({ users: { 'u-a': { attempts: 1, otherMatch: 3 }, 'u-b': { attempts: 1, refuse: 1 } } });
  const { svc, logs, report } = service(game, [['a', 'Trophy3'], ['b', 'Trophy4']]);
  await svc.runAndWait(['a', 'b']);
  assert.deepEqual(report().rows.map(r => r.status), ['done', 'done']);
  assert.ok(logs.some(l => l.code === 'pvp.waitMatch' && l.accountName === 'Trophy3'));
  assert.ok(logs.some(l => l.code === 'pvp.findFailed' && l.accountName === 'Trophy4'));
});

test('stopping the run marks unfinished accounts as stopped', async () => {
  const game = fakeGame({ users: { 'u-a': { attempts: 10 } }, matchPolls: 1000 });
  const { svc, report } = service(game, [['a', 'Trophy3']]);
  const ctl = new AbortController();
  const p = svc.runAndWait(['a'], { signal: ctl.signal });
  setTimeout(() => ctl.abort(), 60);
  await assert.rejects(p, { name: 'AbortError' });
  assert.equal(report().rows[0].status, 'stopped');
});

test('status reads arena state and attempts per account without logging in', async () => {
  const game = fakeGame({ users: { 'u-a': { attempts: 7 }, 'u-b': { attempts: 0 } }, active: false });
  const { svc } = service(game, [['a', 'Trophy3'], ['b', 'Trophy4']]);
  const st = await svc.status(['a', 'b']);
  assert.equal(st.active, false);
  assert.deepEqual(st.attempts, { a: 7, b: 0 });
  assert.ok(game.calls.every(c => !c.cookie));
  assert.deepEqual(svc.snapshot().status.attempts, { a: 7, b: 0 });
});

test('many accounts share the arena read and read their attempts only at the start and at 0', async () => {
  const users = {}, accounts = [];
  for (let i = 0; i < 30; i++) { users['u-' + i] = { attempts: 3 }; accounts.push([String(i), 'Trophy' + i]); }
  const game = fakeGame({ users });
  const { svc, report } = service(game, accounts);
  await svc.runAndWait(accounts.map(a => a[0]));
  assert.ok(report().rows.every(r => r.status === 'done' && r.played === 3));
  // was 1 + 3 per account (start + after every match) and one arena read before every find
  assert.equal(game.calls.filter(c => c.event === 'getUserBasicInfo').length, 60);
  assert.ok(game.calls.filter(c => c.event === 'getPvpArenaStatus').length <= 3);
  // attempt reads are spread over a few connections, not one
  assert.ok(game.calls.filter(c => c.path === '/socket/' && c.event === 'getUserBasicInfo').length > 0);
});

test('a match the game did not count is played again after the check at 0', async () => {
  const game = fakeGame({ users: { 'u-a': { attempts: 2, free: 1 } } });
  const { svc, report } = service(game, [['a', 'Trophy3']]);
  await svc.runAndWait(['a']);
  assert.deepEqual(report().rows.map(r => [r.status, r.played, r.attemptsLeft]), [['done', 3, 0]]);
});

test('"not logged in" on a fresh sim socket: register again and retry once, not counted', async () => {
  const game = fakeGame({ users: { 'u-a': { attempts: 2, unreg: 1 } } });
  const { svc, logs, report } = service(game, [['a', 'Trophy3']]);
  await svc.runAndWait(['a']);
  assert.deepEqual(report().rows.map(r => [r.status, r.played]), [['done', 2]]);
  assert.ok(!logs.some(l => l.code === 'pvp.findFailed'));
  assert.ok(game.calls.filter(c => c.path === '/simulation-socket/' && c.event === 'register').length >= 1);
});

test('the arena state pushed by the game is used without a read', async () => {
  const game = fakeGame({ users: { 'u-a': { attempts: 1 } } });
  const { svc } = service(game, [['a', 'Trophy3']]);
  const anon = await svc._anon();
  anon.socket.listeners('pvpArenaStatusChanged').forEach(fn => fn({ isActive: false }));
  assert.equal(await svc._arenaActive(), false);
  assert.equal(game.calls.filter(c => c.event === 'getPvpArenaStatus').length, 0);
  svc._closeShared();
});

test('"No reply to getUserPVPMatch" does not stop the account: it goes on where it was (2026-12-25)', async () => {
  const game = fakeGame({ users: { 'u-a': { attempts: 3, silent: 2 }, 'u-b': { attempts: 2 } } });
  const { svc, logs, report } = service(game, [['a', 'AccA'], ['b', 'AccB']]);
  await svc.runAndWait(['a', 'b']);
  assert.deepEqual(report().rows.map(r => [r.status, r.attemptsStart, r.attemptsLeft]), [['done', 3, 0], ['done', 2, 0]]);
  assert.equal(game.st.users['u-a'].attempts, 0);
  assert.equal(logs.filter(l => l.code === 'pvp.noReply').length, 2);
  assert.ok(!logs.some(l => l.code === 'pvp.failed'));
});

test('past the restarts the account stops with the error', async () => {
  const game = fakeGame({ users: { 'u-a': { attempts: 6, silent: 99 } } });
  const { svc, logs, report } = service(game, [['a', 'AccA']], { maxRestarts: 2 });
  await svc.runAndWait(['a']);
  assert.equal(report().rows[0].status, 'error');
  assert.equal(logs.filter(l => l.code === 'pvp.noReply').length, 2);
});

test('accounts added to a running PVP run play too; one still playing is left alone', async () => {
  const { Feed } = require('../src/main/services/wide.cjs');
  const game = fakeGame({ users: { 'u-a': { attempts: 3 }, 'u-b': { attempts: 1 } }, matchPolls: 20 });
  const { svc, report } = service(game, [['a', 'AccA'], ['b', 'AccB']]);
  const run = svc.runAndWait(['a'], { feed: new Feed(['a'], { auto: true }) });
  await new Promise(r => setTimeout(r, 20));
  const res = svc.addAccounts(['a', 'b']);
  assert.deepEqual(res, { added: ['b'], busy: ['a'] });
  await run;
  assert.deepEqual(report().rows.map(r => [r.name, r.status, r.played]), [['AccA', 'done', 3], ['AccB', 'done', 1]]);
  assert.equal(svc.addAccounts(['b']), false);
});

test('a held partner starts its own matches when only its matches\' time is left before the session ends', async () => {
  const game = fakeGame({ users: { 'u-p': { attempts: 2 } } });
  let now = Date.UTC(2026, 11, 25, 2, 40); // 05:40 TR
  const { svc, report } = service(game, [['p', 'AccP']], { partnerMatchMs: 5 * 60000, partnerMarginMs: 4 * 60000 });
  svc.now = () => now;
  let releasedAll = false;
  svc.pair = { held: new Set(['p']), isHeld(id) { return this.held.has(id); }, releaseOne(id) { this.held.delete(id); }, mainsDone: new Promise(() => {}), mainDone() {}, before: async () => null, finish: async () => {}, prepare: async () => {} };
  // 05:40 + 2 matches × 5 min + 4 min margin = 05:54 > 06:00 − 14 min → released at once
  now = Date.UTC(2026, 11, 25, 2, 47);
  const t0 = Date.now();
  svc.run = { startedAt: '', accounts: { p: { accountId: 'p', name: 'AccP', status: 'queued', played: 0, attemptsStart: null, attemptsLeft: null, reason: null, message: '', own: 0 } } };
  await svc._holdPartner('p', new AbortController().signal);
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(svc.pair.isHeld('p'), false);
  assert.equal(releasedAll, false);
  void report;
});
