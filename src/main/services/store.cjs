const fs = require('fs');
const path = require('path');

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch { return fallback; }
}

function writeJsonAtomic(file, value) {
  ensureDir(path.dirname(file));
  const temp = `${file}.tmp`;
  // compact: the big files (daily-routine 3.5 MB, settings 3 MB) were a third spaces
  fs.writeFileSync(temp, JSON.stringify(value), 'utf8');
  fs.renameSync(temp, file);
}

const DEFAULT_PRESETS = [
  { id: 'preset-splus', name: 'S+', salaryMax: 2400, gradeMin: 'S+', gradeMax: 'S+' },
  { id: 'preset-s', name: 'S/S-', salaryMax: 1400, gradeMin: 'S-', gradeMax: 'S' },
  { id: 'preset-ba', name: 'B-/A', salaryMax: 400, gradeMin: 'B-', gradeMax: 'A+' }
];

const SAVE_BATCH_MS = 2000;
// Big files that change all the time wait longer (2026-12-03, 1146 accounts: daily-routine.json,
// 2 MB, was still rewritten every 2 s while the routine ran). At most this much is lost on a crash;
// a normal quit writes everything (flush()).
const SAVE_BATCH_SLOW_MS = { dailyRoutine: 15000, accountProfile: 5000, rostersData: 15000, tradingRows: 10000, dailyRewards: 10000 };

class AppStore {
  constructor(baseDir) {
    this.baseDir = baseDir;
    // All writes go through AppStore. Keep parsed data until the matching save;
    // the frequent UI snapshots should not reread and parse every JSON file.
    this.cache = new Map();
    this.revisions = new Map();
    this.dirty = new Set();
    this.flushTimer = null;
    ensureDir(baseDir);
    this.files = {
      accounts: path.join(baseDir, 'accounts.json'),
      accountProfile: path.join(baseDir, 'account-profile.json'),
      schedules: path.join(baseDir, 'schedules.json'),
      settings: path.join(baseDir, 'settings.json'),
      activity: path.join(baseDir, 'activity.json'),
      tradeAccount: path.join(baseDir, 'trade-account.json'),
      tradingRows: path.join(baseDir, 'trading-hall.json'),
      cards: path.join(baseDir, 'cards.json'),
      cardRoles: path.join(baseDir, 'card-roles.json'),
      cardMetadata: path.join(baseDir, 'card-metadata.json'),
      customerCards: path.join(baseDir, 'customer-cards.json'), // @strip(pro,basic,match)
      customerCardRoles: path.join(baseDir, 'customer-card-roles.json'), // @strip(pro,basic,match)
      customerCardMetadata: path.join(baseDir, 'customer-card-metadata.json'), // @strip(pro,basic,match)
      customerSynthesis: path.join(baseDir, 'customer-synthesis.json'), // @strip(pro,basic,match)
      customerCardSettings: path.join(baseDir, 'customer-card-settings.json'), // @strip(pro,basic,match)
      autoTrade: path.join(baseDir, 'auto-trade.json'),
      dailyRewards: path.join(baseDir, 'daily-rewards.json'),
      tournamentReport: path.join(baseDir, 'tournament-report.json'),
      dailyRoutine: path.join(baseDir, 'daily-routine.json'),
      autoTrade2: path.join(baseDir, 'auto-trade-v2.json'),
      cardFactory: path.join(baseDir, 'card-factory.json'),
      playersData: path.join(baseDir, 'players-data.json'),
      draftData: path.join(baseDir, 'draft.json'),
      pvpReport: path.join(baseDir, 'pvp-report.json'),
      listingMoveReport: path.join(baseDir, 'listing-move.json'),
      goUpReport: path.join(baseDir, 'goup-report.json'),
      quizBank: path.join(baseDir, 'quiz-bank.json'),
      quizReport: path.join(baseDir, 'quiz-report.json'),
      cheerReport: path.join(baseDir, 'cheer-report.json'),
      chatReport: path.join(baseDir, 'chat-report.json'),
      socialArchive: path.join(baseDir, 'social-archive.json'),
      chatHistory: path.join(baseDir, 'chat-history.json'),
      buyData: path.join(baseDir, 'buy.json'),
      scoutHunter: path.join(baseDir, 'scout-hunter.json'), // @strip(basic)
      valuePredict: path.join(baseDir, 'value-predict.json'),
      injuries: path.join(baseDir, 'injuries.json'),
      towerReport: path.join(baseDir, 'tower-report.json'),
      rostersData: path.join(baseDir, 'rosters.json'),
      synthesisData: path.join(baseDir, 'synthesis.json'),
      playerMarketData: path.join(baseDir, 'player-market.json'),
      playerMarketAccount: path.join(
        baseDir,
        'player-market-account.json'
      ),
      playerMarketData: path.join(
        baseDir,
        'player-market.json'
      ),
    };

    const existing = readJson(this.files.settings, {});
    const next = {
      defaultPreparationMinutes: 6,
      loginStaggerSeconds: 3,
      maxActivityEntries: 500,
      language: 'auto',
      tradeStopPrice: 9999,
      tradeScanCurrency: 'APK_TICKET',
      tradePresets: DEFAULT_PRESETS,
      ...existing
    };
    if (!Array.isArray(next.tradePresets) || !next.tradePresets.length) next.tradePresets = DEFAULT_PRESETS;
    this.saveSettings(next);
  }

