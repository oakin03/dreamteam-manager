// One Activity line per run instead of one line per item (user 2026-12-03: "alış, listeleme, karta
// çevirme tek tek yazılıyor; toplu yaz"). A service keeps writing its per-item entries (they are only
// counted: TALLY_ONLY in activity.cjs) and also feeds them into a RunSummary, which writes ONE line:
//   "12 players bought · 11 listed · 10 converted to cards · 2 failed (Reason: not enough TK) [A, B]"
// Continuous services (Scout Avcısı, Market watcher, Auto Buy) write at most one line per `everyMs`
// (30 min) with what piled up in between, plus a final one on stop.
// The page shows the line in its language from code `run.summary` + params {items, failN, reasons, names}.

const LABELS_EN = {
  bought: '{n} bought', signed: '{n} signed', listed: '{n} listed', converted: '{n} converted to cards',
  toSide: '{n} sent to a side account', fired: '{n} fired', refreshed: '{n} Scout refreshes', itemUsed: '{n} callback items used', secret: '{n} of them secret',
  befriended: '{n} friend pairs made', unfriended: '{n} friendships removed again', waiting: '{n} waiting for a window', relisted: '{n} relisted', claimed: '{n} sales claimed',
  replaced: '{n} injured replaced', injuredFired: '{n} injured fired', friendsAdded: '{n} friends added',
  joined: '{n} rooms joined', picked: '{n} players picked', carded: '{n} made into cards', toMain: '{n} sent to Main',
  synthesized: '{n} synthesized', rooms: '{n} rooms done', pooled: '{n} pools filled',
  opened: '{n} accounts opened', traded: '{n} traded', callbacks: '{n} Scout callbacks', turns: '{n} account turns',
  tempFriends: '{n} temporary friendships', cardsMade: '{n} cards made', shuffled: '{n} skill shuffles', learned: '{n} skills learned',
  rounds: '{n} rounds', cheers: '{n} cheers sent', cardsOpened: '{n} cards opened', itemsUsed: '{n} items used', toSpender: '{n} sent to a spender',
  retried: '{n} signings tried again (connection)', recovered: '{n} signed although the answer was lost',
  parked: '{n} own copies parked', restored: '{n} restored', fillerTaken: '{n} fillers taken', healedLineups: '{n} lineups cleared of injured',
  injBlocked: '{n} accounts blocked by injuries', kicked: '{n} sessions taken over', tourWon: '{n} tournament matches won', tourLost: '{n} tournament matches lost',
  stoneShort: '{n} jobs went on until the stones ran out', towerGivenUp: '{n} towers given up after losses in a row',
  arenaStopped: '{n} accounts stopped after losses in a row', cfTurnFailed: '{n} account turns failed (tried again)',
  healed: '{n} healed with Anesthesia', swapped: '{n} injured swapped out', restoredLineup: '{n} back in the lineup', injuredListed: '{n} injured listed'
};

// Per-item entries of the other services. Every code here is only COUNTED (Activity does not list it; the Daily
// Summary / .tally.json still count it) and also feeds one summary line per taskName: written when a run ends
// (code ending in done / stopped / finished) and at most every 30 minutes otherwise. A value is a key of
// LABELS_EN, true (counted only, no summary part) or { fail: params => reason, who: params => name }.
const err = p => p.error || p.message || 'refused';
const failP = { fail: err, who: p => p.player || p.name };
const FAIL = { fail: err };
const BATCH_MAP = {
  // Auto Trade
  'at2.opened': 'opened', 'at2.signed': 'signed', 'at2.friendSigned': 'signed', 'at2.spenderSigned': 'signed', 'at2.secretSigned': 'signed',
  'at2.converted': 'converted', 'at2.traded': 'traded', 'at2.spenderTraded': 'traded', 'at2.listed': 'listed', 'at2.fired': 'fired', 'at2.firedNoDisc': 'fired',
  'at2.callback': 'callbacks', 'at2.sideTurn': 'turns', 'at2.tempFriend': 'tempFriends', 'at2.toSpender': 'toSpender', 'at2.leftForSpender': true,
  'at2.signFailed': failP, 'at2.listFailed': failP, 'at2.fireFailed': failP, 'at2.tempFriendFailed': failP, 'at2.spenderTradeFailed': failP,
  'at2.settleFailed': failP, 'at2.tradeFailed': failP, 'apk.claimFailed': failP, 'at2.callbackItemFailed': FAIL, 'at2.secretFired': true, 'at2.baseSellable': true,
  'fn.added': 'friendsAdded', 'fn.progress': true,
  // Kart Fabrikası, TK / APK transfer, skills, Cheer, bag
  'cf.signed': 'signed', 'cf.traded': 'traded', 'cf.made': 'cardsMade', 'cf.callback': 'callbacks', 'cf.befriended': 'befriended',
  'tk.round': 'rounds', 'sk.shuffled': 'shuffled', 'sk.learned': 'learned', 'sk.autoDone': true,
  'ch.sent': 'cheers', 'ch.refused': failP, 'bg.cardOpened': 'cardsOpened', 'bg.used': 'itemsUsed',
  // Draft / Auto Draft
  'df.joined': 'joined', 'df.started': true, 'df.picked': 'picked', 'df.listed': 'listed', 'df.carded': 'carded', 'df.toMain': 'toMain', 'df.fired': 'fired', 'df.toSpender': 'toSpender',
  'df.joinFailed': FAIL, 'df.pickFailed': failP, 'df.listFailed': failP, 'df.fireFailed': failP, 'df.cardFailed': FAIL,
  'ad.joined': 'joined', 'ad.pool': 'pooled', 'ad.roomDone': 'rooms', 'ad.joinFailed': FAIL, 'ad.pickFailed': FAIL, 'ad.handRetry': FAIL, 'ad.noPick': true,
  // Sakatlık (injury guard) and the already-owned helper
  'inj.blocked': 'injBlocked', 'inj.cleared': 'healedLineups', 'inj.replaced': 'replaced', 'inj.injuredFired': 'injuredFired', 'inj.befriended': 'befriended', 'inj.unfriended': 'unfriended', 'inj.unfriendFailed': FAIL,
  'inj.healed': 'healed', 'inj.swapped': 'swapped', 'inj.restored': 'restoredLineup', 'inj.slotFilled': 'swapped', 'inj.injuredListed': 'injuredListed', 'inj.injuredParked': 'injuredListed',
  'inj.needsHelp': { fail: () => 'no healthy bench player', who: () => '' }, 'inj.replaceFailed': FAIL, 'inj.swapFailed': FAIL, 'inj.leaveFailed': failP,
  'inj.healFailed': failP, 'inj.slotFillFailed': FAIL, 'inj.lineupFailed': FAIL, 'inj.slotNoBench': { fail: () => 'no healthy bench player', who: () => '' },
  'inj.friendWindow': true, 'inj.noReplacement': true, 'inj.inMatch': true, 'inj.rosterFull': true, 'inj.viewOpened': true,
  'os.parked': 'parked', 'os.restored': 'restored', 'os.fillerTaken': 'fillerTaken', 'os.fillerFired': true,
  // Synthesis, Trading Hall steps, tournament live, game sessions
  'sy.ok': 'synthesized', 'sy.fail': { fail: p => p.message || 'failed', who: () => '' }, 'sy.wait': true, 'sy.maxedNoTeam': true,
  'th.progress': true, 'th.listingsListed': true, 'th.listingsDone': true, 'th.baseListed': true, 'th.baseDone': true, 'th.priceStop': true,
  'tl.won': 'tourWon', 'tl.lost': 'tourLost', 'st.updated': true,
  'gs.kicked': 'kicked', 'gs.kickedByGame': 'kicked',
  // user 2026-12-11: expected stops, one line per run instead of one per account
  'eq.prepareShort': 'stoneShort', 'eq.noStone': 'stoneShort', 'eq.stoneOut': 'stoneShort',
  'tw.towerStopped': 'towerGivenUp', 'sa.stopLimit': 'arenaStopped',
  'mk.relistOwned': failP, 'mk.relistRemoveFailed': failP,
  'cf.turnFailedAgain': 'cfTurnFailed'
};
const FLUSH_RE = /\.\w*(done|stopped|finished|summary)$/i;
const MAX_NAMES = 5;
const MAX_REASON = 90;

