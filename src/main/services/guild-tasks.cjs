const { GameSocket } = require('./game-socket.cjs');
const { eachAtOnce, eachWithSocket } = require('./wide.cjs');
const { TradeGameAccount } = require('./trade-game-client.cjs');
const { OwnedSwap, isTemporaryError } = require('./owned-swap.cjs');

// Office → Lonca → Görevler (user 2026-12-31): the alliance task "Sign Free Agent" stayed open on
// some accounts every day. One button finishes it on every chosen alliance account:
//   1. TK under 50 → that account fails (no Scout player is that cheap).
//   2. Roster full (11) → one bench player (never a salary-1 player) is parked: equipment and skill
//      taken off, listed on the market at 999,999 TIX (OwnedSwap with its own park price).
//   3. A player the account's TK covers is signed from its own Scout, else from a friend's Scout
//      (a friend's board signs only in the last 10 minutes before it resets: waited up to 20 min).
//   4. The signed player is fired at once.
//   5. The parked player is taken back off the market, equipment and skill back on, lineup checked.
// The task state comes from getDailyTasks (anonymous, user id only): taskType ALLIANCE, key
// sign_free_agent (rewards: alliance contribution, member points, XP). The reward is claimed by the
// usual task claim (Auto Play every 10 min / Collect rewards), not here.
const TASK_KEY = 'sign_free_agent';
const MIN_TK = 50;
const ROSTER_MAX = 11;
const PARK_PRICE = 999999;
const LANES = 10;              // accounts worked on at once (each signs in: registered socket)
const READ_SOCKETS = 8;        // anonymous task reads
const SIGN_TRIES = 5;
const FRIEND_WAIT_MAX_MS = 20 * 60 * 1000;
const TIMEOUT_MS = 20000;
const FRIEND_WINDOW_S = 10 * 60;
const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(Object.assign(new Error('Stopped'), { name: 'AbortError' }));
  const t = setTimeout(resolve, ms);
  signal?.addEventListener?.('abort', () => { clearTimeout(t); reject(Object.assign(new Error('Stopped'), { name: 'AbortError' })); }, { once: true });
});
const salaryOf = p => Number(p?.signedSalary ?? p?.player?.salary ?? p?.player?.baseSalary);
const taskOf = reply => (Array.isArray(reply?.tasks) ? reply.tasks : []).find(t => t.task?.key === TASK_KEY) || null;
const stateOf = t => (t ? { inAlliance: true, progress: Number(t.progress) || 0, required: Number(t.task?.required) || 1, completed: Boolean(t.completed), claimed: Boolean(t.isClaimed) } : { inAlliance: false });
const msgOf = r => r?.message || r?.error || '?';

// A bench player to park: never a salary-1 player, never a temporary one (the game refuses to
// sell those); the fewest items to take off first, then the lowest salary.
function parkCandidates(squad) {
  return squad.filter(p => !p.slot && salaryOf(p) !== 1 && !p.isTemporary && !p.temporary)
    .sort((a, b) => (itemsOf(a) - itemsOf(b)) || (salaryOf(a) - salaryOf(b)));
}
const itemsOf = p => ['headbandInventoryId', 'jerseyInventoryId', 'pantsInventoryId', 'shoesInventoryId', 'sleevesInventoryId'].filter(k => p[k]).length + (p.skillContainerId ? 1 : 0);
// Scout players the account can pay, not already in its roster, cheapest first
const signable = (agents, funds, inRoster) => (agents || [])
  .filter(a => !a.isSigned && Number(a.baseSalary) > 0 && Number(a.baseSalary) <= funds && !inRoster.has(a.id))
  .sort((a, b) => Number(a.baseSalary) - Number(b.baseSalary));

class GuildTaskService {
  // members(): account ids in an alliance (Lonca scan); pauseAccounts(ids) → resume()
  constructor({ store, activity, sessions, createSocket, onChanged = () => {}, pauseAccounts = null, members = () => null, now = () => Date.now(), timing = {} }) {
    Object.assign(this, { store, activity, sessions, createSocket, onChanged, pauseAccounts, members, now });
    this.timing = { friendWaitMaxMs: FRIEND_WAIT_MAX_MS, ...timing };
    this.tasks = {};        // accountId -> { inAlliance, progress, required, completed, claimed }
    this.tasksAt = null;
    this.run = null;        // { status, startedAt, rows: { id: { state, message } }, ... }
    this.lastReport = null;
    this.controller = null;
  }
  _name(id) { return this.store.getAccounts?.().find(a => a.id === id)?.name || id; }
  _account(id) { return this.store.getAccounts?.().find(a => a.id === id); }
  _log(level, code, params, message, id = null) {
    this.activity?.add({ level, accountId: id, accountName: id ? this._name(id) : '', taskName: 'Guild tasks', code: `gt.${code}`, params, message });
  }
  snapshot() {
    return { running: Boolean(this.run && this.run.status === 'running'), run: this.run, tasks: this.tasks, tasksAt: this.tasksAt, lastReport: this.lastReport };
  }
  _changed() { try { this.onChanged(); } catch {} }
  _row(id, state, message = '', extra = {}) {
    if (!this.run) return;
    this.run.rows[id] = { ...(this.run.rows[id] || {}), state, message, ...extra };
    this._changed();
  }

