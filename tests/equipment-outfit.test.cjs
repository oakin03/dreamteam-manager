const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EquipmentService, outfitPlan, outfitNeed, outfitNeeds, starterEnhanceOrder } = require('../src/main/services/equipment-service.cjs');

// The first five (user 2026-12-11): craft what they miss at a quality, best gear from the highest
// Price down (X first, exclusives on their owner), bulk enhance with a lowest quality.
const KEYS = { HEADBAND: 'headbandInventoryId', JERSEY: 'jerseyInventoryId', SLEEVES: 'sleevesInventoryId', PANTS: 'pantsInventoryId', SHOES: 'shoesInventoryId' };
const pl = (id, slot, price, rating = 'A', gear = {}) => ({ playerId: id, slot, benchSlot: slot ? null : 1, player: { id: 'base-' + id, name: id, visualName: id, baseSalary: price, rating }, ...Object.fromEntries(Object.entries(gear).map(([t, inv]) => [KEYS[t], inv])) });
const g = (id, type, rarity, level = 0, owner = null) => ({ id, itemId: `${rarity}-${type}`, level, quantity: 1, item: { name: `${rarity} ${type}`, type, rarity, exclusivePlayerId: owner ? 'base-' + owner : null, exclusivePlayerName: owner } });

function userExample() {
  // 4 exclusives (their owners start), 1 Legendary, 4 Epic
  const players = [
    pl('iverson', 'PG', 900, 'A', { SLEEVES: 'ex1' }), pl('cousins', 'C', 500, 'A', { SHOES: 'ex2' }), pl('melo', 'SF', 700, 'A', { JERSEY: 'ex3' }),
    pl('rose', 'SG', 300, 'X', { HEADBAND: 'ex4' }), pl('pf', 'PF', 100), pl('bench', null, 50, 'A', { PANTS: 'lg1' })
  ];
  const inventory = [g('ex1', 'SLEEVES', 'LEGENDARY', 0, 'iverson'), g('ex2', 'SHOES', 'LEGENDARY', 0, 'cousins'), g('ex3', 'JERSEY', 'LEGENDARY', 0, 'melo'), g('ex4', 'HEADBAND', 'LEGENDARY', 0, 'rose'),
    g('lg1', 'PANTS', 'LEGENDARY', 3), g('ep1', 'PANTS', 'EPIC'), g('ep2', 'SHOES', 'EPIC'), g('ep3', 'JERSEY', 'EPIC'), g('ep4', 'SLEEVES', 'EPIC')];
  return { players, inventory };
}

test('first five: owned pieces at the quality or better count (user example: Legendary → 20, Epic → 16)', () => {
  const raw = userExample();
  const sum = n => Object.values(n).reduce((a, b) => a + b, 0);
  assert.equal(sum(outfitNeed(raw, 'LEGENDARY')), 20);
  assert.equal(sum(outfitNeed(raw, 'EPIC')), 16);
  assert.equal(sum(outfitNeed(raw, 'MYTHIC')), 25, 'nothing is Mythic');
});

test('first five: X first then Price; exclusives on their owner only; a bench player\'s piece moves up', () => {
  const raw = userExample();
  const { five, slots } = outfitPlan(raw);
  assert.deepEqual(five.map(p => p.playerId), ['rose', 'iverson', 'melo', 'cousins', 'pf'], 'X first, then the highest Price');
  const on = (type, who) => slots.find(s => s.type === type && s.player.playerId === who)?.piece?.id || null;
  assert.equal(on('SLEEVES', 'iverson'), 'ex1', 'the exclusive on its owner');
  assert.equal(on('SLEEVES', 'rose'), 'ep4', 'the next best to the top player');
  assert.equal(on('PANTS', 'rose'), 'lg1', 'the Legendary the bench player wore goes to the top player');
  assert.equal(on('PANTS', 'iverson'), 'ep1');
  // an exclusive whose owner is not in the first five is worn by nobody
  raw.inventory.push(g('ex9', 'SHOES', 'LEGENDARY', 5, 'someoneElse'));
  assert.ok(!outfitPlan(raw).slots.some(s => s.piece?.id === 'ex9'));
});

