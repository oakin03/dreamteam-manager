const { GameSocket } = require('./game-socket.cjs');
const { WIDE, eachAtOnce, eachWithSocket } = require('./wide.cjs');

// Stamina props at halftime (read from the game client 2026-10-25). The live match is on
// /simulation-server-<Server>-socket/: after `joinMatchRoom {matchId, userId, teamName, avatarUrl}`
// it sends matchInitialState / matchUpdate with { quarter (1–4, 5 = OT), isHalftime,
// halftimeCountdown, hostTeam / opponentTeam: { userId, starters[{id, name, stamina}],
// inventory[{id (inventory id), quantity, item{id, name, staminaRestore}}] } }.
// Props can only be used during the 20 s halftime:
//   updatePlayerStamina {matchId, playerId, staminaRestore, userId, inventoryId, itemName} (ack)
// Single-player stamina items (the game's own list): Water Bottle Small (+10), Medium (+30),
// Big (+50). Team items (game client 2026-12-22, live restore values 2026-12-24 from the shops):
// Functional Drink Small (+25), Medium (+50), Big (+75) on every player of the team:
//   updateAllTeamStamina {matchId, staminaRestore, userId, inventoryId, itemName} (ack)
// Settings (user 2026-12-23): "+50'likleri kullan" (Big water) and "Functional olanları kullan"
// (team drinks), both off by default. The bag (no sign-in): /socket/ getUserInventory {userId}
// -> userInventoryData [{itemId, quantity, item?}].
const SIM_PATH = '/simulation-socket/';
const serverPath = n => `/simulation-server-${n}-socket/`;
const SMALL = 'cmeuwyoyn0000kw6dybh50gq1';   // Water Bottle (Small), +10
const MEDIUM = 'cmeuwyoyn0001kw6domi4mjg0';  // Water Bottle (Medium), +30
const LARGE = 'cmeuwyoyn0002kw6d3fyk95w2';   // Water Bottle (Big), +50 (only with useBig)
const FUNC_S = 'cmr1ivqfy0002oke2v7am7jxp';  // Functional Drink (Small), +25 to the whole team
const FUNC_M = 'cmr1ius5r0001oke20n06730i';  // Functional Drink (Medium), +50
const FUNC_B = 'cmr1itw6m0000oke2zir9nvqu';  // Functional Drink (Big), +75
const TEAM = [FUNC_S, FUNC_M, FUNC_B];
const RESTORE = { [SMALL]: 10, [MEDIUM]: 30, [LARGE]: 50, [FUNC_S]: 25, [FUNC_M]: 50, [FUNC_B]: 75 };
const NAMES = { [SMALL]: 'Water Bottle (Small)', [MEDIUM]: 'Water Bottle (Medium)', [LARGE]: 'Water Bottle (Big)', [FUNC_S]: 'Functional Drink (Small)', [FUNC_M]: 'Functional Drink (Medium)', [FUNC_B]: 'Functional Drink (Big)' };
// What a prop is worth: its TK price in the game's rotating shop (live 2026-12-24). The team drink
// is chosen by this: the plan with the lowest price that fills the first five (see planTeam).
const COST = { [SMALL]: 1000, [MEDIUM]: 2000, [LARGE]: 3000, [FUNC_S]: 5000, [FUNC_M]: 10000, [FUNC_B]: 15000 };
// a stamina point a starter misses after the props counts as this much TK (a +10 is worth using
// for 4 points, a +30 for 8; a team drink only when it saves single waters or fills real gaps)
const MISS_COST = 250;
const KEY = { [SMALL]: 'small', [MEDIUM]: 'medium', [LARGE]: 'large', [FUNC_S]: 'funcS', [FUNC_M]: 'funcM', [FUNC_B]: 'funcB' };
const TARGET = 95;          // fill every starter to 95+
const MEDIUM_MAX = 75;      // 75 or below (25+ missing): +30 first; above it +10 (user 2026-11-06)
const WAIT_HALFTIME_MS = 20 * 60 * 1000;
const TIMEOUT_MS = 8000;

