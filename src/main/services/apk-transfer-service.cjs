const crypto = require('crypto');
const { TradeGameAccount, sleep, abortError } = require('./trade-game-client.cjs');
const { listingRow } = require('./market-service.cjs');
const R = require('./trade-rules.cjs');
const { GameSocket } = require('./game-socket.cjs');
const { windowRefusal } = require('./friend-network.cjs');
const { eachWithSocket, eachAtOnce, WIDE } = require('./wide.cjs');

// APK / TIX transfer (user 2026-11-07): moves the APK and/or TIX of side accounts to one account
// (main, or the account chosen to act as main) through the market:
//   1. every chosen account's market is read and its sales are claimed (the claimed players are
//      shown like the Market page's "Sold" table); then every balance is read;
//   2. sides with at least the minimum (APK / TIX) are eligible; each eligible side gets one
//      cheap player (salary ≤ max TK) of main listed for exactly its balance — the player for
//      each side and currency is fixed in advance, so sides with the same balance never mix up;
//   3. the cheap players come from main's own Scout (never Callback), then the Scouts of main's
//      friends, then ALL our other accounts (not only the Harcayıcı ones; user 2026-12-03: the
//      spenders were all among the sides and so never helped) — up to 200 at once, in waves, each
//      with its own Scout and its friends' Scouts — which trade them to main. Accounts Auto Trade
//      is using are skipped. Main lists every player right away, so its roster never fills up
//      whatever the number of sides;
//   4. all sides buy their own listing at the same time (the ticket is checked: main's, the
//      planned player, the planned price); then main claims the sales (the game keeps
//      max(3, 5%) as the fee) and every balance is read again. Option "cardMoved": before main
//      claims, the players that moved to the sides are traded back to main, which makes them
//      star cards (the sides' players do not stay on the sides).
// Players with a role on the Cards page are never used (they belong to Auto Trade).
// Game events: market:getMyPlayerListings / market:settleTicket / market:sellPlayer /
// market:buyPlayer, getFreeAgent / signFreeAgent, getFriendFreeAgents / signFriendFreeAgent,
// getUserBasicInfo, Trade Center (trade-game-client).
const { pageSizeOf, pageCount, isLastPage } = require('./market-pages.cjs');
// every account at once (user 2026-11-17: "4 er 4 er"); sockets are cheap, see wide.cjs
const CONCURRENCY = 200;
// The balances, listings and rosters are read WITHOUT signing in (anonymous reads by userId, checked
// live 2026-12-06) on READ_SOCKETS shared sockets; only main, the accounts with a sale to claim and
// the eligible sides sign in (before: all 1145 signed in first, user: "the start takes too long").
const READ_SOCKETS = 40; // 2026-12-28: ~1.8 requests a second per connection (game-socket pace)
const ACCEPT_WAIT_MS = 7000;
const ACCEPT_TRIES = 3;
const TRADE_BATCH = 5;
// a trade the game did not answer for (room list / room / selection / connection) is tried again
const TRADE_TRANSIENT = /no tradeRoomList|no joinedRoomData|no tradeSelectionUpdate|no acceptTradeUpdate|timed out|disconnected|closed this connection|transaction|slow down|server error/i;
const TRADE_RETRIES = 3;
const TRADE_RETRY_MS = process.env.NODE_TEST_CONTEXT ? 5 : 5000;
const CURRENCIES = { APK: { mode: 'APK_TICKET', key: 'apk' }, TIX: { mode: 'TICKET', key: 'tix' } };

const int = (v, d) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);
const sameIds = (a, b) => (a || []).length === (b || []).length && (a || []).every(x => (b || []).some(y => y?.id === x?.id));

function normalizeConfig(raw = {}) {
  const mode = ['APK', 'TIX', 'both'].includes(raw.mode) ? raw.mode : 'APK';
  return {
    mainId: raw.mainId || null,
    sideIds: [...new Set((raw.sideIds || []).filter(Boolean))].filter(id => id !== raw.mainId),
    mode,
    minApk: Math.max(1, int(raw.minApk, 100)),
    minTix: Math.max(1, int(raw.minTix, 100)),
    maxTk: Math.min(2500, Math.max(1, int(raw.maxTk, 50))),
    useSpenders: raw.useSpenders !== false,   // name kept for saved settings: now "all other accounts help"
    cardMoved: raw.cardMoved === true,
    // optional limit (user 2026-12-11): what main should GET after the fees; 0 / empty = everything
    limitApk: Math.max(0, int(raw.limitApk, 0)),
    limitTix: Math.max(0, int(raw.limitTix, 0))
  };
}
const currenciesOf = mode => (mode === 'both' ? ['APK', 'TIX'] : [mode]);

// Which sides get a transfer: one per side and currency, at its whole balance.
function planTransfers(sides, config) {
  const out = [];
  const skipped = [];
  for (const s of sides) {
    for (const cur of currenciesOf(config.mode)) {
      const have = Number(s[CURRENCIES[cur].key]);
      const min = cur === 'APK' ? config.minApk : config.minTix;
      if (!Number.isFinite(have)) { skipped.push({ sideId: s.id, currency: cur, reason: 'noBalance' }); continue; }
      if (have < min) { skipped.push({ sideId: s.id, currency: cur, reason: 'belowMin', have, min }); continue; }
      out.push({ id: crypto.randomUUID(), sideId: s.id, currency: cur, price: Math.floor(have) });
    }
  }
  // a side needs a free roster place for every player it buys
  for (const s of sides) {
    const mine = out.filter(t => t.sideId === s.id);
    const room = Math.max(0, R.ROSTER_MAX - (Number(s.rosterTotal) || 0));
    for (const t of mine.slice(room)) { out.splice(out.indexOf(t), 1); skipped.push({ sideId: s.id, currency: t.currency, reason: 'rosterFull' }); }
  }
  // a limit: the sides with the most go first with their whole balance, the last one only what is
  // still missing (it keeps the rest); main gets exactly the limit after the fees, else the
  // smallest amount over it (the fee steps by whole numbers)
  for (const cur of currenciesOf(config.mode)) {
    const limit = cur === 'APK' ? config.limitApk : config.limitTix;
    if (!limit) continue;
    const mine = out.filter(t => t.currency === cur).sort((a, b) => b.price - a.price);
    const kept = limitPick(mine.map(t => t.price), limit);
    mine.forEach((t, i) => {
      if (kept[i] > 0) { if (kept[i] < t.price) Object.assign(t, { partial: true, balance: t.price, price: kept[i] }); return; }
      out.splice(out.indexOf(t), 1);
      skipped.push({ sideId: t.sideId, currency: cur, reason: 'overLimit', have: t.price, limit });
    });
  }
  return { transfers: out, skipped };
}

