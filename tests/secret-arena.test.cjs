const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { SecretArenaService, afterResult } = require('../src/main/services/secret-arena-service.cjs');

// Fake game: /socket/ answers secretArena:getData / secretArena:start (registered socket only),
// /simulation-socket/ answers playSecretArenaMatch and getUserActiveMatch. A started match is
// "active" for two polls, then ends with the scripted outcome { win, to }.
function fakeGame({ level = 40, run = null, used = 0, outcomes = [] } = {}) {
  const st = { level, run, used, registered: false, active: 0, played: [], starts: 0, outcomes: [...outcomes], pending: null, now: Date.now() };
  const data = () => ({
    success: true, serverNow: st.now, userLevel: st.level, resetsInSec: 100000,
    rules: { minLevel: 30, stages: 10, durationMs: 7200000, milestoneStages: [4, 7, 10] },
    opponents: [1, 2, 3].map(stage => ({ stage, difficulty: 'NORMAL', enemy: { id: 'e' } })),
    weeklyFree: { used: st.used, max: 1 }, run: st.run
  });
  const createSocket = (_u, options) => {
    const s = new EventEmitter();
    s.connected = true; s.off = s.removeListener; s.close = () => { s.connected = false; };
    const local = (...a) => EventEmitter.prototype.emit.apply(s, a);
    s.emit = (event) => {
      setImmediate(() => {
        if (event === 'register') { st.registered = true; local('registrationSuccess', { success: true }); }
        if (event === 'secretArena:getData') local('secretArena:data', st.registered ? data() : { success: false, error: 'You are not logged in' });
        if (event === 'secretArena:start') {
          st.starts++; st.used = 1;
          st.run = { status: 'IN_PROGRESS', currentStage: 1, highestStage: 1, expiresAt: new Date(st.now + 7200000).toISOString(), matchesPlayed: 0, wins: 0, milestonesGranted: [] };
          local('secretArena:startResult', { success: true, run: st.run });
        }
      });
      return true;
    };
    s.timeout = () => ({ emit: (event, p, cb) => setImmediate(() => {
      if (event === 'getUserActiveMatch') {
        if (st.active > 0) { st.active--; if (st.active === 0) st.pending?.(); return cb(null, { success: true, match: { match_id: 'm' } }); }
        return cb(null, { success: true, match: null });
      }
      if (event === 'playSecretArenaMatch') {
        const o = st.outcomes.shift() || { win: false, to: st.run.currentStage };
        st.played.push({ difficulty: p.difficulty, stage: st.run.currentStage });
        st.active = 2;
        st.pending = () => {
          st.run.matchesPlayed++;
          if (o.win) st.run.wins++;
          st.run.currentStage = Math.min(10, o.to);
          st.run.highestStage = Math.max(st.run.highestStage, st.run.currentStage);
          if (o.cleared) st.run.status = 'CLEARED';
        };
        return cb(null, { success: true, matchId: 'secret-arena-x', server: 1, stage: st.run.currentStage, difficulty: p.difficulty });
      }
      cb(null, { success: false });
    }) });
    setImmediate(() => local('connect'));
    return s;
  };
  return { st, createSocket };
}

function setup(game, config = {}) {
  const logs = [];
  let settings = { secretArena: config };
  const store = {
    getAccounts: () => [{ id: 'a1', name: 'Pipelne' }],
    getAccountProfile: () => ({ accounts: { a1: { userId: 'u1' } } }),
    getSettings: () => settings, saveSettings: v => { settings = v; }
  };
  const svc = new SecretArenaService({ store, activity: { add: e => logs.push(e) }, sessions: { get: async () => ({ userId: 'u1', cookieHeader: 'c=1' }) }, createSocket: game.createSocket, timing: { pollMs: 1, appearGraceMs: 30, matchMaxMs: 5000, resultWaitMs: 1 } });
  return { svc, logs, report: () => settings.secretArenaReport.rows[0] };
}
const L = { dropAfter: 2, stopAfter: 3 };

