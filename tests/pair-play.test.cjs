// Own-account pairing in PVP / Go-up (user 2026-12-16): a main account meets our Dummy / Harcayıcı
// without alliance. A fake queue pairs two waiting accounts when their ratings are close enough.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PairPlay } = require('../src/main/services/pair-play.cjs');

function setup({ accounts, ratings, window = 150, stranger = null, alliance = {}, timing = {} }) {
  const q = [];               // waiting userIds
  const match = new Map();    // userId -> { status, opponent }
  const r = new Map(Object.entries(ratings));
  const uid = id => 'u' + id;
  const idOf = u => u.slice(1);
  const tryPair = u => {
    const other = q.find(x => x !== u && Math.abs(r.get(idOf(x)) - r.get(idOf(u))) <= window);
    if (!other) return;
    q.splice(q.indexOf(other), 1); q.splice(q.indexOf(u), 1);
    match.set(u, { status: 'started', opponent: other }); match.set(other, { status: 'started', opponent: u });
  };
  if (stranger) { r.set(stranger.id, stranger.r); q.push(uid(stranger.id)); match.set(uid(stranger.id), { status: 'waiting', opponent: null }); }
  const calls = [];
  const ops = {
    find: async (_sim, u) => { calls.push(['find', idOf(u)]); q.push(u); match.set(u, { status: 'waiting', opponent: null }); tryPair(u); return { success: true }; },
    cancel: async (_sim, u) => { calls.push(['cancel', idOf(u)]); const i = q.indexOf(u); if (i >= 0) q.splice(i, 1); match.delete(u); return { success: true }; },
    state: async (_sim, u) => match.get(u) || { status: null, opponent: null }
  };
  const store = {
    getSettings: () => ({}),
    getAccounts: () => accounts.map(a => ({ id: a.id, name: a.id })),
    getAccountProfile: () => ({ accounts: Object.fromEntries(accounts.map(a => [a.id, { userId: uid(a.id) }])) }),
    getDailyRoutine: () => ({ accounts: Object.fromEntries(accounts.map(a => [a.id, { tasks: { list: [{ key: 'x', alliance: Boolean(alliance[a.id]) }] } }])) })
  };
  const roles = Object.fromEntries(accounts.map(a => [a.id, a.role]));
  const paused = [];
  const pair = new PairPlay({
    kind: 'pvp', store, sessions: null, createSocket: null, roleOf: id => roles[id], ops,
    pauseAccounts: async ids => { paused.push(...ids); return async () => {}; },
    rating: async ids => new Map(ids.filter(id => r.has(id)).map(id => [id, { r: r.get(id), left: 10 }])),
    timing: { pairWaitMs: 50, pollMs: 5, ...timing }
  });
  pair._ready = async p => { if (!p.inRun && !p.paused) { p.paused = true; paused.push(p.id); } p.sim = {}; return p; };
  const mainTurn = async id => {
    const h = await pair.before(id);
    await ops.find({}, uid(id));
    return { h, met: await pair.after(h, {}, uid(id)) };
  };
  return { pair, calls, mainTurn, paused, match, uid, q };
}

test('pairing: the closest Dummy enters first and the main meets it; a Dummy outside the run gets its Auto Play paused', async () => {
  const s = setup({
    accounts: [{ id: 'M', role: 'side' }, { id: 'D1', role: 'dummy' }, { id: 'D2', role: 'dummy' }, { id: 'S1', role: 'spender' }],
    ratings: { M: 700, D1: 100, D2: 620, S1: 690 }
  });
  const plan = await s.pair.prepare(['M']);
  assert.deepEqual([...plan.mains], ['M']);
  const { h, met } = await s.mainTurn('M');
  assert.equal(h.p.id, 'D2', 'a Dummy before a Harcayıcı, the closest one');
  assert.equal(met, 'ours');
  assert.equal(s.match.get(s.uid('M')).opponent, s.uid('D2'));
  assert.deepEqual(s.paused, ['D2']);
  assert.equal(s.pair.stats.ours, 1);
});

