const { GameSocket } = require('./game-socket.cjs');
const { eachAtOnce } = require('./wide.cjs');
const { batchFor } = require('./batch-summary.cjs');
const customer = require('./customer-guard.cjs');

// Daily Rewards (the Stadium gift, 6 tiers a day with a timer between them) are
// collected over the game socket while Auto Play runs for an account, and (setting
// `dailyRewardIdle`, on unless turned off; user 2026-10-31) for every other account too.
// ONE waiter for everyone (user 2026-12-03): a leader account (not Main / 2. Main) waits for
// the next tier timer; when it ends, every account claims at once (eachAtOnce, 200 at a time),
// then the leader's next timer is waited. An account whose timer differs from the leader's
// (claimed by hand, refused, another tier, busy in a match, error) gets a waiter of its own
// until it is back in step.
//   dailyRewards:getProgress {userId} → dailyRewards:progressResult
//     { success, data: { currentTier, isComplete, isReadyToClaim, timeUntilClaim,
//       claimedCount, totalTiers, nextClaimTime, currentTierRewards } }
//   dailyRewards:claim {userId} → dailyRewards:claimResult
//     { success, data: { rewards, currentTier, isComplete, nextClaimTime } } or
//     { success:false, error:'Rate limit…' | 'Please wait N seconds…', retryAfter }
// No browser. Reading needs no sign-in; the claim needs a `register`ed socket (an
// open game tab of that account is signed out at that moment).

const ERROR_RETRY_MS = 60 * 1000;
const SAFETY_MS = 1500; // claim a moment after the timer, the server clock may lag
// every account at once (user 2026-11-21: 141 accounts 4 s apart took ~10 min; parallel by default since 11-11)
const IDLE_STAGGER_MS = 0;
const KICKED_RETRY_MS = 10 * 60 * 1000; // the claim connection was taken back: try again later, quietly
const IN_MATCH_RETRY_MS = 60 * 1000;    // Auto Play account in a match: claim after the match
const KICK_LOG_MS = 60 * 60 * 1000;     // one log line per account per hour for those
const STEP_TOL_MS = 2 * 60 * 1000;      // timers this close to the leader's count as in step
const GROUP_SLICE_MS = 5000;            // the group wait looks up this often (stop / pause / leader gone)

// The claim lost its connection because the account signed in elsewhere (Auto Play, the game).
// Not a game outage (2026-11-05: reporting it as one paused every Auto Play in a loop).
function isKickError(error) {
  return error?.code === 'KICK_LOOP' || /disconnected|signed in elsewhere|duplicate|logged out/i.test(String(error?.message || ''));
}
// Accounts come back after a wait spread over this, by account (the same account always the same)
const RESET_SPREAD_MS = 10 * 60 * 1000;
const OUTAGE_LOG_MS = 10 * 60 * 1000;
function spreadOf(id) { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % RESET_SPREAD_MS; }
// A real connection failure (the game is unreachable).
function isOutageError(error) {
  return /could not connect|websocket error|ECONN|ENOTFOUND|EAI_AGAIN|connection timed out/i.test(String(error?.message || ''));
}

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

function parseCountdown(value) {
  const text = String(value || '').trim();
  const m = text.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/);
  if (!m) return null;
  if (m[3] != null) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatCountdown(totalSeconds) {
  const total = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function nextDailyResetAt(nowMs = Date.now()) {
  // DreamTeam's daily reset is Manila midnight (UTC+8), i.e. 19:00 in Türkiye.
  // Give the new day ten seconds to appear in the game before checking again.
  const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
  const shifted = new Date(nowMs + MANILA_OFFSET_MS);
  const nextMidnightUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() + 1,
    0, 0, 10, 0
  );
  return nextMidnightUtc - MANILA_OFFSET_MS;
}

// Milliseconds until the next tier can be claimed (0 = now), from a progress reply.
function waitMsOf(data, now = Date.now()) {
  if (data?.isReadyToClaim) return 0;
  const at = Date.parse(data?.nextClaimTime);
  if (Number.isFinite(at)) return Math.max(0, at - now);
  const left = Number(data?.timeUntilClaim);
  return Number.isFinite(left) ? Math.max(0, left) : null;
}