const englishText = ({ items = [], failN = 0, reasons = [], names = [] }) => {
  const parts = items.map(i => (LABELS_EN[i.k] || `{n} ${i.k}`).replace('{n}', i.n));
  if (failN) {
    let f = `${failN} failed`;
    if (reasons.length) f += ` (Reason: ${reasons.length === 1 ? reasons[0].r : reasons.map(r => `${r.r} (${r.n})`).join(', ')})`;
    if (names.length) f += ` [${names.join(', ')}]`;
    parts.push(f);
  }
  return parts.join(' · ');
};

class RunSummary {
  // log(level, message, code, params) writes the Activity line; everyMs 0 = only on flush()
  constructor({ log, label = '', everyMs = 0, now = Date.now } = {}) {
    this.log = log;
    this.label = label;
    this.everyMs = everyMs;
    this.now = now;
    this.lastFlushAt = 0;
    this.timer = null;
    this._reset();
  }
  _reset() { this.items = new Map(); this.failN = 0; this.reasons = new Map(); this.names = new Set(); this.nameCount = 0; }
  get empty() { return !this.items.size && !this.failN; }
  add(key, n = 1) {
    if (!n) return this;
    this.items.set(key, (this.items.get(key) || 0) + n);
    this._arm();
    return this;
  }
  fail(reason, who = '', n = 1) {
    const r = String(reason || '?').replace(/\s+/g, ' ').trim().slice(0, MAX_REASON) || '?';
    this.failN += n;
    this.reasons.set(r, (this.reasons.get(r) || 0) + n);
    if (who) { this.names.add(String(who)); }
    this._arm();
    return this;
  }
  // service log hook: map = { code: 'key' | { fail: params => reason, who: params => name } }
  note(map, code, params = {}) {
    const m = map[code];
    if (!m) return;
    if (typeof m === 'string') this.add(m);
    else if (m.fail) this.fail(m.fail(params), m.who ? m.who(params) : '');
    else if (m.add) this.add(m.add, m.n ? m.n(params) : 1);
  }
  _arm() {
    if (!this.everyMs || this.timer) return;
    const wait = Math.max(1000, this.lastFlushAt ? this.lastFlushAt + this.everyMs - this.now() : this.everyMs);
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, wait);
    this.timer.unref?.();
  }
  payload() {
    const items = [...this.items].map(([k, n]) => ({ k, n }));
    const reasons = [...this.reasons].sort((a, b) => b[1] - a[1]).map(([r, n]) => ({ r, n }));
    const names = this.names.size && this.names.size <= MAX_NAMES ? [...this.names] : [];
    return { items, failN: this.failN, reasons, names };
  }
  // writes the line when something was counted; returns whether it did
  flush() {
    clearTimeout(this.timer); this.timer = null;
    if (this.empty) return false;
    const p = this.payload();
    this._reset();
    this.lastFlushAt = this.now();
    this.log(p.failN && !p.items.length ? 'warning' : 'info', englishText(p), 'run.summary', p);
    return true;
  }
}

module.exports = { RunSummary, englishText, LABELS_EN, BATCH_MAP, FLUSH_RE };
