const crypto = require('crypto');
const { RunSummary, BATCH_MAP, FLUSH_RE } = require('./run-summary.cjs');
const fs = require('fs');
const path = require('path');

// The page keeps the latest entries (settings.maxActivityEntries, 500); every entry is
// also appended to a daily archive file logs/YYYY-MM-DD.jsonl (Turkey date) so older
// days can be read back, searched and exported. Archives older than KEEP_DAYS are removed.
const KEEP_DAYS = 30;
// Routine step entries that piled up to 450 000 lines / 147 MB a day with 1141 accounts (user
// 2026-11-27: "gereksiz kayıtları azaltalım"): they are only counted (the Daily Summary reads the
// counts from logs/YYYY-MM-DD.tally.json), never listed or archived.
const TALLY_ONLY = new Set([
  'qp.own',                                             // Quick Play paired with one of our accounts
  'qp.noOpponent', 'qp.countDone', 'qp.ipLimit',        // Quick Play: no opponent in 30 s (match closed), daily count played, IP PK limit full
  'eq.enhanced', 'eq.enhanceFailed',                    // every enhance step (eq.enhanceDone stays)
  'rt.timeout', 'rt.strategy', 'rt.sub', 'rt.attached', // rotation details (rt.done stays)
  'gu.queued', 'gu.matchStarted',                       // Go-up steps (gu.matchDone stays)
  'st.levelUp', 'mk.scanned', 'sy.ok',                  // per-account routine successes
  // user 2026-12-02: "test aşaması bitti, aktivite loglarını minimalize et" — every per-match /
  // per-item step; the runs' own summaries, the warnings that matter and every error stay
  'qp.started',                                         // Quick Play matches
  'pair.partnerTaken', 'lm.moved', 'lm.carded', 'pvp.matchStarted', 'pvp.matchDone', 'pvp.waitMatch', 'pvp.findFailed', 'pvp.resultDone', 'pvp.resultCut',
  'tw.matchStarted', 'tw.won', 'tw.lost', 'tw.waitMatch', 'tw.stopped', 'tw.result', 'tw.accountDone',
  'gu.matchDone', 'gu.waitMatch', 'gu.noReply', 'gu.resultDone', 'gu.resultCut', 'gu.findFailed',
  'bo.matchStarted', 'bo.matchWon', 'bo.matchLost', 'bo.waitMatch',
  'ea.matchStarted', 'ea.matchWon', 'ea.matchLost', 'ea.waitMatch',
  'pf.matchStarted', 'pf.matchWon', 'pf.matchLost',
  'sa.matchStarted', 'sa.matchWon', 'sa.matchLost', 'sa.waitMatch',
  'rt.done', 'dw.claimed', 'dw.completed', 'qz.done', 'ds.spun', 'mk.relisted', 'mk.claimed',
  // user 2026-12-03: "Autoplayde her hesap için tek tek aktivite kaydı oluşmasın" (warnings too;
  // errors are never counted-only)
  'dr.donateNoAlliance', 'dr.donateNoFunds', 'dr.donateNewMember', 'dr.donated', 'dr.fmNotStarted', 'dr.fmRaced',
  'dr.fmJoinFailed', 'dr.partial', 'dr.friendlyFailed', 'dr.groupFailed', 'inj.blocked', 'inj.needsHelp',
  'dr.signIn', 'dr.signIn600', 'dr.signInAlready', 'dr.signIn600Already', 'dr.tasksAlready', 'dr.tasksStarted', 'dr.start', 'dr.done',
  'dr.fmCreated', 'dr.fmJoined', 'dr.fmDone', 'dr.gmCreated', 'dr.gmJoined', 'dr.gmFind', 'dr.gmMatched', 'dr.gmLeft', 'dr.gmDone', 'dr.rewardsClaimed',
  'at2.opened', 'at2.signed', 'at2.friendSigned', 'at2.spenderSigned', 'at2.secretSigned', 'at2.converted', 'at2.traded', 'at2.callback', 'at2.sideTurn', 'at2.leftForSpender', 'at2.listed', 'fn.added', 'fn.progress',
  'sh.queued', 'sh.waitDropped', 'inj.friendWindow',
  'sc.stopped', 'sc.restarted', 'ml.claimed', 'bp.claimed', 'b3.started', 'b3.bonus', 'eq.crafted', 'eq.eventReward',
  'tl.autoResumed', 'tn.waitLookOn', 'tn.waitBlank', 'tn.accountDone',
  'of.tacticOffNext', 'of.tacticDefNext', 'of.tacticOffCoach', 'of.tacticDefCoach', 'of.tacticOffFirst', 'of.tacticDefFirst'   // per-account tactic swaps (of.tacticsDone stays)
]);
// an Auto Play pause / restart around another service, on every account (…pausedTask, …resumedTask,
// …servicePaused, …serviceResumed): counted only
const TALLY_SUFFIX = /\.(pausedTask|resumedTask|servicePaused|serviceResumed)$/;
// user 2026-12-03: the Daily routine's per-account lines (dr.*; its errors are counted by the service
// itself and summarized in its round line) and other per-account steps: counted only
const TALLY_PREFIX = code => code.startsWith('dr.');
for (const code of ['dw.refused', 'dw.busy', 'dw.failed', 'gu.cancelled', 'tn.registered', 'inj.viewOpened', 'st.updated', 'ac.ok', 'b3.rebuilt', 'qz.already', 'qz.answerFailed', 'qz.relearned', 'qz.claimFailed', 'ots.queued', 'ots.duelStarted', 'ots.duelEnded', 'ots.joinErrorAgain', 'cf.makeRetry', 'b3.busy', 'gt.accountDone']) TALLY_ONLY.add(code);
// user 2026-12-11: Trading Hall bulk buy wrote one line per player bought / made into a card, Market one
// line per account claimed: counted only; the run's own summary line (by.bulkDone, run.summary) stays
for (const code of ['by.bought', 'by.converted', 'by.listed', 'by.parked', 'by.fired', 'mk.claimDone']) TALLY_ONLY.add(code);
// per-account failures that a service reports as an error / warning line: counted, and summarized in ONE
// line per wave per service ("77 failed (A, B) · Reason: …", batch-summary.cjs). code -> params key of the reason
const FAIL_BATCH = {
  'pvp.failed': 'error', 'tw.failed': 'error', 'gu.failed': 'error', 'b3.failed': 'error', 'of.autoFailed': 'error',
  'qz.failed': 'error', 'ac.failed': 'error', 'ac.unexpected': 'error', 'pvp.inactive': 'error', 'tw.salaryCap': 'error',
  'bo.failed': 'error', 'ea.failed': 'error', 'pf.failed': 'error'
};
// a refused match start that is tried again (2026-12-04: 16 Elite Ascent "failed" lines for accounts that
// all played on): counted only; an account that really stops writes its *.failed line
for (const code of ['bo.startFailed', 'ea.startFailed', 'pf.startFailed']) TALLY_ONLY.add(code);
const { batchFor, normalizeReason } = require('./batch-summary.cjs');
const TALLY_FLUSH_MS = 10000;
let summaryFns = null; // daily-summary.cjs requires this file: loaded on first use
const BATCH_EVERY_MS = 30 * 60 * 1000;
// one formatter (a new Intl.DateTimeFormat per call showed up in the main-thread profile, 2026-12-03)
const TR_DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' });
const trDay = (ms = Date.now()) => TR_DAY_FMT.format(new Date(ms));