// The market keeps max(3, 5 % rounded up) of a sale (every fee of the past transfers fits).
const marketFee = price => Math.max(3, Math.ceil(Number(price) * 0.05));
const netOf = price => Math.max(0, price - marketFee(price));
// the smallest price whose sale brings at least `want` after the fee
function priceFor(want) {
  let p = want + 3;
  while (netOf(p) < want) p++;
  while (p > 1 && netOf(p - 1) >= want) p--;
  return p;
}
// balances (highest first) → the price each one lists at for `limit` net (0 = not used)
function limitPick(balances, limit) {
  const out = [];
  let left = limit;
  for (const b of balances) {
    if (left <= 0) { out.push(0); continue; }
    if (netOf(b) <= left) { out.push(b); left -= netOf(b); continue; }
    const p = Math.min(b, priceFor(left));
    out.push(p); left -= netOf(p);
  }
  return out;
}

class ApkTransferService {
  constructor({ store, activity, sessions, friendNet = null, accountProfile = null, onChanged, createSocket, isBusy = () => false, pauseHelpers = null, now = () => Date.now(), timing = {} }) {
    Object.assign(this, { store, activity, sessions, friendNet, accountProfile, createSocket, isBusy, pauseHelpers, now });
    this.onChanged = onChanged || (() => {});
    this.timing = { gapMs: 2500, ...timing };
    this.controller = null;
    this.run = null;
  }

  // "Hesapla" (user 2026-11-20): every chosen account at once, without signing in: APK
  // (autoPKTickets) and TIX (ticket) of getUserBasicInfo, and the SOLD listings not claimed yet
  // (their payout joins the balance when the transfer claims them first).
  async scanBalances(accountIds) {
    const userOf = id => this.store.getAccountProfile?.()?.accounts?.[id]?.userId || null;
    const ids = [...new Set(accountIds || [])].filter(id => userOf(id));
    const out = {};
    await eachWithSocket(ids, () => GameSocket.open({ createSocket: this.createSocket }), async (gs, id) => {
      const userId = userOf(id);
      const info = await gs.call('getUserBasicInfo', { userId }, 'userBasicInfo', { timeoutMs: 12000 });
      const sold = { APK: [], TIX: [] };
      const seen = new Set();
      let size = 1, read = 0;
      for (let page = 1; page <= 40; page++) {
        const d = await gs.call('market:getMyPlayerListings', { userId, page, search: '', basePlayersOnly: false }, 'market:myPlayerListingsData', { timeoutMs: 12000 });
        const tickets = (d?.tickets || []).filter(t => t?.id && !seen.has(t.id) && seen.add(t.id));
        for (const t of tickets) if (t.status === 'SOLD') sold[t.paymentMode === 'TICKET' ? 'TIX' : 'APK'].push(Number(t.price) || 0);
        if (page === 1) size = pageSizeOf(d);
        read += (d?.tickets || []).length;
        if (isLastPage(d, page, size, read)) break;
      }
      out[id] = { apk: Number(info?.autoPKTickets) || 0, tix: Number(info?.ticket) || 0, sold, at: new Date(this.now()).toISOString() };
    }, { onError: (id, e) => { out[id] = { error: e.message }; } });
    return out;
  }

  snapshot() {
    const s = this.store.getSettings?.() || {};
    const lastReport = s.apkTransferReport || null;
    // a run that did not finish (stopped, an error, the app closed) can be started again: it reads
    // the balances again and claims what is waiting, so nothing is moved twice
    return { running: Boolean(this.controller), paused: Boolean(this.controller) && Boolean(this.paused), run: this.run ? JSON.parse(JSON.stringify(this.run)) : null, config: s.apkTransfer || null, lastReport, canContinue: !this.controller && Boolean(lastReport) && ['stopped', 'error', 'interrupted', 'partial'].includes(lastReport.reason) };
  }

  // Pause (user 2026-12-25): the run waits at its next safe point (between rounds / sides, never in
  // the middle of a buy + trade back) until it is resumed or stopped
  setPaused(on) {
    this.paused = Boolean(on) && Boolean(this.controller);
    for (const c of this.children || []) c.setPaused(on);
    this.onChanged();
    return this.snapshot();
  }
  async _hold(signal) {
    if (!this.paused) return;
    const prev = [this.run?.step, this.run?.stepParams];
    if (this.run) this._step('paused');
    while (this.paused) {
      if (signal?.aborted) throw abortError();
      await sleep(500, signal);
    }
    if (this.run) this._step(prev[0], prev[1] || {});
  }
  stop() { this.controller?.abort(); }
  _account(id) { return this.store.getAccounts().find(a => a.id === id) || null; }
  _name(id) { return this._account(id)?.name || id; }
  _log(id, level, code, params, message) {
    this.activity.add({ level, accountId: id || null, accountName: id ? this._name(id) : '', taskName: 'APK Transfer', code: `apk.${code}`, params, message });
  }
  _row(id, patch) { Object.assign(this.run.accounts[id], patch); this.onChanged(); }
  _step(step, params = {}) { this.run.step = step; this.run.stepParams = params; this.onChanged(); }
  _roleMap() { return R.roleMapFrom(this.store.getCardMetadata?.() || {}); }

  saveConfig(raw) {
    const config = normalizeConfig(raw);
    const settings = this.store.getSettings?.() || {};
    this.store.saveSettings?.({ ...settings, apkTransfer: config });
    this.onChanged();
    return config;
  }

  validate(raw) {
    const c = normalizeConfig(raw);
    const ids = new Set(this.store.getAccounts().map(a => a.id));
    if (!c.mainId || !ids.has(c.mainId)) throw new Error('Choose the account that receives the APK / TIX.');
    if (!c.sideIds.filter(id => ids.has(id)).length) throw new Error('Choose at least one account to transfer from.');
    return c;
  }

