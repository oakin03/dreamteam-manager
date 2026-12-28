const { GameSocket } = require('./game-socket.cjs');
const { WIDE, eachAtOnce, eachWithSocket } = require('./wide.cjs');
const { OwnedSwap } = require('./owned-swap.cjs');
const { RunSummary } = require('./run-summary.cjs');

// per-sale / per-listing entries are only counted; a job's end writes ONE summary line (30 min at most when no job end comes)
const SUMMARY_MAP = {
  'mk.claimed': 'claimed', 'mk.relisted': 'relisted',
  'mk.claimFailed': { fail: p => p.message, who: p => p.name },
  'mk.relistOwned': { fail: p => p.message, who: p => p.name },
  'mk.relistRemoveFailed': { fail: p => p.message, who: p => p.name },
  'mk.relistSellFailed': { fail: p => p.message, who: p => p.name }
};

// Market (City -> Market building) without a browser: everything below is the
// game's own /socket/ traffic, captured from the page.
//   market:getMyPlayerListings {userId, page, search:'', basePlayersOnly:false}
//                                  -> market:myPlayerListingsData {tickets[8], total}
//   market:settleTicket {ticketId}  -> market:settleResult {success, paymentMode, payout, fee}   (Claim)
//   market:cancelPlayerListing {userId, ticketId} -> cancelResult {success, playerId | message} (Remove)
//   market:sellPlayer {userId, playerId, price, paymentMode} -> market:sellResult {success | message}
//   getUserBasicInfo {userId}      -> userBasicInfo {autoPKTickets (APK), ticket (TIX), funds (TK), level}
// Every write may answer "Please wait N seconds…" with `retryAfter`; the call
// is repeated after that wait. Removing a listing fails with "You already own
// this player." while the same player is already in the roster.
const { pageCount } = require('./market-pages.cjs');
const ACCOUNT_CONCURRENCY = WIDE; // every account at once (user 2026-11-11)
const ACCOUNT_TIMEOUT_MS = 2 * 60 * 1000; // a scan / claim of one account is given up after this
// Reading listings (scan, claim's first look, relist load) needs no sign-in: market:getMyPlayerListings
// answers an anonymous socket for any userId (checked live 2026-12-03). Its replies carry neither the
// user nor the page and come back out of order when several are in flight (56-76 of 80 mismatched
// live), so each socket has ONE request in flight; READ_SOCKETS sockets share all accounts.
// Live 2026-12-03, 300 accounts / 342 pages: 24 sockets 5.0 s, 40 sockets 4.0 s (incl. ~1 s connect).
const READ_SOCKETS = 80; // 2026-12-28: ~1.8 requests a second per connection (game-socket pace)
const READ_ATTEMPTS = 3;
const MAX_ATTEMPTS = 5;
const CURRENCY = { APK_TICKET: 'APK', TICKET: 'TIX' };
const PAYMENT_MODE = { APK: 'APK_TICKET', TIX: 'TICKET' };

function abortError() { const e = new Error('Aborted'); e.name = 'AbortError'; return e; }
// Before a market write: wait as long as the game says the account's market cooldown
// lasts, instead of being refused and trying again.
async function waitCooldown(gs, signal) {
  if (!gs?.marketCooldown) return;
  const sec = await gs.marketCooldown({ signal });
  if (sec > 0) await sleep(sec * 1000 + 250, signal);
}

function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(abortError()); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

// A few anonymous /socket/ connections; each read goes to the least busy one (GameSocket.call keeps
// one request in flight per socket). A socket that failed or timed out is dropped: its late reply
// must not answer the next request queued on it.
class ReadPool {
  constructor(open, size) {
    this.open = open;
    this.lanes = Array.from({ length: Math.max(1, size) }, () => ({ gs: null, opening: null, load: 0 }));
    this.closed = false;
  }
  async call(event, payload, replyEvent, options = {}) {
    let lastError = null;
    for (let attempt = 1; attempt <= READ_ATTEMPTS; attempt++) {
      if (this.closed || options.signal?.aborted) throw abortError();
      let lane = this.lanes[0];
      for (const l of this.lanes) if (l.load < lane.load) lane = l;
      lane.load++;
      try {
        const gs = lane.gs || await (lane.opening ||= this.open().then(x => { if (this.closed) { try { x.close(); } catch {} throw abortError(); } return (lane.gs = x); }, e => { lane.opening = null; throw e; }));
        return await gs.call(event, payload, replyEvent, options);
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        lastError = error;
        if (lane.gs) { try { lane.gs.close(); } catch {} lane.gs = null; lane.opening = null; }
      } finally { lane.load--; }
    }
    throw lastError;
  }
  close() {
    this.closed = true;
    for (const lane of this.lanes) { try { lane.gs?.close(); } catch {} lane.gs = null; }
  }
}

function listingRow(ticket, accountId) {
  const player = ticket?.player || {};
  const salary = Number(ticket?.signedSalary);
  const base = Number(player.newBaseSalary);
  const hasBase = Number.isFinite(base) && base > 0;
  return {
    ticketId: ticket.id,
    playerId: ticket.playerId || player.id || null,
    accountId,
    name: String(player.visualName || player.name || '').trim(),
    grade: player.rating ? String(player.rating).toUpperCase() : null,
    position: player.position || null,
    salary: Number.isFinite(salary) ? salary : null,
    base: hasBase ? base : null,
    basePct: hasBase && Number.isFinite(salary) ? Math.round(((salary - base) / base) * 1000) / 10 : null,
    price: Number(ticket.price),
    currency: CURRENCY[ticket.paymentMode] || ticket.paymentMode || null,
    status: ticket.status || null,
    createdAt: ticket.createdAt || null
  };
}

