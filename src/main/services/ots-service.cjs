const { GameSocket } = require('./game-socket.cjs');
const { eachAtOnce, WIDE } = require('./wide.cjs');
const customer = require('./customer-guard.cjs');

// OTS — Occupy The Stadium (alliance vs alliance war, user 2026-12-03). Read from the game client
// and anonymous reads on 2026-12-03; the queue events below are from the client JS only (not tried
// live), so every reply is handled defensively and every error text is logged.
//
// 4 rounds a week, Thu / Fri / Sat / Sun, each 13:00–13:30 UTC (16:00 Turkey, 21:00 Manila):
//   UNITED_CENTER (round 1, top 32 of the alliance ranking: #i vs #33-i), TOYOTA_CENTER (round 2,
//   the 8 best by points of the round-1 winners), STAPLES_CENTER (semis), FLEET_CENTER (final +
//   3rd place). Seating is automatic, nobody registers. The tally comes ~5 min after the end; the
//   next round's pairings are created ~13:35Z. Every server time is an ISO UTC string: the service
//   works in epoch ms only; the page shows them in the PC's own time zone.
// /event-socket/ (anonymous):
//   getArenas -> arenasData {status REGISTRATION|ONGOING|READY_FOR_NEXT_ROUND|COMPLETED,
//     arenas[{id, stadium, roundNumber, matches[{id (allianceMatchId), team, status Win|Loss|'',
//     opponent, oppStatus, pointsA, pointsB}]}]}
//   getAllianceMatch {matchId} -> allianceMatchData {id, scheduledAt (round 1: the real start; later
//     rounds: when the pairing was made), result, pointsA, pointsB, round{roundNumber, stadium},
//     allianceAId/BId, allianceAName/BName, membersA/B[{userId, teamName}],
//     memberBattles[{memberAId, memberBId|null, winnerId|null, pointsA, pointsB}]}
// /socket/ (anonymous): getAllianceRankings -> allianceRankingsList [{allianceId, allianceName,
//   leaderId, leaderName, memberCount, totalPower, ranking}]; getAllianceMembers {allianceId} ->
//   allianceMembers {success, members[{id, teamName, isLeader, role}]}
// /simulation-socket/ (cookie + register, the account's own socket):
//   registerOtsSimulation {matchId: allianceMatchId, userId} (no ack; error push otsMatchJoinError
//   {message}); cancelOtsMatch {userId} -> otsMatchCancelSuccess; a duel found pushes
//   otsMatchCreated + matchStart, then a normal match (type OTS); after a duel otsCooldownStarted
//   {userId, expiresAt (ms)}. Anonymous: getOtsMatchesByAllianceMatchId {matchId} ->
//   otsMatchesByAllianceMatchId [{match_id, status waiting|started, host, opponent}];
//   getOtsCooldowns {matchId} -> otsCooldownData [{userId, expiresAt}].
// Points come mostly from the time spent queued; a duel ~4 min + a cooldown, up to ~7 per round.
//
// The user's rules: own weekly schedule (switch on the OTS tab, on by default); membership read only
// ~15 and ~10 min before a round; ~6 min before, only the taking-part accounts stop their other
// jobs (never the tournament); at the start every one queues at once and each queues again the
// moment its own duel / cooldown is over, until the end; running duels finish (5 min), then the
// sockets close and every stopped account gets back what it ran.
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const ROUND_HOUR_UTC = 13;
const ROUND_MS = 30 * MIN;
const AFTER_MS = 5 * MIN;          // running duels finish, then resume
const SCAN_BEFORE = [15 * MIN, 10 * MIN];
const PREPARE_BEFORE = 6 * MIN;    // stop the other jobs of the taking-part accounts, open sockets
const TICK_MS = 3000;              // in-memory checks while a round runs (one timer for every account)
const REFRESH_MS = 20000;          // shared reads: queue list + cooldowns of our alliance matches
const BATTLES_MS = 60000;          // shared read: allianceMatch (duel results)
const RETRY_MS = 15000;            // a refused queue entry is tried again after this
const ENDED_WAIT_MS = 8000;        // after matchEnd, the cooldown push is waited for this long
const DUEL_MAX_MS = 8 * MIN;       // a duel that never told its end is taken as over
const MAX_TIMER_MS = 20 * MIN;     // the schedule timer wakes at least this often (sleep / clock change)
const ROUND_WEEKDAY = { 1: 4, 2: 5, 3: 6, 4: 0 }; // UTC weekday of each round (Thu..Sun)
const STADIUMS = { 1: 'UNITED_CENTER', 2: 'TOYOTA_CENTER', 3: 'STAPLES_CENTER', 4: 'FLEET_CENTER' };
const DEFAULT_BRACKET = 32;
const LIVE = new Set(['queued', 'inDuel', 'cooldown', 'retry', 'ended']);