// "2 Energy Drink, 500 XP" from claim rewards [{type, amount, item:{name}}].
function rewardText(rewards) {
  return (Array.isArray(rewards) ? rewards : [])
    .map(r => `${Number(r?.amount) || 1} ${r?.item?.name || r?.itemName || r?.type || ''}`.trim())
    .filter(Boolean)
    .join(', ');
}

// Seconds the server asks us to wait after a refused claim, if it says so.
function retryAfterMs(reply) {
  if (Number(reply?.retryAfter) > 0) return Number(reply.retryAfter) * 1000;
  const m = String(reply?.error || '').match(/(\d+)\s*second/i);
  return m ? Number(m[1]) * 1000 : null;
}

class DailyRewardService {
  constructor({ store, activity, engine, sessions, createSocket, onChanged, gameHealth = null, isPaused = () => false, now = () => Date.now(), staggerMs = IDLE_STAGGER_MS, sliceMs = GROUP_SLICE_MS, afterClaimMs = 2000 }) {
    this.afterClaimMs = afterClaimMs;
    this.sliceMs = sliceMs;
    this.store = store;
    this.gameHealth = gameHealth;
    this.isPaused = isPaused;
    this.staggerMs = staggerMs;
    this.activity = activity;
    this.engine = engine;
    this.sessions = sessions;
    this.createSocket = createSocket;
    this.onChanged = onChanged;
    this.now = now;
    this.states = new Map();
    this.workers = new Map();   // accounts out of step: one waiter each
    this.group = null;          // { controller, promise }: the leader + wave loop
    this.leaderId = null;
    this.leaderNextAt = null;
    this.claimTotal = 0;
    this.active = new Set();
    this.monitor = null;
    this.kickLogAt = new Map();
    // ONE line per claim wave (user 2026-12-03): "Daily Reward collected 5/6 · 1140 succeeded, 5 failed · Reason: …"
    this.batch = batchFor(activity, 'Daily Reward', { base: 'dw', prefixEn: 'Daily Reward collected {tier}/6 · ' });
    for (const [id, hold] of Object.entries(this.store.getDailyRewards()?.accounts || {})) {
      if (Date.parse(hold?.nextAt) > this.now()) this.showDailyHold(id, hold);
    }
  }

  snapshot() {
    const out = {};
    for (const [id, state] of this.states) out[id] = { ...state };
    return out;
  }

  accountById(id) {
    return this.store.getAccounts().find(a => a.id === id) || null;
  }

  log(account, level, code, params, message) {
    // per-account results feed the wave summary (this.batch); the per-account lines are only counted
    if (code === 'dw.claimed') this.batch.ok(account.name, { tier: params?.tier });
    else if (code === 'dw.failed' || code === 'dw.refused') this.batch.fail(account.name, params?.error);
    if (code === 'dw.failed') { this.activity.tally?.(code, account.name, params); return; }
    this.activity.add({ level, accountId: account.id, accountName: account.name, taskName: 'Daily Reward', code, params, message });
  }

  setState(accountId, patch) {
    const current = this.states.get(accountId) || { status: 'idle', timerText: null, nextAt: null, tier: null, lastClaimAt: null, error: null };
    this.states.set(accountId, { ...current, ...patch });
    this.onChanged?.();
  }

  dailyHold(accountId) {
    const hold = this.store.getDailyRewards()?.accounts?.[accountId];
    return Date.parse(hold?.nextAt) > this.now() ? hold : null;
  }

  showDailyHold(accountId, hold) {
    const status = hold.reason === 'completed' ? 'completed' : 'reset-wait';
    const current = this.states.get(accountId);
    if (current?.status === status && current.nextAt === hold.nextAt) return;
    this.setState(accountId, {
      status, tier: hold.tier || current?.tier || null, timerText: null,
      nextAt: hold.nextAt, error: null
    });
  }

  clearExpiredDailyHold(accountId) {
    const saved = this.store.getDailyRewards();
    if (!saved?.accounts?.[accountId] || this.dailyHold(accountId)) return;
    const accounts = { ...saved.accounts };
    delete accounts[accountId];
    this.store.saveDailyRewards({ ...saved, accounts });
  }