test('afterResult: 2 losses drop one level and reset the counter, a win resets it, the lowest level keeps playing until 3', () => {
  let s = { difficulty: 'X', streak: 0 };
  s = afterResult(s, false, L); assert.deepEqual(s, { difficulty: 'X', streak: 1, dropped: false, stop: false });
  s = afterResult(s, false, L); assert.deepEqual(s, { difficulty: 'STRONG', streak: 0, dropped: true, stop: false });
  s = afterResult(s, false, L); s = afterResult(s, true, L); assert.equal(s.streak, 0);
  s = afterResult({ difficulty: 'STRONG', streak: 1 }, false, L); assert.equal(s.difficulty, 'NORMAL');
  s = afterResult({ difficulty: 'NORMAL', streak: 0 }, false, L); assert.deepEqual([s.difficulty, s.streak, s.stop], ['NORMAL', 1, false]);
  s = afterResult(s, false, L); assert.deepEqual([s.difficulty, s.streak, s.stop], ['NORMAL', 2, false], 'the lowest level is not dropped and not stopped at 2');
  s = afterResult(s, false, L); assert.deepEqual([s.difficulty, s.streak, s.stop], ['NORMAL', 3, true]);
  // other limits
  assert.equal(afterResult({ difficulty: 'STRONG', streak: 2 }, false, { dropAfter: 4, stopAfter: 5 }).difficulty, 'STRONG');
});

test('Secret Arena starts the run, drops X -> STRONG after 2 losses, and a 2-stage skip is read from the game', async () => {
  const game = fakeGame({ outcomes: [{ win: false, to: 1 }, { win: false, to: 1 }, { win: true, to: 3 }, { win: true, to: 10, cleared: true }] });
  const { svc, logs, report } = setup(game, L);
  await svc.runAndWait({ a1: 'X' });
  assert.ok(game.st.registered, 'getData needs a registered socket');
  assert.equal(game.st.starts, 1);
  assert.deepEqual(game.st.played.map(m => m.difficulty), ['X', 'X', 'STRONG', 'STRONG']);
  assert.deepEqual(game.st.played.map(m => m.stage), [1, 1, 1, 3], 'stage 1 -> 3 after the win: never +1');
  const won = logs.filter(l => l.code === 'sa.matchWon');
  assert.equal(won[0].params.to, 3);
  assert.ok(logs.some(l => l.code === 'sa.dropped' && l.params.from === 'X' && l.params.to === 'STRONG'));
  const r = report();
  assert.deepEqual({ status: r.status, played: r.played, won: r.won, lost: r.lost }, { status: 'cleared', played: 4, won: 2, lost: 2 });
  assert.ok(logs.some(l => l.code === 'sa.summary'));
});

test('Secret Arena stops an account at the lowest level after 3 losses in a row', async () => {
  const game = fakeGame({});
  const { svc, logs, report } = setup(game, L);
  await svc.runAndWait({ a1: 'NORMAL' });
  assert.equal(game.st.played.length, 3);
  assert.ok(game.st.played.every(m => m.difficulty === 'NORMAL'));
  assert.equal(report().status, 'stopLimit');
  assert.ok(logs.some(l => l.code === 'sa.stopLimit' && l.params.losses === 3));
});

test('Secret Arena uses the edited limits (drop after 1, stop after 2) and a win resets the counter', async () => {
  const game = fakeGame({ outcomes: [{ win: false, to: 1 }, { win: true, to: 2 }, { win: false, to: 2 }, { win: false, to: 2 }, { win: false, to: 2 }] });
  const { svc } = setup(game, { dropAfter: 1, stopAfter: 2 });
  await svc.runAndWait({ a1: 'STRONG' });
  // STRONG loss -> NORMAL (reset), win, loss (1), loss (2) -> stop
  assert.deepEqual(game.st.played.map(m => m.difficulty), ['STRONG', 'NORMAL', 'NORMAL', 'NORMAL']);
});