// ---- schedule (pure, epoch ms; no local time anywhere) ----
// The start of `round` whose window (round + the after time) is not over yet.
function fallbackStart(round, now) {
  const wd = ROUND_WEEKDAY[round];
  const d = new Date(now);
  const base = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), ROUND_HOUR_UTC);
  for (let k = -1; k <= 8; k++) {
    const t = base + k * DAY;
    if (new Date(t).getUTCDay() === wd && t + ROUND_MS + AFTER_MS > now) return t;
  }
  return null;
}
// The next round by the calendar alone.
function calendarNext(now) {
  let best = null;
  for (const r of [1, 2, 3, 4]) { const t = fallbackStart(r, now); if (t != null && (!best || t < best.startAt)) best = { round: r, startAt: t }; }
  return best;
}
// The arena of the round that has pairings and no result yet.
function pendingArena(arenas) {
  const list = (arenas?.arenas || []).filter(a => (a.matches || []).length).sort((a, b) => a.roundNumber - b.roundNumber);
  return list.find(a => a.matches.some(m => !m.status && !m.oppStatus)) || null;
}
const bracketOf = arenas => { const r1 = (arenas?.arenas || []).find(a => Number(a.roundNumber) === 1); return r1?.matches?.length ? r1.matches.length * 2 : DEFAULT_BRACKET; };
// The round to play next: the round from the data (round 1 at its scheduledAt), else the calendar.
function planRound(now, arenas = null, round1At = null) {
  const p = pendingArena(arenas);
  if (p) {
    const round = Number(p.roundNumber);
    const cal = fallbackStart(round, now);
    // round 1's scheduledAt is the real start; a stale one (over) falls back to the calendar
    const startAt = round === 1 && round1At && round1At + ROUND_MS + AFTER_MS > now ? round1At : cal;
    if (startAt != null) return { round, startAt, endAt: startAt + ROUND_MS, stadium: p.stadium || STADIUMS[round], arenaId: p.id, fromData: true };
  }
  const c = calendarNext(now);
  return { round: c.round, startAt: c.startAt, endAt: c.startAt + ROUND_MS, stadium: STADIUMS[c.round], arenaId: null, fromData: false };
}

// ---- membership (pure) ----
// allianceMembers of the seated alliances × our user ids. `alliances`: [{allianceId, allianceName,
// matchId, members[{id|userId, isLeader, role}]}]; `ours`: Map userId -> accountId.
function participantsOf(alliances, ours) {
  const out = [];
  const seen = new Set();
  for (const al of alliances || []) {
    for (const m of al.members || []) {
      const userId = String(m.id || m.userId || '');
      const accountId = ours.get(userId);
      if (!accountId || seen.has(accountId)) continue;
      seen.add(accountId);
      out.push({ accountId, userId, allianceId: al.allianceId || null, allianceName: al.allianceName || '', matchId: al.matchId, role: m.role || (m.isLeader ? 'Leader' : 'member'), isLeader: Boolean(m.isLeader) });
    }
  }
  return out;
}
// Per user: duels / wins / losses from allianceMatchData.memberBattles (no opponent: played only).
function battleStats(battles, userId) {
  let played = 0, wins = 0, losses = 0, points = 0;
  for (const b of battles || []) {
    const a = b.memberAId === userId, bb = b.memberBId === userId;
    if (!a && !bb) continue;
    played++;
    points += Number(a ? b.pointsA : b.pointsB) || 0;
    if (b.winnerId === userId) wins++;
    else if (b.winnerId) losses++;
  }
  return { played, wins, losses, points };
}
// The ranking sub-tab: alliances led by one of our accounts (by leaderId), the seat cut-off.
function rankingView(list, ourUserIds, bracket = DEFAULT_BRACKET) {
  const sorted = [...(list || [])].sort((a, b) => (Number(a.ranking) || 1e9) - (Number(b.ranking) || 1e9) || (Number(b.totalPower) || 0) - (Number(a.totalPower) || 0));
  const at = r => sorted.find(x => Number(x.ranking) === r) || sorted[r - 1] || null;
  const row = x => x && { rank: Number(x.ranking) || null, name: x.allianceName, power: Number(x.totalPower) || 0, members: Number(x.memberCount) || null };
  const cutoff = [];
  for (let r = Math.max(1, bracket - 4); r <= bracket; r++) { const x = at(r); if (x) cutoff.push(row(x)); }
  const last = at(bracket), r30 = at(30);
  const need = (x, target, limit) => (!target ? null : (Number(x.ranking) || 1e9) <= limit ? 0 : Math.max(0, (Number(target.totalPower) || 0) - (Number(x.totalPower) || 0) + 1));
  const mine = sorted.filter(x => ourUserIds.has(String(x.leaderId))).map(x => ({ ...row(x), allianceId: x.allianceId, leaderName: x.leaderName, needLast: need(x, last, bracket), need30: need(x, r30, 30) }));
  return { bracket, total: sorted.length, cutoff, mine };
}
const idOf = v => (v && typeof v === 'object' ? String(v.userId || v.id || '') : v == null ? '' : String(v));
// a push that names users but not this one is someone else's
function aboutOther(d, userId) {
  if (!d || typeof d !== 'object') return false;
  const named = ['userId', 'host', 'opponent', 'hostId', 'opponentId', 'hostUserId', 'opponentUserId'].map(k => idOf(d[k])).filter(Boolean);
  for (const k of ['hostTeam', 'opponentTeam']) if (d[k]?.userId) named.push(String(d[k].userId));
  return named.length > 0 && !named.includes(String(userId));
}

