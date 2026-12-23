'use strict';
// Rotation planner (user 2026-12-23: "find the best rotation"; 2026-12-24: "first study A — the real
// scoring — then find a new way"). Measured on live matches:
//   - 2026-12-23 (9 accounts, ~1500 updates): the team's power in the match (totalOffense /
//     totalDefense) falls LINEARLY with each on-court player's stamina: player part = power ×
//     (1 − β × (100 − stamina)), r ≈ −0.99. β ≈ 0.010–0.014 on most accounts; 0.003–0.005 on an
//     account with heavily enhanced equipment. On court a player loses ~2.7 stamina per game minute
//     (ball handlers up to ~4, the others ~1.5); on the bench he gets back ~1 per game minute;
//     halftime +10 for everyone, our timeout +5 for everyone.
//   - 2026-12-24 (90 min recording of every live match, ~90 matches, ~7000 one-minute intervals):
//     the points a side scores per game minute follow the power ratio x = ln(attacker TO / defender
//     TD) (SCORE below), AND stamina costs points beyond the power the game shows: each stamina
//     point the attacking five miss on average takes ~0.8 % of their scoring (40 stamina: −40 %),
//     each point the defending five miss gives the attackers ~0.4 % more. When one side is far
//     stronger (x ≥ 0.5) the effect is about half. So an account whose shown power hardly falls
//     (heavy equipment) still loses its edge when its aces tire: the old power-only model never
//     rested them there.
// The planner therefore scores a lineup by the expected point margin per minute (our scoring minus
// theirs), simulates the rest of the match for each ace slot's possible plans (stay; rest now and
// come back at e; rest a bit later; back now or later) with the other slots as they are, and says
// what to do now. The aces always end the match.
const GAME_S = 2880;          // 4 × 12 game minutes
const HALF_S = 1440;
const STEP_S = 30;            // simulation step (game seconds)
const CAND_S = 60;            // candidate return times every 60 game seconds
const LATER_S = 60;           // "rest a bit later" = one minute later
const DEF = { beta: 0.011, drain: 0.046, rec: 0.016 };   // per game second: 2.7 / min on court, ~1 / min on the bench
const BETA_MIN = 0.001, BETA_MAX = 0.025;
// points per game minute against the power ratio x (fresh players; monotone fit of the recording)
const SCORE = [[-0.6, 0.35], [-0.3, 0.6], [-0.1, 0.9], [0.05, 0.95], [0.15, 1.45], [0.25, 1.67], [0.35, 1.84], [0.45, 1.95], [0.7, 2.12], [1.0, 2.2], [1.5, 2.3]];
const FIT = { H: 70, kA: 0.01, kD: 0.004, xF: 0.5, fade: 0.5 };   // the data fit 70–90 almost alike; 70 keeps the aces on court longer
const MIN_GAIN = 0.25;        // expected points over the rest of the match a substitution must bring
const LATER_EPS = 0.1;        // resting now must beat resting a minute later by this much
// an ace rests only once he is tired: above 80 the recording showed (almost) no loss of scoring
const REST_MAX = 80;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
function score(x) {
  if (!Number.isFinite(x)) return x > 0 ? SCORE.at(-1)[1] : SCORE[0][1];
  if (x <= SCORE[0][0]) return SCORE[0][1];
  for (let i = 1; i < SCORE.length; i++) {
    const [x1, y1] = SCORE[i], [x0, y0] = SCORE[i - 1];
    if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return SCORE.at(-1)[1];
}
// one side's points per minute: power ratio, its own tiredness, the defenders' tiredness
function sideRate(x, sAtt, sDef, f = FIT) {
  const k = x >= f.xF ? f.kA * f.fade : f.kA;
  return score(x) * Math.max(0.05, 1 - k * Math.max(0, f.H - sAtt)) * (1 + f.kD * Math.max(0, f.H - sDef));
}
const part = (p, s, beta) => p * Math.max(0, 1 - beta * (100 - s));
// our expected margin per game minute with these five on court ([{off, def, s}])
function margin(court, o) {
  let to = o.flatOff || 0, td = o.flatDef || 0, ss = 0;
  for (const p of court) { to += part(p.off, p.s, o.beta); td += part(p.def, p.s, o.beta); ss += p.s; }
  const s = court.length ? ss / court.length : 100;
  const opp = o.opp;
  return sideRate(Math.log(Math.max(1, to) / Math.max(1, opp.TD)), s, opp.s) - sideRate(Math.log(Math.max(1, opp.TO) / Math.max(1, td)), opp.s, s);
}

// The expected margin (points) from t0 to the end. plans[i] = [outAt, backAt): ace i is on the bench
// in that window, his partner on court.
function simTeam(o, plans) {
  const st = o.slots.map(x => ({ sa: x.a.s, sb: x.b.s }));
  const tos = o.timeouts || [];
  let v = 0;
  for (let t = o.t0; t < GAME_S; t += STEP_S) {
    const dt = Math.min(STEP_S, GAME_S - t);
    const court = [];
    o.slots.forEach((x, i) => {
      const [outAt, backAt] = plans[i];
      const benchOn = t >= outAt && t < backAt;
      const p = benchOn ? x.b : x.a, s = benchOn ? st[i].sb : st[i].sa;
      court.push({ off: p.off, def: p.def, s });
      if (benchOn) { st[i].sb = Math.max(1, st[i].sb - x.b.d * dt); st[i].sa = Math.min(100, st[i].sa + o.rec * dt); }
      else { st[i].sa = Math.max(1, st[i].sa - x.a.d * dt); st[i].sb = Math.min(100, st[i].sb + o.rec * dt); }
    });
    for (const x of o.fixed || []) court.push(x);   // court players outside the ace slots
    v += margin(court, o) * dt / 60;
    const t2 = t + dt;
    const add = (t < HALF_S && t2 >= HALF_S ? 10 : 0) + 5 * tos.filter(x => x >= t && x < t2).length;
    if (add) for (const s of st) { s.sa = Math.min(100, s.sa + add); s.sb = Math.min(100, s.sb + add); }
  }
  return v;
}

// every slot's plan as it stands: an ace on court stays, an ace on the bench comes back at his
// planned time (or lastBack)
function basePlans(o, lastBack) {
  return o.slots.map(x => (x.aceOn ? [Infinity, Infinity] : [-Infinity, Math.min(x.backAt ?? lastBack, lastBack)]));
}
// the best return time; among returns within LATER_EPS of the best the earliest (the user: the bench
// should be on court as little as possible)
function bestBack(o, plans, i, outAt, lastBack) {
  const all = [];
  for (let e = Math.max(outAt, o.t0) + CAND_S; e <= lastBack; e += CAND_S) {
    const p = plans.slice(); p[i] = [outAt, e];
    all.push({ v: simTeam(o, p), e });
  }
  if (!all.length) return { v: -Infinity, e: null };
  const top = Math.max(...all.map(x => x.v));
  return all.find(x => x.v >= top - LATER_EPS);
}

// Advice for every ace slot at game second t0.
// o: { t0, beta, flatOff, flatDef, opp {TO, TD, s}, rec, timeouts, lastBack, fixed[{off, def, s}],
//      slots[{ slot, aceOn, restsLeft, backAt?, a {off, def, s, d}, b {off, def, s, d} }] }
// returns [{ slot, act: 'out' | 'back' | null, gain, backAt? }]
function adviseTeam(o) {
  const lastBack = Math.min(o.lastBack ?? GAME_S - 300, GAME_S);
  const plans = basePlans(o, lastBack);
  const base = simTeam(o, plans);
  return o.slots.map((x, i) => {
    if (x.aceOn) {
      if (!(x.restsLeft > 0) || x.a.s > REST_MAX || !(x.b.off + x.b.def > 0) || o.t0 + CAND_S > lastBack) return { slot: x.slot, act: null, gain: 0 };
      const now = bestBack(o, plans, i, o.t0, lastBack);
      if (!(now.v > base + MIN_GAIN)) return { slot: x.slot, act: null, gain: 0 };
      // resting one minute later would be better: wait (the ace is still worth more on court now)
      const later = o.t0 + LATER_S + CAND_S <= lastBack ? bestBack(o, plans, i, o.t0 + LATER_S, lastBack) : { v: -Infinity };
      // on a near tie the ace stays on court (the gain is the model's, the bench player on court is sure)
      if (later.v >= now.v - LATER_EPS) return { slot: x.slot, act: null, gain: 0 };
      return { slot: x.slot, act: 'out', gain: now.v - base, backAt: now.e };
    }
    if (o.t0 >= lastBack) return { slot: x.slot, act: 'back', gain: Infinity };
    const p = plans.slice(); p[i] = [-Infinity, o.t0];
    const backNow = simTeam(o, p);
    const later = bestBack(o, plans, i, -Infinity, lastBack);
    if (backNow >= later.v) return { slot: x.slot, act: 'back', gain: backNow - later.v + 0.01 };
    return { slot: x.slot, act: null, gain: 0, backAt: later.e };
  });
}

// β from the game's own numbers: between two updates with the same five on court and the same
// tactics, Δ(team totalOffense + totalDefense) ≈ β × Σ power_i × Δstamina_i.
class BetaLearner {
  // start: the β learned in this account's last match (known = no need to wait for 5 samples)
  constructor(start = DEF.beta, known = false) { this.sxy = 0; this.sxx = 0; this.n = 0; this.start = start; this.known = known; this.prev = null; }
  add({ key, total, players }) {
    // players: [{ id, power, stamina }] on court
    const cur = { key, total, st: new Map(players.map(p => [p.id, p])) };
    const prev = this.prev; this.prev = cur;
    if (!prev || prev.key !== key || !(total > 0) || !(prev.total > 0)) return;
    let x = 0;
    for (const p of players) { const q = prev.st.get(p.id); if (!q) return; x += p.power * (p.stamina - q.stamina); }
    const y = total - prev.total;
    if (Math.abs(x) < 200 || x > 0) return;            // only falls (a timeout's +5 changes more than stamina)
    this.sxy += x * y; this.sxx += x * x; this.n += 1;
  }
  get ready() { return this.n >= 5 || this.known; }
  get value() { return this.n >= 5 ? clamp(this.sxy / this.sxx, BETA_MIN, BETA_MAX) : this.start; }
}

module.exports = { simTeam, adviseTeam, margin, sideRate, score, BetaLearner, DEF, FIT, GAME_S, HALF_S, MIN_GAIN };
