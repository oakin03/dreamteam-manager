const { GameSocket } = require('./game-socket.cjs');
const { eachAtOnce } = require('./wide.cjs');
const { adviseTeam, BetaLearner, DEF: PLAN, GAME_S, HALF_S } = require('./rotation-plan.cjs');

// Rotasyon (user 2026-11-13): during the matches of the game modes (not Auto Play's PK) the app
// rotates the players and uses the timeouts by the user's own plan, and switches tactics.
//
// Live (verified 2026-11-13, no browser, one socket per match):
//   /simulation-socket/ getUserActiveMatch {userId} (ack, anonymous) -> {match{match_id, type, Server}}
//   /simulation-server-N-socket/ joinMatchRoom {matchId, userId, teamName} (cookie of the account)
//     -> matchInitialState / matchUpdate {quarter, timeLeft "mm:ss", isHalftime, timeouts{userId: n},
//        userCooldowns, hostTeam/opponentTeam{userId, score, starters[], bench[], strategies{offense,
//        defense}}}; player: {id, slot, benchSlot, stamina, fouls, position (initial state)}
//   updatePlayers(matchId, starters[], bench[], userId): a substitution (full lists with the slots);
//     another one only ~5 s later; during a timeout any number
//   useTimeout(matchId, userId): 3 per match, +5 stamina for everyone; halftime gives +10
//   setActiveStrategyLiveStat {userId, matchId, strategyType, strategy{...isActive}}
//
// The plan (user 2026-12-23, replaces the fixed 'all aces out in Q2, back in a Q3/Q4 timeout'):
//   Every ace slot has one bench partner (best position fit over the whole lineup: a SG/SF goes to
//   SF when a pure SG is there too). On every update rotation-plan.cjs simulates the rest of the
//   match for that slot and says whether the ace should rest now (and till when) or come back now;
//   the biggest gain goes first, one substitution per 6 s, at most 2 rests per ace. It learns from
//   the match itself how much stamina costs this team's power (β, from the game's own team
//   offense / defense) and how fast each player tires. A weak bench or a team whose power hardly
//   falls with stamina (heavily enhanced equipment) may not rotate at all.
//   Timeouts only in the second half (props are given at halftime, the first-half +5 would be lost
//   under the cap): one whenever every player on court and every ace on the bench is at 95 or less;
//   the planner's moves are made inside it. The match always ends with the aces. Tactics: at the
//   start and every time the opponent changes, our defense switches to the one that beats their
//   offense and our offense to the one that beats their defense, at our highest level.
const SCAN_MS = 8000;
const SUB_GAP_MS = 6000;
const TIMEOUT_GAP_MS = 15000;
// Q4: aces back at the latest this many game seconds before the end. The game clock runs ~13×
// faster than real time (Q2's 5 substitutions took ~24 s), so this is a few real seconds only.
const ACE_BACK_LATE_S = 240;
// The aces come back ONE BY ONE, never all at once (user 2026-11-21: a whole lineup changing in the
// same instant looks like a bot). In a timeout (the game clock stops ~4 s real, no sub cooldown)
// they are spread over TIMEOUT_WINDOW_MS; outside a timeout one per SUB_GAP_MS, so late in Q4 the
// return starts LATE_PER_ACE_S game seconds earlier for every ace still on the bench.
const TIMEOUT_WINDOW_MS = 3200;
const LATE_PER_ACE_S = 90;
const MAX_RESTS = 2;              // rests per ace (user 2026-12-23: two if it wins more matches)
// Rotation style (user 2026-12-24): 'model' = the planner (rotation-plan.cjs); 'fixed' = the user's
// timetable: the aces go out one by one (most tired first) from FIXED_OUT_AFTER_S into Q2, once
// each, and come back one by one in the last FIXED_BACK_S of Q3 (in a timeout there all at once,
// spread). The timeouts, tactics, props and the Q4 safety net are the same in both.
const STYLES = ['model', 'fixed'];
const FIXED_OUT_AFTER_S = 150;   // 2.5 game minutes into Q2 (the old timetable went out 15 s in)
const FIXED_BACK_S = 300;        // the last 5 minutes of Q3
const MODE_OF_TYPE = {
  MP: 'tournament', PROFESSIONAL: 'professional', HOF: 'professional', HONOR_WAY: 'professional', LEGACY_WAY: 'professional', PLAYOFF: 'professional',
  TOWER_CHALLENGER: 'tower', TOWER_THREAT: 'tower', TOWER_RIVAL: 'tower', BACK_TO_PEAK: 'ascent', GOUP: 'goup', DAILY_BOSS: 'boss',
  MAGIC_TEAM: 'magic', PVP: 'pvp', PVP_ARENA: 'pvp', PVPARENA: 'pvp',
  // getUserActiveMatch says type SECRET_ARENA (seen in the app's own 'not covered' lines 2026-12-01..03,
  // CelticBC / Yozgt66ers / Pipelne19 / Oggy1): our service's and hand-started matches alike
  SECRET_ARENA: 'secret',
  // OTS duels (alliance war, ots-service.cjs): match type "OTS"; off until the user turns it on
  OTS: 'ots'
};
const MODES = ['tournament', 'professional', 'tower', 'ascent', 'goup', 'boss', 'magic', 'pvp', 'secret', 'ots'];
const DEFAULT_OFF = new Set(['ots']);
const SLOTS = ['PG', 'SG', 'SF', 'PF', 'C'];
const GROUP = { PG: 'G', SG: 'G', SF: 'F', PF: 'F', C: 'B' };