class OtsService {
  // hooks (main.cjs): pauseFor(ids) -> Promise<resume()> stops everything else on those accounts
  // only (never the tournament); autoPlayIds(ids) -> ids whose Auto Play runs now (in memory).
  constructor({ store, activity, sessions, onChanged, createSocket, gameHealth = null, hooks = {}, now = () => Date.now(), timing = {} }) {
    Object.assign(this, { store, activity, sessions, createSocket, gameHealth, hooks, now });
    this.onChanged = onChanged || (() => {});
    this.timing = { tickMs: TICK_MS, refreshMs: REFRESH_MS, battlesMs: BATTLES_MS, retryMs: RETRY_MS, endedWaitMs: ENDED_WAIT_MS, ...timing };
    this.plan = null;          // { round, startAt, endAt, stadium, arenaId, fromData, scans:Set, prepared, started, ended }
    this.arenas = null;
    this.round1At = null;
    this.seated = [];          // [{ allianceId, allianceName, matchId, opponentName }]
    this.entries = new Map();  // accountId -> entry (taking part / played this round)
    this.war = null;           // { round, stadium, matches[], ours{allianceName:[accountIds]} }
    this.ranking = null;
    this.phase = 'idle';       // idle | scanning | waiting | preparing | live | finishing
    this.message = null;
    this.lastRound = this.store.getSettings?.()?.otsLastRound || null;
    this.resumes = [];
    this.timer = null;
    this.tickTimer = null;
    this.ver = 0;
    this.snap = null;
  }

  enabled() { return this.store.getSettings?.()?.otsEnabled !== false; }
  version() { return this.ver; }
  _changed() { this.ver++; this.snap = null; this.onChanged(); }
  _name(id) { return this.store.getAccounts?.().find(a => a.id === id)?.name || id; }
  _log(id, level, code, params, message) {
    this.activity.add({ level, accountId: id || null, accountName: id ? this._name(id) : '', taskName: 'OTS', code: `ots.${code}`, params, message });
  }
  _ours() {
    const prof = this.store.getAccountProfile?.()?.accounts || {};
    const ids = new Set((this.store.getAccounts?.() || []).filter(a => !a.signupPending).map(a => a.id));
    const map = new Map();
    for (const [id, p] of Object.entries(prof)) if (ids.has(id) && p?.userId) map.set(String(p.userId), id);
    return map;
  }

  // ---- the one schedule timer ----
  start() {
    if (this.started) return;
    this.started = true;
    this._wake(0);
  }
  stop() {
    this.started = false;
    clearTimeout(this.timer); this.timer = null;
    return this._abortRound('stop');
  }
  _wake(ms) {
    clearTimeout(this.timer);
    if (!this.started) return;
    this.timer = setTimeout(() => this._step().catch(error => this._log(null, 'error', 'error', { error: error.message }, `OTS: ${error.message}`)), Math.max(0, Math.min(ms, MAX_TIMER_MS)));
    this.timer.unref?.();
  }
  async setEnabled(on) {
    const s = this.store.getSettings?.() || {};
    this.store.saveSettings?.({ ...s, otsEnabled: Boolean(on) });
    if (!on) await this._abortRound('off');
    this._changed();
    this._wake(0);
    return this.snapshot();
  }

  async _step() {
    if (this.stepping) return this._wake(1000);
    this.stepping = true;
    let next = MIN; // after an error: again in a minute
    try {
      const now = this.now();
      if (!this.plan || (now >= this.plan.endAt + AFTER_MS && !this.plan.prepared)) await this._newPlan();
      const p = this.plan;
      if (!p) return;
      const S = p.startAt, E = p.endAt;
      if (!this.enabled()) { next = MAX_TIMER_MS; return; }
      if (now < S - SCAN_BEFORE[0]) { this._phase('waiting'); next = S - SCAN_BEFORE[0] - now; return; }
      if (now < S - PREPARE_BEFORE) {
        const due = SCAN_BEFORE.find(b => now >= S - b && !p.scans.has(b));
        if (due != null) { SCAN_BEFORE.filter(b => b >= due).forEach(b => p.scans.add(b)); await this._scanQuiet(); }
        const upcoming = SCAN_BEFORE.filter(b => !p.scans.has(b)).map(b => S - b);
        next = Math.min(...upcoming, S - PREPARE_BEFORE) - this.now();
        return;
      }
      if (now < E) {
        if (!p.prepared) {
          if (!p.scans.size || !this.scannedAt || this.scanFailed) { SCAN_BEFORE.forEach(b => p.scans.add(b)); await this._scanQuiet(); }
          if (this.scanFailed && this.now() < S) { next = MIN; return; } // the game did not answer: tried again until the start
          await this._prepare();
        }
        if (this.now() >= S && !p.started) this._go();
        next = (p.started ? E : S) - this.now();
        return;
      }
      if (now < E + AFTER_MS) {
        if (p.started && !p.ended) this._endQueue();
        next = E + AFTER_MS - now;
        return;
      }
      if (p.prepared) await this._finish();
      this.plan = null;
      next = 0;
    } finally {
      this.stepping = false;
      this._wake(Math.max(0, next));
    }
  }
  // a failing read is logged once per round, the schedule tries again
  async _scanQuiet() {
    try { await this.scan({ quiet: Boolean(this.plan?.scanErrorLogged) }); this.scanFailed = false; }
    catch { this.scanFailed = true; if (this.plan) this.plan.scanErrorLogged = true; }
  }
  _phase(phase, message = null) { if (this.phase !== phase || this.message !== message) { this.phase = phase; this.message = message; this._changed(); } }

