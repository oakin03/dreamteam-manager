const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeTime, nextEndAt, EndTimer } = require('../src/main/services/end-time.cjs');
const { ScoutHunter } = require('../src/main/services/scout-hunter.cjs');
const { AutoTradeEngine } = require('../src/main/services/auto-trade-engine.cjs');
const { CardFactoryMulti } = require('../src/main/services/card-factory-service.cjs');
const { createWorld, player } = require('./fake-trade-game.cjs');

// "Bitiş saati" (user 2026-12-03): the service stops by itself when the system clock reaches HH:MM.
const at = (h, m = 0, day = 3) => new Date(2026, 11, day, h, m, 0, 0).getTime();
const wait = ms => new Promise(r => setTimeout(r, ms));

test('end time: HH:MM is normalised, junk is refused', () => {
  assert.equal(normalizeTime('9:05'), '09:05');
  assert.equal(normalizeTime('21:30'), '21:30');
  assert.equal(normalizeTime('24:00'), null);
  assert.equal(normalizeTime('12:60'), null);
  assert.equal(normalizeTime(''), null);
  assert.equal(normalizeTime(null), null);
});

test('end time: a time still ahead is today, an earlier one rolls over to tomorrow', () => {
  assert.equal(nextEndAt('21:30', at(20, 0)), at(21, 30));
  assert.equal(nextEndAt('19:00', at(20, 0)), at(19, 0, 4));
  assert.equal(nextEndAt('20:00', at(20, 0)), at(20, 0, 4), 'exactly now counts as passed');
  assert.equal(nextEndAt('', at(20, 0)), null);
});

test('EndTimer: fires once at the end moment, a passed one fires right away, clearing cancels', async () => {
  let t = at(20, 0);
  const timers = [];
  const fired = [];
  const timer = new EndTimer({ now: () => t, onFire: a => fired.push(a), setTimer: (fn, ms) => { const h = { fn, ms, off: false, unref() {} }; timers.push(h); return h; }, clearTimer: h => { h.off = true; } });
  timer.set(at(21, 30));
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 90 * 60e3);
  t = at(21, 30); timers[0].fn();
  assert.deepEqual(fired, [at(21, 30)]);
  assert.equal(timer.endAt, null);
  // changing re-arms: the old timer is cancelled
  timer.set(at(22, 0)); timer.set(at(23, 0));
  assert.ok(timers[1].off && !timers[2].off);
  // clearing cancels
  timer.clear();
  assert.ok(timers[2].off && timer.endAt === null);
  // passed moment: delay 0
  timer.set(at(10, 0));
  assert.equal(timers[3].ms, 0);
});

// ---------- Scout Avcısı ----------
function hunter(extra = {}, now = () => at(20, 0)) {
  let data = { watch: [{ playerId: 'p1', name: 'P1', enabled: true }], running: false, warnings: [], ...extra };
  const logs = [];
  const store = {
    getAccounts: () => [{ id: 'M', name: 'M' }], getAccountProfile: () => ({ accounts: {} }),
    getScoutHunter: () => data, saveScoutHunter: v => { data = JSON.parse(JSON.stringify(v)); }, getPlayersData: () => ({ players: [] })
  };
  const svc = new ScoutHunter({ store, activity: { add: e => logs.push(e) }, sessions: {}, friendNet: { closeAll() {} }, createSocket: () => null, now, tickMs: 1e9 });
  svc.tick = async () => {}; svc._runWaiting = async () => {};
  return { svc, logs, data: () => data };
}

test('Scout Avcısı: stops at the end time like a plain Stop, keeps the waiting list, logs one line', () => {
  const { svc, logs, data } = hunter({ waiting: [{ key: 'w1' }] });
  svc.start({ endTime: '21:30' });
  assert.equal(svc.snapshot().endAt, at(21, 30));
  assert.equal(svc.snapshot().endTime, '21:30');
  svc._end.fire();
  assert.equal(svc.snapshot().running, false);
  assert.equal(data().running, false);
  assert.equal(data().endAt, null);
  assert.equal(data().waiting.length, 1, 'the waiting list is kept');
  assert.equal(data().endTime, null, 'a used end time empties the box (user 2026-12-04)');
  const line = logs.filter(l => l.code === 'sh.endReached');
  assert.equal(line.length, 1);
  assert.equal(line[0].taskName, 'Scout Avcısı');
  assert.match(line[0].message, /21:30/);
});

