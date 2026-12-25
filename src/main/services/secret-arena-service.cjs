const { ProvingBase } = require('./proving-service.cjs');
const { GameSocket } = require('./game-socket.cjs');
const { handleInjury, InjuredError } = require('./injury-guard.cjs');
const { eachAtOnce, Feed } = require('./wide.cjs');
const { matchStartSlot } = require('./match-start-gate.cjs');

// Secret Arena (Proving Grounds, Lv30+, one run a week; read from the game client and tried live
// 2026-12-03 on a Pipelne account):
//   /socket/ (needs a registered socket, no user id in the payload)
//     secretArena:getData -> secretArena:data {success, serverNow, userLevel, resetsInSec,
//        rules{minLevel 30, stages 10, durationMs 7200000, milestoneStages [4,7,10],
//              difficulties[{key NORMAL|STRONG|X, odds{advance, jump, stay, drop}}]},
//        opponents[{stage, difficulty, enemy{id, teamName, level}}], milestones[], rank[],
//        weeklyFree{used, max}, myRecord,
//        run: null | {id, status IN_PROGRESS|CLEARED|FAILED, currentStage, highestStage, startedAt,
//             expiresAt, matchesPlayed, wins, milestonesGranted[], lastOutcome}}
//     secretArena:start -> secretArena:startResult {success, run, error}   (the 2-hour clock starts here)
//   /simulation-socket/ playSecretArenaMatch {userId, difficulty} (cookie, register, ack)
//        -> {success, matchId 'secret-arena-<stage>-<difficulty>-<ts>', server, stage, difficulty}
//        or {success:false, error:'You are already in a match.'}
//   The match runs about 5 minutes on the server. When it ends the game pushes matchEnd,
//   secretArenaComplete {victory, secretArena{stage, from, to, kind LOSS|…, status}} and matchRewards;
//   the loot of stages 4 / 7 / 10 is paid by the game itself (no claim event).
//   The page's "Continue" button on the match-end screen only sends leaveMatchRoom {matchId} on the
//   match server's own socket and closes the view: the next match starts without it (tried live).
// A win may skip two stages, so the stage is always read from getData (run.currentStage), never +1.
const DIFFS = ['NORMAL', 'STRONG', 'X'];
const DEFAULT_DROP_AFTER = 2;
const DEFAULT_STOP_AFTER = 3;
const MAX_MATCHES = 80; // safety: a run cannot loop forever
const RESULT_READS = 4;
// Queued start (user 2026-12-03): one shared timer for every waiting account (in-memory checks)
// and a running-match read of an account at most every QUEUE_MATCH_MS.
const QUEUE_TICK_MS = 5000;
const QUEUE_MATCH_MS = 15000;

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })); }, { once: true });
  });
}
function normDifficulty(d) { const u = String(d || '').toUpperCase(); return DIFFS.includes(u) ? u : DIFFS[0]; }
function normLimits(raw = {}) {
  const n = (v, d) => { const x = Math.floor(Number(v)); return Number.isFinite(x) && x >= 1 ? Math.min(x, 50) : d; };
  return { dropAfter: n(raw.dropAfter, DEFAULT_DROP_AFTER), stopAfter: n(raw.stopAfter, DEFAULT_STOP_AFTER) };
}
// The user's rule: `dropAfter` losses in a row lower the difficulty one level and the counter starts
// again; at the lowest difficulty the account keeps playing and `stopAfter` losses in a row stop it.
// A win clears the counter.
function afterResult({ difficulty, streak }, won, limits) {
  if (won) return { difficulty, streak: 0, dropped: false, stop: false };
  const losses = streak + 1;
  const i = DIFFS.indexOf(difficulty);
  if (i > 0 && losses >= limits.dropAfter) return { difficulty: DIFFS[i - 1], streak: 0, dropped: true, stop: false };
  if (losses >= limits.stopAfter) return { difficulty, streak: losses, dropped: false, stop: true };
  return { difficulty, streak: losses, dropped: false, stop: false };
}
// Why an account does not play this week (null = it can).
function skipReason(info) {
  if (info.level != null && info.level < info.minLevel) return { status: 'locked', reason: `Lv ${info.minLevel}` };
  const run = info.run;
  if (run?.status === 'CLEARED') return { status: 'weeklyDone', reason: 'cleared' };
  if (run?.status === 'FAILED') return { status: 'weeklyDone', reason: 'timeUp' };
  if (run?.status === 'IN_PROGRESS' && new Date(run.expiresAt).getTime() <= info.serverNow) return { status: 'weeklyDone', reason: 'timeUp' };
  if (!run && info.used >= info.max) return { status: 'weeklyDone', reason: 'used' };
  return null;
}