  async runAndWait(raw, { signal } = {}) {
    if (this.controller) throw new Error('APK transfer is already running.');
    const config = this.validate(raw);
    this.saveConfig(config);
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    this.controller = controller;
    this._helperResumes = [];
    this._helpers = { accounts: 0, players: 0 };
    const accounts = {};
    for (const id of [config.mainId, ...config.sideIds]) {
      accounts[id] = { accountId: id, name: this._name(id), main: id === config.mainId, status: 'queued', note: null,
        before: null, after: null, claimed: { count: 0, APK: 0, TIX: 0, feeAPK: 0, feeTIX: 0 }, eligible: [], skipped: [] };
    }
    this.run = { startedAt: new Date(this.now()).toISOString(), config, accounts, sales: [], transfers: [], step: 'starting', stepParams: {}, result: null, totals: null };
    this.paused = false;
    { const s = this.store.getSettings?.() || {}; this.store.saveSettings?.({ ...s, apkTransferReport: { startedAt: this.run.startedAt, config, reason: 'interrupted', accounts: {}, transfers: [], sales: [], totals: null } }); }
    this._log(null, 'info', 'start', { main: this._name(config.mainId), sides: config.sideIds.length, mode: config.mode }, `APK transfer started · to ${this._name(config.mainId)} · ${config.sideIds.length} account(s) · ${config.mode}`);
    this.onChanged();
    const conns = new Map();
    let result = null;
    try {
      result = await this._go(config, conns, controller.signal);
    } catch (error) {
      result = error?.name === 'AbortError' ? { reason: 'stopped' } : { reason: 'error', error: error.message };
      if (result.reason === 'error') this._log(null, 'error', 'failed', { error: error.message }, `APK transfer stopped: ${error.message}`);
    } finally {
      // the balances at the end (also after a stop or an error)
      await this._readBalances([...conns.keys()], conns, null, 'after').catch(() => {});
      for (const c of conns.values()) c.close();
      for (const resume of this._helperResumes || []) { try { await resume(); } catch {} }
      this._helperResumes = [];
      signal?.removeEventListener('abort', onAbort);
      this.run.result = result;
      this._report(result);
      this.controller = null;
      this.paused = false;
      this.onChanged();
    }
    if (signal?.aborted) throw abortError();
    return this.snapshot();
  }

  // ---------- connections, balances, listings ----------
  async _conn(conns, id, signal) {
    if (conns.has(id)) return conns.get(id);
    if (this.run.accounts[id]) this._row(id, { status: 'login' });
    const c = await TradeGameAccount.open({ owner: 'APK Transfer', account: this._account(id), sessions: this.sessions, createSocket: this.createSocket, signal });
    conns.set(id, c);
    if (this.run.accounts[id]) this._row(id, { status: 'ready' });
    return c;
  }
  // Every balance read also goes to the account profile, so the whole app shows it at once
  // (user 2026-11-07: the APK of the accounts did not change in the app after a transfer).
  async _balance(c) {
    const info = await c.conn.call('getUserBasicInfo', { userId: c.userId }, 'userBasicInfo', { signal: c.signal, timeoutMs: 20000 });
    const b = { tk: Number(info?.funds), apk: Number(info?.autoPKTickets), tix: Number(info?.ticket) };
    const clean = Object.fromEntries(Object.entries(b).filter(([, v]) => Number.isFinite(v)));
    if (c.account?.id && Object.keys(clean).length) { try { this.accountProfile?.merge?.(c.account.id, clean); } catch {} }
    return b;
  }
  async _readBalances(ids, conns, signal, field) {
    await this._each(ids, async id => {
      const c = conns.get(id);
      if (!c) return;
      const b = await this._balance(c).catch(() => null);
      if (b && this.run.accounts[id]) this._row(id, { [field]: b });
    });
  }
  // One side buys one listing that main has just listed (the ticket was checked right then: main's,
  // the planned player, the planned price)
  async _buyOne(config, conns, t, signal) {
    if (!conns.has(t.sideId)) await this._pause([t.sideId]);
    let c;
    try { c = await this._conn(conns, t.sideId, signal); } catch (error) {
      if (error?.name === 'AbortError') throw error;
      Object.assign(t, { status: 'buyFailed', error: error.message });
      this._row(t.sideId, { status: 'error', note: error.message });
      this._log(t.sideId, 'warning', 'loginFailed', { error: error.message }, `Could not be read: ${error.message}`);
      return;
    }
    this._row(t.sideId, { status: 'buying' });
    t.status = 'buying'; this.onChanged();
    const r = await this._write(c, 'market:buyPlayer', { userId: c.userId, ticketId: t.ticketId }, 'market:buyResult').catch(error => ({ success: false, message: error.message }));
    Object.assign(t, r?.success ? { status: 'bought', error: null } : { status: 'buyFailed', error: String(r?.message || r?.error || 'refused') });
    if (!r?.success) this._log(t.sideId, 'warning', 'buyFailed', { name: t.player, price: t.price, currency: t.currency, error: t.error }, `${t.player} could not be bought (${t.price} ${t.currency}): ${t.error}`);
    if (!this.run.transfers.some(x => x.sideId === t.sideId && ['planned', 'listing', 'listed', 'buying'].includes(x.status))) this._row(t.sideId, { status: 'done' });
    this.onChanged();
  }
  async _listings(c, { firstOnly = false } = {}) {
    const page = n => c.conn.call('market:getMyPlayerListings', { userId: c.userId, page: n, search: '', basePlayersOnly: false }, 'market:myPlayerListingsData', { signal: c.signal, timeoutMs: 20000 });
    const first = await page(1);
    const pages = firstOnly ? 1 : pageCount(first);
    const tickets = [...(first?.tickets || [])];
    for (let n = 2; n <= pages; n++) tickets.push(...((await page(n))?.tickets || []));
    const seen = new Set();
    return tickets.filter(t => t?.id && !seen.has(t.id) && seen.add(t.id));
  }
  // Market write with the game's "please wait" handling.
  async _write(c, event, payload, reply) {
    for (let attempt = 0; ; attempt++) {
      const r = await c.conn.call(event, payload, reply, { signal: c.signal, timeoutMs: 20000 });
      const raw = Number(r?.retryAfter ?? String(r?.message || '').match(/wait (\d+)/i)?.[1]);
      if (r?.success || !Number.isFinite(raw) || attempt >= 5) return r;
      await sleep((raw > 100 ? raw : raw * 1000) + 300, c.signal);
    }
  }
  _account2(id) { return this.store.getAccounts().find(a => a.id === id) || null; }
  async _userIdOf(id) {
    const known = this.store.getAccountProfile?.()?.accounts?.[id]?.userId;
    if (known) return known;
    const account = this._account2(id);
    if (!account) throw new Error('Account not found.');
    return (await this.sessions.get(account, { owner: 'auto-trade' })).userId;
  }
  // Auto Play stops on these accounts before they sign in (resumed at the end of the run)
  async _pause(ids) {
    if (!ids.length || !this.pauseHelpers) return;
    const resume = await this.pauseHelpers(ids).catch(() => null);
    if (resume) this._helperResumes.push(resume);
  }
  // Balance, sales waiting and roster size of many accounts, read anonymously; a failure is tried
  // once more at the end, then logged (the account is left out).
  async _readAnon(ids, signal) {
    const out = new Map();
    let todo = [...ids];
    for (let pass = 1; pass <= 2 && todo.length; pass++) {
      const failed = new Map();
      await eachWithSocket(todo, () => GameSocket.open({ createSocket: this.createSocket, path: '/socket/', signal }), async (gs, id) => {
        if (signal?.aborted) throw abortError();
        const userId = await this._userIdOf(id);
        const c = { conn: gs, userId, signal, account: this._account2(id) };
        const bal = await this._balance(c);
        if (!Number.isFinite(bal.tk)) throw new Error('The balance could not be read.');
        const sold = (await this._listings(c)).some(t => t.status === 'SOLD');
        const roster = await gs.ack('getTeamOptimized', { userId }, { signal, timeoutMs: 20000 });
        if (!roster?.players) throw new Error('The roster could not be read.');
        out.set(id, { bal, sold, rosterTotal: R.rosterOf(roster).total });
      }, { limit: READ_SOCKETS, onError: (id, error) => failed.set(id, error) });
      if (signal?.aborted) throw abortError();
      todo = [...failed.keys()];
      if (pass === 2) for (const [id, error] of failed) {
        this._row(id, { status: 'error', note: error.message });
        this._log(id, 'warning', 'loginFailed', { error: error.message }, `Could not be read: ${error.message}`);
      }
    }
    return out;
  }
  async _each(ids, fn) {
    for (let i = 0; i < ids.length; i += CONCURRENCY) await Promise.all(ids.slice(i, i + CONCURRENCY).map(fn));
  }

