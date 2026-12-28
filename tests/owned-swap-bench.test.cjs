const { test } = require('node:test');
const assert = require('node:assert/strict');
const { OwnedSwap, isFiveError } = require('../src/main/services/owned-swap.cjs');

// a fake registered connection: a roster, the Scout and updatePlayerPositions
function fakeGs(players, { agents = [], funds = 1000 } = {}) {
  const calls = [];
  return {
    calls, players,
    async call(event) {
      if (event === 'equipment:getUserPlayerAndInventory') return { players: players.map(p => ({ ...p })) };
      if (event === 'getUserBasicInfo') return { funds };
      throw new Error('unexpected ' + event);
    },
    async ack(event, payload) {
      calls.push([event, payload]);
      if (event === 'getFreeAgent') return { freeAgents: agents };
      if (event === 'signFreeAgent') { players.push({ playerId: payload.playerId, benchSlot: 1 }); return { success: true }; }
      if (event === 'updatePlayerPositions') {
        for (const p of players) { delete p.slot; delete p.benchSlot; }
        for (const s of payload.starters) players.find(p => p.playerId === s.playerId).slot = s.slot;
        for (const b of payload.bench) players.find(p => p.playerId === b.playerId).benchSlot = b.benchSlot;
        return { success: true };
      }
      throw new Error('unexpected ' + event);
    }
  };
}
const five = () => ['a', 'b', 'c', 'd'].map((id, i) => ({ playerId: id, slot: ['C', 'PF', 'SF', 'SG'][i] }));

test('five-player error text', () => {
  assert.ok(isFiveError('You must have at least 5 players on your team.'));
  assert.ok(isFiveError('Cannot fire player: Team must have more than 5 players'));
  assert.ok(!isFiveError('Please wait 2 seconds'));
});

test('benchFor: 4 + the new one in the starting five → a Scout filler takes his slot and stays', async () => {
  const gs = fakeGs([...five(), { playerId: 'new', slot: 'PG' }], { agents: [{ id: 'pricey', baseSalary: 500 }, { id: 'cheap', baseSalary: 50 }] });
  const r = await new OwnedSwap({ gs, userId: 'u', gapMs: 0 }).benchFor('new');
  assert.equal(r.ok, true);
  assert.equal(gs.players.find(p => p.playerId === 'cheap').slot, 'PG');
  assert.equal(gs.players.find(p => p.playerId === 'new').slot, undefined);
  assert.ok(gs.players.find(p => p.playerId === 'new').benchSlot >= 1);
});

test('benchFor: a bench player is there → swapped, nobody signed; already on the bench → nothing', async () => {
  const gs = fakeGs([...five(), { playerId: 'new', slot: 'PG' }, { playerId: 'b1', benchSlot: 1 }]);
  assert.equal((await new OwnedSwap({ gs, userId: 'u', gapMs: 0 }).benchFor('new')).ok, true);
  assert.equal(gs.players.find(p => p.playerId === 'b1').slot, 'PG');
  assert.ok(!gs.calls.some(c => c[0] === 'signFreeAgent'));
  const n = gs.calls.length;
  assert.equal((await new OwnedSwap({ gs, userId: 'u', gapMs: 0 }).benchFor('new')).ok, true);
  assert.equal(gs.calls.length, n);
});
