const { GameSocket } = require('./game-socket.cjs');
const { eachOnFewSockets, eachAtOnce } = require('./wide.cjs');
const { TradeGameAccount } = require('./trade-game-client.cjs');
const { OwnedSwap, isFiveError } = require('./owned-swap.cjs');
const { FRIEND_WINDOW_S, windowRefusal } = require('./friend-network.cjs');
const { RunSummary } = require('./run-summary.cjs');
const { EndTimer, normalizeTime, nextEndAt } = require('./end-time.cjs');

// per-item entries are only counted; they also feed ONE summary line per 30 min (+ a final one on stop)
const SUMMARY_MAP = {
  refreshed: 'refreshed', itemUsed: 'itemUsed', bought: 'bought', boughtSecret: 'secret', listed: 'listed', toSide: 'toSide', fired: 'fired', befriended: 'befriended',
  // a plain error shows what it was (75 failures read only "error" in the summaries of 2026-12)
  notBought: { fail: p => (p.reason === 'error' && p.detail ? String(p.detail).replace(/\d+/g, '#').slice(0, 80) : p.reason), who: p => p.player },
  refreshFailed: { fail: p => p.error || 'refresh refused' },
  toSideFailed: { fail: p => p.error, who: p => p.player },
  ownedFailed: { fail: p => p.error, who: p => p.player },
  ownedRestoreFailed: { fail: p => p.error, who: p => p.player },
  queued: 'waiting', ownedParked: 'parked', retry: 'retried', signRecovered: 'recovered',
  waitRound: { add: 'signed', n: p => Number(p.signed) || 0 }
};
// only these are written as Activity lines; everything else (also warnings and errors of ONE player) is counted
// and folded into the summary (user 2026-12-03: "Scout Avcısı'nın aktivite kayıtları hâlâ çok fazla")
const LINE_CODES = new Set(['started', 'stopped', 'drainStarted']);
const SUMMARY_EVERY_MS = 30 * 60 * 1000;

// Scout Avcısı (user 2026-11-13): runs without end like Auto Buy and pauses nothing. It watches the
// Scout board of every account and of every friend of our accounts; a player of its own list found
// there is signed and put on the market at once (Auto Trade's pricing), and shows in the bought
// table at the bottom of the page with the board it came from.
//
// Reads are anonymous (no sign-in, nobody is signed out): getFreeAgent {userId} reads ANY user's
// board, getFriendsBootstrap {userId} any account's friends (live 2026-11-11 / 11-13). Boards renew
// every 30 minutes (cooldownEnds): a board is read again right after that, at the latest every
// 10 minutes (a callback renews it earlier).
//
// Who signs (user's rules):
//   "Lv30+" off: the board's owner when it is our account and has the TK; else one of our accounts
//     that is its friend and has the TK; else (owner is ours) a new friendship: one of our accounts
//     with the TK befriends it (Main's friends list is never changed).
//   "Lv30+" on: the same, only accounts of level 30+ (the 5% salary cut chance). Last resort (user
//     2026-12-12): no other Lv30+ account can befriend and sign it → Main befriends the owner and
//     signs; that friendship stays.
//   A board of someone else with no fitting friend of ours: not signed, a warning is shown.
//   Main may sign over its existing friendships and its own board; it makes a new friendship only
//     in the Lv30+ last resort above.
// An account Auto Trade is using, or whose Auto Play runs in the browser, is not used.
//
// Friend Scouts (game update 2026-12): a friend's board can be signed from only in the LAST 10 minutes
// before it resets (it resets every 30 minutes); outside it the game refuses ("You can sign from a
// friend's board only in the last 10 minutes before it resets. Opens in N min."). A wanted player on a
// friend's board outside the window goes to the waiting list ("Bekleyenler"): the reset time is the
// board's own cooldownEnds (read once), ONE timer wakes at the earliest window, the board is read
// again, and the player is signed (still there) or dropped (gone / board renewed). No polling.
//
// Accounts (chosen at Start, remembered): `work` = whose Scouts are watched / who may buy,
// `listers` = who may list bought players. A buyer that may not list hands the player over by trade
// (Trade Center, same helper as Main -> side) to a lister, which lists it.
// A secret player is recognised by its price (the value of the day names one player).
const TICK_MS = 10 * 1000;
// A signing that failed on the connection (no reply, socket closed, signed in elsewhere, "Free agent
// list not found. Please refresh."…) is tried again (user 2026-12-16: "hatalar yüzünden alınmayan
// oyunculara tekrar deneme"): the board is read again a few seconds later and the player, still there,
// is signed — at most RETRY_MAX times for the same board. A refusal of the game (already signed, no
// TK, a full roster…) is not tried again.
const RETRY_MAX = 3;
const RETRY_AFTER_MS = 4000;
const TRANSIENT = /no reply|disconnect|timed out|timeout|signed in elsewhere|please refresh|not become ready|ECONN|socket hang up|network|joinedRoomData|tradeSelectionUpdate|not on Main/i;
const isTransient = e => !/already been signed/i.test(String(e?.message || e || '')) && TRANSIENT.test(String(e?.message || e || ''));
const TO_SIDE_TRIES = 3;
const FRIENDS_TTL_MS = 10 * 60 * 1000;
const BOARD_MAX_MS = 10 * 60 * 1000;
const AFTER_RENEW_MS = 5 * 1000;
const READ_TIMEOUT_MS = 12000;
const MAX_FRIENDS = 50;
const MAX_WARNINGS = 60;
const PAYMENT_MODE = { TIX: 'TICKET', APK: 'APK_TICKET' };
const AUTH = /auth|not authenticated|unauthor|register/i;
// the Callback item of the Free Agency window (game client 2026-11-18: useCallbackItem {userId, itemId})
const CALLBACK_ITEM_ID = 'cmhdaubrh0003okmgozsa5qdm';
const REFRESH_DEFAULT = { free: false, items: false, freeAccounts: [], itemAccounts: [] };
// Refreshing runs apart from the scan (user 2026-12-13: the scan stood still for hours while 1146
// accounts were refreshed one by one). Up to REFRESH_LIMIT accounts at once; each one spends its free
// attempts, then its Callback items one after another, reading every new board at once, until a
// wanted player is on it (that one is signed first) or nothing is left. A friend Scout's window that
// opens pauses every refresh until its round is over.
const REFRESH_LIMIT = 200;
const REFRESH_PASS_GAP_MS = 20 * 1000;
const NO_ITEMS_MS = 2 * 60 * 60 * 1000;   // an account without items is asked again after 2 h
const REFRESH_READ_AFTER_MS = 60 * 1000;  // the scan reads a refreshed board again after a minute
// "Main's signings go to a side account (spenders first)" (user 2026-11-19, default on): a player
// Main signs is traded to a side account at once and that side lists it at the Auto Trade price.
const TRADE_TRIES = 3;
const sleepMs = ms => new Promise(res => setTimeout(res, ms));
// a waiting player whose window opened stays in the table this long with its result (user 2026-12-03:
// the Scout resets 10 minutes later and the player is gone anyway)
const OPENED_KEEP_MS = 10 * 60 * 1000;

class ScoutHunter {
  constructor({ store, activity, sessions, friendNet, onChanged, createSocket, gameHealth = null, priceOf = null, recordListed = null, isBusy = () => false, roleOf = null, now = () => Date.now(), tickMs = TICK_MS }) {
    Object.assign(this, { store, activity, sessions, friendNet, createSocket, gameHealth, priceOf, recordListed, isBusy, now, tickMs });
    this.roleOf = roleOf || (id => this._account(id)?.role || 'side');
    this.draining = false; // stopped, but the waiting players are still signed when their window opens
    this.onChanged = onChanged || (() => {});
    this.timer = null;
    this._end = new EndTimer({ now: () => this.now(), onFire: at => this._endReached(at) }); // Bitiş saati
    this.ticking = false;
    this.friendsAt = 0;
    this.friendsBy = new Map();   // our accountId -> Set(friend userId)
    this.names = new Map();       // userId -> team name (friends and our accounts)
    this.boards = new Map();      // owner userId -> { nextAt, readAt, size }
    this.seen = new Set();        // owner|playerId|renew already handled (bought or warned)
    this.stats = { boards: 0, lastScanAt: null, scans: 0 };
    this.ownInfo = new Map();     // our accountId -> { attemptsLeft, wanted } from the last board read
    this.refreshRun = null;       // the refresh loop in flight
    this.hold = 0; this.holdWaiters = []; // > 0 while a friend Scout window round runs
  }

