const test = require('node:test');
const assert = require('node:assert/strict');
const { parseOrder, pickForCustomer, fillCounts } = require('../src/main/services/customer-pick.cjs');

let seq = 0;
const row = (name, accountId, salary, extra = {}) => ({ ticketId: `t${++seq}`, accountId, name, salary, base: 1000, price: 22, currency: 'APK', status: 'LISTED', state: 'ready', ...extra });
const players = [{ id: 'p1', name: 'Jayson Tatum', value: 2000, card: { stars: 3 } }, { id: 'p2', name: 'Victor Wembanyama', value: 2500, card: { stars: 2 } }, { id: 'p3', name: 'Luka Dončić', value: 2400, card: { stars: 4 } }];
const names = { pa1: 'Prio1', pa2: 'Prio2', s1: 'Side1', s2: 'Side2', cu: 'Cust' };
const base = { players, accountName: id => names[id], isCustomer: id => id === 'cu', isPriority: id => id.startsWith('pa') };

test('the order is read from pasted sheet lines', () => {
  assert.deepEqual(parseOrder('Oyuncu\tKalan\nJayson Tatum\t60\n12 LeBron James\nLuka Dončić: 5\n\njayson tatum 2'), [{ name: 'Jayson Tatum', left: 62 }, { name: 'LeBron James', left: 12 }, { name: 'Luka Dončić', left: 5 }]);
});

test('customer pick: priority first (not under 85 %), then the highest salary, EXPIRED on a tie; never BASE / customer / under the floor', () => {
  const rows = [
    row('Jayson Tatum', 's1', 1990), row('Jayson Tatum', 's2', 1990, { status: 'EXPIRED' }),
    row('Jayson Tatum', 'pa1', 1700), row('Jayson Tatum', 'pa2', 1600),  // 1600 < 85 % of 2000: not first
    row('Jayson Tatum', 'cu', 2000), row('Jayson Tatum', 's1', 900, { base: 900 }), row('Jayson Tatum', 's2', 1000),  // customer, BASE, under 60 %
    row('Jayson Tatum', 's1', 1980, { state: 'listed' })  // listed again already: not selectable
  ];
  const r = pickForCustomer({ ...base, order: [{ name: 'Jayson Tatum', left: 4 }], rows, rule: { extra: 12, over: 25 }, minPct: 60 });
  const p = r.players[0];
  assert.deepEqual(p.items.map(i => [i.account, i.salary, i.status]), [['Prio1', 1700, 'LISTED'], ['Side2', 1990, 'EXPIRED'], ['Side1', 1990, 'LISTED'], ['Prio2', 1600, 'LISTED']]);
  assert.equal(p.need, 4);
  assert.equal(p.minSalary, 1600);
  assert.equal(p.priority, 2);
  assert.equal(r.totalTk, 8000);
});

test('the extra rule: over the limit gets the extra, never Wembanyama; shortages are counted', () => {
  const rows = Array.from({ length: 5 }, () => row('Jayson Tatum', 's1', 1900));
  const r = pickForCustomer({ ...base, order: [{ name: 'Jayson Tatum', left: 3 }, { name: 'Victor Wembanyama', left: 30 }], rows, rule: { extra: 2, over: 2 } });
  assert.equal(r.players[0].need, 5);
  assert.equal(r.players[0].picked, 5);
  assert.equal(r.players[1].need, 30);
  assert.equal(r.players[1].short, 30);
});

test('Wembanyama: from accounts with two or more above 2375 all but the lowest, then the least TK', () => {
  const rows = [row('Victor Wembanyama', 's1', 2400), row('Victor Wembanyama', 's1', 2450), row('Victor Wembanyama', 's1', 2500),
    row('Victor Wembanyama', 's2', 2600), row('Victor Wembanyama', 'pa1', 2380), row('Victor Wembanyama', 'pa1', 2390)];
  const r = pickForCustomer({ ...base, order: [{ name: 'Victor Wembanyama', left: 4 }], rows, tkOf: id => ({ s2: 5, s1: 100, pa1: 50 })[id] });
  assert.deepEqual(r.players[0].items.map(i => [i.account, i.salary]), [['Prio1', 2390], ['Side1', 2500], ['Side1', 2450], ['Prio1', 2380]]);
});

test('fill: counts our 20–25 APK listings (no customer), skips 4★ on main, buys up to the target', () => {
  const rows = [row('Jayson Tatum', 's1', 1900), row('Jayson Tatum', 's1', 1900, { price: 30 }), row('Jayson Tatum', 'cu', 1900), row('Jayson Tatum', 's2', 1900, { currency: 'TIX' }), row('Jayson Tatum', 's2', 1900, { price: 20, status: 'EXPIRED' })];
  const out = fillCounts({ names: ['Jayson Tatum', 'Luka Doncic', 'Nobody Here'], rows, players, isCustomer: id => id === 'cu', target: 10 });
  assert.deepEqual(out.map(o => [o.name, o.count, o.need, o.skipped]), [['Jayson Tatum', 2, 8, null], ['Luka Dončić', 0, 0, 'stars'], ['Nobody Here', 0, 0, 'unknown']]);
  assert.equal(fillCounts({ names: ['Luka Doncic'], rows, players, target: 10, skipStars: null })[0].need, 10);
});

