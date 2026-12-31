const crypto = require('crypto');
const { TradeGameAccount, sleep, abortError } = require('./trade-game-client.cjs');
const { GameSocket } = require('./game-socket.cjs');
const { eachWithSocket } = require('./wide.cjs');
// The sides' TK and listings are read WITHOUT signing in (anonymous reads by userId, checked live
// 2026-12-06) on a few shared sockets. Signing every side in at once (1000 sockets) made 277 of them
// time out ("Game socket connection timed out", 2026-12-06); now only the side being used signs in.
const READ_SOCKETS = 40; // 2026-12-28: ~1.8 requests a second per connection (game-socket pace)
const R = require('./trade-rules.cjs');

// TK transfer (user rules 2026-10-25): moves TK from side accounts to the main account
// without spending TK. One round with one side account:
//   1. main buys up to 5 of the side's own APK listings on the market
//      (price ≤ max APK, salary ≥ min salary, never a player main already owns, never two
//      copies of one player) — main pays APK, the side's sale is claimed;
//   2. trade: the side hosts a room, main gives those players back, the side gives nothing
//      → the side pays main their salary sum in TK (the game's trade rule);
//   3. the side lists the same players again at the same APK price.
// Sides go in TK order (highest first, re-sorted every round). It stops when the TK
// target is passed, when main's APK runs out, or when no side has a usable listing.
// Game events: market:getMyPlayerListings / market:buyPlayer / market:settleTicket /
// market:sellPlayer, getTeamOptimized, getUserBasicInfo, Trade Center (trade-game-client).
const ROUND_MAX = 5;
// APK left on a side after its sales (user 2026-12-22): 20 APK listings leave 17 APK each; 60+ is
// what moves to main with the least loss. Sides with 17-59 APK sell first (closest to 60 first)
// until they pass 60; after that a side is used until its TK / listings run out.
const APK_LOW = 17;
const APK_GOAL = 60;
const BUY_GAP_MS = 2200;          // the game wants ≥ 2 s between purchases ("wait N" answers are waited out)
// A trade the game refuses with a temporary error (2026-12-05: "Transaction already closed" ended a
// 35-minute run) is tried again with growing waits; before each retry main's roster shows whether
// it went through after all.
const TRADE_TRIES = 6;
const { pageCount } = require('./market-pages.cjs');
const ACCEPT_WAIT_MS = 7000;
const ACCEPT_TRIES = 3;
const MAX_ROUNDS = 500;
const ROOM_DESCRIPTION = 'TK';

const sameIds = (a, b) => (a || []).length === (b || []).length && (a || []).every(x => (b || []).some(y => y?.id === x?.id));

function normalizeConfig(raw = {}) {
  const int = (v, d) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);
  return {
    mainId: raw.mainId || (Array.isArray(raw.mainIds) ? raw.mainIds[0] : null) || null,
    // several targets at once (user 2026-11-28): each one is a main of its own run
    mainIds: [...new Set((Array.isArray(raw.mainIds) && raw.mainIds.length ? raw.mainIds : [raw.mainId]).filter(Boolean))],
    sideIds: [...new Set((raw.sideIds || []).filter(Boolean))].filter(id => id !== raw.mainId && !(raw.mainIds || []).includes(id)),
    minSalary: Math.min(2500, Math.max(0, int(raw.minSalary, 0))),
    maxApk: Math.max(20, int(raw.maxApk, 20)),
    targetTk: Math.max(1, int(raw.targetTk, 50000))
  };
}
// what a run left unfinished (stopped, an error, APK out, the app closed): TK already moved per
// target, so "Continue" starts again with the same target and counts on from there
function carryOf(report) {
  if (!report || report.reason === 'target') return null;
  const runs = report.multi ? report.runs || [] : [report];
  const target = Number(report.config?.targetTk) || 0;
  const carry = {};
  for (const r of runs) { const id = r.config?.mainId; const tk = Number(r.transferred) || 0; if (id && tk < target) carry[id] = tk; }
  // a target of several that never started (no report of its own) starts from 0
  if (report.multi) for (const id of report.config?.mainIds || []) if (!runs.some(r => r.config?.mainId === id)) carry[id] = 0;
  return Object.keys(carry).length ? carry : null;
}

// A side's listings main may buy now, best first (higher price = more TK per round). The TK a trade
// moves is the players' price (baseSalary), not their signed salary (user 2026-11-28), so the
// limit ("minSalary" in the saved settings) and the side's TK check go by `value`.
// sideOwned: the side's roster — a player it already holds cannot come back in the trade
// ("guest/host would end up with duplicate players"), so it is never bought.
function pickListings(listings, { minSalary, maxApk, mainOwned, sideOwned = new Set(), count, sideFunds, handoff = false }) {
  const seen = new Set();
  const out = [];
  const over = []; // usable, but the side's TK does not cover the trade back
  let value = 0;
  const usable = listings
    .filter(t => t.status === 'LISTED' && t.currency === 'APK' && t.price <= maxApk && t.value >= minSalary && t.playerId && !mainOwned.has(t.playerId) && !sideOwned.has(t.playerId))
    .sort((a, b) => b.value - a.value || a.price - b.price);
  for (const t of usable) {
    if (out.length >= count) break;
    if (seen.has(t.playerId)) continue;
    if (value + t.value > sideFunds) { over.push(t); continue; }
    seen.add(t.playerId);
    out.push(t);
    value += t.value;
  }
  // user 2026-12-22: the last listing is bought too; another account takes the player (handoff)
  const last = handoff && out.length < count ? over.find(t => !seen.has(t.playerId)) : null;
  if (last) out.push({ ...last, handoff: true });
  return out;
}