const countBy = (rows, status) => rows.filter(row => row.status === status).length;

// Listings expire every day at 00:05 Manila = 19:05 Turkey time (UTC+3, no DST) = 16:05 UTC (the game's
// rule text "Unsold listings expire daily at 12:05 AM"; it was 16:10 here, which turned a listing made between
// 19:05 and 19:10 into "stock" the next day, user 2026-11-17).
const DAY_MS = 24 * 60 * 60 * 1000;
// "Item is currently being processed by another operation": the game works on one player (the
// same player on many accounts) one operation at a time, a short while each. Every account tries at
// once; a busy answer waits a short RANDOM time (so the accounts do not hit the game together again)
// and tries again, for up to about a minute (user 2026-12-11: one account at a time made 25
// accounts listing the same player wait for each other, 7/25 after minutes).
const BUSY_TRIES = 40;
const busyWait = attempt => 300 + Math.floor(Math.random() * Math.min(2500, 600 + attempt * 150));
// the same player on every account is one item for the game (see relistPlayers)
const BUSY_RE = /being processed|another operation|try again|please wait/i;
// "onSale" = still listed; "recent" = expired at the last 19:10 (it was on
// sale yesterday); "stock" = expired earlier and left as stock.
function listingKind(row, now = Date.now()) {
  if (row.status === 'LISTED') return 'onSale';
  if (row.status !== 'EXPIRED') return null;
  const created = Date.parse(row.createdAt);
  const cutoff = lastExpiryCutoff(now);
  return Number.isFinite(created) && created >= cutoff - DAY_MS ? 'recent' : 'stock';
}

function lastExpiryCutoff(now = Date.now()) {
  const d = new Date(now);
  const today = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 16, 5);
  return today <= now ? today : today - DAY_MS;
}

class MarketService {
  constructor({ store, activity, accountProfile = null, sessions, onChanged, createSocket, concurrency = ACCOUNT_CONCURRENCY, minRetryMs = 0, writeTimeoutMs = 15000, checkCooldown = true, accountTimeoutMs = ACCOUNT_TIMEOUT_MS, readSockets = READ_SOCKETS, isBusy = () => false, busyWaitMs = 3 * 60 * 1000 }) {
    this.isBusy = isBusy;
    this.busyWaitMs = busyWaitMs;
    this.readSockets = readSockets;
    this.checkCooldown = checkCooldown;
    this.store = store;
    this.activity = activity;
    this.accountProfile = accountProfile;
    this.sessions = sessions;
    this.onChanged = onChanged;
    this.createSocket = createSocket;
    this.concurrency = concurrency;
    this.accountTimeoutMs = accountTimeoutMs;
    this.minRetryMs = minRetryMs;
    this.writeTimeoutMs = writeTimeoutMs;
    this.accounts = new Map(); // accountId -> per-account state
    // rows: LISTED + EXPIRED listings of every scanned account (ticketId ->
    // row + relist state); lastRun: result per ticket of the latest relist.
    this.relist = { status: 'idle', rows: {}, lastRun: {}, report: null, startedAt: null, finishedAt: null };
    this.job = null;
  }

  // ---------- state ----------
  account(accountId) {
    const found = this.store.getAccounts().find(a => a.id === accountId);
    if (!found) throw new Error('Account not found.');
    return found;
  }

  state(accountId) {
    if (!this.accounts.has(accountId)) {
      this.accounts.set(accountId, { status: 'idle', step: null, stepParams: {}, rows: [], counts: null, scannedAt: null, lastClaim: null, error: null });
    }
    return this.accounts.get(accountId);
  }

  set(accountId, patch) {
    this._kicks?.get(accountId)?.();
    Object.assign(this.state(accountId), patch);
    this.onChanged?.();
  }

  snapshot() {
    const accounts = {};
    for (const [id, s] of this.accounts) {
      accounts[id] = { ...s, sold: s.rows.filter(row => row.status === 'SOLD') };
      delete accounts[id].rows;
    }
    // the kind is worked out now, not at the scan: a scan before the daily expiry would keep it stale
    const now = Date.now(); const cutoff = lastExpiryCutoff(now);
    const rows = {};
    for (const [id, row] of Object.entries(this.relist.rows || {})) {
      const created = Date.parse(row.createdAt);
      const expiredSince = row.status === 'LISTED' && Number.isFinite(created) && created < cutoff;
      const r = expiredSince ? { ...row, status: 'EXPIRED', expiredUnscanned: true } : row;
      rows[id] = { ...r, kind: listingKind(r, now) };
    }
    return { busy: Boolean(this.job), jobKind: this.job?.kind || null, accounts, relist: { ...this.relist, rows } };
  }

  log(account, level, message, code = null, params = null) {
    if (code) this._summary().note(SUMMARY_MAP, code, params || {});
    this.activity.add({ level, accountId: account?.id || 'market', accountName: account?.name || '', taskName: 'Market', message, code, params });
  }
  _summary() {
    return this.sum ||= new RunSummary({ everyMs: 30 * 60 * 1000, log: (level, message, code, params) => this.activity.add({ level, accountId: 'market', taskName: 'Market', code, params, message }) });
  }

  // an account a write job (relist, take off, fire, claim) is working on: Scout Avcısı does not sign on it
  usesAccount(id) { return Boolean(this.job?.writing?.has(id)); }