class SecretArenaService extends ProvingBase {
  constructor(deps) {
    super(deps, { taskName: 'Secret Arena', prefix: 'sa', reportKey: 'secretArenaReport' });
    this.finalStatuses = ['cleared', 'stopLimit', 'weeklyDone'];
  }

  limits() { return normLimits(this.store.getSettings?.()?.secretArena || {}); }

  // The account is in this run and not finished yet (waiting ones too).
  usesAccount(id) {
    const r = this.run?.accounts?.[id];
    return Boolean(this.controller && r && !['done', 'error', 'locked', 'stopped', ...this.finalStatuses].includes(r.status));
  }

  // Queued start (user 2026-12-03: "ne çalışıyorsa o bittiğinde onlar çalışacak, biten hesap direkt
  // başlasın diğerlerini beklemesin"). `busy` (from main.cjs):
  //   of(id) -> null | { job: 'autoplay' | 'boss' | 'tower' | … }   (in memory, cheap)
  //   holdAutoPlay(id) -> release() | null   Auto Play starts no new match meanwhile (task-engine hold)
  //   pauseAutoPlay(id) -> Promise<resume()>  stops this account's Auto Play; resume() starts it again
  // A free account goes to the start places (200) at once. A busy one waits OUTSIDE them: another
  // service until that service is done with the account; Auto Play until its current match is over
  // (Auto Play is held so it starts no new one, then stopped for this account only). Each account
  // goes on the moment it is free, and its Auto Play comes back as soon as ITS run is over.
  // One timer for all waiting accounts; the running match is read over the shared anonymous socket.
  async runAndWait(plan, opts = {}) {
    const busy = opts.busy;
    if (!busy || opts.feed) return super.runAndWait(plan, opts);
    if (this.controller) throw new Error(`${this.taskName} is already running.`);
    const ids = Object.keys(plan || {}).filter(id => this.store.getAccounts().some(a => a.id === id));
    if (!ids.length) throw new Error('Select at least one account.');
    const waiting = new Map();   // id -> { job, release, checkAt }
    this._waiting = waiting;
    const resumes = new Map();   // id -> resume() of the Auto Play paused for this account
    const free = [];
    for (const id of ids) { const b = busy.of(id); if (b) waiting.set(id, { job: b.job, release: null, checkAt: 0 }); else free.push(id); }
    // closes itself when the started accounts are over and none is waiting any more (more can be added)
    const feed = new Feed(free, { auto: true, keep: () => waiting.size > 0 });
    const onAccountDone = id => {
      const resume = resumes.get(id);
      resumes.delete(id);
      if (resume) Promise.resolve().then(() => resume()).catch(() => {});
      opts.onAccountDone?.(id);
    };
    const running = super.runAndWait(plan, { ...opts, feed, onAccountDone });
    const signal = this.controller?.signal;
    if (!signal || !waiting.size) return running;
    for (const [id, w] of waiting) this.run.accounts[id] = { ...this.run.accounts[id], status: 'waiting', waitFor: w.job };
    this._log(null, 'info', 'queued', { count: waiting.size }, `Secret Arena · ${waiting.size} account(s) start when their current job is over`);
    this.onChanged();
    let timer = null, ticking = false;
    const finish = () => {
      clearTimeout(timer);
      for (const w of waiting.values()) { try { w.release?.(); } catch {} }
      waiting.clear();
      feed.close();
    };
    const go = async id => {
      const w = waiting.get(id);
      if (!w) return;
      waiting.delete(id);
      try {
        if (busy.of(id)?.job === 'autoplay') { const resume = await busy.pauseAutoPlay(id); if (resume) resumes.set(id, resume); }
      } catch {}
      try { w.release?.(); } catch {}
      if (signal.aborted || !this.run?.accounts?.[id]) { const r = resumes.get(id); resumes.delete(id); r?.(); feed.check(); return; }
      this._row(id, { status: 'queued', waitFor: null });
      feed.push([id]);
    };
    const tick = async () => {
      if (ticking || signal.aborted) return;
      ticking = true;
      try {
        const now = this.now();
        const due = [];
        for (const [id, w] of waiting) {
          const b = busy.of(id);
          const job = b?.job || null;
          if (job && job !== 'autoplay') { if (w.job !== job) { w.job = job; this._row(id, { waitFor: job }); } continue; }
          if (job === 'autoplay') {
            if (w.job !== 'autoplay') { w.job = 'autoplay'; w.checkAt = 0; this._row(id, { waitFor: 'autoplay' }); }
            if (!w.release) w.release = busy.holdAutoPlay?.(id) || null;
          }
          if (w.checkAt <= now) due.push(id);
        }
        // the account's own (or a hand-started) match has to be over
        await eachAtOnce(due, async id => {
          const w = waiting.get(id);
          if (!w) return;
          w.checkAt = this.now() + (this.timing.queueMatchMs ?? QUEUE_MATCH_MS);
          const userId = this._userId(id);
          let m = null;
          if (userId) { try { m = await this._activeMatch(userId, signal); } catch { m = 'unknown'; } }
          if (!m && !signal.aborted) await go(id);
        });
      } finally {
        ticking = false;
        if (!signal.aborted && waiting.size) { timer = setTimeout(() => tick().catch(() => {}), this.timing.queueTickMs ?? QUEUE_TICK_MS); timer.unref?.(); }
        else if (!waiting.size) feed.close();
      }
    };
    signal.addEventListener('abort', finish, { once: true });
    tick().catch(() => {});
    try { return await running; }
    finally {
      finish();
      for (const resume of resumes.values()) { try { resume(); } catch {} }
      resumes.clear();
    }
  }

