const { GameSocket } = require('./game-socket.cjs');
const { eachWithSocket } = require('./wide.cjs');

// Our main accounts meet our own weak accounts in PVP and Go-up (user 2026-12-16: "asıl hesaplar
// mümkün olduğunca pvp ve go-upta win alsın"). Both are queues: an account enters with find…, the
// game pairs two accounts waiting in the same bracket (PVP: MMR, Go-up: league) and the match
// starts. When ~1146 of our accounts queued at once they met each other at random (Go-up 2026-12-15:
// 1137 of 1146 matches ours vs ours, main vs main too).
//
// Now, for each match of a MAIN account (every role but Dummy, Harcayıcı and Müşteri) a partner
// enters the queue first and the main right after it, one pair at a time (a lock), so the game
// pairs the two. Partner order (user): a Dummy, then a Harcayıcı that is in no alliance; within
// each the closest one (PVP: MMR, Go-up: the same league first). The main's match is checked:
// against the partner = "ours". The two do not meet within pairWaitMs (bracket too far): the
// partner leaves the queue and the next kind is tried; no partner fits → the main plays as before
// (it stays in the queue). A partner the game paired with somebody else plays that match.
//
// A partner outside the run (PVP runs on its own accounts, Dummies run Auto Play) gets its Auto
// Play paused while it is a partner and resumed at the end. Partners inside the run are held back
// (they play their own matches after the mains are done), only the ones that may be needed.
const PAIR_WAIT_MS = 12000;
// A main waits at most this long for its turn (one pair at a time); then it plays without a
// partner (2026-12-26: 508 mains waited in one line behind every pairing, the main account sat on
// "searching" for minutes)
const LOCK_WAIT_MS = 10000;
const POLL_MS = 1000;
const TRIES = 3;
const PARTNER_REST_MS = 6 * 60 * 1000;  // a partner that got a match of its own: busy this long
const RESERVE_PER_MAIN = 2;
const READ_SOCKETS = 16;
const MAIN_ROLES_OUT = new Set(['dummy', 'spender', 'customer']);

function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(t); reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

class PairPlay {
  // kind: 'pvp' | 'goup'. ops: { find(sim, userId), cancel(sim, userId), state(sim, userId) →
  // { status: 'waiting' | 'started' | null, opponent: userId | null } }. rating(ids, signal) →
  // Map id → { r: number (MMR / league level), left: attempts | null }.
  constructor({ kind, store, sessions, createSocket, roleOf, pauseAccounts = null, log = () => {}, ops, rating, now = () => Date.now(), timing = {} }) {
    Object.assign(this, { kind, store, sessions, createSocket, roleOf, pauseAccounts, log, ops, rating, now });
    this.timing = { pairWaitMs: PAIR_WAIT_MS, pollMs: POLL_MS, restMs: PARTNER_REST_MS, lockWaitMs: LOCK_WAIT_MS, ...timing };
    this.partners = new Map();   // id → { id, userId, sim, left, busyUntil, kind: 'dummy' | 'spender', r, inRun }
    this.mains = new Set();
    this.tooFar = new Map();     // main → smallest gap that did not meet
    this.lock = Promise.resolve();
    this.resumes = [];
    this.stats = { ours: 0, other: 0, none: 0 };
    this.mainsLeft = new Set();
    this.mainsDone = new Promise(r => { this._mainsDone = r; });
    this.held = new Set();
  }
  // a held partner waits for this before its own matches (the mains done, or the run's end)
  isHeld(id) { return this.held.has(id); }
  // one held partner starts its own matches (time is short before the session ends): the mains
  // no longer pick it
  releaseOne(id) {
    this.held.delete(id);
    const p = this.partners.get(id);
    if (p) p.held = false;
  }
  mainDone(id) {
    if (!this.mainsLeft.delete(id) || this.mainsLeft.size) return;
    this.release();
  }

  enabled() { return this.store.getSettings?.()?.pairOwnAccounts !== false; }
  _role(id) { try { return this.roleOf?.(id) || 'side'; } catch { return 'side'; } }
  _userId(id) { return this.store.getAccountProfile?.()?.accounts?.[id]?.userId || null; }
  _noAlliance(id) {
    const list = this.store.getDailyRoutine?.()?.accounts?.[id]?.tasks?.list;
    return Array.isArray(list) && list.length > 0 && !list.some(t => t.alliance);
  }
  isMain(id) { return this.mains.has(id); }

