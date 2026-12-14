const { io } = require('./sio.cjs');
const { httpLogin } = require('./http-login.cjs');
const { handleInjury, waitInjuryClear, injuryBlocked } = require('./injury-guard.cjs');
const { batchFor, normalizeReason } = require('./batch-summary.cjs');

function abortError() {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, Math.max(0, ms));
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const STOP_WAIT_MS = 10000; // a Stop waits this long for the task to end, then counts it as stopped

class TaskEngine {
  constructor({ store, credentials, registry, browserService, activity, onChanged, beforeRun = null, beforeRunNextAt = null, gameHealth = null, capWait = null, laneOf = null, pkGate = null, sessions = null }) {
    // PK places (pk-gate.cjs, 2026-12-14): Quick Play waits for a place and counts its daily matches
    this.pkGate = pkGate;
    this.sessions = sessions;
    // accountId → its Quick Play search queue ('main' unless told otherwise; see _matchTurn)
    this.laneOf = laneOf || (() => 'main');
    this.matchChains = new Map();
    this.store = store;
    // Optional `({ accountId, attempt, signal }) => Promise<boolean>`: a task over the salary cap
    // may wait (true = try again) instead of stopping (Auto Trade making room, 2026-11-13).
    this.capWait = capWait;
    this.userStops = new Map();   // accountId -> when the user last stopped it (see startAccount)
    this.gameHealth = gameHealth; // shared "is the game reachable?" (game-health.cjs)
    // Optional `async ({ account, taskId, signal }) => {}` run before a task's loop
    // (the daily routine) and again at `beforeRunNextAt(accountId)` while it runs.
    // Only an abort stops the task; other errors are ignored.
    this.beforeRun = beforeRun;
    this.beforeRunNextAt = beforeRunNextAt;
    this.gates = new Map(); // accountId -> promise of a running routine
    this.credentials = credentials;
    this.registry = registry;
    this.browserService = browserService;
    this.activity = activity;
    this.failBatches = new Map(); // taskName -> BatchSummary: the per-account refusals / stops of a wave (user 2026-12-03)
    this.onChanged = onChanged;
    this.workers = new Map();
    // a stop that must stay visible on the account's row after the task ended (user 2026-11-21:
    // an injured starter stops Auto Play with an error instead of a silent wait). Cleared on the next start.
    this.stops = new Map();
    this.prepared = new Map();
    // One Quick Play search at a time across the user's accounts: two of them searching
    // together were paired with each other (user 2026-10-30).
    this.matchChain = Promise.resolve();
  }