// Why none of a side's listings can be bought (2026-12-20: "there are listings but it says none
// found" - every 2500 TK listing was a player main already had). Shown on the side's row and summed
// in the stop line.
function whyNot(listings, { minSalary, maxApk, mainOwned, sideOwned = new Set() }) {
  const w = { listed: 0, apk: 0, low: 0, top: 0, owned: 0, names: [] };
  for (const t of listings || []) {
    if (t.status !== 'LISTED' || t.currency !== 'APK' || !t.playerId) continue;
    w.listed++;
    if (t.price > maxApk) w.apk++;
    else if (t.value < minSalary) { w.low++; w.top = Math.max(w.top, t.value); }
    else if (mainOwned.has(t.playerId) || sideOwned.has(t.playerId)) { w.owned++; if (!w.names.includes(t.name)) w.names.push(t.name); }
  }
  return w;
}

function ticketRow(t) {
  const p = t?.player || {};
  return {
    ticketId: t.id, playerId: t.playerId || p.id || null,
    name: String(p.visualName || p.name || '?').trim(),
    salary: Number(t.signedSalary) || 0, price: Number(t.price) || 0,
    // the player's price: what a trade moves in TK
    value: Number(p.baseSalary) || Number(t.baseSalary) || Number(t.signedSalary) || 0,
    currency: t.paymentMode === 'APK_TICKET' ? 'APK' : t.paymentMode === 'TICKET' ? 'TIX' : t.paymentMode,
    status: t.status || null
  };
}

class TkTransferService {
  // pauseAccounts(ids) → resume(): Auto Play is stopped only on an account the run signs in, when
  // it signs in (user 2026-12-06: not on all 1000 sides for the whole run), and started again as soon
  // as the run is done with it
  constructor({ store, activity, sessions, onChanged, createSocket, pauseAccounts = null, now = () => Date.now(), timing = {}, child = false }) {
    Object.assign(this, { store, activity, sessions, createSocket, pauseAccounts, now, child });
    this.deps = { store, activity, sessions, onChanged, createSocket, pauseAccounts, now, timing };
    this._resumes = new Map();
    this.children = null; // several targets: one run each
    this.paused = false;
    this.onChanged = onChanged || (() => {});
    this.timing = { buyGapMs: BUY_GAP_MS, ...timing };
    this.controller = null;
    this.run = null;
  }

  snapshot() {
    const runs = this.children ? this.children.map(c => (c.run ? JSON.parse(JSON.stringify(c.run)) : null)).filter(Boolean) : null;
    const lastReport = this.store.getSettings?.()?.tkTransferReport || null;
    return { running: Boolean(this.controller), paused: Boolean(this.controller) && this.paused, run: this.run ? JSON.parse(JSON.stringify(this.run)) : null, runs, config: this.store.getSettings?.()?.tkTransfer || null, lastReport, canContinue: !this.controller && Boolean(carryOf(lastReport)) };
  }
  carry() { return carryOf(this.store.getSettings?.()?.tkTransferReport || null); }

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
  stop() { this.controller?.abort(); for (const c of this.children || []) c.stop(); }
  _account(id) { return this.store.getAccounts().find(a => a.id === id) || null; }
  _name(id) { return this._account(id)?.name || id; }
  // Auto Play back on an account the run is done with (never awaited: the run goes on)
  _resume(id) {
    const resume = this._resumes.get(id);
    if (!resume) return;
    this._resumes.delete(id);
    Promise.resolve().then(resume).catch(() => {});
  }
  _resumeAll() { for (const id of [...this._resumes.keys()]) this._resume(id); }
  async _userIdOf(id) {
    const known = this.store.getAccountProfile?.()?.accounts?.[id]?.userId;
    if (known) return known;
    const account = this._account(id);
    if (!account) throw new Error('Account not found.');
    return (await this.sessions.get(account, { owner: 'auto-trade' })).userId;
  }

  // TK / APK (and the listings) of many sides, read anonymously on READ_SOCKETS sockets. A side that
  // fails is tried once more at the end; still failing → logged and left out (not in the result).
  async _readSides(ids, { listings = false, roster = false } = {}, signal) {
    const out = new Map();
    let todo = [...ids];
    for (let pass = 1; pass <= 2 && todo.length; pass++) {
      const failed = new Map();
      await eachWithSocket(todo, () => GameSocket.open({ createSocket: this.createSocket, path: '/socket/', signal }), async (gs, id) => {
        if (signal?.aborted) throw abortError();
        const c = { conn: gs, userId: await this._userIdOf(id), signal };
        const bal = await this._balance(c);
        if (!Number.isFinite(bal.tk)) throw new Error('TK could not be read.');
        const rows = listings ? await this._listings(c) : null;
        let team = null;
        if (roster) {
          team = await gs.ack('getTeamOptimized', { userId: c.userId }, { signal, timeoutMs: 20000 });
          if (!team?.players) throw new Error('The roster could not be read.');
        }
        out.set(id, { bal, listings: rows, roster: team });
      }, { limit: READ_SOCKETS, onError: (id, error) => failed.set(id, error) });
      if (signal?.aborted) throw abortError();
      todo = [...failed.keys()];
      if (pass === 2) for (const [id, error] of failed) {
        this._row?.(id, { status: 'error', note: error.message });
        this._log(id, 'warning', 'loginFailed', { error: error.message }, `Could not connect: ${error.message}`);
      }
    }
    return out;
  }
  _log(id, level, code, params, message) {
    this.activity.add({ level, accountId: id || null, accountName: id ? this._name(id) : '', taskName: 'TK Transfer', code: `tk.${code}`, params, message });
  }
  _row(id, patch) { Object.assign(this.run.accounts[id], patch); this.onChanged(); }
  // a side left out with no usable listing: the reasons on its row and in the run's sum
  _whyNone(id, w) {
    const s = this.run.why;
    for (const k of ['listed', 'apk', 'low', 'owned']) s[k] += w[k];
    s.top = Math.max(s.top, w.top);
    for (const n of w.names) if (!s.names.includes(n)) s.names.push(n);
    this._row(id, { status: 'idle', note: 'noListings', why: { listed: w.listed, apk: w.apk, low: w.low, owned: w.owned, names: w.names.slice(0, 3) } });
  }
  _step(step, params = {}) { this.run.step = step; this.run.stepParams = params; this.onChanged(); }