  holdUntilReset(account, reason, tier = null) {
    const existing = this.dailyHold(account.id);
    if (existing) {
      this.showDailyHold(account.id, existing);
      return { delayMs: Math.max(1000, Date.parse(existing.nextAt) - this.now()) };
    }
    const nextAt = new Date(nextDailyResetAt(this.now())).toISOString();
    const saved = this.store.getDailyRewards();
    const hold = { reason, tier, nextAt };
    this.store.saveDailyRewards({
      ...saved, version: 1, accounts: { ...(saved?.accounts || {}), [account.id]: hold }
    });
    this.showDailyHold(account.id, hold);
    if (reason === 'completed') this.log(account, 'success', 'dw.completed', {}, 'Daily Rewards completed for today (6/6).');
    return { delayMs: Math.max(1000, Date.parse(nextAt) - this.now()) };
  }

  start() {
    if (this.monitor) return;
    this.monitor = setInterval(() => this.sync().catch(() => {}), 2000);
    this.sync().catch(() => {});
  }

  // Accounts whose gift is collected without Auto Play: all of them unless the setting is
  // off; never while "Stop all automations" holds everything.
  idleIds() {
    if (this.isPaused()) return [];
    if (this.store.getSettings?.()?.dailyRewardIdle === false) return [];
    return this.store.getAccounts().filter(a => a.id && !a.signupPending).map(a => a.id);
  }

  // Accounts the gift is collected for: Auto Play ones plus the idle ones above.
  activeIds() {
    if (this.isPaused()) return new Set();
    const playing = Object.entries(this.engine.states())
      .filter(([, r]) => r?.status === 'running')
      .map(([id]) => id);
    const active = new Set(playing);
    for (const id of this.idleIds()) active.add(id);
    // Müşteri accounts: by their switch only (Müşteri page), Auto Play or not
    for (const id of customer.customerIds()) { if (customer.allows(id, 'dailyReward')) active.add(id); else active.delete(id); }
    return active;
  }

  // Followers = active accounts without a waiter of their own, in account order.
  followerIds() {
    return this.store.getAccounts().filter(a => a.id && this.active.has(a.id) && !this.workers.has(a.id)).map(a => a.id);
  }

  async sync() {
    this.active = this.activeIds();
    for (const id of [...this.workers.keys()]) {
      if (!this.active.has(id)) this.stopWorker(id);
    }
    for (const [id, st] of this.states) {
      if (!this.active.has(id) && !['idle', 'completed', 'reset-wait'].includes(st.status)) this.setState(id, { status: 'idle', nextAt: null, timerText: null });
    }
    if (!this.group && this.followerIds().length) this.startGroup();
  }

  startGroup() {
    const controller = new AbortController();
    const group = { controller, promise: null };
    this.group = group;
    group.promise = this.runGroup(controller.signal)
      .catch(error => { if (error?.name !== 'AbortError') this.activity.add({ level: 'error', taskName: 'Daily Reward', code: 'dw.failed', params: { error: error.message }, message: `Daily Reward: ${error.message}` }); })
      .finally(() => { if (this.group === group) { this.group = null; this.leaderId = null; } });
    return group.promise;
  }

  // The leader: the first follower in account order that is not Main / 2. Main, has no hold and is not in trouble.
  pickLeader(followers) {
    const prof = this.store.getAccountProfile?.() || {};
    const mains = new Set([prof.realMainAccountId, prof.secondMainId].filter(Boolean));
    const fit = id => !this.dailyHold(id) && this.states.get(id)?.status !== 'error' && !this.states.get(id)?.error;
    return followers.find(id => fit(id) && !mains.has(id)) || followers.find(id => fit(id)) || null;
  }

  async groupSleep(ms, signal, leaderId) {
    const until = this.now() + ms;
    while (!signal.aborted && this.now() < until) {
      await sleep(Math.min(this.sliceMs, Math.max(1, until - this.now())), signal);
      if (this.isPaused() || (leaderId && (!this.active.has(leaderId) || this.workers.has(leaderId)))) return;
    }
  }