  // Claims every SOLD listing of an account; returns what came in.
  async _claim(id, c, { only = null } = {}) {
    const acc = this.run.accounts[id];
    const tickets = (await this._listings(c)).filter(t => t.status === 'SOLD' && (!only || only.has(t.id)));
    const out = [];
    for (const t of tickets) {
      const r = await this._write(c, 'market:settleTicket', { ticketId: t.id }, 'market:settleResult').catch(error => ({ success: false, message: error.message }));
      const row = { ...listingRow(t, id), accountName: this._name(id) };
      if (r?.success) {
        const cur = row.currency;
        const payout = Number(r.payout) || 0;
        const fee = Number.isFinite(Number(r.fee)) ? Number(r.fee) : Math.max(0, row.price - payout);
        Object.assign(row, { payout, fee, claimed: true });
        if (acc && (cur === 'APK' || cur === 'TIX')) { acc.claimed.count++; acc.claimed[cur] += payout; acc.claimed[`fee${cur}`] += fee; }
      } else {
        Object.assign(row, { claimed: false, error: String(r?.message || 'refused') });
        this._log(id, 'warning', 'claimFailed', { name: row.name, error: row.error }, `${row.name}: the sale could not be claimed · ${row.error}`);
      }
      out.push(row);
    }
    this.onChanged();
    return out;
  }