function abortError() { const e = new Error('Aborted'); e.name = 'AbortError'; return e; }

// Which prop a starter gets next (or null), until 95: at 75 or below a +30, above it a +10
// (15 → three +30s; 55 → +30 then +10). When the one it needs has run out the other is used,
// but a +30 never above 85 (it would mostly be wasted). With useBig the same rule goes one step
// up: a +50 when 45+ are missing (at 50 or below), and in place of a missing +30 at 65 or below.
function nextProp(stamina, left, useBig = false) {
  if (stamina >= TARGET) return null;
  const big = useBig && left[LARGE] > 0;
  if (big && stamina <= TARGET - 45) return LARGE;
  if (stamina <= MEDIUM_MAX) return left[MEDIUM] > 0 ? MEDIUM : left[SMALL] > 0 ? SMALL : big && stamina <= 65 ? LARGE : null;
  if (left[SMALL] > 0) return SMALL;
  if (left[MEDIUM] > 0 && stamina <= 85) return MEDIUM;
  return null;
}

// The single waters of the first five after a team drink of +t (lowest first, shared bag).
function singlesAfter(staminas, t, left, useBig) {
  const l = { ...left };
  let cost = 0, miss = 0;
  const used = [];
  const order = staminas.map((s, i) => ({ i, s: Math.min(100, s + t) })).sort((a, b) => a.s - b.s);
  for (const p of order) {
    for (let it; (it = nextProp(p.s, l, useBig));) { l[it]--; cost += COST[it]; used.push([p.i, it]); p.s = Math.min(100, p.s + RESTORE[it]); }
    miss += Math.max(0, TARGET - p.s);
  }
  return { cost, miss, used };
}
// The team drinks to use at halftime (user 2026-12-23: "the most ideal way", with the settings on
// or off): every mix of the drinks in the bag is tried with the single waters it leaves; the one
// with the lowest price (props + missed points) wins, on a tie the one with fewer props.
function planTeam(staminas, left, { useBig = false, useFunctional = false } = {}) {
  const none = singlesAfter(staminas, 0, left, useBig);
  let best = { team: [], cost: none.cost + none.miss * MISS_COST, n: none.used.length };
  if (!useFunctional || !staminas.length) return best.team;
  const max = id => Math.min(Number(left[id]) || 0, 3);
  for (let s = 0; s <= max(FUNC_S); s++) for (let m = 0; m <= max(FUNC_M); m++) for (let b = 0; b <= max(FUNC_B); b++) {
    const t = 25 * s + 50 * m + 75 * b;
    if (!t || t > 100 + 75) continue;
    const r = singlesAfter(staminas, t, left, useBig);
    const team = [...Array(b).fill(FUNC_B), ...Array(m).fill(FUNC_M), ...Array(s).fill(FUNC_S)];
    const cost = team.reduce((n, id) => n + COST[id], 0) + r.cost + r.miss * MISS_COST;
    const n = team.length + r.used.length;
    if (cost < best.cost || (cost === best.cost && n < best.n)) best = { team, cost, n };
  }
  return best.team;
}

class PropService {
  constructor({ store, activity, sessions, onChanged, createSocket, now = () => Date.now() }) {
    Object.assign(this, { store, activity, sessions, createSocket, now });
    this.onChanged = onChanged || (() => {});
    this.runs = {};   // accountId -> { status, quarter, countdown, used{small,medium}, players[], message }
    this.bags = {};   // accountId -> { small, medium, large, readAt }
    this.controllers = new Map();
  }