  // ---------- plumbing ----------
  // `concurrency`: how many accounts work at the same time (the relist setting).
  async _runJob(kind, accountIds, perAccount, { onDone, concurrency = null } = {}) {
    if (this.job) throw new Error('Another Market operation is running. Wait for it or press Stop.');
    const accounts = this.store.getAccounts().filter(a => accountIds.includes(a.id));
    if (!accounts.length) throw new Error('Select at least one account.');
    const controller = new AbortController();
    this.job = { kind, controller, writing: new Set() };
    this.onChanged?.();
    const jobStart = Date.now();
    if (kind === 'scan' || kind === 'claim') this.log(null, 'info', `Market ${kind} started · ${accounts.length} account(s)`, 'mk.jobStart', { kind, count: accounts.length });
    const results = new Map();
    // read jobs: listings come over a few shared anonymous sockets, and the relist table is
    // rebuilt once at the end (per account it walked every row of every account: 1146 x all rows)
    const reads = kind === 'scan' || kind === 'claim' || kind === 'relist-load';
    this._readPool = reads ? new ReadPool(() => GameSocket.open({ createSocket: this.createSocket }), Math.min(this.readSockets, accounts.length)) : null;
    this._pendingSync = reads ? new Map() : null;
    try {
      let next = 0;
      let limit = Math.max(1, Math.floor(Number(concurrency)) || this.concurrency);
      // a pure read signs nothing in: "accounts at once" below the socket count would only idle sockets
      if (kind === 'scan' || kind === 'relist-load') limit = Math.max(limit, this.readSockets);
      await Promise.all(Array.from({ length: Math.min(limit, accounts.length) }, async () => {
        while (next < accounts.length) {
          const account = accounts[next++];
          if (controller.signal.aborted) return;
          // a write job on an account another service is changing the roster of (Scout Avcısı's
          // "already own" park, 2026-12-16: both swapped Jokić on Main at 20:40 TR and the original
          // was lost): wait for it first, at most busyWaitMs
          if (!reads) {
            for (const until = Date.now() + this.busyWaitMs; this.isBusy(account.id) && Date.now() < until && !controller.signal.aborted;) await new Promise(r => setTimeout(r, 1000));
            this.job.writing.add(account.id);
          }
          const socket = { current: null };
          // one account never holds the whole job (2026-11-25: a scan stopped after 33 of 141
          // accounts with no error): after ACCOUNT_TIMEOUT_MS it is given up, with the step it was on
          const own = new AbortController();
          const relay = () => own.abort();
          controller.signal.addEventListener('abort', relay, { once: true });
          let timer = null;
          // 2026-12-22: the limit is for NO PROGRESS, not for the whole account: an account with ~100 sold
          // listings claimed ~30 in 120 s and was cut off three times. Every step / claimed sale
          // (this.set on the account) starts the 120 s again.
          const timedOut = !(kind === 'scan' || kind === 'claim') ? new Promise(() => {}) : new Promise((_, reject) => {
            const arm = () => { clearTimeout(timer); timer = setTimeout(() => { (this._kicks ||= new Map()).delete(account.id); const st = this.state(account.id); const e = new Error(`no answer for ${Math.round(this.accountTimeoutMs / 1000)} s (step: ${st?.step || '?'})`); e.timeout = true; own.abort(); reject(e); }, this.accountTimeoutMs); };
            (this._kicks ||= new Map()).set(account.id, arm);
            arm();
          });
          try {
            results.set(account.id, await Promise.race([perAccount(account, own.signal, socket), timedOut]));
          } catch (error) {
            const stopped = error?.name === 'AbortError';
            this.set(account.id, { status: stopped ? 'stopped' : 'error', step: stopped ? 'stopped' : 'error', stepParams: { error: error.message }, error: stopped ? null : error.message });
            if (!stopped) this.log(account, 'error', `Market: ${error.message}`, 'mk.failed', { error: error.message });
            results.set(account.id, { error: error.message, stopped });
          } finally {
            clearTimeout(timer);
            this._kicks?.delete(account.id);
            controller.signal.removeEventListener('abort', relay);
            socket.current?.close();
            this.job?.writing?.delete(account.id);
          }
        }
      }));
      this._flushRelistSync();
      await onDone?.(results, controller.signal);
      if (kind === 'scan' || kind === 'claim') {
        const failed = [...results.values()].filter(r => r?.error && !r.stopped).length;
        const stopped = [...results.values()].filter(r => r?.stopped).length;
        this.log(null, failed ? 'warning' : 'success', `Market ${kind} finished · ${accounts.length - failed - stopped}/${accounts.length} done${failed ? ` · ${failed} failed` : ''}${stopped ? ` · ${stopped} stopped` : ''} · ${Math.round((Date.now() - jobStart) / 1000)} s`, 'mk.jobDone', { kind, done: accounts.length - failed - stopped, total: accounts.length, failed, stopped, sec: Math.round((Date.now() - jobStart) / 1000) });
      }
      return results;
    } finally {
      this._flushRelistSync();
      this._readPool?.close();
      this._readPool = null;
      this._summary().flush();
      this.job = null;
      this.onChanged?.();
    }
  }

  // Read-only access to one account's listings: its userId (account profile, else the cached
  // session, else a sign-in without a socket) and the job's shared anonymous sockets.
  async _reader(account, signal) {
    let userId = this.store.getAccountProfile?.()?.accounts?.[account.id]?.userId || this.sessions?.peek?.(account.id)?.userId || null;
    if (!userId) {
      this.set(account.id, { status: 'working', step: 'login', stepParams: {}, error: null });
      userId = (await this.sessions.get(account, { owner: 'market', log: (level, message) => this.log(account, level, message) }))?.userId;
      if (signal.aborted) throw abortError();
      if (!userId) throw new Error('No game user id for this account.');
    }
    return { userId, socket: this._readPool };
  }

