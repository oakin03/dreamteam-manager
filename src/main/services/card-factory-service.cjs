const crypto = require('crypto');
const { GameSocket } = require('./game-socket.cjs');
const { TradeGameAccount, sleep, abortError } = require('./trade-game-client.cjs');
const R = require('./trade-rules.cjs');
const { windowRefusal } = require('./friend-network.cjs');

// Kart Fabrikası (user 2026-11-24): a target account gets N cheap players (Scout price ≤ max TK)
// from side accounts, and every one of them becomes a star card there. Nothing else: no
// Satılabilir, no Stok, no card roles.
// - Every account of the run scouts: its own board (free callbacks only, never Callback items),
//   its friends' boards. No new friendships (user 2026-12-06).
// - Sides sign into their own roster; a full roster (or a finished turn) trades to the target,
//   one trade room at a time on the target. The target signs into its own roster too.
// - The target turns the factory players into cards a full bench at a time. The game's rule (live
//   test on the main account 2026-12-06): after a Make the next one is refused for 5 s ("Please wait
//   N seconds"), and ~20 calls into that wait give "Too many requests. Try again in 120 seconds" —
//   that 2-minute lock was the old "8 a minute" guess. So Makes go 5.3 s apart (up to ~11 a minute,
//   each a whole bench); a "wait N" is waited exactly, any other refusal is tried again a little
//   later, and the run does not stop for it.
// - The count goes on across runs ("continue where you left": 34567 → on to the goal). Before a
//   start the target's TK must cover the rest at the max price, else it does not start.
// Only the players this service signed are ever traded or made into cards.

const ROSTER_MAX = 11;
const TRADE_MAX = 5;            // players one side gives in one trade
const MAKE_GAP_MS = 5300;      // the game refuses a Make for 5 s after the last one (live 2026-12-06); never asked into that wait
const MAKE_RETRY_MS = [5000, 10000, 20000, 40000, 60000]; // a refused Make (no wait given) is tried again after
const PARALLEL_MAX = 20;
const PARALLEL_DEFAULT = 10;
const TURN_GAP_MS = 10 * 60 * 1000;   // an exhausted account looks again at the latest after this
const FINISH_STALL_MS = 10 * 60 * 1000;
// a lost connection (the target's, most of the time): the target is checked after such a turn failure
const CONN_LOST_RE = /signed in elsewhere|closed this connection|socket disconnected|no reply to|no joinedRoomData|no tradeRoomList|connection timed out|not logged in/i; // a finish that moves nothing for this long stops with a warning
const FRIEND_SEEN_MS = 10 * 60 * 1000; // a friend's board read empty is read again after this
const ACCEPT_WAIT_MS = 7000;
const ACCEPT_TRIES = 3;
const MAX_TRADE_ROUNDS = 12;

class FactoryStop extends Error { constructor(message, code, params) { super(message); this.code = code; this.params = params || {}; this.factoryStop = true; } }

class Lock {
  constructor() { this.tail = Promise.resolve(); }
  run(fn) { const p = this.tail.then(fn, fn); this.tail = p.catch(() => {}); return p; }
}

const sameIds = (a, b) => (a || []).map(p => p.id).sort().join(',') === (b || []).map(p => p.id).sort().join(',');

class CardFactoryService {
  constructor({ store, activity, sessions, createSocket, friendNet = null, pauseAccount = null, usedElsewhere = () => false, gameHealth = null, roomDetails = null, onChanged, now = () => Date.now(), timing = {} }) {
    Object.assign(this, { store, activity, sessions, createSocket, friendNet, pauseAccount, usedElsewhere, gameHealth, roomDetails, now });
    this.timing = { stepMs: 250, idleMs: 30000, makeRetryMs: MAKE_RETRY_MS, makeGapMs: MAKE_GAP_MS, ...timing };
    this.revision = 0;
    this.onChanged = () => { this.revision++; onChanged?.(); };
    this.conns = new Map();      // accountId -> TradeGameAccount
    this.resumers = new Map();   // accountId -> resume()
    this.controller = null;
    this.targetLock = new Lock();
    this._makeTimes = [];
    const saved = this.store.getCardFactory?.() || {};
    this.data = { made: 0, holds: {}, targetHold: [], config: null, run: null, history: [], ...saved };
    if (this.data.run && ['running', 'stopping'].includes(this.data.run.status)) { this.data.run.status = 'stopped'; this.data.run.message = 'interrupted'; }
  }

  // ---------- state ----------
  _save() { this.store.saveCardFactory?.(this.data); this.onChanged(); }
  _accounts() { return this.store.getAccounts(); }
  _name(id) { return this._accounts().find(a => a.id === id)?.name || id; }
  _userId(id) { return this.store.getAccountProfile?.()?.accounts?.[id]?.userId || null; }
  _log(level, code, params, message, accountId = null) {
    this.activity.add({ level, accountId, accountName: accountId ? this._name(accountId) : '', taskName: 'Kart Fabrikası', code: `cf.${code}`, params, message });
  }
  _row(id, patch) {
    const run = this.data.run;
    if (!run) return;
    run.accounts[id] = { ...(run.accounts[id] || { id, name: this._name(id), signed: 0, traded: 0, spent: 0, status: 'waiting' }), ...patch };
    this.onChanged();
  }
  usesAccount(id) { return Boolean(this.controller && this.data.run?.config && (this.data.run.config.targetId === id || this.data.run.config.sideIds.includes(id))); }
  isRunning() { return Boolean(this.controller); }

  _sideHeld() { return Object.values(this.data.holds || {}).reduce((n, l) => n + l.length, 0); }
  // made + on the target waiting for Make + on sides waiting for a trade
  _reserved() { return (this.data.made || 0) + (this.data.targetHold || []).length + this._sideHeld() + (this._signing || 0); }
  _goal() { return this.data.run?.config?.goal || this.data.config?.goal || 0; }

  snapshot() {
    const d = this.data;
    const run = d.run ? JSON.parse(JSON.stringify(d.run)) : null;
    if (run) run.finishing = Boolean(this.controller && this.finishing);
    if (run) {
      const started = Date.parse(run.startedAt);
      const hours = run.status === 'running' && started ? (this.now() - started) / 3600000 : null;
      const madeThisRun = (d.made || 0) - (run.madeAtStart || 0);
      run.ratePerHour = hours > 0.02 ? Math.round(madeThisRun / hours) : null;
      run.etaHours = run.ratePerHour ? Math.max(0, (run.config.goal - (d.made || 0)) / run.ratePerHour) : null;
    }
    return { running: this.isRunning(), made: d.made || 0, onTarget: (d.targetHold || []).length, onSides: this._sideHeld(), config: d.config, run, history: (d.history || []).slice(-20) };
  }

  // ---------- config / start ----------
  _normalize(raw = {}) {
    const accounts = this._accounts();
    const has = id => accounts.some(a => a.id === id);
    const targetId = has(raw.targetId) ? raw.targetId : null;
    const sideIds = [...new Set(raw.sideIds || [])].filter(id => has(id) && id !== targetId);
    const maxPrice = Math.floor(Number(raw.maxPrice));
    const goal = Math.floor(Number(raw.goal));
    const parallel = Math.max(1, Math.min(PARALLEL_MAX, Math.floor(Number(raw.parallel) || PARALLEL_DEFAULT)));
    // "Kart rolündeki oyuncuları da ekle" (user 2026-12-24): the players with the Kart role are
    // signed too, whatever their price
    const cardRole = Boolean(raw.cardRole);
    return { targetId, sideIds, maxPrice, goal, parallel, cardRole };
  }

  saveConfig(raw = {}) {
    const cfg = this._normalize({ ...(this.data.config || {}), ...raw });
    this.data.config = cfg;
    this._save();
    return this.snapshot();
  }

