const test = require('node:test');
const assert = require('node:assert/strict');
const { estimate } = require('../src/main/services/synthesis-estimate.cjs');

test('synthesis estimate: team groups of 4 per level, No Team needs 4 different players, X left out', () => {
  const players = [
    { playerId: 'a', cards: { 1: 9 } },                     // 2 team syntheses 1★→2★, then 2★ cards: 2 → none
    { playerId: 'b', cards: { 2: 4 } },                     // one 2★→3★ (75 %)
    { playerId: 'n1', noTeam: true, cards: { 1: 2 } },
    { playerId: 'n2', noTeam: true, cards: { 1: 1 } },
    { playerId: 'n3', noTeam: true, cards: { 1: 1 } },
    { playerId: 'n4', noTeam: true, cards: { 1: 1 } },      // 4 different → 1 No Team synthesis (n1's 2nd card stays alone)
    { playerId: 'x', x: true, noTeam: true, cards: { 1: 40 } }
  ];
  const e = estimate(players, { runs: 20 });
  assert.equal(e.noTeam[1], 1);
  assert.equal(e.team[1], 2);
  assert.equal(e.team[2], 1);
  assert.equal(e.noTeam[2], 0);
});

test('synthesis estimate: "5★ as No Team" moves the cards of 5★ players to No Team', () => {
  const players = ['p', 'q', 'r', 's'].map(id => ({ playerId: id, stars: 5, cards: { 1: 1 } }));
  assert.equal(estimate(players).noTeam[1], 0);
  assert.equal(estimate(players, { maxedAsNoTeam: true }).noTeam[1], 1);
});

test('synthesis estimate: customer star limit (4★+) counts the cards of 4★ and 5★ players as No Team', () => {
  const players = [{ playerId: 'p', stars: 4 }, { playerId: 'q', stars: 5 }, { playerId: 'r', stars: 4 }, { playerId: 's', stars: 3 }].map(p => ({ ...p, cards: { 1: 1 } }));
  assert.equal(estimate(players, { maxedAsNoTeam: true }).noTeam[1], 0);
  assert.equal(estimate(players, { maxedAsNoTeam: true, minStars: 3 }).noTeam[1], 1);
});
