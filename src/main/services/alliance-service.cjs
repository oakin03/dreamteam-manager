const { GameSocket } = require('./game-socket.cjs');
const { WIDE, eachAtOnce, eachWithSocket } = require('./wide.cjs');

// Office → Lonca (user 2026-12-04): our accounts' alliances, donations, buildings, member points.
// Read from the game client JS (main page chunk) on 2026-12-04; the anonymous reads were tried live.
// /socket/ anonymous (live):
//   getAllianceRankings -> allianceRankingsList [{allianceId, allianceName, level, leaderId, leaderName,
//     memberCount, memberInfo "30 / 50", totalPower, totalFunds, ranking}]
//   getAllianceMembers {allianceId} -> allianceMembers {success, allianceId, members[{id (userId),
//     teamName, level, isLeader, isOfficer, role Leader|Deputy Leader|Council|member, joinedAt}]}
//   getUserBasicInfo {userId} -> userBasicInfo {funds (TK), ...} (no memberPoints in it)
// /socket/ registered (cookie + register; the account is the socket's user, no userId in payloads):
//   alliance:getInfo {} -> {success, data{name, isLeader, funds, contributionPoints,
//     administrativeCenterLevel, skyscraperLevel, equipmentCenterLevel, strategyCenterLevel,
//     memberList[{id|userId, teamName, role, memberPoints}]}}   (used by the daily routine, live)
//   alliance:donate {amount} -> {success, message | error}; min 100 funds (TK); the first donation
//     of a game day gives +5 alliance contribution and +3 member points, later ones only funds;
//     a new member waits 1 day (live: the daily routine's 100 TK donation).
//   alliance:upgradeBuilding {buildingType} -> {success, error}   (client JS only, not tried live)
//     The client lets only the LEADER upgrade (isLeader); levels 1..5; a building already at the
//     highest level may not go up while another is lower; cost of the next level n: funds 5000·n
//     and alliance contribution 1000·n (both from the alliance, not from the account).
//   alliance:getRequests {} -> {success, requests[{id, userId, teamName | user.teamName, level, wins,
//     losses}]}; alliance:acceptJoinRequest {userId: request.id} / alliance:rejectJoinRequest
//     {userId: request.id} -> {success, error}; alliance:rejectAllJoinRequests {} -> {success}
//     (client JS only, not tried live). The client shows requests and their buttons only to the
//     Leader, a Deputy Leader or a Council member. No accept-all and no cooldown in the client: the
//     app accepts one by one with a short gap and stops when the alliance is full.
//   memberList entries also carry contributionPoints (the member's "Contrib" column).
// Member points (MP, the alliance shop's currency) are a user field the game shows only inside
// alliance:getInfo's memberList: one registered read per alliance gives every member's points;
// an account outside an alliance has no readable points.
const MIN_DONATION = 100;
const MAX_LEVEL = 5;
const TIMEOUT_MS = 20000;
const READ_SOCKETS = 16; // 2026-12-28: ~1.8 requests a second per connection (game-socket pace)
const BUILDINGS = [
  { type: 'ADMINISTRATIVE_CENTER', field: 'administrativeCenterLevel', name: 'Administrative Center', effect: l => ({ key: 'members', value: 25 + 5 * l }) },
  { type: 'SKYSCRAPER', field: 'skyscraperLevel', name: 'Skyscraper', effect: l => ({ key: 'salaryCap', value: 50 * l }) },
  { type: 'EQUIPMENT_CENTER', field: 'equipmentCenterLevel', name: 'Equipment Center', effect: l => ({ key: 'equipRate', value: 0.5 * l }) },
  { type: 'STRATEGY_CENTER', field: 'strategyCenterLevel', name: 'Strategy Center', effect: l => ({ key: 'strategyXp', value: Math.max(0, Math.min(l, MAX_LEVEL) - 1) }) }
];
const ROLE_RANK = { Leader: 1, 'Deputy Leader': 2, Council: 3, member: 4 };
const MANAGERS = new Set(['Leader', 'Deputy Leader', 'Council']);
const ACCEPT_GAP_MS = 1500;
const capacityOf = level => 25 + 5 * Math.max(1, Math.min(MAX_LEVEL, Number(level) || 1));
const FULL = /full|maximum|capacity|max(imum)? members/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const reasonOf = r => String(r?.error || r?.message || 'rejected');
const AUTH = /not logged in|not authenticated|authentication required|user id is required/i;

