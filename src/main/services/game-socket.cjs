const { io, noteCookie } = require('./sio.cjs');
const customer = require('./customer-guard.cjs');
// a switched-off feature of a Müşteri account (customer-guard.cjs) never reaches the game
function customerCheck(event, payload, socketUserId) {
  const why = customer.blockedEvent(event, (payload && typeof payload === 'object' && payload.userId) || socketUserId);
  if (why) throw new Error(why);
}

// The game's main socket (/socket/) answers most requests with a separate
// event instead of an ack, so one request is in flight at a time per socket:
// call() queues requests and resolves with the next matching reply event.
const SOCKET_URL = 'https://dreamteamph.com';
const DEFAULT_TIMEOUT_MS = 15000;

// Since the game update of 2026-12-01 the simulation and event sockets refuse every write
// (quickPlay, findPvpMatch, Boss, Ascent, Go-up, Tower, Friendly / Group, registerMultiplayer…)
// with "You are not logged in" unless that socket sent `register {userId}` — the game's own page
// does it on every (re)connect. A registration belongs to one socket and one user; no heartbeat
// is needed (1147 accounts failed 12-01..12-02 without it). Any new match mode gets it here.
const REGISTER_PATH = /^\/(simulation-socket|event-socket)\/$/;
const cookieUsers = new Map(); // session cookie -> userId (GameSessions tells)
function noteSession(cookie, userId) { if (cookie && userId) { cookieUsers.set(String(cookie), String(userId)); noteCookie(cookie, userId); } }
// Sends register now (if connected) and after every reconnect. `raw` is a socket.io socket.
function autoRegister(raw, userId) {
  if (!raw || !userId) return;
  const send = () => { try { raw.emit('register', { userId }); } catch {} };
  raw.__dtRegister = send; // ack() sends it again when a write still says "not logged in"
  raw.on('connect', send);
  if (raw.connected) send();
}
// The game takes a register a moment after it arrives: a write sent right behind it (a fresh or
// reconnected socket) is refused with "You are not logged in" although nothing is wrong
// (2026-12-04: 16 of 23 Elite Ascent accounts on their first start, ~1700 Go-up finds, PVP saw it
// first). Such a refusal did nothing in the game, so it is asked again after the register.
const NOT_LOGGED_IN = /not logged in/i;
// a session the game no longer knows (expired / ended cookie) answers "User not authenticated"
// (checked 2026-12-14 with a bogus cookie); GameSessions hears it and signs that account in again
const AUTH_LOST = /user not authenticated/i;
let authLostListener = null;
function noteReply(conn, data) {
  if (!authLostListener || !conn?.cookie || !data || typeof data !== 'object' || data.success !== false) return;
  if (!AUTH_LOST.test(String(data.error || data.message || ''))) return;
  try { authLostListener(conn.cookie); } catch {}
}
const notLoggedIn = r => Boolean(r && typeof r === 'object' && r.success === false && NOT_LOGGED_IN.test(String(r.error || r.message || '')));

function abortError() { const e = new Error('Aborted'); e.name = 'AbortError'; return e; }

class GameSocket {
  constructor(socket) {
    this.socket = socket;
    this.queue = Promise.resolve();
  }

  // A refused connection ("websocket error", many at once around the day turn: 300+ failed daily
  // routines and market jobs on 2026-11-14..17) is tried again a few times with a growing pause.
  static async open(options = {}) {
    const tries = options.retries ?? GameSocket.retries;
    for (let attempt = 0; ; attempt++) {
      try {
        await connectSlot(options.signal);
        try { return await GameSocket._openOnce(options); } finally { connectDone(); }
      } catch (error) {
        if (error?.name === 'AbortError' || attempt >= tries || !/could not connect|websocket error|xhr poll|transport|timed out/i.test(error?.message || '')) throw error;
        await new Promise((resolve, reject) => {
          const t = setTimeout(resolve, 1000 * (attempt + 1) + Math.floor(Math.random() * 1000));
          options.signal?.addEventListener('abort', () => { clearTimeout(t); reject(abortError()); }, { once: true });
        });
      }
    }
  }

