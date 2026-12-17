// PK places for Auto Play (user 2026-12-14). The game's patch of 2026-12-14: at most 20 teams of
// one IP address can be in PK matches (Quick Play, Auto PK) at the same time; a team over the
// limit cannot open or join one until another finishes.
//
// The user's rules:
// - every account has a daily match count: a number or unlimited (-1). It counts from the game's
//   daily reset (midnight Manila = 19:00 TR); a stop and start does not reset it, raising it lets
//   the account play on.
// - defaults: Main, 2. Main and Side unlimited (Side only while the unlimited ones fit the places,
//   in account order), customers 0, every other role 5. At most `slots` accounts are unlimited.
// - a place belongs to an account (not to one match): an unlimited account keeps it; an account
//   with a count keeps it until its count is played, then the next account in line takes it
//   (Dummy1 ×5, then Dummy2 ×5 … — not one match each in turn).
// - line order: unlimited accounts first (by the priority roles, then the account order), then the
//   others by the role order, then the account order. fullMode 'countFirst' puts the counted
//   accounts first (the user's choice when every place is unlimited).
// - an account that cannot play (injured, daily PK limit, stopped) gives its place to the next
//   one and gets back in line when it can.
// - only accounts whose Auto Play the user started take part; an account with its count played
//   waits without signing in.
const DEFAULT_SLOTS = 20;
const MAX_SLOTS = 20;
const COUNTS_TTL_MS = 2000;
const DEFAULT_COUNT = 5;
const UNLIMITED = -1;
const UNLIMITED_ROLES = ['main', 'main2', 'side'];
const SAVE_DELAY_MS = 3000;

function manilaDay(now) { return new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10); }
function nextManilaMidnight(now) {
  const H8 = 8 * 3600 * 1000;
  const d = new Date(now + H8);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 30) - H8;
}

class PkGate {
  // roleOf(id): 'main' | 'main2' | 'side' | 'customer' | a role id; accounts(): [{ id }] in the
  // user's account order
  // routeOf(id): the IP route of the account (net-routes.cjs) or null for the home IP; every route
  // has its own places (user 2026-12-17: the game's limit is per IP)
  constructor({ store, roleOf, accounts, onChanged = null, now = () => Date.now(), routeOf = () => null }) {
    this.routeOf = routeOf;
    this.store = store;
    this.roleOf = roleOf;
    this.accounts = accounts;
    this.onChanged = onChanged;
    this.now = now;
    this.holders = new Set();
    this.waiting = new Map(); // accountId -> { grant, since, onWait }
    // accounts whose Auto Play runs (joined at its start, before the daily routine: Friendly / Group
    // matches are no PK and run for every account at once, user 2026-12-14). An unlimited one keeps a
    // place reserved while its routine runs, so a counted account that finished its routine first
    // does not take it; `away` (daily PK limit) gives the reservation up.
    this.joined = new Set();
    this.away = new Set();
    this.played = this._loadPlayed();
    this.saveTimer = null;
    this.dayTimer = null;
    this._armDay();
  }

  // ---- settings
  config() {
    const c = this.store.getSettings()?.autoPlayPk || {};
    const slots = Math.min(MAX_SLOTS, Math.max(1, Math.round(Number(c.slots) || DEFAULT_SLOTS)));
    return {
      // the user may turn the places off (user 2026-12-14: when the game turns out not to refuse a
      // 21st PK match); the daily counts still apply then
      enabled: c.enabled !== false,
      slots,
      counts: c.counts && typeof c.counts === 'object' ? c.counts : {},
      roleOrder: Array.isArray(c.roleOrder) ? c.roleOrder : [],
      priorityRoles: Array.isArray(c.priorityRoles) ? c.priorityRoles : UNLIMITED_ROLES,
      fullMode: c.fullMode === 'countFirst' ? 'countFirst' : 'unlimited',
      // "son sonsuz" (user 2026-12-17): one account per IP route plays its own count first, then, when
      // nobody else of that route waits for a place, goes on as if unlimited
      closers: c.closers && typeof c.closers === 'object' ? c.closers : {}
    };
  }

  // the IP route of an account ('home' or a server id); '#short' jobs count on their account
  routeKey(id) { return this.routeOf(String(id).split('#')[0]) || 'home'; }
  _isCloser(id, cfg = this.config()) { const r = this.routeKey(id); return cfg.closers[r] === id; }