  // In step with the leader: a hold (completed / waiting for the reset), or waiting for a tier at about the same time.
  inStep(id, leaderNextAt, result) {
    if (this.dailyHold(id)) return true;
    const st = this.states.get(id);
    if (!st || result?.retry || st.status !== 'waiting' || st.error) return false;
    return Number.isFinite(leaderNextAt) && Math.abs(Date.parse(st.nextAt) - leaderNextAt) <= STEP_TOL_MS;
  }

  async runGroup(signal) {
    while (!signal.aborted) {
      const followers = this.followerIds();
      if (!followers.length) return;
      if (this.gameHealth?.isDown?.()) await this.gameHealth.waitUp(signal);
      const leaderId = this.pickLeader(followers);
      if (!leaderId) {
        // everybody holds until the reset
        const ends = followers.map(id => Date.parse(this.dailyHold(id)?.nextAt)).filter(Number.isFinite);
        await this.groupSleep(ends.length ? Math.min(...ends) - this.now() + 1000 : 30000, signal, null);
        continue;
      }
      const leader = this.accountById(leaderId);
      this.leaderId = leaderId;
      const before = this.claimTotal;
      let result;
      try {
        result = await this.checkOrClaim(leader, signal, { quiet: true });
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        result = { retry: true };
      }
      if (result.retry) {
        // the leader itself is not in a normal state: it gets its own waiter, the next one leads
        this.leaderId = null;
        this.startWorker(leaderId);
        await sleep(1000, signal);
        continue;
      }
      const leaderNextAt = Date.parse(this.states.get(leaderId)?.nextAt) || (this.now() + result.delayMs);
      this.leaderNextAt = leaderNextAt;
      const others = this.followerIds().filter(id => id !== leaderId && !this.dailyHold(id));
      let own = 0;
      await eachAtOnce(others, async id => {
        if (signal.aborted) return;
        const account = this.accountById(id);
        if (!account) return;
        let r;
        try {
          r = await this.checkOrClaim(account, signal, { quiet: true });
          if (!r.retry && r.delayMs <= STEP_TOL_MS && this.states.get(id)?.status === 'waiting' && !this.dailyHold(id)) {
            await sleep(r.delayMs, signal);
            r = await this.checkOrClaim(account, signal, { quiet: true });
          }
        } catch (error) {
          if (error?.name === 'AbortError') return;
          r = { retry: true }; // its own waiter reads, retries and logs the error
        }
        if (!this.inStep(id, leaderNextAt, r)) { own++; this.startWorker(id); }
      });
      if (signal.aborted) return;
      // the wave's result is written by this.batch (one line when the accounts are done)
      const until = Date.parse(this.states.get(leaderId)?.nextAt) || (this.now() + result.delayMs);
      await this.groupSleep(Math.max(1000, until - this.now()), signal, leaderId);
    }
  }

  startWorker(accountId, delayMs = 0) {
    if (this.workers.has(accountId)) return;
    const controller = new AbortController();
    const worker = { controller, promise: null };
    this.workers.set(accountId, worker);
    worker.promise = (delayMs > 0 ? sleep(delayMs, controller.signal) : Promise.resolve())
      .then(() => this.runWorker(accountId, controller.signal))
      .catch(error => {
        if (error?.name !== 'AbortError') {
          const account = this.accountById(accountId);
          this.setState(accountId, { status: 'error', error: error.message, nextAt: new Date(this.now() + ERROR_RETRY_MS).toISOString() });
          if (account) this.log(account, 'error', 'dw.failed', { error: error.message }, `Daily Reward: ${error.message}`);
        }
      })
      .finally(() => {
        if (this.workers.get(accountId) === worker) this.workers.delete(accountId);
      });
  }

  stopWorker(accountId) {
    const worker = this.workers.get(accountId);
    if (worker) worker.controller.abort();
    this.workers.delete(accountId);
    const current = this.states.get(accountId);
    if (current && !['completed', 'reset-wait'].includes(current.status)) this.setState(accountId, { status: 'idle', nextAt: null, timerText: null });
  }

