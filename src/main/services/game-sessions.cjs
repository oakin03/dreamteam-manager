// Session cookie + user id per account, read once per app run (an HTTP sign in, the
// browser login only when the game refuses that) and shared by every socket-based service, so
// an account never signs in twice for Market and Tournament.
//
// Many accounts (user 2026-11-25, 1141 accounts): every background service signed in all
// accounts at the same moment, the burst made the HTTP sign ins time out, and ~1000 accounts
// fell back to the Chromium login, 2 at a time — hours of queue that Market and Daily Quiz
// waited behind ("141 hesap kayıtlıyken çalışıyor, 1141 kayıtlıyken çalışmıyor"). Now:
// - HTTP sign ins run HTTP_CONCURRENCY at a time;
// - a busy / timed-out / dropped sign in is tried again over HTTP, never sent to Chromium;
//   Chromium is only for a sign in the game answered and refused;
// - the services the user starts (Market, Quiz, Auto Buy…) sign in before background ones.
const LOGIN_CONCURRENCY = 2;   // Chromium logins at a time
const HTTP_CONCURRENCY = 20;   // HTTP sign ins at a time
const HTTP_TRIES = 4;
const RETRY_WAIT_MS = [2000, 5000, 10000];
const FAIL_LOG_EVERY_MS = 60 * 1000;
// services that run by themselves over every account: they wait behind the user's own jobs
const BACKGROUND = new Set(['session', 'daily-reward', 'daily-routine', 'daily-slot', 'rotation', 'cheer', 'props', 'friends', 'office', 'magic-team', 'scout-hunter']);
const fs = require('fs');
const { httpLogin, checkSession: checkSessionHttp } = require('./http-login.cjs');
// Saved sessions (Cloudflare on the login, 2026-12-14): every sign in now costs a Turnstile token,
// so the cookies are kept on disk (encrypted) and an app start reuses them after one session read
const SAVE_DELAY_MS = 5000;
function abortError() { const e = new Error('Aborted'); e.name = 'AbortError'; return e; }
const FEW_WAITING = 3; // a job with fewer sign ins waiting than this goes first
const SAVED_MAX_AGE_MS = 20 * 24 * 60 * 60 * 1000;
// a session in use is read again once a day (user 2026-12-14: "oturum düşerse nereden bilecek"):
// the game moves its 30-day expiry forward, a session it no longer knows is dropped and that
// account signs in again the next time a job needs it
const RECHECK_EVERY_MS = 60 * 60 * 1000;
const RECHECK_AGE_MS = 24 * 60 * 60 * 1000;
// a reply "User not authenticated" (user 2026-12-14: "farkedilince hemen anahtar alsın"): the
// session is read once; when the game no longer knows it, the account signs in again right away
const AUTH_LOST_GAP_MS = 2 * 60 * 1000;
const AUTH_LOG_DELAY_MS = 30 * 1000;
const { noteSession } = require('./game-socket.cjs');

// A sign in that did not get an answer (busy server, time out, dropped connection, an error
// page instead of JSON) — not a refusal of the account.
function isTransient(error) {
  if (error?.transient) return true;
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return true;
  return /fetch failed|timed? ?out|timeout|ECONN|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket|network|busy|Unexpected token|JSON|no csrf/i.test(error?.message || '');
}

class GameSessions {
  constructor({ browserService, credentials, accountProfile = null, httpLogin: login = httpLogin, checkSession = checkSessionHttp, savePath = null, activity = null, retryWaits = RETRY_WAIT_MS, routeFetch = null, onNewLogin = null }) {
    this.httpLogin = login;
    this.onNewLogin = onNewLogin; // accountId → a new sign in with the password (counted per IP)
    this.checkSession = checkSession;
    // IP routes (net-routes.cjs): accountId → a fetch through its route, or null for the home IP
    this.routeFetch = routeFetch;
    this.savePath = savePath;
    // the key first: read before it, the encrypted file did not parse and every start signed
    // every account in again (user 2026-12-14: 135 saved sessions, none used after a restart)
    this.credentials = credentials;
    this.saved = this._loadSaved(); // accountId -> { userId, cookieHeader, at }
    this.saveTimer = null;
    this.checkedAt = new Map(); // accountId -> when the game last confirmed the session
    this.recheckTimer = null;
    this.rechecking = false;
    this.authLostAt = new Map(); // accountId -> last time a lost session was looked at
    this.reSigned = 0;
    this.reSignTimer = null;
    this.browser = browserService;
    this.credentials = credentials;
    this.accountProfile = accountProfile;
    this.activity = activity;
    this.retryWaits = retryWaits;
    this.cache = new Map();   // accountId -> { userId, cookieHeader }
    this.pending = new Map(); // accountId -> Promise
    this.active = 0;
    this.waiters = [];
    this.httpActive = 0;
    this.httpQueue = { high: [], low: [] };
    this.httpWaiter = new Map(); // accountId -> its place in httpQueue.low (moved up when the user's job asks)
    this.failCount = 0;
    this.failLoggedAt = 0;
  }