  // ---------- data ----------
  _data() { const d = { watch: [], running: false, draining: false, warnings: [], waiting: [], work: null, listers: null, workRoles: null, listerRoles: null, ...(this.store.getScoutHunter?.() || {}) }; d.refresh = { ...REFRESH_DEFAULT, ...(d.refresh || {}) }; d.mainToSide = d.mainToSide !== false; this._plansOf(d); return d; }
  // Plans (user 2026-12-04): the player list is shared; each plan keeps its own ticks, only the active
  // plan's ticks are hunted. Old data (a tick on each player) becomes "Plan 1".
  _plansOf(d) {
    if (!Array.isArray(d.plans) || !d.plans.length) {
      const enabled = {};
      for (const w of d.watch || []) if (w.enabled !== false) enabled[w.playerId] = true;
      d.plans = [{ id: 'p1', name: 'Plan 1', enabled }];
    }
    for (const p of d.plans) if (!p.enabled || typeof p.enabled !== 'object') p.enabled = {};
    if (!d.plans.some(p => p.id === d.activePlan)) d.activePlan = d.plans[0].id;
  }
  _plan(d) { return d.plans.find(p => p.id === d.activePlan); }
  _ticked(d, playerId) { return Boolean(this._plan(d).enabled[playerId]); }
  _tickedCount(d) { return d.watch.filter(w => this._ticked(d, w.playerId)).length; }
  // { op: 'select'|'add'|'rename'|'delete'|'tick', id, name, ids, on } — saved at once
  plan({ op, id, name, ids, on } = {}) {
    const d = this._data();
    if (op === 'select') {
      if (!d.plans.some(p => p.id === id)) throw new Error('Plan not found.');
      d.activePlan = id;
    } else if (op === 'add') {
      const nums = d.plans.map(p => Number(String(p.id).slice(1)) || 0);
      const names = new Set(d.plans.map(p => p.name));
      let n = d.plans.length + 1;
      while (names.has(`Plan ${n}`)) n++;
      const p = { id: `p${Math.max(0, ...nums) + 1}`, name: `Plan ${n}`, enabled: { ...this._plan(d).enabled } };
      d.plans.push(p);
      d.activePlan = p.id;
    } else if (op === 'rename') {
      const p = d.plans.find(x => x.id === id);
      const nm = String(name || '').trim().slice(0, 40);
      if (!p) throw new Error('Plan not found.');
      if (nm) p.name = nm;
    } else if (op === 'delete') {
      if (d.plans.length <= 1) throw new Error('The last plan cannot be deleted.');
      if (!d.plans.some(p => p.id === id)) throw new Error('Plan not found.');
      d.plans = d.plans.filter(p => p.id !== id);
      if (d.activePlan === id) d.activePlan = d.plans[0].id;
    } else if (op === 'tick') {
      const have = new Set(d.watch.map(w => w.playerId));
      const en = this._plan(d).enabled;
      for (const pid of (Array.isArray(ids) ? ids : d.watch.map(w => w.playerId))) {
        if (!have.has(pid)) continue;
        if (on) en[pid] = true; else delete en[pid];
      }
    } else throw new Error('Unknown plan action.');
    this._save(d);
    return this.snapshot();
  }
  setOption(patch = {}) {
    const d = this._data();
    if ('mainToSide' in patch) d.mainToSide = Boolean(patch.mainToSide);
    this._save(d);
    return this.snapshot();
  }
  _save(d) { this.store.saveScoutHunter?.(d); this.onChanged(); }
  _accounts() { return (this.store.getAccounts?.() || []).filter(a => !a.signupPending); }
  _account(id) { return this._accounts().find(a => a.id === id) || null; }
  _name(id) { return this._account(id)?.name || id; }
  _profile(id) { return this.store.getAccountProfile?.()?.accounts?.[id] || {}; }
  _userId(id) { return this._profile(id).userId || null; }
  _level(id) { return Number(this._profile(id).level) || 0; }
  _mainId() { return this.store.getAccountProfile?.()?.mainAccountId || null; }
  _accountOfUser(userId) { return this._workMaps().byUser.get(userId) || null; }
  // the already-owned helper logs with its own os.* codes (their texts exist already)
  _osLog(level, code, params, message, accountId = null) {
    this.activity.tally?.(code, accountId ? this._name(accountId) : '', params);
    const sm = this._summary();
    if (code === 'os.parked') sm.add('parked'); else if (code === 'os.restored') sm.add('restored'); else if (code === 'os.fillerTaken') sm.add('fillerTaken');
    if (level === 'warning' || level === 'error') sm.fail(params?.problems || params?.error || code, params?.name || '');
  }
  _summary() {
    return this.sum ||= new RunSummary({ everyMs: SUMMARY_EVERY_MS, now: this.now, log: (level, message, code, params) => this.activity.add({ level, taskName: 'Scout Avcısı', code, params, message }) });
  }
  _log(level, code, params, message, accountId = null) {
    this._summary().note(SUMMARY_MAP, code, params);
    if (code === 'stopped' || code === 'drainStarted') this._summary().flush();
    if (LINE_CODES.has(code)) this.activity.add({ level, accountId, accountName: accountId ? this._name(accountId) : '', taskName: 'Scout Avcısı', code: `sh.${code}`, params, message });
    else this.activity.tally?.(`sh.${code}`, accountId ? this._name(accountId) : '', params);
  }

  // accounts the hunter works on and the ones that may list: chosen by ROLE (user 2026-12-03: "hesapları
  // yazma, rolleri yaz" — Main, 2. Main, Harcayıcı, Side, Turnuva, Dummy…); null = every role. The old
  // per-account choice (work / listers) is still read when no role choice was saved.
  _workIds() { return this._workMaps().list; }
  // worked out once while the accounts, profile, settings and choice stay the same (2026-12-16 profile:
  // the scan asked it for each of ~1250 boards, each time going over 1146 accounts and their roles)
  _workMaps() {
    const rev = this.store.revision ? ['accounts', 'accountProfile', 'settings', 'scoutHunter'].map(k => this.store.revision(k)).join(':') : null;
    if (rev && this._wm?.rev === rev) return this._wm;
    const d = this._data(); const all = this._accounts();
    const list = Array.isArray(d.workRoles) ? all.filter(a => d.workRoles.includes(this.roleOf(a.id)))
      : Array.isArray(d.work) ? all.filter(a => d.work.includes(a.id)) : all;
    const byUser = new Map();
    for (const a of list) { const u = this._userId(a.id); if (u && !byUser.has(u)) byUser.set(u, a.id); }
    this._wm = { rev, list, byUser };
    return this._wm;
  }
  _listersChosen() { const d = this._data(); return Array.isArray(d.listerRoles) || Array.isArray(d.listers); }
  _canList(id) {
    const d = this._data();
    if (Array.isArray(d.listerRoles)) return d.listerRoles.includes(this.roleOf(id));
    return !Array.isArray(d.listers) || d.listers.includes(id);
  }
  // Start's choices: an empty choice is refused; "everyone" is remembered as null (new accounts join)
  setAccounts({ work, listers, workRoles, listerRoles } = {}) {
    const d = this._data();
    const roles = (list, label) => {
      if (list == null) return null;
      const ids = [...new Set((list || []).map(String).filter(Boolean))];
      return ids; // an empty role list is saved as chosen (the page shows it); Start refuses it
    };
    if (workRoles !== undefined) { d.workRoles = roles(workRoles, 'Choose at least one role to work on.'); d.work = null; }
    if (listerRoles !== undefined) { d.listerRoles = roles(listerRoles, 'Choose at least one role that may list.'); d.listers = null; }
    const known = new Set(this._accounts().map(a => a.id));
    const norm = (list, label) => {
      if (list == null) return null;
      const ids = [...new Set((list || []).filter(id => known.has(id)))];
      if (!ids.length) throw new Error(label);
      return ids.length === known.size ? null : ids;
    };
    if (work !== undefined) d.work = norm(work, 'Choose at least one account to work on.');
    if (listers !== undefined) d.listers = norm(listers, 'Choose at least one account that may list.');
    this._save(d);
    return this.snapshot();
  }

  snapshot() {
    const d = this._data();
    return { watch: d.watch.map(w => ({ ...w, enabled: this._ticked(d, w.playerId) })), plans: d.plans.map(p => ({ id: p.id, name: p.name, count: d.watch.filter(w => p.enabled[w.playerId]).length })), activePlan: d.activePlan, running: Boolean(this.timer), draining: Boolean(this.draining), endTime: d.endTime || null, endAt: this._end.endAt, warnings: d.warnings, waiting: d.waiting || [], opened: (d.opened || []).filter(e => e.until > this.now()), work: d.work, listers: d.listers, workRoles: d.workRoles, listerRoles: d.listerRoles, refresh: d.refresh, mainToSide: d.mainToSide, stats: { ...this.stats, boards: this.boards.size } };
  }