  // → { mains: Set, reserved: Set } for the run; nothing when pairing is off or no partner exists
  async prepare(runIds, signal) {
    const empty = { mains: new Set(), reserved: new Set() };
    if (!this.enabled()) return empty;
    const run = new Set(runIds);
    const all = (this.store.getAccounts?.() || []).filter(a => !a.signupPending && this._userId(a.id));
    const mains = runIds.filter(id => !MAIN_ROLES_OUT.has(this._role(id)));
    const cands = all.filter(a => {
      const role = this._role(a.id);
      return role === 'dummy' || (role === 'spender' && this._noAlliance(a.id));
    }).map(a => a.id);
    if (!mains.length || !cands.length) return empty;
    const ratings = await this.rating([...new Set([...mains, ...cands])], signal);
    this.ratings = ratings;
    for (const id of cands) {
      const x = ratings.get(id);
      if (!x || x.left === 0) continue;
      this.partners.set(id, { id, userId: this._userId(id), sim: null, left: x.left ?? null, busyUntil: 0, kind: this._role(id) === 'dummy' ? 'dummy' : 'spender', r: x.r, inRun: run.has(id), held: false });
    }
    for (const id of mains) if (ratings.get(id)) this.mains.add(id);
    if (!this.mains.size) { this.release(); return empty; }
    this.mainsLeft = new Set(this.mains);
    // partners inside the run that may be needed are held back until the mains are done
    const reserved = new Set();
    for (const m of this.mains) {
      const picks = this._ordered(m, { planning: true }).filter(p => p.inRun && !reserved.has(p.id)).slice(0, RESERVE_PER_MAIN);
      for (const p of picks) { reserved.add(p.id); p.held = true; }
    }
    this.held = new Set(reserved);
    // never held for ever (a main that never starts): at most holdMaxMs
    const t = setTimeout(() => this.release(), this.timing.holdMaxMs ?? 90 * 60 * 1000); t.unref?.();
    this.log('info', 'pair.plan', { mains: this.mains.size, partners: this.partners.size, reserved: reserved.size }, `Own-account pairing · ${this.mains.size} main account(s) · ${this.partners.size} possible partner(s)`);
    return { mains: new Set(this.mains), reserved };
  }

  // partners of one main in the user's order: Dummies, then Harcayıcı without alliance; closest first
  _ordered(mainId, { planning = false } = {}) {
    const r = this.ratings?.get(mainId)?.r;
    if (r == null) return [];
    const far = this.tooFar.get(mainId);
    const gap = p => Math.abs((p.r ?? 1e9) - r);
    const ok = p => (p.left == null || p.left > 0) && p.busyUntil <= this.now() && !p.inUse && (planning || !p.inRun || p.held) && (far == null || gap(p) < far.gap || p.kind !== far.kind);
    // Go-up: the same league only, then one league lower
    const fits = p => this.kind !== 'goup' || p.r === r || p.r === r - 1;
    const list = [...this.partners.values()].filter(p => ok(p) && fits(p));
    const score = p => (this.kind === 'goup' ? (p.r === r ? 0 : 1) * 1e6 : 0) + (p.kind === 'dummy' ? 0 : 1) * 1e5 + gap(p);
    return list.sort((a, b) => score(a) - score(b));
  }

  async _ready(p, signal) {
    if (!p.inRun && !p.paused && this.pauseAccounts) {
      p.paused = true;
      const resume = await this.pauseAccounts([p.id]).catch(() => null);
      if (resume) this.resumes.push(resume);
    }
    if (p.sim?.socket?.connected !== false && p.sim) return p;
    const account = this.store.getAccounts().find(a => a.id === p.id);
    const session = await this.sessions.get(account, { owner: `${this.kind}-pair` });
    p.userId = session.userId;
    p.sim = await GameSocket.open({ createSocket: this.createSocket, path: '/simulation-socket/', cookie: session.cookieHeader, userId: session.userId, signal });
    return p;
  }

  // Before a main account enters the queue: a partner enters first. → handle | null. One pair at a
  // time: the lock is held until after() (or released here when no partner went in).
  async before(mainId, signal) {
    if (!this.mains.has(mainId)) return null;
    // no free partner right now (all busy / resting): no waiting in the line, the main plays at once
    if (!this._ordered(mainId).length) { this.stats.skipped = (this.stats.skipped || 0) + 1; return null; }
    let release;
    const mine = new Promise(r => { release = r; });
    const prev = this.lock;
    this.lock = prev.then(() => mine);
    // its turn, but not for ever: after lockWaitMs it plays without a partner
    let timer = null;
    const turn = await Promise.race([prev.then(() => true), new Promise(r => { timer = setTimeout(() => r(false), this.timing.lockWaitMs); })]);
    clearTimeout(timer);
    if (!turn) { release(); this.stats.skipped = (this.stats.skipped || 0) + 1; return null; }
    if (signal?.aborted) { release(); throw Object.assign(new Error('Aborted'), { name: 'AbortError' }); }
    try {
      for (let tries = 0; tries < TRIES; tries++) {
        const p = this._ordered(mainId)[0];
        if (!p) break;
        p.inUse = mainId;
        try {
          await this._ready(p, signal);
          const st = await this.ops.state(p.sim, p.userId).catch(() => null);
          if (st?.status) { p.busyUntil = this.now() + this.timing.restMs; p.inUse = null; continue; }
          const r = await this.ops.find(p.sim, p.userId);
          if (!r?.success) {
            const msg = String(r?.error || r?.message || '');
            if (/attempt|limit|no more|remaining/i.test(msg)) p.left = 0; else p.busyUntil = this.now() + 60000;
            p.inUse = null;
            continue;
          }
          if (p.left != null) p.left--;
          await sleep(300, signal);
          const after = await this.ops.state(p.sim, p.userId).catch(() => null);
          if (after?.status === 'started') { p.busyUntil = this.now() + this.timing.restMs; p.inUse = null; this.log('info', 'pair.partnerTaken', { partner: p.id }, 'The partner was paired with someone else'); continue; }
          return { mainId, p, gap: Math.abs((p.r ?? 0) - (this.ratings.get(mainId)?.r ?? 0)), release };
        } catch (error) {
          p.inUse = null;
          if (error?.name === 'AbortError') throw error;
          p.busyUntil = this.now() + 60000;
        }
      }
    } catch (error) { release(); throw error; }
    release();
    return null;
  }