test('Scout plan fill: a NEW plan with only these players; other plans untouched; qty = bought + need', () => {
  const { ScoutHunter } = require('../src/main/services/scout-hunter.cjs');
  let data = { watch: [{ playerId: 'p1', name: 'Jayson Tatum', qty: 40, bought: 30 }, { playerId: 'p9', name: 'Other', qty: 5, bought: 0 }], plans: [{ id: 'p1', name: 'Plan 1', enabled: { p1: true, p9: true } }], activePlan: 'p1' };
  const logs = [];
  const h = Object.create(ScoutHunter.prototype);
  Object.assign(h, { store: { getScoutHunter: () => JSON.parse(JSON.stringify(data)) }, activity: { add: e => logs.push(e) }, _save: d => { data = d; }, snapshot: () => ({}) });
  const r = h.fillPlan([{ player: { id: 'p1', name: 'Jayson Tatum' }, need: 8 }, { player: { id: 'p2', name: 'New One' }, need: 3 }, { player: { id: 'p3', name: 'Full' }, need: 0 }]);
  assert.equal(data.plans.length, 2);
  assert.deepEqual(data.plans[0].enabled, { p1: true, p9: true });
  assert.deepEqual(data.plans[1].enabled, { p1: true, p2: true });
  assert.equal(data.activePlan, r.plan.id);
  assert.deepEqual(data.watch.map(w => [w.playerId, w.qty]), [['p1', 38], ['p9', 5], ['p2', 3]]);
  assert.equal(logs[0].code, 'sh.fillPlan');
});

test('per-player salary floor: that salary and above are picked (also under the % rule), below never', () => {
  const rows = [row('Jayson Tatum', 's1', 1500), row('Jayson Tatum', 's2', 1400), row('Jayson Tatum', 'pa1', 1399), row('Jayson Tatum', 's1', 1200)];
  const r = pickForCustomer({ ...base, order: [{ name: 'Jayson Tatum', left: 10 }], rows, minPct: 99, minSalary: { 'jayson tatum': 1400 } });
  assert.deepEqual(r.players[0].items.map(i => i.salary), [1500, 1400]);
  assert.equal(r.players[0].floor, 1400);
});

test('auto-fill: cards to a target star, usable listings and the clamp', () => {
  const { cardsToStar, availableFor, starFill, orderFromCounts } = require('../src/main/services/customer-pick.cjs');
  // 0★ → 2★ needs one L2 card = 4 L1; a 1★ player's used card counts for nothing
  assert.equal(cardsToStar({ stars: 0, cards: {} }, 2), 4);
  assert.equal(cardsToStar({ stars: 1, cards: { 1: 1 } }, 2), 3);
  assert.equal(cardsToStar({ stars: 2, cards: { 1: 2, 2: 1 } }, 3), 16 - 6);
  assert.equal(cardsToStar({ stars: 2, cards: { 3: 1 } }, 3), 0); // a card of the target level is held
  assert.equal(cardsToStar({ stars: 4, cards: {} }, 3), 0);
  assert.equal(cardsToStar({ stars: 0, cards: {} }, 1), 1);
  // usable = what the pick could take: no BASE, no customer account, nothing under the floor
  const rows = [row('Jayson Tatum', 's1', 1900), row('Jayson Tatum', 's2', 1500), row('Jayson Tatum', 'cu', 2000), row('Jayson Tatum', 's1', 900, { base: 1000 }), row('Jayson Tatum', 's1', 1200)];
  const avail = availableFor({ names: ['Jayson Tatum', 'Nobody Here'], rows, players, isCustomer: id => id === 'cu', minPct: 70 });
  assert.deepEqual(avail, { 'Jayson Tatum': 2, 'Nobody Here': 0 }); // 1200 < 70 % of 2000, 900 is BASE
  assert.equal(availableFor({ names: ['Jayson Tatum'], rows, players, isCustomer: id => id === 'cu', minPct: 70, minSalary: { 'Jayson Tatum': 1100 } })['Jayson Tatum'], 3);
  // Doldur: the star need, never more than the market gives
  assert.deepEqual(starFill({ players: [{ name: 'Jayson Tatum', stars: 0, cards: {} }, { name: 'Nobody Here', stars: 0, cards: {} }], target: 2, avail }), { 'Jayson Tatum': 2, 'Nobody Here': 0 });
  assert.deepEqual(orderFromCounts({ 'Jayson Tatum': 9, 'Nobody Here': 3, X: 0 }, avail), [{ name: 'Jayson Tatum', left: 2 }]);
});
