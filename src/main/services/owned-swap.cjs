// market-service uses this module too: load its helpers when first needed (no require cycle).
const listingRow = (...a) => require('./market-service.cjs').listingRow(...a);
const listingKind = (...a) => require('./market-service.cjs').listingKind(...a);

// "Already own this player": the game refuses to buy, sign or take back from the market
// a player the account already has in its roster. The way around it, on one account
// (user's method, 2026-10-25):
//   prepare  — remember the roster copy's equipment, skill and the lineup; with only 5
//              players first take one of the account's own market listings back (the
//              roster may not drop to 4); unequip, unassign the skill and park the copy
//              on the market at 9,999,999 TIX.
//   (the blocked action runs: buy / sign / relist)
//   restore  — once the new copy has left the roster: take the original back from the
//              market, equip the same items, assign the same skill, put the starting
//              five on their old positions, list the withdrawn player again (old price;
//              a stock player at 9,999,999 TIX).
// Captured 2026-10-25 on /socket/ (registered connection):
//   equipment:getUserPlayerAndInventory {userId} → equipment:userPlayerAndInventory {players[]}
//     players[]: playerId, slot | benchSlot, signedSalary, <slot>InventoryId ×5, skillContainerId
//   equipment:unequipSelected {userId, playerId} → equipment:unequipSelectedResult
//   equipment:equipItem {playerId, inventoryId, equipmentSlot} → equipment:equipmentUpdated
//   skills:unassignContainer {userId, playerId} → skills:containerUnassigned
//   skills:assignContainerToPlayer {userId, containerId, playerId} → skills:containerAssigned
//   updatePlayerPositions {userId, starters[{playerId, slot}], bench[{playerId, benchSlot}]} (ack)
const PARK_PRICE = 9999999;
const ROSTER_MIN = 5;
const { pageSizeOf, isLastPage } = require('./market-pages.cjs');
const TIMEOUT_MS = 20000;
const EQUIP_SLOTS = [['HEADBAND', 'headbandInventoryId'], ['JERSEY', 'jerseyInventoryId'], ['PANTS', 'pantsInventoryId'], ['SHOES', 'shoesInventoryId'], ['SLEEVES', 'sleevesInventoryId']];
const PAYMENT_MODE = { APK: 'APK_TICKET', TIX: 'TICKET' };

const isOwnedError = message => /already own/i.test(String(message || ''));
// the game never lets a temporary player be sold, so it can never be parked (2026-11-19, Trophy)
const isTemporaryError = message => /temporary player/i.test(String(message || ''));
const FILLER_TRIES = 5;
// "You must have at least 5 players on your team" (sell / trade) / "Team must have more than 5 players" (fire)
const isFiveError = message => /at least 5 players|more than 5 players/i.test(String(message || ''));
const BUSY_RE = /being processed|another operation/i;
const BUSY_RETRIES = [1500, 3000, 5000, 8000];
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
const waitOf = r => r?.retryAfter ?? Number(String(r?.message || r?.error || '').match(/(?:please wait|try again in)\s*(\d+)/i)?.[1]);

// Which own listing to take back to make room (user's order): on sale under the cap,
// was on sale under the cap, on sale over, was on sale over, stock under, stock over.
const FILLER_ORDER = [['onSale', false], ['recent', false], ['onSale', true], ['recent', true], ['stock', false], ['stock', true]];
function pickFiller(rows, { cap, used } = {}, now = Date.now()) {
  const over = r => Number.isFinite(cap) && Number.isFinite(used) && used + (Number(r.salary) || 0) > cap;
  for (const [kind, isOver] of FILLER_ORDER) {
    const hit = rows.filter(r => listingKind(r, now) === kind && over(r) === isOver).sort((a, b) => (Number(a.salary) || 0) - (Number(b.salary) || 0))[0];
    if (hit) return { ...hit, kind };
  }
  return null;
}

