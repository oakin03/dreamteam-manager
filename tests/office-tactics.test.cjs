const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { OfficeService, planTacticSwap, tacticMaxed } = require('../src/main/services/office-service.cjs');
const { GameSocket } = require('../src/main/services/game-socket.cjs');

// A fake /socket/: plain emits answer with a reply event through `answer(event, payload)`.
function fakeGame(answer) {
  const calls = [];
  const createSocket = () => {
    const s = new EventEmitter();
    s.connected = true; s.off = s.removeListener; s.close = () => { s.connected = false; };
    const local = (...a) => EventEmitter.prototype.emit.apply(s, a);
    s.emit = (event, payload) => {
      calls.push({ event, payload });
      setImmediate(() => { const r = answer(event, payload); if (r && r.reply) local(r.reply, r.data); });
      return true;
    };
    s.timeout = () => ({ emit: (event, payload, cb) => { calls.push({ event, payload }); setImmediate(() => cb(null, answer(event, payload))); } });
    setImmediate(() => local('connect'));
    return s;
  };
  return { calls, createSocket };
}

const S = (id, name, xp, over = {}) => ({ id, name, learned: true, level: xp >= 6000 ? 'MASTER' : xp >= 4000 ? 'SUPERFINE' : 'BASE', experience: xp, isActive: false, matchBoost: 0.03, beats: [], losesTo: [], ...over });

function world(initial, accounts = [{ id: 'a1', name: 'Pipelne1' }], over = {}) {
  const state = { offense: initial.offense, defense: initial.defense, coach: initial.coach === undefined ? { offense: 'o3', defense: 'd3' } : initial.coach };
  const game = fakeGame((event, p) => {
    if (event === 'getUserStrategies') return { reply: 'userStrategies', data: { offense: state.offense, defense: state.defense } };
    if (event === 'getCoachState') {
      const find = (list, id) => list.find(s => s.id === id);
      const c = state.coach;
      return { reply: 'coachState', data: { coaches: c ? [{ id: 'k1', name: 'Coach', offense: find(state.offense, c.offense), defense: find(state.defense, c.defense) }] : [], selectedCoachId: c ? 'k1' : null, cards: {}, today: {}, training: null } };
    }
    if (event === 'setActiveStrategy') {
      if (over.fail) return { reply: 'strategyActivationError', data: { error: 'Not allowed' } };
      for (const side of ['offense', 'defense']) {
        if (state[side].some(s => s.id === p.strategyId)) state[side] = state[side].map(s => ({ ...s, isActive: s.id === p.strategyId }));
      }
      return { reply: 'strategiesUpdated', data: { offense: state.offense, defense: state.defense } };
    }
    return null;
  });
  const logs = [];
  GameSocket._resetKicks();
  const svc = new OfficeService({
    store: { getAccounts: () => accounts, getSettings: () => over.settings || {} },
    activity: { add: e => logs.push(e) },
    sessions: { get: async () => ({ userId: 'u1', cookieHeader: 'c=1' }) },
    createSocket: game.createSocket, now: () => Date.parse('2026-12-03T12:00:00Z')
  });
  return { svc, game, logs, state };
}
const activeOf = (list) => list.find(s => s.isActive)?.id;

test('tacticMaxed: 4000 XP or SUPERFINE/MASTER counts as maxed', () => {
  assert.equal(tacticMaxed({ xp: 3999, level: 'EXPERT' }), false);
  assert.equal(tacticMaxed({ xp: 4000, level: 'BASE' }), true);
  assert.equal(tacticMaxed({ experience: 10, level: 'SUPERFINE' }), true);
  assert.equal(tacticMaxed({ xp: 6000, level: 'MASTER' }), true);
});

test('plan: a maxed active tactic goes to the open one with the most XP, the other side and a gaining tactic stay', () => {
  const strategies = {
    offense: [{ id: 'o1', xp: 4100, level: 'SUPERFINE', learned: true, active: true }, { id: 'o2', xp: 100, level: 'BASE', learned: true }, { id: 'o3', xp: 3900, level: 'EXPERT', learned: true }, { id: 'o4', xp: 5000, level: 'SUPERFINE', learned: true }, { id: 'o5', xp: 3990, level: 'EXPERT', learned: false }],
    defense: [{ id: 'd1', xp: 500, level: 'BASE', learned: true, active: true }, { id: 'd2', xp: 4000, level: 'SUPERFINE', learned: true }]
  };
  const plan = planTacticSwap(strategies, null);
  assert.equal(plan.offense.to.id, 'o3');   // most XP among learned, not maxed (o5 is not learned)
  assert.equal(plan.offense.why, 'next');
  assert.equal(plan.defense, null);          // still gaining XP
});