  _get(key, fallback) {
    if (!this.cache.has(key)) this.cache.set(key, readJson(this.files[key], fallback));
    return this.cache.get(key);
  }
  // Factory reset: after the files are deleted nothing may be written back.
  freeze() { this.frozen = true; if (this.flushTimer) clearTimeout(this.flushTimer); this.flushTimer = null; this.dirty.clear(); }

  // Every save reaches the disk in a batch (2026-12-03: account-profile.json, 450 KB, was rewritten
  // twice a second while PVP / Scout Avcısı ran — ~10 MB/s of disk writes). The cache and revision
  // change at once, so readers see the new value; the account list (passwords) is written at once.
  _save(key, value) {
    if (this.frozen) return;
    if (key === 'accounts') {
      writeJsonAtomic(this.files[key], value);
      this.cache.set(key, value);
      this.revisions.set(key, (this.revisions.get(key) || 0) + 1);
      this.dirty.delete(key);
      return;
    }
    this._saveDeferred(key, value, SAVE_BATCH_SLOW_MS[key] || SAVE_BATCH_MS);
  }
  revision(key) { return this.revisions.get(key) || 0; }

  // Frequent writers (the activity log) update the cache and revision at
  // once and reach the disk in batches; flush() writes whatever is pending.
  _saveDeferred(key, value, delayMs = 400) {
    if (this.frozen) return;
    this.cache.set(key, value);
    this.revisions.set(key, (this.revisions.get(key) || 0) + 1);
    this.dirty.add(key);
    // each key is written at most `delayMs` after its first unsaved change (later saves do not push
    // it back); one timer for the earliest key, which writes only the keys that are due
    this.dueAt ||= new Map();
    if (!this.dueAt.has(key)) this.dueAt.set(key, Date.now() + delayMs);
    this._armFlush();
  }

  _armFlush() {
    if (!this.dueAt?.size) return;
    const at = Math.min(...this.dueAt.values());
    if (this.flushTimer && this.flushAt <= at) return;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushAt = at;
    this.flushTimer = setTimeout(() => this._flushDue(), Math.max(0, at - Date.now()));
    this.flushTimer.unref?.();
  }

  _flushDue() {
    if (this.frozen) return;
    this.flushTimer = null;
    const now = Date.now() + 5;
    for (const [key, at] of [...(this.dueAt || [])]) {
      if (at > now) continue;
      this.dueAt.delete(key);
      if (!this.dirty.has(key)) continue;
      this.dirty.delete(key);
      writeJsonAtomic(this.files[key], this.cache.get(key));
    }
    this._armFlush();
  }

  // everything pending, now (quit, factory reset, tests)
  flush() {
    if (this.frozen) return;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    for (const key of this.dirty) writeJsonAtomic(this.files[key], this.cache.get(key));
    this.dirty.clear();
    this.dueAt?.clear();
  }

  getAccounts() { return this._get('accounts', []); }
  saveAccounts(v) { this._save('accounts', v); }
  getAccountProfileRaw() { return this._get('accountProfile', { version: 1, mainAccountId: null, accounts: {} }); }
  // What every automation reads: `mainAccountId` is the Main account, or the "2. Main"
  // account while there is no Main (user 2026-10-31). `realMainAccountId` is the Main role.
  // Kept while neither the profile nor the account list changed: services call this thousands of
  // times a second (tournament live, 2026-11-17: ~128×141 calls per tournament per tick froze the app).
  getAccountProfile() {
    const raw = this.getAccountProfileRaw();
    const accounts = this.getAccounts();
    const memo = this._profileMemo;
    if (memo && memo.raw === raw && memo.accounts === accounts) return memo.value;
    const ids = new Set(accounts.map(a => a.id));
    const main = ids.has(raw.mainAccountId) ? raw.mainAccountId : null;
    const second = ids.has(raw.secondMainId) ? raw.secondMainId : null;
    const value = { ...raw, mainAccountId: main || second || null, realMainAccountId: main, secondMainId: second };
    this._profileMemo = { raw, accounts, value };
    return value;
  }
  saveAccountProfile(v) { this._save('accountProfile', v); }
  getSchedules() { return this._get('schedules', []); }
  saveSchedules(v) { this._save('schedules', v); }
  getSettings() { return this._get('settings', {}); }
  saveSettings(v) { this._save('settings', v); }
  getActivity() { return this._get('activity', []); }
  saveActivity(v) { this._saveDeferred('activity', v); }
  getTradeAccount() { return this._get('tradeAccount', null); }
  getPlayerMarketAccount() {
    return this._get('playerMarketAccount', null);
  }

