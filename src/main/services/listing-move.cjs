const { GameSocket } = require('./game-socket.cjs');
const { TradeGameAccount, sleep } = require('./trade-game-client.cjs');
const { OwnedSwap } = require('./owned-swap.cjs');

// Pazar · move listings to an account (user 2026-12-17): players our accounts have on the market are
// picked on the Market page, a target account is chosen, and every picked player goes to the target
// and is listed there again at the same price and currency.
//   1. the seller takes its listing back (market:cancelPlayerListing). The seller has the same
//      player in its roster ("You already own this player"): the "already own" swap parks that copy
//      first (owned-swap.cjs) and brings it back after the trade.
//   2. the target has the same player: the swap parks the target's copy (a 5-player roster signs a
//      Scout filler first), it comes back after the new copy is listed.
//   3. trade: the seller hosts a Trade Center room, the target joins, the seller gives the player,
//      the target gives nothing (the target pays the player's salary in TK, as in every trade).
//   4. the target lists it at the old price and currency.
// Anything that fails after step 1 lists the player again on the seller at the old price, so a
// player is never left off the market. Up to 5 different players of one seller go in one trade (user
// 2026-12-20); a second listing of the same player waits for the next trade. Sellers one after another.
//
// "Elle" mode (user 2026-12-17): the app does not sign the target in. The seller takes its picked
// listings back (up to 5), opens a Trade Center room named after the target and waits; the user
// joins it with the target in the game. When the account that joined is the target (its user id,
// i.e. its nick), the seller gives the players and accepts; the user accepts / confirms and lists
// them by hand. Somebody else joins: the room is closed and opened again. The game closes a room
// after 10 minutes: it is opened again until MANUAL_WAIT_MS; nobody came → the players are listed
// again on the seller at the old price.
//
// "Karta çevir" mode (user 2026-12-20): as the automatic one, but the target makes the player a
// Star Card (starcard:makeStarCards) instead of listing it. A Make refused after the trade leaves
// the player in the target's roster (said so on the row); it is not listed back on the seller.
const ROOM = 'Pazar';
const MAKE_TRIES = 3;
const MANUAL_WAIT_MS = 30 * 60 * 1000;
const ROOM_LIFE_MS = 9 * 60 * 1000;
const CONFIRM_WAIT_MS = 5 * 60 * 1000;
const TRADE_MAX = 5;
const ROSTER_MAX = 11;
const TRADE_TRIES = 2;
const WAIT_TRIES = 4; // "Please wait N seconds" answers waited out per call
const DONE = new Set(['moved', 'given', 'carded', 'same']);
// a batch whose every player failed with one of these lost its connection before anything was
// taken off the market (2026-12-21: the target borrowed another service's socket, that service
// stopped and closed it, every later batch failed with "No reply to getTeamOptimized")
const CONN_ERR = /^(No reply to |Game socket disconnected|Signed in elsewhere)/;
const CONN_PAUSE = 3; // batches in a row lost that way → the run pauses
const alive = c => { const g = c?.conn; return Boolean(g && !g.closed && !g.kicked && g.socket?.connected !== false); };
const salaryOf = r => Number(r?.base) || Number(r?.salary) || 0;

class ListingMove {
  constructor({ store, activity, sessions, createSocket, onChanged, rowsOf, allRows = null, afterRun = null, pauseAccounts = null, now = () => Date.now() }) {
    Object.assign(this, { store, activity, sessions, createSocket, rowsOf, allRows, afterRun, pauseAccounts, now });
    this.onChanged = onChanged || (() => {});
    this.run = null;
    this.controller = null;
    // the last run is kept on disk, so "continue" works after a restart too
    this.lastReport = store.getListingMoveReport?.() || null;
    this.busy = new Set();
    this.paused = false;
    this._wake = null;
  }

  snapshot() { return { running: Boolean(this.controller), paused: this.paused, run: this.run, lastReport: this.lastReport, left: this.controller ? 0 : this._left().length }; }
  usesAccount(id) { return this.busy.has(id); }
  stop() { this.controller?.abort(); this._wakeUp(); }