  // every account's count: the saved one, else the default. Kept while the settings and the account
  // list are the same objects, at most COUNTS_TTL_MS (user 2026-12-14 "uygulama yanıt vermiyor": with
  // 1145 accounts every release ran remaining() per waiting account, each one counts() with a role
  // look-up per account (a search of the list) - ~10^9 steps, the main process stood still)
  counts() {
    const cfg = this.config();
    const list = this.accounts();
    const memo = this._countsMemo;
    if (memo && memo.settings === this.store.getSettings() && memo.list === list && this.now() - memo.at < COUNTS_TTL_MS) return memo.out;
    const roles = this._roles(list);
    const out = {};
    // every IP route has its own places, so its own unlimited ones (user 2026-12-17)
    const unlimited = new Map();
    const addU = id => { const r = this.routeKey(id); unlimited.set(r, (unlimited.get(r) || 0) + 1); };
    for (const a of list) {
      const v = cfg.counts[a.id];
      if (v != null && Number.isFinite(Number(v))) { out[a.id] = Number(v) < 0 ? UNLIMITED : Math.floor(Number(v)); if (out[a.id] === UNLIMITED) addU(a.id); }
    }
    // defaults: Main / 2. Main first, then Side in account order, while places are left
    const rank = id => { const r = roles.get(id); return r === 'main' ? 0 : r === 'main2' ? 1 : r === 'side' ? 2 : 3; };
    const pending = list.filter(a => out[a.id] == null);
    for (const a of [...pending].sort((x, y) => rank(x.id) - rank(y.id))) {
      const role = roles.get(a.id);
      if (role === 'customer') out[a.id] = 0;
      else if (UNLIMITED_ROLES.includes(role) && (unlimited.get(this.routeKey(a.id)) || 0) < cfg.slots) { out[a.id] = UNLIMITED; addU(a.id); }
      else out[a.id] = DEFAULT_COUNT;
    }
    this._countsMemo = { settings: this.store.getSettings(), list, at: this.now(), out };
    return out;
  }

  // every account's role, read once (same list object, at most COUNTS_TTL_MS)
  _roles(list = this.accounts()) {
    const memo = this._rolesMemo;
    if (memo && memo.list === list && this.now() - memo.at < COUNTS_TTL_MS) return memo.roles;
    const roles = new Map(list.map(a => [a.id, this.roleOf(a.id)]));
    this._rolesMemo = { list, at: this.now(), roles };
    return roles;
  }

  // save counts for ids; value: number ≥ 0 or -1 (unlimited). Refuses more unlimited than places.
  setCounts(ids, value) {
    const cfg = this.config();
    const v = Number(value) < 0 ? UNLIMITED : Math.max(0, Math.floor(Number(value) || 0));
    const current = this.counts();
    const next = { ...current };
    for (const id of ids || []) next[id] = v;
    if (v === UNLIMITED) {
      const per = new Map();
      for (const [id, c] of Object.entries(next)) if (c === UNLIMITED) { const r = this.routeKey(id); per.set(r, (per.get(r) || 0) + 1); }
      for (const n of per.values()) if (n > cfg.slots) {
        const e = new Error(`At most ${cfg.slots} accounts can be unlimited`);
        e.code = 'tooManyUnlimited'; e.params = { max: cfg.slots };
        throw e;
      }
    }
    // a closer that is made unlimited / 0 by hand is not the closer any more
    const closers = { ...cfg.closers };
    for (const id of ids || []) for (const [r, c] of Object.entries(closers)) if (c === id && v === UNLIMITED) delete closers[r];
    this._saveConfig({ counts: next, closers });
    this._pump();
  }

  setConfig(patch = {}) {
    const p = {};
    if (patch.slots != null) {
      p.slots = Math.min(MAX_SLOTS, Math.max(1, Math.round(Number(patch.slots) || DEFAULT_SLOTS)));
      const per = new Map();
      for (const [id, c] of Object.entries(this.counts())) if (c === UNLIMITED) { const r = this.routeKey(id); per.set(r, (per.get(r) || 0) + 1); }
      const unlimited = Math.max(0, ...per.values());
      if (unlimited > p.slots) { const e = new Error(`${unlimited} accounts are unlimited; set fewer first`); e.code = 'slotsBelowUnlimited'; e.params = { count: unlimited }; throw e; }
    }
    if (Array.isArray(patch.roleOrder)) p.roleOrder = patch.roleOrder.map(String);
    if (Array.isArray(patch.priorityRoles)) p.priorityRoles = patch.priorityRoles.map(String);
    if (patch.fullMode) p.fullMode = patch.fullMode === 'countFirst' ? 'countFirst' : 'unlimited';
    if (patch.enabled != null) p.enabled = Boolean(patch.enabled);
    this._saveConfig(p);
    this._pump();
  }

