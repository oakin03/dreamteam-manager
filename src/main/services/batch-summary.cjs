// One Activity line per run / wave of accounts instead of one line per account (user 2026-12-03:
// "Daily Reward ödülleri toplandı 5/6 · 1140 başarılı, 5 başarısız · Sebep: …"). A service calls
// ok(name) / fail(name, reason) for every account; the line is written when nothing new came for
// `idleMs` (a wave is over) or `maxMs` after the first result (a long run: at most one line per
// 15 minutes), and on flush() (service stop). An account counts once: a failure wins over a success.
// Codes: `<base>.sumOk` / `<base>.sumFail`, params { ok, fail, names, reason, tier? }; the page shows
// them in its language (default base 'bt': generic "N başarılı, M başarısız · Sebep: X").
const MAX_NAMES = 5;
const MAX_REASON = 90;
const MAX_REASONS = 4;

const clean = (reason, normalize) => {
  let r = String(reason || '?').replace(/\s+/g, ' ').trim();
  if (normalize) r = normalize(r);
  return r.slice(0, MAX_REASON) || '?';
};

class BatchSummary {
  // log(level, message, code, params) writes the Activity line; prefixEn: English lead-in ("Daily Reward collected {tier}/6 · ")
  // failOnly: the service counts only failures (its own run summary tells the successes): "M failed · Reason: …"
  // normalize(reason) strips names / numbers so equal reasons group
  constructor({ log, base = 'bt', prefixEn = '', idleMs = 45000, maxMs = 15 * 60000, failOnly = false, normalize = null } = {}) {
    this.log = log;
    this.failOnly = failOnly;
    this.normalize = normalize;
    this.base = base;
    this.prefixEn = prefixEn;
    this.idleMs = idleMs;
    this.maxMs = maxMs;
    this.idleTimer = null;
    this.maxTimer = null;
    this._reset();
  }
  _reset() { this.oks = new Set(); this.fails = new Map(); this.seq = 0; this.tier = null; }
  get empty() { return !this.oks.size && !this.fails.size; }
  ok(name = '', extra = null) {
    const key = name || `#${++this.seq}`;
    if (!this.fails.has(key)) this.oks.add(key);
    if (extra?.tier != null) this.tier = Math.max(this.tier || 0, Number(extra.tier) || 0) || this.tier;
    this._arm();
    return this;
  }
  fail(name = '', reason = '') {
    const key = name || `#${++this.seq}`;
    this.oks.delete(key);
    if (!this.fails.has(key)) this.fails.set(key, { name, reason: clean(reason, this.normalize) });
    this._arm();
    return this;
  }
  _arm() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.flush(), this.idleMs);
    this.idleTimer.unref?.();
    if (!this.maxTimer) { this.maxTimer = setTimeout(() => this.flush(), this.maxMs); this.maxTimer.unref?.(); }
  }
  // { ok, fail, names: ' (A, B)' | '', reason: 'X' | 'A (3), B (2)', tier }
  payload() {
    const reasons = new Map();
    const names = [];
    for (const f of this.fails.values()) { reasons.set(f.reason, (reasons.get(f.reason) || 0) + 1); if (f.name) names.push(f.name); }
    const sorted = [...reasons].sort((a, b) => b[1] - a[1]);
    let reason = sorted.length === 1 ? sorted[0][0] : sorted.slice(0, MAX_REASONS).map(([r, n]) => `${r} (${n})`).join(', ');
    if (sorted.length > MAX_REASONS) reason += ` +${sorted.length - MAX_REASONS}`;
    const p = {
      ok: this.oks.size, fail: this.fails.size,
      names: this.fails.size && this.fails.size <= MAX_NAMES && names.length === this.fails.size ? ` (${names.join(', ')})` : '',
      reason: this.fails.size ? reason : ''
    };
    if (this.tier != null) p.tier = this.tier;
    return p;
  }
  englishText(p) {
    const lead = p.tier != null ? this.prefixEn.replace('{tier}', p.tier) : '';
    if (this.failOnly && !p.ok) return `${p.fail} failed${p.names} · Reason: ${p.reason}`;
    return p.fail
      ? `${lead}${p.ok} succeeded, ${p.fail} failed${p.names} · Reason: ${p.reason}`
      : `${lead}${p.ok} succeeded`;
  }
  // writes the line when something was counted; returns whether it did
  flush() {
    clearTimeout(this.idleTimer); this.idleTimer = null;
    clearTimeout(this.maxTimer); this.maxTimer = null;
    if (this.empty) return false;
    const p = this.payload();
    this._reset();
    // without a tier (only failures) the generic 'bt' texts are used
    const base = this.prefixEn && p.tier == null ? 'bt' : this.base;
    const code = this.failOnly && !p.ok ? 'bt.failOnly' : `${base}.${p.fail ? 'sumFail' : 'sumOk'}`;
    this.log(p.fail ? (p.ok ? 'warning' : 'error') : 'success', this.englishText(p), code, p);
    return true;
  }
}

// helper for services: new BatchSummary writing through the Activity service under `taskName`
// (registered in activity.serviceBatches: flushBatches() writes the pending ones at shutdown)
const batchFor = (activity, taskName, opts = {}) => {
  const batch = new BatchSummary({
    ...opts,
    log: (level, message, code, params) => activity.add({ level, taskName, code, params, message })
  });
  (activity.serviceBatches ||= new Set()).add(batch);
  return batch;
};

// groups equal reasons: no player names / numbers ("injured starter Josh Hart · heal on…" → "injured starter")
const normalizeReason = r => String(r || '')
  .replace(/^Quick Play (was not started|stopped): /i, '')
  .replace(/injured starters? [^·]*/i, 'injured starter ')
  .replace(/twice: [^.]*\./i, 'twice.')
  .replace(/positions: [^.]*\./i, 'positions.')
  .replace(/\d[\d,]*/g, '#')
  .replace(/\s+/g, ' ').trim();

module.exports = { BatchSummary, batchFor, normalizeReason };
