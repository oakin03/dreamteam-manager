const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CAP, handleInjury } = require('../src/main/services/injury-guard.cjs');
const { TowerService } = require('../src/main/services/tower-service.cjs');

const CAP_MSG = 'Your team is over the salary cap. Total: 9000 Cap: 8800';

test('over the salary cap: a match mode waits and tries again (no stop) for up to 15 min; Auto Play keeps its own handling', async () => {
  const keep = { ...CAP };
  CAP.waitMs = 5;
  try {
    assert.equal(await handleInjury('acc1', CAP_MSG, 'Tower'), true, 'waited, try again');
    assert.equal(await handleInjury('acc1', CAP_MSG, 'PVP'), true);
    assert.equal(await handleInjury('acc2', CAP_MSG, 'Auto Play'), null, 'Auto Play: not here');
    CAP.giveUpMs = 0;   // the spell is over the limit: the caller's own cap handling
    assert.equal(await handleInjury('acc3', CAP_MSG, 'Daily Boss'), null);
    CAP.giveUpMs = keep.giveUpMs;
    const c = new AbortController();
    CAP.waitMs = 10000;
    const p = handleInjury('acc4', CAP_MSG, 'Go-up', c.signal);
    c.abort();
    await assert.rejects(p, e => e.name === 'AbortError', 'Stop is not held up by the wait');
  } finally { Object.assign(CAP, keep); }
});

test('Tower: a run started again (account borrowed by another service) keeps the losses in a row and a tower given up', () => {
  const store = { getAccounts: () => [{ id: 'a', name: 'A' }], getSettings: () => ({}) };
  const t = new TowerService({ store, activity: { add() {} }, sessions: {}, createSocket: () => null, onChanged() {} });
  const data = { modes: [{ id: 'm1', name: 'Challenger Mode', sortOrder: 0 }, { id: 'm2', name: 'Threat Mode', sortOrder: 1 }], userProgress: { m1: { currentFloor: 7 }, m2: { currentFloor: 3 } }, floorsByMode: {} };
  const fresh = (carry = true) => { t.run = { carry, accounts: { a: { accountId: 'a', towers: [], wins: 0, losses: 0 } } }; };
  fresh();
  t._applyData('a', data, true);
  const [c, th] = t.run.accounts.a.towers;
  c.streak = 1; c.losses = 1;
  th.streak = 2; th.state = 'stopped'; th.reason = 'losses';
  t._keep('a');
  fresh();   // the new run
  t._applyData('a', data, true);
  const [c2, th2] = t.run.accounts.a.towers;
  assert.equal(c2.streak, 1, 'losses in a row go on');
  assert.equal(th2.state, 'stopped', 'given up stays given up');
  // a start by the user begins fresh
  t._keep('a');
  fresh(false);
  t._applyData('a', data, true);
  assert.equal(t.run.accounts.a.towers[1].state, 'active');
  assert.equal(t.run.accounts.a.towers[1].streak, 0);
  // a floor that changed meanwhile (won by hand) starts the count again
  fresh();
  t._applyData('a', { ...data, userProgress: { m1: { currentFloor: 8 }, m2: { currentFloor: 3 } } }, true);
  assert.equal(t.run.accounts.a.towers[0].streak, 0);
});