test('first five enhance: worn pieces at the lowest quality or better, the best first; a quality out of stones stops, the others go on', async () => {
  const raw = userExample();
  raw.inventory.push(g('my1', 'PANTS', 'MYTHIC', 2));
  raw.players[4][KEYS.PANTS] = 'my1';
  raw.players[4][KEYS.SHOES] = 'ep2';
  const order = starterEnhanceOrder(raw, 'EPIC').map(x => x.id);
  assert.deepEqual(order.slice(0, 1), ['my1'], 'Mythic first');
  assert.ok(order.indexOf('ex1') < order.indexOf('ep2'), 'exclusives before Epic');
  assert.ok(!starterEnhanceOrder(raw, 'LEGENDARY').some(x => x.rarity === 'EPIC'), 'below the lowest quality never');
  assert.ok(!order.includes('lg1'), 'a bench player\'s piece is not enhanced');

  const eq = new EquipmentService({ store: { getAccounts: () => [] }, activity: { add() {} }, sessions: {} });
  eq.raw = raw;
  eq._connect = async () => {}; eq._loadInventory = async () => raw;
  const tried = [];
  eq._enhanceTo = async (id, goal) => { tried.push(id); const piece = raw.inventory.find(x => x.id === id); if (piece.item.rarity === 'LEGENDARY') return { level: 0, noStone: true }; return { level: goal }; };
  const r = await eq._starterEnhance('EPIC', 7, new AbortController().signal);
  assert.equal(tried.filter(id => raw.inventory.find(x => x.id === id).item.rarity === 'LEGENDARY').length, 1, 'after the first Legendary ran out of stones no other Legendary is tried');
  assert.ok(tried.includes('ep2'), 'Epic goes on');
  assert.deepEqual(r.stoneOut, ['Legendary']);
});

test('first five outfit: crafts only the missing pieces, Legendary takes a +12 All-Star (made when allowed), then puts the best on', async () => {
  const raw = userExample();
  const recipes = [];
  for (const type of ['HEADBAND', 'JERSEY', 'SLEEVES', 'PANTS', 'SHOES']) {
    recipes.push({ id: `r-ep-${type}`, resultItemId: `EPIC-${type}`, resultItem: { name: `EPIC ${type}`, type, rarity: 'EPIC' }, ingredients: [{ materialId: 'fe', quantity: 50, material: { name: 'Epic Fabric', type: 'MATERIAL', rarity: 'EPIC' } }] });
    recipes.push({ id: `r-lg-${type}`, resultItemId: `LEGENDARY-${type}`, resultItem: { name: `LEGENDARY ${type}`, type, rarity: 'LEGENDARY' }, ingredients: [{ materialId: `EPIC-${type}`, quantity: 1, requiredLevel: 12, material: { name: `EPIC ${type}`, type } }, { materialId: 'fl', quantity: 50, material: { name: 'Legendary Fabric', type: 'MATERIAL', rarity: 'LEGENDARY' } }] });
  }
  raw.inventory.push({ id: 'fe', itemId: 'fe', quantity: 50 * 40, item: { name: 'Epic Fabric', type: 'MATERIAL', rarity: 'EPIC' } });
  raw.inventory.push({ id: 'fl', itemId: 'fl', quantity: 50 * 3, item: { name: 'Legendary Fabric', type: 'MATERIAL', rarity: 'LEGENDARY' } });
  const eq = new EquipmentService({ store: { getAccounts: () => [] }, activity: { add() {} }, sessions: {} });
  eq.raw = raw; eq.recipes = recipes;
  eq._connect = async () => {}; eq._loadInventory = async () => raw;
  let n = 0;
  eq._craft = async (recipeId, count) => {
    const r = recipes.find(x => x.id === recipeId);
    for (const ing of r.ingredients) {
      if (ing.requiredLevel) { const i = raw.inventory.findIndex(x => x.itemId === ing.materialId && x.level >= ing.requiredLevel && !raw.players.some(p => Object.values(KEYS).some(k => p[k] === x.id))); assert.ok(i >= 0, 'a +12 piece is in the bag'); raw.inventory.splice(i, 1); }
      else raw.inventory.find(x => x.itemId === ing.materialId).quantity -= ing.quantity * count;
    }
    let id = null;
    for (let k = 0; k < count; k++) { id = `new${++n}`; raw.inventory.push(g(id, r.resultItem.type, r.resultItem.rarity)); }
    return { success: true, createdId: id };
  };
  const enhanced = [];
  eq._enhanceTo = async (id, goal) => { enhanced.push(id); raw.inventory.find(x => x.id === id).level = goal; return { level: goal }; };
  const writes = [];
  eq._equipWrite = async (event, p) => {
    writes.push(event);
    const who = raw.players.find(x => x.playerId === p.playerId);
    if (event === 'equipment:unequipItem') who[KEYS[p.equipmentSlot]] = null;
    else who[KEYS[p.equipmentSlot]] = p.inventoryId;
  };
  const r = await eq._outfit('LEGENDARY', { base: 'make', worn: false }, new AbortController().signal);
  assert.equal(r.crafted, 3, '3 Legendary (Legendary Fabric for 3)');
  assert.equal(n, 3, 'no All-Star crafted: the top player\'s set goes first and the Epic jersey, pants and sleeves in the bag are enhanced (2026-12-28 set by set)');
  assert.equal(enhanced.length, 3, 'each All-Star enhanced to +12');
  assert.equal(r.short.length, 5, 'every slot short of Legendary Fabric');
  const after = outfitPlan(raw);
  for (const s of after.slots) if (s.piece) assert.equal(raw.players.find(p => p.playerId === s.player.playerId)[KEYS[s.type]], s.piece.id, 'the plan is worn');
  assert.ok(r.equipped > 0);

  // 'ready': no +12 All-Star → nothing Legendary is crafted
  const raw2 = userExample();
  raw2.inventory.push({ id: 'fl', itemId: 'fl', quantity: 5000, item: { name: 'Legendary Fabric', type: 'MATERIAL', rarity: 'LEGENDARY' } });
  eq.raw = raw2; eq._loadInventory = async () => raw2;
  const r2 = await eq._outfit('LEGENDARY', { base: 'ready', worn: false }, new AbortController().signal);
  assert.equal(r2.crafted, 0);
  assert.ok(r2.short.every(t => /\+12/.test(t)), JSON.stringify(r2.short));
});