// getUserStrategies items: {name, learned, level BASE..MASTER, scale 1..2, matchBoost, experience,
// beats[], losesTo[]} (live 2026-12-03). The learned ones that beat `beatName`, best first: the
// highest level (the Coach trains these levels), then the bigger boost, then more experience.
const LEVELS = ['BASE', 'PRIMARY', 'SUPERIOR', 'EXPERT', 'SUPERFINE', 'MASTER'];
function counterOptions(list, beatName) {
  const rank = s => [Number(s.scale) || 1, LEVELS.indexOf(String(s.level || '').toUpperCase()), Number(s.matchBoost) || 0, Number(s.experience) || 0];
  return (list || []).filter(x => x.learned !== false && (x.beats || []).includes(beatName)).sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return rb[i] - ra[i];
    return 0;
  });
}

const secondsOf = t =>{ const m = String(t || '').match(/(\d+):(\d+)/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const positionsOf = p => String(p?.position || '').toUpperCase().split('/').map(s => s.trim()).filter(Boolean);
// how well a player fits a slot: his first position 3, the second 2, the same group 1
function fit(position, slot) {
  const ps = positionsOf({ position });
  if (ps[0] === slot) return 3;
  if (ps.includes(slot)) return 2;
  if (ps.some(x => GROUP[x] && GROUP[x] === GROUP[slot])) return 1;
  return 0;
}
// bench players → ace slots, the best total fit (ties: the more tired slots first)
function assignBench(slots, bench, tiredness = {}) {
  let best = null;
  const order = [...slots].sort((a, b) => (tiredness[b] || 0) - (tiredness[a] || 0));
  const walk = (i, used, pairs, score) => {
    if (i === bench.length || pairs.length === order.length) {
      const tie = pairs.reduce((n, p) => n + (tiredness[p.slot] || 0), 0);
      if (!best || score > best.score || (score === best.score && tie > best.tie)) best = { score, tie, pairs: [...pairs] };
      if (i === bench.length) return;
    }
    const b = bench[i];
    for (const slot of order) if (!used.has(slot)) { used.add(slot); pairs.push({ slot, id: b.id }); walk(i + 1, used, pairs, score + fit(b.position, slot)); pairs.pop(); used.delete(slot); }
    walk(i + 1, used, pairs, score); // this bench player not used
  };
  walk(0, new Set(), [], 0);
  return best ? best.pairs : [];
}

class Controller {
  constructor(mgr, { accountId, name, userId, match, mode }) {
    Object.assign(this, { mgr, accountId, name, userId, match, mode });
    this.gs = null;
    this.state = null;
    this.positions = new Map();   // player id -> position
    this.aces = null;             // slot -> player id (the starting five)
    this.plan = null;             // [{slot, id}] bench player for an ace slot
    this.lastSubAt = 0; this.lastTimeoutAt = 0; this.lastStrategyAt = 0;
    this.subs = 0; this.timeoutsUsed = 0; this.strategyChanges = 0;
    this.acesBack = false;
    this.rests = {};              // slot -> rests so far
    this.beta = new BetaLearner(mgr.betas?.get(accountId) ?? PLAN.beta, Boolean(mgr.betas?.has(accountId)));
    this.drains = new Map();      // player id -> stamina lost per game second on court (learned)
    this.seen = new Map();        // player id -> {g, s, on} at the last update
    this.busy = false;
    this.ended = false;
    this.note = 'connecting';
  }

  // Watching starts at once on an anonymous socket (no sign in needed); the writes need the
  // account's session socket, opened next to it. The session could take minutes when many
  // accounts sign in together (Daily Boss of 141 accounts, 2026-11-13: joined in halftime),
  // so the match is followed meanwhile and the actions start as soon as the writer is there.
  async attach() {
    const path = `/simulation-server-${this.match.Server || 1}-socket/`;
    const room = { matchId: this.match.match_id, userId: this.userId, teamName: this.name, avatarUrl: null };
    this.gs = await GameSocket.open({ createSocket: this.mgr.createSocket, path });
    const tickNow = () => this.tick().catch(e => this._log('warning', 'error', { error: e.message }, `Rotation: ${e.message}`));
    // the joining snapshot can be old (it said Q3 12:00 in Q4): learn from it, act on updates
    this.gs.socket.on('matchInitialState', d => { this._onState({ ...d, quarter: this.state?.quarter ?? d?.quarter, timeLeft: this.state?.timeLeft ?? d?.timeLeft }); });
    this.gs.socket.on('matchUpdate', d => { if (this._onState(d)) tickNow(); });
    this.gs.socket.on('matchEnd', () => this.end('ended'));
    this.gs.socket.on('disconnect', () => { if (!this.ended) this.note = 'disconnected'; });
    this.gs.socket.emit('joinMatchRoom', room);
    this.note = 'watching';
    this._log('info', 'attached', { mode: this.mode }, `Rotation on · ${this.mode} match`);
    this.mgr._strategies(this.userId).then(s => { this.strategies = s; }).catch(() => {});
    (async () => {
      const session = await this.mgr.sessions.get(this.mgr._account(this.accountId), { owner: 'rotation' });
      if (this.ended) return;
      const ws = await GameSocket.open({ createSocket: this.mgr.createSocket, path, cookie: session.cookieHeader });
      if (this.ended) { try { ws.close(); } catch {} return; }
      ws.socket.on('substitutionError', e => this._log('warning', 'subError', { error: e?.message || e?.error || '' }, `Substitution refused: ${e?.message || e?.error || ''}`));
      ws.socket.emit('joinMatchRoom', room);
      this.ws = ws;
    })().catch(error => this._log('warning', 'attachFailed', { error: error.message }, `Rotation could not join the match: ${error.message}`));
  }

  _emit(...args) { (this.ws || this.gs).socket.emit(...args); }

  end(why = 'ended') {
    if (this.ended) return;
    this.ended = true;
    if (why === 'ended') this.mgr.finished?.add(this.match.match_id);
    if (this.beta.n >= 5) this.mgr.betas?.set(this.accountId, this.beta.value);
    try { this.gs?.close(); } catch {}
    try { this.ws?.close(); } catch {}
    if (why === 'ended') this._log('success', 'done', { subs: this.subs, timeouts: this.timeoutsUsed, strategies: this.strategyChanges }, `Rotation done · ${this.subs} substitution(s), ${this.timeoutsUsed} timeout(s), ${this.strategyChanges} tactic change(s)`);
    this.mgr._drop(this.accountId, this);
  }

  // An update merges into the state. isHalftime is taken from each update as it comes: the updates
  // after halftime leave the key out, and a kept `true` stopped everything from Q3 on (2026-11-13).
  _onState(d) {
    if (!d || !(d.hostTeam || d.opponentTeam)) return false;
    this.state = { ...(this.state || {}), ...d, isHalftime: Boolean(d.isHalftime) };
    this._learn(d);
    this._observe();
    return true;
  }

  _power(id) { const f = this.full?.get(id) || {}; return (Number(f.totalOffense ?? f.offense) || 0) + (Number(f.totalDefense ?? f.defense) || 0); }
  _off(id) { const f = this.full?.get(id) || {}; return Number(f.totalOffense ?? f.offense) || 0; }
  _def(id) { const f = this.full?.get(id) || {}; return Number(f.totalDefense ?? f.defense) || 0; }
  _drain(id) { return this.drains.get(id) ?? PLAN.drain; }
  _gameSecond(s = this.state) { const q = Number(s?.quarter) || 0, left = secondsOf(s?.timeLeft); return q && left != null ? (q - 1) * 720 + (720 - left) : null; }
  // what the match teaches: each player's stamina loss on court, and β from the team's power
  _observe() {
    const s = this.state, mine = this._mine();
    const g = this._gameSecond();
    if (!mine || s.isHalftime || g == null) return;
    const court = mine.starters || [];
    for (const p of court) {
      const prev = this.seen.get(p.id), now = Number(p.stamina);
      if (prev?.on && g > prev.g && g - prev.g <= 120 && now <= prev.s) {
        const r = (prev.s - now) / (g - prev.g), old = this.drains.get(p.id);
        this.drains.set(p.id, old == null ? r : old * 0.85 + r * 0.15);
      }
    }
    for (const p of court) this.seen.set(p.id, { g, s: Number(p.stamina), on: true });
    for (const p of mine.bench || []) this.seen.set(p.id, { g, s: Number(p.stamina), on: false });
    const st = x => x?.strategies || {};
    const key = [court.map(p => p.id).sort().join(), st(mine).offense?.name, st(mine).defense?.name, st(this._theirs()).offense?.name, st(this._theirs()).defense?.name].join('|');
    this.beta.add({ key, total: Number(mine.totalOffense) + Number(mine.totalDefense), players: court.map(p => ({ id: p.id, power: this._power(p.id), stamina: Number(p.stamina) })) });
  }

  _log(level, code, params, message) { this.mgr._log(level, code, params, message, this.accountId); }
  _mine(s = this.state) { return s?.hostTeam?.userId === this.userId ? s.hostTeam : s?.opponentTeam; }
  _theirs(s = this.state) { return s?.hostTeam?.userId === this.userId ? s.opponentTeam : s?.hostTeam; }
  _learn(d) {
    for (const t of [d.hostTeam, d.opponentTeam]) for (const p of [...(t?.starters || []), ...(t?.bench || [])]) if (p?.position) this.positions.set(p.id, p.position);
    const mine = this._mine(d);
    // Every field ever seen of our players (the initial state has the full player: position,
    // ratings…; an update only id, stamina, fouls, slot and stats). updatePlayers must get the full
    // players like the game client sends them: the stripped ones made the server count our team
    // as 760/760 for the rest of the match (2026-11-13, lost 43-110).
    this.full ||= new Map();
    for (const p of [...(mine?.starters || []), ...(mine?.bench || [])]) if (p?.id) this.full.set(p.id, { ...(this.full.get(p.id) || {}), ...p });
    if (!this.aces && mine?.starters?.length) this.aces = Object.fromEntries(mine.starters.filter(p => p.slot).map(p => [p.slot, p.id]));
  }

  async tick() {
    if (this.busy || this.ended || !this.ws || this.mgr.isOff(this.accountId)) return;
    const s = this.state; const mine = this._mine(); const theirs = this._theirs();
    if (!s || !mine || s.isHalftime) return;
    this.busy = true;
    try {
      const q = Number(s.quarter) || 0;
      const left = secondsOf(s.timeLeft);
      const now = this.mgr.now();
      const myTimeouts = Number(s.timeouts?.[this.userId] ?? 0);
      const court = mine.starters || [];
      const bench = (mine.bench || []).map(p => ({ ...p, position: this.positions.get(p.id) }));
      const stam = p => Number(p?.stamina ?? 100);
      const aceIds = new Set(Object.values(this.aces || {}));
      const benchAces = (mine.bench || []).filter(p => aceIds.has(p.id));
      this.note = `Q${q} ${s.timeLeft || ''}`;
      const fixed = this.mgr.style?.() === 'fixed';
      const backWindow = (q === 3 && left != null && left <= FIXED_BACK_S) || q >= 4;
      // ---- Q2: rotate the aces out one by one, most tired first
      // props asked (user 2026-11-13): only the starting five get them, so no Q2 rotation and the
      // aces go back on court before halftime (the game sends nothing during halftime)
      if (this.propsWanted && !this.acesBack && q <= 2) {
        if (benchAces.length && now - this.lastSubAt >= SUB_GAP_MS) { if (!(await this._oneAceBack())) this._log('info', 'propsAces', {}, 'Rotation: props asked · the aces are back on court'); return; }
        if (!benchAces.length) this.acesBack = true;
      }
      // ---- from Q3: the timeouts (never in the first half: props are given at halftime)
      if (q >= 3 && myTimeouts > 0 && now - this.lastTimeoutAt >= TIMEOUT_GAP_MS) {
        const pool = [...court, ...benchAces];
        if (pool.length && Math.max(...pool.map(stam)) <= 95) {
          await this._timeout('stamina');
          if (!fixed) await this._planMoves(true);
          else if (backWindow && this._aceMoves().length) { await this._swapInTurn(this._aceMoves(), TIMEOUT_WINDOW_MS); this.acesBack = true; }
          return;
        }
      }
      // ---- the match always ends with the aces
      if (benchAces.length && !this.acesBack && q >= 4 && left != null && (this.lateReturn || left <= ACE_BACK_LATE_S + benchAces.length * LATE_PER_ACE_S)) {
        // once started it goes on until every ace is back (the window shrinks as the bench empties)
        this.lateReturn = true;
        if (now - this.lastSubAt >= SUB_GAP_MS) { await this._oneAceBack(); return; }
      }
      // ---- the user's timetable ('fixed'): out from 2.5 min into Q2, back in the last 5 min of Q3
      if (fixed) {
        if (now - this.lastSubAt >= SUB_GAP_MS) {
          if (backWindow && benchAces.length) { await this._oneAceBack(); return; }
          if (q === 2 && left != null && left <= 720 - FIXED_OUT_AFTER_S && !this.fixedOut && !this.propsWanted) {
            if (!this.plan) {
              const fresh = bench.filter(p => !aceIds.has(p.id));
              this.plan = assignBench(Object.keys(this.aces || {}), fresh, Object.fromEntries(court.map(p => [p.slot, 100 - stam(p)])));
            }
            const todo = this.plan.filter(p => !this.rests[p.slot] && court.some(c => c.slot === p.slot && aceIds.has(c.id)) && bench.some(b => b.id === p.id && !(Number(b.fouls) >= 6)));
            if (todo.length) {
              const next = todo.sort((a, b) => stam(court.find(c => c.slot === a.slot)) - stam(court.find(c => c.slot === b.slot)))[0];
              this.rests[next.slot] = 1; this.acesBack = false;
              await this._swap([{ slot: next.slot, inId: next.id }]);
              return;
            }
            this.fixedOut = true;
          }
        }
        await this._tactics(mine, theirs);
        return;
      }
      // ---- the planner: rest / bring back (props asked: not before halftime)
      if (!this.lateReturn && !(this.propsWanted && q <= 2) && now - this.lastSubAt >= SUB_GAP_MS) {
        if (await this._planMoves(false)) return;
      }
      // ---- tactics
      await this._tactics(mine, theirs);
    } finally { this.busy = false; }
  }

  // every ace slot whose ace and partner can swap now, with rotation-plan's advice, biggest gain first
  _advice() {
    const s = this.state, mine = this._mine();
    const t0 = this._gameSecond();
    if (t0 == null || !mine || !this.aces) return [];
    const court = mine.starters || [], bench = mine.bench || [];
    const aceIds = new Set(Object.values(this.aces));
    if (!this.plan) {
      const fresh = bench.filter(p => !aceIds.has(p.id)).map(p => ({ ...p, position: this.positions.get(p.id) }));
      this.plan = assignBench(Object.keys(this.aces), fresh, {});
    }
    const left = Number(s.timeouts?.[this.userId] ?? 0);
    const from = Math.max(t0, HALF_S);
    const timeouts = [60, 120, 180].slice(0, left).map(x => from + x);
    const acesOut = bench.filter(p => aceIds.has(p.id)).length;
    // back early enough for every ace to return one at a time before the safety net starts
    const lastBack = GAME_S - (ACE_BACK_LATE_S + (acesOut + 1) * LATE_PER_ACE_S) - 60;
    const st = p => Number(p?.stamina ?? 100);
    const beta = this.beta.value;
    const slots = [], used = new Set();
    for (const [slot, aceId] of Object.entries(this.aces)) {
      const partner = this.plan.find(p => p.slot === slot)?.id;
      if (!partner) continue;
      const aceCourt = court.find(p => p.id === aceId && p.slot === slot), aceBench = bench.find(p => p.id === aceId);
      const parCourt = court.find(p => p.id === partner && p.slot === slot), parBench = bench.find(p => p.id === partner);
      let aceOn;
      if (aceCourt && parBench) aceOn = true; else if (aceBench && parCourt) aceOn = false; else continue;
      if (Number((aceOn ? parBench : aceBench).fouls) >= 6) continue;
      // a partner out of his position counts half (the game's own rule)
      const k = positionsOf({ position: this.positions.get(partner) }).includes(slot) ? 1 : 0.5;
      used.add(aceOn ? aceId : partner);
      slots.push({
        slot, aceOn, partner, aceId, restsLeft: MAX_RESTS - (this.rests[slot] || 0), backAt: this.backAt?.[slot],
        a: { off: this._off(aceId), def: this._def(aceId), s: st(aceOn ? aceCourt : aceBench), d: this._drain(aceId) },
        b: { off: this._off(partner) * k, def: this._def(partner) * k, s: st(aceOn ? parBench : parCourt), d: this._drain(partner) }
      });
    }
    if (!slots.length) return [];
    // the five on court now and the flat team bonus (Star Cards, Big3) the game adds on top of them
    const fixed = court.filter(p => !used.has(p.id)).map(p => ({ off: this._off(p.id), def: this._def(p.id), s: st(p) }));
    const sumPart = (key, list) => list.reduce((n, p) => n + p[key] * Math.max(0, 1 - beta * (100 - p.s)), 0);
    const onCourt = [...slots.map(x => (x.aceOn ? x.a : x.b)), ...fixed];
    const theirs = this._theirs();
    const tc = theirs?.starters || [];
    const o = {
      t0, beta, rec: PLAN.rec, lastBack, timeouts, fixed,
      flatOff: Math.max(0, (Number(mine.totalOffense) || 0) - sumPart('off', onCourt)),
      flatDef: Math.max(0, (Number(mine.totalDefense) || 0) - sumPart('def', onCourt)),
      opp: { TO: Number(theirs?.totalOffense) || 1, TD: Number(theirs?.totalDefense) || 1, s: tc.length ? tc.reduce((n, p) => n + st(p), 0) / tc.length : 100 },
      slots
    };
    const out = [];
    this.backAt ||= {};
    for (const a of adviseTeam(o)) {
      const x = slots.find(y => y.slot === a.slot);
      if (a.backAt != null) this.backAt[a.slot] = a.backAt;
      if (a.act) out.push({ slot: a.slot, act: a.act, gain: a.gain, inId: a.act === 'out' ? x.partner : x.aceId });
    }
    return out.sort((x, y) => y.gain - x.gain);
  }

  // the planner's moves: one (outside a timeout) or all of them spread inside a timeout.
  // Until β is known (5 readings, or the account's last match) only 'back' moves.
  async _planMoves(inTimeout) {
    let adv = this._advice();
    if (!this.beta.ready) adv = adv.filter(a => a.act === 'back');
    if (!adv.length) return false;
    const picks = inTimeout ? adv : [adv[0]];
    for (const p of picks) if (p.act === 'out') { this.rests[p.slot] = (this.rests[p.slot] || 0) + 1; this.acesBack = false; }
    const moves = picks.map(p => ({ slot: p.slot, inId: p.inId }));
    if (moves.length > 1) await this._swapInTurn(moves, TIMEOUT_WINDOW_MS); else await this._swap(moves);
    if (!this._aceMoves().length) this.acesBack = true;
    return true;
  }

  // one or more players in: [{slot, inId}] (the player in that slot goes to the bench)
  async _swap(moves, { counted = moves.length } = {}) {
    const mine = this._mine();
    const whole = p => ({ ...(this.full?.get(p.id) || {}), ...p });
    const starters = (mine.starters || []).map(whole); const bench = (mine.bench || []).map(whole);
    // like the game client's swapPlayers: the two swap places in the arrays and the slot moves;
    // benchSlot is left as it is
    for (const m of moves) {
      const si = starters.findIndex(p => p.slot === m.slot);
      const bi = bench.findIndex(p => p.id === m.inId);
      if (si < 0 || bi < 0) continue;
      const out = starters[si], inn = bench[bi];
      if (Number(inn.fouls) >= 6) continue;
      inn.slot = m.slot; out.slot = null;
      starters[si] = inn; bench[bi] = out;
    }
    this._emit('updatePlayers', this.match.match_id, starters, bench, this.userId);
    this.lastSubAt = this.mgr.now();
    this.subs += counted;
    this._log('info', 'sub', { count: counted, quarter: this.state.quarter, time: this.state.timeLeft }, `Rotation: ${counted} substitution(s) · Q${this.state.quarter} ${this.state.timeLeft}`);
  }

  async _timeout(why) {
    this._emit('useTimeout', this.match.match_id, this.userId);
    this.lastTimeoutAt = this.mgr.now();
    this.timeoutsUsed += 1;
    this._log('info', 'timeout', { why, quarter: this.state.quarter, time: this.state.timeLeft }, `Rotation: timeout (${why}) · Q${this.state.quarter} ${this.state.timeLeft}`);
    await this._sleep(400);
  }

  _sleep(ms) { return this.mgr.sleep ? this.mgr.sleep(ms) : new Promise(r => setTimeout(r, ms)); }

  // The moves one at a time over `windowMs`. Every send carries the latest state plus every move so
  // far: if the server's update has not come in yet, the earlier player is not put back by mistake.
  async _swapInTurn(moves, windowMs) {
    const gap = moves.length > 1 ? Math.floor(windowMs / (moves.length - 1)) : 0;
    for (let i = 0; i < moves.length; i++) {
      if (this.ended) return;
      if (i) await this._sleep(gap);
      await this._swap(moves.slice(0, i + 1), { counted: 1 });
    }
  }

  // the aces on the bench and the slot each one goes back to
  _aceMoves() {
    const mine = this._mine();
    return Object.entries(this.aces || {}).filter(([slot, id]) => !(mine.starters || []).some(p => p.slot === slot && p.id === id) && (mine.bench || []).some(p => p.id === id)).map(([slot, id]) => ({ slot, inId: id }));
  }

  // outside a timeout: one ace back (the most rested first); returns how many are still on the bench
  async _oneAceBack() {
    if (!this.aces) return 0;
    const moves = this._aceMoves();
    if (!moves.length) { this.acesBack = true; return 0; }
    const stamina = id => Number((this._mine().bench || []).find(p => p.id === id)?.stamina ?? 0);
    const next = [...moves].sort((a, b) => stamina(b.inId) - stamina(a.inId))[0];
    await this._swap([next]);
    if (moves.length === 1) this.acesBack = true;
    return moves.length - 1;
  }

  // The opponent's tactics come in every matchUpdate (opponentTeam.strategies {offense, defense}),
  // so no browser and no extra request is needed. Against each of them our counter (the strategy
  // whose `beats` has it) at our highest level; then we hold it until the opponent changes that
  // tactic (user 2026-12-03). this.countered[type] = the opponent tactic our `type` already answers.
  async _tactics(mine, theirs) {
    // user 2026-12-23: at the start and every time the opponent changes, both answered at once,
    // whatever the score (before: one type per 6.5 s and nothing 15+ behind / 10+ ahead)
    if (!this.strategies || !theirs) return;
    const now = this.mgr.now();
    const their = theirs.strategies || {};
    const ours = mine.strategies || {};
    this.countered ||= {};
    const tryOne = async (type, list, theirsName) => {
      if (!theirsName || this.countered[type] === theirsName) return false;
      const cur = ours[type]?.name;
      const options = counterOptions(list, theirsName);
      if (!options.length) return false;
      // already on a counter (ours or the game's choice): keep it, no change
      if (options.some(o => o.name === cur)) { this.countered[type] = theirsName; return false; }
      const pick = options[0];
      this._emit('setActiveStrategyLiveStat', { userId: this.userId, matchId: this.match.match_id, strategyType: type, strategy: { ...pick, isActive: true } });
      this.countered[type] = theirsName;
      this.lastStrategyAt = now;
      this.strategyChanges += 1;
      this._log('info', 'strategy', { type, name: pick.name, vs: theirsName }, `Rotation: ${type} tactic → ${pick.name} (beats ${theirsName})`);
      return true;
    };
    await tryOne('defense', this.strategies.defense, their.offense?.name);
    await tryOne('offense', this.strategies.offense, their.defense?.name);
  }

  view() {
    const s = this.state, mine = this._mine(), theirs = this._theirs();
    return { accountId: this.accountId, name: this.name, mode: this.mode, matchId: this.match.match_id, type: this.match.type, quarter: s?.quarter ?? null, timeLeft: s?.timeLeft ?? null, halftime: Boolean(s?.isHalftime), score: mine?.score ?? null, oppScore: theirs?.score ?? null, opponent: theirs?.teamName || null, timeoutsLeft: s?.timeouts?.[this.userId] ?? null, subs: this.subs, timeoutsUsed: this.timeoutsUsed, strategies: this.strategyChanges, acesBack: this.acesBack, note: this.note, off: this.mgr.isOff(this.accountId) };
  }
}

class MatchControl {
  constructor({ store, activity, sessions, onChanged, createSocket, gameHealth = null, allowed = () => true, roleOf = () => 'side', isDummyRole = () => false, now = () => Date.now() }) {
    Object.assign(this, { store, activity, sessions, createSocket, gameHealth, allowed, roleOf, isDummyRole, now });
    this.onChanged = onChanged || (() => {});
    this.controllers = new Map();   // accountId -> Controller
    this.offFor = new Map();        // accountId -> matchId the user switched off
    this.propsFor = new Set();      // accounts whose next / running match gets props
    this.finished = new Set();      // match ids that ended (the game lists them as active a little longer)
    this.unknownTypes = new Set();
    this.timer = null;
    this.scanning = false;
    this.strategyCache = new Map();
    this.betas = new Map();         // accountId -> β learned in its last match (rotation-plan.cjs)
  }

  _accounts() { return (this.store.getAccounts?.() || []).filter(a => !a.signupPending); }
  _account(id) { return this._accounts().find(a => a.id === id) || null; }
  _userId(id) { return this.store.getAccountProfile?.()?.accounts?.[id]?.userId || null; }
  _log(level, code, params, message, accountId = null) {
    this.activity.add({ level, accountId, accountName: accountId ? (this._account(accountId)?.name || '') : '', taskName: 'Rotasyon', code: `rt.${code}`, params, message });
  }
  // settings.rotationModes: { tournament: true, … } (every mode on by default, OTS off by default)
  modes() { const m = this.store.getSettings?.()?.rotationModes || {}; return Object.fromEntries(MODES.map(k => [k, Object.prototype.hasOwnProperty.call(m, k) ? m[k] !== false : !DEFAULT_OFF.has(k)])); }
  // the rotation style for every mode; the last choice stays (settings.rotationStyle)
  style() { const v = this.store.getSettings?.()?.rotationStyle; return STYLES.includes(v) ? v : 'model'; }
  setStyle(style) {
    if (!STYLES.includes(style)) throw new Error('Unknown rotation style.');
    const s = this.store.getSettings?.() || {};
    this.store.saveSettings?.({ ...s, rotationStyle: style });
    this._log('info', 'style', { style }, `Rotation style: ${style}`);
    this.onChanged();
    return this.snapshot();
  }
  setMode(mode, on) {
    if (!MODES.includes(mode)) throw new Error('Unknown mode.');
    const s = this.store.getSettings?.() || {};
    this.store.saveSettings?.({ ...s, rotationModes: { ...(s.rotationModes || {}), [mode]: Boolean(on) } });
    if (!on) for (const c of [...this.controllers.values()]) if (c.mode === mode) c.end('off');
    this.onChanged();
    return this.snapshot();
  }
  // Which accounts a mode rotates, by account role (user 2026-11-25): every role is on except the
  // Dummy role; settings.rotationRoles[mode] = { roleId: true | false } keeps the user's choices.
  roleOn(mode, roleId) {
    const o = this.store.getSettings?.()?.rotationRoles?.[mode] || {};
    return Object.prototype.hasOwnProperty.call(o, roleId) ? Boolean(o[roleId]) : !this.isDummyRole(roleId);
  }
  accountOn(mode, accountId) { return this.roleOn(mode, this.roleOf(accountId)); }
  setRole(mode, roleId, on) {
    if (!MODES.includes(mode)) throw new Error('Unknown mode.');
    const s = this.store.getSettings?.() || {};
    const all = { ...(s.rotationRoles || {}) };
    all[mode] = { ...(all[mode] || {}), [roleId]: Boolean(on) };
    this.store.saveSettings?.({ ...s, rotationRoles: all });
    for (const c of [...this.controllers.values()]) if (c.mode === mode && !this.accountOn(mode, c.accountId)) c.end('off');
    this.onChanged();
    return this.snapshot();
  }

  // the user switches one account off for its current match
  stopAccount(accountId) {
    const c = this.controllers.get(accountId);
    if (c) { this.offFor.set(accountId, c.match.match_id); c.end('off'); this._log('info', 'stopped', {}, 'Rotation stopped for this match', accountId); }
    this.onChanged();
    return this.snapshot();
  }
  // Props on this account's match: the controller keeps the aces on court (see tick)
  forProps(accountId) {
    this.propsFor.add(accountId);
    const c = this.controllers.get(accountId);
    if (c) c.propsWanted = true;
    return true;
  }
  isOff(accountId) { const c = this.controllers.get(accountId); return Boolean(c && this.offFor.get(accountId) === c.match.match_id); }
  _drop(accountId, c) { if (this.controllers.get(accountId) === c) this.controllers.delete(accountId); this.onChanged(); }

  async _strategies(userId) {
    const hit = this.strategyCache.get(userId);
    if (hit && this.now() - hit.at < 10 * 60 * 1000) return hit.data;
    const gs = await GameSocket.open({ createSocket: this.createSocket });
    try {
      const r = await gs.call('getUserStrategies', { userId }, 'userStrategies', { timeoutMs: 10000 });
      const data = { offense: r?.offense || [], defense: r?.defense || [] };
      this.strategyCache.set(userId, { at: this.now(), data });
      return data;
    } finally { gs.close(); }
  }

  snapshot() {
    // per mode the role ids that rotate (the page lists the roles from the account role list)
    const roleIds = [...new Set(['main', 'main2', 'side', ...(this.store.getSettings?.()?.accountRoleDefs || []).map(d => d.id)])];
    const roles = Object.fromEntries(MODES.map(m => [m, roleIds.filter(r => this.roleOn(m, r))]));
    return { style: this.style(), modes: this.modes(), roles, live: [...this.controllers.values()].map(c => c.view()), unknownTypes: [...this.unknownTypes] };
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.scan().catch(() => {}), SCAN_MS);
    this.timer.unref?.();
  }
  stop() { clearInterval(this.timer); this.timer = null; for (const c of [...this.controllers.values()]) c.end('stop'); }

  // every account's running match (anonymous); a match of an enabled mode gets a controller
  async scan() {
    if (this.scanning || this.gameHealth?.isDown?.()) return;
    const modes = this.modes();
    if (!Object.values(modes).some(Boolean)) return;
    this.scanning = true;
    let sim = null;
    try {
      sim = await GameSocket.open({ createSocket: this.createSocket, path: '/simulation-socket/' });
      const ids = this._accounts().map(a => a.id).filter(id => this._userId(id));
      await eachAtOnce(ids, async id => {
        const userId = this._userId(id);
        const m = (await sim.ack('getUserActiveMatch', { userId }, { timeoutMs: 8000 }).catch(() => null))?.match || null;
        const cur = this.controllers.get(id);
        if (!m || m.status !== 'started') { if (cur && !cur.ended) cur.end('ended'); return; }
        if (cur && cur.match.match_id === m.match_id) return;
        if (this.finished.has(m.match_id)) return;
        if (this.finished.size > 500) this.finished.clear();
        if (cur) cur.end('ended');
        const mode = MODE_OF_TYPE[m.type];
        if (!mode) { if (m.type !== 'PK' && m.type !== 'FM' && m.type !== 'GROUP' && !this.unknownTypes.has(m.type)) { this.unknownTypes.add(m.type); this._log('info', 'unknownType', { type: m.type }, `Match type ${m.type} is not covered by rotation`, id); } return; }
        if (!modes[mode] || !this.accountOn(mode, id) || !this.allowed(id, mode) || this.offFor.get(id) === m.match_id) return;
        const c = new Controller(this, { accountId: id, name: this._account(id)?.name || id, userId, match: m, mode });
        if (this.propsFor.delete(id)) c.propsWanted = true;
        this.controllers.set(id, c);
        c.attach().catch(error => { this._log('warning', 'attachFailed', { error: error.message }, `Rotation could not join the match: ${error.message}`, id); c.end('fail'); });
      });
    } finally {
      try { sim?.close(); } catch {}
      this.scanning = false;
      this.onChanged();
    }
  }
}

module.exports = { MatchControl, Controller, assignBench, fit, secondsOf, counterOptions, MODE_OF_TYPE, MODES, DEFAULT_OFF };