test('Scout Avcısı: an earlier time means tomorrow; changing re-arms, clearing cancels', () => {
  const { svc } = hunter();
  svc.start({ endTime: '19:00' });
  assert.equal(svc.snapshot().endAt, at(19, 0, 4));
  svc.setEndTime('22:15');
  assert.equal(svc.snapshot().endAt, at(22, 15));
  svc.setEndTime('');
  assert.equal(svc.snapshot().endAt, null);
  assert.equal(svc._end.handle, null, 'no timer left');
  svc.stop();
});

test('Scout Avcısı: the end time set while stopped is remembered and used by the next Start', () => {
  const { svc } = hunter();
  svc.setEndTime('21:00');
  assert.equal(svc.snapshot().endTime, '21:00');
  assert.equal(svc.snapshot().endAt, null, 'nothing is armed while stopped');
  svc.start();
  assert.equal(svc.snapshot().endAt, at(21, 0));
  svc.stop();
});

test('Scout Avcısı: after an app restart the saved end moment still applies (passed while closed: stops right away)', async () => {
  const { svc, logs, data } = hunter({ running: true, endTime: '21:30', endAt: at(19, 0) });
  svc.resumeIfRunning();
  await wait(30);
  assert.equal(svc.snapshot().running, false);
  assert.equal(data().running, false);
  assert.ok(logs.some(l => l.code === 'sh.endReached'));
  // still ahead: it keeps running with the saved moment
  const b = hunter({ running: true, endTime: '23:00', endAt: at(23, 0) });
  b.svc.resumeIfRunning();
  assert.equal(b.svc.snapshot().running, true);
  assert.equal(b.svc.snapshot().endAt, at(23, 0));
  b.svc.stop();
});

test('Scout Avcısı: the user\'s Stop cancels the timer; a pause (remember: false) keeps the saved moment', () => {
  const { svc, data } = hunter();
  svc.start({ endTime: '21:30' });
  svc.stop({ remember: false });
  assert.equal(svc._end.handle, null);
  assert.equal(data().endAt, at(21, 30), 'resumes with the same moment');
  svc.resumeIfRunning();
  assert.equal(svc.snapshot().endAt, at(21, 30));
  svc.stop();
  assert.equal(data().endAt, null);
});