// user 2026-12-27: the bench too; the game: "An EPIC item requires level 20+ and rating A- or above"
test('bench: the first five keep their pieces; a player below A- is outfitted at Rare', () => {
  const raw = { players: [pl('star', 'PG', 900, 'S', { JERSEY: 'e1' }), pl('low', null, 50, 'C-'), pl('good', null, 60, 'A-')], inventory: [g('e1', 'JERSEY', 'EPIC'), g('e2', 'JERSEY', 'EPIC'), g('r1', 'PANTS', 'RARE')] };
  const { five, slots } = outfitPlan(raw, new Set(), 'bench');
  assert.deepEqual(five.map(p => p.playerId), ['good', 'low'], 'only the bench, highest Price first');
  const on = (type, who) => slots.find(s => s.type === type && s.player.playerId === who)?.piece?.id || null;
  assert.equal(on('JERSEY', 'good'), 'e2', 'the free Epic, not the one the first five wears');
  assert.equal(on('JERSEY', 'low'), null, 'a C- player cannot wear Epic');
  assert.equal(on('PANTS', 'good'), 'r1');
  const need = outfitNeeds(raw, 'EPIC', new Set(), 'bench');
  const n = (type, r) => need.find(x => x.type === type && x.rarity === r)?.n || 0;
  assert.equal(n('JERSEY', 'RARE'), 1, 'the C- player gets a Rare jersey');
  assert.equal(n('JERSEY', 'EPIC'), 0, 'the A- player already has the free Epic');
  assert.equal(n('PANTS', 'EPIC'), 1, 'a Rare pants is below Epic for the A- player');
  assert.equal(n('PANTS', 'RARE'), 1);
  assert.equal(outfitPlan(raw, new Set(), 'all').five.map(p => p.playerId).join(), 'star,good,low', 'the first five first');
});
