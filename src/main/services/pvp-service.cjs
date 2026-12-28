const { GameSocket } = require('./game-socket.cjs');
const { handleInjury, InjuredError } = require('./injury-guard.cjs');
const { WIDE, eachAtOnce, eachWithSocket, eachStaggered } = require('./wide.cjs');
const { isNetError } = require('./game-health.cjs');
const { PairPlay, pvpRatings } = require('./pair-play.cjs');
const oppOf = (m, userId) => { if (!m) return null; const h = m.host?.id || m.host?.userId || m.host; const o = m.opponent?.id || m.opponent?.userId || m.opponent; return h === userId ? (o || null) : (h || null); };

// PVP Arena over the game's sockets (captured 2026-10-22):
//   /socket/            getPvpArenaStatus {}          -> pvpArenaStatus {success, isActive, nextSession: null | 'morning' | 'evening'}
//                       (closed: the page shows a disabled ARENA INACTIVE button instead of FIND PVP MATCH)
//   /socket/            getUserBasicInfo {userId}     -> userBasicInfo {PVParenaAttempts (left today), mmr, ...}
//   /simulation-socket/ findPvpMatch {userId}  (ack)  -> {success, matchId, server}   (the button turns into WATCH MATCH)
//   /simulation-socket/ getUserPVPMatch {userId} (ack) -> {success, match | null}       (null = back to FIND PVP MATCH)
//   /simulation-socket/ getUserActiveMatch {userId} (ack) -> any running match (PK, Friendly, PVP)
// Reads need no login; finding a match uses the account's cookie (no `register`, so
// an open game tab stays signed in). 10 attempts a day, reset at 19:10 TR. The arena
// opens twice a day (17:00 / 05:00 TR) but may be opened by hand, so there is no
// time gate: the arena status decides.
const SIM_PATH = '/simulation-socket/';
const POLL_MS = 3000;
const APPEAR_GRACE_MS = 30000;           // a found match shows up in getUserPVPMatch within this
const MATCH_MAX_MS = 15 * 60 * 1000;     // a match lasts ~4 min; never wait forever
const MAX_FIND_FAILURES = 3;
const ARENA_WAIT_MS = 3 * 60 * 60 * 1000; // the daily PVP waits this long for a closed arena
const ARENA_POLL_MS = 60 * 1000;          // besides the game's open/close broadcast
// 2026-12-03: with 1146 accounts (141 before 11-30) every account read the arena state before
// each find and its attempts after each match on ONE /socket/ connection, where the game answers
// one request at a time (~0.26 s each): ~2300 queued reads per round, ~150 s of waiting before
// AND after every match, so a 4.5-minute match took ~10 minutes and accounts played 5-6 of their
// 10 matches in the hour. Now the arena state is shared (the game's push + one read at most
// every ARENA_TTL_MS), attempts are read at the start and counted down locally (one check at 0),
// those reads go over READ_SOCKETS connections, and the end of a match is watched on the
// account's own simulation socket, polled only after MATCH_MIN_MS (matches last 260-310 s).
const ARENA_TTL_MS = 20 * 1000;
const READ_SOCKETS = 16; // 2026-12-28: ~1.8 requests a second per connection (game-socket pace)
const MATCH_MIN_MS = 240 * 1000;
const REGISTER_WAIT_MS = 2000;            // a fresh sim socket's first find may beat its register

// The PVP day starts at 19:10 TR (16:10 UTC), when the attempts come back.
function pvpDay(now) { return new Date(now - (16 * 60 + 10) * 60000).toISOString().slice(0, 10); }

function abortError() { const e = new Error('Aborted'); e.name = 'AbortError'; return e; }
function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(abortError()); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