// Starters back on their old positions; everybody else on the bench (old order first).
function lineupFor(remembered, squad) {
  const here = new Set(squad.map(p => p.playerId));
  const starters = remembered.starters.filter(s => here.has(s.playerId));
  const used = new Set(starters.map(s => s.playerId));
  const freeSlots = ['PG', 'SG', 'SF', 'PF', 'C'].filter(sl => !starters.some(s => s.slot === sl));
  for (const p of squad) {
    if (starters.length >= 5 || !freeSlots.length) break;
    if (!used.has(p.playerId) && p.slot) { starters.push({ playerId: p.playerId, slot: freeSlots.shift() }); used.add(p.playerId); }
  }
  const order = new Map(remembered.bench.map((b, i) => [b.playerId, i]));
  const rest = squad.filter(p => !used.has(p.playerId)).sort((a, b) => (order.get(a.playerId) ?? 1e9) - (order.get(b.playerId) ?? 1e9));
  for (const p of rest) { if (starters.length >= 5 || !freeSlots.length) break; starters.push({ playerId: p.playerId, slot: freeSlots.shift() }); used.add(p.playerId); }
  const bench = squad.filter(p => !used.has(p.playerId)).sort((a, b) => (order.get(a.playerId) ?? 1e9) - (order.get(b.playerId) ?? 1e9)).map((p, i) => ({ playerId: p.playerId, benchSlot: i + 1 }));
  return { starters, bench };
}
const sameLineup = (squad, want) => want.starters.every(s => squad.find(p => p.playerId === s.playerId)?.slot === s.slot);

class OwnedSwap {
  // gs: a registered GameSocket of the account; log(level, code, params, message)
  // onActivity: keeps the owner's idle timer from closing the connection mid-way.
  // parkPrice: Lonca görevleri parks at 999,999 TIX (user 2026-12-31)
  constructor({ gs, userId, log = () => {}, gapMs = 400, onActivity = () => {}, parkPrice = PARK_PRICE }) {
    Object.assign(this, { gs, userId, log, gapMs, onActivity, parkPrice });
  }

  async _call(event, payload, replyEvent) {
    for (let attempt = 0; ; attempt++) {
      this.onActivity();
      const r = await this.gs.call(event, payload, replyEvent, { timeoutMs: TIMEOUT_MS });
      this.onActivity();
      const wait = waitOf(r);
      if (r?.success === false && Number.isFinite(wait) && attempt < 4) { await sleep(wait * 1000 + 250); continue; }
      // "Item is currently being processed by another operation": the game is still busy with the
      // previous step (unequip, take-back) — the park failed 27 times on 2026-11-17 without waiting
      if (r?.success === false && BUSY_RE.test(String(r?.message || r?.error || '')) && attempt < BUSY_RETRIES.length) { await sleep(BUSY_RETRIES[attempt]); continue; }
      await sleep(this.gapMs);
      return r;
    }
  }