  static _openOnce({ createSocket = (url, options) => io(url, options), path = '/socket/', cookie = null, userId = null, signal = null, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(abortError());
      // a signed-in socket of an account routed through another IP (net-routes.cjs) uses that route
      const agent = cookie && GameSocket.routeAgent ? GameSocket.routeAgent(userId || cookieUsers.get(String(cookie))) : null;
      const socket = createSocket(SOCKET_URL, {
        path, transports: ['websocket'], reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 5000,
        ...(cookie ? { withCredentials: true, extraHeaders: { Cookie: cookie } } : {}),
        ...(agent ? { agent } : {})
      });
      // a signed-in sim / event socket registers its user before the caller's first write
      if (REGISTER_PATH.test(path) && cookie) autoRegister(socket, userId || cookieUsers.get(String(cookie)));
      const timer = setTimeout(() => finish(new Error('Game socket connection timed out.')), timeoutMs);
      const onConnect = () => finish();
      const onError = error => finish(new Error(`Game socket could not connect: ${error?.message || error}`));
      const onAbort = () => finish(abortError());
      function finish(error) {
        clearTimeout(timer);
        socket.off('connect', onConnect);
        socket.off('connect_error', onError);
        signal?.removeEventListener('abort', onAbort);
        if (error) { socket.close(); reject(error); } else { const conn = new GameSocket(socket); conn.cookie = cookie; conn.path = path; resolve(conn); }
      }
      socket.on('connect', onConnect);
      socket.on('connect_error', onError);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  // Emits `event` and resolves with the payload of the next `replyEvent`.
  // `errorEvents` are the game's error answers for it (e.g. "enhance:itemError"
  // carrying "Please wait…"); they resolve as { success: false, ...payload }.
  async call(event, payload, replyEvent, options = {}) {
    customerCheck(event, payload, this.userId);
    if (this.kicked) await this._reclaimOnce(options.signal);
    let reply = await this._call(event, payload, replyEvent, options);
    for (let i = 0; rateLimited(reply) && i < GameSocket.rateRetries; i++) {
      await delay(GameSocket.rateWaitMs * 2 ** i, options.signal);
      reply = await this._call(event, payload, replyEvent, options);
    }
    if (rateLimited(reply)) throw rateError(event, reply);
    // 2026-12-28: "Player must unequip all items before selling" (Draft: 11 times on one player, he
    // stayed on the account and pushed it over the salary cap). Every listing goes through here:
    // the items come off once and the listing is sent again.
    if (event === 'market:sellPlayer' && reply?.success === false && /unequip/i.test(String(reply.message || reply.error || '')) && payload?.playerId) {
      await this._call('equipment:unequipSelected', { userId: payload.userId, playerId: payload.playerId }, 'equipment:unequipSelectedResult', { ...options, timeoutMs: 20000 }).catch(() => null);
      await delay(GameSocket.unequipGapMs, options.signal);
      reply = await this._call(event, payload, replyEvent, options);
    }
    return reply;
  }

  _call(event, payload, replyEvent, { timeoutMs = DEFAULT_TIMEOUT_MS, signal = null, errorEvents = [] } = {}) {
    const run = () => this._pace(signal).then(() => new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(abortError());
      const timer = setTimeout(() => finish(new Error(`No reply to ${event}.`)), timeoutMs);
      const onReply = data => finish(null, data);
      const onErrors = errorEvents.map(name => [name, data => finish(null, { success: false, ...(data && typeof data === 'object' ? data : { error: String(data) }), errorEvent: name })]);
      // after a duplicateLogin the game also drops the connection: that is a sign-in elsewhere,
      // not an outage (gameHealth must not pause every account for it)
      const onDisconnect = () => { const e = new Error(this.kicked ? 'Signed in elsewhere; the game closed this connection.' : 'Game socket disconnected.'); if (this.kicked) e.code = 'KICKED'; finish(e); };
      const onAbort = () => finish(abortError());
      const socket = this.socket;
      const conn = this;
      function finish(error, data) {
        if (!error) noteReply(conn, data);
        clearTimeout(timer);
        socket.off(replyEvent, onReply);
        for (const [name, fn] of onErrors) socket.off(name, fn);
        socket.off('disconnect', onDisconnect);
        signal?.removeEventListener('abort', onAbort);
        if (error) reject(error); else resolve(data);
      }
      for (const [name, fn] of onErrors) socket.on(name, fn);
      socket.on(replyEvent, onReply);
      socket.on('disconnect', onDisconnect);
      signal?.addEventListener('abort', onAbort, { once: true });
      if (payload === undefined) socket.emit(event); else socket.emit(event, payload);
    }));
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => {});
    return result;
  }

  // For events the server answers with an ack (/simulation-socket/, daily tasks).
  async ack(event, payload, { timeoutMs = DEFAULT_TIMEOUT_MS, signal = null } = {}) {
    customerCheck(event, payload, this.userId);
    if (this.kicked) await this._reclaimOnce(signal);
    let reply = await this._ack(event, payload, { timeoutMs, signal });
    for (let i = 0; rateLimited(reply) && i < GameSocket.rateRetries; i++) {
      await delay(GameSocket.rateWaitMs * 2 ** i, signal);
      reply = await this._ack(event, payload, { timeoutMs, signal });
    }
    if (rateLimited(reply)) throw rateError(event, reply);
    const register = this.socket.__dtRegister;
    for (let i = 0; register && event !== 'register' && notLoggedIn(reply) && i < GameSocket.registerRetries; i++) {
      register();
      await delay(GameSocket.registerWaitMs * (i + 1), signal);
      reply = await this._ack(event, payload, { timeoutMs, signal });
    }
    return reply;
  }

  // 2026-12-28 the game allows ~30 fast requests per connection, then "Please slow down" (a new
  // connection is not limited; ~3 a second never is): every connection keeps under it by itself
  // Only /socket/ is limited (live 12-28: 120 getUserActiveMatch at once on /simulation-socket/ all
  // answered in 0.4 s), so the shared match-end polls of 200 accounts are never slowed.
  _pace(signal) {
    const p = GameSocket.pace;
    if (!p || (this.path && this.path !== '/socket/')) return Promise.resolve();
    const now = Date.now();
    this._tokens = Math.min(p.burst, (this._tokens ?? p.burst) + ((now - (this._tokAt ?? now)) / 1000) * p.perSec);
    this._tokAt = now;
    this._tokens -= 1;
    return this._tokens >= 0 ? Promise.resolve() : delay((-this._tokens / p.perSec) * 1000, signal);
  }

  _ack(event, payload, { timeoutMs = DEFAULT_TIMEOUT_MS, signal = null } = {}) {
    return this._pace(signal).then(() => new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(abortError());
      const onAbort = () => reject(abortError());
      signal?.addEventListener('abort', onAbort, { once: true });
      this.socket.timeout(timeoutMs).emit(event, payload, (error, data) => {
        signal?.removeEventListener('abort', onAbort);
        if (error) reject(new Error(`No reply to ${event}.`)); else { noteReply(this, data); resolve(data); }
      });
    }));
  }

  // Writes on /socket/ (market remove/sell/claim) are tied to the user the
  // socket registered as; the session cookie alone answers "Authentication
  // required". Like the game page, this kicks an older /socket/ session of
  // the same account (it gets "duplicateLogin").
  // `owner` names the service (Market, Auto Buy…) for the kick report.
  // `brief`: a short job (Daily Reward claim, alliance donation) that closes within seconds. Another
  // service's register waits for it to close (at most BRIEF_HOLD_MS) instead of signing it out
  // (2026-12-02/03: Daily Reward and Market signed each other out in the same second, 22 kicks).
  async register(userId, { timeoutMs = 10000, signal = null, owner = null, brief = false } = {}) {
    this.userId = userId;
    if (owner) this.owner = owner;
    if (brief) this.brief = true;
    this._watchKicks();
    const held = registrants.get(String(userId));
    const left = held ? BRIEF_HOLD_MS - (Date.now() - held.at) : 0;
    if (held?.brief && held.gs !== this && !held.gs.closed && left > 0) await held.gs._closed(left, signal);
    registrants.set(String(userId), { owner: this.owner || 'App', gs: this, at: Date.now(), brief: Boolean(this.brief) });
    const reply = await this._call('register', { userId }, 'registrationSuccess', { timeoutMs, signal });
    this.kicked = null;
    return reply;
  }

  // A reading socket that registered one account after another (the bag reads, 2026-12-28):
  // the account is not held by it any more, so GameSocket.borrow does not hand it out.
  releaseUser(userId) {
    const r = registrants.get(String(userId));
    if (r?.gs === this) registrants.delete(String(userId));
  }

  // "duplicateLogin": another session registered the same account and this one no
  // longer gets answers. The kick is reported once; the next request signs in again.
  _watchKicks() {
    if (this._kickWatch) return;
    this._kickWatch = message => {
      if (this.closed) return;
      const last = registrants.get(String(this.userId));
      const by = last && last.gs !== this ? last.owner : null; // null: the game itself (a browser tab)
      this.kicked = { at: Date.now(), by };
      const key = `${this.userId}|${this.owner || 'App'}`;
      const recent = (kickTimes.get(key) || []).filter(t => Date.now() - t < KICK_WINDOW_MS);
      recent.push(Date.now());
      kickTimes.set(key, recent);
      kickListener?.({ userId: this.userId, owner: this.owner || 'App', by, count: recent.length, message: message?.message || message || null });
    };
    this.socket.on('duplicateLogin', this._kickWatch);
  }

  // Concurrent requests after a kick share one sign-in.
  _reclaimOnce(signal) {
    // a short job's connection (noReclaim) does not take the account back: that would sign the
    // other service out again (Daily Reward <-> Market, 11 kicks a day 12-02..12-03); it tries later
    if (this.noReclaim) return Promise.reject(Object.assign(new Error('Signed in elsewhere; the game closed this connection.'), { code: 'KICKED' }));
    this._reclaiming ||= this._reclaim(signal).finally(() => { this._reclaiming = null; });
    return this._reclaiming;
  }

  // Signs in again after a kick. Two services that keep taking the same account
  // from each other would kick each other forever, so repeated kicks wait longer
  // each time and, past a limit, this service stops taking the account back.
  async _reclaim(signal) {
    const kick = this.kicked;
    const key = `${this.userId}|${this.owner || 'App'}`;
    const count = (kickTimes.get(key) || []).filter(t => Date.now() - t < KICK_WINDOW_MS).length;
    if (count > KICK_GIVE_UP) {
      const error = new Error(`Signed in elsewhere${kick?.by ? ` by ${kick.by}` : ''} ${count} times in a few minutes; not signing in again to avoid a loop.`);
      error.code = 'KICK_LOOP';
      kickListener?.({ userId: this.userId, owner: this.owner || 'App', by: kick?.by || null, count, gaveUp: true });
      throw error;
    }
    if (count >= KICK_SLOW_AFTER) {
      const waitMs = Math.min(KICK_MAX_WAIT_MS, KICK_BASE_WAIT_MS * 2 ** (count - KICK_SLOW_AFTER));
      kickListener?.({ userId: this.userId, owner: this.owner || 'App', by: kick?.by || null, count, waitMs, slowed: true });
      await delay(waitMs, signal);
    }
    if (!this.socket.connected) {
      const socket = this.socket;
      // a stop does not wait for the reconnect (2026-11-09: Stop hung while Tower took main)
      await new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(abortError());
        const done = () => { clearTimeout(timer); socket.off('connect', ok); signal?.removeEventListener('abort', onAbort); };
        const ok = () => { done(); resolve(); };
        const onAbort = () => { done(); reject(abortError()); };
        const timer = setTimeout(() => { done(); reject(new Error('Game socket connection timed out.')); }, DEFAULT_TIMEOUT_MS);
        socket.once('connect', ok);
        signal?.addEventListener('abort', onAbort, { once: true });
        socket.connect();
      });
    }
    await this.register(this.userId, { signal });
  }

  // Seconds until this account may make its next market action (0 = now), read the
  // way the game's market pages do; null when the game does not answer.
  async marketCooldown({ signal = null, timeoutMs = 3000 } = {}) {
    const r = await this.call('market:checkCooldown', undefined, 'market:cooldownStatus', { signal, timeoutMs })
      .catch(error => { if (error?.name === 'AbortError') throw error; return null; });
    if (!r) return null;
    const left = Number(r.remainingTime) || 0;
    if (!r.onCooldown || left <= 0) return 0;
    return left > 600 ? left / 1000 : left; // the page counts it down in seconds
  }

  // resolves when close() is called or after `ms`
  _closed(ms, signal) {
    if (this.closed) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); resolve(); };
      const onAbort = () => { clearTimeout(timer); (this._closeWaiters || []).splice((this._closeWaiters || []).indexOf(done) >>> 0, 1); reject(abortError()); };
      const timer = setTimeout(done, ms);
      (this._closeWaiters ||= []).push(done);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  close() {
    this.closed = true;
    this.socket.close();
    for (const fn of this._closeWaiters?.splice(0) || []) fn();
  }
}