  savePlayerMarketAccount(v) {
    this._save('playerMarketAccount', v);
  }

  getPlayerMarketData() {
    return this._get(
      'playerMarketData',
      {
        version: 1,
        updatedAt: null,
        players: {}
      }
    );
  }

  savePlayerMarketData(v) {
    this._save('playerMarketData', v);
  }
  saveTradeAccount(v) { this._save('tradeAccount', v); }
  getTradingRows() { return this._get('tradingRows', []); }
  saveTradingRows(v) { this._save('tradingRows', v); }
  getCards() { return this._get('cards', { version: 1, updatedAt: null, players: {} }); }
  saveCards(v) { this._save('cards', v); }
  getCardRoles() { return this._get('cardRoles', []); }
  saveCardRoles(v) { this._save('cardRoles', v); }
  getCardMetadata() { return this._get('cardMetadata', { version: 1, players: {}, trackedTeams: [] }); }
  saveCardMetadata(v) { this._save('cardMetadata', v); }
  getAutoTrade() { return this._get('autoTrade', { version: 1, runtime: null, lastRun: null }); }
  saveAutoTrade(v) { this._save('autoTrade', v); }
  getTournamentReport() { return this._get('tournamentReport', null); }
  saveTournamentReport(v) { this._save('tournamentReport', v); }
  getDailyRoutine() { return this._get('dailyRoutine', { version: 1, accounts: {} }); }
  saveDailyRoutine(v) { this._save('dailyRoutine', v); }
  getAutoTrade2() { return this._get('autoTrade2', null); }
  getCardFactory() { return this._get('cardFactory', null); }
  saveCardFactory(v) { this._saveDeferred('cardFactory', v); }
  getPlayersData() { return this._get('playersData', null); }
  savePlayersData(v) { this._save('playersData', v); }
  getSynthesisData() { return this._get('synthesisData', null); }
  saveSynthesisData(v) { this._save('synthesisData', v); }
  getRostersData() { return this._get('rostersData', null); }
  saveRostersData(v) { this._save('rostersData', v); }
  getTowerReport() { return this._get('towerReport', null); }
  saveTowerReport(v) { this._save('towerReport', v); }
  getInjuries() { return this._get('injuries', null); }
  saveInjuries(v) { this._save('injuries', v); }
  getValuePredict() { return this._get('valuePredict', null); }
  saveValuePredict(v) { this._saveDeferred('valuePredict', v); }
  getScoutHunter() { return this._get('scoutHunter', null); } // @strip(basic)
  saveScoutHunter(v) { this._saveDeferred('scoutHunter', v); } // @strip(basic)
  getBuyData() { return this._get('buyData', null); }
  saveBuyData(v) { this._saveDeferred('buyData', v); }
  getPvpReport() { return this._get('pvpReport', null); }
  savePvpReport(v) { this._save('pvpReport', v); }
  getListingMoveReport() { return this._get('listingMoveReport', null); }
  saveListingMoveReport(v) { this._save('listingMoveReport', v); }
  getGoUpReport() { return this._get('goUpReport', null); }
  saveGoUpReport(v) { this._save('goUpReport', v); }
  getQuizBank() { return this._get('quizBank', null); }
  saveQuizBank(v) { this._save('quizBank', v); }
  getQuizReport() { return this._get('quizReport', null); }
  saveQuizReport(v) { this._save('quizReport', v); }
  getCheerReport() { return this._get('cheerReport', null); }
  saveCheerReport(v) { this._save('cheerReport', v); }
  getChatHistory() { return this._get('chatHistory', { version: 1, messages: [] }); }
  saveChatHistory(v) { this._save('chatHistory', v); }
  getSocialArchive() { return this._get('socialArchive', { version: 1, accounts: {} }); }
  saveSocialArchive(v) { this._save('socialArchive', v); }
  getChatReport() { return this._get('chatReport', null); }
  saveChatReport(v) { this._save('chatReport', v); }
  getDraftData() { return this._get('draftData', null); }
  saveDraftData(v) { this._save('draftData', v); }
  // Written often while a run moves players; batched like the activity log.
  saveAutoTrade2(v) { this._saveDeferred('autoTrade2', v); }
  getDailyRewards() { return this._get('dailyRewards', { version: 1, accounts: {} }); }
  saveDailyRewards(v) { this._save('dailyRewards', v); }
}

module.exports = { AppStore, ensureDir, readJson, writeJsonAtomic, DEFAULT_PRESETS };
