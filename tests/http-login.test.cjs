const { test } = require('node:test');
const assert = require('node:assert/strict');
const { httpLogin } = require('../src/main/services/http-login.cjs');
const { GameSessions } = require('../src/main/services/game-sessions.cjs');

function fakeFetch({ good = 'pw' } = {}) {
  return async (url, init = {}) => {
    const res = (data, cookies = []) => ({ status: 200, ok: true, headers: { getSetCookie: () => cookies }, json: async () => data });
    if (url.endsWith('/api/auth/csrf')) return res({ csrfToken: 'tok' }, ['__Host-next-auth.csrf-token=abc; Path=/']);
    if (url.endsWith('/api/auth/callback/credentials')) {
      const f = new URLSearchParams(init.body);
      assert.equal(f.get('csrfToken'), 'tok');
      return res({ url: '/main' }, f.get('password') === good ? [`__Secure-next-auth.session-token=s-${f.get('email')}; Path=/`] : []);
    }
    if (url.endsWith('/api/auth/session')) { const m = /session-token=s-([^;]+)/.exec(init.headers.cookie); return res(m ? { user: { id: 'u-' + m[1] } } : {}); }
    throw new Error(url);
  };
}

test('HTTP sign in returns the user id and the session cookie', async () => {
  const s = await httpLogin('a@b.c', 'pw', { fetchImpl: fakeFetch() });
  assert.equal(s.userId, 'u-a@b.c');
  assert.match(s.cookieHeader, /session-token=s-a@b.c/);
  await assert.rejects(httpLogin('a@b.c', 'bad', { fetchImpl: fakeFetch() }), /sign in failed/);
});

test('shared sessions sign in over HTTP and open Chromium only when that fails', async () => {
  let browser = 0;
  const make = login => new GameSessions({
    browserService: { authenticate: async () => { browser++; return { userId: 'u-browser', cookieHeader: 'c=1' }; } },
    credentials: { decryptSecret: () => 'pw' }, httpLogin: login
  });
  const ok = make(async email => ({ userId: 'u-' + email, cookieHeader: 'x=1' }));
  assert.equal((await ok.get({ id: 'a', login: 'a@b.c' })).userId, 'u-a@b.c');
  assert.equal(browser, 0);
  const failing = make(async () => { throw new Error('refused'); });
  assert.equal((await failing.get({ id: 'b', login: 'b@b.c' })).userId, 'u-browser');
  assert.equal(browser, 1);
});

test('a sign in the game did not answer is tried again over HTTP, never sent to Chromium', async () => {
  let browser = 0, calls = 0;
  const s = new GameSessions({
    browserService: { authenticate: async () => { browser++; return { userId: 'u-browser', cookieHeader: 'c=1' }; } },
    credentials: { decryptSecret: () => 'pw' }, retryWaits: [1],
    httpLogin: async email => { if (++calls < 3) { const e = new Error('The operation was aborted due to timeout'); e.name = 'TimeoutError'; throw e; } return { userId: 'u-' + email, cookieHeader: 'x=1' }; }
  });
  assert.equal((await s.get({ id: 'a', login: 'a@b.c' })).userId, 'u-a@b.c');
  assert.equal(calls, 3);
  assert.equal(browser, 0);
  const down = new GameSessions({
    browserService: { authenticate: async () => { browser++; return { userId: 'u-browser', cookieHeader: 'c=1' }; } },
    credentials: { decryptSecret: () => 'pw' }, retryWaits: [1],
    httpLogin: async () => { const e = new Error('sign in: game busy (callback 429)'); e.transient = true; throw e; }
  });
  await assert.rejects(down.get({ id: 'b', login: 'b@b.c' }), /no answer/);
  assert.equal(browser, 0);
  assert.equal(down.pending.size, 0, 'the next request may try again');
});

test('HTTP sign ins run a limited number at a time and the user\'s jobs go before background ones', async () => {
  const { HTTP_CONCURRENCY } = require('../src/main/services/game-sessions.cjs');
  let running = 0, most = 0;
  const order = [];
  const gates = [];
  const s = new GameSessions({
    browserService: { authenticate: async () => { throw new Error('no browser'); } },
    credentials: { decryptSecret: () => 'pw' },
    httpLogin: async email => { running++; most = Math.max(most, running); order.push(email); await new Promise(r => gates.push(r)); running--; return { userId: 'u-' + email, cookieHeader: 'x=1' }; }
  });
  const all = [];
  for (let i = 0; i < 60; i++) all.push(s.get({ id: 'bg' + i, login: 'bg' + i }, { owner: 'daily-reward' }));
  all.push(s.get({ id: 'm1', login: 'm1' }, { owner: 'market' }));
  all.push(s.get({ id: 'bg50', login: 'bg50' }, { owner: 'quiz' })); // waiting in the background line: moved up
  await new Promise(r => setImmediate(r));
  assert.equal(running, HTTP_CONCURRENCY);
  const release = async () => { while (gates.length) { gates.shift()(); await new Promise(r => setImmediate(r)); } };
  gates.shift()(); await new Promise(r => setImmediate(r));
  gates.shift()(); await new Promise(r => setImmediate(r));
  assert.deepEqual(order.slice(HTTP_CONCURRENCY, HTTP_CONCURRENCY + 2), ['m1', 'bg50']);
  while (order.length < 61 || gates.length) await release();
  await Promise.all(all);
  assert.equal(most, HTTP_CONCURRENCY);
});