  // ---- task state of the given accounts (anonymous, a few sockets) ----
  async readTasks(accountIds) {
    const prof = this.store.getAccountProfile?.()?.accounts || {};
    const ids = (accountIds || []).filter(id => prof[id]?.userId);
    await eachWithSocket(ids, () => GameSocket.open({ createSocket: this.createSocket, path: '/socket/' }), async (gs, id) => {
      const r = await gs.ack('getDailyTasks', { userId: prof[id].userId }, { timeoutMs: 12000 }).catch(() => null);
      if (Array.isArray(r?.tasks)) this.tasks[id] = stateOf(taskOf(r));
    }, { limit: READ_SOCKETS });
    this.tasksAt = new Date(this.now()).toISOString();
    this._changed();
    return this.snapshot();
  }

  // ---- run: the chosen alliance accounts whose task is not complete ----
  start(accountIds) {
    if (this.run?.status === 'running') throw new Error('Guild tasks are already running.');
    const members = this.members();
    const inAlliance = id => (members ? members.has(id) : true) && this.tasks[id]?.inAlliance !== false;
    const ids = [...new Set(accountIds || [])].filter(id => this._account(id));
    const go = ids.filter(id => inAlliance(id) && !this.tasks[id]?.completed);
    if (!go.length) throw new Error('No chosen account is in an alliance with the task still open.');
    this.controller = new AbortController();
    this.run = { status: 'running', startedAt: new Date(this.now()).toISOString(), accountIds: go, rows: Object.fromEntries(go.map(id => [id, { state: 'waiting', message: '' }])) };
    this._log('info', 'started', { accounts: go.length, skipped: ids.length - go.length }, `Guild tasks started · Sign Free Agent on ${go.length} account(s)${ids.length > go.length ? ` · ${ids.length - go.length} skipped (no alliance / already done)` : ''}`);
    this._changed();
    this.done = this._go(go, this.controller.signal);
    return this.snapshot();
  }
  stop() { this.controller?.abort(); }

  async _go(ids, signal) {
    const counts = { ok: 0, failed: 0, already: 0 };
    try {
      await eachAtOnce(ids, async id => {
        if (signal.aborted) { this._row(id, 'stopped'); return; }
        try {
          const r = await this._one(id, signal);
          counts[r === 'already' ? 'already' : 'ok']++;
          this._row(id, r === 'already' ? 'already' : 'done', '');
          this._log('success', 'accountDone', {}, 'Sign Free Agent done', id);
        } catch (error) {
          if (error?.name === 'AbortError' || signal.aborted) { this._row(id, 'stopped', error.parkLeft ? error.message : ''); if (error.parkLeft) this._log('error', 'failed', { error: error.message }, error.message, id); return; }
          counts.failed++;
          this._row(id, 'failed', error.message);
          this._log('error', 'failed', { error: error.message }, `Sign Free Agent: ${error.message}`, id);
        }
      }, LANES);
    } finally {
      const stopped = signal.aborted;
      this.run.status = stopped ? 'stopped' : 'done';
      this.run.endedAt = new Date(this.now()).toISOString();
      this.lastReport = { ...counts, stopped, at: this.run.endedAt };
      this._log(counts.failed ? 'warning' : 'success', 'finished', { ...counts, stopped }, `Guild tasks ${stopped ? 'stopped' : 'finished'} · ${counts.ok} done · ${counts.already} already done · ${counts.failed} failed`);
      await this.readTasks(ids).catch(() => {});
      this._changed();
    }
  }

  async _one(id, signal) {
    let resume = null, c = null;
    try {
      this._row(id, 'signingIn');
      if (this.pauseAccounts) resume = await this.pauseAccounts([id]).catch(() => null);
      c = await TradeGameAccount.open({ owner: 'Guild tasks', account: this._account(id), sessions: this.sessions, createSocket: this.createSocket, signal });
      const gs = c.conn, userId = c.userId;
      const task = stateOf(taskOf(await gs.ack('getDailyTasks', { userId }, { signal, timeoutMs: TIMEOUT_MS }).catch(() => null)));
      if (task.completed) return 'already';
      const funds = await c.funds();
      if (!(funds >= MIN_TK)) throw new Error(`TK ${Number.isFinite(funds) ? funds : '?'} · at least ${MIN_TK} TK is needed`);
      const swap = new OwnedSwap({ gs, userId, parkPrice: PARK_PRICE, log: (level, code, params, message) => { if (level === 'warning' || level === 'error') this.activity?.add({ level, accountId: id, accountName: this._name(id), taskName: 'Guild tasks', code, params, message }); } });
      let squad = await swap.squad();
      // where the player comes from, before anything is parked (a friend's board may need a wait)
      this._row(id, 'searching');
      const source = await this._source(gs, userId, funds, new Set(squad.map(p => p.playerId)), id, signal);
      let record = null;
      if (squad.length >= ROSTER_MAX) {
        this._row(id, 'parking');
        let last = 'no bench player that is not salary 1';
        for (const p of parkCandidates(squad).slice(0, 3)) {
          const r = await swap.prepare(p.playerId, p.player?.name || p.name || '');
          if (r.ok) { record = r.record; break; }
          last = r.message || r.reason;
          if (!isTemporaryError(r.message) && r.reason !== 'temporary') break;
        }
        if (!record) throw new Error(`Roster full and no player could be parked: ${last}`);
      }
      try {
        this._row(id, 'signing');
        const signed = await this._sign(gs, userId, source, signal);
        this._row(id, 'firing');
        await this._fire(gs, userId, swap, signed, signal);
      } finally {
        if (record) {
          this._row(id, 'restoring');
          const back = await swap.restore(record).catch(error => ({ ok: false, message: error.message }));
          if (!back.ok) {
            const error = new Error(`${record.name} is still on the market at ${PARK_PRICE} TIX: ${back.message || back.reason}`);
            error.parkLeft = true;
            throw error;
          }
        }
      }
      return 'done';
    } finally {
      try { c?.close(); } catch {}
      if (resume) { try { await resume(); } catch {} }
    }
  }