  snapshot() { return { runs: JSON.parse(JSON.stringify(this.runs)), bags: { ...this.bags }, busy: [...this.controllers.keys()], options: this.options() }; }
  options() { const o = this.store.getSettings?.()?.propOptions || {}; return { useBig: Boolean(o.useBig), useFunctional: Boolean(o.useFunctional) }; }
  setOptions(patch = {}) {
    const s = this.store.getSettings?.() || {};
    const next = { ...this.options() };
    for (const k of ['useBig', 'useFunctional']) if (k in patch) next[k] = Boolean(patch[k]);
    this.store.saveSettings?.({ ...s, propOptions: next });
    this.onChanged();
    return this.snapshot();
  }
  _account(id) { return this.store.getAccounts().find(a => a.id === id) || null; }
  _userId(id) { return this.store.getAccountProfile?.()?.accounts?.[id]?.userId || null; }
  _log(id, level, code, params, message) {
    this.activity.add({ level, accountId: id, accountName: this._account(id)?.name || '', taskName: 'Props', code, params, message });
  }
  _set(id, patch) { this.runs[id] = { ...(this.runs[id] || {}), ...patch }; this.onChanged(); }
  stop(id) { this.controllers.get(id)?.abort(); }

  // Props left in every bag (no sign-in).
  async bagsOf(accountIds) {
    const ids = accountIds || this.store.getAccounts().map(a => a.id);
    // every account at once, a socket per lane
    await eachWithSocket(ids.filter(id => this._userId(id)), () => GameSocket.open({ createSocket: this.createSocket }), async (gs, id) => {
      const d = await gs.call('getUserInventory', { userId: this._userId(id) }, 'userInventoryData', { timeoutMs: TIMEOUT_MS }).catch(() => null);
      const list = Array.isArray(d) ? d : (d?.inventory || d?.items || []);
      const q = itemId => list.filter(x => (x.itemId || x.item?.id) === itemId).reduce((n, x) => n + (Number(x.quantity) || 0), 0);
      if (Array.isArray(list)) this.bags[id] = { small: q(SMALL), medium: q(MEDIUM), large: q(LARGE), funcS: q(FUNC_S), funcM: q(FUNC_M), funcB: q(FUNC_B), readAt: new Date(this.now()).toISOString() };
    });
    this.onChanged();
    return this.snapshot();
  }

  // One account: find its match, wait for halftime, fill its starters, report, leave.
  async run(id) {
    if (this.controllers.has(id)) throw new Error('Props are already being used for this account.');
    const account = this._account(id);
    if (!account) throw new Error('Account not found.');
    const controller = new AbortController();
    this.controllers.set(id, controller);
    this._set(id, { status: 'finding', startedAt: new Date(this.now()).toISOString(), used: { small: 0, medium: 0, large: 0, funcS: 0, funcM: 0, funcB: 0 }, players: [], message: null, quarter: null, countdown: null });
    this._go(id, account, controller.signal)
      .catch(error => {
        if (error?.name === 'AbortError') { this._set(id, { status: 'stopped' }); return; }
        this._set(id, { status: 'error', message: error.message });
        this._log(id, 'error', 'pr.failed', { error: error.message }, `Props: ${error.message}`);
      })
      .finally(() => { this.controllers.delete(id); this.onChanged(); this.bagsOf([id]).catch(() => {}); });
    return this.snapshot();
  }