  async _slot() {
    if (this.active < LOGIN_CONCURRENCY) { this.active++; return; }
    await new Promise(resolve => this.waiters.push(resolve));
    this.active++;
  }

  _release() {
    this.active--;
    this.waiters.shift()?.();
  }

  // An HTTP sign in place; the slot is handed straight to the next waiter (user's jobs first).
  // A job with few accounts waiting (one account's synthesis, a click on one row) goes before the
  // big ones (user 2026-12-14: a customer's synthesis waited behind ~180 sign ins of other jobs,
  // ~9 min, every sign in costs a Cloudflare token now)
  async _httpSlot(accountId, low) {
    if (this.httpActive < HTTP_CONCURRENCY) { this.httpActive++; return; }
    await new Promise(resolve => {
      const owner = this.ownerOf?.get(accountId) || '';
      const w = { resolve, accountId, owner };
      if (low) { this.httpQueue.low.push(w); this.httpWaiter.set(accountId, w); return; }
      this._enqueueHigh(w);
    });
  }

  _enqueueHigh(w) {
    const q = this.httpQueue.high;
    // how many sign ins this job has under way (running or in line), not only the queued ones
    let same = 0;
    for (const id of this.pending.keys()) if (this.ownerOf?.get(id) === w.owner) same++;
    if (w.owner && same < FEW_WAITING) {
      w.few = true;
      const at = q.findIndex(x => !x.few);
      q.splice(at < 0 ? q.length : at, 0, w);
    } else q.push(w);
  }

  _httpRelease() {
    const next = this.httpQueue.high.shift() || this.httpQueue.low.shift();
    if (!next) { this.httpActive--; return; }
    if (this.httpWaiter.get(next.accountId) === next) this.httpWaiter.delete(next.accountId);
    next.resolve();
  }

  // a job of the user's asks for an account a background service is still waiting to sign in
  _boost(accountId) {
    const w = this.httpWaiter.get(accountId);
    if (!w) return;
    const i = this.httpQueue.low.indexOf(w);
    if (i >= 0) { this.httpQueue.low.splice(i, 1); w.owner = this.ownerOf?.get(accountId) || w.owner; this._enqueueHigh(w); }
    this.httpWaiter.delete(accountId);
  }

  _noteFailure(error) {
    this.failCount++;
    const now = Date.now();
    if (!this.activity || now - this.failLoggedAt < FAIL_LOG_EVERY_MS) return;
    this.failLoggedAt = now;
    const count = this.failCount;
    this.failCount = 0;
    const msg = String(error?.message || error).slice(0, 160);
    this.activity.add({ level: 'warning', accountId: null, accountName: '', taskName: 'Sign in', code: 'gs.httpRetry', params: { count, error: msg }, message: `Sign in did not get an answer · ${count} time(s) in the last minute · trying again (${msg})` });
  }

  _sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

  _loadSaved() {
    const map = new Map();
    if (!this.savePath) return map;
    try {
      const raw = fs.readFileSync(this.savePath, 'utf8');
      const data = JSON.parse(this.credentials?.decryptSecret ? this.credentials.decryptSecret(raw) : raw);
      const now = Date.now();
      for (const [id, s] of Object.entries(data || {})) if (s?.userId && s?.cookieHeader && now - (s.at || 0) < SAVED_MAX_AGE_MS) map.set(id, s);
    } catch {}
    return map;
  }

  _keep(accountId, session) {
    this.checkedAt.set(accountId, Date.now());
    if (!this.savePath) return;
    this.saved.set(accountId, { userId: session.userId, cookieHeader: session.cookieHeader, at: Date.now() });
    this._saveSoon();
  }