test('Cloudflare: first without a token; refused -> with a token; a refused token is tried again with a new one; no source = no token', async () => {
  const { setTokenSource, httpLogin: login } = require('../src/main/services/http-login.cjs');
  const seen = [];
  const fetchImpl = async (url, init = {}) => {
    const res = (data, cookies = []) => ({ status: 200, ok: true, headers: { getSetCookie: () => cookies }, json: async () => data });
    if (url.endsWith('/api/auth/csrf')) return res({ csrfToken: 'tok' });
    if (url.endsWith('/api/auth/callback/credentials')) {
      const t = new URLSearchParams(init.body).get('turnstileToken'); seen.push(t);
      return t === 'good' ? res({ url: '/main' }, ['__Secure-next-auth.session-token=s1; Path=/']) : res({ url: 'https://x/api/auth/error?error=Security%20check%20failed.%20Please%20try%20again.' });
    }
    if (url.endsWith('/api/auth/session')) return res(/s1/.test(init.headers.cookie) ? { user: { id: 'u1' } } : {});
    throw new Error(url);
  };
  try {
    await assert.rejects(login('a', 'pw', { fetchImpl }), e => e.security && !e.transient);
    const tokens = ['old', 'good'];
    setTokenSource(async () => tokens.shift());
    await assert.rejects(login('a', 'pw', { fetchImpl }), e => e.security && e.transient, 'a used token is worth another try');
    assert.equal((await login('a', 'pw', { fetchImpl })).userId, 'u1');
    assert.deepEqual(seen, [null, null, 'old', null, 'good'], 'first without a token field, then with one');
  } finally { setTokenSource(null); }
});

test('saved sessions: reused after one session read, dropped when the game no longer knows them', async () => {
  const os = require('os'), path = require('path'), fs = require('fs');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gs-')), 'sessions.dat');
  let logins = 0;
  const make = check => new GameSessions({ browserService: {}, credentials: { decryptSecret: x => Buffer.from(x, 'base64').toString(), encryptSecret: x => Buffer.from(x).toString('base64') }, savePath: file, retryWaits: [1],
    httpLogin: async () => { logins++; return { userId: 'u1', cookieHeader: 'c=new' }; }, checkSession: check });
  const a = make(async () => null);
  assert.equal((await a.get({ id: 'A', login: 'x', passwordEncrypted: 'p' })).cookieHeader, 'c=new');
  a.flush();
  const b = make(async saved => ({ ...saved, cookieHeader: saved.cookieHeader + '2' }));
  assert.equal((await b.get({ id: 'A', login: 'x', passwordEncrypted: 'p' })).cookieHeader, 'c=new2');
  assert.equal(logins, 1, 'no new sign in after a restart');
  const c = make(async () => null);
  await c.get({ id: 'A', login: 'x', passwordEncrypted: 'p' });
  assert.equal(logins, 2, 'a dead saved session signs in again');
  c.invalidate('A'); c.flush();
  assert.equal(make(async () => { throw new Error('should not read'); }).saved.size, 0);
});

test('TurnstileFarm: tabs hand out fresh tokens, reset the widget, close the browser', async () => {
  const { TurnstileFarm } = require('../src/main/services/http-login.cjs');
  let n = 0, resets = 0, opened = 0, closed = 0;
  const newPage = async () => {
    let value = '', dead = false;
    const make = () => setTimeout(() => { value = 't' + (++n); }, 5);
    return {
      goto: async () => { make(); },
      evaluate: async fn => { if (/reset/.test(String(fn))) { resets++; value = ''; make(); return; } return value; },
      bringToFront: async () => {}, close: async () => { dead = true; }, isClosed: () => dead
    };
  };
  const farm = new TurnstileFarm({ open: async () => { opened++; return { newPage, close: async () => { closed++; } }; }, tabs: 2 });
  const got = await Promise.all([farm.token(), farm.token(), farm.token()]);
  assert.equal(new Set(got).size, 3, 'every sign in gets its own token');
  assert.ok(resets >= 2);
  assert.equal(opened, 1, 'one browser for every tab');
  assert.ok(farm.snapshot().tabs <= 2);
  farm.close();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(closed, 1);
  const bad = new TurnstileFarm({ open: async () => { throw new Error('no chrome'); } });
  await assert.rejects(bad.token(), /no chrome/, 'no browser: the sign in is not left waiting');
});