  // read again on no answer (2026-12: the original was left on the market 8 times because this read
  // got "No reply" once and the restore gave up)
  async squad() {
    for (let attempt = 0; ; attempt++) {
      this.onActivity();
      try {
        const r = await this.gs.call('equipment:getUserPlayerAndInventory', { userId: this.userId }, 'equipment:userPlayerAndInventory', { timeoutMs: TIMEOUT_MS });
        return Array.isArray(r?.players) ? r.players : [];
      } catch (error) {
        if (attempt >= 3 || !/no reply|disconnect/i.test(error?.message || '')) throw error;
        await sleep(2000 * (attempt + 1));
      }
    }
  }
  async listings() {
    this.onActivity();
    const rows = [];
    let size = 1, read = 0;
    for (let page = 1; page <= 40; page++) {
      const d = await this.gs.call('market:getMyPlayerListings', { userId: this.userId, page, search: '', basePlayersOnly: false }, 'market:myPlayerListingsData', { timeoutMs: TIMEOUT_MS });
      this.onActivity();
      for (const t of d?.tickets || []) rows.push(listingRow(t, null));
      if (page === 1) size = pageSizeOf(d);
      read += (d?.tickets || []).length;
      if (isLastPage(d, page, size, read)) break;
    }
    return rows.filter(r => r.status === 'LISTED' || r.status === 'EXPIRED');
  }
  async cap() {
    const r = await this.gs.call('getUserBasicInfo', { userId: this.userId }, 'userBasicInfo', { timeoutMs: TIMEOUT_MS }).catch(() => null);
    return { cap: Number(r?.salaryCap), used: Number(r?.totalSalaryUsed) };
  }
  // The game sells, trades away and fires only bench players and never lets the roster drop under 5.
  // An account left with 4 players (the rest sold or listed) puts a new signing straight into the
  // empty starting slot, and then the sale is refused: drafted and Scout players stayed on Harcayıcı
  // accounts (user 2026-12-28: two Harcayıcı accounts had a drafted PG in the starting five, nobody on the bench).
  // Before the sale: a bench player takes his slot; with no one on the bench the cheapest Scout
  // player the account can pay is signed first. That filler stays (the roster is at 5 again, so the
  // next sale on the account works at once).
  async benchFor(playerId) {
    let squad = await this.squad();
    if (!squad.some(p => p.playerId === playerId)) return { ok: false, reason: 'notInRoster' };
    let filler = null;
    if (squad.length <= ROSTER_MIN) {
      filler = await this._signFiller(squad);
      if (!filler?.playerId) return { ok: false, reason: 'noFiller', message: 'No Scout player the account\'s TK covers' };
      this.log('info', 'os.fillerKept', { name: filler.name }, `${filler.name} signed from the Scout so the roster stays at 5 (kept)`);
      squad = await this.squad();
    }
    const me = squad.find(p => p.playerId === playerId);
    if (!me) return { ok: false, reason: 'notInRoster' };
    if (!me.slot) return { ok: true, filler };
    const bench = squad.filter(p => !p.slot && p.playerId !== playerId).sort((a, b) => (a.benchSlot ?? 99) - (b.benchSlot ?? 99));
    const sub = (filler && bench.find(p => p.playerId === filler.playerId)) || bench[0];
    if (!sub) return { ok: false, reason: 'noBench', message: 'Nobody on the bench to take the slot' };
    const starters = squad.filter(p => p.slot).map(p => ({ playerId: p.playerId === playerId ? sub.playerId : p.playerId, slot: p.slot }));
    const rest = [...bench.filter(p => p !== sub), me].map((p, i) => ({ playerId: p.playerId, benchSlot: i + 1 }));
    this.onActivity();
    const r = await this.gs.ack('updatePlayerPositions', { userId: this.userId, starters, bench: rest }, { timeoutMs: TIMEOUT_MS }).catch(e => ({ success: false, message: e.message }));
    if (!r?.success) return { ok: false, reason: 'lineup', message: `lineup: ${r?.message || r?.error || '?'}` };
    await sleep(this.gapMs);
    return { ok: true, filler, swapped: sub.playerId };
  }

  sell(playerId, price, currency) { return this._call('market:sellPlayer', { userId: this.userId, playerId, price: Number(price), paymentMode: PAYMENT_MODE[currency] || 'TICKET' }, 'market:sellResult'); }
  cancel(ticketId) { return this._call('market:cancelPlayerListing', { userId: this.userId, ticketId }, 'cancelResult'); }