  async _connect(account, signal, holder) {
    this.set(account.id, { status: 'working', step: 'login', stepParams: {}, error: null });
    const session = await this.sessions.get(account, { owner: 'market', log: (level, message) => this.log(account, level, message) });
    if (signal.aborted) throw abortError();
    const open = async () => {
      // "socket could not connect: websocket error" when many accounts connect at once: try again
      for (let attempt = 0; ; attempt++) {
        try { holder.current = await GameSocket.open({ createSocket: this.createSocket, cookie: session.cookieHeader, signal }); break; }
        catch (error) { if (error?.name === 'AbortError' || attempt >= 4) throw error; await sleep(1500 * (attempt + 1) + Math.random() * 1000, signal); }
      }
      // Market writes need the socket registered as the user (see GameSocket.register).
      await holder.current.register(session.userId, { signal, owner: 'Market' });
      return holder.current;
    };
    const conn = { userId: session.userId, socket: await open() };
    // A sign-in of the same account elsewhere (e.g. Daily Reward's browser at 21:00)
    // kicks this socket and the game stops answering it: open a fresh one.
    conn.reconnect = async () => {
      try { holder.current?.close(); } catch {}
      conn.socket = await open();
      this.log(account, 'info', 'Market connection was taken over by another sign-in · reconnected.', 'mk.reconnected', {});
    };
    return conn;
  }

