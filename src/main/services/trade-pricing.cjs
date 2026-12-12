// Auto Trade's "Otomatik Fiyatlandırma" (user 2026-11-06), on its own so other services can price a
// player without the Auto Trade engine: Scout Avcısı lists what it signs at these prices, Anestezi's
// "pazara at" too. The Auto Trade engine uses the same two functions (normPricing / listPrice), so
// the prices are the same everywhere. In the Match and Cards edition (no Auto Trade) TradePricing
// keeps the list in the same saved place (autoTrade2.pricing).
const R = require('./trade-rules.cjs');

// What a Harcayıcı lists each Satılabilir / Stok player at: a default per kind, and per player its
// own price, a price for when it was signed at the 5% discount, "Lv30+ only" and "fire if not 5% off".
function normPricing(raw, last = null) {
  const cur = c => (c === 'APK' ? 'APK' : 'TIX');
  const pos = v => (Number(v) >= 1 ? Math.floor(Number(v)) : null);
  const def = (d, fb) => ({ price: pos(d?.price) || fb.price, currency: d?.currency ? cur(d.currency) : fb.currency });
  const players = {};
  for (const [id, p] of Object.entries(raw?.players || {})) {
    const row = {};
    if (pos(p?.price)) { row.price = pos(p.price); row.currency = cur(p.currency); }
    if (pos(p?.discPrice)) { row.discPrice = pos(p.discPrice); row.discCurrency = cur(p.discCurrency || p.currency); }
    if (p?.lv30) row.lv30 = true;
    if (p?.fireNoDisc) row.fireNoDisc = true; // not signed 5% off → fired instead of listed (user 2026-11-06)
    if (Object.keys(row).length) players[id] = row;
  }
  return {
    defaults: {
      sellable: def(raw?.defaults?.sellable, { price: 20, currency: 'APK' }),
      stok: def(raw?.defaults?.stok, { price: pos(last?.spenderStockPrice) || 99999, currency: last?.spenderStockCurrency ? cur(last.spenderStockCurrency) : 'TIX' })
    },
    players
  };
}

// The price player p is listed at. `discounted`: signed at the 5% discount when known; otherwise its
// locked salary clearly under its value counts as discounted.
function listPrice(pricing, p, { stok = false, discounted = null } = {}) {
  const kind = stok ? 'stok' : 'sellable';
  const own = pricing.players[p.id] || {};
  const salary = R.salaryOf(p), value = Number(p.baseSalary) || 0;
  const disc = discounted ?? (salary > 0 && value > 0 && salary <= Math.floor(value * 0.96));
  if (own.fireNoDisc && !disc) return { fire: true, kind, discounted: false };
  if (disc && own.discPrice) return { price: own.discPrice, currency: own.discCurrency || own.currency || pricing.defaults[kind].currency, kind, discounted: true };
  if (own.price) return { price: own.price, currency: own.currency, kind, discounted: Boolean(disc) };
  return { price: pricing.defaults[kind].price, currency: pricing.defaults[kind].currency, kind, discounted: Boolean(disc), isDefault: true };
}

// The pricing without the Auto Trade engine (Match and Cards edition).
class TradePricing {
  constructor({ store, onChanged = null }) {
    this.store = store;
    this.onChanged = onChanged;
    const saved = store.getAutoTrade2?.() || null;
    this.pricing = normPricing(saved?.pricing, saved?.lastConfig);
  }

  _isStok(p) {
    const stok = (this.store.getCardRoles?.() || []).filter(r => /^stok|^stock/i.test(String(r.name).trim())).map(r => r.id);
    return (R.roleMapFrom(this.store.getCardMetadata?.() || {}).get(p.id) || []).some(r => stok.includes(r));
  }

  _listPrice(p) { return listPrice(this.pricing, p, { stok: p.stok ?? this._isStok(p) }); }

  savePricing(raw = {}) {
    const saved = this.store.getAutoTrade2?.() || { version: 2 };
    this.pricing = normPricing({ defaults: { ...this.pricing.defaults, ...(raw.defaults || {}) }, players: raw.players ?? this.pricing.players }, saved.lastConfig);
    this.store.saveAutoTrade2({ ...saved, pricing: this.pricing });
    this.onChanged?.();
    return JSON.parse(JSON.stringify(this.pricing));
  }
}

module.exports = { normPricing, listPrice, TradePricing };