test('Secret Arena skips an account under Lv 30', async () => {
  const game = fakeGame({ level: 25 });
  const { svc, logs, report } = setup(game, L);
  await svc.runAndWait({ a1: 'NORMAL' });
  assert.equal(game.st.played.length, 0);
  assert.equal(game.st.starts, 0);
  assert.equal(report().status, 'locked');
  assert.ok(logs.some(l => l.code === 'sa.skipped'));
});

test('Secret Arena skips an account whose weekly run is finished (cleared, time up, used) and never starts a run', async () => {
  for (const [run, used, reason] of [
    [{ status: 'CLEARED', currentStage: 10 }, 1, 'cleared'],
    [{ status: 'FAILED', currentStage: 4 }, 1, 'timeUp'],
    [{ status: 'IN_PROGRESS', currentStage: 4, expiresAt: new Date(Date.now() - 1000).toISOString() }, 1, 'timeUp'],
    [null, 1, 'used']
  ]) {
    const game = fakeGame({ run, used });
    const { svc, report } = setup(game, L);
    await svc.runAndWait({ a1: 'NORMAL' });
    assert.equal(game.st.played.length, 0, reason);
    assert.equal(game.st.starts, 0, reason);
    assert.deepEqual([report().status, report().reason], ['weeklyDone', reason]);
  }
});

test('Secret Arena continues a run already in progress from the stage the game says', async () => {
  const run = { status: 'IN_PROGRESS', currentStage: 5, highestStage: 5, expiresAt: new Date(Date.now() + 3600000).toISOString(), matchesPlayed: 4, wins: 4, milestonesGranted: [4] };
  const game = fakeGame({ run, used: 1, outcomes: [{ win: true, to: 10, cleared: true }] });
  const { svc, report } = setup(game, L);
  await svc.runAndWait({ a1: 'STRONG' });
  assert.equal(game.st.starts, 0, 'no second start');
  assert.deepEqual(game.st.played.map(m => m.stage), [5]);
  assert.equal(report().status, 'cleared');
});

// ---- Queued start (user 2026-12-03) ----
function queueSetup(ids, busy, { accountMs = 20 } = {}) {
  const logs = [];
  let settings = {};
  const store = {
    getAccounts: () => ids.map(id => ({ id, name: id })),
    getAccountProfile: () => ({ accounts: Object.fromEntries(ids.map(id => [id, { userId: `u-${id}` }])) }),
    getSettings: () => settings, saveSettings: v => { settings = v; }
  };
  const svc = new SecretArenaService({ store, activity: { add: e => logs.push(e) }, sessions: {}, createSocket: () => { throw new Error('no socket in this test'); }, timing: { pollMs: 1, queueTickMs: 5, queueMatchMs: 0 } });
  const events = [];
  const active = new Set();      // userIds with a running match
  svc._activeMatch = async userId => (active.has(userId) ? { match_id: 'pk' } : null);
  svc._account = async id => { events.push(`start:${id}`); svc._row(id, { status: 'playing' }); await new Promise(r => setTimeout(r, accountMs)); svc._row(id, { status: 'cleared' }); events.push(`end:${id}`); };
  return { svc, logs, events, active, report: () => settings.secretArenaReport };
}
const until = async (fn, ms = 3000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 2)); } };