  // ---------- the run ----------
  async _go(config, conns, signal) {
    const all = [config.mainId, ...config.sideIds];
    await this._hold(signal);
    // 1. read every account without signing in; sign in (and claim) only main and the accounts
    // with a sale waiting; then read the balances of those again
    this._step('claiming', { n: all.length });
    const read = await this._readAnon(config.sideIds, signal);
    const toClaim = [config.mainId, ...config.sideIds.filter(id => read.get(id)?.sold)];
    await this._pause(toClaim.filter(id => id !== config.mainId));
    await this._each(toClaim, async id => {
      try {
        const c = await this._conn(conns, id, signal);
        this._row(id, { status: 'claiming' });
        const rows = await this._claim(id, c);
        this.run.sales.push(...rows);
        const bal = await this._balance(c);
        const roster = R.rosterOf(await c.roster());
        read.set(id, { bal, rosterTotal: roster.total });
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        read.delete(id);
        this._row(id, { status: 'error', note: error.message });
        this._log(id, 'warning', 'loginFailed', { error: error.message }, `Could not be read: ${error.message}`);
      }
    });
    if (signal.aborted) throw abortError();
    for (const [id, x] of read) this._row(id, { status: 'ready', before: x.bal, rosterTotal: x.rosterTotal });
    const main = conns.get(config.mainId);
    if (!main) throw new Error(`${this._name(config.mainId)} could not be signed in.`);
    // 2. eligible sides and their transfers
    const sides = config.sideIds.filter(id => this.run.accounts[id].before).map(id => ({ id, ...this.run.accounts[id].before, rosterTotal: this.run.accounts[id].rosterTotal }));
    const { transfers, skipped } = planTransfers(sides, config);
    for (const s of skipped) this.run.accounts[s.sideId].skipped.push(s);
    for (const t of transfers) this.run.accounts[t.sideId].eligible.push(t.currency);
    this.run.transfers = transfers.map(t => ({ ...t, sideName: this._name(t.sideId), status: 'planned', player: null, playerId: null, source: null, ticketId: null, payout: null, fee: null, error: null }));
    for (const id of config.sideIds) if (!this.run.accounts[id].eligible.length && this.run.accounts[id].status !== 'error') this._row(id, { status: 'notEligible' });
    const eligibleSides = new Set(transfers.map(t => t.sideId));
    this._log(null, 'info', 'plan', { eligible: eligibleSides.size, total: config.sideIds.length, transfers: transfers.length }, `${eligibleSides.size} of ${config.sideIds.length} account(s) eligible · ${transfers.length} transfer(s)`);
    if (!transfers.length) return { reason: 'nothingEligible' };
    // 3. a cheap player of main listed for each transfer
    const finder = this._finder(config, conns, main, signal);
    // user 2026-12-10: the side buys its listing the moment main has listed it (main goes on
    // listing meanwhile); one side's buys go one after the other on its own connection
    const sideChains = new Map();
    const inflight = [];
    const buyNow = t => {
      const p = (sideChains.get(t.sideId) || Promise.resolve())
        .then(() => this._buyOne(config, conns, t, signal))
        .catch(error => { if (error?.name !== 'AbortError') { Object.assign(t, { status: 'buyFailed', error: error.message }); this.onChanged(); } });
      sideChains.set(t.sideId, p);
      inflight.push(p);
    };
    for (const t of this.run.transfers) {
      if (signal.aborted) throw abortError();
      await this._hold(signal);
      this._step('finding', { side: t.sideName, currency: t.currency, n: this.run.transfers.indexOf(t) + 1, of: this.run.transfers.length });
      let p;
      try { p = await finder.next(); } catch (error) {
        if (error?.name === 'AbortError') throw error;
        // the listings already on the market are still bought and claimed (user 2026-12-06: they
        // stayed on the market and had to be bought by hand)
        this._log(config.mainId, 'warning', 'findStopped', { error: error.message }, `No more cheap players: ${error.message} · the listed ones are finished`);
        for (const x of this.run.transfers.filter(x => x.status === 'planned')) Object.assign(x, { status: 'noPlayer', error: error.message });
        break;
      }
      if (!p) { t.status = 'noPlayer'; t.error = 'No cheap player could be found.'; continue; }
      Object.assign(t, { player: p.name, playerId: p.id, source: p.source, salary: p.salary, status: 'listing' });
      this.onChanged();
      const r = await main.sell(p.id, t.price, t.currency).catch(error => ({ success: false, message: error.message }));
      if (!r?.success) { Object.assign(t, { status: 'listFailed', error: String(r?.message || 'refused') }); this._log(config.mainId, 'warning', 'listFailed', { name: p.name, price: t.price, currency: t.currency, error: t.error }, `${p.name} could not be listed at ${t.price} ${t.currency}: ${t.error}`); continue; }
      const mine = x => (x.playerId || x.player?.id) === p.id && x.status === 'LISTED' && Number(x.price) === t.price && x.paymentMode === CURRENCIES[t.currency].mode;
      // the first page first (one call), every page only when it is not there
      const ticket = (await this._listings(main, { firstOnly: true }).catch(() => [])).find(mine) || (await this._listings(main).catch(() => [])).find(mine);
      Object.assign(t, { ticketId: ticket?.id || null, status: ticket ? 'listed' : 'listFailed', error: ticket ? null : 'The listing was not found after listing.' });
      this.onChanged();
      if (ticket) buyNow(t);
      await sleep(this.timing.gapMs, signal);
    }
    // 4. the buys started while listing are waited for; a listing left unbought (none normally) is
    // bought below, every side at the same time
    if (inflight.length) { this._step('buying', { n: inflight.length }); await Promise.all(inflight); }
    if (signal.aborted) throw abortError();
    const ready = this.run.transfers.filter(t => t.status === 'listed');
    if (!ready.length && !this.run.transfers.some(t => t.status === 'bought')) return { reason: 'noPlayers' };
    if (ready.length) this._step('buying', { n: ready.length });
    const bySide = new Map();
    for (const t of ready) { if (!bySide.has(t.sideId)) bySide.set(t.sideId, []); bySide.get(t.sideId).push(t); }
    await this._pause([...bySide.keys()].filter(id => !conns.has(id)));
    // The seller check reads main's listings ONCE and every side checks against that copy (user
    // 2026-12-06: each side read every page of main's listings itself, and main's socket serves one
    // request at a time: 172 sides waited over an hour). Only main lists, so the copy stays right;
    // a ticket missing from it is read again at most every 30 s, shared by all who wait for it.
    let snap = null, snapAt = 0, snapP = null;
    const listingsOf = async (fresh = false) => {
      if (snap && !(fresh && this.now() - snapAt > 30000)) return snap;
      snapP ||= this._listings(main).then(l => { snap = new Map(l.map(x => [x.id, x])); snapAt = this.now(); }).finally(() => { snapP = null; });
      await snapP;
      return snap;
    };
    await listingsOf().catch(() => {});
    await eachAtOnce([...bySide.entries()], async ([sideId, list]) => {
      let c;
      try { c = await this._conn(conns, sideId, signal); } catch (error) {
        if (error?.name === 'AbortError') throw error;
        for (const t of list) Object.assign(t, { status: 'buyFailed', error: error.message });
        this._row(sideId, { status: 'error', note: error.message });
        this._log(sideId, 'warning', 'loginFailed', { error: error.message }, `Could not be read: ${error.message}`);
        return;
      }
      this._row(sideId, { status: 'buying' });
      for (const t of list) {
        // the seller check: the listing must still be main's, the planned player, at the planned price
        const fits = x => x && x.status === 'LISTED' && (x.playerId || x.player?.id) === t.playerId && Number(x.price) === t.price;
        let ok = fits((await listingsOf().catch(() => null))?.get(t.ticketId));
        if (!ok) ok = fits((await listingsOf(true).catch(() => null))?.get(t.ticketId));
        if (!ok) { Object.assign(t, { status: 'buyFailed', error: 'The listing is no longer there.' }); continue; }
        t.status = 'buying'; this.onChanged();
        const r = await this._write(c, 'market:buyPlayer', { userId: c.userId, ticketId: t.ticketId }, 'market:buyResult').catch(error => ({ success: false, message: error.message }));
        Object.assign(t, r?.success ? { status: 'bought', error: null } : { status: 'buyFailed', error: String(r?.message || r?.error || 'refused') });
        if (!r?.success) this._log(sideId, 'warning', 'buyFailed', { name: t.player, price: t.price, currency: t.currency, error: t.error }, `${t.player} could not be bought (${t.price} ${t.currency}): ${t.error}`);
        this.onChanged();
        if (list.length > 1) await sleep(this.timing.gapMs, signal);
      }
      this._row(sideId, { status: 'done' });
    });
    if (this._helpers?.players) this._log(null, 'info', 'helpers', { accounts: this._helpers.accounts, players: this._helpers.players }, `${this._helpers.players} cheap player(s) came from ${this._helpers.accounts} other account(s)`);
    // 4b. option: the players that moved to the sides come back to main by trade and become star
    // cards there (before the sales are claimed: main's socket serves one request at a time)
    if (config.cardMoved) {
      try { await this._cardMoved(config, conns, main, signal); } catch (error) {
        if (error?.name === 'AbortError') throw error;
        this._log(config.mainId, 'warning', 'findStopped', { error: error.message }, `Star cards stopped: ${error.message} · the sales are still claimed`);
      }
    }
    // 5. main claims the sales
    await this._hold(signal);
    this._step('mainClaim');
    const mine = new Set(this.run.transfers.filter(t => t.status === 'bought').map(t => t.ticketId));
    const claimed = await this._claim(config.mainId, main, { only: mine });
    for (const row of claimed) {
      const t = this.run.transfers.find(x => x.ticketId === row.ticketId);
      if (t) Object.assign(t, row.claimed ? { status: 'claimed', payout: row.payout, fee: row.fee } : { status: 'claimFailed', error: row.error });
    }
    // a listing nobody bought is taken off the market again (the player comes back to main)
    for (const t of this.run.transfers.filter(x => x.status === 'buyFailed' && x.ticketId)) {
      await this._write(main, 'market:cancelPlayerListing', { userId: main.userId, ticketId: t.ticketId }, 'market:cancelResult').catch(() => null);
    }
    this._row(config.mainId, { status: 'done' });
    const failed = this.run.transfers.filter(t => t.status !== 'claimed').length;
    return { reason: failed ? 'partial' : 'done' };
  }