  // Pause / resume (user 2026-12-21): the trade being made is finished, then the run waits
  pause(reason = 'user') {
    if (!this.controller || this.paused) return this.snapshot();
    this.paused = true;
    if (reason === 'user') this._log('info', 'paused', {}, 'Listing move paused', this.run?.targetId);
    this.onChanged();
    return this.snapshot();
  }
  resume() {
    if (!this.paused) return this.snapshot();
    this.paused = false;
    this._log('info', 'resumed', {}, 'Listing move resumed', this.run?.targetId);
    this._wakeUp();
    this.onChanged();
    return this.snapshot();
  }
  _wakeUp() { const w = this._wake; this._wake = null; w?.(); }
  async _hold(signal) {
    while (this.paused && !signal.aborted) await new Promise(resolve => { this._wake = resolve; });
  }

  // what the last run did not finish (stopped, failed, listed again on the seller)
  _left() { return (this.lastReport?.items || []).filter(i => !DONE.has(i.status)); }

  // Continue the last run with the SAME listings (user 2026-12-21: "the same players, the same
  // salary version"): a listing still on the market by its ticket, same seller, player and salary;
  // a player listed again on the seller (new ticket) by seller + player + salary + price, each
  // listing once. One that is in a roster now (not on the market) is left out and counted.
  async retry() {
    if (this.controller) throw new Error('A listing move is already running.');
    const rep = this.lastReport;
    const left = this._left();
    if (!rep || !left.length) throw new Error('Nothing left to continue.');
    const ok = r => r && ['LISTED', 'EXPIRED'].includes(r.status);
    const byTicket = new Map((this.rowsOf(left.map(i => i.ticketId)) || []).filter(Boolean).map(r => [r.ticketId, r]));
    const all = (this.allRows?.() || []).filter(ok);
    const used = new Set();
    const ids = [];
    let gone = 0;
    for (const it of left) {
      const same = r => ok(r) && r.accountId === it.sourceId && r.playerId === it.playerId && salaryOf(r) === it.salary && !used.has(r.ticketId);
      let row = byTicket.get(it.ticketId);
      if (!same(row)) row = all.find(r => same(r) && r.price === it.price && r.currency === it.currency) || null;
      if (!row) { gone++; continue; }
      used.add(row.ticketId);
      ids.push(row.ticketId);
    }
    if (!ids.length) throw new Error('None of the players left is on the market any more.');
    this._log('info', 'retry', { n: ids.length, gone }, `Continuing the last listing move · ${ids.length} player(s)${gone ? ` · ${gone} not on the market any more (in a roster)` : ''}`, rep.targetId);
    return this.start({ ticketIds: ids, targetId: rep.targetId, mode: rep.mode });
  }
  _name(id) { return this.store.getAccounts().find(a => a.id === id)?.name || id; }
  _account(id) { return this.store.getAccounts().find(a => a.id === id); }
  _log(level, code, params, message, accountId = null) {
    this.activity.add({ level, accountId, accountName: accountId ? this._name(accountId) : '', taskName: 'Listing move', code: `lm.${code}`, params, message });
  }
  _item(it, patch) { Object.assign(it, patch); this.onChanged(); }

  // a live registered connection of the account is used when another service has one
  async _conn(id, signal) {
    const account = this._account(id);
    const userId = this.store.getAccountProfile?.()?.accounts?.[id]?.userId || null;
    const borrowed = userId ? GameSocket.borrow?.(userId) : null;
    if (borrowed) { const t = new TradeGameAccount({ account, userId, conn: borrowed, signal, createSocket: this.createSocket }); t.close = () => {}; return t; }
    return TradeGameAccount.open({ owner: 'Listing move', account, sessions: this.sessions, createSocket: this.createSocket, signal });
  }

