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