// ---------- Auto Trade ----------
function engineOf(now = () => at(20, 0)) {
  let mem = null;
  const logs = [];
  const store = {
    getAccounts: () => [{ id: 'M', name: 'M' }, { id: 'A', name: 'A' }], getAccountProfile: () => ({ mainAccountId: 'M', accounts: {} }),
    getAutoTrade2: () => mem, saveAutoTrade2: v => { mem = JSON.parse(JSON.stringify(v)); }, getSettings: () => ({}), saveSettings() {},
    getCardRoles: () => [], getCardMetadata: () => ({ players: {} }), getCards: () => ({ players: {} }), getPlayersData: () => null
  };
  const engine = new AutoTradeEngine({ store, credentials: { encryptSecret: s => s, decryptSecret: s => s }, activity: { add: e => logs.push(e) }, onChanged() {}, sessions: {}, createSocket: () => null, now, timing: { stepMs: 0 } });
  // a run that only waits for the stop
  engine._run = signal => new Promise((_, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  engine._wrapUp = async () => {};
  engine._closeAll = () => {};
  return { engine, logs, mem: () => mem };
}
const runState = (cfg, status = 'stopped') => ({ id: 'r', status, config: { accountIds: ['M', 'A'], mainId: 'M', ...cfg }, accounts: {}, stoppedBy: 'user' });

test('Auto Trade: stops at the end time like the Stop button and logs one line', async () => {
  const { engine, logs } = engineOf();
  engine.state = runState({ endTime: '21:30', endAt: at(21, 30) });
  engine.continue();
  assert.equal(engine.snapshot().run.config.endAt, at(21, 30));
  engine._end.fire();
  await engine.done;
  assert.equal(engine.state.status, 'stopped');
  assert.equal(engine.state.stoppedBy, 'user');
  assert.equal(engine.state.config.endAt, null, 'the moment is dropped when the run ends');
  assert.equal(engine.lastConfig.endTime, null, 'a used end time empties the box (user 2026-12-04)');
  assert.equal(engine._end.handle, null);
  const line = logs.filter(l => l.code === 'at2.endReached');
  assert.equal(line.length, 1);
  assert.match(line[0].message, /21:30/);
});

test('Auto Trade: changing the time while running re-arms, clearing cancels, next-day rollover', async () => {
  const { engine } = engineOf();
  engine.state = runState({ endTime: '21:30', endAt: at(21, 30) });
  engine.continue();
  engine.setEndTime('19:00');
  assert.equal(engine.state.config.endAt, at(19, 0, 4));
  assert.equal(engine._end.endAt, at(19, 0, 4));
  assert.equal(engine.lastConfig.endTime, '19:00', 'remembered for the next Start');
  engine.setEndTime('');
  assert.equal(engine.state.config.endAt, null);
  assert.equal(engine._end.handle, null);
  await engine.stop();
});

test('Auto Trade: Continue after an app restart keeps a saved moment (passed = stops right away); a cleared one is read again', async () => {
  const a = engineOf();
  a.engine.state = runState({ endTime: '21:30', endAt: at(19, 0) });
  a.engine.continue();
  await wait(30);
  await a.engine.done;
  assert.equal(a.engine.state.status, 'stopped');
  assert.ok(a.logs.some(l => l.code === 'at2.endReached'), 'stopped by the passed end time');
  // the moment was cleared by the earlier stop: Continue reads the clock again (next occurrence)
  const b = engineOf();
  b.engine.state = runState({ endTime: '21:30', endAt: null });
  b.engine.continue();
  assert.equal(b.engine.state.config.endAt, at(21, 30));
  await b.engine.stop();
  // no end time at all: nothing is armed
  const c = engineOf();
  c.engine.state = runState({ endTime: null, endAt: null });
  c.engine.continue();
  assert.equal(c.engine._end.handle, null);
  await c.engine.stop();
});

test('Auto Trade: a task that steps the run aside keeps the end moment', async () => {
  const { engine } = engineOf();
  engine.state = runState({ endTime: '21:30', endAt: at(21, 30) });
  engine.continue();
  await engine.stop({ hard: false });
  assert.equal(engine.state.stoppedBy, 'task');
  assert.equal(engine.state.config.endAt, at(21, 30));
  assert.equal(engine._end.handle, null);
  engine.resumeAfterTask();
  assert.equal(engine._end.endAt, at(21, 30));
  await engine.stop();
});

// ---------- Kart Fabrikası ----------
function factory(now = () => at(20, 0)) {
  const { world, createSocket } = createWorld({
    T: { funds: 1000000, lists: [[]] },
    A: { funds: 5000, lists: [[player('a1', 40)]] }
  });
  const accs = [{ id: 'T', name: 'T' }, { id: 'A', name: 'A' }];
  let saved = null;
  const logs = [];
  const store = {
    getAccounts: () => accs, getAccountProfile: () => ({ accounts: { T: { userId: 'T' }, A: { userId: 'A' } } }),
    getCardFactory: () => saved, saveCardFactory: v => { saved = JSON.parse(JSON.stringify(v)); }
  };
  const multi = new CardFactoryMulti({ store, activity: { add: e => logs.push(e) }, sessions: { get: async a => ({ userId: a.id, cookieHeader: 'c' }) }, createSocket, friendNet: null, onChanged() {}, now, timing: { stepMs: 0, idleMs: 20 } });
  return { multi, logs, world };
}
const cfg = extra => ({ targetIds: ['T'], targetId: 'T', sideIds: ['A'], maxPrice: 70, goal: 500, parallel: 1, ...extra });

test('Kart Fabrikası: stops at the end time like Stop (the count is kept) and logs one line', async () => {
  const { multi, logs } = factory();
  await multi.start(cfg({ endTime: '21:30' }));
  assert.equal(multi.snapshot().endAt, at(21, 30));
  assert.equal(multi.snapshot().config.endTime, '21:30');
  assert.ok(multi.isRunning());
  multi._end.fire();
  await multi.done;
  assert.equal(multi.isRunning(), false);
  assert.equal(multi.snapshot().targets[0].run.status, 'stopped');
  assert.equal(multi.snapshot().endAt, null);
  const line = logs.filter(l => l.code === 'cf.endReached');
  assert.equal(line.length, 1);
  assert.equal(line[0].taskName, 'Kart Fabrikası');
});

test('Kart Fabrikası: next-day rollover, change re-arms, clearing cancels, Stop cancels, a pause keeps the moment', async () => {
  const { multi } = factory();
  await multi.start(cfg({ endTime: '19:00' }));
  assert.equal(multi.snapshot().endAt, at(19, 0, 4));
  multi.setEndTime('22:00');
  assert.equal(multi.snapshot().endAt, at(22, 0));
  multi.setEndTime('');
  assert.equal(multi.snapshot().endAt, null);
  assert.equal(multi._end.handle, null);
  multi.setEndTime('22:00');
  multi.stop({ keepEnd: true });
  await multi.done;
  assert.equal(multi._end.endAt, at(22, 0), 'another task stepped it aside: same moment after the restart');
  await multi.start(cfg({ endTime: '22:00' }));
  assert.equal(multi.snapshot().endAt, at(22, 0));
  multi.stop();
  await multi.done;
  assert.equal(multi._end.handle, null);
});