class InactiveError extends Error {}
const isNoReply = error => /no reply/i.test(String(error?.message || ''));
// "No reply to …": the game (or the route) did not answer for a while. The account is not stopped:
// it goes on after a growing pause (the running match is waited for, the played count is kept).
const RESTART_MS = 15000;
const MAX_RESTART_MS = 2 * 60 * 1000;
const MAX_RESTARTS = 8;
// a partner held for the main accounts starts its own matches when only this much time per match
// (+ the margin) is left before the arena closes (06:00 / 18:00 TR), even if the mains still play
const PARTNER_MATCH_MS = 5 * 60 * 1000;
const PARTNER_MARGIN_MS = 4 * 60 * 1000;
// end of the PVP session running at `ms` (TR = UTC+3: 05:00-06:00, 17:00-18:00) or null
function sessionEnd(ms) {
  const tr = new Date(ms + 3 * 3600 * 1000);
  const h = tr.getUTCHours();
  if (h !== 5 && h !== 17) return null;
  return Date.UTC(tr.getUTCFullYear(), tr.getUTCMonth(), tr.getUTCDate(), h + 1) - 3 * 3600 * 1000;
}

class PvpService {
  constructor({ store, activity, sessions, onChanged, createSocket, gameHealth = null, now = () => Date.now(), timing = {}, roleOf = null, pauseAccounts = null, pairTiming = {} }) {
    this.store = store;
    this.roleOf = roleOf;
    this.pauseAccounts = pauseAccounts;
    this.pairTiming = pairTiming;
    this.gameHealth = gameHealth;
    this.activity = activity;
    this.sessions = sessions;
    this.onChanged = onChanged || (() => {});
    this.createSocket = createSocket;
    this.now = now;
    this.timing = { pollMs: POLL_MS, appearGraceMs: APPEAR_GRACE_MS, matchMaxMs: MATCH_MAX_MS, arenaWaitMs: ARENA_WAIT_MS, arenaPollMs: ARENA_POLL_MS, arenaTtlMs: ARENA_TTL_MS, matchMinMs: MATCH_MIN_MS, registerWaitMs: REGISTER_WAIT_MS, restartMs: RESTART_MS, maxRestartMs: MAX_RESTART_MS, maxRestarts: MAX_RESTARTS, partnerMatchMs: PARTNER_MATCH_MS, partnerMarginMs: PARTNER_MARGIN_MS, sessionEnd, ...timing };
    this.readers = [];      // a few anonymous /socket/ connections for attempt reads
    this.readerNext = 0;
    this.arena = null;      // shared arena state: { active, at } (+ the read in flight)
    this.arenaReading = null;
    this.run = null;        // live run: { startedAt, accounts: { id: row } }
    this.controller = null;
  }

  snapshot() {
    return { running: Boolean(this.controller), waitingArena: Boolean(this.waitingArena), run: this.run ? JSON.parse(JSON.stringify(this.run)) : null, lastReport: this.store.getPvpReport?.() || null, status: this.lastStatus || null };
  }

  _name(id) { return this.store.getAccounts().find(a => a.id === id)?.name || id; }
  _userId(id) { return this.store.getAccountProfile?.()?.accounts?.[id]?.userId || null; }
  _log(id, level, code, params, message) {
    this.activity.add({ level, accountId: id || null, accountName: id ? this._name(id) : '', taskName: 'PVP', code, params, message });
  }
  _row(id, patch) { Object.assign(this.run.accounts[id], patch); this.onChanged(); }

  stop() { this.controller?.abort(); }