  saveConfig(raw) {
    const config = normalizeConfig(raw);
    const settings = this.store.getSettings?.() || {};
    this.store.saveSettings?.({ ...settings, tkTransfer: config });
    this.onChanged();
    return config;
  }

  validate(raw) {
    const c = normalizeConfig(raw);
    const ids = new Set(this.store.getAccounts().map(a => a.id));
    if (!c.mainIds.length || c.mainIds.some(id => !ids.has(id))) throw new Error('Choose the main account.');
    if (!c.sideIds.filter(id => ids.has(id)).length) throw new Error('Choose at least one side account.');
    const n = v => Number(v);
    if (!Number.isInteger(n(raw.minSalary)) || n(raw.minSalary) < 0 || n(raw.minSalary) > 2500) throw new Error('Minimum salary must be a whole number between 0 and 2500.');
    if (!Number.isInteger(n(raw.maxApk)) || n(raw.maxApk) < 20) throw new Error('Maximum APK must be a whole number, at least 20.');
    if (!Number.isInteger(n(raw.targetTk)) || n(raw.targetTk) < 1) throw new Error('Enter the TK to transfer.');
    return c;
  }

  // carry: { mainId: TK already moved } when a stopped run is continued (counts on to the same target)
  async runAndWait(raw, { signal, carry = null, save = true } = {}) {
    if (this.controller) throw new Error('TK transfer is already running.');
    const config = this.validate(raw);
    if (!this.child && save) this.saveConfig(config);
    this.paused = this.child ? this.paused : false;
    if (config.mainIds.length > 1) return this._runMany(config, signal, carry);
    this.children = null;
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    this.controller = controller;
    const accounts = {};
    for (const id of [config.mainId, ...config.sideIds]) accounts[id] = { accountId: id, name: this._name(id), main: id === config.mainId, funds: null, apk: null, bought: 0, apkSpent: 0, tk: 0, rounds: 0, relisted: 0, status: 'queued', note: null };
    const carried = Math.max(0, Number(carry?.[config.mainId]) || 0);
    this.run = { startedAt: new Date(this.now()).toISOString(), config, accounts, transferred: carried, carried, apkSpent: 0, rounds: 0, step: 'starting', stepParams: {}, result: null, items: [], why: { listed: 0, apk: 0, low: 0, top: 0, owned: 0, names: [] } };
    this._log(null, 'info', 'start', { main: this._name(config.mainId), sides: config.sideIds.length, target: config.targetTk }, `TK transfer started · main ${this._name(config.mainId)} · ${config.sideIds.length} side account(s) · target ${config.targetTk} TK`);
    this.onChanged();
    const conns = new Map();
    let result = null;
    try {
      result = await this._go(config, conns, controller.signal);
    } catch (error) {
      result = error?.name === 'AbortError' ? { reason: 'stopped' } : { reason: 'error', error: error.message };
      if (result.reason === 'error') this._log(null, 'error', 'failed', { error: error.message }, `TK transfer stopped: ${error.message}`);
    } finally {
      for (const c of conns.values()) c.close();
      this._resumeAll();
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

  async _conn(conns, id, signal) {
    if (conns.has(id)) return conns.get(id);
    this._row(id, { status: 'login' });
    if (this.pauseAccounts && !this._resumes.has(id)) {
      const resume = await this.pauseAccounts([id]).catch(() => null);
      if (resume) this._resumes.set(id, resume);
    }
    const c = await TradeGameAccount.open({ owner: 'TK Transfer', account: this._account(id), sessions: this.sessions, createSocket: this.createSocket, signal });
    conns.set(id, c);
    this._row(id, { status: 'ready' });
    return c;
  }

  async _balance(c) {
    const info = await c.conn.call('getUserBasicInfo', { userId: c.userId }, 'userBasicInfo', { signal: c.signal, timeoutMs: 20000 });
    return { tk: Number(info?.funds), apk: Number(info?.autoPKTickets) };
  }

  async _listings(c) {
    const page = n => c.conn.call('market:getMyPlayerListings', { userId: c.userId, page: n, search: '', basePlayersOnly: false }, 'market:myPlayerListingsData', { signal: c.signal, timeoutMs: 20000 });
    const first = await page(1);
    const pages = pageCount(first);
    const rows = (first?.tickets || []).map(ticketRow);
    for (let n = 2; n <= pages; n++) rows.push(...((await page(n))?.tickets || []).map(ticketRow));
    const seen = new Set();
    return rows.filter(r => !seen.has(r.ticketId) && seen.add(r.ticketId));
  }

  // Market write with the game's "please wait" handling.
  async _write(c, event, payload, reply) {
    for (let attempt = 0; ; attempt++) {
      const r = await c.conn.call(event, payload, reply, { signal: c.signal, timeoutMs: 20000 });
      const raw = Number(r?.retryAfter ?? String(r?.message || '').match(/wait (\d+)/i)?.[1]);
      if (r?.success || !Number.isFinite(raw) || attempt >= 4) return r;
      await sleep((raw > 100 ? raw : raw * 1000) + 300, c.signal);
    }
  }

  async _go(config, conns, signal) {
    const main = await this._conn(conns, config.mainId, signal);
    const blocked = new Set();          // sides with nothing usable right now
    // listings the game refused to sell (2026-12-22: "Server error while buying player" on one
    // Wembanyama ended the whole run at ~300k with "no usable listing left"): left out from then on
    const bad = new Set();
    const usable = list => (list || []).filter(t => !bad.has(t.ticketId));
    const balances = new Map();         // side → TK; only the side used in a round is read again
    const info = new Map();             // side → anonymous listings + roster (read with the TK)
    const apks = new Map();             // side → APK
    let lastSide = null;
    let apkRefused = 0;                 // rounds in a row the game refused a buy for APK
    for (let round = 0; round < MAX_ROUNDS; round++) {
      await this._hold(signal);
      if (this.run.transferred >= config.targetTk) return { reason: 'target' };
      // the app may close in the middle: what is moved so far is kept for "Continue"
      if (!this.child && round > 0) { const settings = this.store.getSettings?.() || {}; this.store.saveSettings?.({ ...settings, tkTransferReport: { startedAt: this.run.startedAt, config, transferred: this.run.transferred, apkSpent: this.run.apkSpent, rounds: this.run.rounds, reason: 'interrupted', error: null, accounts: [], items: [] } }); }
      // main: room in the roster, APK, owned players
      const mainRoster = R.rosterOf(await main.roster());
      const mainBal = await this._balance(main);
      this._row(config.mainId, { funds: mainBal.tk, apk: mainBal.apk, status: 'ready' });
      const mainFree = R.ROSTER_MAX - mainRoster.total;
      if (mainFree <= 0) throw new Error(`The roster of ${this._name(config.mainId)} is full (${R.ROSTER_MAX}).`);
      // sides in TK order (highest first)
      this._step('order');
      const sides = [];
      // every side's TK read anonymously (no sign-in); later rounds read only the side used last,
      // the others' TK does not change. Buying stays in order.
      const want = config.sideIds.filter(id => !blocked.has(id) && (!balances.has(id) || id === lastSide));
      if (want.length) {
        // listings and roster too, so a side with nothing to move is skipped WITHOUT signing in
        // (2026-12-06: the sides were signed in one by one only to find no usable listing)
        const read = await this._readSides(want, { listings: true, roster: true }, signal);
        for (const id of want) {
          const x = read.get(id);
          if (!x) { blocked.add(id); balances.delete(id); info.delete(id); continue; }
          balances.set(id, x.bal.tk);
          apks.set(id, Number(x.bal.apk) || 0);
          info.set(id, x);
          this._row(id, { funds: x.bal.tk, apk: x.bal.apk });
        }
      }
      for (const id of config.sideIds) if (!blocked.has(id) && balances.has(id)) sides.push({ id, c: conns.get(id) || null, tk: balances.get(id) });
      // order (user 2026-12-22): the side in use stays until its TK / listings run out; sides with
      // 17-59 APK come first, closest to 60 first, and while one is left a side past 60 gives way
      const mid = id => { const a = apks.get(id) || 0; return a >= APK_LOW && a < APK_GOAL; };
      const midLeft = sides.some(x => x.id !== lastSide && mid(x.id));
      const rank = x => (x.id === lastSide && (mid(x.id) || !midLeft) ? 0 : mid(x.id) ? 1 : 2);
      sides.sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? (apks.get(b.id) || 0) - (apks.get(a.id) || 0) : b.tk - a.tk));
      // who takes the last listing's player: of the sides with no usable listing, the one with the most
      // TK that has room, does not have the player and can pay for it (user 2026-12-22)
      const hasUsable = id => {
        const x = info.get(id);
        if (!x) return true;
        return pickListings(usable(x.listings), { minSalary: config.minSalary, maxApk: config.maxApk, mainOwned: mainRoster.ids, sideOwned: R.rosterOf(x.roster).ids, count: 1, sideFunds: Infinity }).length > 0;
      };
      const receiverFor = (t, from, skip = new Set()) => config.sideIds
        .filter(id => id !== from && !skip.has(id) && info.has(id) && balances.has(id) && !hasUsable(id))
        .map(id => ({ id, tk: balances.get(id), ro: R.rosterOf(info.get(id).roster) }))
        .filter(x => x.tk >= t.value && x.ro.total < R.ROSTER_MAX && !x.ro.ids.has(t.playerId))
        .sort((a, b) => b.tk - a.tk)[0]?.id || null;
      const withReceiver = (picks, from) => picks.filter(t => !t.handoff || (t.to = receiverFor(t, from)));
      // only what main's APK pays for (in order, as they are bought)
      const affordable = picks => { let apk = mainBal.apk; return picks.filter(t => (apk >= t.price ? ((apk -= t.price), true) : false)); };
      // main's APK is below every usable listing → stop now; the sides were read one by one (signed in)
      // only to find main could not pay (user 2026-12-31)
      const cheapest = Math.min(...[...info.entries()].filter(([id]) => !blocked.has(id)).flatMap(([, x]) => usable(x.listings)
        .filter(t => t.status === 'LISTED' && t.currency === 'APK' && t.price <= config.maxApk && t.value >= config.minSalary && !mainRoster.ids.has(t.playerId))
        .map(t => t.price)));
      if (Number.isFinite(cheapest) && !(mainBal.apk >= cheapest)) return { reason: 'apk' };
      let did = false;
      let apkShort = false;
      for (const side of sides) {
        await this._hold(signal);
        this._step('reading', { side: this._name(side.id) });
        // what the anonymous read shows first: nothing to move → left out, no sign-in
        const pre = !side.c && info.get(side.id);
        if (pre) {
          const preRoster = R.rosterOf(pre.roster);
          const room0 = Math.min(ROUND_MAX, mainFree, R.ROSTER_MAX - preRoster.total);
          const can = withReceiver(pickListings(usable(pre.listings), { minSalary: config.minSalary, maxApk: config.maxApk, mainOwned: mainRoster.ids, sideOwned: preRoster.ids, count: room0, sideFunds: side.tk, handoff: true }), side.id);
          if (!can.length) {
            const any = (pre.listings || []).some(t => t.status === 'LISTED' && t.currency === 'APK' && t.price <= config.maxApk && t.value >= config.minSalary && !mainRoster.ids.has(t.playerId) && !preRoster.ids.has(t.playerId));
            if (any) this._row(side.id, { status: 'idle', note: room0 <= 0 ? 'roomFull' : 'noTk' });
            else this._whyNone(side.id, whyNot(pre.listings, { minSalary: config.minSalary, maxApk: config.maxApk, mainOwned: mainRoster.ids, sideOwned: preRoster.ids }));
            blocked.add(side.id);
            continue;
          }
          if (!affordable(can).length) { apkShort = true; continue; } // no sign-in for what main cannot pay
        }
        // only the side being used signs in
        if (!side.c) {
          side.c = await this._conn(conns, side.id, signal).catch(error => {
            if (error?.name === 'AbortError') throw error;
            this._row(side.id, { status: 'error', note: error.message });
            this._log(side.id, 'warning', 'loginFailed', { error: error.message }, `Could not connect: ${error.message}`);
            return null;
          });
          if (!side.c) { blocked.add(side.id); continue; }
        }
        const listings = usable(await this._listings(side.c));
        const sideRoster = R.rosterOf(await side.c.roster());
        const room = Math.min(ROUND_MAX, mainFree, R.ROSTER_MAX - sideRoster.total);
        let picks = withReceiver(pickListings(listings, { minSalary: config.minSalary, maxApk: config.maxApk, mainOwned: mainRoster.ids, sideOwned: sideRoster.ids, count: room, sideFunds: side.tk, handoff: true }), side.id);
        if (!picks.length) {
          const any = listings.some(t => t.status === 'LISTED' && t.currency === 'APK' && t.price <= config.maxApk && t.value >= config.minSalary && !mainRoster.ids.has(t.playerId) && !sideRoster.ids.has(t.playerId));
          if (any) this._row(side.id, { status: 'idle', note: room <= 0 ? 'roomFull' : 'noTk' });
          else this._whyNone(side.id, whyNot(listings, { minSalary: config.minSalary, maxApk: config.maxApk, mainOwned: mainRoster.ids, sideOwned: sideRoster.ids }));
          blocked.add(side.id);
          try { side.c.close(); } catch {}
          conns.delete(side.id);
          this._resume(side.id);
          continue;
        }
        picks = affordable(picks);
        if (!picks.length) {
          apkShort = true;
          try { side.c.close(); } catch {}
          conns.delete(side.id);
          this._resume(side.id);
          continue;
        }
        lastSide = side.id;
        const r = await this._round(config, main, side, picks, signal, { conns, receiverFor, onReceived: id => { blocked.delete(id); balances.delete(id); } });
        for (const tk of r.failed || []) bad.add(tk);
        if (r.bought > 0) did = true;
        else if (!r.apkOut && r.failed?.length) { did = true; break; } // read again, without the refused listing
        // the game says main's APK is short: read main's APK again (next round) instead of signing in
        // the next sides; twice in a row → stop
        if (r.apkOut) { if (++apkRefused >= 2) return { reason: 'apk' }; did = true; break; }
        apkRefused = 0;
        if (this.run.transferred >= config.targetTk) return { reason: 'target' };
        break; // re-read balances and the TK order after every round
      }
      if (!did) return { reason: apkShort ? 'apk' : 'noListings' };
    }
    return { reason: 'limit' };
  }