  // → { ok: true, record } | { ok: false, reason: 'notInRoster' | 'noListings' | 'failed', message }
  // excludeTickets: listings that must not be taken back (e.g. the ones being relisted).
  async prepare(playerId, name = '', { excludeTickets = [] } = {}) {
    const squad = await this.squad();
    const copy = squad.find(p => p.playerId === playerId);
    if (!copy) return { ok: false, reason: 'notInRoster' };
    const record = {
      playerId, name: name || copy.player?.name || '',
      equipment: EQUIP_SLOTS.map(([slot, key]) => copy[key] ? { slot, inventoryId: copy[key] } : null).filter(Boolean),
      skillContainerId: copy.skillContainerId || null,
      lineup: { starters: squad.filter(p => p.slot).map(p => ({ playerId: p.playerId, slot: p.slot })), bench: squad.filter(p => p.benchSlot != null).sort((a, b) => a.benchSlot - b.benchSlot).map(p => ({ playerId: p.playerId, benchSlot: p.benchSlot })) },
      filler: null,
      at: new Date().toISOString()
    };
    // Only 5 players: the roster may not drop to 4, so a filler comes in first: a Scout player the
    // account's TK and salary cap cover, fired again when the original is back (user 2026-12-11; it
    // was one of the account's own market listings taken back, and the original was sometimes left
    // out of the roster).
    if (squad.length <= ROSTER_MIN) {
      const f = await this._signFiller(squad).catch(error => ({ error: error.message }));
      if (!f?.playerId) return { ok: false, reason: f?.error ? 'failed' : 'noFiller', message: f?.error || 'No Scout player the account\'s TK covers' };
      record.filler = { playerId: f.playerId, name: f.name, signed: true };
      this.log('info', 'os.fillerTaken', { name: f.name, kind: 'scout' }, `${f.name} signed from the Scout to make room (fired again afterwards)`);
    }
    const undo = async () => { await this._refill(record).catch(() => {}); };
    if (record.equipment.length) {
      const r = await this._call('equipment:unequipSelected', { userId: this.userId, playerId }, 'equipment:unequipSelectedResult');
      if (!r?.success) { await undo(); return { ok: false, reason: 'failed', message: `Equipment could not be taken off: ${r?.message || r?.error || '?'}` }; }
    }
    if (record.skillContainerId) {
      const r = await this._call('skills:unassignContainer', { userId: this.userId, playerId }, 'skills:containerUnassigned');
      if (!r?.success) { await this._redress(record); await undo(); return { ok: false, reason: 'failed', message: `Skill could not be taken off: ${r?.message || r?.error || '?'}` }; }
    }
    const parked = await this.sell(playerId, this.parkPrice, 'TIX');
    if (!parked?.success) {
      await this._redress(record); await undo();
      return { ok: false, reason: isTemporaryError(parked?.message) ? 'temporary' : 'failed', message: `${record.name} could not be parked: ${parked?.message || '?'}` };
    }
    // Remember which listing is the park, so restore takes back exactly this one (a
    // relist puts a second listing of the same player on the market).
    const parkRow = (await this.listings().catch(() => [])).find(r => r.playerId === playerId && r.status === 'LISTED' && r.price === this.parkPrice);
    record.parkTicketId = parkRow?.ticketId || null;
    this.log('info', 'os.parked', { name: record.name, items: record.equipment.length, skill: Boolean(record.skillContainerId) }, `${record.name} parked on the market (equipment and skill remembered)`);
    return { ok: true, record };
  }

  // after a failed park: equipment and skill back on, and a problem is written (it was dropped)
  async _redress(record) {
    const problems = await this._dress(record).catch(error => [error.message]);
    if (problems.length) this.log('warning', 'os.redressFailed', { name: record.name, problems: problems.join(' · ') }, `${record.name} could not be parked and its equipment / skill could not all be put back · ${problems.join(' · ')}`);
  }
  // Equipment and skill back on the player.
  async _dress(record) {
    const problems = [];
    for (const e of record.equipment) {
      const r = await this._call('equipment:equipItem', { playerId: record.playerId, inventoryId: e.inventoryId, equipmentSlot: e.slot }, 'equipment:equipmentUpdated');
      if (!r?.success) problems.push(`${e.slot}: ${r?.message || r?.error || '?'}`);
    }
    if (record.skillContainerId) {
      const r = await this._call('skills:assignContainerToPlayer', { userId: this.userId, containerId: record.skillContainerId, playerId: record.playerId }, 'skills:containerAssigned');
      if (!r?.success) problems.push(`skill: ${r?.message || r?.error || '?'}`);
    }
    return problems;
  }
  // The cheapest Scout player the account can pay (TK), not in its roster. The salary cap does not
  // matter (user 2026-12-16): the game lets an account sign over its cap (it only cannot play a match
  // then) and the filler is fired again when the swap ends; accounts with a full cap got "No Scout
  // player the account's TK and salary cap cover" on every relist.
  async _signFiller(squad) {
    this.onActivity();
    const fa = await this.gs.ack('getFreeAgent', { userId: this.userId }, { timeoutMs: TIMEOUT_MS }).catch(() => null);
    const info = await this.gs.call('getUserBasicInfo', { userId: this.userId }, 'userBasicInfo', { timeoutMs: TIMEOUT_MS }).catch(() => null);
    const funds = Number(info?.funds) || 0;
    const inRoster = new Set(squad.map(p => p.playerId));
    const cands = (fa?.freeAgents || []).filter(a => {
      const sal = Number(a.baseSalary) || 0;
      return !a.isSigned && sal > 0 && sal <= funds && !inRoster.has(a.id);
    }).sort((a, b) => Number(a.baseSalary) - Number(b.baseSalary));
    let lastError = null;
    for (const a of cands.slice(0, FILLER_TRIES)) {
      this.onActivity();
      const r = await this.gs.ack('signFreeAgent', { userId: this.userId, playerId: a.id }, { timeoutMs: TIMEOUT_MS }).catch(e => ({ success: false, message: e.message }));
      if (r?.success) { await sleep(this.gapMs); return { playerId: r.revealedPlayer?.id || a.id, name: r.revealedPlayer?.name || a.visualName || a.name || '?' }; }
      lastError = r?.message || r?.error || 'refused';
    }
    if (lastError) throw new Error(`No Scout player could be signed: ${lastError}`);
    return null;
  }
  // The filler leaves again: a Scout filler is fired; an older run's market filler goes back on the
  // market (stock at 9,999,999 TIX).
  async _refill(record) {
    if (!record.filler) return null;
    const f = record.filler;
    if (f.signed) {
      this.onActivity();
      const r = await this.gs.ack('firePlayer', { userId: this.userId, playerId: f.playerId }, { timeoutMs: TIMEOUT_MS }).catch(e => ({ success: false, message: e.message }));
      if (r?.success) { record.filler = null; this.log('info', 'os.fillerFired', { name: f.name }, `${f.name} (the filler) fired`); }
      return r;
    }
    const stock = f.kind === 'stock';
    const r = await this.sell(f.playerId, stock ? PARK_PRICE : f.price, stock ? 'TIX' : f.currency);
    if (r?.success) record.filler = null;
    return r;
  }