  // For the PVP page: is the arena open and how many attempts each account has left
  // (read without logging in).
  async status(accountIds) {
    const out = { checkedAt: new Date(this.now()).toISOString(), active: null, attempts: {}, mmr: {}, today: {} };
    const open = () => GameSocket.open({ createSocket: this.createSocket });
    const arena = (async () => {
      const anon = await open();
      try {
        const st = await anon.call('getPvpArenaStatus', {}, 'pvpArenaStatus', { timeoutMs: 10000 }).catch(() => null);
        out.active = st ? st.isActive === true : null;
        out.nextSession = st?.nextSession || null; // 'morning' (05:00 TR) / 'evening' (17:00 TR) while closed
      } finally { anon.close(); }
    })();
    // every account at once, a socket per lane (call() answers one at a time per socket)
    await eachWithSocket((accountIds || []).filter(id => this._userId(id)), open, async (anon, id) => {
      const r = await anon.call('getUserBasicInfo', { userId: this._userId(id) }, 'userBasicInfo', { timeoutMs: 10000 }).catch(() => null);
      const n = Number(r?.PVParenaAttempts);
      if (Number.isFinite(n)) out.attempts[id] = n;
      const mmr = Number(r?.mmr);
      if (Number.isFinite(mmr)) out.mmr[id] = mmr;
    });
    await arena.catch(() => {});
    // PVP points (mmr) and today's gain: the first reading of the PVP day (19:10 TR, like the
    // attempts) is kept as the day's start
    const day = pvpDay(this.now());
    const settings = this.store.getSettings?.() || {};
    const book = settings.pvpPointsDay?.day === day ? settings.pvpPointsDay : { day, start: {} };
    let added = false;
    for (const [id, mmr] of Object.entries(out.mmr)) { if (book.start[id] == null) { book.start[id] = mmr; added = true; } out.today[id] = mmr - book.start[id]; }
    if (added || settings.pvpPointsDay?.day !== day) this.store.saveSettings?.({ ...(this.store.getSettings?.() || {}), pvpPointsDay: book });
    this.lastStatus = out;
    this.onChanged();
    return out;
  }

  // Plays PVP on every account until its attempts are used up. Accounts run side by
  // side; one account stopping (arena closed, error) never stops the others.
  // more accounts for the running run (user 2026-12-25): new ones and ones whose part is over
  addAccounts(accountIds) {
    if (!this.run || !this._feed || this._feed.closed) return false;
    const res = this._feed.add(accountIds.filter(id => this.store.getAccounts().some(a => a.id === id)), id => this._initRow(id));
    this.onChanged();
    return res;
  }

  async runAndWait(accountIds, { signal, source = 'manual', onAccountDone = null, feed = null } = {}) {
    if (this.controller) throw new Error('PVP is already running.');
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    this.controller = controller;
    const ids = accountIds.filter(id => this.store.getAccounts().some(a => a.id === id));
    this.run = { startedAt: new Date(this.now()).toISOString(), source, accounts: {} };
    this._initRow = id => { this.run.accounts[id] = { accountId: id, name: this._name(id), status: 'queued', played: 0, attemptsStart: null, attemptsLeft: null, reason: null, message: '', own: 0 }; };
    for (const id of ids) this._initRow(id);
    this._feed = feed;
    this._log(null, 'info', 'pvp.start', { count: ids.length }, `PVP started · ${ids.length} account(s)`);
    this.onChanged();
    // our main accounts meet our Dummies / Harcayıcı without alliance (pair-play.cjs)
    this.pair = new PairPlay({
      kind: 'pvp', store: this.store, sessions: this.sessions, createSocket: this.createSocket, roleOf: this.roleOf, pauseAccounts: this.pauseAccounts, now: this.now, timing: this.pairTiming,
      log: (level, code, params, message) => this._log(null, level, code, params, message),
      rating: (list, signal) => pvpRatings(list, { store: this.store, createSocket: this.createSocket, signal }),
      ops: {
        find: (sim, userId) => sim.ack('findPvpMatch', { userId }, { timeoutMs: 20000 }),
        cancel: (sim, userId) => sim.ack('cancelPvpSearch', { userId }, { timeoutMs: 10000 }),
        state: async (sim, userId) => { const m = (await sim.ack('getUserPVPMatch', { userId }, { timeoutMs: 10000 }))?.match || null; return { status: m?.status || null, opponent: oppOf(m, userId) }; }
      }
    });
    try {
      await this.pair.prepare(ids, controller.signal).catch(error => { if (error?.name === 'AbortError') throw error; });
      // at most WIDE (200) accounts STARTING at once: the next 200 start as soon as these have
      // their first match, not when their whole run is over (user 2026-11-25 → 11-27)
      this._started = new Map();
      await eachStaggered(feed || ids, (id, _i, started) => { this._started.set(id, started); return this._account(id, controller.signal).finally(() => { this.pair?.mainDone(id); onAccountDone?.(id); }); }, WIDE);
    } finally {
      signal?.removeEventListener('abort', onAbort);
      await this.pair?.finish().catch(() => {});
      this.pair = null;
      const report = this._report(controller.signal.aborted);
      this.store.savePvpReport?.(report);
      this._closeShared();
      this._feed = null;
      this.controller = null;
      this.run = null;
      this.onChanged();
    }
    if (signal?.aborted) throw abortError();
    return this.snapshot();
  }