  // After the main entered the queue: did it meet the partner? → 'ours' | 'other' | 'none'
  async after(handle, mainSim, mainUserId, signal) {
    if (!handle) return null;
    const { p, mainId, release } = handle;
    try {
      const until = this.now() + this.timing.pairWaitMs;
      while (this.now() < until) {
        await sleep(this.timing.pollMs, signal);
        const st = await this.ops.state(mainSim, mainUserId).catch(() => null);
        if (st?.status !== 'started') continue;
        if (st.opponent && st.opponent === p.userId) {
          p.busyUntil = this.now() + this.timing.restMs;
          this.stats.ours++;
          return 'ours';
        }
        // somebody else came first: the partner leaves the queue (or plays what it got)
        await this._leave(p);
        this.stats.other++;
        return 'other';
      }
      // not met in time: the brackets are too far apart; this kind/gap is not tried again for this main
      await this._leave(p);
      const far = this.tooFar.get(mainId);
      if (!far || handle.gap < far.gap || far.kind !== p.kind) this.tooFar.set(mainId, { gap: handle.gap, kind: p.kind });
      this.stats.none++;
      return 'none';
    } finally {
      p.inUse = null;
      release();
    }
  }

  async _leave(p) {
    const st = await this.ops.state(p.sim, p.userId).catch(() => null);
    if (st?.status === 'started') { p.busyUntil = this.now() + this.timing.restMs; return; }
    await this.ops.cancel(p.sim, p.userId).catch(() => null);
    // a cancelled search may or may not give the attempt back: read it again next time
    if (p.left != null) p.left = null;
  }

  // the partners held back for this run can play their own matches now
  release() {
    for (const p of this.partners.values()) p.held = false;
    this.held.clear();
    this._mainsDone?.();
  }
  // the main's own find failed after the partner went in: the partner leaves the queue
  async abandon(handle) {
    if (!handle) return;
    try { await this._leave(handle.p); } catch {} finally { handle.p.inUse = null; handle.release(); }
  }

  async finish() {
    this.release();
    for (const p of this.partners.values()) { try { p.sim?.close(); } catch {} p.sim = null; }
    for (const r of this.resumes.splice(0)) await r().catch(() => {});
    if (this.mains.size) this.log('info', 'pair.summary', { skipped: 0, ...this.stats }, `Own-account pairing · ${this.stats.ours} match(es) against our own accounts · ${this.stats.other} against others · ${this.stats.none} not met · ${this.stats.skipped || 0} without a partner (none free or the line too long)`);
  }
}

// MMR and attempts of many accounts, read without signing in (PVP)
async function pvpRatings(ids, { store, createSocket, signal }) {
  const prof = store.getAccountProfile?.()?.accounts || {};
  const out = new Map();
  await eachWithSocket(ids.filter(id => prof[id]?.userId), () => GameSocket.open({ createSocket, signal }), async (gs, id) => {
    const b = await gs.call('getUserBasicInfo', { userId: prof[id].userId }, 'userBasicInfo', { timeoutMs: 12000, signal }).catch(() => null);
    if (!b) return;
    const left = Number(b.PVParenaAttempts);
    out.set(id, { r: Number(b.mmr) || 0, left: Number.isFinite(left) ? left : null });
  }, { limit: READ_SOCKETS });
  return out;
}

// League level of each account from the Go-up run in progress or the last one (Go-up's data is
// read only over a signed-in socket)
function goupRatings(ids, { store, live = null }) {
  const out = new Map();
  const last = new Map((store.getGoUpReport?.()?.rows || []).map(r => [r.accountId, r]));
  for (const id of ids) {
    const row = live?.[id] || last.get(id);
    const level = row?.tier?.level;
    if (Number.isFinite(level)) out.set(id, { r: level, left: null });
  }
  return out;
}

module.exports = { PairPlay, pvpRatings, goupRatings, MAIN_ROLES_OUT };