  async _go(id, account, signal) {
    const session = await this.sessions.get(account, { owner: 'props' });
    const userId = session.userId;
    const sim = await GameSocket.open({ createSocket: this.createSocket, path: SIM_PATH, signal });
    let match;
    try { match = (await sim.ack('getUserActiveMatch', { userId }, { signal, timeoutMs: TIMEOUT_MS }))?.match || null; } finally { try { sim.close(); } catch {} }
    if (!match) {
      this._set(id, { status: 'noMatch' });
      this._log(id, 'warning', 'pr.noMatch', {}, 'The team is not in a match · no props used');
      return;
    }
    const conn = await GameSocket.open({ createSocket: this.createSocket, path: serverPath(match.Server || match.server || 1), cookie: session.cookieHeader, signal });
    const sock = conn.socket;
    let state = null;
    const onState = d => { if (d && (d.hostTeam || d.match)) state = d.hostTeam ? d : d.match; };
    sock.on('matchInitialState', onState);
    sock.on('matchUpdate', onState);
    try {
      sock.emit('joinMatchRoom', { matchId: match.match_id, userId, teamName: account.name, avatarUrl: null });
      const until = this.now() + WAIT_HALFTIME_MS;
      // wait for the first state
      for (let i = 0; !state && i < 40; i++) await pause(250, signal);
      if (!state) throw new Error('The match screen did not answer.');
      // quarters 3 and 4 (and overtime): the halftime is over
      if (!state.isHalftime && Number(state.quarter) >= 3) {
        this._set(id, { status: 'late', quarter: Number(state.quarter) });
        this._log(id, 'warning', 'pr.late', { quarter: Number(state.quarter) }, `The match is in quarter ${state.quarter} · halftime is over, props can only be used at halftime`);
        return;
      }
      if (!state.isHalftime) {
        this._set(id, { status: 'waitingHalftime', quarter: Number(state.quarter) || null });
        this._log(id, 'info', 'pr.waiting', { quarter: Number(state.quarter) || 1 }, `Quarter ${state.quarter || 1} · waiting for halftime`);
        while (!state.isHalftime) {
          if (this.now() > until) throw new Error('Halftime did not come.');
          if (Number(state.quarter) >= 3) { this._set(id, { status: 'late' }); this._log(id, 'warning', 'pr.missed', {}, 'Halftime passed before props could be used'); return; }
          this._set(id, { quarter: Number(state.quarter) || null });
          await pause(200, signal);
        }
      }
      await this._fill(id, match.match_id, userId, () => state, conn, signal);
    } finally {
      sock.off('matchInitialState', onState);
      sock.off('matchUpdate', onState);
      try { sock.emit('leaveMatchRoom', { matchId: match.match_id }); } catch {}
      try { conn.close(); } catch {}
    }
  }

