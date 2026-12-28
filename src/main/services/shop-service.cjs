const { GameSocket } = require('./game-socket.cjs');
const { readInventory, itemCount } = require('./inventory-read.cjs');
const { WIDE, eachAtOnce, eachWithSocket } = require('./wide.cjs');

// Çanta → Mağazalar (user 2026-12-23): each account's points in the PVP, Guild (alliance) and Go-up
// shops, and buying EXCLUSIVE (player-only) equipment there on many accounts at once.
// Read from the game client JS (gamejs 2026-12-22) and live (anonymous reads, 2026-12-24):
//   /socket/ anonymous:
//     getArenaShopItems -> arenaShopItems [{id (shop entry), type EQUIPMENT|…, price, itemId,
//       item{id, name, type JERSEY|PANTS|SLEEVES|HEADBAND|SHOES, rarity, isExclusive,
//       exclusivePlayerId, exclusivePlayerId2, exclusivePlayerName}}]   (live: 481 exclusive, 1000)
//     getGoUpShopItems {} (ack) -> {success, items[same shape]}         (live: 480 exclusive, 2200)
//     getAllianceShopItems -> allianceShopItems [same shape]             (live: 476 at 500, 4 at 1000)
//     getUserArenaMedals {userId} -> userArenaMedals {success, medals}  (PVP shop points)
//     getGoUpData {userId} (ack) -> {success, data{goUpPoints, …}}      (Go-up shop points)
//     getTeamOptimized {userId} (ack) -> players{starters[{id, name, rating 'X' for the X player, slot}]}
//     getUserInventory {userId} -> userInventoryData [{itemId, quantity, level, isEquipped, equippedSlot,
//       item{id, name, type, icon}}]: NO isExclusive there (live 2026-12-25), so an exclusive piece is
//       found by its itemId in the shops' catalog; an exclusive piece fits only its own player, so
//       isEquipped = on that player
//   Guild shop points (MP) are read by the Lonca service (alliance:getInfo memberList, one read per
//   alliance); an account outside an alliance has none and cannot buy there.
//   Buying (client JS only, not tried live; on the account's registered connection):
//     buyArenaItem {userId, itemId: entry.id} -> arenaBuyResult {success, type, message, retryAfter}
//       (the client waits 2 s between buys and warns that fast clicking is bannable)
//     buyGoUpItem {userId, itemId: entry.id} (ack) -> {success, message, data{goUpPoints}}  (5 s)
//     buyAllianceShopItem {userId, shopId: entry.id, quantity: 1} -> allianceBuyResult
//       {success, type, message}                                                          (3 s)
const TIMEOUT_MS = 15000;
const GEAR = ['JERSEY', 'PANTS', 'SLEEVES', 'HEADBAND', 'SHOES'];
const SHOP_ORDER = ['pvp', 'guild', 'goup'];
// Gaps between two buys of one account: above the client's own cooldown of each shop.
const GAP_MS = { pvp: 2600, guild: 3600, goup: 5600 };
const WAIT_TRIES = 3;
const WAIT_RE = /wait\s+(\d+(?:\.\d+)?)\s*(?:s\b|sec|second)/i;
const AUTH = /not logged in|not authenticated|authentication required|user id is required|unauthor/i;
const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(abortError()); return; }
  const t = setTimeout(() => { signal?.removeEventListener?.('abort', on); resolve(); }, ms);
  const on = () => { clearTimeout(t); reject(abortError()); };
  signal?.addEventListener?.('abort', on, { once: true });
});
function abortError() { const e = new Error('Stopped'); e.name = 'AbortError'; return e; }
const reasonOf = r => String(r?.message || r?.error || 'rejected');
const listOf = d => (Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : []);