  // OTS: a waiting account leaves the queue too (it must not start when it gets free)
  stopAccounts(ids) {
    for (const id of ids || []) { const w = this._waiting?.get(id); if (w) { try { w.release?.(); } catch {} this._waiting.delete(id); } }
    return super.stopAccounts(ids);
  }

  async _main(account, signal) {
    const session = await this.sessions.get(account, { owner: 'secret-arena' });
    const borrowed = GameSocket.borrow?.(session.userId);
    if (borrowed) return { gs: borrowed, session, borrowed: true };
    const gs = await GameSocket.open({ createSocket: this.createSocket, cookie: session.cookieHeader, signal });
    await gs.register(session.userId, { signal, owner: 'Secret Arena' });
    return { gs, session };
  }

  async _read(id, gs, signal) {
    const d = await gs.call('secretArena:getData', undefined, 'secretArena:data', { signal, timeoutMs: 15000 });
    if (!d?.success) throw new Error(d?.error || 'Secret Arena could not be read.');
    const run = d.run || null;
    this.info[id] = {
      level: Number(d.userLevel) || null, minLevel: Number(d.rules?.minLevel) || 30, stages: Number(d.rules?.stages) || 10,
      run, used: Number(d.weeklyFree?.used) || 0, max: Number(d.weeklyFree?.max) || 1, serverNow: Number(d.serverNow) || this.now(),
      opponents: Array.isArray(d.opponents) ? d.opponents.length : 0, stage: run ? Number(run.currentStage) || 1 : null,
      resetsInSec: Number(d.resetsInSec) || null, readAt: new Date(this.now()).toISOString()
    };
    return this.info[id];
  }

  // Signs each account in briefly to read its level and this week's run.
  async status(accountIds) {
    const ids = accountIds || this.store.getAccounts().map(a => a.id);
    await eachAtOnce(ids, async id => {
      const account = this.store.getAccounts().find(a => a.id === id);
      if (!account) return;
      let c = null;
      try { c = await this._main(account); await this._read(id, c.gs); } catch {} finally { if (c && !c.borrowed) { try { c.gs.close(); } catch {} } }
    });
    this.onChanged();
    return this.snapshot();
  }

