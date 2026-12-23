const { test } = require('node:test');
const assert = require('node:assert/strict');
const { adviseTeam, margin, sideRate, score, BetaLearner, GAME_S, HALF_S } = require('../src/main/services/rotation-plan.cjs');

// a whole match, the planner asked every 30 game seconds (one substitution per ask)
function play(team, rotate) {
  const slots = team.aces.map((a, i) => ({ slot: 'S' + i, aceOn: true, restsLeft: 2, a: { ...a, s: 100 }, b: { ...team.bench[i], s: 100 } }));
  const tos = [HALF_S + 60, HALF_S + 120, HALF_S + 180];
  const env = { beta: team.beta, flatOff: team.flat, flatDef: team.flat, opp: team.opp };
  let v = 0; const moves = [];
  for (let t = 0; t < GAME_S; t += 30) {
    if (rotate) {
      const lastBack = GAME_S - (60 + (slots.filter(x => !x.aceOn).length + 1) * 20) - 60;
      const adv = adviseTeam({ ...env, t0: t, rec: 0.016, lastBack, timeouts: tos.filter(x => x > t), fixed: [], slots });
      for (const a of adv) if (a.backAt != null) slots.find(y => y.slot === a.slot).backAt = a.backAt;
      const pick = adv.filter(a => a.act).sort((a, b) => b.gain - a.gain)[0];
      if (pick) { const x = slots.find(y => y.slot === pick.slot); if (pick.act === 'out') { x.aceOn = false; x.restsLeft--; } else x.aceOn = true; moves.push([pick.act, pick.slot, t]); }
    }
    v += margin(slots.map(x => (x.aceOn ? x.a : x.b)), env) * 0.5;
    for (const x of slots) { if (x.aceOn) { x.a.s = Math.max(1, x.a.s - x.a.d * 30); x.b.s = Math.min(100, x.b.s + 0.48); } else { x.b.s = Math.max(1, x.b.s - x.b.d * 30); x.a.s = Math.min(100, x.a.s + 0.48); } }
    const add = (t < HALF_S && t + 30 >= HALF_S ? 10 : 0) + 5 * tos.filter(x => x >= t && x < t + 30).length;
    for (const x of slots) { x.a.s = Math.min(100, x.a.s + add); x.b.s = Math.min(100, x.b.s + add); }
  }
  return { v, moves, end: slots.every(x => x.aceOn) };
}
const half = (t, d) => ({ off: t / 2, def: t / 2, d });
const D = [0.065, 0.045, 0.035, 0.03, 0.025];
// the account with heavy equipment (2026-12-23 live numbers): its shown power hardly falls
const MAIN = { beta: 0.004, flat: 1400, opp: { TO: 3500, TD: 3500, s: 70 }, aces: [1826, 1794, 1261, 893, 673].map((t, i) => half(t, D[i])), bench: [626, 559, 464, 459, 438].map((t, i) => half(t, D[i])) };

test('model (live recording 2026-12-24): scoring follows the power ratio; tired attackers score less, tired defenders let more in; a far stronger side cares half', () => {
  assert.ok(score(-0.4) < score(0) && score(0) < score(0.3) && score(0.3) < score(0.8));
  assert.equal(sideRate(0.3, 100, 100), score(0.3));
  assert.ok(Math.abs(sideRate(0.3, 40, 100) / score(0.3) - 0.7) < 1e-9, '30 below 70 → −30 %');
  assert.ok(sideRate(0.3, 100, 40) > score(0.3), 'tired defenders');
  assert.ok(Math.abs(1 - sideRate(0.8, 40, 100) / score(0.8) - 0.15) < 1e-9, 'x ≥ 0.5: half');
  // the five on court: tired aces of a heavily equipped team are worth less than their shown power says
  const fresh = margin(MAIN.aces.map(a => ({ ...a, s: 100 })), { beta: 0.004, flatOff: 1400, flatDef: 1400, opp: MAIN.opp });
  const tired = margin(MAIN.aces.map(a => ({ ...a, s: 40 })), { beta: 0.004, flatOff: 1400, flatDef: 1400, opp: MAIN.opp });
  const bench = margin(MAIN.bench.map(a => ({ ...a, s: 100 })), { beta: 0.004, flatOff: 1400, flatDef: 1400, opp: MAIN.opp });
  assert.ok(fresh > tired && tired > bench, `${fresh} ${tired} ${bench}`);
});

test('planner: the heavily equipped five is rested now (short rests, at most twice each), ends the match on court and wins more than without rotation', () => {
  const none = play(MAIN, false), r = play(MAIN, true);
  assert.ok(r.moves.length > 0);
  assert.ok(r.v > none.v + 3, `${r.v} vs ${none.v}`);
  assert.equal(r.end, true, 'the aces end the match');
  const outs = {};
  for (const [act, slot, t] of r.moves) {
    if (act === 'out') { outs[slot] = (outs[slot] || 0) + 1; outs[slot + 'at'] = t; }
    else assert.ok(t - outs[slot + 'at'] <= 900, `${slot} rested ${(t - outs[slot + 'at']) / 60} min`);
  }
  for (const k of Object.keys(outs).filter(k => !k.endsWith('at'))) assert.ok(outs[k] <= 2);
});

test('planner: no rest left → stays; past the last return time → back at once', () => {
  const slot = (aceOn, restsLeft) => ({ slot: 'PG', aceOn, restsLeft, a: { off: 900, def: 900, s: 50, d: 0.05 }, b: { off: 300, def: 300, s: 100, d: 0.05 } });
  const o = { beta: 0.004, flatOff: 1400, flatDef: 1400, opp: MAIN.opp, rec: 0.016, lastBack: 2550, timeouts: [], fixed: MAIN.aces.slice(1).map(a => ({ ...a, s: 60 })) };
  assert.equal(adviseTeam({ ...o, t0: 600, slots: [slot(true, 0)] })[0].act, null);
  assert.equal(adviseTeam({ ...o, t0: 2560, slots: [slot(false, 1)] })[0].act, 'back');
});

test('β learner: from team power falls with the same five on court; another five or tactics start over', () => {
  const b = new BetaLearner();
  assert.equal(b.ready, false);
  const players = s => [{ id: 'a', power: 1000, stamina: s }, { id: 'b', power: 500, stamina: s }];
  // team total = 3000 + 0.012 × Σ power × (stamina − 100)
  const total = s => 3000 + 0.012 * 1500 * (s - 100);
  for (let s = 100; s >= 80; s -= 2) b.add({ key: 'k', total: total(s), players: players(s) });
  assert.equal(b.ready, true);
  assert.ok(Math.abs(b.value - 0.012) < 1e-6, String(b.value));
  const c = new BetaLearner(0.004, true);
  assert.equal(c.ready, true, 'known from the last match');
  assert.equal(c.value, 0.004);
  c.add({ key: 'k1', total: 3000, players: players(100) });
  c.add({ key: 'k2', total: 2000, players: players(90) });
  assert.equal(c.n, 0, 'a new key is not a reading');
});