  // ---- anonymous reads ----
  async _anon(path, fn) {
    const gs = await GameSocket.open({ createSocket: this.createSocket, path });
    try { return await fn(gs); } finally { try { gs.close(); } catch {} }
  }
  async _readArenas(ev) { const d = await ev.call('getArenas', undefined, 'arenasData', { timeoutMs: 15000 }); return d?.arenas ? d : null; }
  async _readMatch(ev, matchId) {
    for (let k = 0; k < 2; k++) {
      const d = await ev.call('getAllianceMatch', { matchId }, 'allianceMatchData', { timeoutMs: 15000 }).catch(() => null);
      if (d && (d.id === matchId || !d.id)) return d;
    }
    return null;
  }
  async _newPlan() {
    let arenas = this.arenas;
    try { arenas = await this._anon('/event-socket/', ev => this._readArenas(ev)) || arenas; } catch {}
    this.arenas = arenas;
    const p = planRound(this.now(), arenas, this.round1At);
    this.plan = { ...p, scans: new Set(), prepared: false, started: false, ended: false };
    this._changed();
  }

  // Which alliances sit in this round and which of our accounts are in them (anonymous, one
  // event socket + one main socket for all reads). Run ~15 and ~10 min before a round, or by hand.
  async scan({ quiet = false } = {}) {
    if (this.scanning) return this.snapshot();
    this.scanning = true;
    const prev = this.phase;
    this._phase('scanning');
    try {
      const out = await this._anon('/event-socket/', async ev => {
        const arenas = await this._readArenas(ev);
        if (!arenas) throw new Error('No reply to getArenas.');
        const arena = pendingArena(arenas);
        const matches = [];
        if (arena) for (const m of arena.matches) matches.push({ m, am: await this._readMatch(ev, m.id) });
        return { arenas, arena, matches };
      });
      this.arenas = out.arenas;
      const r1 = out.matches.find(x => Number(x.am?.round?.roundNumber) === 1 && x.am?.scheduledAt);
      if (r1) { const t = Date.parse(r1.am.scheduledAt); if (Number.isFinite(t)) this.round1At = t; }
      if (this.plan && !this.plan.prepared) {
        const p = planRound(this.now(), this.arenas, this.round1At);
        if (p.round === this.plan.round && (p.startAt !== this.plan.startAt || p.arenaId !== this.plan.arenaId)) Object.assign(this.plan, { startAt: p.startAt, endAt: p.endAt, arenaId: p.arenaId, stadium: p.stadium, fromData: p.fromData });
      }
      const ours = this._ours();
      const rankings = await this._anon('/socket/', async gs => {
        const list = await gs.call('getAllianceRankings', undefined, 'allianceRankingsList', { timeoutMs: 15000 }).catch(() => null);
        const byName = new Map((Array.isArray(list) ? list : []).map(x => [x.allianceName, x]));
        const seated = [];
        for (const { m, am } of out.matches) {
          for (const side of ['A', 'B']) {
            const name = side === 'A' ? (am?.allianceAName || m.team) : (am?.allianceBName || m.opponent);
            const allianceId = (side === 'A' ? am?.allianceAId : am?.allianceBId) || byName.get(name)?.allianceId || null;
            seated.push({ allianceId, allianceName: name, matchId: m.id, opponentName: side === 'A' ? (am?.allianceBName || m.opponent) : (am?.allianceAName || m.team), fallback: (side === 'A' ? am?.membersA : am?.membersB) || [] });
          }
        }
        for (const al of seated) {
          let members = null;
          if (al.allianceId) {
            const r = await gs.call('getAllianceMembers', { allianceId: al.allianceId }, 'allianceMembers', { timeoutMs: 15000 }).catch(() => null);
            if (r?.success !== false && Array.isArray(r?.members)) members = r.members;
          }
          al.members = members || al.fallback.map(x => ({ userId: x.userId, role: 'member' }));
          delete al.fallback;
        }
        return { list, seated };
      });
      this.seated = rankings.seated.map(({ members, ...rest }) => rest);
      const parts = participantsOf(rankings.seated, ours).filter(p => customer.allows(p.accountId, 'ots'));
      this._setParticipants(parts);
      this._warFrom(out.arena, out.matches.map(x => x.am).filter(Boolean));
      this.scannedAt = this.now();
      return this.snapshot();
    } catch (error) {
      if (!quiet) this._log(null, 'error', 'scanFailed', { error: error.message }, `OTS read failed: ${error.message}`);
      throw error;
    } finally {
      this.scanning = false;
      this._phase(prev === 'scanning' ? 'waiting' : prev);
    }
  }

