const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { SocialService, summarizePass, claimableFree } = require('../src/main/services/social-service.cjs');

// A pass at level 3: free rewards on levels 1..4 of both lanes, level 1..3 are claimable; premium ones never.
function passState(level = 3, claimedIds = []) {
  const rewards = [];
  for (const lane of ['SEASON', 'FORGE']) for (let l = 1; l <= 4; l++) for (const isPremium of [false, true]) {
    const id = `${lane}-${l}-${isPremium ? 'p' : 'f'}`;
    rewards.push({ id, lane, level: l, isPremium, claimed: claimedIds.includes(id), type: 'ITEM', quantity: 2, item: { name: lane === 'SEASON' ? 'Callback' : 'Stone' } });
  }
  return {
    seasonKey: '2026-12', daysLeft: 20, xp: level * 150 + 20, level, maxLevel: 30, xpPerLevel: 150,
    lanes: [{ lane: 'SEASON', price: 500, owned: false }, { lane: 'FORGE', price: 1500, owned: false }],
    rewards,
    daily: [{ action: 'login', label: 'Log in', xp: 20, cap: 1, count: 1 }, { action: 'pk', label: 'Play a PK match', xp: 10, cap: 5, count: 2 }],
    weekly: [{ key: 'pk', label: 'Play 20 PK matches', target: 20, xp: 100, count: 20 }],
    skip: { open: false }
  };
}

test('summarizePass counts free rewards, ready ones and finished tasks', () => {
  const st = passState(3, ['SEASON-1-f']);
  const sum = summarizePass(st);
  assert.equal(sum.level, 3);
  assert.equal(sum.lanes[0].freeTotal, 4);
  assert.equal(sum.lanes[0].freeClaimed, 1);
  assert.equal(sum.lanes[0].claimable, 2);
  assert.equal(sum.lanes[1].claimable, 3);
  assert.equal(sum.claimable, 5);
  assert.equal(sum.tasksDone, 2, 'login and the weekly PK are done');
  assert.equal(sum.tasksTotal, 3);
  assert.ok(claimableFree(st).every(r => !r.isPremium && r.level <= 3 && !r.claimed), 'premium and locked rewards are never claimable');
});

function fakeGame() {
  const g = { states: {}, claims: [], reads: [], cookies: [], mails: [{ id: 'mail1', subject: 'x', isClaimed: false, items: [{ quantity: 1, itemDetail: { name: 'Ore' } }] }] };
  const createSocket = (_u, options) => {
    const s = new EventEmitter();
    s.connected = true; s.off = s.removeListener; s.close = () => { s.connected = false; };
    const cookie = options.extraHeaders?.Cookie || null;
    const of = uid => (g.states[uid] ||= passState(3));
    g.cookies.push(cookie);
    let registered = false;
    s.emit = event => { if (event === 'register') setImmediate(() => { registered = Boolean(cookie); EventEmitter.prototype.emit.call(s, 'registrationSuccess', { success: true }); }); return true; };
    s.timeout = () => ({ emit: (event, p, cb) => setImmediate(() => {
      if (event === 'battlePass:get') { g.reads.push(p.userId); cb(null, { success: true, state: of(p.userId) }); }
      else if (event === 'battlePass:claim') {
        g.claims.push({ cookie, p });
        const st = of(p.userId);
        const ids = p.rewardIds.filter(id => st.rewards.find(r => r.id === id && !r.isPremium && !r.claimed && r.level <= st.level));
        for (const r of st.rewards) if (ids.includes(r.id)) r.claimed = true;
        cb(null, ids.length ? { success: true, claimedIds: ids, state: st } : { success: false, message: 'Nothing to claim' });
      } else if (event === 'getUserMails') cb(null, { success: true, mails: g.mails });
      else if (event === 'claimMailItems' && !registered) cb(null, { success: false, message: 'Not authorized' });
      else if (event === 'claimMailItems') { g.mails.forEach(m => { m.isClaimed = true; }); cb(null, { success: true }); }
      else cb(null, { success: false });
    }) });
    setImmediate(() => EventEmitter.prototype.emit.call(s, 'connect'));
    return s;
  };
  return { g, createSocket };
}