test('plan: every tactic of a side maxed -> the coach\'s own tactic, and it stays there', () => {
  const mk = active => ({ offense: [{ id: 'o1', xp: 4000, level: 'SUPERFINE', learned: true, active: active === 'o1' }, { id: 'o2', xp: 4500, level: 'SUPERFINE', learned: true, active: active === 'o2' }], defense: [] });
  const coach = { offense: { id: 'o2' }, defense: { id: 'dx' } };
  const p1 = planTacticSwap(mk('o1'), coach);
  assert.deepEqual([p1.offense.to.id, p1.offense.why], ['o2', 'coach']);
  assert.equal(planTacticSwap(mk('o2'), coach).offense, null);   // already on the coach's tactic
  assert.equal(planTacticSwap(mk('o1'), null).offense, null);    // no coach chosen: untouched
});

test('tacticSwap: activates the swap through setActiveStrategy and logs a counted line', async () => {
  const { svc, game, logs, state } = world({
    offense: [S('o1', 'Pick and Roll', 4000, { isActive: true }), S('o2', 'Run and Gun', 300), S('o3', 'Hawk Entry', 2500)],
    defense: [S('d1', 'Zone', 100, { isActive: true }), S('d2', 'Press', 20), S('d3', 'Lane', 4200)]
  });
  const r = await svc.tacticSwap('a1');
  assert.deepEqual(r.changes.map(c => [c.side, c.to]), [['offense', 'Hawk Entry']]);
  const sets = game.calls.filter(c => c.event === 'setActiveStrategy');
  assert.deepEqual(sets.map(c => c.payload), [{ userId: 'u1', strategyId: 'o3' }]);
  assert.equal(activeOf(state.offense), 'o3');
  assert.equal(activeOf(state.defense), 'd1');
  assert.ok(!game.calls.some(c => c.event === 'register'));
  assert.equal(logs.filter(l => l.code === 'of.tacticOffNext').length, 1);
  assert.equal(svc.info.a1.strategies.offense.find(s => s.active).id, 'o3');   // view refreshed
});

test('tacticSwap: all of a side maxed -> coach tactic; second run changes nothing', async () => {
  const { svc, game, state } = world({
    offense: [S('o1', 'A', 4000, { isActive: true }), S('o2', 'B', 4100), S('o3', 'C', 6000)],
    defense: [S('d1', 'X', 10, { isActive: true }), S('d2', 'Y', 5), S('d3', 'Z', 1)]
  });
  const r1 = await svc.tacticSwap('a1');
  assert.deepEqual(r1.changes.map(c => [c.side, c.to, c.why]), [['offense', 'C', 'coach']]);
  assert.equal(activeOf(state.offense), 'o3');
  const before = game.calls.filter(c => c.event === 'setActiveStrategy').length;
  const r2 = await svc.tacticSwap('a1');
  assert.equal(r2.changes.length, 0);
  assert.equal(game.calls.filter(c => c.event === 'setActiveStrategy').length, before);
});

test('tacticSwapMany: one summary line, an activation error is counted and never aborts the rest', async () => {
  const accounts = [{ id: 'a1', name: 'P1' }, { id: 'a2', name: 'P2' }];
  const { svc, logs } = world({
    offense: [S('o1', 'A', 4000, { isActive: true }), S('o2', 'B', 10), S('o3', 'C', 1)],
    defense: [S('d1', 'X', 10, { isActive: true }), S('d2', 'Y', 5), S('d3', 'Z', 1)]
  }, accounts, { fail: true });
  const sum = await svc.tacticSwapMany(['a1', 'a2']);
  assert.deepEqual(sum, { checked: 0, changed: 0, failed: 2 });
  const lines = logs.filter(l => /^of\.tactics/.test(l.code));
  assert.equal(lines.length, 1);
  assert.equal(lines[0].code, 'of.tacticsFailed');
  assert.equal(lines[0].level, 'warning');
});