test('pairing: no Dummy close enough → it leaves the queue and a Harcayıcı without alliance is tried; one in an alliance never', async () => {
  const s = setup({
    accounts: [{ id: 'M', role: 'side' }, { id: 'D1', role: 'dummy' }, { id: 'S1', role: 'spender' }, { id: 'S2', role: 'spender' }],
    ratings: { M: 700, D1: 300, S1: 680, S2: 700 },
    alliance: { S2: true }
  });
  await s.pair.prepare(['M']);
  const first = await s.mainTurn('M');
  assert.equal(first.h.p.id, 'D1');
  assert.equal(first.met, 'none');
  assert.ok(s.calls.some(c => c[0] === 'cancel' && c[1] === 'D1'), 'the Dummy left the queue');
  // the main is still waiting (normal play); its next match tries the Harcayıcı
  s.match.delete(s.uid('M'));
  s.q.splice(s.q.indexOf(s.uid('M')), 1);
  const second = await (async () => { const h = await s.pair.before('M'); return h; })();
  assert.equal(second.p.id, 'S1', 'not the Dummy again, not the one in an alliance');
  await s.pair.abandon(second);
});

test('pairing: a partner the game paired with somebody else is replaced; no fitting partner → the main plays as before', async () => {
  const s = setup({
    accounts: [{ id: 'M', role: 'side' }, { id: 'D1', role: 'dummy' }, { id: 'D2', role: 'dummy' }],
    ratings: { M: 700, D1: 650, D2: 640 },
    stranger: { id: 'X', r: 655 }
  });
  await s.pair.prepare(['M']);
  const { h, met } = await s.mainTurn('M');
  assert.equal(h.p.id, 'D2', 'D1 met the stranger first');
  assert.equal(met, 'ours');
  const none = setup({ accounts: [{ id: 'M', role: 'side' }, { id: 'K', role: 'customer' }], ratings: { M: 700, K: 0 } });
  const plan = await none.pair.prepare(['M']);
  assert.equal(plan.mains.size, 0);
  assert.equal(await none.pair.before('M'), null);
});

test('pairing: partners inside the run are held until the mains are done; off in the settings → nothing changes', async () => {
  const s = setup({
    accounts: [{ id: 'M', role: 'side' }, { id: 'S1', role: 'spender' }, { id: 'S2', role: 'spender' }, { id: 'S3', role: 'spender' }],
    ratings: { M: 700, S1: 690, S2: 680, S3: 100 }
  });
  const plan = await s.pair.prepare(['M', 'S1', 'S2', 'S3']);
  assert.deepEqual([...plan.reserved].sort(), ['S1', 'S2']);
  assert.ok(s.pair.isHeld('S1'));
  let released = false;
  s.pair.mainsDone.then(() => { released = true; });
  s.pair.mainDone('M');
  await new Promise(r => setTimeout(r, 0));
  assert.ok(released && !s.pair.isHeld('S1'));
  const off = setup({ accounts: [{ id: 'M', role: 'side' }, { id: 'D', role: 'dummy' }], ratings: { M: 700, D: 690 } });
  off.pair.store.getSettings = () => ({ pairOwnAccounts: false });
  assert.equal((await off.pair.prepare(['M'])).mains.size, 0);
});

test('pairing: a main never waits long in the line (2026-12-26: the main account sat on "searching"); no free partner → plays at once', async () => {
  const s = setup({
    accounts: [{ id: 'M1', role: 'side' }, { id: 'M2', role: 'side' }, { id: 'M3', role: 'side' }, { id: 'D1', role: 'dummy' }, { id: 'D2', role: 'dummy' }],
    ratings: { M1: 500, M2: 510, M3: 520, D1: 1500, D2: 1600 }, timing: { lockWaitMs: 40 }
  });
  await s.pair.prepare(['M1', 'M2', 'M3']);
  const h1 = await s.pair.before('M1');
  assert.ok(h1, 'M1 has its turn');
  const t0 = Date.now();
  const h2 = await s.pair.before('M2');
  assert.equal(h2, null, 'M2 does not wait behind M1 for long');
  assert.ok(Date.now() - t0 < 500);
  await s.pair.abandon(h1);
  const h3 = await s.pair.before('M3');
  assert.ok(h3, 'the line goes on after M1');
  await s.pair.abandon(h3);
  // every partner busy: no waiting at all
  for (const p of s.pair.partners.values()) p.busyUntil = Date.now() + 60000;
  const t1 = Date.now();
  assert.equal(await s.pair.before('M2'), null);
  assert.ok(Date.now() - t1 < 20);
  assert.equal(s.pair.stats.skipped, 2);
});
