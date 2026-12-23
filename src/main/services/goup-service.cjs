const { GameSocket } = require('./game-socket.cjs');
const { handleInjury, InjuredError } = require('./injury-guard.cjs');
const { WIDE, eachAtOnce, eachStaggered, AckPool } = require('./wide.cjs');
const { isNetError } = require('./game-health.cjs');
const { PairPlay, goupRatings } = require('./pair-play.cjs');
const oppOf = (m, userId) => { if (!m) return null; const h = m.host?.id || m.host?.userId || m.host; const o = m.opponent?.id || m.opponent?.userId || m.opponent; return h === userId ? (o || null) : (h || null); };

// Go-up over the game's sockets (read from the game client 2026-10-23):
//   /socket/            getGoUpData {userId} (ack) -> {success, data: {goUpValue (this season),
//                       goUpPoints (total), currentTier {name, stage, level}, attemptsUsed,
//                       attemptsRemaining, maxAttempts, isEventActive, eventTimeInfo, eventDateRange}}
//   /simulation-socket/ findGoUpMatch {userId} (ack) -> {success, matchId, server} or {error}
//                       — the account joins the queue ("waiting") until an opponent is found
//   /simulation-socket/ getGoUpMatches {userId} (ack) -> {matches[], tierCounts, userMatch}
//                       userMatch: {match_id, status: 'waiting' | 'started', ...} or null
//   /simulation-socket/ cancelGoUpSearch {userId} (ack) — leaves the queue
// Reads need no login; finding uses the account's cookie (no `register`). 2 attempts a
// day, reset ~19:10 TR. The event is always on except 1–2 days at the 2-month season
// reset. No shop purchases.
const SIM_PATH = '/simulation-socket/';
const POLL_MS = 3000;
const PLAY_POLL_MS = 10000;               // a started match (~5 min) is looked at less often
const APPEAR_GRACE_MS = 30000;
const QUEUE_HOLD_MS = 15 * 60 * 1000;   // a stopped account keeps its queue place this long at most
const MATCH_MAX_MS = 20 * 60 * 1000;      // once started, a match never takes longer
// in the queue without an opponent this long: the search is cancelled and the account ends with an
// error (it used to wait forever, and Toplu Başlat showed Go-up "running" long after the others ended)
const QUEUE_MAX_MS = 30 * 60 * 1000;
const MAX_FIND_FAILURES = 3;
// Reads the game does not answer (2026-12-04 17:08–17:19, Toplu Başlat on 1145 accounts: 2509
// "no reply" restarts, 244 accounts ended their Go-up for good with attempts left). The reads
// before the queue (points, "already in a match") go over a few shared sockets with a bounded
// number in flight (AckPool), the queue / match reads over the account's own socket first.
//   - In the queue or in a match an unanswered read only means "not known yet": the account keeps
//     its socket (closing it drops the queue place and the attempt is lost) and asks again.
//   - Before the queue an unanswered read restarts the account after a growing pause
//     (RESTART_MS doubling up to MAX_RESTART_MS), MAX_RESTARTS times. Past that the account waits
//     for the end of the run and is tried once more then; only that last try writes gu.failed.
const READ_TIMEOUT_MS = 10000;
const READ_TRIES = 3;
const READ_RETRY_MS = 1000;
const RESTART_MS = 15000;
const MAX_RESTART_MS = 2 * 60 * 1000;
const MAX_RESTARTS = 6;
const POOL_SOCKETS = 8;
const POOL_PER_SOCKET = 10;
const isNoReply = error => /no reply/i.test(String(error?.message || ''));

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

function pointsOf(data) {
  if (!data) return null;
  const num = v => (Number.isFinite(Number(v)) ? Number(v) : null);
  return {
    season: num(data.goUpValue),
    total: num(data.goUpPoints),
    tier: data.currentTier ? { name: data.currentTier.name || data.currentTier.stage || '', level: num(data.currentTier.level) } : null,
    left: num(data.attemptsRemaining),
    max: num(data.maxAttempts),
    active: data.isEventActive === true,
    eventInfo: data.eventTimeInfo || '',
    eventRange: data.eventDateRange || ''
  };
}

