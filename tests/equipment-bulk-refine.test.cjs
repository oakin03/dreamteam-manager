const { test } = require('node:test');
const assert = require('node:assert/strict');
const { refineBatchOrder, convertPlan } = require('../src/main/services/equipment-service.cjs');

const piece = (id, rarity, refineLevel = 0, extra = {}) => ({ id, refineLevel, item: { name: id, type: 'JERSEY', rarity, ...extra } });

test('bulk refine order: Mythic, then Exclusive, then Legendary, then Epic; worn first', () => {
  const raw = {
    players: [{ playerId: 'p1', jerseyInventoryId: 'L-worn' }, { playerId: 'p2', shoesInventoryId: 'E1' }],
    inventory: [piece('E1', 'EPIC', 3), piece('L-bag', 'LEGENDARY', 4), piece('L-worn', 'LEGENDARY', 1), piece('X', 'LEGENDARY', 0, { exclusivePlayerId: 'p9' }), piece('M', 'MYTHIC', 0), piece('R', 'RARE', 9)]
  };
  assert.deepEqual(refineBatchOrder(raw, 'EPIC', { worn: false }).map(g => g.id), ['M', 'X', 'L-worn', 'L-bag', 'E1']);
  assert.deepEqual(refineBatchOrder(raw, 'LEGENDARY', { worn: false }).map(g => g.id), ['M', 'X', 'L-worn', 'L-bag']);
  assert.deepEqual(refineBatchOrder(raw, 'EXCLUSIVE', { worn: false }).map(g => g.id), ['M', 'X']);
  assert.deepEqual(refineBatchOrder(raw, 'EPIC', { worn: true }).map(g => g.id), ['L-worn', 'E1']);
});

test('bulk convert plan: max per rarity, all = every full 5', () => {
  assert.deepEqual(convertPlan({ COMMON: 1234, RARE: 49, EPIC: 4 }, { COMMON: 'all', RARE: 3, EPIC: 'all', LEGENDARY: 5 }), [{ rarity: 'COMMON', count: 246 }, { rarity: 'RARE', count: 3 }]);
  assert.deepEqual(convertPlan({ COMMON: 100 }, { COMMON: 0 }), []);
});

test('wearable quality by account level: Epic 20, Legendary 40, Mythic 60 (and A- rating for Epic+)', () => {
  const { rarityCap } = require('../src/main/services/equipment-service.cjs');
  assert.equal(rarityCap({ grade: 0, accountLevel: 15 }), 'RARE');
  assert.equal(rarityCap({ grade: 0, accountLevel: 30 }), 'EPIC');
  assert.equal(rarityCap({ grade: 0, accountLevel: 45 }), 'LEGENDARY');
  assert.equal(rarityCap({ grade: 0, accountLevel: 60 }), null);
  assert.equal(rarityCap({ grade: 0, accountLevel: 0 }), null);
  assert.equal(rarityCap({ grade: 1, accountLevel: 70 }), 'RARE'); // below A-
});

const gearItem = (id, itemId, type, rarity, extra = {}) => ({ id, itemId, level: 12, item: { name: id, type, rarity, ...extra } });
const playerRow = (playerId, slot, rating, salary, gear = {}) => ({ playerId, slot, player: { id: playerId, name: playerId, rating, baseSalary: salary }, ...gear });

test('Legendary sets: a partial set first (Exclusive counts), missing slots in the game order', () => {
  const { setUpgradeTargets } = require('../src/main/services/equipment-service.cjs');
  const raw = {
    accountLevel: 50,
    players: [
      playerRow('top', 'PG', 'S+', 2000, { jerseyInventoryId: 'e1' }),
      playerRow('ex', 'SG', 'S', 500, { jerseyInventoryId: 'x1', pantsInventoryId: 'x2', sleevesInventoryId: 'x3' }),
      playerRow('two', 'SF', 'S', 400, { jerseyInventoryId: 'l1' })
    ],
    inventory: [gearItem('e1', 'as-j', 'JERSEY', 'EPIC'), gearItem('x1', 'xj', 'JERSEY', 'LEGENDARY', { exclusivePlayerId: 'ex' }), gearItem('x2', 'xp', 'PANTS', 'LEGENDARY', { exclusivePlayerId: 'ex' }), gearItem('x3', 'xs', 'SLEEVES', 'LEGENDARY', { exclusivePlayerId: 'ex' }), gearItem('l1', 'lj', 'JERSEY', 'LEGENDARY')]
  };
  const t = setUpgradeTargets(raw, 'LEGENDARY', 'five').map(x => `${x.player.playerId}:${x.type}`);
  assert.deepEqual(t.slice(0, 2), ['ex:HEADBAND', 'ex:SHOES']);
  assert.deepEqual(t.slice(2, 6), ['two:PANTS', 'two:SLEEVES', 'two:HEADBAND', 'two:SHOES']);
  assert.equal(t[6], 'top:JERSEY');
  // below level 40 nobody can wear Legendary
  assert.deepEqual(setUpgradeTargets({ ...raw, accountLevel: 30 }, 'LEGENDARY', 'five'), []);
});