  _setParticipants(parts) {
    // during a running round the list is fixed; before it, a new scan replaces it
    if (this.plan?.prepared) return;
    const keep = new Map();
    for (const p of parts) {
      const old = this.entries.get(p.accountId);
      keep.set(p.accountId, { ...p, name: this._name(p.accountId), status: 'waiting', played: 0, wins: 0, losses: 0, duels: 0, points: 0, cooldownUntil: null, error: null, ...(old && old.round === this.plan?.round ? { played: old.played, wins: old.wins, losses: old.losses, duels: old.duels } : {}), round: this.plan?.round ?? null });
    }
    this.entries = keep;
    this._changed();
  }

  _warFrom(arena, ams = []) {
    if (!arena) return;
    const ours = {};
    for (const e of this.entries.values()) (ours[e.allianceName] ||= []).push(e.accountId);
    const byId = new Map(ams.map(a => [a.id, a]));
    const matches = (arena.matches || []).map(m => {
      const am = byId.get(m.id);
      return { id: m.id, a: m.team, b: m.opponent, pointsA: Number(am?.pointsA ?? m.pointsA) || 0, pointsB: Number(am?.pointsB ?? m.pointsB) || 0, resultA: m.status || (am?.result === 'A_WIN' ? 'Win' : am?.result === 'B_WIN' ? 'Loss' : ''), resultB: m.oppStatus || (am?.result === 'B_WIN' ? 'Win' : am?.result === 'A_WIN' ? 'Loss' : '') };
    });
    this.war = { round: Number(arena.roundNumber), stadium: arena.stadium, at: this.now(), matches, ours: Object.keys(ours).length ? ours : (this.war?.round === Number(arena.roundNumber) ? this.war.ours : {}) };
    this._changed();
  }

  // ---- ~6 min before: stop the other jobs of the taking-part accounts, open their sockets ----
  async _prepare() {
    const p = this.plan;
    p.prepared = true;
    const all = [...this.entries.values()];
    if (!all.length) {
      this._log(null, 'info', 'noAccounts', { round: p.round }, `OTS round ${p.round} · no account of ours is in a seated alliance`);
      this._phase('waiting');
      return;
    }
    // at most WIDE accounts at once (user rule): the rest are left out, in the Accounts-page order
    const order = new Map((this.store.getAccounts?.() || []).map((a, i) => [a.id, i]));
    const sorted = all.sort((a, b) => (order.get(a.accountId) ?? 1e9) - (order.get(b.accountId) ?? 1e9));
    const left = sorted.slice(WIDE);
    for (const e of left) this.entries.delete(e.accountId);
    if (left.length) this._log(null, 'warning', 'capped', { count: left.length, max: WIDE }, `OTS: ${left.length} account(s) left out · at most ${WIDE} at once`);
    const ids = sorted.slice(0, WIDE).map(e => e.accountId);
    this._phase('preparing');
    try {
      const resume = await this.hooks.pauseFor?.(ids);
      if (resume) this.resumes.push(resume);
    } catch (error) { this._log(null, 'error', 'pauseFailed', { error: error.message }, `OTS: other jobs could not be stopped: ${error.message}`); }
    this.round = { round: p.round, startedAt: null, accounts: ids.length, alliances: new Set(ids.map(id => this.entries.get(id)?.allianceName)).size, errors: 0 };
    await eachAtOnce(ids, id => this._open(id));
    this._phase('preparing');
  }

  async _open(id) {
    const e = this.entries.get(id);
    if (!e) return;
    e.status = 'connecting';
    try {
      const account = this.store.getAccounts().find(a => a.id === id);
      if (!account) throw new Error('Account not found.');
      const session = await this.sessions.get(account, { owner: 'ots' });
      const sim = await GameSocket.open({ createSocket: this.createSocket, path: '/simulation-socket/', cookie: session.cookieHeader, userId: session.userId || e.userId });
      if (!this.plan?.prepared || this.plan.ended || !this.entries.has(id)) { try { sim.close(); } catch {} return; }
      e.sim = sim;
      e.userId = String(session.userId || e.userId);
      this._listen(e);
      e.status = 'waiting';
      if (this.plan.started) this._queue(e);
    } catch (error) {
      e.status = 'error'; e.error = error.message;
      if (this.round) this.round.errors++;
      this._log(id, 'error', 'openFailed', { error: error.message }, `OTS: could not connect: ${error.message}`);
    }
    this._changed();
  }