  // ---------- list ----------
  addWatch(players) {
    const d = this._data();
    const have = new Set(d.watch.map(w => w.playerId));
    // a new player joins every plan's list, ticked only in the active plan
    for (const p of players || []) if (p?.id && !have.has(p.id)) { d.watch.push({ playerId: p.id, name: p.name, team: p.team || null, rating: p.rating || null, position: p.position || null, lv30: false, qty: null, bought: 0 }); have.add(p.id); this._plan(d).enabled[p.id] = true; }
    this._save(d);
    return this.snapshot();
  }
  updateWatch(playerId, patch) {
    const d = this._data();
    const w = d.watch.find(x => x.playerId === playerId);
    if (!w) throw new Error('Player not found in the list.');
    if ('lv30' in patch) w.lv30 = Boolean(patch.lv30);
    if ('enabled' in patch) { if (patch.enabled) this._plan(d).enabled[playerId] = true; else delete this._plan(d).enabled[playerId]; }
    if ('qty' in patch) { const n = Math.floor(Number(patch.qty)); w.qty = n >= 1 ? n : null; }
    if (patch.resetBought) { w.bought = 0; w.secretBought = 0; }
    this._save(d);
    return this.snapshot();
  }
  // "Fill to N" (user 2026-12-25): a NEW plan with only these players ticked (the other plans and
  // their ticks are not touched); each buys `need` more than it already bought. items: [{ player:
  // { id, name, team, rating, position }, need }] → { plan, added }
  fillPlan(items, { name = null } = {}) {
    const d = this._data();
    const list = (items || []).filter(i => i?.player?.id && i.need > 0);
    if (!list.length) throw new Error('No player is short: nothing to add.');
    const nums = d.plans.map(p => Number(String(p.id).slice(1)) || 0);
    const names = new Set(d.plans.map(p => p.name));
    let n = d.plans.length + 1;
    while (names.has(`Plan ${n}`)) n++;
    const plan = { id: `p${Math.max(0, ...nums) + 1}`, name: String(name || '').trim().slice(0, 40) || `Plan ${n}`, enabled: {} };
    const added = [];
    for (const { player: p, need } of list) {
      let w = d.watch.find(x => x.playerId === p.id);
      if (!w) { w = { playerId: p.id, name: p.name, team: p.team || null, rating: p.rating || null, position: p.position || null, lv30: false, qty: null, bought: 0 }; d.watch.push(w); }
      w.qty = (w.bought || 0) + need;
      plan.enabled[p.id] = true;
      added.push({ playerId: p.id, name: w.name, need, bought: w.bought || 0, qty: w.qty });
    }
    d.plans.push(plan);
    d.activePlan = plan.id;
    this._save(d);
    this.activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Scout Avcısı', code: 'sh.fillPlan', params: { plan: plan.name, n: added.length, total: added.reduce((t, a) => t + a.need, 0) }, message: `${plan.name}: ${added.length} player(s) to fill` });
    return { plan: { id: plan.id, name: plan.name }, added, snapshot: this.snapshot() };
  }
  removeWatch(ids) {
    const d = this._data();
    const drop = new Set(ids || []);
    d.watch = d.watch.filter(w => !drop.has(w.playerId));
    for (const p of d.plans) for (const id of drop) delete p.enabled[id];
    this._save(d);
    return this.snapshot();
  }
  // Daily free Scout refreshes and Callback items (user 2026-11-18: both off by default; the user
  // picks the accounts each one may use)
  setRefresh(patch = {}) {
    const d = this._data();
    const r = d.refresh;
    if ('free' in patch) r.free = Boolean(patch.free);
    if ('items' in patch) r.items = Boolean(patch.items);
    const known = new Set(this._accounts().map(a => a.id));
    if (Array.isArray(patch.freeAccounts)) r.freeAccounts = [...new Set(patch.freeAccounts)].filter(id => known.has(id));
    if (Array.isArray(patch.itemAccounts)) r.itemAccounts = [...new Set(patch.itemAccounts)].filter(id => known.has(id));
    this._save(d);
    return this.snapshot();
  }
  clearWarnings() { const d = this._data(); d.warnings = []; this._save(d); return this.snapshot(); }
  // the Waiting table emptied by the user (a "sign only the waiting ones" stop ends with it)
  clearWaiting() { const d = this._data(); d.waiting = []; d.opened = []; this._save(d); this._armWait(); this.onChanged(); return this.snapshot(); }

  // ---------- run ----------
  start(opts = null, { resuming = false } = {}) {
    if (this.timer) return this.snapshot();
    if (opts && ['work', 'listers', 'workRoles', 'listerRoles'].some(k => opts[k] !== undefined)) this.setAccounts(opts);
    const d = this._data();
    if (!this._tickedCount(d)) throw new Error('Add at least one player to the list.');
    if ((Array.isArray(d.workRoles) && !d.workRoles.length) || (Array.isArray(d.listerRoles) && !d.listerRoles.length)) throw new Error('Choose at least one role to work on and one role that may list.');
    if (opts && 'endTime' in opts) d.endTime = normalizeTime(opts.endTime);
    d.endAt = resuming && d.endAt ? d.endAt : (d.endTime ? nextEndAt(d.endTime, this.now()) : null);
    d.running = true;
    d.draining = false;
    this.draining = false;
    this._save(d);
    this._end.set(d.endAt);
    this.timer = setInterval(() => this.tick().catch(() => {}), this.tickMs);
    this.timer.unref?.();
    { const n = this._tickedCount(d); const plan = this._plan(d).name; this._log('info', 'started', { players: n, plan }, `Scout Avcısı started · ${plan} · ${n} player(s) on the list`); }
    // the players left waiting from the last run are looked at first (user 2026-12-03)
    (async () => { await this._runWaiting().catch(() => {}); await this.tick().catch(() => {}); })();
    return this.snapshot();
  }
  // keepWaiting (user 2026-12-03, asked at Stop when players wait): scanning stops, only the waiting
  // players are signed when their window opens, then it stops by itself. Without it the waiting list
  // is kept and looked at first on the next Start.
  stop({ remember = true, keepWaiting = false } = {}) {
    this._end.clear();
    clearTimeout(this.waitTimer); this.waitTimer = null;
    const wasScanning = Boolean(this.timer);
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    { const w = this.holdWaiters; this.holdWaiters = []; w.forEach(f => f()); } // waiting refreshes see the stop and end
    // a round in flight has taken its entries out of the list already: they still count
    const waiting = (this._data().waiting || []).length + (this.waitBusy ? 1 : 0);
    if (keepWaiting && waiting && remember) {
      this.draining = true;
      const d = this._data(); d.running = false; d.draining = true; this._save(d);
      this._log('info', 'drainStarted', { n: waiting }, `Scout Avcısı stopped scanning · ${waiting} waiting player(s) are still signed when their window opens`);
      this._armWait();
      this.onChanged();
      return this.snapshot();
    }
    const wasDraining = this.draining;
    this.draining = false;
    if (wasScanning || wasDraining) this._log('info', 'stopped', {}, 'Scout Avcısı stopped');
    if (remember) { const d = this._data(); d.running = false; d.draining = false; d.endAt = null; this._save(d); }
    this.friendNet?.closeAll?.();
    this.onChanged();
    return this.snapshot();
  }
  // Bitiş saati (user 2026-12-03): the time is read on the system clock; at that moment it stops like
  // the Stop button (plain: the waiting list is kept). Changing it while running re-arms the timer,
  // an empty value cancels it.
  setEndTime(value) {
    const d = this._data();
    d.endTime = normalizeTime(value);
    if (this._active()) { d.endAt = d.endTime ? nextEndAt(d.endTime, this.now()) : null; this._end.set(d.endAt); } else d.endAt = null;
    this._save(d);
    return this.snapshot();
  }
  _endReached(at) {
    if (!this._active()) return;
    const d = this._data();
    const hhmm = d.endTime || '';
    this.activity.add({ level: 'info', taskName: 'Scout Avcısı', code: 'sh.endReached', params: { time: hhmm }, message: `End time reached, stopped (${hhmm})` });
    this.stop();
    const after = this._data(); after.endTime = null; after.endAt = null; this._save(after); // used up: the box empties (user 2026-12-04)
    this.onChanged();
  }
  _active() { return Boolean(this.timer || this.draining); }
  _endDrain() {
    if (!this.draining) return;
    this.draining = false;
    const d = this._data(); d.draining = false; this._save(d);
    this._log('info', 'stopped', {}, 'Scout Avcısı stopped');
    this.friendNet?.closeAll?.();
    this.onChanged();
  }
  // after an app restart (user: it goes on by itself)
  resumeIfRunning() {
    const d = this._data();
    if (d.running && !this.timer) { try { this.start(null, { resuming: true }); } catch {} return; }
    if (d.draining && !this.timer && !this.draining) { this.draining = true; this._armWait(); this.onChanged(); }
  }

  async tick() {
    if (this.ticking || !this.timer) return;
    if (this.gameHealth?.isDown?.()) return;
    this.ticking = true;
    try {
      // handled keys carry the board's reset; old ones only cost memory
      if (this.seen.size > 20000) this.seen.clear();
      if (this.now() - this.friendsAt > FRIENDS_TTL_MS) await this._readFriends();
      const due = [...this._owners()].filter(u => !(this.boards.get(u)?.nextAt > this.now()));
      if (!due.length) return;
      const found = [];
      const own = new Map(); // our accountId -> { attemptsLeft, wanted }
      await eachOnFewSockets(due, () => GameSocket.open({ createSocket: this.createSocket }), async (gs, ownerUser) => {
        const r = await gs.ack('getFreeAgent', { userId: ownerUser }, { timeoutMs: READ_TIMEOUT_MS });
        const renew = Number(r?.cooldownEnds) || 0;
        const next = renew > this.now() ? Math.min(renew + AFTER_RENEW_MS, this.now() + BOARD_MAX_MS) : this.now() + BOARD_MAX_MS;
        this.boards.set(ownerUser, { nextAt: next, readAt: this.now(), renew });
        let wanted = 0;
        for (const agent of this._unmask(r?.freeAgents || [])) {
          if (agent.isSigned) continue;
          const w = this._wanted(agent);
          if (w) { found.push({ ownerUser, renew, agent, watch: w }); wanted++; }
        }
        const acc = this._accountOfUser(ownerUser);
        if (acc && r) { own.set(acc, { attemptsLeft: Number(r.attemptsLeft) || 0, wanted }); this.ownInfo.set(acc, own.get(acc)); }
      });
      this.stats.scans += 1;
      this.stats.lastScanAt = new Date(this.now()).toISOString();
      // Stop / the end time stops here (user 2026-12-04: after the 18:39 end 143 players of the scan in
      // flight were still bought until 19:03); the player being signed now is finished and listed
      for (const f of found) { if (!this.timer) break; await this._handle(f).catch(error => this._warn(f, 'error', error.message)); }
      this._kickRefresh();
    } finally {
      this.ticking = false;
      this.onChanged();
    }
  }