  async start({ ticketIds, targetId, mode = 'auto' }) {
    if (this.controller) throw new Error('A listing move is already running.');
    const target = this._account(targetId);
    if (!target) throw new Error('Choose the target account.');
    const rows = (this.rowsOf(ticketIds || []) || []).filter(r => r && r.playerId && ['LISTED', 'EXPIRED'].includes(r.status));
    if (!rows.length) throw new Error('Pick at least one listing.');
    const items = rows.map(r => ({ ticketId: r.ticketId, playerId: r.playerId, name: r.name, sourceId: r.accountId, source: this._name(r.accountId), price: r.price, currency: r.currency, salary: Number(r.base) || Number(r.salary) || 0, status: r.accountId === targetId ? 'same' : 'queued', error: null }));
    this.controller = new AbortController();
    this.paused = false;
    const manual = mode === 'manual';
    const cards = mode === 'cards';
    this.run = { startedAt: new Date(this.now()).toISOString(), targetId, target: target.name, mode: manual ? 'manual' : cards ? 'cards' : 'auto', room: null, items };
    if (cards) this._log('info', 'startCards', { n: items.length, target: target.name }, `Listing move started · ${items.length} player(s) → ${target.name} · made into cards there`, targetId);
    else this._log('info', 'start', { n: items.length, target: target.name }, `Listing move started · ${items.length} player(s) → ${target.name}`, targetId);
    this.onChanged();
    this._go(this.controller.signal).catch(() => {});
    return this.snapshot();
  }