  _report(stopped) {
    const rows = Object.values(this.run.accounts).map(r => ({ ...r, status: r.status === 'done' || r.status === 'inactive' || r.status === 'error' ? r.status : (stopped ? 'stopped' : r.status) }));
    const report = { startedAt: this.run.startedAt, finishedAt: new Date(this.now()).toISOString(), source: this.run.source, rows };
    const done = rows.filter(r => r.status === 'done');
    const played = rows.reduce((n, r) => n + r.played, 0);
    // One line per account, then the total: the "result screen" in the logs.
    for (const r of rows) {
      const code = r.status === 'done' ? 'pvp.resultDone' : 'pvp.resultCut';
      this._log(r.accountId, r.status === 'done' ? 'success' : 'warning', code, { played: r.played, reason: r.reason || r.status, left: r.attemptsLeft ?? '?' },
        r.status === 'done' ? `PVP finished · ${r.played} match(es)` : `PVP interrupted (${r.reason || r.status}) · ${r.played} match(es) · ${r.attemptsLeft ?? '?'} attempt(s) left`);
    }
    this._log(null, done.length === rows.length ? 'success' : 'warning', 'pvp.summary', { done: done.length, total: rows.length, played },
      `PVP result · ${done.length}/${rows.length} account(s) finished · ${played} match(es) played`);
    return report;
  }