  // One side: buy, trade back, relist.
  async _round(config, main, side, picks, signal, { conns = new Map(), receiverFor = () => null, onReceived = () => {} } = {}) {
    const sid = side.id;
    const mid = config.mainId;
    this.run.rounds++;
    this._row(sid, { status: 'buying', rounds: this.run.accounts[sid].rounds + 1 });
    // every player of this round with its own status, shown live on the page
    const items = picks.map(t => ({ round: this.run.rounds, side: this._name(sid), name: t.name, salary: t.value, price: t.price, status: 'toBuy', error: null }));
    this.run.items = [...items, ...this.run.items].slice(0, 300);
    const mark = (list, status, error = null) => { for (const it of list) Object.assign(it, { status, error }); this.onChanged(); };
    const itemOf = t => items[picks.indexOf(t)];
    this.onChanged();
    let bought = [];
    const failed = [];
    let apkOut = false;
    for (const t of picks) {
      if (apkOut) { mark([itemOf(t)], 'skipped'); continue; }
      this._step('buying', { side: this._name(sid), name: t.name, n: bought.length + 1, of: picks.length });
      mark([itemOf(t)], 'buying');
      const r = await this._write(main, 'market:buyPlayer', { userId: main.userId, ticketId: t.ticketId }, 'market:buyResult');
      if (r?.success) {
        mark([itemOf(t)], 'bought');
        bought.push(t);
        this.run.apkSpent += t.price;
        this.run.accounts[mid].apkSpent += t.price;
        this.run.accounts[mid].bought++;
      } else {
        const msg = String(r?.message || r?.error || 'refused');
        mark([itemOf(t)], 'buyFailed', msg);
        this._log(mid, 'warning', 'buyFailed', { name: t.name, price: t.price, error: msg }, `${t.name} could not be bought (${t.price} APK): ${msg}`);
        if (/apk|insufficient|not enough|balance/i.test(msg) && !/server error/i.test(msg)) { apkOut = true; continue; }
        failed.push(t.ticketId);
      }
      await sleep(this.timing.buyGapMs, signal);
    }
    if (!bought.length) { this._row(sid, { status: 'idle' }); return { bought: 0, apkOut, failed }; }
    // the side's sales: claim the APK
    for (const t of bought) {
      const r = await this._write(side.c, 'market:settleTicket', { ticketId: t.ticketId }, 'market:settleResult').catch(() => null);
      if (!r?.success) this._log(sid, 'warning', 'claimFailed', { name: t.name, error: String(r?.message || 'refused') }, `${t.name}: the sale could not be claimed · ${r?.message || 'refused'}`);
    }
    // the last listing's player goes to another account (its receiver), not back to the side
    const handed = bought.filter(t => t.handoff);
    for (const t of handed) await this._handoff(config, main, sid, t, itemOf(t), mark, signal, { conns, receiverFor, onReceived });
    bought = bought.filter(t => !t.handoff);
    if (!bought.length) { this._row(sid, { status: 'ready' }); return { bought: handed.length, apkOut, failed }; }
    // trade the players back
    this._row(sid, { status: 'trading' });
    this._step('trading', { side: this._name(sid), n: bought.length });
    const boughtItems = bought.map(itemOf);
    mark(boughtItems, 'trading');
    const before = await this._balance(main).catch(() => ({ tk: NaN }));
    let traded = await this._trade(main, side.c, bought, signal);
    for (let attempt = 2; !traded.success && attempt <= TRADE_TRIES; attempt++) {
      await sleep(Math.min(15000, 3000 * (attempt - 1)), signal);
      const onMain = await main.roster().then(r => (r?.players ? R.rosterOf(r).ids : null)).catch(() => null);
      if (onMain && bought.every(t => !onMain.has(t.playerId))) { traded = { success: true, message: '' }; break; }
      if (attempt === 2) this._log(sid, 'warning', 'tradeRetry', { error: traded.message }, `Trade failed, trying once more: ${traded.message}`);
      traded = await this._trade(main, side.c, bought, signal);
    }
    if (!traded.success) mark(boughtItems, 'tradeFailed', traded.message);
    if (!traded.success) throw new Error(`Trade with ${this._name(sid)} failed: ${traded.message}. The bought players are on ${this._name(mid)}.`);
    mark(boughtItems, 'traded');
    const after = await this._balance(main).catch(() => ({ tk: NaN }));
    const salary = bought.reduce((n, t) => n + t.value, 0);
    const tk = Number.isFinite(after.tk) && Number.isFinite(before.tk) && after.tk > before.tk ? after.tk - before.tk : salary;
    this.run.transferred += tk;
    this.run.accounts[sid].tk += tk;
    this.run.accounts[sid].bought += bought.length;
    this.run.accounts[sid].apkSpent += bought.reduce((n, t) => n + t.price, 0);
    this._row(mid, { funds: after.tk });
    this._log(sid, 'success', 'round', { n: bought.length, apk: bought.reduce((n, t) => n + t.price, 0), tk, total: this.run.transferred }, `${bought.length} player(s) bought for ${bought.reduce((n, t) => n + t.price, 0)} APK and traded back · +${tk} TK · ${this.run.transferred} TK so far`);
    // list them again at the same price
    this._row(sid, { status: 'listing' });
    for (const t of bought) {
      this._step('listing', { side: this._name(sid), name: t.name });
      mark([itemOf(t)], 'listing');
      const r = await side.c.sell(t.playerId, t.price, 'APK').catch(error => ({ success: false, message: error.message }));
      mark([itemOf(t)], r?.success ? 'relisted' : 'relistFailed', r?.success ? null : String(r?.message || 'refused'));
      if (r?.success) this.run.accounts[sid].relisted++;
      else this._log(sid, 'warning', 'relistFailed', { name: t.name, price: t.price, error: String(r?.message || 'refused') }, `${t.name} could not be listed again at ${t.price} APK: ${r?.message || 'refused'}`);
    }
    this._row(sid, { status: 'ready' });
    return { bought: bought.length + handed.length, apkOut, failed };
  }