// The exclusive pieces of one shop's reply: one per (player, piece type).
function exclusivesOf(reply) {
  return listOf(reply).filter(e => e?.item?.isExclusive && GEAR.includes(e.item.type)).map(e => ({
    entryId: e.id, itemId: e.itemId || e.item.id, type: e.item.type, name: e.item.name, price: Number(e.price) || 0,
    playerIds: [e.item.exclusivePlayerId, e.item.exclusivePlayerId2].filter(Boolean).map(String),
    playerName: e.item.exclusivePlayerName || ''
  }));
}
// the price most of a shop's exclusive pieces have (the header's number) and the others
function priceOf(items) {
  const n = {};
  for (const i of items) n[i.price] = (n[i.price] || 0) + 1;
  const sorted = Object.entries(n).sort((a, b) => b[1] - a[1]);
  return { price: sorted.length ? Number(sorted[0][0]) : null, others: sorted.slice(1).map(([p, c]) => ({ price: Number(p), count: c })) };
}
// every player with an exclusive piece somewhere, with his name
function playersOf(shops) {
  const m = new Map();
  // exclusivePlayerId2: another card of the same player (live: LeBron James); his ids are kept together
  for (const s of Object.values(shops)) for (const i of s.items) {
    const id = i.playerIds[0];
    if (!id) continue;
    if (!m.has(id)) m.set(id, { id, name: i.playerName || id, ids: new Set() });
    for (const x of i.playerIds) m.get(id).ids.add(x);
  }
  for (const p of m.values()) p.ids = [...p.ids];
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}
const forPlayer = (i, playerId) => i.playerIds.includes(String(playerId));

// What one account buys: each chosen piece of the player once, from one of the chosen shops whose
// points still cover it. Pieces found in fewer shops are placed first, then the shop with the most
// buys left. `owned`: exclusive itemIds already in the bag (skipped unless allowOwned).
function planBuys({ catalog, points, playerId, types, shops, owned = [], allowOwned = false }) {
  const left = { ...points };
  const own = new Map((owned || []).map(o => (typeof o === 'object' ? [String(o.itemId), Boolean(o.equipped)] : [String(o), false])));
  const buys = [], skipped = [];
  const offers = (types || []).filter(t => GEAR.includes(t)).map(type => ({
    type,
    at: (shops || []).filter(s => catalog?.shops?.[s]).map(s => ({ shop: s, item: catalog.shops[s].items.find(i => i.type === type && forPlayer(i, playerId)) })).filter(o => o.item)
  }));
  offers.sort((a, b) => a.at.length - b.at.length);
  for (const o of offers) {
    if (!o.at.length) { skipped.push({ type: o.type, why: 'none' }); continue; }
    const mine = o.at.filter(x => own.has(String(x.item.itemId)));
    if (!allowOwned && mine.length) { skipped.push({ type: o.type, why: mine.some(x => own.get(String(x.item.itemId))) ? 'equipped' : 'owned' }); continue; }
    const can = o.at.filter(x => Number(left[x.shop]) >= x.item.price)
      .sort((a, b) => (Math.floor(left[b.shop] / b.item.price) - Math.floor(left[a.shop] / a.item.price)) || (SHOP_ORDER.indexOf(a.shop) - SHOP_ORDER.indexOf(b.shop)));
    if (!can.length) {
      // the shop that is closest (points / price), for the "not enough points" table
      const near = o.at.map(x => ({ shop: x.shop, have: Number(left[x.shop]) || 0, need: x.item.price })).sort((a, b) => (b.have / b.need) - (a.have / a.need))[0];
      skipped.push({ type: o.type, why: 'points', ...near });
      continue;
    }
    const x = can[0];
    left[x.shop] -= x.item.price;
    buys.push({ type: o.type, shop: x.shop, entryId: x.item.entryId, itemId: x.item.itemId, name: x.item.name, price: x.item.price });
  }
  buys.sort((a, b) => GEAR.indexOf(a.type) - GEAR.indexOf(b.type));
  return { buys, skipped, left };
}