  async runWorker(accountId, signal) {
    while (!signal.aborted) {
      const account = this.accountById(accountId);
      if (!account) return;

      const hold = this.dailyHold(accountId);
      if (hold) {
        this.showDailyHold(accountId, hold);
        // at the day turn the accounts come back spread over RESET_SPREAD_MS (2026-11-25: 1141 at the
        // same second at 00:00 Manila → 433 "connection timed out", the game itself was busy)
        await sleep(Math.max(1000, Date.parse(hold.nextAt) - this.now()) + spreadOf(accountId), signal);
        continue;
      }
      this.clearExpiredDailyHold(accountId);
      // the game is down: one shared probe checks it, nobody else knocks
      if (this.gameHealth?.isDown?.()) await this.gameHealth.waitUp(signal);

      let result;
      try {
        result = await this.checkOrClaim(account, signal);
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        if (isKickError(error)) {
          // another connection of this account (Auto Play) took it back: later, without noise
          this.setState(accountId, { status: 'waiting', error: null, timerText: null, nextAt: new Date(this.now() + KICKED_RETRY_MS).toISOString() });
          if (this.now() - (this.kickLogAt.get(accountId) || 0) > KICK_LOG_MS) {
            this.kickLogAt.set(accountId, this.now());
            this.log(account, 'info', 'dw.busy', {}, 'Daily Reward: the account is busy in another connection · trying again in 10 minutes');
          }
          result = { delayMs: KICKED_RETRY_MS, retry: true };
        } else {
          if (/auth|session|login|unauthor/i.test(error.message)) this.sessions.invalidate?.(account.id);
          else if (isOutageError(error)) this.gameHealth?.reportDown?.('Daily Reward', error);
          this.setState(accountId, { status: 'error', error: error.message, nextAt: new Date(this.now() + ERROR_RETRY_MS).toISOString() });
          // the game unreachable: one line for all accounts (the shared check reports it too), not one each
          const outage = isOutageError(error);
          if (!outage || this.now() - (this.outageLogAt || 0) > OUTAGE_LOG_MS) {
            if (outage) this.outageLogAt = this.now();
            this.log(account, outage ? 'warning' : 'error', 'dw.failed', { error: error.message }, `Daily Reward: ${error.message}`);
          }
          result = { delayMs: ERROR_RETRY_MS + (outage ? spreadOf(accountId) : 0), retry: true };
        }
      }
      // back in step with the leader: no waiter of its own any more
      if (this.group && this.leaderId !== accountId && this.inStep(accountId, this.leaderNextAt, result)) return;
      await sleep(Math.max(1000, Number(result?.delayMs) || 30000), signal);
    }
  }

  _progress(gs, userId, signal) {
    return gs.call('dailyRewards:getProgress', { userId }, 'dailyRewards:progressResult', { signal });
  }