  // A side's last listing (its TK did not cover the trade back, user 2026-12-22): main bought it, so
  // the side got the APK; the player goes to the receiver (a side with no usable listing and the most
  // TK) in a trade, and the receiver lists it at the same price. Two receivers are tried.
  async _handoff(config, main, sid, t, item, mark, signal, { conns, receiverFor, onReceived }) {
    const tried = new Set();
    let last = '';
    for (let k = 0; k < 2; k++) {
      const rid = k === 0 && t.to ? t.to : receiverFor(t, sid, tried);
      if (!rid || tried.has(rid)) break;
      tried.add(rid);
      let rc = null;
      try {
        rc = await this._conn(conns, rid, signal);
        this._row(rid, { status: 'trading' });
        mark([item], 'trading');
        const before = await this._balance(main).catch(() => ({ tk: NaN }));
        let tr = await this._trade(main, rc, [t], signal);
        if (!tr.success) {
          const onMain = await main.roster().then(r => (r?.players ? R.rosterOf(r).ids : null)).catch(() => null);
          if (onMain && !onMain.has(t.playerId)) tr = { success: true };
        }
        if (!tr.success) { last = tr.message; this._log(rid, 'warning', 'handoffFailed', { name: t.name, error: tr.message }, `${t.name} could not be traded to ${this._name(rid)}: ${tr.message}`); continue; }
        const after = await this._balance(main).catch(() => ({ tk: NaN }));
        const tk = Number.isFinite(after.tk) && Number.isFinite(before.tk) && after.tk > before.tk ? after.tk - before.tk : t.value;
        this.run.transferred += tk;
        this.run.accounts[rid].tk += tk;
        this.run.accounts[sid].bought++;
        this.run.accounts[sid].apkSpent += t.price;
        this._row(config.mainId, { funds: after.tk });
        mark([item], 'listing');
        const r = await rc.sell(t.playerId, t.price, 'APK').catch(error => ({ success: false, message: error.message }));
        mark([item], r?.success ? 'relisted' : 'relistFailed', r?.success ? null : String(r?.message || 'refused'));
        if (r?.success) this.run.accounts[rid].relisted++;
        else this._log(rid, 'warning', 'relistFailed', { name: t.name, price: t.price, error: String(r?.message || 'refused') }, `${t.name} could not be listed again at ${t.price} APK: ${r?.message || 'refused'}`);
        this._log(sid, 'success', 'handoff', { name: t.name, to: this._name(rid), apk: t.price, tk }, `${t.name} (last listing) bought for ${t.price} APK · traded to ${this._name(rid)} (+${tk} TK), listed there again`);
        this._row(rid, { status: 'ready' });
        onReceived(rid);
        return true;
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        last = error.message;
      }
    }
    mark([item], 'tradeFailed', last || 'no account can take it');
    throw new Error(`${t.name} (last listing of ${this._name(sid)}) could not be given to another account: ${last || 'no account can take it'}. It is on ${this._name(config.mainId)}.`);
  }