class GoUpService {
  constructor({ store, activity, sessions, onChanged, createSocket, gameHealth = null, now = () => Date.now(), timing = {}, roleOf = null, pauseAccounts = null, pairTiming = {} }) {
    Object.assign(this, { store, activity, sessions, createSocket, gameHealth, now, roleOf, pauseAccounts, pairTiming });
    this.onChanged = onChanged || (() => {});
    this.timing = {
      pollMs: POLL_MS, playPollMs: timing.pollMs ?? PLAY_POLL_MS, appearGraceMs: APPEAR_GRACE_MS, matchMaxMs: MATCH_MAX_MS,
      queueMaxMs: QUEUE_MAX_MS, readTimeoutMs: READ_TIMEOUT_MS, readRetryMs: READ_RETRY_MS, restartMs: RESTART_MS, maxRestartMs: MAX_RESTART_MS, maxRestarts: MAX_RESTARTS,
      ...timing
    };
    this.run = null;
    this.controller = null;
    this.points = {};         // accountId -> pointsOf(...) + readAt
    this.event = null;        // { active, info, range, checkedAt }
    this.pools = null;        // { main, sim } shared anonymous read sockets
  }

  snapshot() {
    return {
      running: Boolean(this.controller),
      run: this.run ? JSON.parse(JSON.stringify(this.run)) : null,
      points: { ...this.points },
      event: this.event,
      lastReport: this.store.getGoUpReport?.() || null
    };
  }

  _name(id) { return this.store.getAccounts().find(a => a.id === id)?.name || id; }
  _userId(id) { return this.store.getAccountProfile?.()?.accounts?.[id]?.userId || null; }
  _log(id, level, code, params, message) {
    this.activity.add({ level, accountId: id || null, accountName: id ? this._name(id) : '', taskName: 'Go-up', code, params, message });
  }
  _row(id, patch) { Object.assign(this.run.accounts[id], patch); this.onChanged(); }

  stop() { this.controller?.abort(); }

  // A few shared anonymous sockets per path (not one for every account, not one for all of them)
  _pool(kind) {
    this.pools ||= {};
    return (this.pools[kind] ||= new AckPool(
      () => GameSocket.open({ createSocket: this.createSocket, ...(kind === 'sim' ? { path: SIM_PATH } : {}) }),
      { sockets: POOL_SOCKETS, perSocket: POOL_PER_SOCKET }
    ));
  }
  _closeAnon() {
    for (const p of Object.values(this.pools || {})) { try { p.close(); } catch {} }
    this.pools = null;
  }

  // A read: first on the account's own socket (when it has one), then on the shared pool; an
  // unanswered read throws only after READ_TRIES. Only the socket that did not answer is replaced.
  async _readAck(kind, event, payload, signal, own = null) {
    let last = null;
    for (let i = 0; i < READ_TRIES; i++) {
      const useOwn = i === 0 && own?.socket?.connected;
      try {
        const opts = { signal, timeoutMs: this.timing.readTimeoutMs };
        return useOwn ? await own.ack(event, payload, opts) : await this._pool(kind).ack(event, payload, opts);
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        last = error;
        if (i < READ_TRIES - 1) await sleep(this.timing.readRetryMs * (i + 1), signal);
      }
    }
    throw last;
  }

  async _read(id, userId, signal) {
    const r = await this._readAck('main', 'getGoUpData', { userId }, signal);
    const p = r?.success ? pointsOf(r.data) : null;
    if (p) {
      this.points[id] = { ...p, readAt: new Date(this.now()).toISOString() };
      this.event = { active: p.active, info: p.eventInfo, range: p.eventRange, checkedAt: this.points[id].readAt };
    }
    return p;
  }
  // Keeps a stopped account's socket (and so its queue place) until its match starts or leaves.
  _holdQueue(sim, userId) {
    const until = this.now() + QUEUE_HOLD_MS;
    (async () => {
      try {
        while (this.now() < until) {
          await new Promise(r => setTimeout(r, this.timing.pollMs));
          const m = await sim.ack('getGoUpMatches', { userId }, { timeoutMs: 10000 }).then(r => r?.userMatch || null).catch(() => undefined);
          if (m === null || m?.status === 'started') break;
        }
      } finally { try { sim.close(); } catch {} }
    })();
  }

  async _userMatch(userId, signal, own = null) {
    return (await this._readAck('sim', 'getGoUpMatches', { userId }, signal, own))?.userMatch || null;
  }
  // the match, null when none, undefined when the game did not answer (not known yet)
  async _userMatchMaybe(userId, signal, own) {
    try { return await this._userMatch(userId, signal, own); } catch (error) {
      if (error?.name === 'AbortError' || !(isNoReply(error) || isNetError(error))) throw error;
      return undefined;
    }
  }
  async _activeMatch(userId, signal, own = null) {
    return (await this._readAck('sim', 'getUserActiveMatch', { userId }, signal, own))?.match || null;
  }