  // TK the target needs for the rest: the players on sides at their salary, the ones still to sign
  // at the max price. Read without signing in. fresh: the count will start again at 0 (Baştan başla),
  // so the cards made before do not lower what the rest needs (user 2026-12-04).
  async tkCheck(raw = {}, { fresh = false } = {}) {
    const cfg = this._normalize({ ...(this.data.config || {}), ...raw });
    if (!cfg.targetId) return { ok: false, code: 'cf.noTarget' };
    const gs = await GameSocket.open({ createSocket: this.createSocket });
    let funds = null;
    try { funds = Number((await gs.call('getUserBasicInfo', { userId: this._userId(cfg.targetId) }, 'userBasicInfo', { timeoutMs: 15000 }))?.funds); } finally { try { gs.close(); } catch {} }
    const madeBefore = fresh ? 0 : (this.data.made || 0);
    const remaining = Math.max(0, cfg.goal - madeBefore - (this.data.targetHold || []).length);
    const onSides = Object.values(this.data.holds || {}).flat();
    const sideCost = onSides.reduce((n, p) => n + (Number(p.salary) || 0), 0);
    const toSign = Math.max(0, remaining - onSides.length);
    const need = sideCost + toSign * cfg.maxPrice;
    const enough = Number.isFinite(funds) && funds >= need;
    const covers = Number.isFinite(funds) && cfg.maxPrice > 0 ? Math.max(0, Math.floor(Math.max(0, funds - sideCost) / cfg.maxPrice)) : 0;
    return { ok: enough, funds: Number.isFinite(funds) ? funds : null, need, remaining, covers, made: madeBefore };
  }

  // fresh: the count starts again at 0 (a new goal); else it goes on from what was made
  // finishOnly (user 2026-12-06, "Yarım kalanları tamamla"): only the players already signed are
  // traded to the target and made cards; nothing new is signed, no TK check for the rest of the goal
  // the players with the Kart role (Oyuncular / Kartlar page), read again at most once a minute
  _cardIds() {
    if (this._cardIdsAt && this.now() - this._cardIdsAt < 60000) return this._cardIdsSet;
    const map = R.roleMapFrom(this.store.getCardMetadata?.() || {});
    this._cardIdsSet = new Set([...map].filter(([, roles]) => roles.includes('card')).map(([id]) => id));
    this._cardIdsAt = this.now();
    return this._cardIdsSet;
  }
  // a Scout player this run signs: at or under the max price, or (switch on) one with the Kart role
  _wanted(a) {
    const cfg = this.data.run.config;
    const price = Number(a.baseSalary) || 0;
    if (!(price > 0)) return false;
    return price <= cfg.maxPrice || Boolean(cfg.cardRole && this._cardIds().has(a.id));
  }

  // force: start although the TK check says short (the Kart role switch: the cost cannot be known)
  async start(raw = {}, { fresh = false, finishOnly = false, force = false } = {}) {
    if (this.controller) throw new Error('Kart Fabrikası is already running.');
    const cfg = this._normalize({ ...(this.data.config || {}), ...raw });
    if (finishOnly) {
      for (const [id, l] of Object.entries(this.data.holds || {})) if (l.length && !this._accounts().some(a => a.id === id)) delete this.data.holds[id];
      cfg.sideIds = Object.entries(this.data.holds || {}).filter(([id, l]) => l.length && id !== cfg.targetId).map(([id]) => id);
      if (!this._toFinish()) throw new Error('Nothing to finish: no started player is waiting.');
    }
    if (!cfg.targetId) throw new Error('Choose the target account.');
    if (!cfg.sideIds.length && !finishOnly) throw new Error('Choose at least one side account.');
    if (!(cfg.maxPrice >= 1)) throw new Error('Enter the max price.');
    if (!(cfg.goal >= 1)) throw new Error('Enter how many players.');
    const holding = Object.entries(this.data.holds || {}).filter(([id, l]) => l.length && id !== cfg.targetId && !cfg.sideIds.includes(id) && this._accounts().some(a => a.id === id)).map(([id]) => id);
    if (holding.length) {
      cfg.sideIds = [...cfg.sideIds, ...holding];
      this._log('info', 'holdersAdded', { names: holding.map(id => this._name(id)).join(', ') }, `${holding.map(id => this._name(id)).join(', ')} still hold factory players · they join this run`);
    }
    for (const [id, l] of Object.entries(this.data.holds || {})) if (l.length && !this._accounts().some(a => a.id === id)) delete this.data.holds[id];
    const busy = [cfg.targetId, ...cfg.sideIds].filter(id => this.usedElsewhere(id));
    if (busy.length) throw new Error(`Auto Trade is using: ${busy.map(id => this._name(id)).join(', ')}`);
    if (!fresh && !finishOnly && (this.data.made || 0) >= cfg.goal) throw new Error(`The goal (${cfg.goal}) is already reached: ${this.data.made} made.`);
    const tk = finishOnly || force ? { ok: true } : await this.tkCheck(cfg, { fresh });
    if (!tk.ok) {
      this._log('error', 'tkShort', { funds: tk.funds ?? '?', need: tk.need, covers: tk.covers }, `Not started · the target has ${tk.funds ?? '?'} TK, the rest needs up to ${tk.need} TK (enough for ~${tk.covers} players)`, cfg.targetId);
      return { ...this.snapshot(), tkShort: tk };
    }
    // the old count is dropped only once the run really starts (a TK-short refusal keeps it)
    if (fresh) this.data.made = 0;
    this.data.config = cfg;
    const accounts = {};
    for (const id of [cfg.targetId, ...cfg.sideIds]) accounts[id] = { id, name: this._name(id), role: id === cfg.targetId ? 'target' : 'side', signed: 0, traded: 0, spent: 0, status: 'waiting', readyAt: null, note: null };
    this.finishing = finishOnly;
    this._progressAt = this.now();
    this.data.run = { id: crypto.randomUUID(), status: 'running', finishOnly, startedAt: new Date(this.now()).toISOString(), finishedAt: null, config: cfg, madeAtStart: this.data.made || 0, accounts, message: null, error: null, password: crypto.randomBytes(4).toString('hex') };
    if (finishOnly) this._log('info', 'finishStart', { sides: this._sideHeld(), target: (this.data.targetHold || []).length }, `Kart Fabrikası finishes the started players · ${this._sideHeld()} on side accounts, ${(this.data.targetHold || []).length} on the target`, cfg.targetId);
    else this._log('info', cfg.cardRole ? 'startCardRole' : 'start', { goal: cfg.goal, made: this.data.made || 0, sides: cfg.sideIds.length, price: cfg.maxPrice, parallel: cfg.parallel }, `Kart Fabrikası started · ${this.data.made || 0}/${cfg.goal} · ${cfg.sideIds.length} side(s), ${cfg.parallel} at once · max ${cfg.maxPrice} TK${cfg.cardRole ? ' + Kart role players' : ''}`, cfg.targetId);
    this._save();
    this.controller = new AbortController();
    const signal = this.controller.signal;
    this.done = this._run(signal)
      .then(() => {
        if ((this.data.made || 0) >= cfg.goal) { this.data.run.status = 'done'; this._log('success', 'done', { made: this.data.made, goal: cfg.goal }, `Kart Fabrikası finished · ${this.data.made}/${cfg.goal} cards`, cfg.targetId); return; }
        // a Stop (or the finish button) that finished every started player
        this.data.run.status = 'stopped';
        this._log('success', 'finished', { made: this.data.made, left: this._toFinish() }, `Kart Fabrikası stopped after finishing the started players · ${this.data.made} made`, cfg.targetId);
      })
      .catch(error => {
        if (error?.name === 'AbortError') { this.data.run.status = 'stopped'; this._log('warning', 'stopped', { made: this.data.made }, `Kart Fabrikası stopped · ${this.data.made} made`); return; }
        this.data.run.status = 'error';
        this.data.run.error = { message: error.message, code: error.code || null, params: error.params || {} };
        this._log('error', error.code ? error.code.replace(/^cf\./, '') : 'failed', { ...(error.params || {}), error: error.message }, `Kart Fabrikası stopped: ${error.message}`, cfg.targetId);
      })
      .finally(async () => {
        await this._closeAll();
        this.data.run.finishedAt = new Date(this.now()).toISOString();
        (this.data.history ||= []).push({ at: this.data.run.finishedAt, status: this.data.run.status, made: this.data.made, madeThisRun: (this.data.made || 0) - (this.data.run.madeAtStart || 0) });
        this.controller = null;
        this.finishing = false;
        this._save();
      });
    return this.snapshot();
  }