  // Cheap players for main, one at a time: main's Scout → main's friends' Scouts → spenders.
  _finder(config, conns, main, signal) {
    const roleMap = this._roleMap();
    const used = new Set();
    const pool = [];
    let owned = null;
    const fits = a => a && !a.isSigned && Number(a.baseSalary) <= config.maxTk && !(roleMap.get(a.id) || []).length && !used.has(a.id) && !owned?.has(a.id);
    const refreshOwned = async () => { owned = R.rosterOf(await main.roster()).ids; };
    const take = (p, source) => { used.add(p.id); return { id: p.id, name: p.visualName || p.name, salary: Number(p.signedSalary || p.baseSalary) || null, source }; };
    let scoutDone = false, friendsDone = false, spendersDone = !config.useSpenders || !this.friendNet;
    const sideSet = new Set(config.sideIds);
    let owners = null;
    // a friend's Scout board is the same whoever reads it: one with nothing cheap on it is not
    // read again in this run (2026-11-08: 60 spenders read the same empty boards for minutes)
    const emptyOwners = new Set();
    const where = name => this._step('scanning', { where: name });
    const readBoards = async (viewerId, us) => {
      const out = [];
      for (let i = 0; i < us.length; i += 50) {
        if (signal.aborted) throw abortError();
        const part = us.slice(i, i + 50);
        const boards = await Promise.all(part.map(u => this.friendNet.board(viewerId, u, signal).catch(() => null)));
        // a friend's board signs only in its last 10 minutes (2026-12 update): a closed one counts as empty
        part.forEach((u, k) => { if (boards[k]?.signable === false || !(boards[k]?.freeAgents || []).some(fits)) emptyOwners.add(u); else out.push([u, boards[k]]); });
      }
      return out;
    };
    // every other account may help (spenders first, then accounts that are not sides, then the
    // sides); Auto Trade's own accounts are left alone
    const rank = a => (a.role === 'spender' ? 0 : sideSet.has(a.id) ? 2 : 1);
    // an account that buys in this transfer is not a helper (user 2026-12-10: the sides buy while
    // main lists, a helper signs and trades at the same time)
    const buyers = new Set(this.run.transfers.map(t => t.sideId));
    const spenderQueue = this.store.getAccounts()
      .filter(a => a.id !== config.mainId && !buyers.has(a.id) && !this.isBusy(a.id) && this.run.accounts[a.id]?.status !== 'error')
      .map((a, i) => ({ id: a.id, k: rank(a) * 1e6 + i })).sort((x, y) => x.k - y.k).map(x => x.id);
    const fromScout = async () => {
      const fa = await main.freeAgents().catch(() => null);
      const cand = (fa?.freeAgents || []).find(fits);
      if (!cand) { scoutDone = true; return null; }
      const r = await main.sign(cand.id).catch(() => null);
      used.add(cand.id);
      if (!r?.success) return null;
      return take(cand, 'scout');
    };
    const fromFriends = async () => {
      if (!this.friendNet) { friendsDone = true; return null; }
      if (!owners) {
        const f = await this.friendNet.friendsOf(config.mainId, { signal }).catch(() => null);
        owners = f ? [...f.ids].map(u => ({ u, name: f.names.get(u) })) : [];
      }
      while (owners.length) {
        const o = owners[0];
        if (emptyOwners.has(o.u)) { owners.shift(); continue; }
        where(o.name || '?');
        const board = await this.friendNet.board(config.mainId, o.u, signal).catch(() => null);
        if (board?.signable === false || !(board?.freeAgents || []).some(fits)) emptyOwners.add(o.u);
        const cand = board?.signable === false ? null : (board?.freeAgents || []).find(fits);
        if (!cand) { owners.shift(); continue; }
        const r = await this.friendNet.signFrom(config.mainId, o.u, cand.id, signal).catch(() => null);
        used.add(cand.id);
        if (r?.success) return take(cand, `friend:${o.name || '?'}`);
        // outside the friend's 10-minute window the whole board is refused: next friend (user 2026-12-03)
        if (windowRefusal(r)) { emptyOwners.add(o.u); owners.shift(); continue; }
        if (/limit|daily|today|maximum|too many/i.test(String(r?.message || r?.error || ''))) { owners.length = 0; break; }
      }
      friendsDone = true;
      return null;
    };
    // a spender signs a batch (its Scout, then its friends' Scouts) and trades it to main as
    // main has room; what main has no room for yet waits on the spender for the next trade
    const waiting = []; // { sp, players }
    let mainBroke = false;
    const tradeWaiting = async () => {
      const w = waiting[0];
      const mainRoster = R.rosterOf(await main.roster());
      let fit = w.players.slice(0, Math.max(0, R.ROSTER_MAX - mainRoster.total));
      // main pays the salaries of the players it receives: only as many as its TK covers
      const tk = await main.funds().catch(() => NaN);
      if (Number.isFinite(tk)) {
        let sum = 0;
        fit = fit.filter(p => { const s = Number(p.salary) || 0; if (sum + s > tk) return false; sum += s; return true; });
        if (!fit.length) {
          this._log(config.mainId, 'warning', 'mainNoTk', { tk }, `${this._name(config.mainId)} has not enough TK (${tk}) for the salary of another player · no more players from other accounts`);
          waiting.length = 0; spenderQueue.length = 0; mainBroke = true;
          return null;
        }
      }
      if (!fit.length) return null;
      this._step('trading', { spender: this._name(w.sp), n: fit.length });
      const traded = await this._trade(main, conns.get(w.sp), fit, signal);
      if (!traded.success) { this._log(w.sp, 'warning', 'tradeFailed', { error: traded.message }, `Trade to ${this._name(config.mainId)} failed: ${traded.message}`); waiting.shift(); return null; }
      w.players = w.players.slice(fit.length);
      if (!w.players.length) waiting.shift();
      pool.push(...fit);
      return pool.shift();
    };
    // a wave of helpers (up to 200 at once): each signs a batch from its own Scout, then its
    // friends' Scouts; the batches are traded to main one after the other
    const reserved = id => this.run.transfers.filter(t => t.sideId === id && ['planned', 'listing', 'listed'].includes(t.status)).length;
    const helperWork = async (sp, want) => {
      let c;
      try { c = await this._conn(conns, sp, signal); } catch (error) { if (error?.name === 'AbortError') throw error; return false; }
      const spRoster = R.rosterOf(await c.roster());
      const room = Math.min(want, R.ROSTER_MAX - spRoster.total - reserved(sp));
      if (room <= 0) return false;
      const tk = await c.funds().catch(() => NaN);
      const got = [];
      const spFits = a => fits(a) && !spRoster.ids.has(a.id);
      const sign = async a => {
        used.add(a.id);
        const r = await c.sign(a.id).catch(() => null);
        if (r?.success) got.push(take(a, `spender:${this._name(sp)}`));
      };
      const fa = await c.freeAgents().catch(() => null);
      for (const a of (fa?.freeAgents || []).filter(spFits)) {
        if (got.length >= room || (Number.isFinite(tk) && tk < Number(a.baseSalary) * (got.length + 1))) break;
        await sign(a);
      }
      if (got.length < room && this.friendNet) {
        const f = await this.friendNet.friendsOf(sp, { signal }).catch(() => null);
        const us = (f ? [...f.ids] : []).filter(u => !emptyOwners.has(u));
        for (const [u, board] of await readBoards(sp, us)) {
          if (got.length >= room) break;
          for (const a of (board?.freeAgents || []).filter(spFits)) {
            if (got.length >= room) break;
            used.add(a.id);
            const r = await this.friendNet.signFrom(sp, u, a.id, signal).catch(() => null);
            if (r?.success) got.push(take(a, `spender:${this._name(sp)}`));
            else if (windowRefusal(r)) { emptyOwners.add(u); used.delete(a.id); break; } // the board's window is shut: the rest would be refused too
          }
        }
      }
      if (got.length) { waiting.push({ sp, players: got }); this._helpers.players += got.length; }
      return got.length >= room; // filled its batch: it may have more
    };
    const fromSpender = async () => {
      if (mainBroke) { spendersDone = true; return null; }
      while (waiting.length) { const p = await tradeWaiting(); if (p) return p; if (waiting.length && !pool.length) break; }
      while (spenderQueue.length) {
        const planned = this.run.transfers.filter(t => t.status === 'planned').length;
        const inWait = waiting.reduce((n, w) => n + w.players.length, 0);
        const want = Math.max(1, Math.min(TRADE_BATCH, planned - pool.length - inWait));
        const size = Math.min(WIDE, spenderQueue.length, Math.max(1, Math.ceil(Math.max(1, planned - pool.length - inWait) / want)));
        const wave = spenderQueue.splice(0, size);
        this._step('helpers', { n: wave.length, left: spenderQueue.length });
        const resume = await this.pauseHelpers?.(wave).catch(() => null);
        if (resume) this._helperResumes.push(resume);
        this._helpers.accounts += wave.length;
        const again = [];
        await eachAtOnce(wave, async id => { if (await helperWork(id, want).catch(() => false)) again.push(id); });
        // a helper that filled its batch stays first in line
        spenderQueue.unshift(...wave.filter(id => again.includes(id)));
        if (signal.aborted) throw abortError();
        while (waiting.length) { const p = await tradeWaiting(); if (p) return p; if (waiting.length && !pool.length) break; }
        if (pool.length) return pool.shift();
      }
      spendersDone = true;
      return null;
    };
    return {
      next: async () => {
        if (pool.length) return pool.shift();
        if (!owned) await refreshOwned();
        const mainRoster = R.rosterOf(await main.roster());
        if (mainRoster.total >= R.ROSTER_MAX) throw new Error(`The roster of ${this._name(config.mainId)} is full: it needs one free place.`);
        while (!scoutDone) { const p = await fromScout(); if (p) return p; }
        while (!friendsDone) { const p = await fromFriends(); if (p) return p; }
        while (!spendersDone) { const p = await fromSpender(); if (p) return p; }
        return null;
      }
    };
  }