  // the closer of a route (null = none): its count becomes ${DEFAULT_COUNT} (user: "maç sayısı otomatik 5")
  setCloser(route, accountId = null) {
    const cfg = this.config();
    const closers = { ...cfg.closers };
    if (!accountId) delete closers[route];
    else {
      if (!this.accounts().some(a => a.id === accountId)) throw new Error('Account not found.');
      if (this.routeKey(accountId) !== route) throw new Error('This account does not go out through this IP.');
      closers[route] = accountId;
    }
    const patch = { closers };
    if (accountId) patch.counts = { ...this.counts(), [accountId]: DEFAULT_COUNT };
    this._saveConfig(patch);
    this._pump();
  }

  _saveConfig(patch) {
    const s = this.store.getSettings() || {};
    const cur = s.autoPlayPk || {};
    const next = { ...cur, ...patch };
    // the counts are kept in full (defaults written once the user changes anything), so a new
    // account later gets its own default
    this.store.saveSettings({ ...s, autoPlayPk: next });
    this.onChanged?.();
  }

  // ---- daily counter
  _loadPlayed() {
    const p = this.store.getSettings()?.autoPlayPkPlayed;
    const day = manilaDay(this.now());
    return p && p.day === day && p.counts ? { day, counts: { ...p.counts } } : { day, counts: {} };
  }

  _today() {
    const day = manilaDay(this.now());
    if (this.played.day !== day) { this.played = { day, counts: {} }; this._savePlayedSoon(); }
    return this.played.counts;
  }