  // The side hosts, main (guest) gives `players`, the side gives nothing.
  async _trade(main, side, players, signal) {
    const password = String(crypto.randomInt(10000000, 99999999));
    let roomId = null;
    try {
      roomId = await side.createRoom(ROOM_DESCRIPTION, password);
      const sideJoined = side.expect('joinedRoomData', d => d?.roomId === roomId);
      const room = await main.joinRoom(roomId, password);
      await sideJoined.catch(() => null);
      const sel = players.map(p => (room.guestPlayers || []).find(x => x.id === p.playerId));
      if (sel.some(x => !x)) return { success: false, message: 'A bought player is not offered in the trade room.' };
      const upd = main.expect('tradeSelectionUpdate', d => d?.roomId === roomId && sameIds(d.guestSelectedPlayers, sel));
      main.select(roomId, sel);
      await upd;
      await sleep(300, signal);
      for (let attempt = 1; ; attempt++) {
        const both = main.expect('acceptTradeUpdate', d => d?.hostAccepted && d?.guestAccepted, ACCEPT_WAIT_MS);
        side.accept(roomId);
        await sleep(250, signal);
        main.accept(roomId);
        try { await both; break; } catch (error) { if (attempt >= ACCEPT_TRIES) throw error; }
      }
      const resultP = main.expect('tradeResult', () => true);
      main.confirm(roomId, [], sel);
      const result = await resultP;
      return { success: Boolean(result?.success), message: result?.message || '' };
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return { success: false, message: error.message };
    } finally {
      if (roomId) side.cancelRoom(roomId);
      main.leave();
    }
  }

