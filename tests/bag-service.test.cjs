const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { BagService, daysOf, remainingMs } = require('../src/main/services/bag-service.cjs');

const NOW = Date.parse('2026-11-11T12:00:00Z');
function fake({ registeredOnly = true, push = null } = {}) {
  const st = { inv: { 'u-a': [{ id: 'inv1', itemId: 'x1', quantity: 2, item: { id: 'x1', name: 'X2 EXP(1DAY)', type: 'PROPS' } }, { id: 'inv9', itemId: 'z', quantity: 5, item: { id: 'z', name: 'Water Bottle (Small)' } }, { id: 'inv7', itemId: 'sf', quantity: 2, item: { id: 'sf', name: 'Senior Funds Exchange', type: 'PROPS' } }] }, used: [], funds: { 'u-a': 5000 } };
  const createSocket = (_u, options) => {
    const s = new EventEmitter(); s.off = s.removeListener; s.close = () => {}; s.connected = true;
    const local = EventEmitter.prototype.emit.bind(s);
    let registered = false;
    s.emit = (event, p) => {
      if (event === 'getUserInventory') return true; // gone since the 2026-12-28 update: no reply
      if (event === 'equipment:getUserPlayerAndInventory') setTimeout(() => local('equipment:userPlayerAndInventory', registered ? { players: [], inventory: st.inv[p.userId] || [] } : undefined), 1);
      if (event === 'getUserBasicInfo') setTimeout(() => local('userBasicInfo', { funds: st.funds[p.userId] }), 1);
      if (event === 'register') { registered = true; setTimeout(() => local('registrationSuccess', {}), 1); }
      if (event === 'useInventoryItem') {
        if (registeredOnly && !registered) return setTimeout(() => local('useInventoryItemResult', { success: false, message: 'User ID is required' }), 1);
        const it = st.inv[p.userId].find(x => x.id === p.inventoryId);
        it.quantity -= 1; st.used.push(p);
        if (/funds exchange/i.test(it.item.name)) st.funds[p.userId] += 1000;
        setTimeout(() => { local('useInventoryItemResult', { success: true, message: 'X2 EXP activated' }); if (push) local('xpBoostStatus', push); }, 1);
      }
      return true;
    };
    setTimeout(() => local('connect'), 1);
    return s;
  };
  return { st, createSocket };
}
function service(f) {
  let settings = {};
  const logs = [];
  const store = { getAccounts: () => [{ id: 'a', name: 'Trophy' }], getAccountProfile: () => ({ accounts: { a: { userId: 'u-a' } } }), getSettings: () => settings, saveSettings: v => { settings = v; } };
  const svc = new BagService({ store, activity: { add: e => logs.push(e) }, sessions: { get: async () => ({ userId: 'u-a', cookieHeader: 'c' }) }, createSocket: f.createSocket, now: () => NOW });
  return { svc, logs };
}

test('bag: X2 EXP counts only; days from the name; remainingTime in s or ms', async () => {
  const f = fake();
  const { svc } = service(f);
  await svc.read();
  assert.deepEqual(svc.snapshot().bags.a.items.map(i => [i.name, i.quantity, i.days]), [['X2 EXP(1DAY)', 2, 1]]);
  assert.equal(daysOf('7DAYS X2 EXP'), 7);
  assert.equal(remainingMs(3600), 3600000);
  assert.equal(remainingMs(3600000), 3600000);
});

test('bag: Use signs in when the game asks, uses one, keeps the end time (from the game push or the item days)', async () => {
  const f = fake({ push: { success: true, hasBoost: true, boostData: { multiplier: 2, remainingTime: 86000 } } });
  const { svc, logs } = service(f);
  const r = await svc.use(['a']);
  assert.equal(r.results.a.ok, true, JSON.stringify(r.results));
  assert.equal(f.st.used.length, 1);
  assert.deepEqual(f.st.used[0], { userId: 'u-a', inventoryId: 'inv1', itemId: 'x1' });
  assert.equal(svc.snapshot().bags.a.items[0].quantity, 1);
  const b = svc.snapshot().boosts.a;
  assert.equal(b.multiplier, 2);
  assert.equal(Date.parse(b.endsAt) - NOW, 86000 * 1000);
  assert.ok(logs.some(l => l.code === 'bg.used'));
});