  async _account(id, signal) {
    const account = this.store.getAccounts().find(a => a.id === id);
    const limits = this.limits();
    this._row(id, { status: 'login' });
    const { gs, session, borrowed } = await this._main(account, signal);
    const userId = session.userId;
    let sim = null;
    let failures = 0;
    try {
      let info = await this._read(id, gs, signal);
      const skip = skipReason(info);
      this._row(id, { stage: info.stage, level: info.level });
      if (skip) {
        this._row(id, { status: skip.status, reason: skip.reason });
        this._log(id, 'warning', 'skipped', { reason: skip.reason, level: info.level ?? '?' }, `Secret Arena skipped: ${skip.reason}`);
        return;
      }
      if (!info.opponents) throw new Error('Secret Arena is not configured yet.');
      let state = { difficulty: normDifficulty(this.run.accounts[id].target), streak: 0 };
      this._row(id, { difficulty: state.difficulty, streak: 0 });
      await this._waitOtherMatch(id, userId, signal);
      sim = await GameSocket.open({ createSocket: this.createSocket, path: '/simulation-socket/', cookie: session.cookieHeader, userId, signal });
      for (let n = 0; n < MAX_MATCHES;) {
        if (!info.run) {
          // the 2-hour clock starts here, right before the first match
          const s = await gs.call('secretArena:start', undefined, 'secretArena:startResult', { signal, timeoutMs: 15000 });
          if (!s?.success) throw new Error(s?.error || 'Secret Arena run could not be started.');
          info = await this._read(id, gs, signal);
          this._log(id, 'info', 'runStarted', { difficulty: state.difficulty }, `Secret Arena run started · ${state.difficulty}`);
        }
        const before = { wins: Number(info.run.wins) || 0, played: Number(info.run.matchesPlayed) || 0 };
        this._row(id, { status: 'starting', stage: info.stage });
        await matchStartSlot(signal, this.timing.startGapMs);
        const r = await sim.ack('playSecretArenaMatch', { userId, difficulty: state.difficulty }, { signal, timeoutMs: 20000 });
        if (!r?.success) {
          const msg = String(r?.error || r?.message || 'refused');
          // the session is gone (the socket registered again already): ProvingBase signs in again
          if (/not logged in/i.test(msg)) throw new Error(msg);
          const inj = await handleInjury(id, msg, 'Secret Arena', signal);
          if (inj === false) throw new InjuredError(msg);
          if (inj === true) continue;
          failures++;
          this._log(id, 'warning', 'startFailed', { error: msg, n: failures }, `Secret Arena match refused: ${msg}`);
          if (failures >= 3) throw new Error(msg);
          if (/already in a match/i.test(msg)) await this._waitOtherMatch(id, userId, signal);
          else await sleep(this.timing.pollMs, signal);
          info = await this._read(id, gs, signal);
          const again = skipReason(info);
          if (again) { this._row(id, { status: again.status, reason: again.reason }); return; }
          continue;
        }
        failures = 0;
        n++;
        const stage = Number(r.stage) || info.stage;
        this._log(id, 'info', 'matchStarted', { n, stage, difficulty: state.difficulty }, `Secret Arena match ${n} started · stage ${stage} · ${state.difficulty}`);
        this._started?.get(id)?.();
        await this._waitMatchEnd(id, userId, signal);
        // the result is written right after the match: read until it shows (matches played goes up)
        for (let k = 0; k < RESULT_READS; k++) {
          info = await this._read(id, gs, signal);
          if (!info.run || (Number(info.run.matchesPlayed) || 0) > before.played) break;
          await sleep(this.timing.resultWaitMs ?? 1500, signal);
        }
        const won = Boolean(info.run) && (Number(info.run.wins) || 0) > before.wins;
        const row = this.run.accounts[id];
        const next = afterResult(state, won, limits);
        const to = info.run?.status === 'CLEARED' ? info.stages : info.stage;
        this._row(id, {
          played: n, won: row.won + (won ? 1 : 0), lost: row.lost + (won ? 0 : 1), stage: to, highest: info.run?.highestStage ?? null,
          difficulty: next.difficulty, streak: next.streak, loot: (info.run?.milestonesGranted || []).length, last: won ? 'won' : 'lost'
        });
        this._log(id, won ? 'success' : 'warning', won ? 'matchWon' : 'matchLost', { n, stage, to: to ?? '?', difficulty: state.difficulty, result: won ? 'won' : 'lost' }, `Secret Arena match ${n} · stage ${stage} · ${state.difficulty} · ${won ? 'won' : 'lost'} · now stage ${to ?? '?'}`);
        if (next.dropped) this._log(id, 'info', 'dropped', { from: state.difficulty, to: next.difficulty }, `Secret Arena difficulty ${state.difficulty} -> ${next.difficulty}`);
        state = { difficulty: next.difficulty, streak: next.streak };
        if (info.run?.status === 'CLEARED') { this._row(id, { status: 'cleared', reason: null }); return; }
        const over = skipReason(info);
        if (over) { this._row(id, { status: 'weeklyDone', reason: over.reason }); return; }
        if (next.stop) { this._row(id, { status: 'stopLimit', reason: 'stopLimit' }); this._log(id, 'warning', 'stopLimit', { losses: next.streak, stage: to ?? '?' }, `Secret Arena stopped: ${next.streak} losses in a row at ${state.difficulty}`); return; }
      }
      this._row(id, { status: 'done', reason: 'matchCap' });
    } finally {
      try { sim?.close(); } catch {}
      // a borrowed connection belongs to the service that registered it
      if (!borrowed) { try { gs.close(); } catch {} }
    }
  }
}

module.exports = { SecretArenaService, afterResult, skipReason, normLimits, normDifficulty, DIFFS, DEFAULT_DROP_AFTER, DEFAULT_STOP_AFTER };