test('sessions in use are read again after a day: kept alive, or dropped and signed in again', async () => {
  let logins = 0;
  const alive = new Set(['A']);
  const gs = new GameSessions({ browserService: {}, credentials: { decryptSecret: x => x }, retryWaits: [1],
    httpLogin: async login => { logins++; return { userId: 'u-' + login, cookieHeader: 'c=' + login + logins }; },
    checkSession: async s => (alive.has(s.userId.slice(2)) ? { ...s, cookieHeader: s.cookieHeader + '+' } : null) });
  await gs.get({ id: 'A', login: 'A', passwordEncrypted: 'p' });
  await gs.get({ id: 'B', login: 'B', passwordEncrypted: 'p' });
  assert.deepEqual(await gs.recheck(), { checked: 0, dropped: 0 }, 'fresh sessions are not read');
  const r = await gs.recheck({ now: Date.now() + 25 * 60 * 60 * 1000 });
  assert.deepEqual(r, { checked: 2, dropped: 1 });
  assert.match(gs.peek('A').cookieHeader, /\+$/, 'the renewed cookie is used');
  assert.equal(gs.peek('B'), null);
  await gs.get({ id: 'B', login: 'B', passwordEncrypted: 'p' });
  assert.equal(logins, 3, 'the dropped account signs in again at its next job');
});

test('a reply "User not authenticated" signs that account in again right away (when the game no longer knows the session)', async () => {
  let logins = 0;
  let valid = true;
  const gs = new GameSessions({ browserService: {}, credentials: { decryptSecret: x => x }, retryWaits: [1],
    httpLogin: async login => { logins++; return { userId: 'u-' + login, cookieHeader: 'c' + logins }; },
    checkSession: async s => (valid ? s : null) });
  const acc = { id: 'A', login: 'A', passwordEncrypted: 'p' };
  await gs.get(acc);
  assert.equal(await gs.authLost('c1', () => acc), false, 'the game still knows it: nothing to do');
  gs.authLostAt.clear();
  valid = false;
  assert.equal(await gs.authLost('c1', () => acc), true);
  assert.equal(logins, 2);
  assert.equal(gs.peek('A').cookieHeader, 'c2', 'the new session is in use at once');
  assert.equal(await gs.authLost('c2', () => acc), false, 'at most once in 2 minutes per account');
  assert.equal(await gs.authLost('unknown', () => acc), false);
});

test('GameSocket tells about a "User not authenticated" reply with its cookie', async () => {
  const { GameSocket } = require('../src/main/services/game-socket.cjs');
  const heard = [];
  GameSocket.onAuthLost(c => heard.push(c));
  const handlers = {};
  const raw = { connected: true, on: (e, f) => { (handlers[e] ||= []).push(f); if (e === 'connect') setTimeout(f, 0); }, off: (e, f) => { handlers[e] = (handlers[e] || []).filter(x => x !== f); }, close() {},
    emit: (ev) => { if (ev === 'x') setTimeout(() => (handlers['x:r'] || []).forEach(f => f({ success: false, error: 'User not authenticated' })), 0); } };
  try {
    const conn = await GameSocket.open({ createSocket: () => raw, cookie: 'ck=1' });
    const r = await conn.call('x', undefined, 'x:r', { timeoutMs: 1000 });
    assert.equal(r.success, false);
    assert.deepEqual(heard, ['ck=1']);
  } finally { GameSocket.onAuthLost(null); }
});

test('Cloudflare: the wait for a token does not count toward the sign in time limit', async () => {
  const { setTokenSource, httpLogin: login } = require('../src/main/services/http-login.cjs');
  const res = (data, cookies = []) => ({ status: 200, ok: true, headers: { getSetCookie: () => cookies }, json: async () => data });
  const fetchImpl = async (url, init = {}) => {
    if (init.signal?.aborted) throw new Error('The operation was aborted due to timeout');
    if (url.endsWith('/api/auth/csrf')) return res({ csrfToken: 'tok' });
    if (url.endsWith('/api/auth/callback/credentials')) return new URLSearchParams(init.body).get('turnstileToken') ? res({ url: '/main' }, ['__Secure-next-auth.session-token=s1; Path=/']) : res({ url: 'https://x/api/auth/error?error=Security%20check%20failed' });
    if (url.endsWith('/api/auth/session')) return res({ user: { id: 'u1' } });
    throw new Error(url);
  };
  try {
    setTokenSource(() => new Promise(r => setTimeout(() => r('good'), 150)));
    assert.equal((await login('a', 'pw', { fetchImpl, timeoutMs: 50 })).userId, 'u1', 'a token after 150 ms with a 50 ms limit still signs in');
    setTokenSource(signal => new Promise((r, j) => signal.addEventListener('abort', () => j(new Error('token wait over')))));
    await assert.rejects(login('a', 'pw', { fetchImpl, timeoutMs: 50, tokenWaitMs: 80 }), /token wait over/);
  } finally { setTokenSource(null); }
});