  _listen(e) {
    const s = e.sim.socket;
    s.on('otsMatchJoinError', d => this._onJoinError(e, d));
    s.on('otsMatchCreated', d => this._onDuelStart(e, d));
    s.on('matchStart', d => { if (d?.type && String(d.type).toUpperCase() !== 'OTS') return; this._onDuelStart(e, d); });
    s.on('otsCooldownStarted', d => this._onCooldown(e, d));
    s.on('matchEnd', d => { if (aboutOther(d, e.userId) || e.status !== 'inDuel') return; e.status = 'ended'; e.endedAt = this.now(); this._changed(); });
    s.on('otsMatchCancelSuccess', () => { if (this.plan?.ended && e.status === 'queued') { e.status = 'left'; this._changed(); } });
  }

  _queue(e) {
    const now = this.now();
    if (!e.sim || !this.plan || now >= this.plan.endAt || this.plan.ended) return false;
    try { e.sim.socket.emit('registerOtsSimulation', { matchId: e.matchId, userId: e.userId }); }
    catch (error) { this._onJoinError(e, { message: error.message }); return false; }
    e.status = 'queued'; e.queuedAt = now; e.cooldownUntil = null;
    this._log(e.accountId, 'info', 'queued', { round: this.plan.round }, 'OTS queue');
    this._changed();
    return true;
  }
  _onJoinError(e, d) {
    const msg = String(d?.message || d?.error || d || 'refused');
    if (this.round) this.round.errors++;
    e.errors ||= new Set();
    if (!e.errors.has(msg)) { e.errors.add(msg); this._log(e.accountId, 'warning', 'joinError', { error: msg }, `OTS queue refused: ${msg}`); }
    else this._log(e.accountId, 'info', 'joinErrorAgain', { error: msg }, `OTS queue refused again: ${msg}`);
    e.error = msg;
    if (/cool/i.test(msg) && !(e.cooldownUntil > this.now())) { e.status = 'cooldown'; e.cooldownUntil = this.now() + this.timing.retryMs; }
    else if (e.status !== 'cooldown') { e.status = 'retry'; e.retryAt = this.now() + this.timing.retryMs; }
    this._changed();
  }
  _onDuelStart(e, d) {
    if (aboutOther(d, e.userId)) return;
    if (e.status === 'inDuel') return;
    e.status = 'inDuel'; e.duelAt = this.now(); e.duels++; e.error = null;
    this._log(e.accountId, 'info', 'duelStarted', { n: e.duels }, `OTS duel ${e.duels} started`);
    this._changed();
  }
  _onCooldown(e, d) {
    if (d?.userId && String(d.userId) !== String(e.userId)) return;
    const until = Number(d?.expiresAt) || Date.parse(d?.expiresAt) || this.now() + 60000;
    if (e.status === 'inDuel' || e.status === 'ended') this._log(e.accountId, 'info', 'duelEnded', { n: e.duels }, `OTS duel ${e.duels} over`);
    else if (e.status === 'queued' || e.status === 'retry') e.duels++; // a duel whose start push was missed
    e.status = this.plan?.ended ? 'done' : 'cooldown';
    e.cooldownUntil = until;
    this._changed();
  }