  async _anon(signal) {
    if (this.anon?.socket?.connected) return this.anon;
    this.anon = await GameSocket.open({ createSocket: this.createSocket, signal });
    // the game's open / close broadcast keeps the shared arena state fresh without reads
    this.anon.socket.on('pvpArenaStatusChanged', data => { if (data && typeof data.isActive === 'boolean') this.arena = { active: data.isActive, at: this.now() }; });
    return this.anon;
  }
  // Attempt reads go round-robin over a few connections (each answers one request at a time).
  async _reader(signal) {
    const i = this.readerNext++ % READ_SOCKETS;
    const slot = this.readers[i];
    if (slot && !(slot.gs && slot.gs.socket?.connected === false)) return slot.gs || slot.opening;
    const entry = { gs: null, opening: null };
    entry.opening = GameSocket.open({ createSocket: this.createSocket, signal }).then(gs => (entry.gs = gs), error => { if (this.readers[i] === entry) this.readers[i] = null; throw error; });
    this.readers[i] = entry;
    try { slot?.gs?.close(); } catch {}
    return entry.opening;
  }
  _closeShared() {
    try { this.anon?.close(); } catch {}
    try { this.anonSim?.close(); } catch {}
    for (const r of this.readers) { try { r?.gs?.close(); } catch {} }
    this.anon = null; this.anonSim = null; this.readers = []; this.arena = null; this.arenaReading = null;
  }
  async _anonSim(signal) {
    if (this.anonSim?.socket?.connected) return this.anonSim;
    this.anonSim = await GameSocket.open({ createSocket: this.createSocket, path: SIM_PATH, signal });
    return this.anonSim;
  }
  // Before the daily PVP stops Auto Play: when the arena is closed, wait until the game
  // broadcasts that it opened ("pvpArenaStatusChanged" on /socket/, heard without
  // signing in) or a once-a-minute check sees it open. Throws after arenaWaitMs.
  async waitForArena(signal) {
    if (await this._arenaActive(signal, { fresh: true }).catch(error => { if (error?.name === 'AbortError') throw error; return false; })) return true;
    this._log(null, 'info', 'pvp.waitArena', {}, 'PVP arena is closed · PVP starts as soon as it opens (Auto Play keeps running until then)');
    this.waitingArena = true;
    this.onChanged();
    const anon = await this._anon(signal);
    try {
      await new Promise((resolve, reject) => {
        const until = this.now() + this.timing.arenaWaitMs;
        const onPush = data => { if (data?.isActive) finish(); };
        const onAbort = () => finish(abortError());
        const poll = setInterval(async () => {
          if (this.now() > until) return finish(new Error('The PVP arena did not open in time.'));
          if (await this._arenaActive(signal, { fresh: true }).catch(() => false)) finish();
        }, this.timing.arenaPollMs);
        function finish(error) {
          clearInterval(poll);
          anon.socket.off('pvpArenaStatusChanged', onPush);
          signal?.removeEventListener('abort', onAbort);
          error ? reject(error) : resolve();
        }
        anon.socket.on('pvpArenaStatusChanged', onPush);
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    } finally {
      this.waitingArena = false;
      this.onChanged();
    }
    this._log(null, 'success', 'pvp.arenaOpened', {}, 'PVP arena opened · starting PVP');
    return true;
  }

  // Shared by every account: the cached state (pushed by the game or read in the last
  // arenaTtlMs), else ONE read that all waiting accounts share. `fresh` skips the cache
  // (after a refused find). A failed read falls back to the last known state.
  async _arenaActive(signal, { fresh = false } = {}) {
    if (signal?.aborted) throw abortError();
    if (!fresh && this.arena && this.now() - this.arena.at < this.timing.arenaTtlMs) return this.arena.active;
    if (!this.arenaReading) {
      this.arenaReading = (async () => {
        try {
          const r = await (await this._anon()).call('getPvpArenaStatus', {}, 'pvpArenaStatus', { timeoutMs: 10000 });
          this.arena = { active: r?.isActive === true, at: this.now() };
          return this.arena.active;
        } catch (error) {
          if (this.arena) return this.arena.active;
          throw error;
        } finally { this.arenaReading = null; }
      })();
    }
    const reading = this.arenaReading;
    if (!signal) return reading;
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(abortError());
      signal.addEventListener('abort', onAbort, { once: true });
      reading.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
    });
  }
  async _attempts(userId, signal) {
    const r = await (await this._reader(signal)).call('getUserBasicInfo', { userId }, 'userBasicInfo', { signal, timeoutMs: 10000 });
    const n = Number(r?.PVParenaAttempts);
    return Number.isFinite(n) ? n : null;
  }
  async _activeMatch(userId, signal) {
    return (await (await this._anonSim(signal)).ack('getUserActiveMatch', { userId }, { signal, timeoutMs: 10000 }))?.match || null;
  }
  // `sim` = the account's own simulation socket (spreads the polling over the accounts'
  // connections instead of one shared socket)
  async _pvpMatch(userId, signal, sim = null) {
    return (await (sim || await this._anonSim(signal)).ack('getUserPVPMatch', { userId }, { signal, timeoutMs: 10000 }))?.match || null;
  }

  // Waits while the account plays any match (PVP or another one, e.g. Auto Play's PK).
  async _waitIdle(id, userId, signal, read = () => this._activeMatch(userId, signal)) {
    const until = this.now() + this.timing.matchMaxMs;
    let match = await read();
    while (match) {
      if (this.now() > until) throw new Error('The match did not end in time.');
      const message = match.type === 'PVPARENA' ? 'pvp' : 'otherMatch';
      const row = this.run.accounts[id];
      if (row.status !== 'playing' || row.message !== message) this._row(id, { status: 'playing', message });
      await sleep(this.timing.pollMs, signal);
      match = await read();
    }
  }