  // Stop (user 2026-12-06): nothing new is signed, the started players are traded and made cards,
  // then it stops by itself. A second Stop, `force` (another task needs the accounts) or the app
  // closing stops at once; what is still held stays for the next run / the finish button.
  stop({ force = false } = {}) {
    if (!this.controller) return this.snapshot();
    if (force || this.finishing) { this.controller.abort(); return this.snapshot(); }
    this.finishing = true;
    this._progressAt = this.now();
    this._log('info', 'finishing', { sides: this._sideHeld(), target: (this.data.targetHold || []).length }, `Stopping · the started players are finished first (${this._sideHeld()} on side accounts, ${(this.data.targetHold || []).length} on the target)`, this.data.run?.config?.targetId);
    this.onChanged();
    return this.snapshot();
  }
  async shutdown() { this.controller?.abort(); await this.done?.catch(() => {}); }
  // side accounts join a running run (user 2026-12-15: the sides of a target that reached its count
  // go on for the targets still running); not while it is finishing. Returns the ids taken.
  addSides(list = []) {
    const run = this.data.run;
    if (!this.controller || this.finishing || !run?.config || !this._ids) return [];
    const cfg = run.config;
    const taken = [];
    for (const id of list) {
      if (!id || id === cfg.targetId || cfg.sideIds.includes(id) || !this._accounts().some(a => a.id === id)) continue;
      cfg.sideIds.push(id);
      this._ids.push(id);
      this._readyAt.set(id, 0);
      run.accounts[id] = { id, name: this._name(id), role: 'side', signed: 0, traded: 0, spent: 0, status: 'waiting', readyAt: null, note: null };
      taken.push(id);
    }
    if (taken.length) this._save();
    return taken;
  }
  // Sıfırla (user 2026-12-04): the count and the last run's result (status, per-account table) go;
  // the settings, the history and the players still held (they are ours, the next run trades and
  // makes them) stay.
  resetCount() {
    if (this.controller) throw new Error('Stop it first.');
    this.data.made = 0;
    this.data.run = null;
    this._makeTimes = [];
    this._save();
    return this.snapshot();
  }

  // ---------- connections ----------
  // one opening per account at a time: callers at the same moment share it
  async _open(id, signal) {
    if (this.conns.has(id)) return this.conns.get(id);
    this._opening ||= new Map();
    if (!this._opening.has(id)) this._opening.set(id, this._openNow(id, signal).finally(() => this._opening.delete(id)));
    return this._opening.get(id);
  }
  async _openNow(id, signal) {
    const account = this._accounts().find(a => a.id === id);
    if (!account) throw new Error('Account not found.');
    if (this.pauseAccount && !this.resumers.has(id)) {
      const resume = await this.pauseAccount(id, 'Kart Fabrikası').catch(() => null);
      if (resume) this.resumers.set(id, resume);
    }
    const conn = await TradeGameAccount.open({ owner: 'Kart Fabrikası', account, sessions: this.sessions, createSocket: this.createSocket, signal });
    conn.onWait = (event, sec, message) => this._log('warning', 'gameWait', { event, sec, error: message ? ' · ' + message : '' }, `The game asks to wait ${sec} s (${event})`, id);
    this.conns.set(id, conn);
    return conn;
  }
  // The target's connection died (the game restarted, a sign-in elsewhere): every side's trade then
  // failed turn after turn until the run was restarted by hand (2026-12-08 04:16-05:22: 12 865 failed
  // turns on 1000 accounts; "No joinedRoomData" on side after side, 22 s apart). After such a failure
  // the target is asked once (one check at a time, at most every 30 s); a dead one is signed in again.
  async _checkTarget(signal) {
    const tid = this.data.run?.config?.targetId;
    if (!tid || !this.conns.has(tid)) return;
    if (this._targetCheck) return this._targetCheck;
    if (this.now() - (this._targetCheckedAt || 0) < 30000) return;
    this._targetCheck = (async () => {
      const conn = this.conns.get(tid);
      let timer = null;
      const ok = await Promise.race([conn.funds().then(() => true, () => false), new Promise(r => { timer = setTimeout(() => r(false), 15000); })]);
      clearTimeout(timer);
      this._targetCheckedAt = this.now();
      if (ok || this.conns.get(tid) !== conn) return;
      await this.targetLock.run(async () => {
        if (this.conns.get(tid) !== conn) return;
        this._close(tid);
        this.sessions.invalidate?.(tid);
        await this._open(tid, signal);
        this._log('warning', 'targetReopened', {}, 'The target account lost its connection · signed in again', tid);
      });
    })().finally(() => { this._targetCheck = null; });
    return this._targetCheck;
  }
  _resume(id) { const r = this.resumers.get(id); if (!r) return; this.resumers.delete(id); Promise.resolve().then(r).catch(() => {}); }
  _close(id) { const c = this.conns.get(id); if (c) { try { c.close(); } catch {} this.conns.delete(id); } }
  // At the end ~1000 side accounts get their paused tasks (Auto Play) back. All at once the app
  // froze for a while at every Stop / finish (2026-12-19: 3467 resumes a day); now one after another,
  // giving the event loop a turn between them, without holding the stop up.
  async _closeAll() {
    for (const id of [...this.conns.keys()]) this._close(id);
    const backs = [...this.resumers.values()];
    this.resumers.clear();
    this.friendNet?.closeAll?.();
    if (!backs.length) return;
    this.resuming = (async () => { for (const r of backs) { await Promise.resolve().then(r).catch(() => {}); await new Promise(res => setImmediate(res)); } })();
  }