// userId -> accountId of our accounts (never the passwords; only the stored userIds)
function oursOf(store) {
  const prof = store.getAccountProfile?.()?.accounts || {};
  const ids = new Set((store.getAccounts?.() || []).filter(a => !a.signupPending).map(a => a.id));
  const map = new Map();
  for (const [id, p] of Object.entries(prof)) if (ids.has(id) && p?.userId) map.set(String(p.userId), id);
  return map;
}

// rankings + members of each alliance -> the alliances that have our accounts, with our members
function membershipOf(rankings, membersById, ours) {
  const out = [];
  for (const al of rankings || []) {
    const members = membersById[al.allianceId] || [];
    const mine = members.filter(m => ours.has(String(m.id ?? m.userId))).map(m => ({
      accountId: ours.get(String(m.id ?? m.userId)), userId: String(m.id ?? m.userId), role: m.role || (m.isLeader ? 'Leader' : 'member'),
      isLeader: Boolean(m.isLeader || m.role === 'Leader'), isOfficer: Boolean(m.isOfficer)
    }));
    if (!mine.length) continue;
    out.push({ allianceId: al.allianceId, name: al.allianceName, ranking: al.ranking ?? null, level: al.level ?? null, memberCount: al.memberCount ?? members.length, memberInfo: al.memberInfo || null, leaderName: al.leaderName || '', members: mine });
  }
  return out.sort((a, b) => b.members.length - a.members.length || String(a.name).localeCompare(String(b.name)));
}

// the page's "Hepsine uygula": the common amount on every ticked row, the others keep theirs
function withCommon(amounts, ticked, amount) {
  const out = { ...(amounts || {}) };
  for (const id of ticked || []) out[id] = amount;
  return out;
}

// what will be donated: integer amounts, min 100, not above the account's TK (when known)
function planDonations(items, tkOf = () => null) {
  const go = [], skip = [];
  for (const { accountId, amount } of items || []) {
    const n = Math.floor(Number(amount));
    const tk = tkOf(accountId);
    if (!Number.isFinite(n) || n <= 0) skip.push({ accountId, reason: 'noAmount' });
    else if (n < MIN_DONATION) skip.push({ accountId, reason: 'belowMin' });
    else if (Number.isFinite(tk) && tk < n) skip.push({ accountId, reason: 'noFunds', tk });
    else go.push({ accountId, amount: n });
  }
  return { go, skip, total: go.reduce((s, x) => s + x.amount, 0) };
}

// alliance:getInfo data -> buildings with the next level, its cost and the game's order rule
function buildingsOf(data) {
  const list = BUILDINGS.map(b => ({ type: b.type, name: b.name, level: Math.max(1, Number(data?.[b.field]) || 1) }));
  const levels = list.map(b => b.level);
  const low = Math.min(...levels), high = Math.max(...levels);
  const funds = Number(data?.funds) || 0, contribution = Number(data?.contributionPoints) || 0;
  return list.map(b => {
    const def = BUILDINGS.find(x => x.type === b.type);
    const next = b.level < MAX_LEVEL ? b.level + 1 : null;
    const cost = next ? { funds: 5000 * next, contribution: 1000 * next } : null;
    let block = null;
    if (!next) block = 'max';
    else if (b.level === high && low < high) block = 'order';
    else if (funds < cost.funds) block = 'funds';
    else if (contribution < cost.contribution) block = 'contribution';
    return { ...b, next, cost, effect: def.effect(b.level), nextEffect: next ? def.effect(next) : null, block };
  });
}