test('Cloudflare off (2026-12-22): a game that takes the sign in without a token never waits for one', async () => {
  const { setTokenSource, httpLogin: login } = require('../src/main/services/http-login.cjs');
  const res = (data, cookies = []) => ({ status: 200, ok: true, headers: { getSetCookie: () => cookies }, json: async () => data });
  let asked = 0;
  const fetchImpl = async url => {
    if (url.endsWith('/api/auth/csrf')) return res({ csrfToken: 'tok' });
    if (url.endsWith('/api/auth/callback/credentials')) return res({ url: '/main' }, ['__Secure-next-auth.session-token=s1; Path=/']);
    if (url.endsWith('/api/auth/session')) return res({ user: { id: 'u1' } });
    throw new Error(url);
  };
  try {
    setTokenSource(() => { asked++; return new Promise(() => {}); });
    assert.equal((await login('a', 'pw', { fetchImpl })).userId, 'u1');
    assert.equal(asked, 0, 'no token asked, no Chrome window opened');
  } finally { setTokenSource(null); }
});

test('sign in line: a job with one account goes before a big one; a Stop ends the wait', async () => {
  const order = [];
  let open;
  const gate = new Promise(r => { open = r; });
  const g = new GameSessions({ browserService: {}, credentials: { decryptSecret: x => x }, retryWaits: [1],
    httpLogin: async login => { order.push(login); await gate; return { userId: login, cookieHeader: 'c=' + login }; } });
  const acc = id => ({ id, login: id, passwordEncrypted: 'p' });
  const big = Array.from({ length: 30 }, (_, i) => g.get(acc('b' + i), { owner: 'auto-trade' }));
  const one = g.get(acc('one'), { owner: 'synthesis' });
  const ac = new AbortController();
  const stopped = g.get(acc('two'), { owner: 'equipment', signal: ac.signal });
  ac.abort();
  await assert.rejects(stopped, e => e.name === 'AbortError', 'Stop ends the wait at once');
  open();
  await Promise.all([...big, one]);
  assert.equal(order.indexOf('one'), 20, 'the first free place after the 20 running goes to the one-account job');
});

test('Auto Play signs in through the shared sessions (a saved one is reused); "not logged in" takes a fresh one', async () => {
  const { TaskEngine } = require('../src/main/services/task-engine.cjs');
  const calls = [];
  const sessions = { get: async (a, o) => { calls.push(['get', a.id, o.owner]); return { userId: 'u', cookieHeader: 'c=1' }; }, invalidate: id => calls.push(['invalidate', id]) };
  const engine = new TaskEngine({ store: { getSettings: () => ({}), getAccounts: () => [] }, credentials: { decryptSecret: x => x }, registry: {}, browserService: {}, activity: { add() {} }, sessions });
  const rt = engine.buildRuntime({ id: 'A', name: 'A', login: 'a', passwordEncrypted: 'p' }, { id: 'task1-quick-play', name: 'Quick Play' }, {}, new AbortController().signal);
  assert.equal((await rt.httpLogin()).cookieHeader, 'c=1');
  await rt.httpLogin({ fresh: true });
  assert.deepEqual(calls, [['get', 'A', 'autoplay'], ['invalidate', 'A'], ['get', 'A', 'autoplay']]);
});

// A saved session the game does not answer for (internet / game down, 2026-12-14 power cut): asked
// again, never a new sign in (a Cloudflare token each) while the saved one may still be good.
test('game sessions: a saved session check without an answer is asked again, no new sign in', async () => {
  let logins = 0, checks = 0;
  const make = check => {
    const s = new GameSessions({ browserService: {}, credentials: { decryptSecret: () => 'pw' }, retryWaits: [1],
      httpLogin: async () => { logins++; return { userId: 'u1', cookieHeader: 'c=new' }; }, checkSession: check });
    s.saved.set('a', { userId: 'u1', cookieHeader: 'c=old' });
    return s;
  };
  const flaky = make(async saved => { if (++checks < 3) throw new Error('fetch failed'); return saved; });
  assert.equal((await flaky.get({ id: 'a', login: 'a' })).cookieHeader, 'c=old');
  assert.equal(checks, 3);
  assert.equal(logins, 0);
  const down = make(async () => { throw new Error('fetch failed'); });
  await assert.rejects(down.get({ id: 'a', login: 'a' }), /no answer/);
  assert.equal(logins, 0);
  assert.ok(down.saved.has('a'), 'the saved session stays');
});