  // → { ok, reason?, problems[] }. reason 'copyInRoster': the new copy has not left yet.
  async restore(record) {
    const problems = [];
    const mine = (await this.listings()).filter(r => r.playerId === record.playerId && r.status === 'LISTED');
    const parked = mine.find(r => r.ticketId === record.parkTicketId) || mine.find(r => r.price === this.parkPrice && r.currency === 'TIX') || (mine.length === 1 ? mine[0] : null);
    if (parked) {
      const r = await this.cancel(parked.ticketId);
      if (!r?.success) return { ok: false, reason: isOwnedError(r?.message) ? 'copyInRoster' : 'failed', message: r?.message || '?', problems };
    } else if (!(await this.squad()).some(p => p.playerId === record.playerId)) {
      return { ok: false, reason: 'failed', message: `${record.name} is neither on the market nor in the roster`, problems };
    }
    problems.push(...await this._dress(record));
    if (record.filler) {
      const name = record.filler.name;
      const signed = record.filler.signed;
      const r = await this._refill(record);
      if (!r?.success) problems.push(`${name} could not be ${signed ? 'fired' : 'listed again'}: ${r?.message || r?.error || '?'}`);
    }
    // Last, once everything else is done (user 2026-11-21): the starting five should be back on
    // their own positions by themselves; read the roster again, fix it if not and check once more.
    const lineup = await this.checkLineup(record.lineup);
    if (!lineup.ok) problems.push(lineup.message);
    this.log(problems.length ? 'warning' : 'success', 'os.restored', { name: record.name, problems: problems.join(' · '), lineupFixed: Boolean(lineup.fixed) },
      `${record.name} back in the roster${problems.length ? ' · ' + problems.join(' · ') : ` · equipment, skill restored · lineup ${lineup.fixed ? 'fixed' : 'checked'}`}`);
    return { ok: true, problems };
  }

  // The remembered starting five on their positions: { ok, fixed?, message? }
  async checkLineup(remembered, tries = 2) {
    for (let i = 0; i < tries; i++) {
      const squad = await this.squad();
      const want = lineupFor(remembered, squad);
      if (sameLineup(squad, want)) return { ok: true, fixed: i > 0 };
      this.onActivity();
      const r = await this.gs.ack('updatePlayerPositions', { userId: this.userId, starters: want.starters, bench: want.bench }, { timeoutMs: TIMEOUT_MS }).catch(e => ({ success: false, message: e.message }));
      if (!r?.success) return { ok: false, message: `lineup: ${r?.message || '?'}` };
      await sleep(this.gapMs);
    }
    const squad = await this.squad();
    return sameLineup(squad, lineupFor(remembered, squad)) ? { ok: true, fixed: true } : { ok: false, message: 'lineup: the starting five are still not on their positions' };
  }
}

module.exports = { OwnedSwap, pickFiller, lineupFor, isOwnedError, isTemporaryError, isFiveError, PARK_PRICE };