  // ---------- refreshing (daily free attempts, then Callback items) ----------
  _kickRefresh() {
    const r = this._data().refresh;
    if ((!r.free && !r.items) || this.refreshRun || !this.timer) return;
    this.refreshRun = this._refreshLoop().catch(() => {}).finally(() => { this.refreshRun = null; });
  }
  async _refreshLoop() {
    while (this.timer) {
      if (this.gameHealth?.isDown?.()) return; // the next scan (it skips while the game is down) starts it again
      const list = this._refreshCandidates();
      if (!list.length) return; // the next scan starts it again
      await eachAtOnce(list, acc => this._refreshAccount(acc), REFRESH_LIMIT);
      if (!this.timer || !this._refreshCandidates().length) return;
      await new Promise(res => { const t = setTimeout(res, REFRESH_PASS_GAP_MS); t.unref?.(); });
    }
  }
  // the accounts that may refresh now: chosen, read by the scan, no wanted player on the board, no
  // player waiting for a window on it, not busy, something left to spend
  _refreshCandidates() {
    const r = this._data().refresh;
    const free = new Set(r.free ? r.freeAccounts : []);
    const items = new Set(r.items ? r.itemAccounts : []);
    const out = [];
    for (const [acc, b] of this.ownInfo) {
      if (b.wanted || this.isBusy(acc) || this._boardWaits(acc)) continue;
      const canFree = free.has(acc) && b.attemptsLeft > 0;
      const canItem = items.has(acc) && !(this.noItemsUntil?.get(acc) > this.now());
      if (canFree || canItem) out.push(acc);
    }
    return out;
  }
  _boardWaits(acc) { const u = this._userId(acc); return (this._data().waiting || []).some(e => e.ownerUser === u) || (this._signingFrom?.get(u) || 0) > 0; }
  // a friend Scout's window round runs: every refresh waits until it is over
  _holdGate() { return this.hold > 0 ? new Promise(res => this.holdWaiters.push(res)) : null; }
  _holdStart() { this.hold++; }
  _holdEnd() { this.hold = Math.max(0, this.hold - 1); if (!this.hold) { const w = this.holdWaiters; this.holdWaiters = []; w.forEach(f => f()); } }

  // One account: refresh, read the new board, again… until a wanted player shows up or nothing is left.
  async _refreshAccount(acc) {
    const r0 = this._data().refresh;
    const free = r0.free && r0.freeAccounts.includes(acc);
    const items = r0.items && r0.itemAccounts.includes(acc);
    const info = this.ownInfo.get(acc) || { attemptsLeft: 0, wanted: 0 };
    let reg = null, itemsLeft = null;
    try {
      while (this.timer) {
        const gate = this._holdGate(); if (gate) await gate;
        if (!this.timer || this.isBusy(acc) || this._boardWaits(acc)) return;
        if (this.gameHealth?.isDown?.()) return; // the game is unreachable: the next scan starts it again
        const useFree = free && info.attemptsLeft > 0;
        const useItem = !useFree && items && !(this.noItemsUntil?.get(acc) > this.now());
        if (!useFree && !useItem) return;
        reg ||= await this._reg(acc);
        let res;
        if (useFree) {
          res = await reg.gs.ack('CallBackFreeAgent', { userId: reg.userId }, { timeoutMs: READ_TIMEOUT_MS });
        } else {
          if (itemsLeft == null) { const q = await reg.gs.ack('getCallbackItem', { userId: reg.userId }, { timeoutMs: READ_TIMEOUT_MS }).catch(() => null); itemsLeft = Number(q?.quantity) || 0; }
          if (!(itemsLeft > 0)) { (this.noItemsUntil ||= new Map()).set(acc, this.now() + NO_ITEMS_MS); return; }
          res = await reg.gs.ack('useCallbackItem', { userId: reg.userId, itemId: CALLBACK_ITEM_ID }, { timeoutMs: READ_TIMEOUT_MS });
        }
        if (!res?.success) {
          this._log('warning', 'refreshFailed', { kind: useFree ? 'free' : 'item', error: res?.error || res?.message || '' }, `Scout refresh failed · ${res?.error || res?.message || 'refused'}`, acc);
          if (useFree) info.attemptsLeft = 0; else (this.noItemsUntil ||= new Map()).set(acc, this.now() + NO_ITEMS_MS);
          continue;
        }
        if (useFree) info.attemptsLeft = Number(res.attemptsLeft ?? info.attemptsLeft - 1) || 0;
        else itemsLeft = Number.isFinite(Number(res.callbackItems)) ? Number(res.callbackItems) : Math.max(0, itemsLeft - 1);
        const left = useFree ? info.attemptsLeft : itemsLeft;
        this._log('info', useFree ? 'refreshed' : 'itemUsed', { left }, useFree ? `Scout refreshed (daily) · ${left} left` : `Callback item used · ${left} left`, acc);
        const ownerUser = this._userId(acc);
        const renew = Number(res.cooldownEnds) || `cb${this.now()}`;
        this.boards.set(ownerUser, { nextAt: this.now() + REFRESH_READ_AFTER_MS, readAt: this.now(), renew });
        const wanted = [];
        for (const agent of this._unmask(res.freeAgents || [])) {
          if (agent.isSigned) continue;
          const w = this._wanted(agent);
          if (w) wanted.push({ ownerUser, renew, cooldownEnds: Number(res.cooldownEnds) || 0, agent, watch: w });
        }
        if (!wanted.length) continue;
        // a wanted player: it is signed (or waits for its window) before anything else is spent here
        info.wanted = wanted.length; this.ownInfo.set(acc, info);
        this._unreg(reg); reg = null;
        for (const f of wanted) { if (!this.timer) break; await this._handle(f).catch(error => this._warn(f, 'error', error.message)); }
        return; // the scan reads the board again; when the player is gone the refreshing goes on
      }
    } catch (e) {
      this._log('warning', 'refreshFailed', { kind: 'item', error: e.message }, `Scout refresh failed · ${e.message}`, acc);
      // the game may have renewed the board without answering: it is read at the next scan
      const u = this._userId(acc);
      if (u) this.boards.set(u, { ...(this.boards.get(u) || {}), nextAt: this.now() });
    } finally {
      this.ownInfo.set(acc, info);
      this._unreg(reg);
    }
  }

  // board owners: our accounts and every friend of them
  // Our accounts whose role is NOT chosen are left alone, also as a friend's Scout (user 2026-12-06:
  // the 1000 Dummy Kartc accounts were friends of working accounts, 53 of 55 waiting players were on
  // their Scouts, and signing off their boards while TK transfer traded on them made those trades fail).
  _owners() {
    const work = this._workIds();
    const out = new Set(work.map(a => this._userId(a.id)).filter(Boolean));
    const workSet = new Set(out);
    const ours = new Set(this._accounts().map(a => this._userId(a.id)).filter(Boolean));
    for (const set of this.friendsBy.values()) for (const u of set) if (!ours.has(u) || workSet.has(u)) out.add(u);
    return out;
  }

  async _readFriends() {
    const ids = this._workIds().map(a => a.id).filter(id => this._userId(id));
    const next = new Map();
    await eachOnFewSockets(ids, () => GameSocket.open({ createSocket: this.createSocket }), async (gs, id) => {
      const r = await gs.ack('getFriendsBootstrap', { userId: this._userId(id) }, { timeoutMs: READ_TIMEOUT_MS });
      if (!r?.success) return;
      next.set(id, new Set((r.friends || []).map(f => f.id)));
      for (const f of r.friends || []) if (f.teamName) this.names.set(f.id, f.teamName);
    });
    for (const a of this._accounts()) { const u = this._userId(a.id); if (u) this.names.set(u, a.name); }
    this.friendsBy = next;
    this.friendsAt = this.now();
  }

  // A secret becomes the player its price names (values are unique over 1000 TK).
  _unmask(list) {
    let byValue = null;
    return list.map(a => {
      if (!a?.isSecret || a.isSigned) return a;
      if (!byValue) { byValue = new Map(); for (const p of this.store.getPlayersData?.()?.players || []) { const v = Number(p.value); if (v > 0) byValue.set(v, byValue.has(v) ? null : p); } }
      const p = byValue.get(Number(a.baseSalary));
      return p ? { ...a, id: p.id, name: p.name, visualName: p.name, rating: p.rating, position: p.position, secret: true, signId: a.id } : { ...a, secretUnknown: true };
    });
  }

  _wanted(agent) {
    const d = this._data();
    const w = this._ticked(d, agent.id) ? d.watch.find(x => x.playerId === agent.id) : null;
    if (!w) return null;
    if (w.qty != null && (w.bought || 0) >= w.qty) return null;
    return w;
  }

  _warn(f, reason, detail = '') {
    const key = `${f.ownerUser}|${f.agent.id}|${f.renew}|${reason}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    const d = this._data();
    const owner = this.names.get(f.ownerUser) || '?';
    d.warnings = [{ at: new Date(this.now()).toISOString(), player: f.agent.name, owner, reason, detail, price: Number(f.agent.baseSalary) || null }, ...(d.warnings || [])].slice(0, MAX_WARNINGS);
    this._save(d);
    this._log('warning', 'notBought', { player: f.agent.name, owner, reason, detail }, `${f.agent.name} on ${owner}'s Scout was not signed · ${reason}${detail ? ` (${detail})` : ''}`);
  }

