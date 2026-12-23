const { GameSocket } = require('./game-socket.cjs');

// All game players (the City player list) over the socket, no login needed. The
// game moves values once a day at 11:05 TR; the list is fetched after that and a
// short history is kept so a rating letter change can be shown too.
// The value day starts at 11:00 TR (when the game moves values, user 2026-10-30); the list is
// fetched at 11:05. A scan between 11:00 and 11:05 used to be saved as yesterday's and wiped
// yesterday's values, so the day's changes were lost on the next scan.
const UPDATE_MINUTE_TR = 11 * 60;              // 11:00 Türkiye (UTC+3)
const FETCH_DELAY_MS = 5 * 60 * 1000;          // fetch at 11:05
const TR_OFFSET_MS = 3 * 60 * 60 * 1000;
const HISTORY_DAYS = 14;
const PUSH_LEAD_MS = 6 * 60 * 60 * 1000;

// Start of the current value day: the last 11:05 TR at or before `now`.
function lastUpdateCutoff(now = Date.now()) {
  const tr = new Date(now + TR_OFFSET_MS);
  const cut = Date.UTC(tr.getUTCFullYear(), tr.getUTCMonth(), tr.getUTCDate(), 0, UPDATE_MINUTE_TR) - TR_OFFSET_MS;
  return cut <= now ? cut : cut - 24 * 60 * 60 * 1000;
}

const dayKey = cutoff => new Date(cutoff + TR_OFFSET_MS).toISOString().slice(0, 10);
const isBase = p => Number(p?.baseSalary) > 0 && Number(p?.newBaseSalary) > 0 && Number(p.baseSalary) <= Number(p.newBaseSalary);
// "at Base" for the lists (user 2026-10-30): the price after the 5% signing discount
// is at or below Base, whatever the day it dropped; players under 75 TK are left out.
const MIN_BASE_LIST_PRICE = 75;
const atBaseRule = (value, base) => base > 0 && value >= MIN_BASE_LIST_PRICE && Math.round(value * 0.95) <= base;

function playerRow(p) {
  const value = Number(p.baseSalary) || 0;
  const previous = Number(p.lastSalary) || 0;
  return {
    id: p.id, name: p.visualName || p.name, team: p.teamAbbr || null, position: p.position, rating: p.rating,
    ranking: p.ranking, offense: p.offense, defense: p.defense, avatarUrl: p.avatarUrl, injured: Boolean(p.isInjured),
    value, base: Number(p.newBaseSalary) || 0, previous, change: previous ? value - previous : 0,
    isBase: isBase(p),
    stats: { pts: p.averagePoints, reb: p.averageRebounds, ast: p.averageAssists, stl: p.averageSteals, blk: p.averageBlocks }
  };
}

// How many of a player the teams own (the game's player card shows it as "Owners"; anonymous,
// user 2026-12-24): POST /api/player/owners {playerId} → {success, owners, userPlayers, marketTickets}
const OWNERS_URL = 'https://dreamteamph.com/api/player/owners';
const OWNERS_AT_ONCE = 10;

class PlayersService {
  constructor({ store, activity, onChanged, onRefreshed, createSocket, now = () => Date.now(), fetchFn = (...a) => globalThis.fetch(...a) }) {
    this.fetchFn = fetchFn;
    this.onRefreshed = onRefreshed; // (players, previousById) after every new list
    this.store = store;
    this.activity = activity;
    this.createSocket = createSocket;
    this.now = now;
    this.revision = 0;
    this.onChanged = () => { this.revision++; onChanged?.(); };
    this.busy = false;
    this.timer = null;
    this.error = null;
  }