  // Points, league and attempts of every account (no login). Used by the page.
  async status(accountIds) {
    const ids = accountIds || this.store.getAccounts().map(a => a.id);
    try {
      await eachAtOnce(ids, async id => { const userId = this._userId(id); if (userId) await this._read(id, userId).catch(() => null); });
    } finally {
      if (!this.controller) this._closeAnon();
      this.onChanged();
    }
    return this.snapshot();
  }

  // Plays Go-up on every account until its daily attempts are used. mode 'parallel'
  // starts all accounts at once; 'staggered' waits gapSec between account starts.
  // `feed` (Toplu Başlat): more accounts may come while it runs (addAccounts); `onAccountDone(id)`
  // is told when an account's run is over
  async runAndWait(accountIds, { signal, source = 'manual', mode = 'parallel', gapSec = 0, feed = null, onAccountDone = null } = {}) {
    if (this.controller) throw new Error('Go-up is already running.');
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    this.controller = controller;
    const ids = accountIds.filter(id => this.store.getAccounts().some(a => a.id === id));
    const gap = feed ? 0 : (mode === 'staggered' ? Math.max(0, Number(gapSec) || 0) : 0);
    this.run = { startedAt: new Date(this.now()).toISOString(), source, mode: gap ? 'staggered' : 'parallel', gapSec: gap, accounts: {} };
    this._initRow = (id, i = 0) => {
      this.run.accounts[id] = { accountId: id, name: this._name(id), status: 'queued', played: 0, lastDiff: null, attemptsLeft: null, startAt: gap ? new Date(this.now() + i * gap * 1000).toISOString() : null, queuedAt: null, matchStartedAt: null, seasonStart: null, totalStart: null, season: null, total: null, tier: null, reason: null, own: 0 };
    };
    ids.forEach((id, i) => this._initRow(id, i));
    this._feed = feed;
    this._log(null, 'info', 'gu.start', { count: ids.length, mode: this.run.mode, gap }, `Go-up started · ${ids.length} account(s)${gap ? ` · ${gap} s apart` : ''}`);
    this.onChanged();
    // an account the game kept silent on is tried once more at the end of the run; until then
    // it is not handed on (Toplu Başlat: its next system waits for it, no two modes at once)
    const later = [];
    const settle = id => { if (this.run.accounts[id]?.retryLater) later.push(id); else { this.pair?.mainDone(id); onAccountDone?.(id); } };
    // our main accounts meet our Dummies / Harcayıcı without alliance of their league (pair-play.cjs)
    this.pair = new PairPlay({
      kind: 'goup', store: this.store, sessions: this.sessions, createSocket: this.createSocket, roleOf: this.roleOf, pauseAccounts: this.pauseAccounts, now: this.now,
      timing: { pairWaitMs: 20000, ...this.pairTiming },
      log: (level, code, params, message) => this._log(null, level, code, params, message),
      rating: async list => goupRatings(list, { store: this.store }),
      ops: {
        find: (sim, userId) => sim.ack('findGoUpMatch', { userId }, { timeoutMs: 20000 }),
        cancel: (sim, userId) => sim.ack('cancelGoUpSearch', { userId }, { timeoutMs: 10000 }),
        state: async (sim, userId) => { const m = (await sim.ack('getGoUpMatches', { userId }, { timeoutMs: 10000 }))?.userMatch || null; return { status: m?.status || null, opponent: oppOf(m, userId) }; }
      }
    });
    try {
      await this.pair.prepare(ids, controller.signal).catch(error => { if (error?.name === 'AbortError') throw error; });
      // at most WIDE (200) accounts STARTING at once: the next 200 start as soon as these have
      // their first match, not when their whole run is over (user 2026-11-25 → 11-27)
      // (one after another with a gap keeps its own timing: every account waits i × gap from the start)
      this._started = new Map();
      if (gap) await Promise.all(ids.map((id, i) => this._account(id, controller.signal, i * gap * 1000).finally(() => settle(id))));
      else await eachStaggered(feed || ids, (id, _i, started) => { this._started.set(id, started); return this._account(id, controller.signal, 0).finally(() => settle(id)); }, WIDE);
      if (later.length && !controller.signal.aborted) {
        await eachStaggered(later, (id, _i, started) => {
          this._started.set(id, started);
          this._row(id, { retryLater: false, final: true });
          return this._account(id, controller.signal, 0).finally(() => onAccountDone?.(id));
        }, WIDE);
      } else later.forEach(id => onAccountDone?.(id));
    } finally {
      signal?.removeEventListener('abort', onAbort);
      await this.pair?.finish().catch(() => {});
      this.pair = null;
      const report = this._report(controller.signal.aborted);
      this.store.saveGoUpReport?.(report);
      this.controller = null;
      this.run = null;
      this._feed = null;
      this._closeAnon();
      this.onChanged();
    }
    if (signal?.aborted) throw abortError();
    return this.snapshot();
  }