  // Funds (getUserBasicInfo, answered on the event userBasicInfo {id, funds}) and roster
  // (getTeamOptimized ack) of many accounts at once on one anonymous socket; cached 20 s.
  async _stats(ids) {
    this.statCache ||= new Map();
    const fresh = this.now() - (this.statAt || 0) < 20000;
    const need = ids.filter(id => !(fresh && this.statCache.has(id)) && this._userId(id));
    if (need.length) {
      let gs = null;
      try {
        gs = await GameSocket.open({ createSocket: this.createSocket });
        const byUser = new Map(need.map(id => [this._userId(id), id]));
        const funds = new Map();
        const capOf = new Map();
        const onInfo = d => { const id = byUser.get(d?.id); if (id && d?.success !== false) { funds.set(id, Number(d.funds)); capOf.set(id, { cap: Number(d.salaryCap), used: Number(d.totalSalaryUsed) }); } };
        gs.socket.on('userBasicInfo', onInfo);
        const teams = await Promise.all(need.map(id => {
          gs.socket.emit('getUserBasicInfo', { userId: this._userId(id) });
          return gs.ack('getTeamOptimized', { userId: this._userId(id) }, { timeoutMs: 12000 }).catch(() => null);
        }));
        for (let i = 0; i < 30 && funds.size < need.length; i++) await new Promise(r => setTimeout(r, 200));
        gs.socket.off('userBasicInfo', onInfo);
        need.forEach((id, i) => {
          const t = teams[i];
          const players = [...(t?.players?.starters || []), ...(t?.players?.bench || [])];
          if (!funds.has(id) || !t?.players) { this.statCache.delete(id); return; }
          const c = capOf.get(id) || {};
          // salary cap room (user 2026-12-28: signings put teams over the cap and the players stayed)
          const room = Number.isFinite(c.cap) && c.cap > 0 && Number.isFinite(c.used) ? c.cap - c.used : Infinity;
          this.statCache.set(id, { funds: funds.get(id), total: players.length, ids: new Set(players.map(p => p.id)), room });
        });
        this.statAt = this.now();
      } catch { /* the accounts not read count as "unread" */ }
      finally { try { gs?.close(); } catch {} }
    }
    return this.statCache;
  }

  // ---------- one find ----------
  // while a player of a board is being signed, that board is not refreshed (_boardWaits): the refresh
  // replaced it under the signing (2026-12-19: 59 "This player is not in your free agent list")
  async _handle(f) {
    const m = (this._signingFrom ||= new Map());
    m.set(f.ownerUser, (m.get(f.ownerUser) || 0) + 1);
    try { return await this._handleNow(f); } finally { const n = (m.get(f.ownerUser) || 1) - 1; if (n > 0) m.set(f.ownerUser, n); else m.delete(f.ownerUser); }
  }
  async _handleNow(f) {
    const key = `${f.ownerUser}|${f.agent.id}|${f.renew}`;
    if (this.seen.has(key)) return;
    const price = Number(f.agent.baseSalary) || 0;
    const ownerAcc = this._accountOfUser(f.ownerUser);
    const lv30 = Boolean(f.watch.lv30);
    const fits = id => !this.isBusy(id) && (!lv30 || this._level(id) >= 30);
    // Funds and roster of every candidate at once, read without a sign-in (2026-11-17: the old one-by-
    // one read over each account's session failed now and then and the account counted as "no TK").
    // only the possible buyers are read (owner + its friends of ours); before, every account's funds
    // and roster (1146 rosters) were read for each find
    const workSet = new Set(this._workIds().map(a => a.id));
    const ownerFriendIds = [...this.friendsBy.entries()].filter(([id, set]) => set.has(f.ownerUser) && workSet.has(id)).map(([id]) => id);
    const info = new Map(await this._stats([ownerAcc, ...ownerFriendIds].filter(id => id && workSet.has(id))));
    const why = { busy: 0, tk: 0, full: 0, owned: 0, unread: 0, cap: 0 };
    // The salary cap is NOT checked (user 2026-12-28: "cap aşması sorun değil"): the signing is listed
    // right after, and a team over the cap is fine for that moment. The check had left players
    // unsigned ("no account could take it · cap 3").
    const fitsCap = () => true;
    // ...but an account with cap room for the player is picked first (user 2026-12-28: alliance
    // accounts at the cap edge went over it with every signing and Tower / Quick Play / Ascent
    // stopped until the player had left); over the cap only when no account with room can sign it.
    const roomFirst = (a, b) => ((info.get(b).room >= price) - (info.get(a).room >= price)) || info.get(b).funds - info.get(a).funds;
    const can = async id => {
      if (this.isBusy(id)) { why.busy++; return false; }
      if (lv30 && this._level(id) < 30) return false;
      const s = info.get(id);
      if (!s) { why.unread++; return false; }
      if (s.ids.has(f.agent.id)) { why.owned++; return false; }
      if (s.total >= 11) { why.full++; return false; }
      if (!(s.funds >= price)) { why.tk++; return false; }
      if (!fitsCap(s)) { why.cap++; return false; }
      return true;
    };
    // 1. the owner itself (its own board)
    let buyer = null, via = 'own';
    if (ownerAcc && await can(ownerAcc)) buyer = ownerAcc;
    // 2. a friend of the owner with the TK (most TK first)
    if (!buyer) {
      const friends = [...this.friendsBy.entries()].filter(([, set]) => set.has(f.ownerUser)).map(([id]) => id).filter(id => id !== ownerAcc);
      for (const id of friends) await can(id);
      const ok = friends.filter(id => info.get(id) && info.get(id).funds >= price && !info.get(id).ids.has(f.agent.id) && info.get(id).total < 11 && fitsCap(info.get(id)) && fits(id)).sort(roomFirst);
      if (ok.length) { buyer = ok[0]; via = 'friend'; }
    }
    // 3. a new friendship (only when the owner is our account; never with Main)
    if (!buyer && ownerAcc && ownerAcc !== this._mainId()) {
      const ownerFriends = this.friendsBy.get(ownerAcc)?.size || 0;
      if (ownerFriends < MAX_FRIENDS - 1) {
        const pool0 = this._workIds().map(a => a.id).filter(id => id !== ownerAcc && id !== this._mainId() && !(this.friendsBy.get(id)?.has(f.ownerUser)) && (this.friendsBy.get(id)?.size || 0) < MAX_FRIENDS - 1);
        const pool = await this._richest(pool0, price);
        for (const [id, st] of await this._stats(pool)) info.set(id, st);
        for (const id of pool) await can(id);
        const ok = pool.filter(id => info.get(id) && info.get(id).funds >= price && !info.get(id).ids.has(f.agent.id) && info.get(id).total < 11 && fitsCap(info.get(id)) && fits(id)).sort(roomFirst);
        const befriend = async id => {
          await this.friendNet._befriend(id, ownerAcc);
          if (!this.friendsBy.has(id)) this.friendsBy.set(id, new Set());
          this.friendsBy.get(id).add(f.ownerUser);
          this.friendsBy.get(ownerAcc)?.add(this._userId(id));
          this._log('info', 'befriended', { buyer: this._name(id), owner: this._name(ownerAcc) }, `${this._name(id)} and ${this._name(ownerAcc)} became friends to sign ${f.agent.name}`, id);
          buyer = id; via = 'friend';
        };
        if (ok.length) await befriend(ok[0]);
        // Lv30+ last resort (user 2026-12-12): no other Lv30+ account could take it (none, short of
        // TK, full…) → Main befriends the owner and signs it; the friendship stays
        else if (lv30) {
          const main = this._mainId();
          if (main && workSet.has(main) && !(this.friendsBy.get(main)?.has(f.ownerUser)) && (this.friendsBy.get(main)?.size || 0) < MAX_FRIENDS - 1) {
            if (!info.has(main)) for (const [id, st] of await this._stats([main])) info.set(id, st);
            if (await can(main)) await befriend(main);
          }
        }
      }
    }
    // 4. every account that could sign it has the player already (user 2026-11-19): one of them parks
    //    its own copy (equipment / skill / lineup remembered), signs, lists the new one and takes its
    //    copy back. Sides first, Main last.
    let swap = false;
    if (!buyer && why.owned) {
      const signers = new Set([ownerAcc, ...[...this.friendsBy.entries()].filter(([, set]) => set.has(f.ownerUser)).map(([id]) => id)].filter(Boolean));
      const mainId = this._mainId();
      const ok = [...signers].filter(id => { const st = info.get(id); return st && st.ids.has(f.agent.id) && st.funds >= price && fits(id); })
        .sort((a, b) => (a === mainId) - (b === mainId) || info.get(b).funds - info.get(a).funds);
      if (ok.length) { buyer = ok[0]; via = buyer === ownerAcc ? 'own' : 'friend'; swap = true; }
    }
    if (!buyer) {
      // the real reason: no friend of the owner at all, or the candidates were busy / short of TK / full
      const ownerFriendsOfOurs = [...this.friendsBy.entries()].filter(([, set]) => set.has(f.ownerUser)).length;
      const reason = lv30 ? 'noLv30' : !ownerAcc && !ownerFriendsOfOurs ? 'noFriend' : 'noBuyer';
      const parts = [`${price} TK`];
      if (why.tk) parts.push(`TK ${why.tk}`);
      if (why.busy) parts.push(`busy ${why.busy}`);
      if (why.full) parts.push(`full ${why.full}`);
      if (why.owned) parts.push(`owned ${why.owned}`);
      if (why.unread) parts.push(`unread ${why.unread}`);
      if (why.cap) parts.push(`cap ${why.cap}`);
      this._warn(f, reason, parts.join(' · '));
      return;
    }
    this.seen.add(key);
    // a friend's Scout outside its 10-minute window: wait for it (no refusal, no warning)
    if (via === 'friend' && !f.inWindow) {
      const opensAt = await this._opensAt(f);
      if (opensAt > this.now()) { this._queueWait(f, buyer, opensAt); return; }
    }
    // One signing at a time per buyer, on a fresh read of its roster and TK (user 2026-12-11: friend
    // Scout windows opening together all chose Main, each saw room on the same old read and the game
    // took them all: 4-5 players over a full bench, visible to everyone). Not only Main: any buyer.
    await this._buyerTurn(buyer, async () => {
      this.statCache?.delete(buyer);
      const st = (await this._stats([buyer]).catch(() => null))?.get(buyer);
      if (!st) { this.seen.delete(key); this._warn(f, 'noBuyer', `${price} TK · unread 1`); return; }
      if (!swap && (st.total >= 11 || st.ids.has(f.agent.id) || !(st.funds >= price))) {
        this.seen.delete(key); // another buyer may take it on the next look
        this._warn(f, 'noBuyer', `${price} TK · ${st.total >= 11 ? 'full 1' : st.ids.has(f.agent.id) ? 'owned 1' : 'TK 1'}`);
        return;
      }
      try { await this._buyAndList(f, buyer, via, ownerAcc, price, { swap }); }
      catch (error) {
        if (error.windowClosed) { this._queueWait(f, buyer, this.now() + error.windowClosed + 3000, (f.tries || 0) + 1); return; }
        if (error.transient && this._retryLater(f, key, error)) return;
        throw error;
      } finally { this.statCache?.delete(buyer); }
    });
  }
  // a signing that failed on the connection: the board is read again soon and the player signed then
  _retryLater(f, key, error) {
    this.retries ||= new Map();
    if (this.retries.size > 5000) this.retries.clear();
    const n = (this.retries.get(key) || 0) + 1;
    if (n > RETRY_MAX) return false;
    this.retries.set(key, n);
    this.seen.delete(key);
    const at = this.now() + (this.retryMs ?? RETRY_AFTER_MS);
    const b = this.boards.get(f.ownerUser);
    if (b) b.nextAt = Math.min(b.nextAt || at, at); else this.boards.set(f.ownerUser, { nextAt: at, readAt: 0, renew: f.renew });
    this._log('info', 'retry', { player: f.agent.name, n, error: String(error?.message || error).slice(0, 120) }, `${f.agent.name}: signing failed (${String(error?.message || error).slice(0, 120)}) · tried again (${n}/${RETRY_MAX})`);
    return true;
  }
  // after a lost answer: the player may be on the buyer already (the game signed it)
  async _signedAnyway(buyer, playerId) {
    this.statCache?.delete(buyer);
    const st = (await this._stats([buyer]).catch(() => null))?.get(buyer);
    return Boolean(st?.ids?.has(playerId));
  }