// who may upgrade: the game's client lets only the leader
function upgraderOf(alliance) {
  return alliance?.members?.find(m => m.isLeader) || null;
}
// who may read / answer join requests: Leader, Deputy Leader or Council (the best of ours)
function managerOf(alliance) {
  return [...(alliance?.members || [])].filter(m => m.isLeader || MANAGERS.has(m.role)).sort((a, b) => (ROLE_RANK[a.role] || 9) - (ROLE_RANK[b.role] || 9))[0] || null;
}
const requestOf = r => ({ id: r.id, userId: String(r.userId ?? r.user?.id ?? r.id), teamName: r.teamName || r.user?.teamName || r.name || '', level: r.level ?? r.user?.level ?? null, wins: r.wins ?? r.user?.wins ?? 0, losses: r.losses ?? r.user?.losses ?? 0 });

class AllianceService {
  constructor({ store, activity, sessions, createSocket, gameHealth = null, hooks = {}, now = () => Date.now() }) {
    Object.assign(this, { store, activity, sessions, createSocket, gameHealth, hooks, now });
    this.alliances = [];
    this.scannedAt = null;
    this.tk = {};
    this.infos = {};
    this.points = null;
    this.busy = null;       // { kind, done, total }
    this.results = {};      // accountId -> { ok, error, amount }
  }
  _name(id) { return this.store.getAccounts?.().find(a => a.id === id)?.name || id; }
  _log(level, code, params, message, id = null) {
    this.activity?.add({ level, accountId: id, accountName: id ? this._name(id) : '', taskName: 'Alliance', code: `al.${code}`, params, message });
  }
  snapshot() {
    return { alliances: this.alliances, scannedAt: this.scannedAt, tk: this.tk, infos: this.infos, points: this.points, busy: this.busy, results: this.results };
  }
  async _anon(fn) {
    const gs = await GameSocket.open({ createSocket: this.createSocket, path: '/socket/' });
    try { return await fn(gs); } finally { try { gs.close(); } catch {} }
  }
  _guard(kind, total = 0) {
    if (this.busy) throw new Error('Another alliance job is running.');
    this.busy = { kind, done: 0, total };
  }

  // ---- membership: one anonymous socket, rankings + the members of each alliance ----
  async scan() {
    const rankings = await this._anon(gs => gs.call('getAllianceRankings', undefined, 'allianceRankingsList', { timeoutMs: TIMEOUT_MS }));
    if (!Array.isArray(rankings)) throw new Error('No alliance list.');
    const membersById = {};
    // a few sockets: ~115 alliances, one request at a time per socket
    await eachWithSocket(rankings, () => GameSocket.open({ createSocket: this.createSocket, path: '/socket/' }), async (gs, al) => {
      const r = await gs.call('getAllianceMembers', { allianceId: al.allianceId }, 'allianceMembers', { timeoutMs: TIMEOUT_MS });
      if (Array.isArray(r?.members)) membersById[al.allianceId] = r.members;
    }, { limit: READ_SOCKETS });
    this.alliances = membershipOf(rankings, membersById, oursOf(this.store));
    this.scannedAt = new Date(this.now()).toISOString();
    return this.snapshot();
  }

  // ---- TK of the given accounts: anonymous getUserBasicInfo on a few sockets ----
  async readTk(accountIds) {
    const prof = this.store.getAccountProfile?.()?.accounts || {};
    const list = (accountIds || []).filter(id => prof[id]?.userId);
    const out = {};
    await eachWithSocket(list, () => GameSocket.open({ createSocket: this.createSocket, path: '/socket/' }), async (gs, id) => {
      const info = await gs.call('getUserBasicInfo', { userId: prof[id].userId }, 'userBasicInfo', { timeoutMs: TIMEOUT_MS });
      const tk = Number(info?.funds);
      if (Number.isFinite(tk)) out[id] = tk;
    }, { limit: READ_SOCKETS });
    Object.assign(this.tk, out);
    return out;
  }