test('autoRun: only the ticked accounts are checked, and only every 6 hours', async () => {
  let now = Date.parse('2026-12-03T12:00:00Z');
  const w = world({
    offense: [S('o1', 'A', 4000, { isActive: true }), S('o2', 'B', 10), S('o3', 'C', 1)],
    defense: [S('d1', 'X', 10, { isActive: true }), S('d2', 'Y', 5), S('d3', 'Z', 1)]
  }, [{ id: 'a1', name: 'P1' }, { id: 'a2', name: 'P2' }], { settings: { officeTacticAuto: ['a2'] } });
  w.svc.now = () => now;
  await w.svc.autoRun();
  assert.equal(w.logs.filter(l => l.code === 'of.tacticsDoneAuto').length, 1);
  assert.equal(w.game.calls.filter(c => c.event === 'getUserStrategies').length >= 1, true);
  const n = w.game.calls.length;
  now += 10 * 60 * 1000;
  await w.svc.autoRun();
  assert.equal(w.game.calls.length, n);   // too early: no poll at all
  now += 6 * 60 * 60 * 1000;
  await w.svc.autoRun();
  assert.equal(w.logs.filter(l => l.code === 'of.tacticsDoneAuto').length, 2);
});

test('readTactics: fills the table without touching anything', async () => {
  const { svc, game } = world({
    offense: [S('o1', 'A', 4000, { isActive: true }), S('o2', 'B', 10), S('o3', 'C', 1)],
    defense: [S('d1', 'X', 10, { isActive: true }), S('d2', 'Y', 5), S('d3', 'Z', 1)]
  });
  const snap = await svc.readTactics(['a1']);
  assert.equal(snap.info.a1.strategies.offense.length, 3);
  assert.equal(snap.info.a1.coach.offense.id, 'o3');
  assert.ok(!game.calls.some(c => c.event === 'setActiveStrategy'));
});

test('plan: no active tactic -> Outside Shoot / Combination Defense (spelling tolerant); active side untouched', () => {
  const both = planTacticSwap({
    offense: [S('o1', 'Pick and Roll', 10), S('o2', 'Outside Shoot', 0)],
    defense: [S('d1', 'Zone', 0), S('d2', 'Combination Defence', 0)]
  }, null);
  assert.deepEqual([both.offense.to.id, both.offense.why, both.defense.to.id, both.defense.why], ['o2', 'first', 'd2', 'first']);
  const one = planTacticSwap({
    offense: [S('o1', 'Pick and Roll', 10, { isActive: true }), S('o2', 'Outside Shoot', 0)],
    defense: [S('d1', 'Zone', 0), S('d2', 'Combination Defense', 0)]
  }, null);
  assert.equal(one.offense, null);
  assert.equal(one.defense.to.id, 'd2');
});

test('plan: default tactic missing or not learned -> first learned tactic of the side (fallback)', () => {
  const p = planTacticSwap({
    offense: [S('o1', 'Outside Shoot', 0, { learned: false }), S('o2', 'Run and Gun', 0)],
    defense: [S('d1', 'Zone', 0)]
  }, null);
  assert.deepEqual([p.offense.to.id, p.offense.why, p.defense.to.id, p.defense.why], ['o2', 'firstFallback', 'd1', 'firstFallback']);
});

test('tacticSwapMany: new account gets both defaults, a warning counts the fallback, second run changes nothing', async () => {
  const { svc, game, logs, state } = world({
    offense: [S('o1', 'Pick and Roll', 0), S('o2', 'Outside Shoot', 0)],
    defense: [S('d1', 'Zone', 0), S('d2', 'Press', 0)]
  });
  const r = await svc.tacticSwapMany(['a1']);
  assert.equal(r.changed, 1);
  assert.equal(activeOf(state.offense), 'o2');
  assert.equal(activeOf(state.defense), 'd1');   // no Combination Defense -> first learned
  assert.ok(logs.some(l => l.code === 'of.tacticOffFirst'));
  assert.ok(logs.some(l => l.code === 'of.tacticsFirst' && l.level === 'warning'));
  const sets = game.calls.filter(c => c.event === 'setActiveStrategy').length;
  await svc.tacticSwapMany(['a1']);
  assert.equal(game.calls.filter(c => c.event === 'setActiveStrategy').length, sets);
});