  // ---------- the run ----------
  async _run(signal) {
    const cfg = this.data.run.config;
    const target = await this._open(cfg.targetId, signal);
    this._row(cfg.targetId, { status: 'open' });
    const ids = this._ids = [cfg.targetId, ...cfg.sideIds];
    const busy = new Set();
    const readyAt = this._readyAt = new Map(ids.map(id => [id, 0]));
    const finished = () => this.finishing ? !this._toFinish() : (this.data.made || 0) >= cfg.goal;
    // sides that still hold players from an earlier run go first
    const order = () => [...ids].sort((a, b) => ((this.data.holds[b] || []).length - (this.data.holds[a] || []).length) || (readyAt.get(a) - readyAt.get(b)));
    const worker = async () => {
      while (!finished()) {
        if (signal.aborted) throw abortError();
        if (this.gameHealth?.isDown()) await this.gameHealth.waitUp(signal);
        const now = this.now();
        if (this.finishing && now - (this._progressAt || now) > FINISH_STALL_MS) throw new FactoryStop(`Finishing moved nothing for 10 minutes · ${this._toFinish()} player(s) are still waiting`, 'cf.finishStalled', { left: this._toFinish() });
        let id;
        if (!this._canSign()) {
          // every missing card is already signed: the holders trade, then the last Make
          id = order().find(x => x !== cfg.targetId && !busy.has(x) && (this.data.holds[x] || []).length && readyAt.get(x) <= now);
          if (!id) {
            if (!busy.size) { await this.targetLock.run(() => this._convert(signal, { all: true })); if (finished()) break; }
            if (this.finishing && !busy.size && !this._sideHeld() && !(this.data.targetHold || []).length) break;
            await sleep(2000, signal);
            continue;
          }
        } else id = order().find(x => !busy.has(x) && readyAt.get(x) <= now);
        if (!id) {
          // nothing to do now: wait for the next board refresh (or for a running turn)
          const next = Math.min(...ids.filter(x => !busy.has(x)).map(x => readyAt.get(x)), now + this.timing.idleMs);
          this._step('waiting', { at: new Date(next).toISOString() });
          await sleep(Math.max(1000, Math.min(this.timing.idleMs, next - now)), signal);
          continue;
        }
        busy.add(id);
        try {
          const wait = id === cfg.targetId ? await this._targetTurn(signal) : await this._sideTurn(id, signal);
          readyAt.set(id, this.now() + (wait ?? TURN_GAP_MS));
        } catch (error) {
          if (error?.name === 'AbortError' || error?.factoryStop) throw error;
          // the same failure on many accounts is written once per 10 minutes, the rest only counted
          // (2026-12-08: 12 865 "Signed in elsewhere" lines in 48 minutes)
          const key = String(error.message).replace(/\d+/g, '#');
          const seen = (this._failSeen ||= new Map());
          const first = this.now() - (seen.get(key) || 0) > 10 * 60 * 1000;
          if (first) seen.set(key, this.now());
          this._log('warning', first ? 'turnFailed' : 'turnFailedAgain', { error: error.message }, `Turn failed: ${error.message}`, id);
          this._row(id, { status: 'error', note: error.message });
          readyAt.set(id, this.now() + 2 * 60 * 1000);
          if (id !== cfg.targetId) this._close(id);
          if (CONN_LOST_RE.test(error.message)) await this._checkTarget(signal).catch(() => {});
        } finally { busy.delete(id); }
      }
    };
    await Promise.all(Array.from({ length: Math.min(cfg.parallel, ids.length) }, worker));
    // what is still on the target becomes cards
    await this.targetLock.run(() => this._convert(signal, { all: true }));
    void target;
  }

  _step(step, params = {}) { if (this.data.run) { this.data.run.step = step; this.data.run.stepParams = params; this.onChanged(); } }
  // finishing (Stop / "finish the started players"): nothing new is signed
  _canSign() { return !this.finishing && this._reserved() < this._goal(); }
  _toFinish() { return this._sideHeld() + (this.data.targetHold || []).length; }
  // Hazırlık (user 2026-12-06): bench players the user marked "karta çevir" join the factory's own
  // started players (also ones the factory never signed); the finish run trades and makes them all
  addPicks(picks = {}, targetId) {
    let n = 0;
    for (const [id, list] of Object.entries(picks)) {
      // the target keeps bare ids, a side keeps { id, name, salary }
      if (id === targetId) { const into = (this.data.targetHold ||= []); for (const p of list || []) if (p?.id && !into.includes(p.id)) { into.push(p.id); n++; } continue; }
      const into = (this.data.holds[id] ||= []);
      for (const p of list || []) if (p?.id && !into.some(x => x.id === p.id)) { into.push({ id: p.id, name: p.name || '?', salary: Number(p.salary) || 0 }); n++; }
    }
    if (n) this._save();
    return n;
  }