  // own Scout first; else friends' boards (open now, or the one opening first within 20 min)
  async _source(gs, userId, funds, inRoster, id, signal) {
    const own = await gs.ack('getFreeAgent', { userId }, { signal, timeoutMs: TIMEOUT_MS }).catch(() => null);
    const mine = signable(own?.freeAgents, funds, inRoster);
    if (mine.length) return { kind: 'own', cands: mine };
    const boot = await gs.ack('getFriendsBootstrap', { userId }, { signal, timeoutMs: TIMEOUT_MS }).catch(() => null);
    const friends = (boot?.friends || []).map(f => f.id).filter(Boolean);
    let soonest = null;
    for (const friendId of friends) {
      const b = await gs.ack('getFriendFreeAgents', { userId, friendId }, { signal, timeoutMs: TIMEOUT_MS }).catch(() => null);
      if (!b?.success) continue;
      const cands = signable(b.freeAgents, funds, inRoster);
      if (!cands.length) continue;
      const opensIn = Math.max(0, (Number(b.refreshesIn) || 0) - FRIEND_WINDOW_S) * 1000;
      if (!opensIn) return { kind: 'friend', friendId, cands };
      if (!soonest || opensIn < soonest.opensIn) soonest = { friendId, opensIn };
    }
    if (soonest && soonest.opensIn <= this.timing.friendWaitMaxMs) {
      this._row(id, 'waitFriend', '', { until: new Date(this.now() + soonest.opensIn).toISOString() });
      await sleep(soonest.opensIn + 5000, signal);
      const b = await gs.ack('getFriendFreeAgents', { userId, friendId: soonest.friendId }, { signal, timeoutMs: TIMEOUT_MS }).catch(() => null);
      const cands = signable(b?.freeAgents, funds, inRoster);
      if (cands.length) return { kind: 'friend', friendId: soonest.friendId, cands };
    }
    throw new Error(`No Scout player (own or a friend's) the account's ${funds} TK covers`);
  }

  async _sign(gs, userId, source, signal) {
    let last = 'refused';
    for (const a of source.cands.slice(0, SIGN_TRIES)) {
      const r = source.kind === 'own'
        ? await gs.ack('signFreeAgent', { userId, playerId: a.id }, { signal, timeoutMs: TIMEOUT_MS }).catch(e => ({ success: false, message: e.message }))
        : await gs.ack('signFriendFreeAgent', { userId, friendId: source.friendId, playerId: a.id }, { signal, timeoutMs: TIMEOUT_MS }).catch(e => ({ success: false, message: e.message }));
      if (r?.success) { await sleep(400, signal); return { playerId: r.revealedPlayer?.id || a.id, name: r.revealedPlayer?.name || a.visualName || a.name || '?' }; }
      last = msgOf(r);
      if (/roster|full|maximum/i.test(last)) break;
    }
    throw new Error(`No Scout player could be signed: ${last}`);
  }

  // fired at once; a signing that landed in the starting five goes to the bench first
  async _fire(gs, userId, swap, signed, signal) {
    let r = null;
    for (let i = 0; i < 4; i++) {
      r = await gs.ack('firePlayer', { userId, playerId: signed.playerId }, { signal, timeoutMs: TIMEOUT_MS }).catch(e => ({ success: false, message: e.message }));
      if (r?.success) return;
      if (/starter|starting|bench/i.test(msgOf(r)) && i === 0) { await swap.benchFor(signed.playerId).catch(() => null); continue; }
      if (/being processed|another operation|too many|slow down/i.test(msgOf(r))) { await sleep(1500 * (i + 1), signal); continue; }
      break;
    }
    throw new Error(`${signed.name} was signed but could not be fired: ${msgOf(r)}`);
  }
}

module.exports = { GuildTaskService, parkCandidates, signable, stateOf, taskOf, TASK_KEY, MIN_TK, PARK_PRICE, ROSTER_MAX };
