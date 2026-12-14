const { GameSocket } = require('./game-socket.cjs');

// One shared "is the game reachable?" state for every automation. When a service sees
// a connection error it reports it here; from then on ONE anonymous connection probes
// the game every 2 minutes while the services wait (instead of every account retrying
// on its own every few seconds). When the probe connects, everybody continues.
// Seen 2026-10-23 04:00–04:04 TR: the whole game was unreachable for a few minutes.
const PROBE_MS = 2 * 60 * 1000;
// User 2026-12-04: first QUICK_TRIES quick checks QUICK_MS apart (services wait meanwhile, no banner);
// only when all of them fail the yellow banner shows and the 2-minute checks start.
const QUICK_MS = 5000;
const QUICK_TRIES = 5;

const NET_ERROR = /could not connect|websocket error|socket disconnected|disconnected|connection timed out|xhr poll|transport (close|error)|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|network/i;
function isNetError(error) { if (error?.code === 'KICKED' || error?.code === 'KICK_LOOP') return false; return NET_ERROR.test(String(error?.message || error || '')); }

function abortError() { const e = new Error('Aborted'); e.name = 'AbortError'; return e; }

class GameHealth {
  constructor({ activity, onChanged, createSocket, now = () => Date.now(), probeMs = PROBE_MS, quickMs = QUICK_MS, quickTries = QUICK_TRIES } = {}) {
    Object.assign(this, { activity, onChanged, createSocket, now, probeMs, quickMs, quickTries });
    this.checking = false;
    this.quickLeft = 0;
    this.down = false;
    this.downSince = null;
    this.lastError = null;
    this.waiters = new Set();
    this.timer = null;
  }

  // `down` (the banner) only after the quick checks failed; `checking` while they run
  snapshot() { return { down: this.down && !this.checking, checking: this.checking, downSince: this.downSince, lastError: this.lastError, nextProbeAt: this.checking ? null : (this.nextProbeAt || null) }; }
  isDown() { return this.down; }

  // A service saw a connection problem. Only the first report starts the probing.
  reportDown(source, error) {
    if (this.down) return;
    this.down = true;
    this.downSince = new Date(this.now()).toISOString();
    this.lastError = String(error?.message || error || '');
    this.source = source;
    this.checking = this.quickTries > 0;
    this.quickLeft = this.quickTries;
    if (!this.checking) this._declareDown();
    this.onChanged?.();
    this._schedule();
  }

  _declareDown() {
    this.checking = false;
    try { this.onDeclaredDown?.(); } catch {} // the maintenance option (main.cjs)
    this.activity?.add({ level: 'warning', accountId: null, accountName: '', taskName: 'Game', code: 'gh.down', params: { source: this.source, error: this.lastError }, message: `The game is not reachable (${this.source}: ${this.lastError}) · checking every 2 minutes with one connection` });
  }

  _schedule() {
    clearTimeout(this.timer);
    const ms = this.checking ? this.quickMs : this.probeMs;
    this.nextProbeAt = new Date(this.now() + ms).toISOString();
    this.timer = setTimeout(() => this._probe(), ms);
    this.timer.unref?.();
  }

  async _probe() {
    let ok = false;
    try {
      const conn = await GameSocket.open({ createSocket: this.createSocket, timeoutMs: 15000 });
      try { ok = Boolean(await conn.call('getServerTime', undefined, 'serverTime', { timeoutMs: 10000 }).then(() => true, () => true)); } finally { conn.close(); }
    } catch { ok = false; }
    if (!ok) {
      if (this.checking && --this.quickLeft <= 0) this._declareDown(); // 5 quick checks failed: banner + 2-minute checks
      this._schedule(); this.onChanged?.(); return;
    }
    const quick = this.checking;
    this.checking = false;
    const minutes = Math.max(1, Math.round((this.now() - Date.parse(this.downSince)) / 60000));
    this.down = false;
    this.downSince = null;
    this.nextProbeAt = null;
    if (!quick) this.activity?.add({ level: 'success', accountId: null, accountName: '', taskName: 'Game', code: 'gh.up', params: { minutes }, message: `The game is reachable again (after ~${minutes} min) · automations continue` });
    for (const w of this.waiters) w();
    this.waiters.clear();
    if (!quick) { try { this.onBack?.(); } catch {} }
    this.onChanged?.();
  }

  // 'Şimdi tekrar dene' (user 2026-11-20): probe right away instead of waiting for the next check.
  async probeNow() {
    if (!this.down) return this.snapshot();
    if (this.probing) return this.snapshot();
    this.probing = true;
    clearTimeout(this.timer);
    try { await this._probe(); } finally { this.probing = false; }
    return this.snapshot();
  }

  // Resolves at once when the game is up, otherwise when the probe gets through.
  waitUp(signal) {
    if (!this.down) return Promise.resolve();
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(abortError());
      const done = () => { signal?.removeEventListener('abort', onAbort); resolve(); };
      const onAbort = () => { this.waiters.delete(done); reject(abortError()); };
      this.waiters.add(done);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  shutdown() { clearTimeout(this.timer); }
}

module.exports = { GameHealth, isNetError };