class ShopService {
  constructor({ store, activity, sessions, createSocket, onChanged, readGuild = null, parallel = WIDE, now = () => Date.now(), gapScale = 1 }) {
    Object.assign(this, { store, activity, sessions, createSocket, readGuild, parallel, now, gapScale });
    this.onChanged = onChanged || (() => {});
    this.catalog = null;   // { at, shops: { pvp|goup|guild: { price, others, items } }, players }
    this.rows = {};        // accountId -> { pvp, goup, guild, alliance, starters, owned, readAt, error }
    this.reading = false;
    this.job = null;       // { running, done, total, bought, failed, account }
    this.results = {};     // accountId -> { ok, bought: [{type, shop, name}], failed: [{type, shop, error}], error }
    this.ctrl = null;
  }
  _accounts() { return (this.store.getAccounts?.() || []).filter(a => !a.signupPending); }
  _account(id) { return this._accounts().find(a => a.id === id) || null; }
  _userId(id) { return this.store.getAccountProfile?.()?.accounts?.[id]?.userId || null; }
  _log(level, code, params, message, id = null) {
    this.activity?.add({ level, accountId: id, accountName: id ? (this._account(id)?.name || '') : '', taskName: 'Mağazalar', code: `sh.${code}`, params, message });
  }
  // small enough for the state: prices and which pieces each player has in which shop (no entries)
  _catalogView() {
    const c = this.catalog;
    if (!c) return null;
    const shops = Object.fromEntries(Object.entries(c.shops).map(([k, v]) => [k, { price: v.price, others: v.others }]));
    const players = c.players.map(p => ({ id: p.id, ids: p.ids, name: p.name, has: Object.fromEntries(Object.entries(c.shops).map(([k, v]) => [k, GEAR.filter(t => v.items.some(i => i.type === t && forPlayer(i, p.id)))])) }));
    return { at: c.at, shops, players };
  }
  snapshot() {
    const rows = {};
    // owned: the exclusive pieces only (type, player, equipped or in the bag), small enough for the page
    for (const [id, r] of Object.entries(this.rows)) { const { owned, gear, ...rest } = r; rows[id] = { ...rest, starters: (r.starters || []).map(s => ({ ...s })), owned: (owned || []).map(o => ({ type: o.type, playerIds: o.playerIds, equipped: o.equipped, level: o.level })) }; }
    return { catalog: this._catalogView(), rows, reading: this.reading, job: this.job ? { ...this.job } : null, results: JSON.parse(JSON.stringify(this.results)) };
  }
  _open() { return GameSocket.open({ createSocket: this.createSocket, path: '/socket/' }); }

  async readCatalog() {
    const gs = await this._open();
    try {
      const pvp = exclusivesOf(await gs.call('getArenaShopItems', undefined, 'arenaShopItems', { timeoutMs: TIMEOUT_MS }));
      const goup = exclusivesOf(await gs.ack('getGoUpShopItems', {}, { timeoutMs: TIMEOUT_MS }));
      const guild = exclusivesOf(await gs.call('getAllianceShopItems', undefined, 'allianceShopItems', { timeoutMs: TIMEOUT_MS }));
      const shops = {};
      for (const [k, items] of Object.entries({ pvp, guild, goup })) shops[k] = { ...priceOf(items), items };
      if (!pvp.length && !goup.length && !guild.length) throw new Error('The shops sent no exclusive equipment.');
      this.catalog = { at: new Date(this.now()).toISOString(), shops, players: playersOf(shops) };
      return this.catalog;
    } finally { try { gs.close(); } catch {} }
  }

  // PVP medals, Go-up points, the first five and the owned exclusives: anonymous, a few sockets.
  async _readOne(gs, id) {
    const userId = this._userId(id);
    const medals = await gs.call('getUserArenaMedals', { userId }, 'userArenaMedals', { timeoutMs: TIMEOUT_MS });
    const goup = await gs.ack('getGoUpData', { userId }, { timeoutMs: TIMEOUT_MS });
    const team = await gs.ack('getTeamOptimized', { userId }, { timeoutMs: TIMEOUT_MS });
    const inv = await readInventory(gs, userId, { timeoutMs: TIMEOUT_MS, owner: 'Shops' });
    // rating: the card's letter (X, S+, S, S-, A+ …); power: its offense + defense, for the page's default pick
    const starters = (team?.players?.starters || []).map(p => ({ id: String(p.id), name: p.visualName || p.name || '?', x: /^x$/i.test(String(p.rating || '').trim()), slot: p.slot || null,
      rating: String(p.rating || '').trim() || null, power: (Number(p.totalOffense ?? p.offense) || 0) + (Number(p.totalDefense ?? p.defense) || 0) }));
    const gear = (Array.isArray(inv) ? inv : inv?.inventory || []).filter(r => GEAR.includes(r?.item?.type) && Number(r.quantity ?? 1) > 0)
      .map(r => ({ itemId: String(r.itemId || r.item.id), equipped: Boolean(r.isEquipped), level: r.level == null ? null : Number(r.level) }));
    this.rows[id] = {
      ...(this.rows[id] || {}),
      pvp: medals?.success === false ? null : Number(medals?.medals ?? null),
      goup: goup?.success ? Number(goup.data?.goUpPoints) || 0 : null,
      starters, gear, owned: this._exclusive(gear), readAt: new Date(this.now()).toISOString(), error: null
    };
  }