  _savePlayedSoon() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this.flush(); }, SAVE_DELAY_MS);
    this.saveTimer.unref?.();
  }

  flush() {
    const s = this.store.getSettings() || {};
    this.store.saveSettings({ ...s, autoPlayPkPlayed: { day: this.played.day, counts: this.played.counts } });
  }

  _armDay() {
    clearTimeout(this.dayTimer);
    this.dayTimer = setTimeout(() => { this._today(); this._pump(); this.onChanged?.(); this._armDay(); }, Math.max(1000, nextManilaMidnight(this.now()) - this.now()));
    this.dayTimer.unref?.();
  }

  playedOf(id) { return this._today()[id] || 0; }

  remaining(id, counts = this.counts()) {
    const base = this._baseRemaining(id, counts);
    if (base > 0) return base;
    // the closer of its route: its count is played; it plays on while no other account of the same
    // route waits for a place with matches left (it gives the place back after its match otherwise)
    const cfg = this.config();
    if (!this._isCloser(id, cfg)) return 0;
    const r = this.routeKey(id);
    for (const w of this.waiting.keys()) {
      const wid = String(w).split('#')[0];
      if (wid === id || this.routeKey(wid) !== r) continue;
      if (this._baseRemaining(wid, counts) > 0) return 0;
    }
    return 1;
  }
  _baseRemaining(id, counts = this.counts()) {
    const c = counts[id];
    if (c === UNLIMITED) return Infinity;
    return Math.max(0, (c ?? DEFAULT_COUNT) - this.playedOf(id));
  }

  // one match started by this account
  addPlayed(id) {
    const t = this._today();
    t[id] = (t[id] || 0) + 1;
    this._savePlayedSoon();
    this.onChanged?.();
    return this.remaining(id);
  }

  // ---- places
  // Resolves when the account holds a place (and has matches left). onWait({ state: 'queue', pos } |
  // { state: 'done', played, count }) tells the account's row what it waits for.
  acquire(id, { signal = null, onWait = null } = {}) {
    if (this.holders.has(id)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(abortError());
      const entry = { grant: resolve, since: this.now(), onWait };
      this.waiting.set(id, entry);
      signal?.addEventListener('abort', () => {
        if (this.waiting.get(id) === entry) { this.waiting.delete(id); this._pump(); reject(abortError()); }
      }, { once: true });
      this._pumpSoon();
    });
  }

  release(id) {
    if (this.holders.delete(id)) { this._pump(); this.onChanged?.(); }
  }

  // A short job that the game refused for the IP limit (Friendly / Group Match, user 2026-12-14):
  // run again once a place is free. An account holding its Auto Play place uses that one.
  async withPlace(id, fn, signal = null) {
    if (this.holders.has(id)) return fn();
    const key = `${id}#short`;
    await this.acquire(key, { signal });
    try { return await fn(); } finally { this.release(key); }
  }

  join(id) { this.joined.add(id); this.away.delete(id); }
  leave(id) { this.joined.delete(id); this.away.delete(id); this._pump(); }
  setAway(id, on) { if (on) this.away.add(id); else this.away.delete(id); this._pump(); }

  // accounts asking in the same moment are ranked together (not first come, first served)
  _pumpSoon() {
    if (this.pumpQueued) return;
    this.pumpQueued = true;
    setImmediate(() => { this.pumpQueued = false; this._pump(); });
  }

  // a bulk start goes in line order, so the unlimited accounts are not behind the counted ones
  sortForStart(ids) {
    const cfg = this.config();
    const counts = this.counts();
    const order = new Map(this.accounts().map((a, i) => [a.id, i]));
    const roles = this._roles();
    const key = id => this._rankKey(id, counts, cfg, order, roles);
    return [...ids].sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; });
  }

  _rankKey(id, counts, cfg, order, roles = null) {
    // a closer that has played its own count waits behind everybody
    if (cfg.closers && this._isCloser(id, cfg) && this._baseRemaining(id, counts) <= 0) return [9, 999, order.get(id) ?? 1e9];
    const unlimited = counts[id] === UNLIMITED;
    const role = roles ? roles.get(id) : this.roleOf(id);
    const first = cfg.fullMode === 'countFirst' ? !unlimited : unlimited;
    const list = unlimited ? cfg.priorityRoles : cfg.roleOrder;
    const ri = list.indexOf(role);
    return [first ? 0 : 1, ri < 0 ? 999 : ri, order.get(id) ?? 1e9];
  }

  _pump() {
    const cfg = this.config();
    const counts = this.counts();
    const order = new Map(this.accounts().map((a, i) => [a.id, i]));
    const roles = this._roles();
    const keys = new Map();
    const keyOf = id => { let k = keys.get(id); if (!k) { k = this._rankKey(id, counts, cfg, order, roles); keys.set(id, k); } return k; };
    const cmp = (a, b) => { const x = keyOf(a), y = keyOf(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
    const ready = [...this.waiting.keys()].filter(id => this.remaining(id, counts) > 0).sort(cmp);
    const places = cfg.enabled ? cfg.slots : Infinity;
    // every IP route has its own places; '#short' jobs count on their account's route
    const routeKey = id => this.routeOf(String(id).split('#')[0]) || 'home';
    const held = new Map();
    for (const id of this.holders) { const r = routeKey(id); held.set(r, (held.get(r) || 0) + 1); }
    // places kept for unlimited accounts that run but are not in line yet (their routine runs)
    const reserved = new Map();
    if (cfg.fullMode !== 'countFirst') for (const id of this.joined) if (counts[id] === UNLIMITED && !this.holders.has(id) && !this.waiting.has(id) && !this.away.has(id)) { const r = routeKey(id); reserved.set(r, (reserved.get(r) || 0) + 1); }
    const blocked = new Set();
    for (let i = 0; i < ready.length;) {
      const id = ready[i];
      const r = routeKey(id);
      const free = places - (held.get(r) || 0) - (counts[id] === UNLIMITED ? 0 : (reserved.get(r) || 0));
      if (free <= 0 || blocked.has(r)) { blocked.add(r); i++; continue; }
      ready.splice(i, 1);
      const entry = this.waiting.get(id);
      this.waiting.delete(id);
      this.holders.add(id);
      held.set(r, (held.get(r) || 0) + 1);
      entry.grant();
    }
    // tell the rest where they are
    ready.forEach((id, i) => this.waiting.get(id)?.onWait?.({ state: 'queue', pos: i + 1 }));
    for (const [id, entry] of this.waiting) if (this.remaining(id, counts) <= 0) entry.onWait?.({ state: 'done', played: this.playedOf(id), count: counts[id] ?? DEFAULT_COUNT });
  }

  snapshot() {
    const cfg = this.config();
    const counts = this.counts();
    // per IP route: places taken, accounts in line, unlimited ones, its closer; the route of every
    // account that does not go out through the home IP
    const routes = { home: { holders: 0, waiting: 0, unlimited: 0, closer: cfg.closers.home || null } };
    const routeOf = {};
    const of = r => (routes[r] ||= { holders: 0, waiting: 0, unlimited: 0, closer: cfg.closers[r] || null });
    for (const a of this.accounts()) { const r = this.routeKey(a.id); if (r !== 'home') routeOf[a.id] = r; if (counts[a.id] === UNLIMITED) of(r).unlimited++; else of(r); }
    for (const id of this.holders) of(this.routeKey(id)).holders++;
    for (const id of this.waiting.keys()) of(this.routeKey(id)).waiting++;
    return { ...cfg, counts, played: { ...this._today() }, day: this.played.day, holders: [...this.holders], waiting: [...this.waiting.keys()], routes, routeOf };
  }
}

function abortError() { const e = new Error('Aborted'); e.name = 'AbortError'; return e; }

module.exports = { PkGate, UNLIMITED, DEFAULT_COUNT, MAX_SLOTS, manilaDay };