  // Option "cardMoved": every side that bought one of main's players trades it back (the side
  // hosts, main joins and pays the salary in TK), then main makes it a star card (Make).
  async _cardMoved(config, conns, main, signal) {
    const task = 'APK Transfer';
    const bySide = new Map();
    for (const t of this.run.transfers.filter(x => x.status === 'bought')) { if (!bySide.has(t.sideId)) bySide.set(t.sideId, []); bySide.get(t.sideId).push(t); }
    const tally = { cards: 0, failed: 0, sides: bySide.size };
    let broke = false;
    for (const [sideId, list] of bySide) {
      if (signal.aborted) throw abortError();
      const side = conns.get(sideId);
      if (!side || broke) { tally.failed += list.length; continue; }
      this._step('cardMoved', { side: this._name(sideId), n: tally.cards + tally.failed + 1, of: this.run.transfers.filter(x => x.status === 'bought').length });
      for (let i = 0; i < list.length; i += TRADE_BATCH) {
        const part = list.slice(i, i + TRADE_BATCH);
        const salary = part.reduce((n, t) => n + (Number(t.salary) || 0), 0);
        const tk = await main.funds().catch(() => NaN);
        const room = R.ROSTER_MAX - R.rosterOf(await main.roster()).total;
        if (Number.isFinite(tk) && tk < salary) { broke = true; tally.failed += list.length - i; this._log(config.mainId, 'warning', 'cardNoTk', { have: tk, need: salary }, `${this._name(config.mainId)} has ${tk} TK, the salaries need ${salary}: the rest stays on the sides`); break; }
        if (room < part.length) { tally.failed += part.length; this._log(config.mainId, 'warning', 'cardNoRoom', { name: part[0].player }, `${this._name(config.mainId)} has no free roster place for the players coming back`); continue; }
        // a trade room the game did not answer for is tried again after a pause (2026-12-28: 3 of 26
        // sides "No tradeRoomList" → the players stayed on alliance accounts over the salary cap)
        let traded = await this._trade(main, side, part.map(t => ({ id: t.playerId })), signal);
        for (let k = 1; !traded.success && k <= TRADE_RETRIES && TRADE_TRANSIENT.test(traded.message || ''); k++) {
          await sleep(TRADE_RETRY_MS * k, signal);
          traded = await this._trade(main, side, part.map(t => ({ id: t.playerId })), signal);
        }
        if (!traded.success) { tally.failed += part.length; this._log(sideId, 'warning', 'cardTradeFailed', { error: traded.message }, `Trade back to ${this._name(config.mainId)} failed: ${traded.message}`); continue; }
        let r = null;
        for (let k = 0; k < 6; k++) {
          r = await main.makeCards(part.map(t => t.playerId)).catch(error => ({ success: false, message: error.message }));
          if (r?.success) break;
          const wait = Number(String(r?.message || '').match(/wait (\d+)/i)?.[1]);
          if (!Number.isFinite(wait)) break;
          await sleep(wait * 1000 + 700, signal);
        }
        if (r?.success) { tally.cards += part.length; for (const t of part) t.card = true; }
        else { tally.failed += part.length; this._log(config.mainId, 'warning', 'cardFailed', { name: part.map(t => t.player).join(', '), error: String(r?.message || r?.error || 'refused') }, `${part.map(t => t.player).join(', ')} came back but could not be made a card: ${r?.message || r?.error || 'refused'}`); }
        this.onChanged();
        await sleep(this.timing.gapMs, signal);
      }
    }
    this.run.cards = tally;
    this._log(null, tally.failed ? 'warning' : 'success', 'cardsDone', tally, `Turned into star cards on ${this._name(config.mainId)} · ${tally.cards} player(s)${tally.failed ? ` · ${tally.failed} stayed on the sides` : ''}`);
    this.onChanged();
  }