  // Toplu Başlat: accounts that finished the system before come into the running run
  addAccounts(accountIds) {
    if (!this.run || !this._feed || this._feed.closed) return false;
    const fresh = accountIds.filter(id => !this.run.accounts[id] && this.store.getAccounts().some(a => a.id === id));
    fresh.forEach(id => this._initRow(id));
    this._feed.push(fresh);
    this.onChanged();
    return true;
  }

  _report(stopped) {
    const final = ['done', 'inactive', 'error', 'noAttempts'];
    const rows = Object.values(this.run.accounts).map(({ retryLater, final: _f, ...r }) => ({ ...r, status: final.includes(r.status) ? r.status : (stopped ? 'stopped' : r.status) }));
    const report = { startedAt: this.run.startedAt, finishedAt: new Date(this.now()).toISOString(), source: this.run.source, rows };
    for (const r of rows) {
      const ok = r.status === 'done' || r.status === 'noAttempts';
      const gain = r.season != null && r.seasonStart != null ? r.season - r.seasonStart : null;
      this._log(r.accountId, ok ? 'success' : 'warning', ok ? 'gu.resultDone' : 'gu.resultCut',
        { played: r.played, season: r.season ?? '?', total: r.total ?? '?', gain: gain == null ? '?' : (gain >= 0 ? `+${gain}` : String(gain)), reason: r.reason || r.status },
        ok ? `Go-up finished · ${r.played} match(es) · season ${r.season ?? '?'} · total ${r.total ?? '?'}` : `Go-up interrupted (${r.reason || r.status}) · ${r.played} match(es)`);
    }
    const played = rows.reduce((n, r) => n + r.played, 0);
    const done = rows.filter(r => r.status === 'done' || r.status === 'noAttempts').length;
    this._log(null, done === rows.length ? 'success' : 'warning', 'gu.summary', { done, total: rows.length, played }, `Go-up result · ${done}/${rows.length} account(s) finished · ${played} match(es)`);
    return report;
  }

  _applyPoints(id, p) {
    if (!p) return;
    const row = this.run.accounts[id];
    this._row(id, {
      season: p.season, total: p.total, tier: p.tier, attemptsLeft: p.left,
      seasonStart: row.seasonStart ?? p.season, totalStart: row.totalStart ?? p.total
    });
  }

  // `own`: the account's signed-in sim socket when it has one (reads there, not on the pool)
  async _waitOtherMatch(id, userId, signal, own = null) {
    const until = this.now() + this.timing.matchMaxMs;
    let logged = false;
    while (await this._activeMatch(userId, signal, own)) {
      if (!logged) { this._log(id, 'info', 'gu.waitMatch', {}, 'Already in a match · Go-up waits for it to end'); logged = true; }
      if (this.now() > until) throw new Error('The match did not end in time.');
      this._row(id, { status: 'otherMatch' });
      await sleep(this.timing.playPollMs, signal);
    }
  }