  // One look at the gift: claims every tier that is ready, then says how long to wait.
  async checkOrClaim(account, signal, { quiet = false } = {}) {
    if (signal?.aborted) throw abortError();
    this.setState(account.id, { status: 'checking', error: null });
    const { userId, cookieHeader: cookie } = await this.sessions.get(account, { owner: 'daily-reward' });
    const gs = await GameSocket.open({ createSocket: this.createSocket, cookie, signal });
    gs.noReclaim = true; // taken back by another service: try again later, never sign that one out again
    try {
      for (let guard = 0; guard < 8; guard++) {
        const progress = await this._progress(gs, userId, signal);
        if (!progress?.success || !progress.data) throw new Error(progress?.error || 'Daily Rewards progress could not be read.');
        const data = progress.data;
        const tier = Number(data.currentTier) || null;
        if (data.isComplete) return this.holdUntilReset(account, 'completed', Number(data.totalTiers) || 6);

        const waitMs = waitMsOf(data, this.now());
        if (waitMs == null) return this.holdUntilReset(account, 'unknown', tier);
        if (waitMs > 0) {
          const delayMs = waitMs + SAFETY_MS;
          this.setState(account.id, {
            status: 'waiting', tier, timerText: formatCountdown(waitMs / 1000),
            nextAt: new Date(this.now() + delayMs).toISOString(), error: null
          });
          return { delayMs };
        }

        // An account playing Auto Play: claim between its matches, never during one (our own
        // register would take the account from the match connection).
        const borrowedFirst = GameSocket.borrow?.(userId);
        if (!borrowedFirst && this.isPlaying(account.id) && await this.inMatch(userId, cookie, signal)) {
          this.setState(account.id, { status: 'waiting', tier, timerText: '00:00', nextAt: new Date(this.now() + IN_MATCH_RETRY_MS).toISOString(), error: null });
          return { delayMs: IN_MATCH_RETRY_MS, retry: true };
        }
        this.setState(account.id, { status: 'claiming', tier, timerText: '00:00', error: null });
        // Another service of this account (Auto Play, Auto Trade…) already holds its one
        // registered connection: claim on that one. Our own `register` would sign it out.
        const borrowed = GameSocket.borrow?.(userId);
        let reply = await (borrowed || gs).call('dailyRewards:claim', { userId }, 'dailyRewards:claimResult', { signal });
        // The claim reads the account from a registered socket ("User ID is required"
        // otherwise, seen live 2026-10-25): register once and claim again.
        if (!borrowed && !reply?.success && /user id is required|not authenticated|authentication/i.test(String(reply?.error || reply?.message || '')) && !gs.userId) {
          // another service may have signed the account in meanwhile: use that connection (12-02/03:
          // Daily Reward and Market signed each other out in the same second); else a brief sign-in
          // that the other services wait for instead of signing it out
          const late = GameSocket.borrow?.(userId);
          if (!late) await gs.register(userId, { signal, owner: 'Daily Reward', brief: true });
          reply = await (late || gs).call('dailyRewards:claim', { userId }, 'dailyRewards:claimResult', { signal });
        }
        if (!reply?.success) {
          const wait = retryAfterMs(reply);
          const message = reply?.error || 'claim refused';
          if (!quiet) this.log(account, 'warning', 'dw.refused', { error: message }, `Daily Reward could not be claimed · ${message}`);
          const delayMs = (wait || ERROR_RETRY_MS) + SAFETY_MS;
          this.setState(account.id, { status: 'waiting', tier, timerText: formatCountdown(delayMs / 1000), nextAt: new Date(this.now() + delayMs).toISOString(), error: message });
          return { delayMs, retry: true };
        }
        const claimedTier = tier || Number(reply.data?.currentTier) || null;
        const items = rewardText(reply.data?.rewards);
        this.log(account, 'success', 'dw.claimed', { tier: claimedTier, rewards: items },
          `Daily Reward${claimedTier ? ` Tier ${claimedTier}` : ''} collected${items ? ` · ${items}` : ''}`);
        this.claimTotal++;
        this.setState(account.id, { lastClaimAt: new Date(this.now()).toISOString() });
        if (reply.data?.isComplete || claimedTier >= 6) return this.holdUntilReset(account, 'completed', 6);
        await sleep(this.afterClaimMs, signal); // the game itself re-reads the progress 2 s after a claim
      }
      return { delayMs: ERROR_RETRY_MS, retry: true };
    } finally {
      try { gs.close(); } catch {}
    }
  }

  isPlaying(accountId) {
    return this.engine.states?.()?.[accountId]?.status === 'running';
  }

  // Is the account in a match right now (Quick Play, PVP…)? Unknown counts as no.
  async inMatch(userId, cookie, signal) {
    let sim = null;
    try {
      sim = await GameSocket.open({ createSocket: this.createSocket, path: '/simulation-socket/', cookie, signal, timeoutMs: 10000 });
      const r = await sim.ack('getUserActiveMatch', { userId }, { signal, timeoutMs: 8000 });
      return Boolean(r?.match);
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return false;
    } finally { try { sim?.close(); } catch {} }
  }

  async stop() {
    this.batch.flush();
    if (this.monitor) clearInterval(this.monitor);
    this.monitor = null;
    for (const worker of this.workers.values()) worker.controller.abort();
    this.workers.clear();
    this.group?.controller.abort();
    this.group = null;
  }
}

module.exports = { isKickError, isOutageError, DailyRewardService, parseCountdown, formatCountdown, nextDailyResetAt, waitMsOf, rewardText, retryAfterMs };