  // Signs the cheap players of one board into `id`'s roster. `signOne(agent)` does the signing
  // (own board or a friend's); `room()` makes room (trade / convert) when the roster is full.
  async _signBoard(id, agents, signOne, room, signal) {
    const cfg = this.data.run.config;
    const conn = this.conns.get(id);
    const isTarget = id === cfg.targetId;
    let roster = R.rosterOf(await conn.roster());
    let funds = await conn.funds().catch(() => null);
    let signed = 0;
    for (const a of agents) {
      if (signal.aborted) throw abortError();
      if (!this._canSign()) return { signed, goal: true };
      const price = Number(a.baseSalary) || 0;
      if (a.isSigned || !this._wanted(a) || roster.ids.has(a.id)) continue;
      // the target: under its lock and on a fresh roster / TK (the sides trade into it meanwhile)
      const step = async () => {
        if (isTarget) { roster = R.rosterOf(await conn.roster()); funds = await conn.funds().catch(() => funds); }
        if (roster.ids.has(a.id)) return 'skip';
        if (roster.total >= ROSTER_MAX) {
          if (!(await room())) return 'full';
          roster = R.rosterOf(await conn.roster());
          if (roster.total >= ROSTER_MAX) return 'full';
          funds = await conn.funds().catch(() => funds);
        }
        if (Number.isFinite(funds) && funds < price) return 'noFunds';
        // the place in the goal is taken before the signing: 15 sides checking at once went past it
        if (!this._canSign()) return 'goal';
        this._signing = (this._signing || 0) + 1;
        const r = await signOne(a).catch(error => { if (error?.name === 'AbortError') throw error; return { success: false, message: error.message }; }).finally(() => { this._signing -= 1; });
        if (r?.success && isTarget) this.data.targetHold.push(r.revealedPlayer?.id || a.id);
        return r;
      };
      const r = isTarget ? await this.targetLock.run(step) : await step();
      if (r === 'skip') continue;
      if (r === 'goal') return { signed, goal: true };
      if (r === 'full') return { signed, full: true };
      if (r === 'noFunds') return { signed, noFunds: true };
      if (!r?.success) {
        const m = String(r?.message || r?.error || 'refused');
        if (signOne.friend && windowRefusal(r)) return { signed }; // outside the friend's 10-minute window: the rest of the board is refused too
        if (/limit|daily|today|maximum|too many/i.test(m) && signOne.friend) return { signed, blocked: m };
        continue;
      }
      // a secret player shows who it was now
      const realId = r.revealedPlayer?.id || a.id;
      const name = r.revealedPlayer?.name || a.visualName || a.name || '?';
      const salary = Number(r.revealedPlayer?.signedSalary) || (r.salaryCut ? Math.round(price * 0.95) : price);
      if (!isTarget) (this.data.holds[id] ||= []).push({ id: realId, name, salary });
      roster.total += 1; roster.ids.add(realId);
      if (Number.isFinite(funds)) funds -= salary;
      signed += 1;
      const row = this.data.run.accounts[id];
      this._row(id, { signed: (row?.signed || 0) + 1, spent: (row?.spent || 0) + salary });
      this._log('success', 'signed', { player: name, price: salary, from: signOne.ownerName || '' }, `${name} signed · ${salary} TK${signOne.ownerName ? ` · ${signOne.ownerName}'s Scout` : ''}`, id);
      this._save();
      await sleep(this.timing.stepMs, signal);
    }
    return { signed };
  }

  // own board: every list, then the free callbacks (never Callback items)
  async _ownBoard(id, room, signal) {
    const conn = this.conns.get(id);
    let cooldown = null;
    for (let round = 0; round < 10; round++) {
      let fa = await conn.freeAgents();
      if (fa?.cooldownEnds && fa.cooldownEnds <= this.now()) fa = await conn.freeAgents();
      cooldown = Number(fa?.cooldownEnds) || cooldown;
      const sign = a => conn.sign(a.id);
      const res = await this._signBoard(id, fa?.freeAgents || [], sign, room, signal);
      if (res.goal || res.full || res.noFunds) return { ...res, cooldown };
      if (!(fa?.attemptsLeft > 0) || !this._canSign()) break;
      const cb = await conn.callback();
      if (!cb?.success) break;
      this._log('info', 'callback', { left: Math.max(0, (fa.attemptsLeft || 1) - 1) }, 'Scout called back (free)', id);
    }
    return { cooldown };
  }

  // friends' boards (and, with room left, our other accounts' boards after a friendship)
  async _friendBoards(id, room, signal) {
    if (!this.friendNet || this._blockedToday(id)) return {};
    const seen = (this._seen ||= new Map());
    let friends;
    try { friends = await this.friendNet.friendsOf(id, { signal }); } catch (error) { if (error?.name === 'AbortError') throw error; return {}; }
    const me = this._userId(id);
    const runUsers = new Set([this.data.run.config.targetId, ...this.data.run.config.sideIds].map(x => this._userId(x)));
    const boardOf = async u => this.friendNet.board(id, u, signal).catch(error => { if (error?.name === 'AbortError') throw error; return null; });
    const work = async (u, ownerName) => {
      if (!this._canSign()) return { goal: true };
      if ((seen.get(`${id}:${u}`) || 0) > this.now() || (seen.get(u) || 0) > this.now()) return {};
      const b = await boardOf(u);
      if (!b) return {};
      // a friend's Scout is signable only in the last 10 minutes before it resets (game 2026-12): read again when it opens.
      // The board is the same for every reader (the Kartc accounts are friends of each other): one read tells all of them.
      if (b.opensIn > 0) { seen.set(u, this.now() + b.opensIn * 1000 + 3000); return {}; }
      const cheap = (b.freeAgents || []).filter(a => !a.isSigned && this._wanted(a));
      if (!cheap.length) { seen.set(u, this.now() + Math.max(FRIEND_SEEN_MS, (Number(b.refreshesIn) || 0) * 1000)); return {}; }
      const sign = Object.assign(a => this.friendNet.signFrom(id, u, a.id, signal), { friend: true, ownerName });
      const res = await this._signBoard(id, cheap, sign, room, signal);
      if (res.blocked) { this._block(id, res.blocked); return res; }
      if (!res.full && !res.goal && !res.noFunds) seen.set(`${id}:${u}`, this.now() + FRIEND_SEEN_MS);
      return res;
    };
    // a run account's own board is signed by that account in its turn
    for (const u of friends.ids) {
      if (u === me || runUsers.has(u)) continue;
      const res = await work(u, friends.names?.get(u) || '?');
      if (res.goal || res.full || res.noFunds || res.blocked) return res;
    }
    // no new friendships (user 2026-12-06): the Kartc accounts are friends of our accounts already, and
    // befriending filled the friend lists of our other accounts (Scout Avcısı / Auto Trade need them)
    return {};
  }

  _dayKey() { return new Date(this.now() + 8 * 3600 * 1000).toISOString().slice(0, 10); }
  _blockedToday(id) { return this.data.run?.blocked?.[id] === this._dayKey(); }
  _block(id, message) {
    (this.data.run.blocked ||= {})[id] = this._dayKey();
    this._log('warning', 'friendLimit', { error: message }, `Signing from friends refused for today · ${message}`, id);
  }

  async _sideTurn(id, signal) {
    this._row(id, { status: 'opening', note: null });
    // the connection it opened (2026-12-06/07: 736 "reading 'roster'" on 540 accounts: it was read back
    // from the map after another opening of the same account had replaced or closed it)
    const conn = await this._open(id, signal);
    try {
      // what this side still holds (an earlier turn / run): it must still be in its roster
      const roster = R.rosterOf(await conn.roster());
      this.data.holds[id] = (this.data.holds[id] || []).filter(p => roster.ids.has(p.id));
      // a trade of 5 when it can (user 2026-12-06): players left from before wait at the start of the
      // turn for what this turn signs; whatever it holds when the turn ends goes (fewer than 5 only
      // when it found no more). Stop / the last players of the goal: at once.
      if ((this.data.holds[id] || []).length >= TRADE_MAX || !this._canSign()) await this._toTarget(id, signal);
      const room = () => this._toTarget(id, signal);
      this._row(id, { status: 'scouting' });
      const own = await this._ownBoard(id, room, signal);
      let res = own;
      if (!own.goal && !own.full && !own.noFunds) res = await this._friendBoards(id, room, signal);
      if ((this.data.holds[id] || []).length) await this._toTarget(id, signal);
      this._row(id, { status: 'waiting', note: res.noFunds ? 'noFunds' : res.full ? 'full' : null, lastAt: new Date(this.now()).toISOString() });
      if (res.full || res.noFunds) return TURN_GAP_MS * 3; // its own roster / TK: much later
      const cd = Number(own.cooldown);
      return cd > this.now() ? Math.min(TURN_GAP_MS, cd - this.now() + 2000) : TURN_GAP_MS;
    } finally { this._close(id); }
  }

  // The target scouts like a side (own board, then friends') but holds its lock only for one
  // signing or one Make at a time (2026-12-06: the whole scan held it for minutes, so no side could
  // trade and 6 players waited on the target until the user made them cards by hand).
  async _targetTurn(signal) {
    const id = this.data.run.config.targetId;
    this._row(id, { status: 'scouting' });
    // a full target makes its factory players cards and goes on where it was (user 2026-12-06)
    const room = async () => (await this._convert(signal, { all: true })) > 0;
    const own = await this._ownBoard(id, room, signal);
    if (!own.goal && !own.full && !own.noFunds) await this._friendBoards(id, room, signal);
    // the target found fewer than 6 itself: those are made cards now, the trades go on into an empty bench
    await this.targetLock.run(() => this._convert(signal, { all: true }));
    this._row(id, { status: 'open', lastAt: new Date(this.now()).toISOString() });
    const cd = Number(own.cooldown);
    return cd > this.now() ? Math.min(TURN_GAP_MS, cd - this.now() + 2000) : TURN_GAP_MS;
  }

  // ---------- Make on the target ----------
  async _makeSlot(signal) {
    const last = this._makeTimes[this._makeTimes.length - 1] || 0;
    const left = last + this.timing.makeGapMs - this.now();
    if (left > 0) await sleep(left, signal);
    this._makeTimes = [this.now()];
  }
  // a Make the game refused without saying how long to wait: tried again a little later each time
  async _makeBackoff(signal) {
    const waits = this.timing.makeRetryMs;
    const ms = waits[Math.min(Math.max(0, this._makeFails - 1), waits.length - 1)];
    this._step('makeWait');
    await sleep(ms, signal);
  }

  // the factory players on the target's bench become cards (`whenFull`: only with ≤1 free place).
  // Returns how many were made.
  async _convert(signal, { whenFull = false } = {}) {
    const id = this.data.run.config.targetId;
    const conn = this.conns.get(id);
    if (!conn) return 0;
    const roster = R.rosterOf(await conn.roster());
    const mine = new Set(this.data.targetHold || []);
    // only bench players can be made cards: one that left the bench (put in the lineup, traded,
    // fired by hand) no longer counts, so the run signs another
    const benchIds = new Set(roster.bench.map(p => p.id));
    this.data.targetHold = (this.data.targetHold || []).filter(pid => benchIds.has(pid));
    const list = roster.bench.filter(p => mine.has(p.id)).map(p => p.id);
    if (!list.length) return 0;
    if (whenFull && roster.total < ROSTER_MAX - 1) return 0;
    this._row(id, { status: 'converting' });
    await this._makeSlot(signal);
    const r = await conn.makeCards(list).catch(error => { if (error?.name === 'AbortError') throw error; return { success: false, message: error.message }; });
    if (!r?.success) {
      this._makeFails = (this._makeFails || 0) + 1;
      // the first refusals only count; a run of them is written once
      this._log('warning', this._makeFails === 3 ? 'makeFailed' : 'makeRetry', { error: r?.message || r?.error || '' }, `Make failed: ${r?.message || r?.error || 'no answer'}`, id);
      return 0;
    }
    this._makeFails = 0;
    const n = Number(r.count) || list.length;
    this.data.made = (this.data.made || 0) + n;
    this._progressAt = this.now();
    this.data.targetHold = this.data.targetHold.filter(pid => !list.includes(pid));
    this._log('success', 'made', { count: n, made: this.data.made, goal: this._goal() }, `${n} card(s) made · ${this.data.made}/${this._goal()}`, id);
    this._row(id, { status: 'open' });
    this._save();
    return n;
  }

  // ---------- side → target ----------
  async _toTarget(sideId, signal) {
    return this.targetLock.run(async () => {
      const cfg = this.data.run.config;
      const target = this.conns.get(cfg.targetId) || await this._open(cfg.targetId, signal);
      // the side's socket can be closed while it waited for the target (2026-12-17: "Cannot read
      // properties of undefined (reading 'roster')" every ~10 min): opened again instead
      let side = this.conns.get(sideId) || await this._open(sideId, signal);
      // A side waits its turn for the target, at busy times for minutes; its socket can go quiet
      // meanwhile (2026-12-17 live: 27 of 36 trades failed with "No reply to getTeamOptimized").
      // The first look is asked once more over a new connection before the turn is given up.
      const firstLook = async () => {
        try { return await side.roster(); } catch (error) {
          if (signal.aborted || !/No reply|timed out|disconnected/i.test(error.message)) throw error;
          this._close(sideId);
          side = await this._open(sideId, signal);
          return side.roster();
        }
      };
      let moved = 0;
      let dupConverted = false;
      for (let round = 0; round < MAX_TRADE_ROUNDS; round++) {
        if (signal.aborted) throw abortError();
        const sideRoster = R.rosterOf(round === 0 ? await firstLook() : await side.roster());
        let tgt = R.rosterOf(await target.roster());
        const held = (this.data.holds[sideId] || []).filter(p => sideRoster.ids.has(p.id));
        this.data.holds[sideId] = held;
        if (!held.length) break;
        // the same player already on the target: a factory one becomes a card first; the user's own
        // copy there means this one can never go → it is fired on the side (≤ max price lost)
        const dup = held.filter(p => tgt.ids.has(p.id));
        if (dup.length) {
          if (!dupConverted && dup.some(p => (this.data.targetHold || []).includes(p.id))) { dupConverted = true; await this._convert(signal, { all: true }); continue; }
          for (const p of dup.filter(p => !(this.data.targetHold || []).includes(p.id))) {
            const f = await side.fire(p.id).catch(() => null);
            this._log(f?.success ? 'info' : 'warning', 'dupFired', { player: p.name }, f?.success ? `${p.name} is the target's own player too · fired on the side` : `${p.name} is the target's own player too and could not be fired`, sideId);
            this.data.holds[sideId] = this.data.holds[sideId].filter(x => x.id !== p.id);
          }
          continue;
        }
        if (tgt.total >= ROSTER_MAX) {
          if ((await this._convert(signal, { all: true })) === 0) {
            if (!this._makeFails) throw new FactoryStop('The target roster is full of players that are not the factory\'s · make room there', 'cf.targetFull', {});
            await this._makeBackoff(signal);
            continue;
          }
          tgt = R.rosterOf(await target.roster());
        }
        // a full trade (5) when the side has it: the target's factory bench is made cards first when
        // it leaves less room (user 2026-12-06: 2-3 player trades while ~40 players waited on sides)
        if (ROSTER_MAX - tgt.total < Math.min(TRADE_MAX, held.length) && (this.data.targetHold || []).length) {
          if ((await this._convert(signal, { all: true })) > 0) tgt = R.rosterOf(await target.roster());
        }
        const roomLeft = ROSTER_MAX - tgt.total;
        let give = held.slice(0, Math.min(TRADE_MAX, roomLeft));
        const funds = await target.funds().catch(() => null);
        if (Number.isFinite(funds)) {
          const fit = [];
          let cost = 0;
          for (const p of give) if (cost + p.salary <= funds) { fit.push(p); cost += p.salary; }
          give = fit;
          if (!give.length) throw new FactoryStop(`The target has ${funds} TK · not enough for the next player`, 'cf.targetOutOfTk', { funds });
        }
        const players = give.map(p => sideRoster.starters.concat(sideRoster.bench).find(x => x.id === p.id)).filter(Boolean);
        this._row(sideId, { status: 'trading' });
        const res = await this._trade(sideId, players, signal);
        if (!res.success) {
          this._log('warning', 'tradeFailed', { error: res.message }, `Trade to the target failed: ${res.message}`, sideId);
          if (/duplicate/i.test(res.message) && !dupConverted) { dupConverted = true; await this._convert(signal, { all: true }); continue; }
          if (/exceed max player/i.test(res.message)) { await this._convert(signal, { all: true }); continue; }
          break;
        }
        const ids = new Set(give.map(p => p.id));
        this.data.holds[sideId] = this.data.holds[sideId].filter(p => !ids.has(p.id));
        this.data.targetHold.push(...give.map(p => p.id));
        const tk = give.reduce((n, p) => n + p.salary, 0);
        moved += give.length;
        this._progressAt = this.now();
        const row = this.data.run.accounts[sideId];
        this._row(sideId, { traded: (row?.traded || 0) + give.length });
        this._log('success', 'traded', { count: give.length, tk }, `${give.length} player(s) to the target · ${tk} TK`, sideId);
        this._save();
        // 5 received by trade (user 2026-12-06): made cards at once, so the next trade has its 5 places
        if ((this.data.targetHold || []).length >= TRADE_MAX) await this._convert(signal, { all: true });
        else await this._convert(signal, { whenFull: true });
      }
      return moved > 0;
    });
  }

  // one trade room: the side is the host and gives `players`, the target joins and gives nothing
  async _trade(sideId, players, signal) {
    const cfg = this.data.run.config;
    const target = this.conns.get(cfg.targetId) || await this._open(cfg.targetId, signal);
    const side = this.conns.get(sideId) || await this._open(sideId, signal);
    // the room details entered on the Auto Trade page, read now; own details only when none were entered
    let at = null;
    try { at = this.roomDetails?.() || null; } catch {}
    const password = at?.password || this.data.run.password;
    const roomName = at?.description || 'Kart';
    let roomId = null;
    try {
      roomId = await side.createRoom(roomName, password);
      const sideJoined = side.expect('joinedRoomData', d => d?.roomId === roomId);
      const room = await target.joinRoom(roomId, password);
      await sideJoined.catch(() => null);
      const sel = players.map(p => (room.hostPlayers || []).find(x => x.id === p.id));
      if (sel.some(x => !x)) return { success: false, message: 'A selected player is not offered in the trade room.' };
      const upd = target.expect('tradeSelectionUpdate', d => d?.roomId === roomId && sameIds(d.hostSelectedPlayers, sel));
      side.select(roomId, sel);
      await upd;
      await sleep(300, signal);
      for (let attempt = 1; ; attempt++) {
        const both = target.expect('acceptTradeUpdate', d => d?.hostAccepted && d?.guestAccepted, ACCEPT_WAIT_MS);
        side.accept(roomId);
        await sleep(250, signal);
        target.accept(roomId);
        try { await both; break; } catch (error) { if (attempt >= ACCEPT_TRIES) throw error; }
      }
      const resultP = target.expect('tradeResult', () => true);
      target.confirm(roomId, sel, []);
      const result = await resultP;
      if (result?.success) return { success: true };
      return { success: false, message: result?.message || 'refused' };
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      // no answer although the game may have made it: the rosters tell
      try {
        const tgt = R.rosterOf(await target.roster());
        const sd = R.rosterOf(await side.roster());
        if (players.every(p => tgt.ids.has(p.id) && !sd.ids.has(p.id))) return { success: true, landed: true };
      } catch {}
      return { success: false, message: error.message };
    } finally {
      if (roomId) side?.cancelRoom(roomId);
      target?.leave();
    }
  }
}

module.exports = { CardFactoryService, PARALLEL_MAX, PARALLEL_DEFAULT };

// ---------- several targets (user 2026-11-28) ----------
// One factory per target, each with its own count, holds and run, all at the same time: one that
// ends or fails never stops the others. The side accounts are split evenly by role among the
// targets. Saved as cardFactory = { multi: true, config, byTarget: { targetId: data } } (an older
// single-target save becomes the data of its target).
const { splitByRole } = require('./split-roles.cjs');
const { EndTimer, normalizeTime, nextEndAt } = require('./end-time.cjs');
class CardFactoryMulti {
  constructor(deps) {
    this.deps = deps;
    this.store = deps.store;
    this._rev = 0;
    this.now = deps.now || (() => Date.now());
    this._end = new EndTimer({ now: () => this.now(), onFire: () => this._endReached() }); // Bitiş saati: not kept over an app restart (a run never resumes by itself)
    this.children = new Map();
    const saved = this.store.getCardFactory?.() || {};
    if (saved.multi) this.all = { multi: true, config: saved.config || null, byTarget: saved.byTarget || {} };
    else {
      const tid = saved.config?.targetId;
      this.all = { multi: true, config: saved.config ? { ...saved.config, targetIds: tid ? [tid] : [] } : null, byTarget: tid ? { [tid]: saved } : {} };
    }
    for (const tid of Object.keys(this.all.byTarget)) this._child(tid);
  }
  get revision() { let n = this._rev; for (const c of this.children.values()) n += c.revision; return n; }
  get done() { return Promise.all([...this.children.values()].map(c => c.done).filter(Boolean)); }
  _saveAll() { this.store.saveCardFactory?.({ ...this.all }); }
  _child(tid) {
    if (this.children.has(tid)) return this.children.get(tid);
    const store = Object.create(this.store);
    store.getCardFactory = () => this.all.byTarget[tid] || {};
    store.saveCardFactory = v => { this.all.byTarget[tid] = v; this._saveAll(); };
    const usedElsewhere = id => this.deps.usedElsewhere?.(id) || [...this.children.entries()].some(([t, c]) => t !== tid && c.usesAccount(id));
    const child = new CardFactoryService({ ...this.deps, store, usedElsewhere });
    this.children.set(tid, child);
    return child;
  }
  _accounts() { return this.store.getAccounts(); }
  _normalize(raw = {}) {
    const has = id => this._accounts().some(a => a.id === id);
    const targetIds = [...new Set((Array.isArray(raw.targetIds) && raw.targetIds.length ? raw.targetIds : [raw.targetId]).filter(id => id && has(id)))];
    const one = this._child(targetIds[0] || '_')._normalize({ ...raw, targetId: targetIds[0] || null });
    if (!targetIds[0]) this.children.delete('_');
    // a count per target (user 2026-12-15): goals[targetId]; a target without its own uses goal
    const goals = {};
    for (const t of targetIds) { const n = Math.floor(Number(raw.goals?.[t])); if (n >= 1) goals[t] = n; }
    return { ...one, targetId: targetIds[0] || null, targetIds, goals, sideIds: (raw.sideIds || []).filter(id => has(id) && !targetIds.includes(id)), endTime: normalizeTime(raw.endTime) };
  }
  _goalOf(cfg, tid) { return cfg.goals?.[tid] || cfg.goal; }
  // a target that reached its count gives its side accounts to the targets still running, split
  // evenly by role (user 2026-12-15: they sat idle until every target was done). A side still holding
  // players of that target stays with it (its finish trades them).
  _handOver(tid) {
    const child = this.children.get(tid);
    const run = child?.data?.run;
    if (!run || run.status !== 'done' || this._stopping) return;
    const free = (run.config?.sideIds || []).filter(id => !(child.data.holds?.[id] || []).length && !this.usesAccount(id));
    const open = [...this.children.entries()].filter(([t, c]) => t !== tid && c.isRunning() && !c.finishing).map(([t]) => t);
    if (!free.length || !open.length) return;
    const roleOf = id => this._accounts().find(a => a.id === id)?.role || 'side';
    const share = open.length === 1 ? { [open[0]]: free } : splitByRole(free, open, roleOf);
    const moved = [];
    for (const t of open) {
      const got = this.children.get(t).addSides(share[t] || []);
      if (got.length) moved.push(`${this._accounts().find(a => a.id === t)?.name || t}: ${got.length}`);
    }
    if (moved.length) {
      const name = this._accounts().find(a => a.id === tid)?.name || tid;
      this.deps.activity.add({ level: 'info', accountId: tid, accountName: name, taskName: 'Kart Fabrikası', code: 'cf.sidesMoved', params: { name, list: moved.join(', ') }, message: `${name} reached its count · its side accounts went on for the others (${moved.join(', ')})` });
    }
  }
  _watch(tid) {
    const child = this.children.get(tid);
    Promise.resolve(child?.done).then(() => this._handOver(tid), () => this._handOver(tid)).catch(() => {});
  }
  isRunning() { return [...this.children.values()].some(c => c.isRunning()); }
  usesAccount(id) { return [...this.children.values()].some(c => c.usesAccount(id)); }
  snapshot() {
    const cfg = this.all.config;
    const ids = cfg?.targetIds?.length ? cfg.targetIds : [...this.children.keys()];
    const targets = ids.filter(t => this.children.has(t)).map(t => ({ targetId: t, ...this.children.get(t).snapshot() }));
    const first = targets[0] || { made: 0, onTarget: 0, onSides: 0, run: null, history: [] };
    const toFinish = [...this.children.values()].reduce((n, c) => n + c._toFinish(), 0);
    return { ...first, running: this.isRunning(), finishing: [...this.children.values()].some(c => c.controller && c.finishing), toFinish, config: cfg, targets, endAt: this.isRunning() ? this._end.endAt : null };
  }
  saveConfig(patch = {}) {
    this.all.config = this._normalize({ ...(this.all.config || {}), ...patch });
    this._saveAll(); this._rev++; this.deps.onChanged?.();
    return this.snapshot();
  }
  // every target must have the TK for the rest of its own count
  async tkCheck(raw = {}, { fresh = false } = {}) {
    const cfg = this._normalize({ ...(this.all.config || {}), ...raw });
    if (!cfg.targetIds.length) return { ok: false, code: 'cf.noTarget' };
    const per = [];
    for (const tid of cfg.targetIds) per.push({ targetId: tid, ...(await this._child(tid).tkCheck({ ...cfg, targetId: tid, goal: this._goalOf(cfg, tid) }, { fresh })) });
    const bad = per.find(p => !p.ok);
    return { ...(bad || per[0]), ok: !bad, perTarget: per };
  }
  async start(raw = {}, { fresh = false, force = false } = {}) {
    if (this.isRunning()) throw new Error('Kart Fabrikası is already running.');
    const cfg = this._normalize({ ...(this.all.config || {}), ...raw });
    if (!cfg.targetIds.length) throw new Error('Choose the target account.');
    if (!cfg.sideIds.length) throw new Error('Choose at least one side account.');
    this.all.config = cfg; this._saveAll();
    const armEnd = () => {
      // a pause and restart by another task keeps the moment already set; a fresh Start reads the clock again
      const keep = this._end.endAt > this.now() && this._end.endTime === cfg.endTime ? this._end.endAt : null;
      if (!this.isRunning() || !cfg.endTime) { this._end.clear(); return; }
      this._end.endTime = cfg.endTime;
      this._end.set(keep || nextEndAt(cfg.endTime, this.now()));
    };
    this._stopping = false;
    if (cfg.targetIds.length === 1) return this._child(cfg.targetId).start({ ...cfg, goal: this._goalOf(cfg, cfg.targetId) }, { fresh, force }).then(() => { armEnd(); return this.snapshot(); });
    const roleOf = id => this._accounts().find(a => a.id === id)?.role || 'side';
    // a target that already reached its count gets no share (its half of the sides sat idle)
    const open = fresh ? cfg.targetIds : cfg.targetIds.filter(tid => (this._child(tid).data.made || 0) < this._goalOf(cfg, tid));
    const targets = open.length ? open : cfg.targetIds;
    const share = targets.length === 1 ? { [targets[0]]: cfg.sideIds } : splitByRole(cfg.sideIds, targets, roleOf);
    let short = null;
    for (const tid of targets) {
      if (!share[tid].length) continue;
      try {
        const r = await this._child(tid).start({ ...cfg, targetId: tid, sideIds: share[tid], goal: this._goalOf(cfg, tid) }, { fresh, force });
        if (r?.tkShort) short ||= { ...r.tkShort, targetId: tid };
        else this._watch(tid);
      } catch (error) {
        this._child(tid)._log('error', 'failed', { error: error.message }, `Kart Fabrikası not started: ${error.message}`, tid);
      }
    }
    armEnd();
    return { ...this.snapshot(), ...(short && !this.isRunning() ? { tkShort: short } : {}) };
  }
  // keepEnd: another task steps the run aside and starts it again (at once, the end moment stays);
  // otherwise Stop finishes the started players first (a second Stop / force: at once)
  stop({ keepEnd = false, force = false } = {}) { if (!keepEnd) this._end.clear(); this._stopping = true; for (const c of this.children.values()) c.stop({ force: force || keepEnd }); return this.snapshot(); }
  // Hazırlık (user 2026-12-06): the benches of the chosen accounts (targets + sides), read
  // anonymously 20 at a time; a player the game will not trade (starter, equipped, temporary,
  // X, 1-salary) cannot be chosen; the factory's own started players are marked
  async benches() {
    const cfg = this._normalize(this.all.config || {});
    const ids = [...new Set([...cfg.targetIds, ...cfg.sideIds])];
    const accounts = this._accounts().filter(a => ids.includes(a.id));
    const userOf = id => this.store.getAccountProfile?.()?.accounts?.[id]?.userId || null;
    const held = new Set([...this.children.values()].flatMap(c => [...Object.values(c.data.holds || {}).flat().map(p => p.id), ...(c.data.targetHold || [])]));
    const out = new Array(accounts.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(20, accounts.length) }, async () => {
      let gs = null;
      try {
        for (let i; (i = next++) < accounts.length;) {
          const a = accounts[i];
          const userId = userOf(a.id);
          if (!userId) { out[i] = { id: a.id, name: a.name, target: cfg.targetIds.includes(a.id), error: 'no userId', bench: [] }; continue; }
          try {
            gs ||= await GameSocket.open({ createSocket: this.deps.createSocket });
            const roster = R.rosterOf(await gs.ack('getTeamOptimized', { userId }));
            out[i] = { id: a.id, name: a.name, target: cfg.targetIds.includes(a.id), total: roster.total, bench: roster.bench.map(p => ({ id: p.id, name: p.visualName || p.name || '?', salary: Number(p.signedSalary ?? p.baseSalary) || 0, overall: p.overall ?? null, position: p.position || null, block: R.tradeBlock(p) || (R.fireOnly?.(p) ? 'fireOnly' : null), factory: held.has(p.id) })) };
          } catch (e) { try { gs?.close(); } catch {} gs = null; out[i] = { id: a.id, name: a.name, target: cfg.targetIds.includes(a.id), error: e.message, bench: [] }; }
        }
      } finally { try { gs?.close(); } catch {} }
    }));
    return { accounts: out.filter(Boolean) };
  }
  // Hazırlık: the chosen bench players go to the target their side belongs to (same split as Start)
  // and every target finishes: traded, made into cards, counted. Then finish() as before.
  async prepare(picks = {}) {
    if (this.isRunning()) throw new Error('Kart Fabrikası is already running.');
    const cfg = this._normalize(this.all.config || {});
    if (!cfg.targetIds.length) throw new Error('Choose the target account.');
    const roleOf = id => this._accounts().find(a => a.id === id)?.role || 'side';
    const share = cfg.targetIds.length === 1 ? { [cfg.targetIds[0]]: cfg.sideIds } : splitByRole(cfg.sideIds, cfg.targetIds, roleOf);
    const ownerOf = id => cfg.targetIds.includes(id) ? id : (cfg.targetIds.find(t => (share[t] || []).includes(id)) || cfg.targetIds[0]);
    const per = {};
    for (const [id, list] of Object.entries(picks || {})) if ((list || []).length) (per[ownerOf(id)] ||= {})[id] = list;
    let added = 0;
    for (const [tid, p] of Object.entries(per)) added += this._child(tid).addPicks(p, tid);
    this.deps.activity.add({ level: 'info', taskName: 'Kart Fabrikası', code: 'cf.prepare', params: { n: added }, message: `Kart Fabrikası preparation · ${added} bench player(s) chosen to be made into cards` });
    return this.finish();
  }
  // "Yarım kalanları tamamla": every target holding started players finishes them
  async finish() {
    if (this.isRunning()) throw new Error('Kart Fabrikası is already running.');
    const cfg = this.all.config || {};
    const ids = [...new Set([...(cfg.targetIds || []), ...Object.keys(this.all.byTarget || {})])].filter(t => t && t !== '_' && this._accounts().some(a => a.id === t));
    let started = 0;
    for (const tid of ids) {
      const c = this._child(tid);
      if (!c._toFinish()) continue;
      try { await c.start({ ...cfg, targetId: tid, sideIds: [], goal: this._goalOf(cfg, tid) }, { finishOnly: true }); started++; }
      catch (error) { c._log('error', 'failed', { error: error.message }, `Kart Fabrikası not started: ${error.message}`, tid); }
    }
    if (!started) throw new Error('Nothing to finish: no started player is waiting.');
    return this.snapshot();
  }
  // Bitiş saati (user 2026-12-03): changed while running it re-arms the timer, empty cancels it
  setEndTime(value) {
    const t = normalizeTime(value);
    this.all.config = { ...(this.all.config || {}), endTime: t };
    this._saveAll(); this._rev++;
    if (this.isRunning()) { this._end.endTime = t; this._end.set(t ? nextEndAt(t, this.now()) : null); } else this._end.clear();
    this.deps.onChanged?.();
    return this.snapshot();
  }
  _endReached() {
    if (!this.isRunning()) return;
    const hhmm = this.all.config?.endTime || '';
    this.deps.activity.add({ level: 'info', taskName: 'Kart Fabrikası', code: 'cf.endReached', params: { time: hhmm }, message: `End time reached, stopped (${hhmm})` });
    this.stop();
    // a used end time empties the box (user 2026-12-04): the next Start must not carry it to the next day
    this.all.config = { ...(this.all.config || {}), endTime: null };
    this._saveAll(); this._rev++;
    this.deps.onChanged?.();
  }
  async shutdown() { await Promise.all([...this.children.values()].map(c => c.shutdown())); }
  // every target ever run is reset, also one no longer chosen: picked again later it must not bring
  // its old count back
  resetCount() {
    if (this.isRunning()) throw new Error('Stop it first.');
    const ids = [...new Set([...(this.all.config?.targetIds || []), ...Object.keys(this.all.byTarget || {})])].filter(t => t && t !== '_');
    const was = ids.reduce((n, tid) => n + (this.all.byTarget[tid]?.made || 0), 0);
    for (const tid of ids) this._child(tid).resetCount();
    this._rev++;
    this.deps.activity?.add({ level: 'info', taskName: 'Kart Fabrikası', code: 'cf.reset', params: { made: was }, message: `Kart Fabrikası reset · the count starts at 0 (${was} were made)` });
    this.deps.onChanged?.();
    return this.snapshot();
  }
}

module.exports.CardFactoryMulti = CardFactoryMulti;