test('Queued start: a free account starts at once, Auto Play waits for its match, another service for its own end; each one alone', async () => {
  const jobs = { a2: 'autoplay', a3: 'boss' };
  const holds = [], released = [], paused = [], resumed = [];
  const busy = {
    of: id => (jobs[id] ? { job: jobs[id] } : null),
    holdAutoPlay: id => { holds.push(id); return () => released.push(id); },
    pauseAutoPlay: async id => { paused.push(id); delete jobs[id]; return () => resumed.push(id); }
  };
  const q = queueSetup(['a1', 'a2', 'a3'], busy);
  q.active.add('u-a2');                          // a2's Auto Play match is still running
  const done = q.svc.runAndWait({ a1: 'NORMAL', a2: 'NORMAL', a3: 'NORMAL' }, { busy });
  await until(() => q.events.includes('start:a1'));
  const rows = q.svc.run.accounts;
  assert.deepEqual([rows.a2.status, rows.a2.waitFor, rows.a3.status, rows.a3.waitFor], ['waiting', 'autoplay', 'waiting', 'boss']);
  await until(() => holds.includes('a2'));
  await until(() => q.events.includes('end:a1'));
  assert.deepEqual(paused, [], 'Auto Play is not stopped while its match runs');
  assert.ok(!q.events.includes('start:a2') && !q.events.includes('start:a3'));
  q.active.delete('u-a2');                       // a2's match is over: pause, start, resume after ITS run
  await until(() => q.events.includes('end:a2'));
  await until(() => resumed.includes('a2'));
  assert.deepEqual(paused, ['a2']);
  assert.ok(released.includes('a2'), 'the hold is let go');
  assert.ok(!q.events.includes('start:a3'), 'a3 still waits for Daily Boss, a2 did not wait for it');
  assert.equal(q.svc.run.accounts.a3.status, 'waiting');
  delete jobs.a3;                                // Daily Boss is done with a3
  await done;
  assert.deepEqual(q.events, ['start:a1', 'end:a1', 'start:a2', 'end:a2', 'start:a3', 'end:a3']);
  assert.deepEqual(paused, ['a2'], 'no Auto Play to pause on a3');
  assert.ok(q.report().rows.every(r => r.status === 'cleared'));
  assert.ok(q.logs.some(l => l.code === 'sa.queued' && l.params.count === 2));
});

test('Queued start: a job changing from a service to Auto Play is followed; Stop lets every waiting account go', async () => {
  const jobs = { a1: 'tower' };
  const released = [], resumed = [];
  const busy = { of: id => (jobs[id] ? { job: jobs[id] } : null), holdAutoPlay: id => () => released.push(id), pauseAutoPlay: async () => () => resumed.push('x') };
  const q = queueSetup(['a1'], busy);
  q.active.add('u-a1');
  const done = q.svc.runAndWait({ a1: 'NORMAL' }, { busy });
  await until(() => q.svc.run?.accounts?.a1?.waitFor === 'tower');
  jobs.a1 = 'autoplay';
  await until(() => q.svc.run.accounts.a1.waitFor === 'autoplay');
  assert.ok(q.svc.usesAccount('a1'), 'a waiting account counts as used (another service gives its Auto Play back later)');
  q.svc.stop();
  await done;
  assert.deepEqual(released, ['a1']);
  assert.deepEqual(resumed, [], 'never paused, nothing to resume');
  assert.equal(q.report().rows[0].status, 'stopped');
  assert.equal(q.events.length, 0);
});

test('Queued start: with nothing busy it is the plain run (all start at once)', async () => {
  const busy = { of: () => null, holdAutoPlay: () => null, pauseAutoPlay: async () => null };
  const q = queueSetup(['a1', 'a2'], busy, { accountMs: 30 });
  await q.svc.runAndWait({ a1: 'NORMAL', a2: 'NORMAL' }, { busy });
  assert.deepEqual(q.events.slice(0, 2).sort(), ['start:a1', 'start:a2']);
  assert.ok(!q.logs.some(l => l.code === 'sa.queued'));
});

test('Queued start with the fake game: Auto Play account plays after its running match ends', async () => {
  const game = fakeGame({ outcomes: [{ win: true, to: 10, cleared: true }] });
  game.st.active = 3;   // Auto Play's PK match: active for 3 more reads
  const { svc, report } = setup(game, L);
  svc.timing.queueTickMs = 5; svc.timing.queueMatchMs = 0;
  let job = 'autoplay';
  const order = [];
  const busy = { of: () => (job ? { job } : null), holdAutoPlay: () => () => order.push('release'), pauseAutoPlay: async () => { order.push(`pause@${game.st.active}`); job = null; return () => order.push('resume'); } };
  await svc.runAndWait({ a1: 'NORMAL' }, { busy });
  assert.deepEqual(order, ['pause@0', 'release', 'resume']);
  assert.equal(game.st.played.length, 1);
  assert.equal(report().status, 'cleared');
});