  _report(result) {
    const r = this.run;
    const report = { startedAt: r.startedAt, finishedAt: new Date(this.now()).toISOString(), config: r.config, transferred: r.transferred, apkSpent: r.apkSpent, rounds: r.rounds, reason: result?.reason || 'error', error: result?.error || null, accounts: Object.values(r.accounts).map(a => ({ ...a })), items: r.items.map(i => ({ ...i })) };
    this.lastReport = report;
    // a target's run of several: the parent keeps all of them in one report
    if (!this.child) { const settings = this.store.getSettings?.() || {}; this.store.saveSettings?.({ ...settings, tkTransferReport: report }); }
    const params = { tk: r.transferred, apk: r.apkSpent, rounds: r.rounds, target: r.config.targetTk };
    const lines = {
      target: ['success', 'doneTarget', `TK transfer finished · ${r.transferred} TK transferred (target ${r.config.targetTk}) · ${r.apkSpent} APK spent · ${r.rounds} round(s)`],
      apk: ['warning', 'apkOut', `APK ran out · TK transfer stopped · ${r.transferred} TK transferred · ${r.apkSpent} APK spent`],
      noListings: ['warning', 'noListings', `No usable listing left on the side accounts · TK transfer stopped · ${r.transferred} TK transferred · ${r.apkSpent} APK spent`],
      stopped: ['info', 'stopped', `TK transfer stopped · ${r.transferred} TK transferred · ${r.apkSpent} APK spent`],
      limit: ['warning', 'stopped', `TK transfer stopped · ${r.transferred} TK transferred · ${r.apkSpent} APK spent`],
      error: ['error', 'summaryError', `TK transfer stopped with an error · ${r.transferred} TK transferred · ${r.apkSpent} APK spent`]
    }[report.reason] || ['info', 'stopped', ''];
    this._log(null, lines[0], lines[1], params, lines[2]);
    // nothing usable: why, in numbers (listings under the minimum price, over the APK, of a player
    // main already has - named, so the user sees which player blocks the run)
    const w = r.why;
    if (report.reason === 'noListings' && w?.listed) {
      const names = w.names.slice(0, 5).join(', ') || '—';
      this._log(null, 'warning', 'whyNone', { listed: w.listed, low: w.low, min: r.config.minSalary, top: w.top, apk: w.apk, maxApk: r.config.maxApk, owned: w.owned, names },
        `${w.listed} listing(s) on the side accounts, none usable · ${w.low} under the minimum player price ${r.config.minSalary} TK (highest ${w.top}) · ${w.apk} over ${r.config.maxApk} APK · ${w.owned} of a player main already has (${names})`);
    }
  }
}