  // The spender hosts, main joins; the spender gives `players`, main gives nothing (pays their salary in TK).
  async _trade(main, spender, players, signal) {
    const password = String(crypto.randomInt(10000000, 99999999));
    let roomId = null;
    try {
      roomId = await spender.createRoom('APK', password);
      const joined = spender.expect('joinedRoomData', d => d?.roomId === roomId);
      const room = await main.joinRoom(roomId, password);
      await joined.catch(() => null);
      const sel = players.map(p => (room.hostPlayers || []).find(x => x.id === p.id));
      if (sel.some(x => !x)) return { success: false, message: 'A player is not offered in the trade room.' };
      const upd = main.expect('tradeSelectionUpdate', d => d?.roomId === roomId && sameIds(d.hostSelectedPlayers, sel));
      spender.select(roomId, sel);
      await upd;
      await sleep(300, signal);
      for (let attempt = 1; ; attempt++) {
        const both = main.expect('acceptTradeUpdate', d => d?.hostAccepted && d?.guestAccepted, ACCEPT_WAIT_MS);
        spender.accept(roomId);
        await sleep(250, signal);
        main.accept(roomId);
        try { await both; break; } catch (error) { if (attempt >= ACCEPT_TRIES) throw error; }
      }
      const resultP = main.expect('tradeResult', () => true);
      main.confirm(roomId, sel, []);
      const result = await resultP;
      return { success: Boolean(result?.success), message: result?.message || '' };
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return { success: false, message: error.message };
    } finally {
      if (roomId) spender.cancelRoom(roomId);
      main.leave();
    }
  }

  _report(result) {
    const r = this.run;
    const sum = (list, k) => list.reduce((n, x) => n + (Number(x[k]) || 0), 0);
    const totals = {};
    for (const cur of ['APK', 'TIX']) {
      const done = r.transfers.filter(t => t.currency === cur && t.status === 'claimed');
      totals[cur] = { sent: sum(done, 'price'), received: sum(done, 'payout'), fee: sum(done, 'fee'), count: done.length,
        preClaimed: Object.values(r.accounts).reduce((n, a) => n + (a.claimed[cur] || 0), 0) - sum(done, 'payout'),
        preFee: Object.values(r.accounts).reduce((n, a) => n + (a.claimed[`fee${cur}`] || 0), 0) - sum(done, 'fee') };
    }
    r.totals = totals;
    const report = { ...JSON.parse(JSON.stringify(r)), finishedAt: new Date(this.now()).toISOString(), reason: result?.reason || 'error', error: result?.error || null };
    const settings = this.store.getSettings?.() || {};
    this.store.saveSettings?.({ ...settings, apkTransferReport: report });
    const params = { apk: totals.APK.received, tix: totals.TIX.received, feeApk: totals.APK.fee, feeTix: totals.TIX.fee, n: totals.APK.count + totals.TIX.count, of: r.transfers.length };
    const line = `${params.n}/${params.of} transfer(s) · main got ${params.apk} APK (fee ${params.feeApk}) · ${params.tix} TIX (fee ${params.feeTix})`;
    const lines = {
      done: ['success', 'done', `APK transfer finished · ${line}`],
      partial: ['warning', 'partial', `APK transfer finished with gaps · ${line}`],
      nothingEligible: ['warning', 'nothingEligible', 'APK transfer: no account has the minimum balance'],
      noPlayers: ['warning', 'noPlayers', `APK transfer: no cheap player could be found or listed · ${line}`],
      stopped: ['info', 'stopped', `APK transfer stopped · ${line}`],
      error: ['error', 'summaryError', `APK transfer stopped with an error · ${line}`]
    }[report.reason] || ['info', 'stopped', line];
    this._log(null, lines[0], lines[1], params, lines[2]);
  }
}


module.exports = { ApkTransferService, normalizeConfig, planTransfers, marketFee, limitPick, netOf };