  async read(accountIds = null) {
    if (this.reading) return this.snapshot();
    const ids = (accountIds?.length ? accountIds : this._accounts().map(a => a.id)).filter(id => this._userId(id));
    this.reading = true; this.onChanged();
    try {
      const cat = this.readCatalog().catch(error => { this._log('error', 'catalogFailed', { error: error.message }, `Shops could not be read: ${error.message}`); });
      const guild = this._readGuild();
      await eachWithSocket(ids, () => this._open(), (gs, id) => this._readOne(gs, id), {
        limit: this.parallel,
        onError: (id, error) => { this.rows[id] = { ...(this.rows[id] || {}), error: error.message, readAt: new Date(this.now()).toISOString() }; }
      });
      await cat;
      for (const id of ids) if (this.rows[id]?.gear) this.rows[id].owned = this._exclusive(this.rows[id].gear);
      const g = await guild;
      for (const id of ids) if (this.rows[id]) Object.assign(this.rows[id], g[id] || { guild: null, alliance: null });
    } finally { this.reading = false; this.onChanged(); }
    return this.snapshot();
  }

  // the exclusive pieces among an account's gear: [{ itemId, type, playerIds, equipped, level }]
  _exclusive(gear) {
    if (!this.catalog) return [];
    if (!this._byItem || this._byItemAt !== this.catalog.at) {
      this._byItem = new Map();
      for (const s of Object.values(this.catalog.shops)) for (const i of s.items) this._byItem.set(String(i.itemId), i);
      this._byItemAt = this.catalog.at;
    }
    return (gear || []).filter(g => this._byItem.has(g.itemId)).map(g => { const i = this._byItem.get(g.itemId); return { itemId: g.itemId, type: i.type, playerIds: i.playerIds, equipped: g.equipped, level: g.level }; });
  }

  // accountId -> { guild (MP), alliance } from the Lonca service (its last read when it is busy)
  async _readGuild() {
    if (!this.readGuild) return {};
    let pts = null;
    try { pts = await this.readGuild(); } catch (error) { pts = error?.points || null; this._log('warn', 'guildFailed', { error: error.message }, `Guild points could not be read: ${error.message}`); }
    const out = {};
    for (const r of pts?.rows || []) out[r.accountId] = { guild: r.alliance ? (r.points ?? null) : null, alliance: r.alliance || null };
    return out;
  }

  // plans of many orders at once (the page shows them before anything is bought)
  plans(orders) {
    const out = {};
    for (const o of orders || []) if (o?.accountId && o.playerId) out[o.accountId] = this.plan(o);
    return out;
  }
  plan(order) {
    const r = this.rows[order.accountId] || {};
    return planBuys({ catalog: this.catalog, points: { pvp: r.pvp, guild: r.guild, goup: r.goup }, playerId: order.playerId, types: order.types, shops: order.shops, owned: r.owned, allowOwned: order.allowOwned });
  }

  stop() { this.ctrl?.abort(); return this.snapshot(); }