test('bag / Funds Exchange: every "… Funds Exchange" is counted; Use on selected uses them all, reads the TK gained, one summary line', async () => {
  const f = fake();
  const { svc, logs } = service(f);
  await svc.read();
  assert.deepEqual(svc.snapshot().bags.a.funds.map(i => [i.name, i.quantity]), [['Senior Funds Exchange', 2]]);
  const r = await svc.useFunds({ accountIds: ['a'] });
  assert.equal(r.used, 2);
  assert.equal(r.gained, 2000);
  assert.deepEqual(f.st.used.map(u => u.inventoryId), ['inv7', 'inv7'], 'only the Funds Exchange items, X2 EXP untouched');
  assert.equal(svc.snapshot().exchanging.a.gained, 2000);
  assert.equal(svc.snapshot().bags.a.funds.length, 0, 'the bag is read again after');
  const sum = logs.filter(l => l.code === 'bg.fundsDone');
  assert.equal(sum.length, 1);
  assert.equal(sum[0].params.gained, 2000);
  assert.equal(logs.filter(l => /^bg\.funds/.test(l.code)).length, 1, 'no line per item');
});

test('bag / gift boxes (2026-12-22): card packs are not Random cards; Open on selected opens them, counts what came out, one summary line', async () => {
  const f = fake();
  f.st.inv['u-a'].push({ id: 'inv5', itemId: 'cardpack_x_1', quantity: 2, item: { id: 'cardpack_x_1', name: 'Random X Card Pack - 1 Star' } });
  const base = f.createSocket;
  f.createSocket = (u, o) => {
    const s = base(u, o);
    const em = s.emit;
    const local = EventEmitter.prototype.emit.bind(s);
    s.emit = (event, p) => {
      if (event === 'giftBox:list') { setTimeout(() => local('giftBox:listResult', { success: true, gifts: { cardpack_x_1: [{ type: 'ITEM', quantity: 5, level: 1, chance: 100, pool: 'STAR_CARD_X' }] } }), 1); return true; }
      if (event === 'useInventoryItem' && p.itemId === 'cardpack_x_1') {
        const it = f.st.inv[p.userId].find(x => x.id === p.inventoryId);
        it.quantity -= 1; f.st.used.push(p);
        setTimeout(() => local('useInventoryItemResult', { success: true, giftRewards: [{ type: 'ITEM', quantity: 5, level: 1, pool: 'STAR_CARD_X' }] }), 1);
        return true;
      }
      return em(event, p);
    };
    return s;
  };
  const { svc, logs } = service(f);
  await svc.read();
  await new Promise(r => setTimeout(r, 20));
  const snap = svc.snapshot();
  assert.deepEqual(snap.bags.a.gifts.map(i => [i.itemId, i.quantity]), [['cardpack_x_1', 2]]);
  assert.equal(snap.bags.a.cards.length, 0, 'a card pack is not a Random player card');
  assert.match(snap.giftInside.cardpack_x_1, /Random X Star Card 1★ ×5/);
  const r = await svc.useGifts({ accountIds: ['a'] });
  assert.equal(r.used, 2);
  assert.deepEqual(r.got, { 'Random X Star Card 1★': 10 });
  assert.deepEqual(f.st.used.map(u => u.inventoryId), ['inv5', 'inv5'], 'only the gift boxes');
  const sum = logs.filter(l => l.code === 'bg.giftsDone');
  assert.equal(sum.length, 1);
  assert.equal(sum[0].params.got, 'Random X Star Card 1★ ×10');
});