// Several targets (user 2026-11-28): the side accounts are split among them by how much TK they can
// move — a side with no usable listing or not the TK for its cheapest one is left out — and every
// target runs on its own: one that ends or fails never holds up or stops the others.
TkTransferService.prototype._runMany = async function _runMany(config, signal, carry = null) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  this.controller = controller;
  this.run = null;
  this.children = [];
  this._log(null, 'info', 'multiStart', { targets: config.mainIds.length, sides: config.sideIds.length, target: config.targetTk }, `TK transfer started · ${config.mainIds.length} target(s) · ${config.sideIds.length} side account(s) · ${config.targetTk} TK each`);
  this.onChanged();
  const conns = new Map();
  try {
    // what each side can move: its usable listings (price, APK, value limits) up to its own TK
    const cap = new Map();
    const reads = await this._readSides(config.sideIds, { listings: true }, controller.signal);
    for (const [id, { bal, listings }] of reads) {
      {
        const usable = listings.filter(t => t.status === 'LISTED' && t.currency === 'APK' && t.price <= config.maxApk && t.value >= config.minSalary && t.playerId).sort((a, b) => a.value - b.value);
        const tk = Number(bal.tk) || 0;
        if (!usable.length || tk < usable[0].value) continue; // nothing it can move: left out
        let sum = 0;
        for (const t of usable) { if (sum + t.value > tk) break; sum += t.value; }
        cap.set(id, Math.min(tk, sum));
      }
    }
    for (const c of conns.values()) { try { c.close(); } catch {} }
    conns.clear();
    const left = config.sideIds.filter(id => !cap.has(id)).length;
    if (left) this._log(null, 'info', 'sidesLeftOut', { count: left }, `${left} side account(s) left out · no usable listing or not enough TK`);
    if (!cap.size) throw new Error('No side account has a usable listing and the TK for it.');
    // the richest side first, always to the target that has the least so far
    const share = new Map(config.mainIds.map(id => [id, { ids: [], tk: 0 }]));
    for (const [id, tk] of [...cap.entries()].sort((a, b) => b[1] - a[1])) {
      const [, sh] = [...share.entries()].sort((a, b) => a[1].tk - b[1].tk)[0];
      sh.ids.push(id); sh.tk += tk;
    }
    const jobs = [];
    for (const [mainId, sh] of share) {
      if (!sh.ids.length) { this._log(mainId, 'warning', 'noSides', {}, 'No side account left for this target'); continue; }
      const child = new TkTransferService({ ...this.deps, onChanged: this.onChanged, child: true });
      child.paused = this.paused;
      this.children.push(child);
      jobs.push(child.runAndWait({ ...config, mainId, mainIds: [mainId], sideIds: sh.ids }, { signal: controller.signal, carry }).catch(() => {}));
    }
    this.onChanged();
    await Promise.all(jobs);
  } catch (error) {
    if (error?.name !== 'AbortError') this._log(null, 'error', 'failed', { error: error.message }, `TK transfer stopped: ${error.message}`);
  } finally {
    for (const c of conns.values()) { try { c.close(); } catch {} }
    signal?.removeEventListener('abort', onAbort);
    const reports = (this.children || []).map(c => c.lastReport).filter(Boolean);
    const sum = k => reports.reduce((n, r) => n + (Number(r[k]) || 0), 0);
    const report = { multi: true, startedAt: reports[0]?.startedAt || new Date(this.now()).toISOString(), finishedAt: new Date(this.now()).toISOString(), config, transferred: sum('transferred'), apkSpent: sum('apkSpent'), rounds: sum('rounds'), reason: reports.every(r => r.reason === 'target') && reports.length ? 'target' : (controller.signal.aborted ? 'stopped' : (reports[0]?.reason || 'error')), error: null, runs: reports, accounts: reports.flatMap(r => r.accounts), items: reports.flatMap(r => r.items) };
    const settings = this.store.getSettings?.() || {};
    this.store.saveSettings?.({ ...settings, tkTransferReport: report });
    this.controller = null;
    this.paused = false;
    this.onChanged();
  }
  return this.snapshot();
};

module.exports = { whyNot, TkTransferService, pickListings, normalizeConfig, carryOf };