  async _owners(ids, old) {
    const at = this._ownersAt = new Date(this.now()).toISOString();
    const out = { ...old };
    let i = 0;
    const one = async id => {
      try {
        const r = await this.fetchFn(OWNERS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ playerId: id }), signal: AbortSignal.timeout(15000) });
        const j = await r.json();
        if (j?.success && Number.isFinite(Number(j.owners))) out[id] = { owners: Number(j.owners), market: Number(j.marketTickets) || 0, at };
      } catch {}
    };
    await Promise.all(Array.from({ length: OWNERS_AT_ONCE }, async () => { while (i < ids.length) await one(ids[i++]); }));
    for (const id of Object.keys(out)) if (!ids.includes(id)) delete out[id];
    return out;
  }

  _data() { return this.store.getPlayersData() || { fetchedAt: null, day: null, players: [], history: {} }; }

  // id -> { isBase, value, base, change } for other services (Auto Trade, Trading Hall, Scout).
  index() {
    const map = new Map();
    for (const p of this._data().players) map.set(p.id, p);
    return map;
  }

  snapshot() {
    const data = this._data();
    const days = Object.keys(data.history || {}).sort();
    const prevDay = days.filter(d => d < data.day).pop();
    const prev = prevDay ? data.history[prevDay] : null;
    // Roles and card status come from the Cards page records (same player ids).
    const meta = this.store.getCardMetadata?.()?.players || {};
    const cards = this.store.getCards?.()?.players || {};
    // baseSince: the first day of the run of days (up to today) the player was at Base
    const histDays = days.filter(d => d <= (data.day || ''));
    const baseSinceOf = p => {
      if (!atBaseRule(p.value, p.base)) return null;
      let since = data.day;
      for (let i = histDays.length - 1; i >= 0; i--) {
        const h = data.history[histDays[i]]?.[p.id];
        if (!h || !atBaseRule(h.value, h.base || p.base)) break;
        since = histDays[i];
      }
      return { since, beforeHistory: since === histDays[0] };
    };
    const players = data.players.map(p => {
      const old = prev?.[p.id];
      const bs = baseSinceOf(p);
      const card = cards[`id:${p.id}`];
      const m = meta[`id:${p.id}`] || {};
      return {
        ...p,
        ratingBefore: old && old.rating !== p.rating ? old.rating : null,
        atBase: Boolean(bs), baseSince: bs?.since || null, baseSinceUnknown: Boolean(bs?.beforeHistory),
        roleIds: Array.isArray(m.roleIds) ? m.roleIds : [],
        owners: data.owners?.[p.id]?.owners ?? null,
        card: card ? { stars: card.noTeam ? null : Number(card.stars || 0), cardCount: Number(card.cardCount || 0), noTeam: Boolean(card.noTeam), team: card.team || null } : null
      };
    });
    return { fetchedAt: data.fetchedAt, day: data.day, busy: this.busy, error: this.error, players, nextAt: new Date(this.nextFetchAt()).toISOString(), comparedDay: prevDay || null };
  }

  nextFetchAt() {
    const cut = lastUpdateCutoff(this.now());
    const data = this._data();
    // A list taken early on the game's salary-update signal already counts for today.
    const done = (data.day || '') >= dayKey(cut) && (data.pushed || Date.parse(data.fetchedAt || 0) >= cut + FETCH_DELAY_MS);
    return done ? cut + 24 * 60 * 60 * 1000 + FETCH_DELAY_MS : Math.max(this.now(), cut + FETCH_DELAY_MS);
  }

  // Fetch now when today's 11:05 list is missing, then every day at 11:05 (+30 s).
  start() {
    const tick = async () => {
      if (this.now() >= this.nextFetchAt()) await this.refresh({ automatic: true }).catch(() => {});
      const wait = Math.max(30 * 1000, this.nextFetchAt() + 30 * 1000 - this.now());
      this.timer = setTimeout(tick, Math.min(wait, 60 * 60 * 1000));
      this.timer.unref?.();
    };
    tick();
  }

  stop() { clearTimeout(this.timer); this.timer = null; }

  // `pushed`: the game said its daily update is done, possibly a few minutes before
  // 11:05, so the list belongs to the day that update starts.
  async refresh({ automatic = false, pushed = false } = {}) {
    if (this.busy) return this.snapshot();
    this.busy = true;
    this.error = null;
    this.onChanged();
    let socket = null;
    try {
      socket = await GameSocket.open({ createSocket: this.createSocket });
      const list = await socket.call('getPlayerRankings', undefined, 'playerRankingsList', { timeoutMs: 30000 });
      if (!Array.isArray(list) || !list.length) throw new Error('The player list came back empty.');
      const cut = lastUpdateCutoff(this.now() + (pushed ? PUSH_LEAD_MS : 0));
      const day = dayKey(cut);
      const data = this._data();
      const previousById = new Map((data.players || []).map(p => [p.id, p]));
      // The game's lastSalary can come back equal to the value on a later scan: then the day's
      // change is taken from this day's earlier scan, or from yesterday's saved value.
      const yesterday = (data.history || {})[dayKey(cut - 24 * 60 * 60 * 1000)] || null;
      const sameDay = data.day === day;
      const players = list.map(playerRow).map(p => {
        if (p.change) return p;
        const old = sameDay ? previousById.get(p.id) : null;
        if (old?.change && old.value === p.value) return { ...p, previous: old.previous, change: old.change };
        const y = yesterday?.[p.id];
        if (y && y.value && y.value !== p.value) return { ...p, previous: y.value, change: p.value - y.value };
        return p;
      });
      const history = { ...(data.history || {}), [day]: Object.fromEntries(players.map(p => [p.id, { rating: p.rating, value: p.value, base: p.base }])) };
      for (const d of Object.keys(history).sort().slice(0, -HISTORY_DAYS)) delete history[d];
      this.store.savePlayersData({ fetchedAt: new Date(this.now()).toISOString(), day, players, history, pushed: pushed || (sameDay && Boolean(data.pushed)) });
      const up = players.filter(p => p.change > 0).length;
      const down = players.filter(p => p.change < 0).length;
      const base = players.filter(p => p.isBase).length;
      try { this.onRefreshed?.(players, previousById, { day }); } catch {}
      this.onChanged();
      // the owner counts after the list (the list is already on the page); a failed one keeps its old count
      const owners = await this._owners(players.map(p => p.id), data.owners || {});
      this.store.savePlayersData({ ...this._data(), owners });
      const got = players.filter(p => owners[p.id]?.at === this._ownersAt).length;
      this.activity.add({ level: 'success', code: automatic ? 'pl.autoFetched' : 'pl.fetched', params: { count: players.length, up, down, base, owners: got }, message: `Player list updated · ${players.length} players · ${up} up · ${down} down · ${base} at base · owners of ${got}` });
      return this.snapshot();
    } catch (error) {
      this.error = error.message;
      this.activity.add({ level: 'error', code: 'pl.failed', params: { error: error.message }, message: `Player list could not be read: ${error.message}` });
      throw error;
    } finally {
      try { socket?.close(); } catch {}
      this.busy = false;
      this.onChanged();
    }
  }
}

module.exports = { OWNERS_URL, PlayersService, playerRow, isBase, atBaseRule, lastUpdateCutoff, dayKey };
