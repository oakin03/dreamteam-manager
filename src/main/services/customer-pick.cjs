// Müşteri seçimi + Scout Avcısı "fill to N" (user 2026-12-24/25). Pure logic over the Market ›
// Listings rows (both tables), so the Market page and Scout Avcısı use the same rules:
//
//   Customer pick: for each player of the customer's order (name + remaining "kalan") tick our
//   listings for him. Never a BASE listing, never a customer-role account, never a listing under
//   minPct % of the player's current value. The priority accounts (a name prefix the user picks)
//   come first, but a priority listing under the value floor goes with the rest; inside a group the
//   highest salary first, the same salary → EXPIRED before LISTED. Wembanyama: from accounts holding
//   at least two above WEMBY_SALARY, all but the lowest one of each account (priority first); still
//   short → accounts with the least TK. The extra rule (last time: kalan > 25 → kalan + 12, not
//   Wembanyama) is asked at every run.
//
//   Fill: for each player, how many of our (not customer) listings are at lo..hi APK; a Scout plan
//   buys target − that count.
const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
const WEMBY = 'victorwembanyama';
const WEMBY_SALARY = 2375;
const PRIORITY_PCT = 85;
const RETRY = new Set(['ready', 'failed', 'stopped', 'owned']);
const isBase = r => r.salary != null && r.base > 0 && r.salary <= r.base;

// "Jayson Tatum 60", "Jayson Tatum<TAB>60", "60 Jayson Tatum" (pasted from the sheet) → [{ name, left }]
function parseOrder(text) {
  const out = [];
  const seen = new Map();
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    let m = line.match(/^(.*?[^\d\s].*?)[\s:;,=|-]+(\d+)$/);
    let name = m?.[1];
    let left = m ? Number(m[2]) : null;
    if (!m) { m = line.match(/^(\d+)[\s:;,=|-]+(.*[^\d\s].*)$/); name = m?.[2]; left = m ? Number(m[1]) : null; }
    if (!name || !(left >= 0)) continue;
    name = name.replace(/[\s:;,=|-]+$/, '').trim();
    const key = norm(name);
    if (!key) continue;
    if (seen.has(key)) { seen.get(key).left += left; continue; }
    const item = { name, left };
    seen.set(key, item);
    out.push(item);
  }
  return out;
}

// the Players entry for an order name (exact, then a unique "contains")
function findPlayer(name, players) {
  const key = norm(name);
  const list = players || [];
  const exact = list.filter(p => norm(p.name) === key);
  if (exact.length) return exact[0];
  const part = list.filter(p => norm(p.name).includes(key) || key.includes(norm(p.name)));
  return part.length === 1 ? part[0] : null;
}

const order = (a, b) => (b.salary - a.salary) || ((a.status === 'EXPIRED' ? 0 : 1) - (b.status === 'EXPIRED' ? 0 : 1));

// the player's salary floor: its own (user's per-player floor) or minPct % of its current value
const floorsOf = minSalary => new Map(Object.entries(minSalary || {}).filter(([, v]) => Number(v) > 0).map(([k, v]) => [norm(k), Number(v)]));
function floorFor(name, player, floors, minPct) {
  const own = floors.get(norm(player?.name || name)) ?? floors.get(norm(name)) ?? null;
  const value = Number(player?.value) || null;
  return { own, value, floor: own != null ? own : value ? (minPct / 100) * value : 0 };
}
// a listing the pick may take for this player: not BASE, not a customer account, salary at the floor or above
const usable = (r, key, floor, isCustomer) => norm(r.name) === key && RETRY.has(r.state || 'ready') && !isBase(r) && !isCustomer(r.accountId) && !(r.salary != null && r.salary < floor);

// "Pazarımda" for the auto-fill table (user 2026-12-26): per name, how many of our listings the pick
// could take (the same rules as pickForCustomer: no BASE, no customer account, nothing under the floor)
function availableFor({ names, rows, players, isCustomer = () => false, minPct = 85, minSalary = {} }) {
  const floors = floorsOf(minSalary);
  const out = {};
  for (const name of names || []) {
    const player = findPlayer(name, players);
    const key = norm(player?.name || name);
    const { floor } = floorFor(name, player, floors, minPct);
    out[name] = (rows || []).filter(r => usable(r, key, floor, isCustomer)).length;
  }
  return out;
}

// Star cards in L1 cards (L1 = 1, L2 = 4, L3 = 16 …; 4 cards of a player make its next level card).
// Cards a player still needs to reach `target` stars: one card of the target level is activated, so
// the cards held below that level count toward it, the card already used for the current stars does
// not (cards-service rules). Already there, or a card of that level or higher held → 0. Synthesis
// can fail from 2★ up; that is not counted (the user can raise a number by hand).
const LEVEL_W = l => 4 ** (Math.max(1, Number(l)) - 1);
function cardsToStar({ stars = 0, cards = {} } = {}, target) {
  const t = Math.min(5, Math.floor(Number(target)) || 0);
  if (!(t >= 1) || (Number(stars) || 0) >= t) return 0;
  const held = Object.entries(cards || {}).map(([l, q]) => [Number(l), Math.max(0, Number(q) || 0)]).filter(([l, q]) => l >= 1 && q > 0);
  if (held.some(([l]) => l >= t)) return 0;
  return Math.max(0, LEVEL_W(t) - held.reduce((s, [l, q]) => s + LEVEL_W(l) * q, 0));
}
// "Doldur": every scanned player's count for the target star, never more than Pazarımda
function starFill({ players, target, avail = {} }) {
  const out = {};
  for (const p of players || []) out[p.name] = Math.min(cardsToStar(p, target), Math.max(0, Number(avail[p.name]) || 0));
  return out;
}
// the counts as the order of the pick: only > 0, each at most what is usable on the market
function orderFromCounts(counts, avail = null) {
  return Object.entries(counts || {}).map(([name, n]) => ({ name, left: Math.max(0, Math.floor(Number(n)) || 0) }))
    .map(o => (avail && avail[o.name] != null ? { ...o, left: Math.min(o.left, Math.max(0, Number(avail[o.name]) || 0)) } : o))
    .filter(o => o.left > 0);
}

