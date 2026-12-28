const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { ShopService, planBuys } = require('../src/main/services/shop-service.cjs');

const piece = (id, type, player, price, name = `${player} ${type}`) => ({ id: `e-${id}`, type: 'EQUIPMENT', price, itemId: `i-${id}`, item: { id: `i-${id}`, name, type, rarity: 'LEGENDARY', isExclusive: true, exclusivePlayerId: player, exclusivePlayerName: player.toUpperCase() } });
const TYPES = ['JERSEY', 'PANTS', 'SLEEVES', 'HEADBAND', 'SHOES'];
const shopOf = (tag, price) => [...TYPES.map(t => piece(`${tag}-p1-${t}`, t, 'p1', price)), ...TYPES.map(t => piece(`${tag}-p2-${t}`, t, 'p2', price)), { id: `${tag}-w`, type: 'PROPS', price: 10, item: { name: 'Water', type: 'PROPS' } }];

function fake({ medals = 2500, goup = 2200, refuse = null } = {}) {
  const st = { bought: [], registered: 0 };
  const createSocket = () => {
    const s = new EventEmitter(); s.off = s.removeListener; s.close = () => {}; s.connected = true;
    const local = EventEmitter.prototype.emit.bind(s);
    const later = (ev, d) => setTimeout(() => local(ev, d), 1);
    const handle = (event, p, cb) => {
      if (event === 'getArenaShopItems') later('arenaShopItems', shopOf('a', 1000));
      if (event === 'getAllianceShopItems') later('allianceShopItems', shopOf('g', 500));
      if (event === 'getGoUpShopItems') cb(null, { success: true, items: shopOf('u', 2200) });
      if (event === 'getUserArenaMedals') later('userArenaMedals', { success: true, medals });
      if (event === 'getGoUpData') cb(null, { success: true, data: { goUpPoints: goup } });
      if (event === 'getTeamOptimized') cb(null, { players: { starters: [{ id: 'p1', name: 'One', rating: 'X', slot: 'PG' }, { id: 'p3', name: 'Three', rating: 'S', slot: 'C' }], bench: [] } });
      if (event === 'equipment:getUserPlayerAndInventory') later('equipment:userPlayerAndInventory', { players: [], inventory: [{ itemId: 'i-a-p1-SHOES', quantity: 1, isEquipped: false, item: { id: 'i-a-p1-SHOES', name: 'x', type: 'SHOES' } }, { itemId: 'i-g-p1-JERSEY', quantity: 1, isEquipped: true, equippedSlot: 'JERSEY', level: 3, item: { id: 'i-g-p1-JERSEY', name: 'x', type: 'JERSEY' } }, { itemId: 'plain-1', quantity: 1, isEquipped: true, item: { id: 'plain-1', name: 'x', type: 'JERSEY' } }] });
      if (event === 'register') { st.registered++; later('registrationSuccess', {}); }
      if (event === 'buyArenaItem' || event === 'buyAllianceShopItem' || event === 'buyGoUpItem') {
        const id = p.itemId || p.shopId;
        st.bought.push([event, id]);
        const ok = !(refuse && refuse(id));
        const r = ok ? { success: true } : { success: false, message: 'Insufficient medals' };
        if (event === 'buyArenaItem') later('arenaBuyResult', r);
        else if (event === 'buyAllianceShopItem') later('allianceBuyResult', r);
        else cb(null, r);
      }
      return true;
    };
    s.emit = (event, p, cb) => handle(event, p, cb);
    s.timeout = () => ({ emit: (event, p, cb) => handle(event, p, cb) });
    setTimeout(() => local('connect'), 1);
    return s;
  };
  return { st, createSocket };
}
function service(f, guild = { rows: [{ accountId: 'a', alliance: 'Al', points: 1200 }, { accountId: 'b', alliance: null, points: null }] }) {
  const logs = [];
  const store = { getAccounts: () => [{ id: 'a', name: 'A1' }, { id: 'b', name: 'B1' }], getAccountProfile: () => ({ accounts: { a: { userId: 'u-a' }, b: { userId: 'u-b' } } }) };
  const svc = new ShopService({ store, activity: { add: e => logs.push(e) }, sessions: { get: async a => ({ userId: `u-${a.id}`, cookieHeader: 'c' }) }, createSocket: f.createSocket, readGuild: async () => guild, gapScale: 0 });
  return { svc, logs };
}