  async _go(signal) {
    const { targetId, items } = this.run;
    const todo = items.filter(i => i.status === 'queued');
    const manual = this.run.mode === 'manual';
    // by hand the target is the user's own game window: it is not signed in or paused here
    const ids = [...new Set([...(manual ? [] : [targetId]), ...todo.map(i => i.sourceId)])];
    ids.forEach(id => this.busy.add(id));
    let resume = null;
    let tgt = null;
    // Auto Play stops on the target for the whole run, on a seller only while its listings are
    // moved (2026-12-20: a run of ~800 sellers stopped and restarted ~800 Auto Plays at once and
    // the app froze)
    const pauseSeller = id => (id === targetId && !manual ? Promise.resolve(null) : this.pauseAccounts?.([id]).catch(() => null) || Promise.resolve(null));
    try {
      if (!manual) resume = await this.pauseAccounts?.([targetId]).catch(() => null);
      if (manual) {
        const bySeller = new Map();
        for (const it of todo) { if (!bySeller.has(it.sourceId)) bySeller.set(it.sourceId, []); bySeller.get(it.sourceId).push(it); }
        for (const [sourceId, list] of bySeller) {
          await this._hold(signal);
          if (signal.aborted) break;
          let src = null;
          const back = await pauseSeller(sourceId);
          try {
            src = await this._conn(sourceId, signal);
            for (let i = 0; i < list.length && !signal.aborted; i += TRADE_MAX) await this._manual(list.slice(i, i + TRADE_MAX), src, signal);
          } catch (error) {
            if (error?.name === 'AbortError') break;
            for (const it of list) if (it.status === 'queued') this._item(it, { status: 'failed', error: error.message });
          } finally { src?.close(); this.busy.delete(sourceId); await back?.().catch(() => {}); }
        }
        return;
      }
      tgt = await this._conn(targetId, signal);
      const bySource = new Map();
      for (const it of todo) { if (!bySource.has(it.sourceId)) bySource.set(it.sourceId, []); bySource.get(it.sourceId).push(it); }
      let lost = 0; // batches in a row that lost their connection
      for (const [sourceId, list] of bySource) {
        await this._hold(signal);
        if (signal.aborted) break;
        let src = null;
        const back = await pauseSeller(sourceId);
        try {
          src = await this._conn(sourceId, signal);
          for (const batch of this._batches(list)) {
            await this._hold(signal);
            if (signal.aborted) break;
            for (let attempt = 1; ; attempt++) {
              // a dead connection (closed by the service it was borrowed from, kicked) is opened again
              if (!alive(tgt)) { try { tgt.close(); } catch {} tgt = await this._conn(targetId, signal); }
              if (!alive(src)) { try { src.close(); } catch {} src = await this._conn(sourceId, signal); }
              await this._batch(batch, src, tgt, signal).catch(error => {
                if (error?.name === 'AbortError') throw error;
                for (const it of batch) if (['queued', 'taking', 'trading'].includes(it.status)) this._item(it, { status: 'failed', error: error.message });
              });
              const cut = batch.every(it => it.status === 'failed' && CONN_ERR.test(String(it.error || '')));
              if (!cut) { lost = 0; break; }
              // nothing was taken off the market: the players go back in the queue, both sides
              // connect again, the batch is tried once more
              batch.forEach(it => this._item(it, { status: 'queued', error: null }));
              try { tgt.close(); } catch {}
              try { src.close(); } catch {}
              tgt = await this._conn(targetId, signal);
              src = await this._conn(sourceId, signal);
              if (attempt < 2) continue;
              if (++lost >= CONN_PAUSE) {
                lost = 0;
                this._log('warning', 'connPaused', { n: CONN_PAUSE }, `The game did not answer ${CONN_PAUSE} times in a row · listing move paused · press Continue`, targetId);
                this.pause('conn');
                await this._hold(signal);
                if (signal.aborted) break;
                attempt = 0;
                continue;
              }
              batch.forEach(it => this._item(it, { status: 'failed', error: 'The game did not answer (connection lost) · left on the market' }));
              break;
            }
          }
        } catch (error) {
          if (error?.name === 'AbortError') break;
          for (const it of list) if (it.status === 'queued') this._item(it, { status: 'failed', error: error.message });
        } finally { src?.close(); if (sourceId !== targetId) this.busy.delete(sourceId); await back?.().catch(() => {}); }
      }
    } catch (error) {
      if (error?.name !== 'AbortError') for (const it of todo) if (it.status === 'queued') this._item(it, { status: 'failed', error: error.message });
    } finally {
      tgt?.close();
      this.paused = false;
      this._wake = null;
      for (const it of todo) if (it.status === 'queued') it.status = 'stopped';
      await resume?.().catch(() => {});
      ids.forEach(id => this.busy.delete(id));
      const moved = items.filter(i => ['moved', 'given', 'carded'].includes(i.status)).length;
      const failed = items.filter(i => ['failed', 'restored'].includes(i.status));
      this.lastReport = { ...this.run, finishedAt: new Date(this.now()).toISOString() };
      try { this.store.saveListingMoveReport?.(this.lastReport); } catch {}
      this._log(failed.length ? 'warning' : 'success', 'done', { moved, total: items.length, failed: failed.length ? ` · ${failed.length} failed` : '', target: this.run.target },
        `Listing move finished · ${moved}/${items.length} moved to ${this.run.target}${failed.length ? ` · ${failed.length} failed (${failed.slice(0, 5).map(i => `${i.name}: ${i.error}`).join(' · ')})` : ''}`, targetId);
      this.run = null;
      this.controller = null;
      this.onChanged();
      this.afterRun?.(ids);
    }
  }

  // One trade per batch (user 2026-12-20): up to 5 DIFFERENT players of one seller go in a single
  // trade; a second listing of the same player waits for the next trade (see _batches).
  // Kept for one player (tests, older callers).
  async _one(it, src, tgt, signal) { return this._batch([it], src, tgt, signal); }

  // a seller's listings → trades of up to 5 different players; the same player again → a later trade
  _batches(list) {
    const out = [];
    for (const it of list) {
      let b = out.find(x => x.length < TRADE_MAX && !x.some(y => y.playerId === it.playerId));
      if (!b) out.push(b = []);
      b.push(it);
    }
    return out;
  }