// Shared by every connection of the app: who signed each account in last.
const registrants = new Map(); // userId -> { owner, gs, at }
const kickTimes = new Map();   // `${userId}|${owner}` -> kick timestamps
const KICK_WINDOW_MS = 10 * 60 * 1000;
const KICK_SLOW_AFTER = 3;     // from the 3rd kick in 10 min, wait before signing in again
const KICK_GIVE_UP = 5;        // after the 5th, stop taking the account back
const KICK_BASE_WAIT_MS = 15000;
const KICK_MAX_WAIT_MS = 60000;
const BRIEF_HOLD_MS = 10000;   // a brief registration is waited for at most this long
let kickListener = null;

// 2026-12-28: the game answers fast reads with { success: false, rateLimited: true, message:
// "Too many requests. Please slow down." } — services took it for an empty roster (Bag → Anesthesia
// showed other injured players on every read). Waited out here, for every service.
// ("Too many requests. Try again in N seconds" after syntheses is not this: those services wait N s.)
const rateLimited = r => Boolean(r && typeof r === 'object' && r.success === false && (r.rateLimited === true || /please slow down/i.test(String(r.message || r.error || ''))));

// at most GameSocket.connectMax connections are being opened at once (2026-12-28: a relist of ~360
// accounts opened them all together; ~300 failed with "timed out" / "websocket error" and Quick Play
// and TK Transfer could not connect in those minutes either). Open ones are not limited.
let connecting = 0;
const connectWaiters = [];
function connectSlot(signal) {
  if (connecting < GameSocket.connectMax) { connecting++; return Promise.resolve(); }
  return new Promise((resolve, reject) => {
    const w = () => { signal?.removeEventListener('abort', onAbort); resolve(); };
    const onAbort = () => { const i = connectWaiters.indexOf(w); if (i >= 0) connectWaiters.splice(i, 1); reject(abortError()); };
    connectWaiters.push(w);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
function connectDone() { const next = connectWaiters.shift(); if (next) next(); else connecting = Math.max(0, connecting - 1); }

// still refused after the waits: an error, never an answer a service could take for "nothing there"
function rateError(event, reply) { const e = new Error(`${reply.message || reply.error || 'Too many requests.'} (${event})`); e.code = 'RATE_LIMITED'; return e; }

function delay(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => { clearTimeout(timer); reject(abortError()); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

// The connection another service registered for this account, if it is still live. A short
// job (the daily routine's alliance donation) uses it instead of registering again, which
// would sign that service out ("duplicateLogin", seen every day at 19:10 on Daily Reward).
GameSocket.borrow = userId => {
  const r = registrants.get(String(userId));
  const gs = r?.gs;
  return gs && !gs.closed && !gs.kicked && gs.socket?.connected !== false ? gs : null;
};

// `fn({ userId, owner, by, count, waitMs?, slowed? })` hears every kick (main.cjs logs it).
GameSocket.onKick = fn => { kickListener = fn; };
// `fn(cookie)` hears a reply that says the session is gone (main.cjs → GameSessions.authLost)
GameSocket.onAuthLost = fn => { authLostListener = typeof fn === 'function' ? fn : null; };
GameSocket._resetKicks = () => { registrants.clear(); kickTimes.clear(); };

// tries after a refused connection (tests that simulate an outage set 0)
GameSocket.retries = 3;
// a write refused with "not logged in" on a registering socket: register again, wait, ask again
GameSocket.registerRetries = 2;
GameSocket.registerWaitMs = 1500;
// a "Too many requests. Please slow down." answer: wait rateWaitMs, 2x, 4x … and ask again
GameSocket.rateRetries = 5;
GameSocket.rateWaitMs = 1000;
// per connection: a burst, then this many requests a second (measured: ~30 in 10 s, then refused; 2.5/s still refused after ~28, ~1.9/s never);
// the tests run without it
GameSocket.pace = process.env.NODE_TEST_CONTEXT ? null : { burst: 10, perSec: 1.8 };
// connections being opened at the same time
GameSocket.connectMax = 100;
// after an unequip the game is still busy with the items for a moment ("being processed by another operation")
GameSocket.unequipGapMs = process.env.NODE_TEST_CONTEXT ? 0 : 1500;

module.exports = { GameSocket, SOCKET_URL, autoRegister, noteSession, notLoggedIn };