  // ---- the round ----
  _go() {
    const p = this.plan;
    p.started = true;
    if (this.round) this.round.startedAt = this.now();
    const list = [...this.entries.values()];
    const ready = list.filter(e => e.sim);
    if (!list.length) { p.ended = true; return; }
    this._log(null, 'info', 'roundStart', { round: p.round, accounts: list.length, alliances: this.round?.alliances ?? 0, ready: ready.length }, `OTS round ${p.round} started · ${list.length} account(s) in ${this.round?.alliances ?? 0} alliance(s)`);
    for (const e of ready) this._queue(e);
    this._phase('live');
    this._startTick();
  }
  _startTick() {
    clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => this._tick().catch(() => {}), this.timing.tickMs);
    this.tickTimer.unref?.();
    this.refreshAt = 0; this.battlesAt = this.now() + this.timing.battlesMs;
  }
  async _tick() {
    if (!this.plan?.started || this.ticking) return;
    this.ticking = true;
    try {
      const now = this.now();
      const live = now < this.plan.endAt && !this.plan.ended;
      for (const e of this.entries.values()) {
        if (!e.sim) continue;
        if (e.status === 'inDuel' && e.duelAt + DUEL_MAX_MS <= now) { e.status = 'ended'; e.endedAt = now - this.timing.endedWaitMs; }
        if (!live) { if (e.status === 'cooldown' || e.status === 'ended') { e.status = 'done'; this._changed(); } continue; }
        if (e.status === 'cooldown' && e.cooldownUntil <= now) this._queue(e);
        else if (e.status === 'retry' && e.retryAt <= now) this._queue(e);
        else if (e.status === 'ended' && e.endedAt + this.timing.endedWaitMs <= now) this._queue(e);
      }
      // something started Auto Play on a taking-part account meanwhile (a tournament knock-out,
      // another service's end): stopped again for this round, brought back with the others
      if (live && this.hooks.autoPlayIds && this.hooks.pauseFor && !this.repausing) {
        const again = this.hooks.autoPlayIds([...this.entries.keys()]) || [];
        if (again.length) {
          this.repausing = true;
          Promise.resolve(this.hooks.pauseFor(again)).then(r => { if (r) this.resumes.push(r); }).catch(() => {}).finally(() => { this.repausing = false; });
        }
      }
      if (now >= this.refreshAt) { this.refreshAt = now + this.timing.refreshMs; await this._refresh().catch(() => {}); }
      if (now >= this.battlesAt) { this.battlesAt = now + this.timing.battlesMs; await this._readBattles().catch(() => {}); }
    } finally { this.ticking = false; }
  }
  _ourMatches() { return [...new Set([...this.entries.values()].map(e => e.matchId).filter(Boolean))]; }
  // queue list + cooldowns of our alliance matches (anonymous, one socket, a few reads): corrects
  // the per-account state when a push was missed
  async _refresh() {
    const ids = this._ourMatches();
    if (!ids.length) return;
    const byUser = new Map([...this.entries.values()].filter(e => e.sim).map(e => [String(e.userId), e]));
    await this._anon('/simulation-socket/', async sim => {
      for (const matchId of ids) {
        const list = await sim.call('getOtsMatchesByAllianceMatchId', { matchId }, 'otsMatchesByAllianceMatchId', { timeoutMs: 10000 }).catch(() => null);
        const inDuel = new Set();
        for (const m of Array.isArray(list) ? list : []) if (m?.status === 'started') for (const u of [idOf(m.host), idOf(m.opponent)]) if (u) inDuel.add(u);
        for (const u of inDuel) { const e = byUser.get(u); if (e && e.matchId === matchId && ['queued', 'retry', 'waiting'].includes(e.status)) this._onDuelStart(e, null); }
        const cds = await sim.call('getOtsCooldowns', { matchId }, 'otsCooldownData', { timeoutMs: 10000 }).catch(() => null);
        const now = this.now();
        for (const c of Array.isArray(cds) ? cds : []) {
          const e = byUser.get(String(c?.userId));
          const until = Number(c?.expiresAt) || 0;
          if (!e || e.matchId !== matchId || until <= now || inDuel.has(e.userId)) continue;
          if (['inDuel', 'ended', 'queued', 'retry'].includes(e.status) && (e.status !== 'queued' || now - (e.queuedAt || 0) > 5000)) this._onCooldown(e, { userId: e.userId, expiresAt: until });
        }
      }
    });
  }
  // duel results from the alliance matches (W / L per account, alliance points)
  async _readBattles() {
    const ids = this._ourMatches();
    if (!ids.length) return [];
    const ams = await this._anon('/event-socket/', async ev => { const out = []; for (const id of ids) { const am = await this._readMatch(ev, id); if (am) out.push(am); } return out; });
    for (const am of ams) {
      for (const e of this.entries.values()) {
        if (e.matchId !== am.id) continue;
        const s = battleStats(am.memberBattles, String(e.userId));
        Object.assign(e, { played: Math.max(s.played, e.duels), wins: s.wins, losses: s.losses, points: s.points });
      }
    }
    if (this.war) {
      for (const am of ams) {
        const m = this.war.matches.find(x => x.id === am.id);
        if (m) Object.assign(m, { pointsA: Number(am.pointsA) || 0, pointsB: Number(am.pointsB) || 0 });
      }
    }
    this._changed();
    return ams;
  }

  // round end: stop queueing; whoever still waits in the queue leaves it, running duels go on
  _endQueue() {
    const p = this.plan;
    p.ended = true;
    for (const e of this.entries.values()) {
      if (!e.sim) continue;
      if (e.status === 'queued' || e.status === 'retry') { try { e.sim.socket.emit('cancelOtsMatch', { userId: e.userId }); } catch {} e.status = 'left'; }
      else if (e.status === 'cooldown') e.status = 'done';
    }
    this._phase('finishing');
  }

  // 5 min after the end: results, sockets closed, every stopped account gets its job back
  async _finish() {
    const p = this.plan;
    clearInterval(this.tickTimer); this.tickTimer = null;
    if (p.started && !p.ended) this._endQueue();
    let ams = [];
    if (p.started) {
      try { ams = await this._readBattles(); } catch {}
      try {
        const arenas = await this._anon('/event-socket/', ev => this._readArenas(ev));
        if (arenas) { this.arenas = arenas; const arena = arenas.arenas.find(a => Number(a.roundNumber) === p.round); if (arena) this._warFrom(arena, ams); }
      } catch {}
    }
    for (const e of this.entries.values()) { try { e.sim?.close(); } catch {} e.sim = null; if (LIVE.has(e.status) || e.status === 'left' || e.status === 'waiting') e.status = 'done'; }
    await this._resumeAll();
    if (p.started && this.round) {
      const rows = [...this.entries.values()];
      const sum = k => rows.reduce((n, e) => n + (Number(e[k]) || 0), 0);
      const ourIds = new Set(rows.map(e => e.allianceId).filter(Boolean));
      const ourNames = new Set(rows.map(e => e.allianceName));
      let points = null;
      for (const am of ams) {
        if (ourIds.has(am.allianceAId) || ourNames.has(am.allianceAName)) points = (points || 0) + (Number(am.pointsA) || 0);
        if (ourIds.has(am.allianceBId) || ourNames.has(am.allianceBName)) points = (points || 0) + (Number(am.pointsB) || 0);
      }
      const report = { round: p.round, stadium: p.stadium, at: new Date(this.now()).toISOString(), accounts: rows.length, duels: sum('played'), wins: sum('wins'), losses: sum('losses'), points: points ?? '?', errors: this.round.errors };
      this.lastRound = report;
      const s = this.store.getSettings?.() || {};
      this.store.saveSettings?.({ ...s, otsLastRound: report });
      this._log(null, this.round.errors ? 'warning' : 'success', 'roundEnd', report, `OTS round ${p.round} over · ${report.accounts} account(s) · ${report.duels} duel(s) · ${report.wins} won · ${report.losses} lost · ${report.points} points`);
    }
    this.round = null;
    this._phase('idle');
  }
  async _resumeAll() {
    const list = this.resumes.splice(0);
    for (const r of list) { try { await r(); } catch (error) { this._log(null, 'error', 'resumeFailed', { error: error.message }, `OTS: could not start the stopped jobs again: ${error.message}`); } }
  }
  // the switch turned off / the app closing during a round: leave the queue, close, give back at once
  async _abortRound(reason) {
    clearInterval(this.tickTimer); this.tickTimer = null;
    const p = this.plan;
    if (!p?.prepared) return;
    for (const e of this.entries.values()) {
      if (e.sim && (e.status === 'queued' || e.status === 'retry')) { try { e.sim.socket.emit('cancelOtsMatch', { userId: e.userId }); } catch {} }
      try { e.sim?.close(); } catch {}
      e.sim = null;
      if (LIVE.has(e.status) || e.status === 'waiting' || e.status === 'connecting') e.status = 'stopped';
    }
    p.ended = true;
    // the app closing: nothing is started again (the engine is shutting down)
    if (reason !== 'stop') { this._log(null, 'warning', 'stopped', { round: p.round }, `OTS round ${p.round} stopped by the switch`); await this._resumeAll(); }
    else this.resumes = [];
    this.round = null;
    this.plan = null;
    this._phase('idle');
  }

  // ---- Sıralama sub-tab: only when the user opens / refreshes it ----
  async readRanking() {
    const list = await this._anon('/socket/', gs => gs.call('getAllianceRankings', undefined, 'allianceRankingsList', { timeoutMs: 15000 }));
    if (!Array.isArray(list)) throw new Error('No ranking list.');
    const ours = this._ours();
    const v = rankingView(list, new Set(ours.keys()), bracketOf(this.arenas));
    v.mine = v.mine.map(m => ({ ...m, leaderAccount: this._name(ours.get(String(list.find(x => x.allianceId === m.allianceId)?.leaderId))) }));
    this.ranking = { ...v, at: new Date(this.now()).toISOString() };
    this._changed();
    return this.snapshot();
  }

  snapshot() {
    if (this.snap) return this.snap;
    const p = this.plan;
    const rows = [...this.entries.values()].map(e => ({ accountId: e.accountId, name: e.name, allianceName: e.allianceName, role: e.role, played: e.played, wins: e.wins, losses: e.losses, status: e.status, cooldownUntil: e.cooldownUntil, error: e.error }));
    const count = s => rows.filter(r => r.status === s).length;
    this.snap = {
      enabled: this.enabled(), phase: this.phase, message: this.message, scanning: Boolean(this.scanning), scannedAt: this.scannedAt || null,
      next: p ? { round: p.round, stadium: p.stadium, startAt: p.startAt, endAt: p.endAt, fromData: p.fromData } : null,
      status: this.arenas?.status || null, bracket: bracketOf(this.arenas),
      counts: { queued: count('queued'), inDuel: count('inDuel'), cooldown: count('cooldown') },
      rows, war: this.war, ranking: this.ranking, lastRound: this.lastRound
    };
    return this.snap;
  }
}

module.exports = { OtsService, planRound, fallbackStart, calendarNext, pendingArena, participantsOf, battleStats, rankingView, aboutOther, ROUND_MS, AFTER_MS, PREPARE_BEFORE, SCAN_BEFORE, STADIUMS };