  // orders: [{ accountId, playerId, types: [...], shops: [...], allowOwned }]; every account at once,
  // the buys of one account one after another with the shop's gap.
  async buy(orders) {
    if (this.job?.running) throw new Error('A purchase is already running.');
    if (!this.catalog) throw new Error('Read the shops first.');
    const list = (orders || []).filter(o => this._account(o.accountId) && o.playerId).map(o => ({ ...o, plan: this.plan(o) })).filter(o => o.plan.buys.length);
    if (!list.length) throw new Error('Nothing to buy: no account has enough points for the chosen pieces.');
    const total = list.reduce((n, o) => n + o.plan.buys.length, 0);
    this.ctrl = new AbortController();
    const signal = this.ctrl.signal;
    this.job = { running: true, done: 0, total, bought: 0, failed: 0, accounts: list.length };
    this.results = {};
    const spent = { pvp: 0, guild: 0, goup: 0 };
    this._log('info', 'start', { accounts: list.length, items: total }, `Exclusive equipment: ${total} piece(s) on ${list.length} account(s)`);
    this.onChanged();
    try {
      await eachAtOnce(list, async o => {
        const res = { ok: true, bought: [], failed: [], error: null };
        this.results[o.accountId] = res;
        try { await this._buyAccount(o, res, spent, signal); }
        catch (error) {
          res.ok = false; res.error = error.name === 'AbortError' ? 'stopped' : error.message;
          if (error.name !== 'AbortError') this._log('error', 'failed', { error: error.message }, `Exclusive equipment could not be bought: ${error.message}`, o.accountId);
        }
        this.onChanged();
      }, this.parallel);
    } finally {
      const { bought, failed } = this.job;
      this.job = { ...this.job, running: false, stopped: signal.aborted };
      this._log(failed ? 'warn' : 'success', 'done', { accounts: list.length, bought, failed, pvp: spent.pvp, guild: spent.guild, goup: spent.goup, stopped: signal.aborted ? 1 : 0 },
        `Exclusive equipment: ${bought} bought, ${failed} failed on ${list.length} account(s) · PVP ${spent.pvp} · Guild ${spent.guild} · Go-up ${spent.goup}`);
      this.ctrl = null;
      // the real points after the buys
      this.read(list.map(o => o.accountId)).catch(() => {});
      this.onChanged();
    }
    return this.snapshot();
  }

  async _conn(accountId) {
    const account = this._account(accountId);
    const session = await this.sessions.get(account, { owner: 'shop' });
    const borrowed = GameSocket.borrow?.(session.userId) || null;
    if (borrowed) return { gs: borrowed, userId: session.userId, own: false };
    const gs = await GameSocket.open({ createSocket: this.createSocket, cookie: session.cookieHeader });
    gs.noReclaim = true;
    try { await gs.register(session.userId, { owner: 'Mağazalar', brief: true }); } catch (error) { try { gs.close(); } catch {} throw error; }
    return { gs, userId: session.userId, own: true };
  }

  _send(c, b) {
    const o = { timeoutMs: TIMEOUT_MS };
    if (b.shop === 'pvp') return c.gs.call('buyArenaItem', { userId: c.userId, itemId: b.entryId }, 'arenaBuyResult', o);
    if (b.shop === 'goup') return c.gs.ack('buyGoUpItem', { userId: c.userId, itemId: b.entryId }, o);
    return c.gs.call('buyAllianceShopItem', { userId: c.userId, shopId: b.entryId, quantity: 1 }, 'allianceBuyResult', o);
  }

  async _buyAccount(o, res, spent, signal) {
    const c = await this._conn(o.accountId);
    let last = 0;
    try {
      for (const b of o.plan.buys) {
        if (signal.aborted) throw abortError();
        this.job.account = o.accountId;
        const wait = last + GAP_MS[b.shop] * this.gapScale - this.now();
        if (wait > 0) await sleep(wait, signal);
        let r = null;
        for (let t = 0; ; t++) {
          // a timeout is not sent again: the buy may have gone through (the points are read after)
          r = await this._send(c, b).catch(error => ({ success: false, message: error.message, timeout: /no reply|timeout|timed out/i.test(error.message) }));
          last = this.now();
          const ms = r?.retryAfter ? Number(r.retryAfter) : (Number(String(reasonOf(r)).match(WAIT_RE)?.[1]) * 1000 || 0);
          if (r?.success || r?.timeout || !ms || t >= WAIT_TRIES || AUTH.test(reasonOf(r))) break;
          await sleep(ms + 600, signal);
        }
        if (r?.success) {
          res.bought.push({ type: b.type, shop: b.shop, name: b.name, price: b.price });
          spent[b.shop] += b.price; this.job.bought++;
        } else {
          res.failed.push({ type: b.type, shop: b.shop, name: b.name, error: reasonOf(r) });
          res.ok = false; this.job.failed++;
          this._log('error', 'buyFailed', { item: b.name, shop: b.shop, error: reasonOf(r) }, `${b.name} (${b.shop}) could not be bought: ${reasonOf(r)}`, o.accountId);
        }
        this.job.done++;
        this.onChanged();
      }
    } finally { if (c.own) { try { c.gs.close(); } catch {} } }
  }
}

module.exports = { ShopService, planBuys, exclusivesOf, priceOf, playersOf, GEAR, GAP_MS };
