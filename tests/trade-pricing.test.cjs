// Auto Trade's pricing on its own (trade-pricing.cjs): the same prices as the engine, and the
// Match and Cards copy that saves into the same place (autoTrade2.pricing).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normPricing, listPrice, TradePricing } = require('../src/main/services/trade-pricing.cjs');

test('listPrice: own price, the 5%-off price, fire if not 5% off, else the default per kind', () => {
  const pr = normPricing({ players: { a: { price: 300, currency: 'APK', discPrice: 250, discCurrency: 'TIX' }, b: { fireNoDisc: true } } });
  assert.deepEqual(pr.defaults, { sellable: { price: 20, currency: 'APK' }, stok: { price: 99999, currency: 'TIX' } });
  assert.equal(listPrice(pr, { id: 'a', baseSalary: 1000, signedSalary: 1000 }).price, 300);
  assert.equal(listPrice(pr, { id: 'a', baseSalary: 1000, signedSalary: 950 }).price, 250);
  assert.equal(listPrice(pr, { id: 'b', baseSalary: 1000, signedSalary: 1000 }).fire, true);
  const d = listPrice(pr, { id: 'c', baseSalary: 500 }, { stok: true });
  assert.deepEqual([d.price, d.currency, d.isDefault], [99999, 'TIX', true]);
});

test('TradePricing: Stok role from the card roles, saves into autoTrade2 and keeps the rest of it', () => {
  let saved = { version: 2, run: { x: 1 }, pricing: { defaults: { sellable: { price: 30, currency: 'TIX' } } } };
  const store = {
    getAutoTrade2: () => saved, saveAutoTrade2: v => { saved = v; },
    getCardRoles: () => [{ id: 'r1', name: 'Stok' }], getCardMetadata: () => ({ p1: { roleIds: ['r1'] } })
  };
  const tp = new TradePricing({ store });
  assert.deepEqual(tp._listPrice({ id: 'p2', baseSalary: 100 }).price, 30);
  tp.savePricing({ players: { p2: { price: 77, currency: 'APK' } } });
  assert.deepEqual(saved.run, { x: 1 });
  assert.deepEqual(saved.pricing.players.p2, { price: 77, currency: 'APK' });
  assert.equal(tp._listPrice({ id: 'p2', baseSalary: 100 }).price, 77);
});