  // an account Scout Avcısı is signing on (its signing may park the roster copy): Market waits for it
  usesAccount(id) { return Boolean(this._buyerLocks?.has(id)); }
  // the signings of one account one after the other
  _buyerTurn(id, fn) {
    this._buyerLocks ||= new Map();
    const prev = this._buyerLocks.get(id) || Promise.resolve();
    const run = prev.catch(() => {}).then(fn);
    const tail = run.catch(() => {});
    this._buyerLocks.set(id, tail);
    tail.then(() => { if (this._buyerLocks.get(id) === tail) this._buyerLocks.delete(id); });
    return run;
  }

  // ---------- waiting for a friend Scout's window ----------
  // when the 10-minute window of the board of this find opens (ms; 0 = open or unknown)
  async _opensAt(f) {
    let end = Number(f.cooldownEnds) || (typeof f.renew === 'number' ? f.renew : 0);
    if (!end) {
      let gs = null;
      try { gs = await GameSocket.open({ createSocket: this.createSocket }); end = Number((await gs.ack('getFreeAgent', { userId: f.ownerUser }, { timeoutMs: READ_TIMEOUT_MS }))?.cooldownEnds) || 0; }
      catch { end = 0; } finally { try { gs?.close(); } catch {} }
      f.cooldownEnds = end;
    }
    return end ? end - FRIEND_WINDOW_S * 1000 + 2000 : 0;
  }

  _queueWait(f, buyer, opensAt, tries = 0) {
    const d = this._data();
    const key = `${f.ownerUser}|${f.agent.id}|${f.cooldownEnds || f.renew}`;
    if (tries > 4) { this._warn(f, 'error', 'the friend Scout window did not open as expected'); return; }
    d.waiting = (d.waiting || []).filter(e => e.key !== key);
    d.waiting.push({ key, ownerUser: f.ownerUser, owner: this.names.get(f.ownerUser) || '?', playerId: f.agent.id, name: f.agent.name, watchId: f.watch.playerId, buyerId: buyer, buyer: this._name(buyer), opensAt, board: f.cooldownEnds || (typeof f.renew === 'number' ? f.renew : 0), price: Number(f.agent.baseSalary) || null, tries });
    this._save(d);
    this._log('info', 'queued', { player: f.agent.name, owner: this.names.get(f.ownerUser) || '?', buyer: this._name(buyer), min: Math.max(1, Math.round((opensAt - this.now()) / 60000)) }, `${f.agent.name} on ${this.names.get(f.ownerUser) || '?'}'s Scout waits for the signing window (${Math.max(1, Math.round((opensAt - this.now()) / 60000))} min)`, buyer);
    this._armWait();
  }

  // the row stays in the Waiting table for 10 minutes with what happened (old rows are dropped here)
  _opened(e, result, error = '') {
    const d = this._data();
    const now = this.now();
    d.opened = (d.opened || []).filter(x => x.until > now && x.key !== e.key);
    // a signed player leaves the table at once (user 2026-12-03); only the ones that did not work out stay
    if (result !== 'signed') d.opened.push({ key: e.key, name: e.name, owner: e.owner, buyer: e.buyer, buyerId: e.buyerId, price: e.price, result, error: String(error || '').slice(0, 160), until: now + OPENED_KEEP_MS });
    this._save(d);
  }

  // one timer for the earliest window
  _armWait() {
    clearTimeout(this.waitTimer); this.waitTimer = null;
    const w = this._data().waiting || [];
    // the drain ends only when nothing waits AND no round is still signing / listing (closing the
    // connections under it lost the sign answer and the listing)
    if (this.draining && !this.timer && !w.length && !this.waitBusy) { this._endDrain(); return; }
    if (!this._active() || !w.length) return;
    const next = Math.min(...w.map(e => e.opensAt));
    this.waitTimer = setTimeout(() => this._runWaiting().catch(() => {}), Math.max(1000, next - this.now()));
    this.waitTimer.unref?.();
  }

  // the windows that opened: each board is read once; the player still there is signed, the rest dropped
  async _runWaiting() {
    this.waitTimer = null;
    if (!this._active()) return;
    if (this.waitBusy) return; // one round at a time; its end arms the next timer
    this.waitBusy = true;
    this._holdStart();
    try { await this._waitRound(); } finally { this.waitBusy = false; this._holdEnd(); this._armWait(); this.onChanged(); }
  }
  async _waitRound() {
    if (this.now() - this.friendsAt > FRIENDS_TTL_MS) await this._readFriends().catch(() => {}); // the buyers are the owner's friends
    const d0 = this._data();
    const due = (d0.waiting || []).filter(e => e.opensAt <= this.now() + 500);
    if (!due.length) { this._armWait(); return; }
    const gone = new Set(due.map(e => e.key));
    d0.waiting = d0.waiting.filter(e => !gone.has(e.key));
    this._save(d0);
    const byOwner = new Map();
    // a waiting player on the Scout of one of our accounts whose role is no longer chosen is dropped
    const owners = this._owners();
    for (const e of due) { if (!owners.has(e.ownerUser)) continue; if (!byOwner.has(e.ownerUser)) byOwner.set(e.ownerUser, []); byOwner.get(e.ownerUser).push(e); }
    const tally = { signed: 0, dropped: 0, failed: 0 };
    try {
      await eachOnFewSockets([...byOwner.keys()], () => GameSocket.open({ createSocket: this.createSocket }), async (gs, ownerUser) => {
        const r = await gs.ack('getFreeAgent', { userId: ownerUser }, { timeoutMs: READ_TIMEOUT_MS });
        const renew = Number(r?.cooldownEnds) || 0;
        const agents = this._unmask(r?.freeAgents || []);
        for (const e of byOwner.get(ownerUser)) {
          // stopped meanwhile: the rest stays on the waiting list for the next Start
          if (!this._active()) { const d = this._data(); if (!(d.waiting || []).some(x => x.key === e.key)) { d.waiting = [...(d.waiting || []), e]; this._save(d); } continue; }
          const agent = agents.find(a => a.id === e.playerId);
          const w = agent && !agent.isSigned && (!e.board || renew === e.board) ? this._wanted(agent) : null;
          if (!w) { tally.dropped++; this._opened(e, 'gone'); this._log('info', 'waitDropped', { player: e.name, owner: e.owner }, `${e.name} is gone from ${e.owner}'s Scout · removed from the waiting list`, e.buyerId); continue; }
          this.seen.delete(`${ownerUser}|${agent.id}|${renew}`);
          this.seen.delete(`${ownerUser}|${agent.id}|${e.board}`);
          const before = this._data().watch.find(x => x.playerId === e.watchId)?.bought || 0;
          try { await this._handle({ ownerUser, renew, cooldownEnds: renew, agent, watch: w, inWindow: true, tries: e.tries }); }
          catch (error) { tally.failed++; this._opened(e, 'failed', error.message); this._warn({ ownerUser, renew, agent }, 'error', error.message); continue; }
          if (!this._data().waiting.some(x => x.ownerUser === ownerUser && x.playerId === e.playerId)) { // not asked to wait again
            tally.signed++;
            const after = this._data().watch.find(x => x.playerId === e.watchId)?.bought || 0;
            this._opened(e, after > before ? 'signed' : 'notSigned');
          }
        }
      });
    } finally {
      this._log('info', 'waitRound', { ...tally, count: due.length }, `Friend Scout windows opened: ${due.length} player(s) checked · ${tally.signed} handled, ${tally.dropped} gone${tally.failed ? `, ${tally.failed} failed` : ''}`);
    }
  }