  // a batch: the target's room and TK are checked first (what does not fit stays on the market),
  // the seller takes the listings back → (swaps) → one trade → the target lists them / makes the
  // cards. A failed trade lists them all again on the seller at the old price.
  async _batch(list, src, tgt, signal) {
    const targetId = this.run.targetId;
    const swapOf = (acc, who, name) => new OwnedSwap({ gs: acc.conn, userId: acc.userId, log: (level, code, params, message) => this._log(level, code, params, `${name}: ${message}`, who) });
    const swaps = [];
    const taken = [];
    try {
      const team = await tgt.roster();
      const roster = [...(team?.players?.starters || []), ...(team?.players?.bench || [])];
      const owned = new Set(roster.map(p => p.id));
      let free = ROSTER_MAX - roster.length;
      const funds = await tgt.funds().catch(() => NaN);
      let tk = Number.isFinite(funds) ? funds : Infinity;
      const go = [];
      for (const it of list) {
        const has = owned.has(it.playerId);
        if (!has && free <= 0) { this._item(it, { status: 'failed', error: `the target's roster is full (${ROSTER_MAX}) · left on the market` }); continue; }
        if (it.salary && tk < it.salary) { this._item(it, { status: 'failed', error: `the target does not have the TK for the salary (${it.salary} TK) · left on the market` }); continue; }
        go.push(it);
        if (!has) free--;
        tk -= it.salary || 0;
      }
      for (const it of go) {
        if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
        this._item(it, { status: 'taking' });
        try {
          let r = await this._waitOut(() => src.conn.call('market:cancelPlayerListing', { userId: src.userId, ticketId: it.ticketId }, 'cancelResult', { signal, timeoutMs: 20000 }), signal);
          if (!r?.success && /already own/i.test(String(r?.message || r?.error || ''))) {
            const os = swapOf(src, it.sourceId, it.name);
            const prep = await os.prepare(it.playerId, it.name, { excludeTickets: go.map(x => x.ticketId) });
            if (!prep.ok) throw new Error(`the seller has this player in its roster and it could not be parked: ${prep.message || prep.reason}`);
            swaps.push({ os, record: prep.record, who: it.sourceId, name: it.name, side: 'seller' });
            r = await this._waitOut(() => src.conn.call('market:cancelPlayerListing', { userId: src.userId, ticketId: it.ticketId }, 'cancelResult', { signal, timeoutMs: 20000 }), signal);
          }
          if (!r?.success) throw new Error(`could not be taken off the market: ${r?.message || r?.error || 'refused'}`);
          it.playerId = r.playerId || it.playerId;
          taken.push(it);
        } catch (error) {
          if (error?.name === 'AbortError') throw error;
          this._item(it, { status: 'failed', error: error.message });
        }
      }
      // the target's own copies are parked first
      for (const it of [...taken]) {
        if (!owned.has(it.playerId)) continue;
        const os = swapOf(tgt, targetId, it.name);
        const prep = await os.prepare(it.playerId, it.name);
        if (!prep.ok) { taken.splice(taken.indexOf(it), 1); await this._putBack(src, it, `the target has this player and it could not be parked: ${prep.message || prep.reason}`); continue; }
        swaps.push({ os, record: prep.record, who: targetId, name: it.name, side: 'target' });
      }
      if (!taken.length) return;
      taken.forEach(it => this._item(it, { status: 'trading' }));
      const ids = taken.map(i => i.playerId);
      let traded = await this._trade(src, tgt, ids, signal);
      for (let n = 2; !traded.ok && n <= TRADE_TRIES; n++) { await sleep(3000, signal); traded = await this._trade(src, tgt, ids, signal); }
      if (!traded.ok) { for (const it of taken.splice(0)) await this._putBack(src, it, `trade failed: ${traded.message}`); return; }
      const moved = taken.splice(0); // on the target now
      if (this.run.mode === 'cards') { await this._make(moved, tgt, signal); return; }
      for (const it of moved) {
        this._item(it, { status: 'listing' });
        const listed = await this._waitOut(() => tgt.sell(it.playerId, it.price, it.currency).catch(e => ({ success: false, message: e.message })), signal);
        if (!listed?.success) this._item(it, { status: 'failed', error: `moved, but could not be listed on the target: ${listed?.message || listed?.error || 'refused'} · it is in the target's roster` });
        else {
          this._item(it, { status: 'moved', error: null });
          this._log('success', 'moved', { name: it.name, from: it.source, price: it.price, currency: it.currency }, `${it.name} · ${it.source} → ${this.run.target} · listed at ${it.price} ${it.currency}`, targetId);
        }
      }
    } catch (error) {
      for (const it of taken.splice(0)) await this._putBack(src, it, error?.name === 'AbortError' ? 'stopped' : error.message).catch(() => {});
      for (const it of list) if (['queued', 'taking'].includes(it.status) && error?.name !== 'AbortError') this._item(it, { status: 'failed', error: error.message });
      if (error?.name === 'AbortError') throw error;
    } finally {
      for (const s of swaps.reverse()) await s.os.restore(s.record).catch(e => this._log('error', 'restoreFailed', { name: s.name, error: e.message }, `${s.name}: the ${s.side}'s own copy could not be brought back · ${e.message}`, s.who));
    }
  }