  // Writes answer "Please wait N seconds" with retryAfter: wait and repeat.
  // "Authentication required" means the registration was dropped (the same
  // account registered elsewhere): register again once and repeat.
  async _write(conn, event, payload, replyEvent, signal) {
    let reply = null;
    let reregistered = false;
    let reconnected = false;
    await waitCooldown(this.checkCooldown ? conn.socket : null, signal);
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        reply = await conn.socket.call(event, payload, replyEvent, { signal, timeoutMs: this.writeTimeoutMs });
      } catch (error) {
        // No reply: the socket was kicked or dropped. Reconnect once and repeat.
        if (reconnected || !conn.reconnect || error?.name === 'AbortError' || !/no reply|disconnect|closed/i.test(error?.message || '')) throw error;
        reconnected = true;
        await conn.reconnect();
        continue;
      }
      if (!reply?.success && !reregistered && /authentication required/i.test(reply?.message || '')) {
        reregistered = true;
        await conn.socket.register(conn.userId, { signal });
        continue;
      }
      const wait = Number(reply?.retryAfter);
      if (reply?.success || !Number.isFinite(wait)) return reply;
      await sleep(Math.max(this.minRetryMs, wait * 1000 + 250), signal);
    }
    return reply;
  }

  async _scanListings(account, { userId, socket }, signal) {
    this.set(account.id, { step: 'scanning', stepParams: { page: 1, pages: 1 } });
    const fetchPage = page => socket.call('market:getMyPlayerListings', { userId, page, search: '', basePlayersOnly: false }, 'market:myPlayerListingsData', { signal });
    const first = await fetchPage(1);
    const pages = pageCount(first);
    const seen = new Set();
    const rows = [];
    const add = data => { for (const ticket of data?.tickets || []) if (!seen.has(ticket.id)) { seen.add(ticket.id); rows.push(listingRow(ticket, account.id)); } };
    add(first);
    if (pages > 1) this.set(account.id, { stepParams: { page: 2, pages } });
    // on the shared pool the pages go out together (one socket queues them anyway)
    const rest = socket instanceof ReadPool
      ? await Promise.all(Array.from({ length: pages - 1 }, (_, i) => fetchPage(i + 2)))
      : null;
    if (rest) rest.forEach(add);
    else for (let page = 2; page <= pages; page++) { this.set(account.id, { stepParams: { page, pages } }); add(await fetchPage(page)); }
    const counts = { listed: countBy(rows, 'LISTED'), sold: countBy(rows, 'SOLD'), expired: countBy(rows, 'EXPIRED'), total: rows.length };
    if (this._pendingSync) this._pendingSync.set(account.id, rows); else this._syncRelistRows(account.id, rows);
    this.set(account.id, { rows, counts, scannedAt: new Date().toISOString() });
    return rows;
  }

  async _refreshBalance(account, { userId, socket }, signal) {
    const info = await socket.call('getUserBasicInfo', { userId }, 'userBasicInfo', { signal }).catch(() => null);
    if (!info?.success) return null;
    const balance = { apk: Number(info.autoPKTickets), tix: Number(info.ticket), tk: Number(info.funds), level: Number(info.level), expCurrent: Number(info.experience), expMax: Number(info.nextLvl) };
    if (balance.expMax > 0) balance.expPercent = Math.floor((balance.expCurrent / balance.expMax) * 100);
    const clean = Object.fromEntries(Object.entries(balance).filter(([, v]) => Number.isFinite(v)));
    this.accountProfile?.merge?.(account.id, clean);
    return clean;
  }

  // ---------- Sales: scan + claim ----------
  // `concurrency`: accounts scanned / claimed at the same time (the Sales tab setting).
  async scan(accountIds, { concurrency = null } = {}) {
    return this._runJob('scan', accountIds, async (account, signal) => {
      this.set(account.id, { status: 'working', step: 'scanning', stepParams: { page: 1, pages: 1 }, error: null });
      const rows = await this._scanListings(account, await this._reader(account, signal), signal);
      const counts = this.state(account.id).counts;
      this.set(account.id, { status: 'done', step: 'scanned', stepParams: counts });
      this.log(account, 'success', `Market scanned · ${counts.listed} listed · ${counts.sold} sold · ${counts.expired} expired.`, 'mk.scanned', counts);
      return rows;
    }, { concurrency }).then(() => this.snapshot());
  }

  async claim(accountIds, { concurrency = null } = {}) {
    return this._runJob('claim', accountIds, async (account, signal, holder) => {
      // look anonymously first: only an account with something sold signs in and registers
      // (register takes over the account's other /socket/ sessions)
      this.set(account.id, { status: 'working', step: 'scanning', stepParams: { page: 1, pages: 1 }, error: null });
      const reader = await this._reader(account, signal);
      const seen = await this._scanListings(account, reader, signal);
      if (!seen.some(row => row.status === 'SOLD')) {
        const balance = await this._refreshBalance(account, reader, signal); // anonymous read too
        this.set(account.id, { status: 'done', step: 'claimed', stepParams: { claimed: 0, apk: 0, tix: 0 }, lastClaim: { at: new Date().toISOString(), claimed: 0, payout: { APK: 0, TIX: 0 }, failures: [], balance } });
        this.log(account, 'info', 'No sold listings to claim.', 'mk.nothingToClaim');
        return { claimed: 0, payout: { APK: 0, TIX: 0 }, failures: [] };
      }
      const conn = await this._connect(account, signal, holder);
      const rows = await this._scanListings(account, conn, signal);
      const sold = rows.filter(row => row.status === 'SOLD');
      const payout = { APK: 0, TIX: 0 };
      let claimed = 0;
      const failures = [];
      for (const row of sold) {
        this.set(account.id, { step: 'claiming', stepParams: { name: row.name, done: claimed, total: sold.length } });
        const reply = await this._write(conn, 'market:settleTicket', { ticketId: row.ticketId }, 'market:settleResult', signal);
        if (reply?.success) {
          claimed++;
          const currency = CURRENCY[reply.paymentMode] || row.currency;
          payout[currency] = (payout[currency] || 0) + Number(reply.payout || 0);
          this.log(account, 'success', `Sale claimed · ${row.name} · +${reply.payout} ${currency} (fee ${reply.fee ?? 0}).`, 'mk.claimed', { name: row.name, payout: reply.payout, currency, fee: reply.fee ?? 0 });
        } else {
          failures.push({ name: row.name, message: reply?.message || 'unknown reply' });
          this.log(account, 'warning', `Sale could not be claimed · ${row.name} · ${reply?.message || 'unknown reply'}.`, 'mk.claimFailed', { name: row.name, message: reply?.message || '—' });
        }
      }
      const balance = await this._refreshBalance(account, conn, signal);
      await this._scanListings(account, conn, signal);
      this.set(account.id, { status: 'done', step: 'claimed', stepParams: { claimed, apk: payout.APK, tix: payout.TIX }, lastClaim: { at: new Date().toISOString(), claimed, payout, failures, balance } });
      if (sold.length || claimed) {
        this.log(account, failures.length ? 'warning' : 'success',
          `Claim finished · ${claimed}/${sold.length} sale(s) · +${payout.APK} APK · +${payout.TIX} TIX${balance ? ` · balance APK ${balance.apk} · TIX ${balance.tix}` : ''}.`,
          'mk.claimDone', { claimed, total: sold.length, apk: payout.APK, tix: payout.TIX, balanceApk: balance?.apk ?? '—', balanceTix: balance?.tix ?? '—' });
      } else {
        this.log(account, 'info', 'No sold listings to claim.', 'mk.nothingToClaim');
      }
      return { claimed, payout, failures };
    }, { concurrency }).then(() => this.snapshot());
  }

  // ---------- Relist: remove + list again (LISTED or EXPIRED) ----------
  // A removed-but-not-listed player stays visible even though its ticket is
  // gone, so it is never missed; other results reset on the next scan.
  // One rebuild of the relist table for every account a read job scanned.
  _flushRelistSync() {
    const pending = this._pendingSync;
    if (!pending?.size) return;
    this._pendingSync = new Map();
    const next = {};
    for (const [id, row] of Object.entries(this.relist.rows)) {
      if (!pending.has(row.accountId) || row.state === 'removedNotListed') next[id] = row;
    }
    for (const rows of pending.values()) this._addRelistRows(next, rows);
    this.relist.rows = next;
    this.onChanged?.();
  }

  _addRelistRows(next, rows) {
    for (const row of rows) {
      if (row.status !== 'LISTED' && row.status !== 'EXPIRED') continue;
      const prev = this.relist.rows[row.ticketId];
      const keep = prev && ['owned', 'failed'].includes(prev.state);
      next[row.ticketId] = { ...row, kind: listingKind(row), state: keep ? prev.state : 'ready', message: keep ? prev.message : null };
    }
  }

  _syncRelistRows(accountId, rows) {
    const next = {};
    for (const [id, row] of Object.entries(this.relist.rows)) {
      if (row.accountId !== accountId || row.state === 'removedNotListed') next[id] = row;
    }
    for (const row of rows) {
      if (row.status !== 'LISTED' && row.status !== 'EXPIRED') continue;
      const prev = this.relist.rows[row.ticketId];
      const keep = prev && ['owned', 'failed'].includes(prev.state);
      next[row.ticketId] = { ...row, kind: listingKind(row), state: keep ? prev.state : 'ready', message: keep ? prev.message : null };
    }
    this.relist.rows = next;
  }

  async loadRelist(accountIds) {
    this.relist.status = 'loading';
    this.relist.startedAt = new Date().toISOString();
    this.onChanged?.();
    await this._runJob('relist-load', accountIds, async (account, signal) => {
      this.set(account.id, { status: 'working', step: 'scanning', stepParams: { page: 1, pages: 1 }, error: null });
      const rows = await this._scanListings(account, await this._reader(account, signal), signal);
      const expired = rows.filter(row => row.status === 'EXPIRED');
      this.set(account.id, { status: 'done', step: 'expiredFound', stepParams: { count: expired.length } });
      this.log(account, 'info', `${expired.length} expired player(s) ready to relist.`, 'mk.expiredFound', { count: expired.length });
    });
    this.relist.status = 'loaded';
    this.relist.finishedAt = new Date().toISOString();
    this.onChanged?.();
    return this.snapshot();
  }

  _setRelistRow(ticketId, patch) {
    const row = this.relist.rows[ticketId];
    if (!row) return;
    Object.assign(row, patch);
    if (patch.state) this.relist.lastRun[ticketId] = { name: row.name, accountId: row.accountId, state: row.state, message: row.message ?? null, price: row.newPrice, currency: row.newCurrency };
    this.onChanged?.();
  }

  // items: [{ ticketId, price, currency: 'APK'|'TIX' }] from the loaded rows.
  async relistPlayers(items = [], { concurrency = null } = {}) {
    const wanted = new Map();
    for (const item of items) {
      const row = this.relist.rows[item.ticketId];
      const price = Math.round(Number(item.price));
      const paymentMode = PAYMENT_MODE[item.currency];
      if (!row) continue;
      if (!Number.isFinite(price) || price < 1) throw new Error(`Invalid price for ${row.name}.`);
      if (!paymentMode) throw new Error(`Invalid currency for ${row.name}.`);
      wanted.set(row.ticketId, { row, price, paymentMode, currency: item.currency });
    }
    if (!wanted.size) throw new Error('Select at least one player.');
    // The already-owned workaround must not take back a listing this job relists.
    this._jobTickets = [...wanted.keys()];
    const byAccount = new Map();
    for (const item of wanted.values()) {
      if (!byAccount.has(item.row.accountId)) byAccount.set(item.row.accountId, []);
      byAccount.get(item.row.accountId).push(item);
      this._setRelistRow(item.row.ticketId, { state: 'queued', message: null, newPrice: item.price, newCurrency: item.currency });
    }
    this.relist.status = 'running';
    this.relist.startedAt = new Date().toISOString();
    this.relist.report = null;
    this.relist.lastRun = {};
    for (const item of wanted.values()) this._setRelistRow(item.row.ticketId, { state: 'queued' });
    this.onChanged?.();

    const order = new Map([...byAccount.keys()].map((id, i) => [id, i]));
    await this._runJob('relist', [...byAccount.keys()], async (account, signal, holder) => {
      const conn = await this._connect(account, signal, holder);
      const list = byAccount.get(account.id);
      let done = 0;
      // Every account works at the same time. The game handles one player (the same player on many
      // accounts) one operation at a time and answers the others "being processed" (2026-12-10: all
      // began with Nikola Jokić): each account starts its list at another place, so they do not all
      // ask for the same player together, and a busy answer is tried again after a short random wait.
      const shift = order.get(account.id) % Math.max(1, list.length);
      const pending = [...list.slice(shift), ...list.slice(0, shift)];
      for (const item of pending) {
        if (signal.aborted) throw abortError();
        this.set(account.id, { step: 'relisting', stepParams: { name: item.row.name, done, total: list.length } });
        await this._relistOne(account, conn, item, signal);
        done++;
      }
      // Show the new listings (and their prices) right away.
      if (!signal.aborted) await this._scanListings(account, conn, signal).catch(() => {});
      this.set(account.id, { status: 'done', step: 'relisted', stepParams: { done, total: list.length } });
    }, {
      concurrency,
      onDone: async results => {
        for (const [accountId, result] of results) {
          if (!result?.error) continue;
          for (const item of byAccount.get(accountId) || []) {
            const row = this.relist.rows[item.row.ticketId];
            if (row && ['queued', 'removing', 'listing'].includes(row.state)) {
              this._setRelistRow(item.row.ticketId, { state: row.state === 'listing' ? 'removedNotListed' : (result.stopped ? 'stopped' : 'failed'), message: result.stopped ? null : result.error });
            }
          }
        }
      }
    });
    this.relist.status = 'done';
    this.relist.finishedAt = new Date().toISOString();
    this.relist.report = this._relistReport([...wanted.keys()]);
    const r = this.relist.report;
    this.log(null, r.removedNotListed || r.failed ? 'warning' : 'success',
      `Relist finished · ${r.listed} listed · ${r.owned} already in roster · ${r.failed} failed · ${r.removedNotListed} removed but not listed.`,
      'mk.relistDone', r);
    this.onChanged?.();
    return this.snapshot();
  }

  // a write answered "being processed by another operation" is tried again after a short random wait
  async _busyRetry(row, send, signal) {
    let r = null;
    for (let attempt = 0; attempt < BUSY_TRIES; attempt++) {
      r = await send();
      if (r?.success || !BUSY_RE.test(String(r?.message || r?.error || ''))) return r;
      this._setRelistRow(row.ticketId, { message: `retry ${attempt + 1}` });
      await sleep(busyWait(attempt), signal);
    }
    return r;
  }

  // Take listings off the market (back to the roster); with `fire`, then fire those players
  // (the game's FIRE, ack { success, error }). The page asks the user before a fire.
  async removePlayers(ticketIds = [], { fire = false, concurrency = null } = {}) {
    const rows = ticketIds.map(id => this.relist.rows[id]).filter(Boolean);
    if (!rows.length) throw new Error('Select at least one player.');
    const byAccount = new Map();
    for (const row of rows) {
      if (!byAccount.has(row.accountId)) byAccount.set(row.accountId, []);
      byAccount.get(row.accountId).push(row);
      this._setRelistRow(row.ticketId, { state: 'queued', message: null });
    }
    this.relist.status = 'running';
    this.relist.startedAt = new Date().toISOString();
    this.relist.report = null;
    this.relist.lastRun = {};
    this.onChanged?.();
    const count = { removed: 0, fired: 0, failed: 0 };
    await this._runJob(fire ? 'fire' : 'remove', [...byAccount.keys()], async (account, signal, holder) => {
      const conn = await this._connect(account, signal, holder);
      const list = byAccount.get(account.id);
      let done = 0;
      for (const row of list) {
        if (signal.aborted) throw abortError();
        this.set(account.id, { step: fire ? 'firing' : 'removing', stepParams: { name: row.name, done, total: list.length } });
        this._setRelistRow(row.ticketId, { state: 'removing' });
        const removed = await this._write(conn, 'market:cancelPlayerListing', { userId: conn.userId, ticketId: row.ticketId }, 'cancelResult', signal);
        if (!removed?.success) {
          count.failed++;
          this._setRelistRow(row.ticketId, { state: 'failed', message: removed?.message || 'unknown reply' });
          this.log(account, 'warning', `${row.name}: could not be taken off the market · ${removed?.message || 'unknown reply'}`, 'mk.removeFailed', { name: row.name, error: removed?.message || '' });
          continue;
        }
        count.removed++;
        if (!fire) {
          this._setRelistRow(row.ticketId, { state: 'removed' });
          this.log(account, 'success', `${row.name} taken off the market.`, 'mk.removed', { name: row.name });
        } else {
          const playerId = removed.playerId || row.playerId;
          let fired = await conn.socket.ack('firePlayer', { userId: conn.userId, playerId }, { signal, timeoutMs: this.writeTimeoutMs }).catch(error => ({ success: false, error: error.message }));
          // a player with items on cannot be fired ("Please unequip all items before firing this player",
          // 2026-12-17: Anesthesia's parked injured players): the items (and a skill) come off, then fire
          if (!fired?.success && /unequip|equip|item|skill/i.test(String(fired?.error || fired?.message || ''))) {
            await conn.socket.call('equipment:unequipSelected', { userId: conn.userId, playerId }, 'equipment:unequipSelectedResult', { signal, timeoutMs: this.writeTimeoutMs }).catch(() => null);
            await conn.socket.call('skills:unassignContainer', { userId: conn.userId, playerId }, 'skills:containerUnassigned', { signal, timeoutMs: this.writeTimeoutMs }).catch(() => null);
            await new Promise(res => setTimeout(res, 400));
            fired = await conn.socket.ack('firePlayer', { userId: conn.userId, playerId }, { signal, timeoutMs: this.writeTimeoutMs }).catch(error => ({ success: false, error: error.message }));
          }
          if (fired?.success) {
            count.fired++;
            this._setRelistRow(row.ticketId, { state: 'fired' });
            this.log(account, 'success', `${row.name} taken off the market and fired.`, 'mk.fired', { name: row.name });
          } else {
            count.failed++;
            this._setRelistRow(row.ticketId, { state: 'failed', message: fired?.error || fired?.message || 'unknown reply' });
            this.log(account, 'warning', `${row.name}: taken off the market but could not be fired · ${fired?.error || fired?.message || 'unknown reply'}`, 'mk.fireFailed', { name: row.name, error: fired?.error || fired?.message || '' });
          }
        }
        done++;
      }
      if (!signal.aborted) await this._scanListings(account, conn, signal).catch(() => {});
      this.set(account.id, { status: 'done', step: fire ? 'fired' : 'removed', stepParams: { done, total: list.length } });
    }, { concurrency });
    this.relist.status = 'done';
    this.relist.finishedAt = new Date().toISOString();
    this.onChanged?.();
    return { ...count, snapshot: this.snapshot() };
  }

  // Stop is honoured between players only: once a listing is removed, the
  // player is always offered for sale again, never left half done.
  async _relistOne(account, conn, item, signal) {
    const { row, price, paymentMode, currency } = item;
    if (signal.aborted) throw abortError();
    this._setRelistRow(row.ticketId, { state: 'removing' });
    let removed = await this._busyRetry(row, () => this._write(conn, 'market:cancelPlayerListing', { userId: conn.userId, ticketId: row.ticketId }, 'cancelResult', null), signal);
    // "Already own this player": park the roster copy, take the listing back, list it at
    // the new price, then bring the original back (equipment, skill, lineup).
    let swap = null;
    if (!removed?.success && /already own/i.test(removed?.message || '')) {
      const os = new OwnedSwap({ gs: conn.socket, userId: conn.userId, log: (level, code, params, message) => this.log(account, level, `${row.name}: ${message}`, code, { ...params, name: row.name }) });
      const prep = await os.prepare(row.playerId, row.name, { excludeTickets: this._jobTickets || [] }).catch(error => ({ ok: false, reason: 'failed', message: error.message }));
      if (prep.ok) {
        swap = { os, record: prep.record };
        removed = await this._write(conn, 'market:cancelPlayerListing', { userId: conn.userId, ticketId: row.ticketId }, 'cancelResult', null);
      } else if (prep.reason === 'temporary') {
        this.log(account, 'warning', `${row.name} is in the roster as a temporary player · the game never lets a temporary player be sold, so this listing cannot be taken back while it is there`, 'os.temporary', { name: row.name });
      } else if (prep.reason !== 'noListings' && prep.reason !== 'notInRoster') {
        this.log(account, 'warning', `${row.name}: the already-owned workaround failed · ${prep.message || prep.reason}`, 'os.failed', { name: row.name, error: prep.message || prep.reason });
      }
    }
    try {
      await this._relistAfterRemove(account, conn, item, removed);
    } finally {
      if (swap) {
        const back = await swap.os.restore(swap.record).catch(error => ({ ok: false, message: error.message }));
        if (!back.ok) this.log(account, 'error', `${row.name}: the original could not be brought back · ${back.message || back.reason}`, 'os.restoreFailed', { name: row.name, error: back.message || back.reason });
      }
    }
  }

  async _relistAfterRemove(account, conn, item, removed) {
    const { row, price, paymentMode, currency } = item;
    if (!removed?.success) {
      const message = removed?.message || 'unknown reply';
      const owned = /already own/i.test(message);
      this._setRelistRow(row.ticketId, { state: owned ? 'owned' : 'failed', message });
      this.log(account, 'warning', `${row.name} could not be removed from the market · ${message}.`, owned ? 'mk.relistOwned' : 'mk.relistRemoveFailed', { name: row.name, message });
      return;
    }
    this._setRelistRow(row.ticketId, { state: 'listing' });
    const playerId = removed.playerId || row.playerId;
    // Right after the cancel the game can still be busy with the player ("Item is currently being
    // processed by another operation", 150+ times on 2026-11-14..17): wait and try again.
    const listed = await this._busyRetry(row, () => this._write(conn, 'market:sellPlayer', { userId: conn.userId, playerId, price, paymentMode }, 'market:sellResult', null), null);
    if (listed?.success) {
      this._setRelistRow(row.ticketId, { state: 'listed', message: null });
      this.log(account, 'success', `${row.name} listed again · ${price} ${currency}.`, 'mk.relisted', { name: row.name, price, currency });
    } else {
      const message = listed?.message || 'unknown reply';
      this._setRelistRow(row.ticketId, { state: 'removedNotListed', message });
      this.log(account, 'warning', `${row.name} was removed but could not be listed again · ${message}. The player is back in the roster.`, 'mk.relistSellFailed', { name: row.name, message });
    }
  }

  // Scheduled relist: only listings that expired at the latest 19:10 cutoff,
  // i.e. created after the cutoff before it. Older expired listings are the
  // user's stock and stay untouched. Same price and currency as before.
  async relistRecent(accountIds, { now = Date.now(), signal = null } = {}) {
    const onAbort = () => this.stop();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      await this.loadRelist(accountIds);
      if (signal?.aborted) throw abortError();
      const rows = Object.values(this.relist.rows).filter(row => row.status === 'EXPIRED' && accountIds.includes(row.accountId));
      const recent = rows.filter(row => listingKind(row, now) === 'recent');
      for (const accountId of new Set(rows.map(row => row.accountId))) {
        const account = this.store.getAccounts().find(a => a.id === accountId);
        const picked = recent.filter(row => row.accountId === accountId).length;
        const skipped = rows.filter(row => row.accountId === accountId).length - picked;
        this.log(account, 'info', `${picked} listing(s) from yesterday will be relisted · ${skipped} older expired kept as stock.`, 'mk.relistRecentPicked', { count: picked, skipped });
      }
      if (!recent.length) {
        this.log(null, 'info', 'No listings expired at the last 19:10 · nothing to relist.', 'mk.relistNothingRecent');
        return this.snapshot();
      }
      // Same "accounts at once" as the Market page (default: every account).
      const parallel = Number(this.store.getSettings?.()?.marketRelistParallel) || this.store.getAccounts().length;
      return await this.relistPlayers(recent.map(row => ({ ticketId: row.ticketId, price: row.price, currency: row.currency })), { concurrency: parallel });
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  _relistReport(ticketIds) {
    const rows = ticketIds.map(id => this.relist.lastRun[id]).filter(Boolean);
    const count = state => rows.filter(row => row.state === state).length;
    return { total: rows.length, listed: count('listed'), owned: count('owned'), failed: count('failed'), removedNotListed: count('removedNotListed'), stopped: count('stopped') };
  }

  clearRelist() {
    if (this.job?.kind?.startsWith('relist')) throw new Error('Relist is running.');
    this.relist = { ...this.relist, lastRun: {}, report: null };
    this.onChanged?.();
  }

  // ---------- lifecycle ----------
  async stop() {
    this.job?.controller.abort();
    return true;
  }

  async remove(accountId) {
    this.accounts.delete(accountId);
    for (const [id, row] of Object.entries(this.relist.rows)) if (row.accountId === accountId) delete this.relist.rows[id];
    this.onChanged?.();
  }

  async shutdown() { await this.stop(); }
}

module.exports = { waitCooldown, MarketService, listingRow, lastExpiryCutoff, listingKind };