// rows: Market › Listings rows ({ ticketId, accountId, name, salary, base, price, currency, status, state })
// accountName(id), isCustomer(id), isPriority(id), tkOf(id) → number | null
// players: Players page list ({ id, name, value }); rule: { extra, over } (extra for kalan > over, never Wembanyama)
function pickForCustomer({ order: list, rows, players, accountName = id => id, isCustomer = () => false, isPriority = () => false, tkOf = () => null, rule = { extra: 12, over: 25 }, minPct = 85, minSalary = {} }) {
  // per-player lowest salary (user 2026-12-25): that salary and above are picked, below never;
  // a player without one keeps the minPct % of value floor
  const floors = floorsOf(minSalary);
  const used = new Set();
  const out = [];
  let totalTk = 0;
  for (const { name, left } of list || []) {
    const player = findPlayer(name, players);
    const key = norm(player?.name || name);
    const { own, value, floor } = floorFor(name, player, floors, minPct);
    if (value) totalTk += left * value;
    const extra = Math.max(0, Math.floor(Number(rule?.extra) || 0));
    const over = Math.floor(Number(rule?.over));
    const need = key !== WEMBY && extra > 0 && left > (Number.isFinite(over) ? over : Infinity) ? left + extra : left;
    const pool = (rows || []).filter(r => !used.has(r.ticketId) && usable(r, key, floor, isCustomer));
    // a priority listing under PRIORITY_PCT % of the value goes with the rest (user 2026-12-24)
    const prio = r => (isPriority(r.accountId) && !(own == null && value && r.salary != null && r.salary < (PRIORITY_PCT / 100) * value) ? 1 : 0);
    let picked;
    if (key === WEMBY) {
      const byAcc = new Map();
      for (const r of pool) { if (!byAcc.has(r.accountId)) byAcc.set(r.accountId, []); byAcc.get(r.accountId).push(r); }
      const rich = [];
      for (const listOf of byAcc.values()) { const hi = listOf.filter(r => r.salary > WEMBY_SALARY).sort(order); if (hi.length >= 2) rich.push(...hi.slice(0, hi.length - 1)); }
      rich.sort((a, b) => (prio(b) - prio(a)) || order(a, b));
      picked = rich.slice(0, need);
      if (picked.length < need) {
        const taken = new Set(picked.map(r => r.ticketId));
        const tk = r => tkOf(r.accountId) ?? 1e12;
        const rest = pool.filter(r => !taken.has(r.ticketId)).sort((a, b) => (prio(b) - prio(a)) || (tk(a) - tk(b)) || order(a, b));
        picked.push(...rest.slice(0, need - picked.length));
      }
    } else {
      picked = [...pool].sort((a, b) => (prio(b) - prio(a)) || order(a, b)).slice(0, need);
    }
    for (const r of picked) used.add(r.ticketId);
    const salaries = picked.map(r => r.salary).filter(v => v != null);
    out.push({
      name: player?.name || name, orderName: name, known: Boolean(player), left, need, value, floor: own,
      pool: pool.length, priorityPool: pool.filter(r => isPriority(r.accountId)).length,
      picked: picked.length, short: Math.max(0, need - picked.length),
      priority: picked.filter(r => isPriority(r.accountId)).length, expired: picked.filter(r => r.status === 'EXPIRED').length,
      minSalary: salaries.length ? Math.min(...salaries) : null, maxSalary: salaries.length ? Math.max(...salaries) : null,
      odd: picked.filter(r => !(r.currency === 'APK' && r.price >= 20 && r.price <= 25)).length,
      items: picked.map(r => ({ ticketId: r.ticketId, accountId: r.accountId, account: accountName(r.accountId), salary: r.salary, price: r.price, currency: r.currency, status: r.status, priority: Boolean(isPriority(r.accountId)) }))
    });
  }
  return { players: out, ticketIds: out.flatMap(p => p.items.map(i => i.ticketId)), picked: out.reduce((n, p) => n + p.picked, 0), short: out.reduce((n, p) => n + p.short, 0), totalTk };
}

// For Scout Avcısı: how many of each player our (not customer) accounts have at lo..hi APK and how
// many to buy up to `target`. skipStars: a player whose card on the main account has at least this many
// stars is left out (null: none).
function fillCounts({ names, rows, players, isCustomer = () => false, target = 80, lo = 20, hi = 25, skipStars = 4 }) {
  const out = [];
  const seen = new Set();
  for (const name of names || []) {
    const player = findPlayer(name, players);
    const key = norm(player?.name || name);
    if (seen.has(key)) continue;
    seen.add(key);
    const count = (rows || []).filter(r => norm(r.name) === key && !isCustomer(r.accountId) && r.currency === 'APK' && r.price >= lo && r.price <= hi).length;
    const stars = player?.card?.stars ?? null;
    const skipped = !player ? 'unknown' : (skipStars != null && stars != null && stars >= skipStars ? 'stars' : null);
    out.push({ name: player?.name || name, playerId: player?.id || null, player: player || null, count, stars, need: skipped ? 0 : Math.max(0, target - count), skipped });
  }
  return out;
}

module.exports = { parseOrder, findPlayer, pickForCustomer, fillCounts, norm, WEMBY_SALARY, availableFor, cardsToStar, starFill, orderFromCounts };