  // "Karta çevir": the target makes the moved players Star Cards in one Make (a "please wait"
  // answer is waited out)
  async _make(list, tgt, signal) {
    list.forEach(it => this._item(it, { status: 'carding' }));
    let r = null;
    for (let n = 1; n <= MAKE_TRIES; n++) {
      r = await tgt.makeCards(list.map(it => it.playerId)).catch(error => { if (error?.name === 'AbortError') throw error; return { success: false, message: error.message }; });
      if (r?.success) break;
      const wait = Number(r?.retryAfter ?? String(r?.message || '').match(/wait (\d+)/i)?.[1]);
      if (n < MAKE_TRIES) await sleep(Number.isFinite(wait) ? wait * 1000 + 300 : 3000, signal);
    }
    for (const it of list) {
      if (!r?.success) { this._item(it, { status: 'failed', error: `moved, but could not be made a card on the target: ${r?.message || r?.error || 'no answer'} · it is in the target's roster` }); continue; }
      this._item(it, { status: 'carded', error: null });
      this._log('success', 'carded', { name: it.name, from: it.source }, `${it.name} · ${it.source} → ${this.run.target} · made a card`, this.run.targetId);
    }
  }

  // The game answers a market call made too soon after the last one with "Please wait N seconds
  // before trying again" (live 2026-12-20: a seller's second listing taken back right after the
  // first). That answer is waited out and the call sent again; anything else is returned as it is.
  async _waitOut(fn, signal, tries = WAIT_TRIES) {
    let r = null;
    for (let n = 1; n <= tries; n++) {
      r = await fn();
      if (r?.success) return r;
      const text = String(r?.message || r?.error || '');
      const wait = Number(r?.retryAfter ?? text.match(/wait (\d+)/i)?.[1]);
      if (!Number.isFinite(wait) && !/please wait|too (many|fast|soon)|cooldown/i.test(text)) return r;
      if (n < tries) await sleep((Number.isFinite(wait) ? wait : 3) * 1000 + 400, signal);
    }
    return r;
  }