function service(game, accounts = [{ id: 'a1', name: 'Pipelne1' }, { id: 'a2', name: 'Pipelne2' }]) {
  const logs = [];
  const profile = { accounts: Object.fromEntries(accounts.map(a => [a.id, { userId: 'u-' + a.id }])) };
  const store = { getAccounts: () => accounts, getAccountProfile: () => profile };
  const s = new SocialService({ store, activity: { add: e => logs.push(e) }, sessions: { get: async a => ({ userId: 'u-' + a.id, cookieHeader: 'session=' + a.id }) }, createSocket: game.createSocket });
  return { s, logs };
}

test('Pass scan reads every account without signing in', async () => {
  const game = fakeGame();
  const { s } = service(game);
  const r = await s.passScan();
  assert.equal(Object.keys(r.rows).length, 2);
  assert.equal(r.rows.a1.claimable, 6);
  assert.ok(game.g.cookies.every(c => c === null), 'reads use a plain socket');
  assert.equal(game.g.claims.length, 0, 'a scan claims nothing');
  s.stop();
});

test('Claiming sends only the free, reached reward ids over the cookie socket and logs one summary', async () => {
  const game = fakeGame();
  const { s, logs } = service(game);
  const r = await s.claimPass();
  assert.equal(r.accounts, 2);
  assert.equal(r.rewards, 12);
  assert.equal(game.g.claims.length, 2);
  for (const c of game.g.claims) {
    assert.ok(c.cookie, 'claims use the session cookie');
    assert.equal(c.p.rewardIds.length, 6);
    assert.ok(c.p.rewardIds.every(id => id.endsWith('-f')), 'never a premium reward');
  }
  assert.equal(logs.filter(l => l.code === 'bp.started').length, 1);
  assert.equal(logs.filter(l => l.code === 'bp.claimedAll').length, 1);
  assert.equal(logs.filter(l => l.code === 'bp.claimed').length, 2, 'one tally entry per account');
  assert.ok(logs.filter(l => l.code === 'bp.claimed').every(l => l.taskName === 'Social'));
  assert.equal(s.passes.a1.claimable, 0, 'rows are refreshed after the claim');
  const again = await s.claimPass();
  assert.equal(again.rewards, 0, 'a second run finds nothing');
  assert.equal(game.g.claims.length, 2);
  s.stop();
});

test('A claim the game refuses is logged as an error and does not stop the other accounts', async () => {
  const game = fakeGame();
  const { s, logs } = service(game);
  const real = game.createSocket;
  // a2 is refused: its claim answers success:false
  const wrapped = (u, o) => { const sock = real(u, o); const t = sock.timeout; sock.timeout = n => { const inner = t(n); return { emit: (e, p, cb) => (e === 'battlePass:claim' && p.userId === 'u-a2') ? cb(null, { success: false, message: 'Not allowed' }) : inner.emit(e, p, cb) }; }; return sock; };
  s.createSocket = wrapped;
  const r = await s.claimPass();
  assert.equal(r.failed, 1);
  assert.equal(r.accounts, 1);
  const err = logs.find(l => l.code === 'bp.failed');
  assert.equal(err.level, 'error');
  assert.equal(err.accountName, 'Pipelne2');
  s.stop();
});

test('Claiming all mailboxes also claims the free pass rewards and reports them', async () => {
  const game = fakeGame();
  const { s, logs } = service(game);
  const r = await s.claimAllMail();
  assert.equal(r.mails, 2);
  assert.equal(r.pass.rewards, 12);
  assert.equal(r.pass.accounts, 2);
  assert.ok(logs.some(l => l.code === 'ml.claimedAll'));
  assert.ok(logs.some(l => l.code === 'bp.claimedAll'));
  s.stop();
});