test('Exclusive choices: never random; a player with own Exclusive pieces missing the slot is chosen', () => {
  const { exclusiveChoices } = require('../src/main/services/equipment-service.cjs');
  const rec = (id, type, owner, essence) => ({ id, resultItemId: 'i' + id, resultItem: { name: id, type, rarity: 'LEGENDARY', exclusivePlayerId: owner }, ingredients: [{ materialId: 'm', quantity: 50, material: { name: essence, type: 'MATERIAL', rarity: 'LEGENDARY' } }] });
  const recipes = [rec('melo-j', 'JERSEY', 'melo', 'Shattered Jersey Essence'), rec('bron-j', 'JERSEY', 'bron', 'Shattered Jersey Essence'), rec('melo-s', 'SHOES', 'melo', 'Shattered Shoes Essence')];
  const ess = (name, q) => ({ id: name, quantity: q, item: { name, type: 'MATERIAL', rarity: 'LEGENDARY' } });
  const base = { players: [playerRow('melo', 'SF', 'S', 900, { shoesInventoryId: 'ms' }), playerRow('bron', 'PF', 'S+', 1900)], inventory: [ess('Shattered Jersey Essence', 120), ess('Shattered Shoes Essence', 10), gearItem('ms', 'mshoe', 'SHOES', 'LEGENDARY', { exclusivePlayerId: 'melo' })] };
  const r = exclusiveChoices(base, recipes);
  assert.equal(r.length, 1); // shoes: not enough essence
  assert.equal(r[0].type, 'JERSEY');
  assert.equal(r[0].units.length, 2);
  assert.equal(r[0].units[0].auto.playerId, 'melo'); // has his own shoes, misses the jersey
  assert.equal(r[0].units[1].auto, null); // the user chooses (not the best player by himself)
  assert.deepEqual(r[0].candidates.map(c => c.playerId).sort(), ['bron', 'melo']);
});

// Bulk enchant (user 2026-12-31): the refine order, enchantable rarities only; an account stops when its scrolls run out
test('bulk enchant: refine order with Epic / Legendary / Mythic only; stops on the first piece out of scrolls', async () => {
  const { enchantBatchOrder, EquipmentService } = require('../src/main/services/equipment-service.cjs');
  const raw = {
    players: [{ playerId: 'p1', jerseyInventoryId: 'L-worn' }],
    inventory: [piece('E1', 'EPIC'), piece('L-bag', 'LEGENDARY'), piece('L-worn', 'LEGENDARY'), piece('X', 'LEGENDARY', 0, { exclusivePlayerId: 'p9' }), piece('M', 'MYTHIC'), piece('R', 'RARE')]
  };
  assert.deepEqual(enchantBatchOrder(raw, 'EPIC', { worn: false }).map(g => g.id), ['M', 'X', 'L-worn', 'L-bag', 'E1']);
  assert.deepEqual(enchantBatchOrder(raw, 'EPIC', { worn: true }).map(g => g.id), ['L-worn']);
  const eq = Object.create(EquipmentService.prototype);
  eq.raw = raw;
  const seen = [];
  const outcome = { M: ['already', 30, 0], X: ['ok', 25, 4], 'L-worn': ['noScroll', 12, 2] };
  eq._enchantTo = async (id, goal, maxTries, signal, row) => { seen.push([id, goal, maxTries]); const [r, pct, tries] = outcome[id]; row.result = r; row.tries = tries; return pct; };
  const res = await eq._enchantTier('EPIC', 20, 7, false, new AbortController().signal);
  assert.deepEqual(seen.map(s => s[0]), ['M', 'X', 'L-worn'], 'stops after scrolls run out');
  assert.equal(seen[0][2], 7);
  assert.deepEqual(res, { pieces: 5, reached: 2, already: 1, scrolls: 6, scrollOut: true });
});