class ActivityService {
  constructor(store, onChanged, { logDir = null } = {}) {
    this.store = store;
    this.onChanged = onChanged;
    this.logDir = logDir;
    this.buffer = [];
    this.tallies = new Map(); // day -> { codes: { code: { n, acc: { name: n } } } } not yet written
    this.tallyTimer = null;
    this.flushTimer = null;
    if (logDir) { try { fs.mkdirSync(logDir, { recursive: true }); this._prune(); } catch {} }
  }

  list() {
    return this.store.getActivity();
  }

  // `code` + `params` let the page show the entry in the selected language;
  // `message` stays as the English fallback.
  add({ level = 'info', accountId = null, accountName = '', taskId = null, taskName = '', message, alertType = null, code = null, params = null, alertOnly = false }) {
    if (code && FAIL_BATCH[code]) {
      this.tally(code, accountName, params);
      this.failBatches ||= new Map();
      if (!this.failBatches.has(taskName)) this.failBatches.set(taskName, batchFor(this, taskName, { failOnly: true, normalize: normalizeReason }));
      this.failBatches.get(taskName).fail(accountName, params?.[FAIL_BATCH[code]] ?? message);
      return;
    }
    // user 2026-12-03: one summary line per run instead of one line per item. Codes of BATCH_MAP are only counted
    // and feed a per-service summary (written when a run ends, at most every 30 min otherwise).
    if (code && FLUSH_RE.test(code) && this.batches?.has(taskName)) this.batches.get(taskName).flush();
    if (code && (TALLY_ONLY.has(code) || BATCH_MAP[code] || TALLY_SUFFIX.test(code) || TALLY_PREFIX(code)) && level !== 'error') {
      this.tally(code, accountName, params);
      if (BATCH_MAP[code] && BATCH_MAP[code] !== true) this._batch(taskName || code.split('.')[0]).note(BATCH_MAP, code, params || {});
      return;
    }
    const settings = this.store.getSettings();
    const max = Number(settings.maxActivityEntries || 500);
    const items = this.store.getActivity();
    const entry = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      level,
      accountId,
      accountName,
      taskId,
      taskName,
      message: String(message),
      alertType: alertType || null,
      ...(code ? { code, params: params || {} } : {}),
      ...(alertOnly ? { alertOnly: true } : {})
    };
    items.unshift(entry);
    this.store.saveActivity(items.slice(0, max));
    if (!alertOnly) this._archive(entry); // an alert-only entry just opens the page's alert window
    this.onChanged?.();
  }

  _batch(taskName) {
    this.batches ||= new Map();
    if (!this.batches.has(taskName)) this.batches.set(taskName, new RunSummary({ everyMs: BATCH_EVERY_MS, log: (level, message, code, params) => this.add({ level, taskName, code, params, message }) }));
    return this.batches.get(taskName);
  }

  // writes the pending summaries now (app shutdown)
  flushBatches() {
    for (const b of this.batches?.values() || []) b.flush();
    for (const b of this.failBatches?.values() || []) b.flush();
    for (const b of this.serviceBatches || []) b.flush();
  }

  clear() {
    this.store.saveActivity([]);
    this.onChanged?.();
  }

  // Counts one routine entry of the day (no line in the list or the archive).
  tally(code, accountName = '', params = null) {
    if (!this.logDir || this.store.frozen) return;
    const { amountOf, sumsOf } = (summaryFns ||= require('./daily-summary.cjs')); // loaded once
    const n = amountOf(code, params || {});
    const sums = sumsOf(code, params || {});
    const day = trDay();
    const t = this.tallies.get(day) || { codes: {} };
    const c = (t.codes[code] ||= { n: 0, acc: {} });
    c.n += n;
    for (const [k, v] of Object.entries(sums)) { c.sums ||= {}; c.sums[k] = (c.sums[k] || 0) + v; }
    if (accountName) c.acc[accountName] = (c.acc[accountName] || 0) + n;
    this.tallies.set(day, t);
    if (!this.tallyTimer) { this.tallyTimer = setTimeout(() => this.flushTallies(), TALLY_FLUSH_MS); this.tallyTimer.unref?.(); }
  }

  tallyFile(day) { return path.join(this.logDir, `${day}.tally.json`); }

  flushTallies() {
    clearTimeout(this.tallyTimer);
    this.tallyTimer = null;
    if (!this.logDir || !this.tallies.size) return;
    for (const [day, add] of this.tallies) {
      const file = this.tallyFile(day);
      let cur = { codes: {} };
      try { cur = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
      for (const [code, c] of Object.entries(add.codes)) {
        const into = (cur.codes[code] ||= { n: 0, acc: {} });
        into.n += c.n;
        for (const [k, v] of Object.entries(c.sums || {})) { into.sums ||= {}; into.sums[k] = (into.sums[k] || 0) + v; }
        for (const [name, v] of Object.entries(c.acc)) into.acc[name] = (into.acc[name] || 0) + v;
      }
      try { fs.writeFileSync(file + '.tmp', JSON.stringify(cur)); fs.renameSync(file + '.tmp', file); } catch {}
    }
    this.tallies.clear();
  }

  // ---------- daily archive ----------
  _archive(entry) {
    if (!this.logDir || this.store.frozen) return;
    this.buffer.push(entry);
    if (!this.flushTimer) {
      // the 1-second archive append no longer rewrites the day's tally file (it read, parsed and
      // rewrote ~500 KB every second, 2026-12-03); tallies keep their own 10-second timer
      this.flushTimer = setTimeout(() => this._appendArchive(), 1000);
      this.flushTimer.unref?.();
    }
  }

  flushArchive() {
    this.flushTallies();
    this._appendArchive();
  }

  _appendArchive() {
    clearTimeout(this.flushTimer);
    this.flushTimer = null;
    if (!this.logDir || !this.buffer.length || this.store.frozen) { this.buffer = []; return; }
    const byDay = new Map();
    for (const e of this.buffer) {
      const day = trDay(Date.parse(e.at));
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push(JSON.stringify(e));
    }
    this.buffer = [];
    for (const [day, lines] of byDay) {
      try { fs.appendFileSync(path.join(this.logDir, `${day}.jsonl`), lines.join('\n') + '\n'); } catch {}
    }
  }

  days() {
    if (!this.logDir) return [];
    if (this.buffer.length) this.flushArchive();
    try { return fs.readdirSync(this.logDir).filter(f => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f)).map(f => f.slice(0, 10)).sort().reverse(); } catch { return []; }
  }

  // Entries of one archived day, newest first.
  readDay(day) {
    this.flushArchive();
    if (!this.logDir || !/^\d{4}-\d{2}-\d{2}$/.test(String(day))) return [];
    try {
      return fs.readFileSync(path.join(this.logDir, `${day}.jsonl`), 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse();
    } catch { return []; }
  }

  // Text search over the archive (newest day first), at most `limit` hits.
  search(text, { limit = 300 } = {}) {
    const q = String(text || '').trim().toLocaleLowerCase('tr-TR');
    if (!q) return [];
    const out = [];
    for (const day of this.days()) {
      for (const e of this.readDay(day)) {
        const hay = `${e.accountName} ${e.taskName} ${e.message} ${JSON.stringify(e.params || {})}`.toLocaleLowerCase('tr-TR');
        if (hay.includes(q)) { out.push(e); if (out.length >= limit) return out; }
      }
    }
    return out;
  }

  _prune() { this.prune(KEEP_DAYS); }

  // Remove the daily archives beyond the newest `keepDays` days (the data cleanup passes its own
  // number of days). Returns how many files and bytes went.
  prune(keepDays = KEEP_DAYS) {
    const out = { files: 0, bytes: 0 };
    if (!this.logDir) return out;
    const n = Math.max(1, Math.round(Number(keepDays) || KEEP_DAYS));
    const keep = new Set(this.days().slice(0, n));
    for (const day of this.days()) {
      if (keep.has(day)) continue;
      const file = path.join(this.logDir, `${day}.jsonl`);
      try { const size = fs.statSync(file).size; fs.unlinkSync(file); out.files++; out.bytes += size; } catch {}
      try { const t = this.tallyFile(day); const size = fs.statSync(t).size; fs.unlinkSync(t); out.bytes += size; } catch {}
    }
    return out;
  }
}

module.exports = { ActivityService, trDay, KEEP_DAYS, TALLY_ONLY };