  _saveSoon() {
    if (!this.savePath || this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this.flush(); }, SAVE_DELAY_MS);
    this.saveTimer.unref?.();
  }

  flush() {
    if (!this.savePath) return;
    try {
      const text = JSON.stringify(Object.fromEntries(this.saved));
      const out = this.credentials?.encryptSecret ? this.credentials.encryptSecret(text) : text;
      fs.writeFileSync(`${this.savePath}.tmp`, out);
      fs.renameSync(`${this.savePath}.tmp`, this.savePath);
    } catch {}
  }

  startRecheck() {
    if (this.recheckTimer) return;
    this.recheckTimer = setInterval(() => { this.recheck().catch(() => {}); }, RECHECK_EVERY_MS);
    this.recheckTimer.unref?.();
  }

  stopRecheck() { clearInterval(this.recheckTimer); this.recheckTimer = null; }

  // sessions in use not confirmed for a day: one session read each, 20 at a time behind every sign in
  async recheck({ now = Date.now() } = {}) {
    if (this.rechecking) return { checked: 0, dropped: 0 };
    this.rechecking = true;
    let checked = 0, dropped = 0;
    try {
      const due = [...this.cache.keys()].filter(id => now - (this.checkedAt.get(id) || 0) >= RECHECK_AGE_MS && !this.pending.has(id));
      let next = 0;
      const worker = async () => {
        while (next < due.length) {
          const id = due[next++];
          const session = this.cache.get(id);
          if (!session) continue;
          await this._httpSlot(id, true);
          let fresh;
          try { fresh = await this.checkSession(session, this._via(id)); } catch { fresh = undefined; } finally { this._httpRelease(); }
          if (fresh === undefined) continue; // no answer: next hour
          checked++;
          if (this.cache.get(id) !== session) continue; // signed in again meanwhile
          if (fresh) { this.cache.set(id, fresh); noteSession(fresh.cookieHeader, fresh.userId); this._keep(id, fresh); }
          else { dropped++; this.invalidate(id); }
        }
      };
      await Promise.all(Array.from({ length: Math.min(HTTP_CONCURRENCY, due.length) }, worker));
    } finally { this.rechecking = false; }
    if (dropped) this.activity?.add({ level: 'info', accountId: null, accountName: '', taskName: 'Sign in', code: 'gs.sessionsDropped', params: { count: dropped }, message: `The game ended the session of ${dropped} account(s) · they sign in again when a job needs them` });
    return { checked, dropped };
  }

  // A socket reply said the session is gone. `accountOf(id)` gives the account record to sign in.
  async authLost(cookie, accountOf) {
    let id = null;
    for (const [k, s] of this.cache) if (s.cookieHeader === cookie) { id = k; break; }
    if (!id) return false;
    const now = Date.now();
    if (now - (this.authLostAt.get(id) || 0) < AUTH_LOST_GAP_MS) return false;
    this.authLostAt.set(id, now);
    const session = this.cache.get(id);
    let fresh;
    try { fresh = await this.checkSession(session, this._via(id)); } catch { return false; } // no answer: not a lost session
    if (this.cache.get(id) !== session) return false;
    if (fresh) { this.cache.set(id, fresh); noteSession(fresh.cookieHeader, fresh.userId); this._keep(id, fresh); return false; }
    this.invalidate(id);
    const account = accountOf?.(id);
    if (!account) return true;
    try { await this.get(account, { owner: 'relogin' }); this._noteReSign(); } catch {}
    return true;
  }

  _noteReSign() {
    this.reSigned++;
    if (this.reSignTimer || !this.activity) return;
    this.reSignTimer = setTimeout(() => {
      this.reSignTimer = null;
      const count = this.reSigned; this.reSigned = 0;
      this.activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Sign in', code: 'gs.reSigned', params: { count }, message: `The game had ended the session of ${count} account(s) · they signed in again` });
    }, AUTH_LOG_DELAY_MS);
    this.reSignTimer.unref?.();
  }

  _via(accountId) { const f = this.routeFetch?.(accountId); return f ? { fetchImpl: f, tokenRoute: f.proxyUrl || null } : undefined; }

  // a session kept from an earlier run: one /api/auth/session read; null when it is gone
  // No answer (the internet / the game is down; 2026-12-14 after a power cut ~220 accounts fell back
  // to a new sign in with a Cloudflare token each while their saved sessions were still good): asked
  // again a few times; still no answer → the sign in fails as "no answer" (a new sign in would not get
  // one either) and the saved session stays for the next request.
  async _fromSaved(account, low) {
    for (let attempt = 1; ; attempt++) {
      const saved = this.saved.get(account.id);
      if (!saved) return null;
      await this._httpSlot(account.id, low);
      try {
        const session = await this.checkSession(saved, this._via(account.id));
        if (session) return session;
        this.saved.delete(account.id); this._saveSoon();
        return null;
      } catch (error) {
        this._noteFailure(error);
        if (attempt >= HTTP_TRIES) throw new Error(`Sign in got no answer from the game (${error?.message || error}).`);
      } finally {
        this._httpRelease();
      }
      await this._sleep(this.retryWaits[Math.min(attempt - 1, this.retryWaits.length - 1)] + Math.floor(Math.random() * 1000));
    }
  }

  // HTTP sign in, HTTP_TRIES times when the game does not answer. Throws `{ refused: true }`
  // when the game answered and refused (then the Chromium login is worth a try).
  async _http(account, low) {
    const password = this.credentials.decryptSecret(account.passwordEncrypted);
    for (let attempt = 1; ; attempt++) {
      await this._httpSlot(account.id, low);
      try {
        return await this.httpLogin(account.login, password, this._via(account.id));
      } catch (error) {
        if (!isTransient(error)) { error.refused = true; throw error; }
        this._noteFailure(error);
        if (attempt >= HTTP_TRIES) throw error;
      } finally {
        this._httpRelease();
      }
      await this._sleep(this.retryWaits[Math.min(attempt - 1, this.retryWaits.length - 1)] + Math.floor(Math.random() * 1000));
    }
  }

  // { userId, cookieHeader } for the account; `log(level, message)` receives login steps.
  // `signal`: the caller stops waiting (a Stop while the sign in is still in line); the sign in
  // itself goes on and its session is kept for the next request
  async get(account, { log = () => {}, owner = 'session', signal = null } = {}) {
    if (signal) {
      if (signal.aborted) throw abortError();
      const p = this.get(account, { log, owner });
      return new Promise((resolve, reject) => {
        const onAbort = () => reject(abortError());
        signal.addEventListener('abort', onAbort, { once: true });
        p.then(v => { signal.removeEventListener('abort', onAbort); resolve(v); }, e => { signal.removeEventListener('abort', onAbort); reject(e); });
      });
    }
    const cached = this.cache.get(account.id);
    if (cached) return cached;
    if (!this.pending.has(account.id) || !BACKGROUND.has(owner)) (this.ownerOf ||= new Map()).set(account.id, owner);
    const low = BACKGROUND.has(owner);
    if (this.pending.has(account.id)) {
      if (!low) this._boost(account.id);
      return this.pending.get(account.id);
    }
    const promise = (async () => {
      try {
        // HTTP sign in first: no Chromium, no slot to wait for (user 2026-10-31: less RAM, and
        // the browser login timed out when many accounts started together)
        const kept = this.saved.has(account.id) ? await this._fromSaved(account, low) : null;
        if (kept) {
          this.cache.set(account.id, kept);
          noteSession(kept.cookieHeader, kept.userId);
          this._keep(account.id, kept);
          return kept;
        }
        try {
          const session = await this._http(account, low);
          try { this.onNewLogin?.(account.id); } catch {}
          this.cache.set(account.id, session);
          this._keep(account.id, session);
          noteSession(session.cookieHeader, session.userId);
          this.accountProfile?.merge?.(account.id, { userId: session.userId });
          return session;
        } catch (error) {
          // no answer from the game: the next request tries again; Chromium would not do better
          if (!error?.refused) throw new Error(`Sign in got no answer from the game (${error?.message || error}).`);
          log('warning', `Sign in without a browser failed (${error.message}) · trying with Chromium.`);
        }
        await this._slot();
        try {
          const result = await this.browser.authenticate(account, {
            login: account.login,
            password: this.credentials.decryptSecret(account.passwordEncrypted)
          }, { visible: false, keepOpen: false, owner: `${owner}:${account.id}`, log });
          if (!result?.userId || !result?.cookieHeader) throw new Error('Session or user ID could not be read.');
          const session = { userId: result.userId, cookieHeader: result.cookieHeader };
          try { this.onNewLogin?.(account.id); } catch {}
          this.cache.set(account.id, session);
          this._keep(account.id, session);
          noteSession(session.cookieHeader, session.userId);
          this.accountProfile?.merge?.(account.id, { userId: session.userId });
          return session;
        } finally {
          this._release();
        }
      } finally {
        this.pending.delete(account.id);
        this.httpWaiter.delete(account.id);
      }
    })();
    this.pending.set(account.id, promise);
    return promise;
  }

  // A session read elsewhere (bulk account creation signs in over HTTP).
  seed(accountId, session) {
    if (!session?.userId || !session?.cookieHeader) return;
    this.cache.set(accountId, { userId: session.userId, cookieHeader: session.cookieHeader });
    this._keep(accountId, session);
    noteSession(session.cookieHeader, session.userId);
    this.accountProfile?.merge?.(accountId, { userId: session.userId });
  }

  peek(accountId) { return this.cache.get(accountId) || null; }
  invalidate(accountId) { this.cache.delete(accountId); this.checkedAt.delete(accountId); if (this.saved.delete(accountId)) this._saveSoon(); }
}

module.exports = { GameSessions, isTransient, HTTP_CONCURRENCY };