  // Queue (waiting) → started → gone. The queue may take long: no time limit there, the Stop
  // button leaves the queue. A read the game does not answer is "not known yet": asked again on
  // the same socket (the queue place stays), for at most matchMaxMs without any answer.
  async _followMatch(id, userId, n, sim, signal) {
    const appearUntil = this.now() + this.timing.appearGraceMs;
    const queueUntil = this.now() + this.timing.queueMaxMs;
    let lastAnswer = this.now();
    let seen = false;
    let started = false;
    let until = Infinity;
    for (;;) {
      const m = await this._userMatchMaybe(userId, signal, sim);
      if (m === undefined) {
        if (this.now() - lastAnswer > this.timing.matchMaxMs) throw new Error('No reply to getGoUpMatches.');
        await sleep(started ? this.timing.playPollMs : this.timing.pollMs, signal);
        continue;
      }
      lastAnswer = this.now();
      if (!m) {
        if (seen || this.now() >= appearUntil) return started;
        await sleep(this.timing.pollMs, signal);
        continue;
      }
      seen = true;
      if (m.status === 'started' && !started) {
        started = true;
        until = this.now() + this.timing.matchMaxMs;
        this._row(id, { status: 'playing', played: n, matchStartedAt: new Date(this.now()).toISOString(), opponent: (m.host === userId ? m.opponentName : m.hostName) || null });
        this._log(id, 'info', 'gu.matchStarted', { n, opponent: this.run.accounts[id].opponent || '?' }, `Go-up match ${n} started`);
        this._started?.get(id)?.();
      }
      if (this.now() > until) throw new Error('The match did not end in time.');
      if (!started && this.now() > queueUntil) {
        await sim.ack('cancelGoUpSearch', { userId }, { signal, timeoutMs: 10000 }).catch(error => { if (error?.name === 'AbortError') throw error; });
        throw new Error('No opponent was found in time.');
      }
      await sleep(started ? this.timing.playPollMs : this.timing.pollMs, signal);
    }
  }