  // A registered connection of the account for the market (another service's live one is borrowed).
  // Scout Avcısı's own jobs on the same account (a refresh, signings, a listing, a trade) share ONE
  // connection: each used to sign in on its own and the two kicked each other out (2026-12-19:
  // "Scout Avcısı and Scout Avcısı keep taking the account from each other", 164 sessions taken over
  // in one round), and a job that borrowed another job's connection lost it when that job closed it.
  // It is closed when the last job using it lets it go (_unreg).
  async _reg(accountId) {
    const userId = this._userId(accountId);
    this._regs ||= new Map();
    const live = e => e?.gs && !e.gs.closed && !e.gs.kicked && e.gs.socket?.connected !== false;
    let e = this._regs.get(accountId);
    if (e && (e.opening || live(e))) {
      e.refs++;
      try { await e.opening; } catch (error) { e.refs--; throw error; }
      if (live(e)) return { gs: e.gs, userId: e.userId, own: true, shared: e, accountId };
      e.refs--;
    }
    const borrowed = GameSocket.borrow?.(userId);
    if (borrowed && borrowed !== e?.gs) return { gs: borrowed, userId, own: false };
    e = { refs: 1, gs: null, userId: null, opening: null };
    this._regs.set(accountId, e);
    e.opening = (async () => {
      const session = await this.sessions.get(this._account(accountId), { owner: 'scout-hunter' });
      const gs = await GameSocket.open({ createSocket: this.createSocket, cookie: session.cookieHeader });
      try { await gs.register(session.userId, { owner: 'Scout Avcısı' }); } catch (error) { gs.close(); throw error; }
      e.gs = gs; e.userId = session.userId;
    })();
    try { await e.opening; } catch (error) { if (this._regs.get(accountId) === e) this._regs.delete(accountId); throw error; } finally { e.opening = null; }
    return { gs: e.gs, userId: e.userId, own: true, shared: e, accountId };
  }
  // lets a connection of _reg go: a shared one is closed when no job uses it any more
  _unreg(reg) {
    if (!reg?.own) return;
    const e = reg.shared;
    if (!e) { try { reg.gs.close(); } catch {} return; }
    if (--e.refs > 0) return;
    if (this._regs?.get(reg.accountId) === e) this._regs.delete(reg.accountId);
    try { e.gs?.close(); } catch {}
  }

  async _buyAndList(f, buyer, via, ownerAcc, price, { swap = false } = {}) {
    const signId = f.agent.signId || f.agent.id;
    let r, reg = null, parked = null;
    try {
      if (swap) {
        reg = await this._reg(buyer);
        const os = new OwnedSwap({ gs: reg.gs, userId: reg.userId, log: (level, code, params, message) => this._osLog(level, code, params, `${f.agent.name}: ${message}`, buyer) });
        const prep = await os.prepare(f.agent.id, f.agent.name).catch(error => ({ ok: false, reason: 'failed', message: error.message }));
        if (!prep.ok) {
          this._log('warning', 'ownedFailed', { player: f.agent.name, error: prep.message || prep.reason }, `${f.agent.name} is in every fitting roster and the already-owned way failed on ${this._name(buyer)} · ${prep.message || prep.reason}`, buyer);
          return;
        }
        parked = prep.record;
        this._log('info', 'ownedParked', { player: f.agent.name, buyer: this._name(buyer) }, `${f.agent.name} is in every fitting roster · ${this._name(buyer)} parked its own copy to sign the new one`, buyer);
      }
      let lost = null;
      try {
        if (via === 'own') {
          reg = await this._reg(buyer);
          r = await reg.gs.ack('signFreeAgent', { userId: reg.userId, playerId: signId }, { timeoutMs: READ_TIMEOUT_MS });
        } else {
          r = await this.friendNet.signFrom(buyer, f.ownerUser, signId);
        }
      } catch (error) {
        if (!isTransient(error)) throw error;
        lost = error;
      }
      if (!lost && !r?.success) {
        const closed = via === 'friend' && windowRefusal(r);
        if (closed) throw Object.assign(new Error(r?.message || 'friend Scout window closed'), { windowClosed: closed.opensInMs });
        const msg = r?.message || r?.error || 'the game refused the signing';
        if (!isTransient(msg)) throw new Error(msg);
        lost = new Error(msg);
      }
      if (lost) {
        // the answer was lost: signed anyway → go on with it; otherwise try again a little later
        if (!(await this._signedAnyway(buyer, f.agent.id))) throw Object.assign(lost, { transient: true });
        r = { success: true };
        this._unreg(reg);
        reg = null;
        this._log('info', 'signRecovered', { player: f.agent.name, error: lost.message }, `${f.agent.name}: no answer to the signing (${lost.message}) but it is on ${this._name(buyer)} · it goes on`, buyer);
      }
      const realId = r.revealedPlayer?.id || f.agent.id;
      const discounted = Boolean(r.salaryCut);
      const salary = discounted ? Math.floor(price * 0.95) : price;
      const owner = this.names.get(f.ownerUser) || (ownerAcc ? this._name(ownerAcc) : '?');
      // The base comes from the players list: a secret's board row carries its price as the base (user 2026-11-13).
      const known = (this.store.getPlayersData?.()?.players || []).find(p => p.id === realId);
      const base = Number(known?.base) || (f.agent.secret || f.agent.isSecret ? null : Number(f.agent.newBaseSalary) || null);
      const player = { id: realId, name: r.revealedPlayer?.name || f.agent.name, position: f.agent.position, baseSalary: price, signedSalary: salary, newBaseSalary: base };
      this._log('success', 'bought', { player: player.name, owner, buyer: this._name(buyer), price: salary, cut: discounted ? 1 : 0 }, `${player.name} signed from ${owner}'s Scout by ${this._name(buyer)} · ${salary} TK${discounted ? ' (5% off)' : ''}`, buyer);
      const d = this._data();
      const w = d.watch.find(x => x.playerId === f.watch.playerId);
      // a secret (recognised by its price) is counted apart (user 2026-12-13: to be sure secrets are signed)
      const secret = Boolean(f.agent.secret || f.agent.isSecret);
      if (secret) this._log('info', 'boughtSecret', { player: player.name }, `${player.name} was a secret player`, buyer);
      if (w) { w.bought = (w.bought || 0) + 1; if (secret) w.secretBought = (w.secretBought || 0) + 1; this._save(d); }
      // Main's signing goes to a side account (spenders first), which lists it (default on)
      let seller = buyer;
      const mustHand = !this._canList(buyer); // this account may not list: a lister takes it by trade
      if (mustHand || (buyer === this._mainId() && this._data().mainToSide)) {
        this._unreg(reg);
        reg = null;
        // a trade that failed on the connection is tried again (2026-12: "No joinedRoomData", "the player
        // is not on Main" right after the signing, socket closed)
        let side = null, lastErr = null;
        for (let attempt = 1; attempt <= TO_SIDE_TRIES && !side; attempt++) {
          side = await this._toSide(buyer, player).catch(e => { lastErr = e; return null; });
          if (side || !isTransient(lastErr) || attempt === TO_SIDE_TRIES) break;
          await sleepMs((this.retryMs ?? RETRY_AFTER_MS) * attempt);
        }
        if (!side && lastErr) this._log('warning', 'toSideFailed', { player: player.name, error: lastErr.message }, mustHand ? `${player.name} could not be given to a listing account: ${lastErr.message}` : `${player.name} could not be given to a side account: ${lastErr.message} · Main lists it`, buyer);
        if (side) seller = side;
        else if (mustHand) throw new Error(`${player.name} was signed by ${this._name(buyer)} but no listing account could take it (it stays on ${this._name(buyer)})`);
      }
      // the market at Auto Trade's price (the discounted one when signed 5% off)
      const lp = this.priceOf?.(player, seller, discounted) || null;
      reg ||= await this._reg(seller);
      if (lp?.fire) {
        const fr = await reg.gs.ack('firePlayer', { userId: reg.userId, playerId: realId }, { timeoutMs: READ_TIMEOUT_MS }).catch(e => ({ success: false, error: e.message }));
        this._log(fr?.success ? 'info' : 'warning', 'fired', { player: player.name }, `${player.name} was not signed 5% off · fired (Auto Trade pricing)`, seller);
        return;
      }
      if (!lp?.price) throw new Error(`${player.name}: no list price in Auto Trade's pricing`);
      let s = null;
      let benched = false;
      for (let attempt = 0; attempt < 5; attempt++) {
        s = await reg.gs.call('market:sellPlayer', { userId: reg.userId, playerId: realId, price: Number(lp.price), paymentMode: PAYMENT_MODE[lp.currency] || 'TICKET' }, 'market:sellResult', { timeoutMs: 20000 });
        const wait = s?.retryAfter ?? Number(String(s?.message || '').match(/please wait (\d+)/i)?.[1]);
        if (s?.success === false && Number.isFinite(wait)) { await new Promise(res => setTimeout(res, wait * 1000 + 250)); continue; }
        // in the starting five of a 5-player roster: to the bench (a filler when needed), then again (user 2026-12-28)
        if (s?.success === false && !benched && isFiveError(s?.message || s?.error)) {
          benched = true;
          const os = new OwnedSwap({ gs: reg.gs, userId: reg.userId, log: (level, code, params, message) => this._osLog(level, code, params, `${player.name}: ${message}`, seller) });
          const b = await os.benchFor(realId).catch(error => ({ ok: false, message: error.message }));
          if (b?.ok) continue;
          s = { success: false, message: `${s.message || s.error} · ${b?.message || b?.reason || ''}` };
        }
        break;
      }
      if (!s?.success) throw new Error(`${player.name} could not be listed: ${s?.message || s?.error || 'refused'}`);
      this.recordListed?.({ accountId: seller, player, price: lp.price, currency: lp.currency, source: 'scout', from: owner });
      this._log('success', 'listed', { player: player.name, price: lp.price, currency: lp.currency }, `${player.name} listed · ${lp.price} ${lp.currency}`, seller);
    } finally {
      this._unreg(reg);
      if (parked) await this._restoreParked(buyer, parked);
    }
  }