  // ---- a registered /socket/ connection of one account (another service's if live) ----
  async _open(accountId, owner) {
    const account = this.store.getAccounts?.().find(a => a.id === accountId);
    if (!account) throw new Error('Account not found.');
    const session = await this.sessions.get(account, { owner: 'alliance' });
    const borrowed = GameSocket.borrow?.(session.userId) || null;
    if (borrowed) return { gs: borrowed, own: false };
    const gs = await GameSocket.open({ createSocket: this.createSocket, cookie: session.cookieHeader });
    // brief: other services wait for it instead of signing it out; it never takes the account back
    gs.noReclaim = true;
    try { await gs.register(session.userId, { owner, brief: true }); } catch (error) { try { gs.close(); } catch {} throw error; }
    return { gs, own: true };
  }
  async _with(accountId, owner, fn) {
    const c = await this._open(accountId, owner);
    try { return await fn(c.gs); } finally { if (c.own) { try { c.gs.close(); } catch {} } }
  }
  _alliance(allianceId) {
    const al = this.alliances.find(a => a.allianceId === allianceId);
    if (!al) throw new Error('Alliance not found; refresh the list.');
    return al;
  }
  // the reader: the leader, else the highest role
  _reader(al) { return [...al.members].sort((a, b) => (ROLE_RANK[a.role] || 9) - (ROLE_RANK[b.role] || 9))[0]; }

  async _info(al) {
    const m = this._reader(al);
    const r = await this._with(m.accountId, 'Alliance', gs => gs.ack('alliance:getInfo', {}, { timeoutMs: TIMEOUT_MS }));
    if (!r?.success || !r.data) throw new Error(reasonOf(r));
    return r.data;
  }

  // ---- buildings + funds of one alliance (one registered read) ----
  async readInfo(allianceId) {
    const al = this._alliance(allianceId);
    const data = await this._info(al);
    const mp = {}, cp = {};
    const ours = oursOf(this.store);
    for (const x of data.memberList || []) {
      const id = ours.get(String(x.userId ?? x.id));
      if (!id) continue;
      if (x.memberPoints != null) mp[id] = Number(x.memberPoints) || 0;
      if (x.contributionPoints != null) cp[id] = Number(x.contributionPoints) || 0;
    }
    const leader = upgraderOf(al), manager = managerOf(al);
    const memberCount = Array.isArray(data.memberList) ? data.memberList.length : (al.memberCount ?? null);
    this.infos[allianceId] = {
      name: data.name || al.name, funds: Number(data.funds) || 0, contribution: Number(data.contributionPoints) || 0,
      buildings: buildingsOf(data), upgrader: leader ? leader.accountId : null, manager: manager ? manager.accountId : null,
      memberCount, capacity: capacityOf(data.administrativeCenterLevel),
      memberPoints: mp, contributionPoints: cp, requests: this.infos[allianceId]?.requests ?? null, at: new Date(this.now()).toISOString()
    };
    return this.infos[allianceId];
  }

  // ---- donations: the ticked rows' amounts, at most 200 accounts at once ----
  async donate(allianceId, items) {
    const al = this._alliance(allianceId);
    const inAl = new Set(al.members.map(m => m.accountId));
    const plan = planDonations((items || []).filter(i => inAl.has(i.accountId)), id => this.tk[id]);
    this._guard('donate', plan.go.length);
    const results = {};
    for (const s of plan.skip) results[s.accountId] = { ok: false, error: s.reason };
    this.results = { ...results };
    this._log('info', 'donateStart', { alliance: al.name, accounts: plan.go.length, total: plan.total }, `Alliance ${al.name}: donating ${plan.total} TK from ${plan.go.length} account(s)`);
    let ok = 0, sum = 0;
    try {
      await eachAtOnce(plan.go, async ({ accountId, amount }) => {
        try {
          const r = await this._with(accountId, 'Alliance', async gs => {
            let reply = await gs.ack('alliance:donate', { amount }, { timeoutMs: TIMEOUT_MS });
            if (reply?.success === false && AUTH.test(reasonOf(reply))) reply = await gs.ack('alliance:donate', { amount }, { timeoutMs: TIMEOUT_MS });
            return reply;
          });
          if (!r?.success) throw new Error(reasonOf(r));
          results[accountId] = { ok: true, amount };
          ok++; sum += amount;
          if (Number.isFinite(this.tk[accountId])) this.tk[accountId] -= amount;
          try { this.hooks.donated?.(accountId, amount); } catch {}
        } catch (error) {
          results[accountId] = { ok: false, error: error.message };
          this._log('error', 'donateFailed', { alliance: al.name, error: error.message }, `Alliance donation failed: ${error.message}`, accountId);
        } finally {
          this.busy.done++;
          this.results = { ...results };
        }
      }, WIDE);
    } finally { this.busy = null; }
    const failed = plan.go.length - ok;
    this._log(failed ? 'warning' : 'success', 'donateDone', { alliance: al.name, ok, failed, skipped: plan.skip.length, total: sum },
      `Alliance ${al.name}: ${ok} donation(s), ${sum} TK · ${failed} failed · ${plan.skip.length} skipped`);
    return { results, ok, failed, skipped: plan.skip.length, total: sum };
  }