  async _account(id, signal, delayMs = 0, restarts = 0) {
    const account = this.store.getAccounts().find(a => a.id === id);
    let sim = null;
    let userId = this._userId(id);
    let retry = false;
    let again = false;
    let pauseMs = 0;
    try {
      if (delayMs > 0) { this._row(id, { status: 'waitingStart' }); await sleep(delayMs, signal); }
      // a partner held back for the main accounts plays its own matches after them
      if (this.pair?.isHeld(id)) {
        this._row(id, { status: 'pairHold' });
        await Promise.race([this.pair.mainsDone, new Promise((_, reject) => signal.addEventListener('abort', () => reject(abortError()), { once: true }))]);
      }
      if (this.gameHealth?.isDown()) { this._row(id, { status: 'waitingGame' }); await this.gameHealth.waitUp(signal); }
      if (!userId) { this._row(id, { status: 'login' }); userId = (await this.sessions.get(account, { owner: 'goup' })).userId; }
      let p = await this._read(id, userId, signal);
      this._applyPoints(id, p);
      if (p && !p.active) throw new InactiveError();
      await this._waitOtherMatch(id, userId, signal);
      let failures = 0;
      while (p == null || p.left == null || p.left > 0) {
        if (!sim) {
          this._row(id, { status: 'login' });
          const session = await this.sessions.get(account, { owner: 'goup' });
          userId = session.userId;
          sim = await GameSocket.open({ createSocket: this.createSocket, path: SIM_PATH, cookie: session.cookieHeader, userId, signal });
        }
        this._row(id, { status: 'finding', queuedAt: null, matchStartedAt: null });
        // a main account: one of our weak accounts of its league enters the queue just before it
        const pair = await this.pair?.before(id, signal);
        const r = await sim.ack('findGoUpMatch', { userId }, { signal, timeoutMs: 20000 }).catch(async error => { await this.pair?.abandon(pair); throw error; });
        if (pair && !r?.success) await this.pair.abandon(pair);
        else if (pair) { const met = await this.pair.after(pair, sim, userId, signal); if (met === 'ours') this._row(id, { own: (this.run.accounts[id].own || 0) + 1 }); }
        if (!r?.success) {
          const msg = String(r?.error || r?.message || 'refused');
          if (/attempt|limit|no more|remaining/i.test(msg)) break;
          if (/inactive|not active|event/i.test(msg)) throw new InactiveError(msg);
          const inj = await handleInjury(id, msg, 'Go-up', signal);
          if (inj === false) throw new InjuredError(msg);
          if (inj === true) continue;
          failures++;
          this._log(id, 'warning', 'gu.findFailed', { error: msg, n: failures }, `Find Go-up match refused: ${msg}`);
          if (failures >= MAX_FIND_FAILURES) throw new Error(msg);
          // usually "already in a match" (the last one is still being closed): read on its own socket
          await this._waitOtherMatch(id, userId, signal, sim);
          await sleep(this.timing.pollMs, signal);
          continue;
        }
        failures = 0;
        const n = this.run.accounts[id].played + 1;
        this._row(id, { status: 'searching', queuedAt: new Date(this.now()).toISOString() });
        this._log(id, 'info', 'gu.queued', { n }, `Go-up match ${n} · in the queue, waiting for an opponent`);
        const started = await this._followMatch(id, userId, n, sim, signal);
        if (!started) this._row(id, { played: n });
        const before = this.run.accounts[id].season;
        // the match is over: the points read may wait for a busy game (no queue place to lose)
        p = await this._read(id, userId, signal).catch(error => { if (error?.name === 'AbortError' || !isNoReply(error)) throw error; return null; });
        this._applyPoints(id, p);
        const diff = p?.season != null && before != null ? p.season - before : null;
        if (diff != null) this._row(id, { lastDiff: diff });
        this._log(id, 'success', 'gu.matchDone', { n, diff: diff == null ? '?' : (diff >= 0 ? `+${diff}` : String(diff)), season: p?.season ?? '?', total: p?.total ?? '?', left: p?.left ?? '?' },
          `Go-up match ${n} finished · season ${p?.season ?? '?'} · total ${p?.total ?? '?'} · ${p?.left ?? '?'} attempt(s) left`);
        if (p && !p.active) throw new InactiveError();
        // the points were not read: ask again before the next find (the attempts left decide it)
        if (!p) p = await this._read(id, userId, signal);
        this._applyPoints(id, p);
      }
      const played = this.run.accounts[id].played;
      this._row(id, { status: played ? 'done' : 'noAttempts', attemptsLeft: 0, queuedAt: null });
    } catch (error) {
      if (error?.name === 'AbortError') {
        // The attempt is spent when the account enters the queue: leaving the queue (or closing the
        // socket, which drops it) on a stop lost it with no match — 61 of 71 stopped accounts on
        // 2026-12-03 had 2 attempts used and 1 match. A queued account now stays in the queue on
        // its own open socket until its match starts (it plays then), at most QUEUE_HOLD_MS.
        const wasQueued = ['searching', 'finding'].includes(this.run.accounts[id].status);
        this._row(id, { status: 'stopped', reason: 'stopped' });
        if (wasQueued && sim && userId) { this._holdQueue(sim, userId); sim = null; }
        return;
      }
      if (error instanceof InactiveError) {
        this._row(id, { status: 'inactive', reason: 'inactive' });
        this._log(id, 'warning', 'gu.inactive', { info: this.event?.info || '' }, `Go-up is not active right now (${this.event?.info || 'season break'}) · stopped`);
        return;
      }
      if (this.gameHealth && isNetError(error)) {
        this.gameHealth.reportDown('Go-up', error);
        this._row(id, { status: 'waitingGame' });
        retry = true;
        return;
      }
      // the game did not answer even after the retries: not the end of this account's Go-up — it
      // goes on after a growing pause (waits for a running match first, the played count is kept);
      // past the restarts it is tried once more at the end of the run
      const max = this.timing.maxRestarts;
      if (isNoReply(error) && restarts < max) {
        pauseMs = Math.min(this.timing.maxRestartMs, this.timing.restartMs * 2 ** restarts);
        this._row(id, { status: 'waitingGame', reason: null });
        this._log(id, 'warning', 'gu.noReply', { error: error.message, s: Math.round(pauseMs / 1000), n: restarts + 1, max },
          `The game did not answer (${error.message}) · Go-up goes on in ${Math.round(pauseMs / 1000)} s (${restarts + 1}/${max})`);
        again = true;
        return;
      }
      if (isNoReply(error) && !this.run.accounts[id].final) {
        this._row(id, { status: 'waitingGame', reason: null, retryLater: true });
        return;
      }
      if (/auth|session|login|logged in/i.test(error.message)) this.sessions.invalidate?.(id);
      this._row(id, { status: 'error', reason: error.message });
      this._log(id, 'error', 'gu.failed', { error: error.message }, `Go-up stopped: ${error.message}`);
    } finally {
      try { sim?.close(); } catch {}
      if (retry) {
        try { await this.gameHealth.waitUp(signal); } catch { this._row(id, { status: 'stopped', reason: 'stopped' }); return; }
        return this._account(id, signal, 0, restarts);
      }
      if (again) {
        try { await sleep(pauseMs, signal); } catch { this._row(id, { status: 'stopped', reason: 'stopped' }); return; }
        return this._account(id, signal, 0, restarts + 1);
      }
    }
  }
}

module.exports = { GoUpService, pointsOf };
