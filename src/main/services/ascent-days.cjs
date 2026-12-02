// Elite Ascent: wins / losses per game day, last 3 days kept (user 2026-12-03).
// The game day turns at 19:00 TR = 00:00 Manila (UTC+8), the same day the other services use.
const DAYS_KEPT = 3;
const dayOf = (ms) => new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10);

// days: { accountId: { 'YYYY-MM-DD': { w, l } } } -> new object with the result added, old days dropped.
function record(days, id, won, ms) {
  const out = { ...(days || {}) };
  const mine = { ...(out[id] || {}) };
  const k = dayOf(ms);
  const cur = mine[k] || { w: 0, l: 0 };
  mine[k] = { w: cur.w + (won ? 1 : 0), l: cur.l + (won ? 0 : 1) };
  out[id] = prune(mine, ms);
  return out;
}

function prune(mine, ms) {
  const keep = new Set();
  for (let i = 0; i < DAYS_KEPT; i++) keep.add(dayOf(ms - i * 24 * 3600 * 1000));
  return Object.fromEntries(Object.entries(mine || {}).filter(([k]) => keep.has(k)));
}

// -> { accountId: { w, l, days: { day: {w,l} } } } counting only the last 3 game days.
function totals(days, ms) {
  const out = {};
  for (const [id, mine] of Object.entries(days || {})) {
    const kept = prune(mine, ms);
    let w = 0, l = 0;
    for (const v of Object.values(kept)) { w += v.w || 0; l += v.l || 0; }
    out[id] = { w, l, days: kept };
  }
  return out;
}

// Accounts whose 3-day losses are >= n.
const selectByLosses = (tot, n) => Object.keys(tot || {}).filter(id => (tot[id].l || 0) >= n);

module.exports = { DAYS_KEPT, dayOf, record, prune, totals, selectByLosses };