  // ---- building upgrade: only through our leader account, the game's rules checked first ----
  async upgrade(allianceId, buildingType) {
    const al = this._alliance(allianceId);
    const leader = upgraderOf(al);
    if (!leader) throw new Error('None of our accounts leads this alliance; only the leader can upgrade.');
    this._guard('upgrade', 1);
    try {
      const info = await this.readInfo(allianceId);
      const b = info.buildings.find(x => x.type === buildingType);
      if (!b) throw new Error('Unknown building.');
      if (b.block) throw new Error(b.block === 'max' ? 'Building is already at the highest level.' : b.block === 'order' ? 'Upgrade the lower buildings first.' : b.block === 'funds' ? `Not enough alliance funds (${info.funds} / ${b.cost.funds}).` : `Not enough contribution points (${info.contribution} / ${b.cost.contribution}).`);
      const r = await this._with(leader.accountId, 'Alliance', gs => gs.ack('alliance:upgradeBuilding', { buildingType }, { timeoutMs: TIMEOUT_MS }));
      if (!r?.success) throw new Error(reasonOf(r));
      this._log('success', 'upgraded', { alliance: al.name, building: b.name, level: b.next }, `Alliance ${al.name}: ${b.name} upgraded to level ${b.next}`, leader.accountId);
      await this.readInfo(allianceId).catch(() => null);
      return { ok: true, level: b.next };
    } catch (error) {
      this._log('error', 'upgradeFailed', { alliance: al.name, building: buildingType, error: error.message }, `Alliance ${al.name}: upgrade failed: ${error.message}`, leader.accountId);
      throw error;
    } finally { this.busy = null; }
  }