  // by hand: the seller takes the listings back, opens a room and gives them to the target when it joins
  async _manual(list, src, signal) {
    const targetUserId = this.store.getAccountProfile?.()?.accounts?.[this.run.targetId]?.userId || null;
    const swaps = [];
    const taken = [];
    try {
      for (const it of list) {
        this._item(it, { status: 'taking' });
        try {
          let r = await this._waitOut(() => src.conn.call('market:cancelPlayerListing', { userId: src.userId, ticketId: it.ticketId }, 'cancelResult', { signal, timeoutMs: 20000 }), signal);
          if (!r?.success && /already own/i.test(String(r?.message || r?.error || ''))) {
            const os = new OwnedSwap({ gs: src.conn, userId: src.userId, log: (level, code, params, message) => this._log(level, code, params, `${it.name}: ${message}`, it.sourceId) });
            const prep = await os.prepare(it.playerId, it.name, { excludeTickets: list.map(x => x.ticketId) });
            if (!prep.ok) throw new Error(`the seller has this player in its roster and it could not be parked: ${prep.message || prep.reason}`);
            swaps.push({ os, record: prep.record });
            r = await this._waitOut(() => src.conn.call('market:cancelPlayerListing', { userId: src.userId, ticketId: it.ticketId }, 'cancelResult', { signal, timeoutMs: 20000 }), signal);
          }
          if (!r?.success) throw new Error(`could not be taken off the market: ${r?.message || r?.error || 'refused'}`);
          it.playerId = r.playerId || it.playerId;
          taken.push(it);
        } catch (error) {
          if (error?.name === 'AbortError') throw error;
          this._item(it, { status: 'failed', error: error.message });
        }
      }
      if (!taken.length) return;
      // the target's free places (read without signing it in)
      const team = targetUserId ? await src.conn.ack('getTeamOptimized', { userId: targetUserId }, { signal, timeoutMs: 15000 }).catch(() => null) : null;
      const have = [...(team?.players?.starters || []), ...(team?.players?.bench || [])];
      const free = team?.players ? ROSTER_MAX - have.length : TRADE_MAX;
      const give = [];
      for (const it of taken) {
        if (have.some(p => p.id === it.playerId)) { await this._putBack(src, it, 'the target already has this player'); continue; }
        if (give.length >= free) { await this._putBack(src, it, `the target's roster is full (${ROSTER_MAX})`); continue; }
        give.push(it);
      }
      if (!give.length) return;
      const ok = await this._roomFor(src, give, targetUserId, signal);
      for (const it of give) {
        if (ok) { this._item(it, { status: 'given', error: null }); this._log('success', 'given', { name: it.name, from: it.source }, `${it.name} · ${it.source} → ${this.run.target} (by hand, list it yourself)`, this.run.targetId); }
        else await this._putBack(src, it, 'the target did not take it in time');
      }
    } catch (error) {
      for (const it of taken) if (!['given', 'restored', 'failed'].includes(it.status)) await this._putBack(src, it, error?.name === 'AbortError' ? 'stopped' : error.message).catch(() => {});
      if (error?.name === 'AbortError') throw error;
    } finally {
      this.run && (this.run.room = null);
      this.onChanged();
      for (const s of swaps) await s.os.restore(s.record).catch(e => this._log('error', 'restoreFailed', { error: e.message }, `the seller's own copy could not be brought back · ${e.message}`));
    }
  }

  async _putBack(src, it, why) {
    // not cut short by Stop: a player taken off the market goes back on it
    // (12-31: Stop aborted the relist too, "Aborted (it is in the roster)", twice; the sell call
    // carried the run's signal)
    const back = await this._waitOut(() => src.sell(it.playerId, it.price, it.currency, { signal: null }).catch(e => ({ success: false, message: e.message })), null);
    this._item(it, { status: back?.success ? 'restored' : 'failed', error: back?.success ? `${why} · listed again on ${it.source}` : `${why} · and it could not be listed again on ${it.source}: ${back?.message || 'refused'} (it is in the roster)` });
  }