  async _fill(id, matchId, userId, current, conn, signal) {
    const s = current();
    const mine = s.hostTeam?.userId === userId ? s.hostTeam : s.opponentTeam;
    const bag = mine?.inventory || [];
    const entry = itemId => bag.find(x => (x.item?.id || x.itemId) === itemId);
    const opt = this.options();
    const left = {};
    for (const it of [SMALL, MEDIUM, LARGE, ...TEAM]) left[it] = Number(entry(it)?.quantity) || 0;
    if (!opt.useBig) left[LARGE] = 0;
    if (!opt.useFunctional) for (const it of TEAM) left[it] = 0;
    const restore = itemId => Number(entry(itemId)?.item?.staminaRestore) || RESTORE[itemId];
    const players = (mine?.starters || []).map(p => ({ id: p.id, name: p.visualName || p.name || '?', start: Math.round(Number(p.stamina) || 0), stamina: Math.round(Number(p.stamina) || 0), small: 0, medium: 0, large: 0, team: 0 }));
    const bagOf = () => ({ bagSmall: left[SMALL], bagMedium: left[MEDIUM], bagLarge: left[LARGE], bagTeam: TEAM.reduce((n, it) => n + left[it], 0) });
    this._set(id, { status: 'using', countdown: s.halftimeCountdown ?? null, players, ...bagOf() });
    this._log(id, 'info', 'pr.halftime', { count: players.length }, `Halftime · filling ${players.length} starters to ${TARGET}+`);
    const used = { small: 0, medium: 0, large: 0, funcS: 0, funcM: 0, funcB: 0 };
    const send = (event, payload) => conn.ack(event, payload, { signal, timeoutMs: TIMEOUT_MS }).catch(error => ({ success: false, error: error.message }));
    // the team drinks first (one press fills all five), then each starter's waters
    for (const itemId of planTeam(players.map(p => p.stamina), left, opt)) {
      if (signal.aborted) throw abortError();
      if (!current().isHalftime) break;
      const e = entry(itemId);
      let r = await send('updateAllTeamStamina', { matchId, staminaRestore: restore(itemId), userId, inventoryId: e?.id, itemName: e?.item?.name || NAMES[itemId] });
      for (let t = 0; !r?.success && /wait|cooldown|too fast|slow/i.test(String(r?.error || r?.message || '')) && t < 5; t++) { await pause(300, signal); r = await send('updateAllTeamStamina', { matchId, staminaRestore: restore(itemId), userId, inventoryId: e?.id, itemName: e?.item?.name || NAMES[itemId] }); }
      if (!r?.success) { const msg = String(r?.error || r?.message || 'refused'); this._log(id, 'warning', 'pr.refused', { name: NAMES[itemId], error: msg }, `${NAMES[itemId]}: prop refused · ${msg}`); break; }
      left[itemId] -= 1; used[KEY[itemId]]++;
      for (const p of players) { p.stamina = Math.min(100, p.stamina + restore(itemId)); p.team++; }
      this._set(id, { used: { ...used }, players: players.map(x => ({ ...x })), countdown: current().halftimeCountdown ?? null, ...bagOf() });
    }
    for (const p of players.slice().sort((a, b) => a.stamina - b.stamina)) {
      for (;;) {
        if (signal.aborted) throw abortError();
        if (!current().isHalftime) break;
        const itemId = nextProp(p.stamina, left, opt.useBig);
        if (!itemId) break;
        const e = entry(itemId);
        const r = await send('updatePlayerStamina', { matchId, playerId: p.id, staminaRestore: restore(itemId), userId, inventoryId: e?.id, itemName: e?.item?.name || NAMES[itemId] });
        if (!r?.success) {
          const msg = String(r?.error || r?.message || 'refused');
          if (/wait|cooldown|too fast|slow/i.test(msg)) { await pause(300, signal); continue; }
          if (/halftime|only/i.test(msg)) break;
          this._log(id, 'warning', 'pr.refused', { name: p.name, error: msg }, `${p.name}: prop refused · ${msg}`);
          break;
        }
        left[itemId] -= 1;
        p.stamina = Math.min(100, p.stamina + restore(itemId));
        p[KEY[itemId]]++; used[KEY[itemId]]++;
        const live = current();
        this._set(id, { used: { ...used }, players: players.map(x => ({ ...x })), countdown: live.halftimeCountdown ?? null, ...bagOf() });
      }
    }
    // stamina as the game sees it now
    const after = current();
    const team = after.hostTeam?.userId === userId ? after.hostTeam : after.opponentTeam;
    for (const p of players) { const g = (team?.starters || []).find(x => x.id === p.id); if (g && Number.isFinite(Number(g.stamina))) p.stamina = Math.round(Number(g.stamina)); }
    const low = players.filter(p => p.stamina < TARGET).map(p => `${p.name} ${p.stamina}`);
    this._set(id, { status: 'done', used, players, finishedAt: new Date(this.now()).toISOString() });
    const extra = [used.large ? `${used.large} × +50` : '', ...TEAM.filter(it => used[KEY[it]]).map(it => `${used[KEY[it]]} × ${NAMES[it]}`)].filter(Boolean).join(' · ');
    this._log(id, low.length ? 'warning' : 'success', extra ? 'pr.doneMore' : 'pr.done', { small: used.small, medium: used.medium, extra, low: low.join(', ') || '—' },
      `Props used · ${used.small} × +10 · ${used.medium} × +30${extra ? ` · ${extra}` : ''}${low.length ? ` · below ${TARGET}: ${low.join(', ')}` : ' · every starter at 95+'}`);
  }
}

function pause(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(t); reject(abortError()); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

module.exports = { PropService, nextProp, planTeam, SMALL, MEDIUM, LARGE, FUNC_S, FUNC_M, FUNC_B };