  // Runs `fn` alone: the next account's search starts only after this one is matched.
  // One account's search at a time. A stopped account leaves the line at once instead of waiting for
  // its turn (user 2026-11-12: "stop all" stopped the last 50-60 accounts one by one), and a turn
  // that comes after its stop is skipped.
  // `lane`: accounts of one lane search one at a time (they are never paired with each other); the
  // lanes run side by side. `null`: no queue at all, the account searches whenever it is ready (user
  // 2026-11-25: Dummy accounts search together and may meet each other or any other account; the
  // others keep 'main' — one queue for 1141 accounts meant a match every ~37 minutes).
  _matchTurn(fn, signal = null, lane = 'main') {
    const go = () => { if (signal?.aborted) throw abortError(); return fn(); };
    if (lane == null) return Promise.resolve().then(go);
    const chain = lane === 'main' ? this.matchChain : (this.matchChains.get(lane) || Promise.resolve());
    const run = chain.then(go, go);
    if (lane === 'main') this.matchChain = run.catch(() => {}); else this.matchChains.set(lane, run.catch(() => {}));
    if (!signal) return run;
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(abortError());
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
      run.then(v => { signal.removeEventListener('abort', onAbort); resolve(v); }, e => { signal.removeEventListener('abort', onAbort); reject(e); });
    });
  }

  states() {
    const result = {};
    for (const [accountId, worker] of this.workers) {
      result[accountId] = {
        status: worker.status,
        taskId: worker.taskId,
        taskName: worker.taskName,
        mode: worker.mode || '',
        message: worker.message || '',
        messageCode: worker.messageCode || null,
        messageParams: worker.messageParams || null,
        phase: worker.phase || null,
        startedAt: worker.startedAt || null,
        lastActionAt: worker.lastActionAt || null,
        nextActionAt: worker.nextActionAt || null,
        opponent: worker.opponent || null,
        opponentOwn: Boolean(worker.opponentOwn)
      };
    }
    for (const [accountId, stop] of this.stops || []) if (!result[accountId]) result[accountId] = { ...stop };
    for (const [accountId, prepared] of this.prepared) {
      if (!result[accountId]) {
        result[accountId] = {
          status: 'preparing',
          taskId: prepared.taskId,
          taskName: prepared.taskName,
          mode: prepared.mode === 'socket' ? '' : (prepared.mode || ''),   // the normal (socket) way needs no label
          message: prepared.message || 'Prepared',
          startedAt: null,
          lastActionAt: null,
          nextActionAt: prepared.activateAt || null
        };
      }
    }
    return result;
  }

  accountById(id) {
    const account = this.store.getAccounts().find(a => a.id === id);
    if (!account) throw new Error('Account not found.');
    return account;
  }

  // A per-account warning / error of a task is not an Activity line of its own: it is counted and
  // summarized in ONE line per wave ("142 failed (A, B) · Reason: injured starter"), user 2026-12-03.
  _fail(taskName, accountName, message) {
    let batch = this.failBatches.get(taskName);
    if (!batch) {
      batch = batchFor(this.activity, taskName, { failOnly: true, normalize: normalizeReason });
      this.failBatches.set(taskName, batch);
    }
    batch.fail(accountName, message);
    this.activity.tally?.('ap.failed', accountName);
  }

  flushBatches() { for (const batch of this.failBatches.values()) batch.flush(); }

  buildRuntime(account, manifest, worker, signal) {
    // `{ quiet: true }`: only the account's status line (no Activity entry); `{ tally: code }`:
    // counted for the Daily Summary, no entry (user 2026-11-27: fewer routine log lines)
    const log = (level, message, { quiet = false, tally = null, code = null, params = null } = {}) => {
      worker.message = String(message);
      if (tally) this.activity.tally?.(tally, account.name);
      // a line of its own (e.g. the game's IP limit refusal, 2026-12-14), not in the wave summary
      if (code) { this.activity.add({ level, accountId: account.id, accountName: account.name, taskId: manifest.id, taskName: manifest.name, code, params: params || {}, message: String(message) }); this.onChanged?.(); return; }
      // info / success steps: the account's live status only; warnings / errors: counted + one summary line
      if (!quiet && !tally && (level === 'warning' || level === 'error')) this._fail(manifest.name, account.name, message);
      this.onChanged?.();
    };

    const alert = (alertType, message) => {
      worker.message = String(message);
      this._fail(manifest.name, account.name, message);
      // the page's alert windows (injured starter, salary cap) read this entry; it is not listed or archived
      this.activity.add({
        alertOnly: true,
        level: 'error',
        accountId: account.id,
        accountName: account.name,
        taskId: manifest.id,
        taskName: manifest.name,
        message,
        alertType
      });
      this.onChanged?.();
    };

    return {
      account: {
        id: account.id,
        name: account.name,
        login: account.login,
        visibleBrowser: Boolean(account.visibleBrowser)
      },
      manifest,
      signal,
      browser: this.browserService,
      // a wait no hold stops (the plugin looks at pk.busy() itself)
      pause: ms => sleep(ms, signal),
      sleep: async (ms) => {
        await sleep(ms, signal);
        // a routine / Group Match help holding the account: waited for, but a Stop ends the wait
        for (let gate; (gate = this.gates.get(account.id));) {
          await Promise.race([gate, new Promise((_, reject) => { if (signal.aborted) reject(abortError()); else signal.addEventListener('abort', () => reject(abortError()), { once: true }); })]);
          if (signal.aborted) throw abortError();
        }
      },
      now: () => Date.now(),
      log,
      alert,
      setState: (patch = {}) => {
        Object.assign(worker, patch);
        this.onChanged?.();
      },
      credentials: () => ({
        login: account.login,
        password: this.credentials.decryptSecret(account.passwordEncrypted)
      }),
      socket: {
        create: (url, options) => io(url, options)
      },
      // sign in over HTTP (no Chromium); the plugin falls back to the browser if it fails
      // through the shared sessions (user 2026-12-14: Auto Play signed in on its own every time, a
      // Cloudflare token each, also at every PK turn, while 1147 sessions were saved); `fresh`:
      // the game said "not logged in" — the kept session is dropped and a new one taken
      httpLogin: async ({ fresh = false } = {}) => {
        if (!this.sessions) return httpLogin(account.login, this.credentials.decryptSecret(account.passwordEncrypted), { signal });
        if (fresh) this.sessions.invalidate(account.id);
        return this.sessions.get(account, { owner: 'autoplay', signal });
      },
      // Quick Play: one account's search at a time (see _matchTurn) and the user ids of
      // all accounts, to see when the opponent is one of them.
      matchTurn: fn => this._matchTurn(fn, signal, this.laneOf(account.id)),
      // over the salary cap: wait for Auto Trade to make room (true) or give up (false)
      capWait: attempt => (this.capWait ? this.capWait({ accountId: account.id, attempt, signal }) : Promise.resolve(false)),
      // an injured starter blocks every match (2026-11-18): the shared guard swaps / heals and
      // the plugin waits instead of retrying every few seconds
      injury: {
        report: message => handleInjury(account.id, message, 'Auto Play'),
        blocked: () => injuryBlocked(account.id),
        waitClear: () => waitInjuryClear(account.id, signal)
      },
      ownUserIds: () => this._ownUserIds(),
      pk: this.pkGate && manifest.id === 'task1-quick-play' ? {
        acquire: (o = {}) => this.pkGate.acquire(account.id, { signal, ...o }),
        release: () => this.pkGate.release(account.id),
        away: on => this.pkGate.setAway(account.id, on),
        // the daily routine (or a Group Match help) holds the account: no Quick Play meanwhile
        busy: () => this.gates.has(account.id),
        played: () => this.pkGate.addPlayed(account.id)
      } : null,
      // Plugins wait here while the game is unreachable instead of retrying on their own.
      gameHealth: this.gameHealth ? {
        isDown: () => this.gameHealth.isDown(),
        reportDown: error => this.gameHealth.reportDown(`Auto Play · ${account.name}`, error),
        waitUp: () => this.gameHealth.waitUp(signal)
      } : null
    };
  }

  // our accounts' user ids, rebuilt only when the profile object changes (1146 accounts: it was
  // rebuilt for every match update of every account, 2026-12-03 profile)
  _ownUserIds() {
    const prof = this.store.getAccountProfile?.();
    if (this._ownIdsMemo?.prof === prof) return this._ownIdsMemo.ids;
    const ids = new Set(Object.values(prof?.accounts || {}).map(a => a?.userId).filter(Boolean));
    this._ownIdsMemo = { prof, ids };
    return ids;
  }

  async prepareAccount(accountId, taskId, { visibleBrowser, forceFresh = false, activateAt = null, config = null } = {}) {
    await this.stopAccount(accountId, { reason: 'Preparing a scheduled task', quiet: true });
    await this.disposePrepared(accountId);

    const account = this.accountById(accountId);
    const { plugin, manifest } = this.registry.load(taskId);
    const controller = new AbortController();
    const worker = {
      accountId,
      taskId,
      taskName: manifest.name,
      status: 'preparing',
      mode: '',
      message: 'Preparing…',
      controller,
      startedAt: null,
      config: config || account.taskConfig?.[taskId] || manifest.defaultConfig || {}
    };
    const runtime = this.buildRuntime(account, manifest, worker, controller.signal);
    const visible = visibleBrowser ?? Boolean(account.visibleBrowser);

    // one object from preparing to running: the runtime's setState / log write to it
    this.prepared.set(accountId, Object.assign(worker, {
      runtime,
      plugin,
      manifest,
      visibleBrowser: visible,
      activateAt
    }));
    this.onChanged?.();

    // "Preparing …" is only the account's status line now (one line per restart was noise)

    try {
      const preparedData = await plugin.prepare({
        ...runtime,
        config: worker.config,
        visibleBrowser: visible,
        forceFresh
      });
      const entry = this.prepared.get(accountId);
      if (!entry || controller.signal.aborted) {
        if (plugin.disposePrepared) await plugin.disposePrepared(preparedData, runtime).catch(() => {});
        throw abortError();
      }
      entry.preparedData = preparedData;
      entry.mode = preparedData?.mode === 'socket' ? '' : (preparedData?.mode || '');
      entry.message = 'Ready to start';
      this.onChanged?.();
      return true;
    } catch (error) {
      this.prepared.delete(accountId);
      if (error?.name !== 'AbortError') this._fail(manifest.name, account.name, `Preparation failed: ${error.message}`);
      this.onChanged?.();
      throw error;
    }
  }

  async activatePrepared(accountId) {
    const entry = this.prepared.get(accountId);
    if (!entry) throw new Error('No prepared task for this account.');
    this.prepared.delete(accountId);

    // the same object as the prepared entry: the plugin's setState / log (opponent, message)
    // were bound to it while preparing and went to a dropped copy before
    const worker = Object.assign(entry, {
      status: 'running',
      message: 'Running',
      startedAt: new Date().toISOString(),
      lastActionAt: null,
      nextActionAt: null
    });
    this.workers.set(accountId, worker);
    this.onChanged?.();

    const account = this.accountById(accountId);
    // "… started." / "… stopped." were thousands of lines a day (pauses around other services):
    // the account's status shows it; Activity keeps the errors (user 2026-12-02)

    // PK places: the account counts as running from now on (its routine first, then the PK line)
    const pkJoined = Boolean(worker.runtime?.pk && this.pkGate);
    if (pkJoined) this.pkGate.join(accountId);
    worker.donePromise = (async () => {
      try {
        if (this.beforeRun) {
          await this._runBeforeRun(worker, account);
          if (worker.controller.signal.aborted) throw abortError();
          this._scheduleBeforeRun(worker, account);
        }
        await worker.plugin.run({
          ...worker.runtime,
          config: worker.config,
          visibleBrowser: worker.visibleBrowser
        }, worker.preparedData);
      } catch (error) {
        if (error?.name !== 'AbortError') {
          worker.status = 'error';
          worker.message = error.message;
          worker.errorCode = error?.code || null;
          worker.errorParams = error?.params || null;
          if (!error?.suppressEngineLog) this._fail(worker.taskName, account.name, error.message);
        }
      } finally {
        if (pkJoined) this.pkGate.leave(accountId);
        clearTimeout(worker.beforeRunTimer);
        worker.beforeRunTimer = null;
        try {
          if (worker.plugin.disposePrepared) {
            await worker.plugin.disposePrepared(worker.preparedData, worker.runtime);
          }
        } catch {}
        const current = this.workers.get(accountId);
        if (current === worker) {
          this.workers.delete(accountId);
          if (worker.status === 'error' && worker.errorCode === 'injured') {
            (this.stops ||= new Map()).set(accountId, { status: 'error', taskId: worker.taskId, taskName: worker.taskName, mode: '', message: worker.message, code: 'injured', params: worker.errorParams || {}, stoppedAt: new Date().toISOString() });
          }
          if (worker.status !== 'error') {
          }
          this.onChanged?.();
        }
      }
    })();

    return true;
  }

  // Runs the daily routine while the task's own loop waits: ctx.sleep() does not
  // return while a gate is set for the account, so no new action starts meanwhile.
  _runBeforeRun(worker, account) {
    const gate = (async () => {
      worker.phase = 'daily';
      this.onChanged?.();
      try {
        await this.beforeRun({ account, taskId: worker.taskId, signal: worker.controller.signal });
      } catch {
        // Abort is seen by the caller through the signal; other errors never stop the task.
      } finally {
        worker.phase = null;
        if (this.gates.get(account.id) === gate) this.gates.delete(account.id);
        this.onChanged?.();
      }
    })();
    this.gates.set(account.id, gate);
    return gate;
  }

  // Accounts whose Auto Play runs and that nothing holds right now: Group Match helpers (user
  // 2026-11-23). `message` lets the caller prefer accounts that only wait (daily PK limit).
  idleRunning() {
    return [...this.workers.values()]
      .filter(w => w.status === 'running' && !w.controller.signal.aborted && !this.gates.has(w.accountId))
      .map(w => ({ accountId: w.accountId, message: w.message || '' }));
  }

  // Holds an account's Auto Play while fn(signal) runs: its loop stops at the next ctx.sleep()
  // (a match already running is not cut; fn waits for it). Never rejects (the loop awaits it).
  // null when the account does not run or something else holds it.
  hold(accountId, fn, phase = 'helper') {
    const worker = this.workers.get(accountId);
    if (!worker || worker.controller.signal.aborted || this.gates.has(accountId)) return null;
    const gate = (async () => {
      worker.phase = phase;
      this.onChanged?.();
      try { return await fn(worker.controller.signal); }
      catch (error) { return { error }; }
      finally {
        worker.phase = null;
        if (this.gates.get(accountId) === gate) this.gates.delete(accountId);
        this.onChanged?.();
      }
    })();
    this.gates.set(accountId, gate);
    return gate;
  }

  // While the task runs, the routine runs again at the next due time (19:12 TR).
  _scheduleBeforeRun(worker, account, at = null) {
    if (!this.beforeRunNextAt || worker.controller.signal.aborted) return;
    clearTimeout(worker.beforeRunTimer);
    const delay = Math.max(1000, Number(at ?? this.beforeRunNextAt(account.id)) - Date.now());
    worker.beforeRunTimer = setTimeout(async () => {
      if (this.workers.get(account.id) !== worker || worker.controller.signal.aborted) return;
      // the account may be helping another one's Group Match right now: the routine waits
      for (let busy; (busy = this.gates.get(account.id));) await busy;
      if (this.workers.get(account.id) !== worker || worker.controller.signal.aborted) return;
      await this._runBeforeRun(worker, account);
      this._scheduleBeforeRun(worker, account);
    }, Math.min(delay, 2 ** 31 - 1));
    worker.beforeRunTimer.unref?.();
  }

  // Look at the routine again now (e.g. the account was just ticked for it).
  recheckBeforeRun(accountId) {
    const worker = this.workers.get(accountId);
    if (!worker || !this.beforeRun || this.gates.has(accountId) || worker.beforeRunTimer == null) return;
    this._scheduleBeforeRun(worker, this.accountById(accountId), Date.now());
  }

  // The user's Stop wins over every start that was already on its way (user 2026-11-13: after
  // "stop all" the accounts a resume loop had not reached yet still started). A loop that starts
  // accounts one after another passes `since` (when it began); an account the user stopped after
  // that is skipped. A start by the user's own click passes no `since` and always runs.
  markUserStop(accountIds) { const at = Date.now(); for (const id of accountIds || []) this.userStops.set(id, at); }
  stoppedByUserSince(accountId, since) { return since != null && (this.userStops.get(accountId) || 0) >= since; }

  async startAccount(accountId, taskId, options = {}) {
    this.stops?.delete(accountId);
    if (this.stoppedByUserSince(accountId, options.since)) return { skipped: true };
    await this.prepareAccount(accountId, taskId, options);
    // a Stop pressed while this one was preparing / starting wins (user 2026-11-14)
    const stoppedMeanwhile = () => this.stoppedByUserSince(accountId, options.since);
    if (stoppedMeanwhile()) { await this.stopAccount(accountId, { reason: 'Stopped by user', quiet: true }).catch(() => {}); return { skipped: true }; }
    const result = await this.activatePrepared(accountId);
    if (stoppedMeanwhile()) { await this.stopAccount(accountId, { reason: 'Stopped by user', quiet: true }).catch(() => {}); return { skipped: true }; }
    return result;
  }

  async stopAccount(accountId, { reason = 'Stopped by user', quiet = false } = {}) {
    if (!quiet) this.stops?.delete(accountId); // the user saw it and pressed Stop
    const prepared = this.prepared.get(accountId);
    if (prepared) {
      prepared.controller.abort();
      try {
        if (prepared.plugin.disposePrepared && prepared.preparedData) {
          await prepared.plugin.disposePrepared(prepared.preparedData, prepared.runtime);
        }
      } catch {}
      this.prepared.delete(accountId);
    }

    const worker = this.workers.get(accountId);
    if (!worker) {
      this.onChanged?.();
      return;
    }

    worker.status = 'stopping';
    worker.message = reason;
    worker.controller.abort();
    this.onChanged?.();

    // a stop is the user's own act: counted, no line per account (the bulk stop writes its own)
    if (!quiet) this.activity.tally?.('ap.stopped', this.accountById(accountId).name);

    if (worker.donePromise) {
      await Promise.race([
        worker.donePromise.catch(() => {}),
        new Promise(resolve => setTimeout(resolve, STOP_WAIT_MS))
      ]);
    }
    // Still not over after STOP_WAIT_MS (2026-11-25: accounts showed "stopping" for up to an hour
    // after a Stop): it counts as stopped now. Its signal is aborted, so the loop that is still
    // waiting somewhere never starts another match; when it ends it finds itself replaced.
    if (this.workers.get(accountId) === worker) {
      this.workers.delete(accountId);
      clearTimeout(worker.beforeRunTimer);
      const account = this.accountById(accountId);
      this.onChanged?.();
    }
  }

  async disposePrepared(accountId) {
    const entry = this.prepared.get(accountId);
    if (!entry) return;
    entry.controller.abort();
    try {
      if (entry.plugin.disposePrepared && entry.preparedData) {
        await entry.plugin.disposePrepared(entry.preparedData, entry.runtime);
      }
    } catch {}
    this.prepared.delete(accountId);
    this.onChanged?.();
  }

  // Every account at once (user 2026-11-12: stopping one by one took long; starting stays
  // one by one so the accounts meet different opponents). Each stop still waits for its own
  // match to wind down (up to 10 s), but all of them wait together.
  async stopMany(accountIds, options = {}) {
    await Promise.all([...new Set(accountIds || [])].map(id => this.stopAccount(id, options).catch(() => {})));
  }

  async stopAll() {
    await this.stopMany([...this.workers.keys(), ...this.prepared.keys()], { reason: 'Application closing', quiet: true });
  }
}

module.exports = { TaskEngine, sleep };