  // a held partner: waits for the mains, but starts its own matches when only its matches' time
  // is left before the session closes (2026-12-22..25: 51 partners a morning hit 06:00 unplayed)
  async _holdPartner(id, signal) {
    this._row(id, { status: 'pairHold' });
    let timer = null;
    let onAbort = null;
    const userId = this._userId(id);
    const left = userId ? await this._attempts(userId, signal).catch(error => { if (error?.name === 'AbortError') throw error; return null; }) : null;
    const end = this.timing.sessionEnd?.(this.now());
    const byTime = new Promise(resolve => {
      if (!end) return;
      const need = Math.max(1, left ?? 3) * this.timing.partnerMatchMs + this.timing.partnerMarginMs;
      timer = setTimeout(resolve, Math.max(0, end - need - this.now()));
      timer.unref?.();
    });
    try {
      await Promise.race([this.pair.mainsDone, byTime, new Promise((_, reject) => { onAbort = () => reject(abortError()); signal.addEventListener('abort', onAbort, { once: true }); })]);
    } finally {
      clearTimeout(timer);
      if (onAbort) signal.removeEventListener('abort', onAbort);
    }
    if (this.pair?.isHeld(id)) this.pair.releaseOne(id);
  }

  async _account(id, signal, restarts = 0) {
    const account = this.store.getAccounts().find(a => a.id === id);
    let sim = null;
    let retry = false;
    let again = false;
    let pauseMs = 0;
    try {
      // a partner held back for the main accounts plays its own matches after them
      if (this.pair?.isHeld(id)) await this._holdPartner(id, signal);
      if (this.gameHealth?.isDown()) { this._row(id, { status: 'waitingGame' }); await this.gameHealth.waitUp(signal); }
      let userId = this._userId(id);
      if (!userId) { this._row(id, { status: 'login' }); userId = (await this.sessions.get(account, { owner: 'pvp' })).userId; }
      let left = await this._attempts(userId, signal);
      this._row(id, { attemptsStart: this.run.accounts[id].attemptsStart ?? left, attemptsLeft: left, reason: null });
      // Already in a match when the task starts: wait for it, then try.
      if (await this._activeMatch(userId, signal)) {
        this._log(id, 'info', 'pvp.waitMatch', {}, 'Already in a match · waiting for it to end');
        await this._waitIdle(id, userId, signal);
        left = await this._attempts(userId, signal);
        this._row(id, { attemptsLeft: left });
      }
      let failures = 0;
      let reRegistered = false;
      while (left == null || left > 0) {
        if (!(await this._arenaActive(signal))) throw new InactiveError();
        if (!sim) {
          this._row(id, { status: 'login', message: '' });
          const session = await this.sessions.get(account, { owner: 'pvp' });
          userId = session.userId;
          sim = await GameSocket.open({ createSocket: this.createSocket, path: SIM_PATH, cookie: session.cookieHeader, signal });
        }
        this._row(id, { status: 'finding', message: '' });
        // a main account: one of our weak accounts enters the queue just before it
        const pair = await this.pair?.before(id, signal);
        if (pair) this._row(id, { message: 'pairing' });
        const r = await sim.ack('findPvpMatch', { userId }, { signal, timeoutMs: 20000 }).catch(async error => { await this.pair?.abandon(pair); throw error; });
        if (pair && !r?.success) await this.pair.abandon(pair);
        else if (pair) { const met = await this.pair.after(pair, sim, userId, signal); if (met === 'ours') this._row(id, { own: (this.run.accounts[id].own || 0) + 1 }); }
        if (!r?.success) {
          const msg = String(r?.message || r?.error || 'refused');
          if (/attempt|limit|no more|remaining/i.test(msg)) { left = 0; break; }
          // a fresh socket's first find can arrive before the game took its register: send it
          // again and retry once (not counted)
          if (/not logged in/i.test(msg) && !reRegistered) {
            reRegistered = true;
            try { sim.socket.emit('register', { userId }); } catch {}
            await sleep(this.timing.registerWaitMs, signal);
            continue;
          }
          if (!(await this._arenaActive(signal, { fresh: true }))) throw new InactiveError();
          const inj = await handleInjury(id, msg, 'PVP', signal);
          if (inj === false) throw new InjuredError(msg);
          if (inj === true) continue;
          failures++;
          this._log(id, 'warning', 'pvp.findFailed', { error: msg, n: failures }, `Find PVP Match refused: ${msg}`);
          if (failures >= MAX_FIND_FAILURES) throw new Error(msg);
          // Usually "already in a match": wait until it ends, then try again.
          await this._waitIdle(id, userId, signal);
          await sleep(this.timing.pollMs, signal);
          continue;
        }
        failures = 0;
        const n = this.run.accounts[id].played + 1;
        this._row(id, { status: 'playing', played: n, message: 'pvp' });
        this._log(id, 'info', 'pvp.matchStarted', { n, left: left == null ? '?' : left - 1 }, `PVP match ${n} started`);
        this._started?.get(id)?.();
        // The match shows up shortly after the find; then wait for it to end (the
        // button is FIND PVP MATCH again).
        // Polled on the account's own sim socket; once the match is seen nothing is read
        // until it can be over (matchMinMs after the find).
        const foundAt = this.now();
        const appearUntil = foundAt + this.timing.appearGraceMs;
        const read = () => this._pvpMatch(userId, signal, sim);
        let seen = await read();
        while (!seen && this.now() < appearUntil) { await sleep(this.timing.pollMs, signal); seen = await read(); }
        if (seen) {
          const settle = foundAt + this.timing.matchMinMs - this.now();
          if (settle > 0) await sleep(settle, signal);
          await this._waitIdle(id, userId, signal, read);
        }
        // counted down here; the game is asked again only when the count reaches 0
        left = left == null ? await this._attempts(userId, signal) : left - 1;
        if (left != null && left <= 0) {
          const check = await this._attempts(userId, signal).catch(error => { if (error?.name === 'AbortError') throw error; return null; });
          left = check != null && check > 0 ? check : 0;
        }
        this._row(id, { attemptsLeft: left });
        this._log(id, 'success', 'pvp.matchDone', { n, left: left ?? '?' }, `PVP match ${n} finished · ${left ?? '?'} attempt(s) left`);
      }
      this._row(id, { status: 'done', attemptsLeft: 0, message: '' });
    } catch (error) {
      if (error?.name === 'AbortError') { this._row(id, { status: 'stopped', reason: 'stopped' }); return; }
      if (error instanceof InactiveError) {
        this._row(id, { status: 'inactive', reason: 'inactive' });
        this._log(id, 'error', 'pvp.inactive', {}, 'PVP task stopped because PVP is not active right now');
        return;
      }
      if (this.gameHealth && isNetError(error)) {
        this.gameHealth.reportDown('PVP', error);
        this._row(id, { status: 'waitingGame', message: '' });
        this._closeShared();
        retry = true;
        return;
      }
      // "No reply to getUserPVPMatch" (2026-12-25 05:39: 180 accounts stopped at once): goes on
      // after a growing pause where it was
      const max = this.timing.maxRestarts;
      if (isNoReply(error) && restarts < max) {
        pauseMs = Math.min(this.timing.maxRestartMs, this.timing.restartMs * 2 ** restarts);
        this._row(id, { status: 'waitingGame', reason: null, message: '' });
        this._log(id, 'warning', 'pvp.noReply', { error: error.message, s: Math.round(pauseMs / 1000), n: restarts + 1, max },
          `The game did not answer (${error.message}) · PVP goes on in ${Math.round(pauseMs / 1000)} s (${restarts + 1}/${max})`);
        this._closeShared();
        again = true;
        return;
      }
      if (/auth|session|login/i.test(error.message)) this.sessions.invalidate?.(id);
      this._row(id, { status: 'error', reason: error.message });
      this._log(id, 'error', 'pvp.failed', { error: error.message }, `PVP stopped: ${error.message}`);
    } finally {
      try { sim?.close(); } catch {}
      if (retry) {
        try { await this.gameHealth.waitUp(signal); } catch { this._row(id, { status: 'stopped', reason: 'stopped' }); return; }
        return this._account(id, signal, restarts);
      }
      if (again) {
        try { await sleep(pauseMs, signal); } catch { this._row(id, { status: 'stopped', reason: 'stopped' }); return; }
        return this._account(id, signal, restarts + 1);
      }
      if (!Object.values(this.run?.accounts || {}).some(r => !['done', 'inactive', 'error', 'stopped'].includes(r.status))) this._closeShared();
    }
  }
}

module.exports = { PvpService };