  // The parked copy back: off the market, equipment / skill / lineup back on (a fresh connection:
  // the one of the signing may be gone after a trade). Tried a few times while the new copy leaves.
  async _restoreParked(accountId, record) {
    let last = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      let c = null;
      try {
        c = await this._reg(accountId);
        const os = new OwnedSwap({ gs: c.gs, userId: c.userId, log: (level, code, params, message) => this._osLog(level, code, params, `${record.name}: ${message}`, accountId) });
        last = await os.restore(record).catch(error => ({ ok: false, message: error.message }));
      } catch (error) { last = { ok: false, message: error.message }; }
      finally { this._unreg(c); }
      if (last?.ok) return;
      if (last?.reason !== 'copyInRoster') break;
      await sleepMs(3000);
    }
    this._log('error', 'ownedRestoreFailed', { player: record.name, error: last?.message || last?.reason || '?' }, `${record.name}: the original could not be brought back from the market (9,999,999 TIX) · ${last?.message || last?.reason || '?'}`, accountId);
  }

  // Side accounts to take Main's player: spenders first, then the other sides; never Main / the
  // second main, a busy account, a full roster or one that has the player already. Fewest players first.
  // A trade connection of the account: another service's live registered one is borrowed (never
  // closed here), otherwise a new sign-in
  async _tradeConn(id) {
    // the same shared connection as the market jobs (_reg): a trade no longer signs in beside them
    const reg = await this._reg(id);
    const t = new TradeGameAccount({ account: this._account(id), userId: reg.userId, conn: reg.gs, createSocket: this.createSocket });
    t.close = () => this._unreg(reg);
    return t;
  }
  async _sideCandidates(mainId, playerId) {
    const prof = this.store.getAccountProfile?.() || {};
    const chosen = this._listersChosen(); // chosen listers only (even Main)
    const all = this._accounts().filter(a => a.id !== mainId && (chosen ? this._canList(a.id) : a.id !== prof.secondMainId) && this._userId(a.id) && !this.isBusy(a.id)).map(a => a.id);
    // The richest lister takes it (user 2026-12-03: the most TK first; the trade costs the taker
    // TK, so its funds drop and the next player goes to the next richest — not always the same one).
    const ids = await this._richest(all, 0);
    const info = await this._stats(ids);
    const ok = ids.filter(id => { const st = info.get(id); return st && st.total < 11 && !st.ids.has(playerId); });
    return ok.sort((a, b) => info.get(b).funds - info.get(a).funds);
  }

  // The `keep` accounts with the most TK (at least `min`), read light (funds only) when there are
  // many, so a big pool's rosters are not all read.
  async _richest(ids, min = 0, keep = 12) {
    const list = ids.filter(id => this._userId(id));
    if (list.length <= keep) return list;
    const funds = new Map();
    let gs = null;
    try {
      gs = await GameSocket.open({ createSocket: this.createSocket });
      const byUser = new Map(list.map(id => [this._userId(id), id]));
      const onInfo = d => { const id = byUser.get(d?.id); if (id && d?.success !== false) funds.set(id, Number(d.funds)); };
      gs.socket.on('userBasicInfo', onInfo);
      for (const id of list) gs.socket.emit('getUserBasicInfo', { userId: this._userId(id) });
      for (let i = 0; i < 40 && funds.size < list.length; i++) await sleepMs(200);
      gs.socket.off('userBasicInfo', onInfo);
    } catch { /* not read → left out */ }
    finally { try { gs?.close(); } catch {} }
    return list.filter(id => funds.get(id) >= min).sort((a, b) => funds.get(b) - funds.get(a)).slice(0, keep);
  }

  // Main → side over a Trade Center room (Main hosts, the side joins and confirms). Returns the side.
  async _toSide(mainId, player) {
    const cands = (await this._sideCandidates(mainId, player.id)).slice(0, TRADE_TRIES);
    if (!cands.length) throw new Error('no side account with room');
    let lastError = null;
    for (const sideId of cands) {
      let m = null, sd = null, roomId = null;
      try {
        // the side is read fresh right before (2026-12: "Trade would exceed max player limit" 7× on a
        // roster read up to 20 s earlier)
        this.statCache?.delete(sideId);
        const st = (await this._stats([sideId]).catch(() => null))?.get(sideId);
        if (!st || st.total >= 11 || st.ids.has(player.id)) { lastError = new Error(st ? 'the side account is full' : 'the side account could not be read'); continue; }
        // a live registered connection of the account is used (2026-12: a new sign-in signed the
        // other services out and their trades failed: "Signed in elsewhere", "No joinedRoomData")
        m = await this._tradeConn(mainId);
        sd = await this._tradeConn(sideId);
        // the game trades away only bench players and keeps 5 (user 2026-12-28: Scout players were not handed on)
        if (((await m.roster().catch(() => null))?.players?.starters || []).some(p => p.id === player.id)) {
          const b = await new OwnedSwap({ gs: m.conn, userId: m.userId, log: (level, code, params, message) => this._osLog(level, code, params, `${player.name}: ${message}`, mainId) }).benchFor(player.id).catch(error => ({ ok: false, message: error.message }));
          if (b && !b.ok && b.reason !== 'notInRoster') throw new Error(`the player could not be moved to the bench: ${b.message || b.reason}`);
        }
        const password = String(Math.floor(100000 + Math.random() * 900000));
        roomId = await m.createRoom('Scout', password);
        const hostJoined = m.expect('joinedRoomData', d => d?.roomId === roomId);
        const room = await sd.joinRoom(roomId, password);
        await hostJoined.catch(() => null);
        const sel = (room.hostPlayers || []).filter(p => p.id === player.id);
        if (!sel.length) throw new Error('the player is not on Main');
        const upd = sd.expect('tradeSelectionUpdate', d => d?.roomId === roomId && (d.hostSelectedPlayers || []).length === 1);
        m.select(roomId, sel);
        await upd;
        await sleepMs(300);
        for (let attempt = 1; ; attempt++) {
          const both = sd.expect('acceptTradeUpdate', d => d?.hostAccepted && d?.guestAccepted, 7000);
          m.accept(roomId);
          await sleepMs(250);
          sd.accept(roomId);
          try { await both; break; } catch (error) { if (attempt >= 3) throw error; }
        }
        const resultP = sd.expect('tradeResult', () => true).catch(error => ({ success: false, message: error.message }));
        sd.confirm(roomId, sel, []);
        const result = await resultP;
        const tr = (await sd.roster().catch(() => null))?.players || {};
        if (![...(tr.starters || []), ...(tr.bench || [])].some(p => p.id === player.id)) throw new Error(result?.message || 'the player did not move');
        m.cancelRoom(roomId); roomId = null;
        this.statCache?.delete(sideId);
        this.statCache?.delete(mainId);
        this._log('success', 'toSide', { player: player.name, side: this._name(sideId), from: this._name(mainId) }, `${player.name} · ${this._name(mainId)} → ${this._name(sideId)} (it lists it)`, sideId);
        return sideId;
      } catch (error) {
        lastError = error;
      } finally {
        if (roomId) m?.cancelRoom(roomId);
        try { sd?.leave(); } catch {}
        sd?.close();
        m?.close();
      }
    }
    throw lastError || new Error('trade failed');
  }
}

module.exports = { ScoutHunter };
