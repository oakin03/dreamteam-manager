// Estimated syntheses left (user 2026-12-19): from the last Cards scan, how many syntheses each
// level (1★→2★ … 4★→5★) can still make, Team and No Team apart. Results are partly random, so
// the run is simulated several times with the synthesis-service rules and averaged:
//   - order as "Do both": No Team on every level first, then Team;
//   - Team: 4 cards of the same player → that player one level up;
//   - No Team: one card each of the 4 different No Team players with the most cards → a random
//     card one level up. Which player is unknown: one of all the game's team players (every
//     roster player is in the scan, cards or not) or of the No Team players we own, all alike;
//   - success rates 100 / 75 / 50 / 25 % (user 2026-12-19); a failure gives one of the 4 back;
//   - X players are never used; with "5★ as No Team" the cards of 5★ team players are No Team.
const LEVELS = [1, 2, 3, 4];
const RATES = { 1: 1, 2: 0.75, 3: 0.5, 4: 0.25 };

// tiny max-heap of [qty, id]
function heapPush(h, e) { h.push(e); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] >= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }
function heapPop(h) {
  const top = h[0], last = h.pop();
  if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] > h[m][0]) m = l; if (r < h.length && h[r][0] > h[m][0]) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } }
  return top;
}

function once(team, noTeam, pool, rnd, rates) {
  // team / noTeam: Map id -> { [level]: qty } (copied); pool: [{ id, noTeam }]
  const out = { team: { 1: 0, 2: 0, 3: 0, 4: 0 }, noTeam: { 1: 0, 2: 0, 3: 0, 4: 0 } };
  const add = (m, id, lv, n) => { let e = m.get(id); if (!e) m.set(id, e = {}); e[lv] = (e[lv] || 0) + n; };
  for (const lv of LEVELS) {
    const h = [];
    for (const [id, c] of noTeam) if (c[lv] > 0) heapPush(h, [c[lv], id]);
    while (h.length >= 4) {
      const four = [heapPop(h), heapPop(h), heapPop(h), heapPop(h)];
      out.noTeam[lv]++;
      for (const f of four) f[0]--;
      if (rnd() < rates[lv]) {
        const p = pool[Math.floor(rnd() * pool.length)];
        if (p) add(p.noTeam ? noTeam : team, p.id, lv + 1, 1);
      } else four[Math.floor(rnd() * 4)][0]++;
      for (const f of four) if (f[0] > 0) heapPush(h, f);
    }
  }
  for (const lv of LEVELS) {
    for (const c of team.values()) {
      let q = c[lv] || 0;
      while (q >= 4) {
        out.team[lv]++;
        if (rnd() < rates[lv]) { q -= 4; c[lv + 1] = (c[lv + 1] || 0) + 1; } else q -= 3;
      }
      c[lv] = q;
    }
  }
  return out;
}

// players: Cards scan players ({ playerId, noTeam, x, stars, cards: { level: qty } }).
function estimate(players, { maxedAsNoTeam = false, minStars = 5, runs = 40, rates = RATES, seed = 1 } = {}) {
  let s = seed >>> 0 || 1;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const team = new Map(), noTeam = new Map(), pool = [];
  for (const p of players || []) {
    if (!p || p.x || p.active === false || !p.playerId) continue;
    const nt = Boolean(p.noTeam) || (maxedAsNoTeam && Number(p.stars) >= minStars);
    pool.push({ id: p.playerId, noTeam: nt });
    const c = {};
    for (const [lv, q] of Object.entries(p.cards || p.inventoryLevels || {})) if (Number(q) > 0) c[Number(lv)] = Number(q);
    (nt ? noTeam : team).set(p.playerId, c);
  }
  const sum = { team: { 1: 0, 2: 0, 3: 0, 4: 0 }, noTeam: { 1: 0, 2: 0, 3: 0, 4: 0 } };
  for (let i = 0; i < runs; i++) {
    const copy = m => new Map([...m].map(([k, v]) => [k, { ...v }]));
    const r = once(copy(team), copy(noTeam), pool, rnd, rates);
    for (const k of ['team', 'noTeam']) for (const lv of LEVELS) sum[k][lv] += r[k][lv];
  }
  for (const k of ['team', 'noTeam']) for (const lv of LEVELS) sum[k][lv] = Math.round(sum[k][lv] / runs);
  return sum;
}

module.exports = { estimate, RATES };
