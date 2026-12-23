const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nextProp, SMALL, MEDIUM } = require('../src/main/services/prop-service.cjs');

test('Props: +30 at 75 or below, +10 above it, until 95 (user 2026-11-06)', () => {
  const both = { [SMALL]: 9, [MEDIUM]: 9 };
  assert.equal(nextProp(95, both), null);
  assert.equal(nextProp(94, both), SMALL, '94 still gets a +10 (waste is fine)');
  assert.equal(nextProp(76, both), SMALL, 'less than 25 missing: +10');
  assert.equal(nextProp(75, both), MEDIUM, '25 missing: +30');
  assert.equal(nextProp(15, both), MEDIUM);
  // the user's examples, played out
  const play = start => { let s = start; const out = []; const left = { ...both }; for (let p; (p = nextProp(s, left));) { left[p]--; out.push(p === MEDIUM ? 30 : 10); s = Math.min(100, s + (p === MEDIUM ? 30 : 10)); } return out.join('-'); };
  assert.equal(play(15), '30-30-30');
  assert.equal(play(55), '30-10');
  assert.equal(play(80), '10-10');
  // the one it needs is gone: the other one, but no +30 above 85
  assert.equal(nextProp(50, { [SMALL]: 5, [MEDIUM]: 0 }), SMALL);
  assert.equal(nextProp(85, { [SMALL]: 0, [MEDIUM]: 5 }), MEDIUM);
  assert.equal(nextProp(86, { [SMALL]: 0, [MEDIUM]: 5 }), null, 'no +30 above 85');
  assert.equal(nextProp(50, { [SMALL]: 0, [MEDIUM]: 0 }), null);
});

test('Props +50 (useBig, user 2026-12-23): one step up the same rule; off by default', () => {
  const { LARGE } = require('../src/main/services/prop-service.cjs');
  const bag = { [SMALL]: 9, [MEDIUM]: 9, [LARGE]: 9 };
  const play = (start, big) => { let s = start; const out = []; const left = { ...bag }; for (let p; (p = nextProp(s, left, big));) { left[p]--; const r = p === LARGE ? 50 : p === MEDIUM ? 30 : 10; out.push(r); s = Math.min(100, s + r); } return out.join('-'); };
  assert.equal(play(15, false), '30-30-30', 'off: never a +50');
  assert.equal(play(15, true), '50-30');
  assert.equal(play(50, true), '50');
  assert.equal(play(55, true), '30-10', 'less than 45 missing: the old rule');
  assert.equal(nextProp(60, { [SMALL]: 0, [MEDIUM]: 0, [LARGE]: 3 }, true), LARGE, 'no +30 / +10 left: +50 at 65 or below');
  assert.equal(nextProp(70, { [SMALL]: 0, [MEDIUM]: 0, [LARGE]: 3 }, true), null);
});

test('Props team drinks (Functional, user 2026-12-23): only when on; the cheapest plan in game TK prices wins', () => {
  const { planTeam, LARGE, FUNC_S, FUNC_M, FUNC_B } = require('../src/main/services/prop-service.cjs');
  const bag = { [SMALL]: 99, [MEDIUM]: 99, [LARGE]: 9, [FUNC_S]: 5, [FUNC_M]: 5, [FUNC_B]: 5 };
  assert.deepEqual(planTeam([60, 55, 70, 65, 50], bag, {}), [], 'off: no team drink');
  assert.deepEqual(planTeam([60, 55, 70, 65, 50], bag, { useFunctional: true }), [FUNC_M]);
  assert.deepEqual(planTeam([70, 70, 70, 70, 95], bag, { useFunctional: true }), [FUNC_S], 'one +25 for all beats four +30s');
  assert.deepEqual(planTeam([20, 25, 30, 15, 10], bag, { useFunctional: true }), [FUNC_B]);
  assert.deepEqual(planTeam([95, 96, 99, 100, 94], bag, { useFunctional: true }), [], 'nobody needs it');
  assert.deepEqual(planTeam([60, 55, 70, 65, 50], { ...bag, [FUNC_M]: 0, [FUNC_B]: 0 }, { useFunctional: true }), [FUNC_S, FUNC_S], 'what the bag has: two +25 beat one +25 and seven waters');
});