  // ---- join requests: read / accept / reject through our Leader / Deputy Leader / Council ----
  _manager(al) {
    const m = managerOf(al);
    if (!m) throw new Error('None of our accounts in this alliance may handle join requests (Leader, Deputy Leader or Council).');
    return m;
  }
  async readRequests(allianceId) {
    const al = this._alliance(allianceId);
    const m = this._manager(al);
    const r = await this._with(m.accountId, 'Alliance', gs => gs.ack('alliance:getRequests', {}, { timeoutMs: TIMEOUT_MS }));
    if (!r?.success) throw new Error(reasonOf(r));
    const list = (Array.isArray(r.requests) ? r.requests : []).map(requestOf);
    this.infos[allianceId] = { ...(this.infos[allianceId] || {}), requests: list, requestsAt: new Date(this.now()).toISOString() };
    return list;
  }
  // accept the given requests one by one (the game has no accept-all), stop when the alliance is full
  async answerRequests(allianceId, ids, accept) {
    const al = this._alliance(allianceId);
    const m = this._manager(al);
    const want = new Set((ids || []).map(String));
    const known = this.infos[allianceId]?.requests || [];
    const list = known.filter(r => want.has(String(r.id)));
    this._guard(accept ? 'accept' : 'reject', list.length);
    const results = {};
    let ok = 0, failed = 0, full = false;
    try {
      // the room left: capacity from the Administrative Center level, members from the last read
      let info = this.infos[allianceId];
      if (accept && (info?.memberCount == null || info?.capacity == null)) info = await this.readInfo(allianceId).catch(() => info);
      let room = accept && info?.memberCount != null && info?.capacity != null ? info.capacity - info.memberCount : Infinity;
      const allIds = known.map(r => String(r.id));
      await this._with(m.accountId, 'Alliance', async gs => {
        // every request rejected: the game's own "Reject all" (one request)
        if (!accept && list.length && list.length === allIds.length) {
          const r = await gs.ack('alliance:rejectAllJoinRequests', {}, { timeoutMs: TIMEOUT_MS });
          for (const q of list) results[q.id] = r?.success ? { ok: true } : { ok: false, error: reasonOf(r) };
          if (r?.success) ok = list.length; else failed = list.length;
          this.busy.done = list.length;
          return;
        }
        for (const q of list) {
          if (accept && room <= 0) { full = true; results[q.id] = { ok: false, error: 'full' }; continue; }
          const r = await gs.ack(accept ? 'alliance:acceptJoinRequest' : 'alliance:rejectJoinRequest', { userId: q.id }, { timeoutMs: TIMEOUT_MS }).catch(e => ({ success: false, error: e.message }));
          if (r?.success) { ok++; results[q.id] = { ok: true }; if (accept) room--; }
          else {
            failed++; results[q.id] = { ok: false, error: reasonOf(r) };
            if (accept && FULL.test(reasonOf(r))) { full = true; room = 0; }
          }
          this.busy.done++;
          this.results = { ...this.results, ...Object.fromEntries(Object.entries(results).map(([k, v]) => ['req:' + k, v])) };
          if (accept) await sleep(this.acceptGapMs ?? ACCEPT_GAP_MS);
        }
      });
    } finally { this.busy = null; }
    const skipped = Object.values(results).filter(r => r.error === 'full').length;
    this._log(failed ? 'warning' : 'success', accept ? 'acceptDone' : 'rejectDone', { alliance: al.name, ok, failed, skipped },
      `Alliance ${al.name}: ${ok} join request(s) ${accept ? 'accepted' : 'rejected'} · ${failed} failed${skipped ? ` · ${skipped} left (alliance full)` : ''}`, m.accountId);
    await this.readRequests(allianceId).catch(() => null);
    if (accept) await this.readInfo(allianceId).catch(() => null);
    return { results, ok, failed, full, skipped };
  }

  // ---- "Lonca puanları": every account; points of members from one read per alliance ----
  async readPoints() {
    this._guard('points', 0);
    try {
      await this.scan();
      this.busy.total = this.alliances.length;
      const byAccount = {}, errors = {};
      for (const al of this.alliances) for (const m of al.members) byAccount[m.accountId] = { alliance: al.name, allianceId: al.allianceId, points: null, contribution: null };
      await eachAtOnce(this.alliances, async al => {
        try {
          const info = await this.readInfo(al.allianceId);
          for (const [id, p] of Object.entries(info.memberPoints)) if (byAccount[id]) byAccount[id].points = p;
          for (const [id, c] of Object.entries(info.contributionPoints)) if (byAccount[id]) byAccount[id].contribution = c;
        } catch (error) { errors[al.name] = error.message; }
        finally { this.busy.done++; }
      }, 20);
      const rows = (this.store.getAccounts?.() || []).filter(a => !a.signupPending).map(a => ({ accountId: a.id, name: a.name, alliance: byAccount[a.id]?.alliance || null, points: byAccount[a.id]?.points ?? null, contribution: byAccount[a.id]?.contribution ?? null }));
      this.points = { rows, errors, at: new Date(this.now()).toISOString() };
      for (const [name, error] of Object.entries(errors)) this._log('error', 'pointsFailed', { alliance: name, error }, `Alliance ${name}: member points could not be read: ${error}`);
      return this.points;
    } finally { this.busy = null; }
  }
}

module.exports = { AllianceService, membershipOf, withCommon, planDonations, buildingsOf, upgraderOf, managerOf, requestOf, capacityOf, oursOf, MIN_DONATION, MAX_LEVEL, BUILDINGS };