test('shops: prices and pieces come from the game; points, first five (X marked) and guild points per account', async () => {
  const f = fake();
  const { svc } = service(f);
  const s = await svc.read();
  assert.equal(s.catalog.shops.pvp.price, 1000);
  assert.equal(s.catalog.shops.guild.price, 500);
  assert.equal(s.catalog.shops.goup.price, 2200);
  assert.deepEqual(s.catalog.players.map(p => p.id), ['p1', 'p2']);
  assert.deepEqual(s.catalog.players[0].has.pvp, TYPES);
  assert.equal(s.rows.a.pvp, 2500);
  assert.equal(s.rows.a.goup, 2200);
  assert.equal(s.rows.a.guild, 1200);
  assert.equal(s.rows.b.guild, null, 'no alliance → no guild points');
  assert.deepEqual(s.rows.a.starters.map(p => [p.id, p.x]), [['p1', true], ['p3', false]]);
  // exclusive pieces found by their itemId in the catalog (the inventory has no isExclusive); equipped kept apart
  assert.deepEqual(s.rows.a.owned.map(o => [o.type, o.playerIds[0], o.equipped]), [['SHOES', 'p1', false], ['JERSEY', 'p1', true]]);
  assert.equal(s.rows.a.gear, undefined, 'the whole gear list stays in the main process');
});

test('shops: plan puts each piece once, in the shops whose points cover it; owned pieces are skipped; the rest says how close', async () => {
  const f = fake();
  const { svc } = service(f);
  await svc.read();
  const p = svc.plan({ accountId: 'a', playerId: 'p1', types: TYPES, shops: ['pvp', 'guild', 'goup'] });
  // 2500 medals → 2 PVP, 1200 MP → 2 guild, 2200 → 1 Go-up; SHOES in the bag, JERSEY equipped
  assert.equal(p.buys.length, 3);
  assert.deepEqual(p.skipped.map(x => [x.type, x.why]).sort(), [['JERSEY', 'equipped'], ['SHOES', 'owned']]);
  const by = s => p.buys.filter(b => b.shop === s).length;
  assert.ok(by('pvp') <= 2 && by('guild') <= 2 && by('goup') <= 1);
  const only = svc.plan({ accountId: 'a', playerId: 'p1', types: TYPES, shops: ['goup'], allowOwned: true });
  assert.equal(only.buys.length, 1);
  assert.equal(only.skipped.filter(x => x.why === 'points').length, 4);
  assert.deepEqual(planBuys({ catalog: svc.catalog, points: { pvp: 900 }, playerId: 'p2', types: ['JERSEY'], shops: ['pvp'] }).skipped[0], { type: 'JERSEY', why: 'points', shop: 'pvp', have: 900, need: 1000 });
});

test('shops: buy signs in once per account, sends the right events, logs a start and one summary; a refused piece is an error line', async () => {
  const f = fake({ refuse: id => id === 'e-g-p1-PANTS' });
  const { svc, logs } = service(f);
  await svc.read();
  assert.ok(f.st.registered >= 1, 'the bag read registers (2026-12-28: no bag without it)');
  f.st.registered = 0;
  const s = await svc.buy([{ accountId: 'a', playerId: 'p1', types: ['PANTS', 'SLEEVES', 'HEADBAND'], shops: ['pvp', 'guild'] }]);
  assert.equal(f.st.registered, 1);
  assert.equal(f.st.bought.length, 3);
  assert.ok(f.st.bought.every(([ev]) => ev === 'buyArenaItem' || ev === 'buyAllianceShopItem'));
  assert.equal(s.job.bought + s.job.failed, 3);
  const done = logs.filter(l => l.code === 'sh.done');
  assert.equal(done.length, 1);
  assert.equal(logs.filter(l => l.code === 'sh.buyFailed').length, f.st.bought.some(([, id]) => id === 'e-g-p1-PANTS') ? 1 : 0);
  await assert.rejects(() => svc.buy([{ accountId: 'b', playerId: 'p1', types: ['JERSEY'], shops: ['guild'] }]), /Nothing to buy/);
});