  // a room named after the target; the target joins → the players are given. → true when they left
  async _roomFor(src, give, targetUserId, signal) {
    const until = this.now() + MANUAL_WAIT_MS;
    const desc = `${ROOM} → ${this.run.target}`.slice(0, 40);
    const ids = new Set(give.map(i => i.playerId));
    const gone = async () => { const t = await src.roster().catch(() => null); const now = [...(t?.players?.starters || []), ...(t?.players?.bench || [])]; return t?.players ? !now.some(p => ids.has(p.id)) : false; };
    while (this.now() < until) {
      if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
      let roomId = null;
      try {
        roomId = await src.createRoom(desc, '');
        this.run.room = { seller: this._name(src.account?.id) || give[0].source, description: desc, at: new Date(this.now()).toISOString() };
        give.forEach(it => this._item(it, { status: 'waitingTarget' }));
        const joined = await src.expect('joinedRoomData', d => d?.roomId === roomId && Boolean(d?.guestId || d?.guest || (d?.guestPlayers || []).length || JSON.stringify(d).includes(targetUserId || '\u0000')), Math.min(ROOM_LIFE_MS, until - this.now())).catch(() => null);
        if (!joined) continue; // the room's 10 minutes: a new one
        const who = joined.guestId || joined.guest?.id || joined.guest?.userId || null;
        if (targetUserId && (who ? who !== targetUserId : !JSON.stringify(joined).includes(targetUserId))) {
          this._log('warning', 'wrongGuest', { name: joined.guestName || joined.guest?.teamName || '?' }, `Somebody else joined the room (${joined.guestName || joined.guest?.teamName || '?'}) · it is opened again`, this.run.targetId);
          continue;
        }
        const sel = (joined.hostPlayers || []).filter(p => ids.has(p.id));
        if (!sel.length) throw new Error('the players are not on the seller');
        give.forEach(it => this._item(it, { status: 'waitingConfirm' }));
        src.select(roomId, sel);
        await sleep(600, signal);
        src.accept(roomId);
        // the user accepts and confirms in the game; the seller accepts again whenever the choice changes
        const onUpd = d => { if (d?.roomId === roomId && !d.hostAccepted) setTimeout(() => src.accept(roomId), 300); };
        src.socket.on('acceptTradeUpdate', onUpd);
        try {
          const confirmUntil = this.now() + CONFIRM_WAIT_MS;
          while (this.now() < confirmUntil) {
            await sleep(3000, signal);
            if (await gone()) { roomId = null; return true; }
          }
        } finally { src.socket.off('acceptTradeUpdate', onUpd); }
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        this._log('warning', 'roomFailed', { error: error.message }, `Trade room: ${error.message} · opened again`, this.run.targetId);
        await sleep(3000, signal);
      } finally {
        if (roomId) src.cancelRoom(roomId);
      }
    }
    return gone();
  }

  // the seller hosts and gives the players (one or a batch of different ones); the target joins and gives nothing
  async _trade(src, tgt, playerIds, signal) {
    const want = new Set([].concat(playerIds));
    let roomId = null;
    try {
      const password = String(Math.floor(100000 + Math.random() * 900000));
      roomId = await src.createRoom(ROOM, password);
      const hostJoined = src.expect('joinedRoomData', d => d?.roomId === roomId);
      const room = await tgt.joinRoom(roomId, password);
      await hostJoined.catch(() => null);
      const sel = (room.hostPlayers || []).filter(p => want.has(p.id));
      if (sel.length !== want.size) throw new Error(sel.length ? 'some of the players are not on the seller' : 'the player is not on the seller');
      const upd = tgt.expect('tradeSelectionUpdate', d => d?.roomId === roomId && (d.hostSelectedPlayers || []).length === sel.length);
      src.select(roomId, sel);
      await upd;
      await sleep(300, signal);
      for (let attempt = 1; ; attempt++) {
        const both = tgt.expect('acceptTradeUpdate', d => d?.hostAccepted && d?.guestAccepted, 7000);
        src.accept(roomId);
        await sleep(250, signal);
        tgt.accept(roomId);
        try { await both; break; } catch (error) { if (attempt >= 3) throw error; }
      }
      const resultP = tgt.expect('tradeResult', () => true).catch(error => ({ success: false, message: error.message }));
      tgt.confirm(roomId, sel, []);
      const result = await resultP;
      const team = await tgt.roster().catch(() => null);
      const have = new Set([...(team?.players?.starters || []), ...(team?.players?.bench || [])].map(p => p.id));
      if (![...want].every(id => have.has(id))) return { ok: false, message: result?.message || 'the players did not move' };
      src.cancelRoom(roomId); roomId = null;
      return { ok: true };
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return { ok: false, message: error.message };
    } finally {
      if (roomId) src.cancelRoom(roomId);
      tgt.leave();
    }
  }
}

module.exports = { ListingMove };
