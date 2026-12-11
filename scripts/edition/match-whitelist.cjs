// "Match and Cards" edition ("match"): the ONLY files that go into its build. Like the Kartlar
// edition it starts from an empty folder and copies the files listed here; unlike it, it reuses the
// full app's entry files (main.cjs, preload.cjs, App.jsx …) cut down by their @strip(match) /
// @only(match) markers (strip.cjs). Every other service, page and script is simply not there.
// Pages: Ana Sayfa, Hesaplar, Auto Play, Günlük İşler, Kartlar, Çanta (only Anestezi), Aktivite,
// Ayarlar, Rehber. Left out: Auto Trade, Kart Fabrikası, Auto Buy, Scout Avcısı, Ofis, Turnuva (+OTS),
// TK/APK aktarımı, Oyuncular, Draft, Ekipman, the rest of Çanta, Pazar, Trading Hall, Sosyal and the
// owner's license panel.
// Checks (build-public.cjs match, also in --check mode, and tests/match-edition.test.cjs):
//   - the require graph of main.cjs / preload.cjs and the import graph of main.jsx, both AFTER the
//     match markers are applied, are exactly these lists (a new require stops the build until it is
//     listed here on purpose);
//   - the staged tree holds nothing but these files;
//   - no FORBIDDEN token (the left-out services' modules / classes / pages / IPC channels, the
//     owner panel, the admin token) is in the stripped staged source or in the built page.
const fs = require('fs');
const path = require('path');
const { stripText } = require('./strip.cjs');

const EDITION = 'match';
const S = f => `src/main/services/${f}.cjs`;
// main process (shipped, bytecode-compiled); paths relative to the repo root
const MAIN = [
  'src/main/main.cjs',
  'src/main/preload.cjs',
  'src/main/edition.cjs',
  'src/main/license-gate.cjs',
  'src/main/license-config.cjs',
  ...['account-profile-service', 'account-records', 'activate-service', 'activity', 'ascent-days', 'autoplay-stop', 'batch-summary',
    'browser-service', 'cards-service', 'chat-service', 'cheer-service', 'credentials', 'daily-batch', 'daily-reward-service',
    'daily-routine-service', 'daily-slot-service', 'daily-summary', 'data-cleanup', 'friend-network', 'game-events', 'game-health',
    'game-sessions', 'game-socket', 'goup-service', 'http-login', 'injury-guard', 'injury-service', 'license', 'match-control',
    'match-start-gate', 'office-service', 'prop-service', 'proving-service', 'pvp-service', 'quiz-service', 'run-summary', 'scheduler',
    'secret-arena-service', 'signup-service', 'sio', 'store', 'synthesis-rules', 'synthesis-service', 'task-engine', 'task-registry',
    'tower-service', 'wide'].map(S)
];
// main-process files that are not code
const MAIN_ASSETS = ['src/main/license.html', 'src/main/assets/icon.png', 'src/main/assets/icon.ico', 'src/main/assets/tray.png',
  'src/main/assets/quiz-bank.json'];
// the Auto Play task (outside the asar, next to the app: extraResources)
const TASKS = ['default-tasks/task1-quick-play/index.cjs', 'default-tasks/task1-quick-play/manifest.json'];
// renderer sources (build input only: the installer gets the built, obfuscated page, not these)
const C = f => `src/renderer/components/${f}`;
const RENDERER = [
  'index.html',
  'src/renderer/main.jsx',
  'src/renderer/App.jsx',
  'src/renderer/styles.css',
  'src/renderer/edition.js',
  'src/renderer/i18n-fil.js',
  'src/renderer/i18n/fil.json',
  'src/renderer/legacy-messages.mjs',
  'src/shared/features.json',
  ...['AccountAvatar.jsx', 'AccountGroups.jsx', 'AccountRoles.jsx', 'AccountsOpen.jsx', 'ActivateTab.jsx', 'AutoPlayStopBar.jsx',
    'BagInjury.jsx', 'CardsPage.jsx', 'DailyPage.jsx', 'DailySummary.jsx', 'GuidePage.jsx', 'HomePage.jsx', 'InjuryMark.jsx', 'PvpPage.jsx',
    'PvpPanel.jsx', 'RatingBadge.jsx', 'ResetProgress.jsx', 'RotationPanel.jsx', 'SettingsExtras.jsx', 'SignupPanel.jsx', 'SortTable.jsx',
    'SynthesisTab.jsx', 'TowerPage.jsx', 'guide-en.js', 'guide-tr.js', 'roleColors.js', 'ui.jsx', 'useDismiss.js'].map(C)
];
// build tools staged next to the sources (never packaged: electron-builder takes dist + src/main)
const BUILD_ONLY = ['vite.config.js'];
// files whose @strip / @only markers are applied in the stage (code; json / css / html have none)
const STRIPPED = f => /\.(cjs|js|jsx|mjs)$/.test(f);

// None of these may be in the stripped staged source (main + renderer + task) of this edition.
const FORBIDDEN = [
  // left-out services (as required: services/<name>) and their classes (as made: new <Class>( )
  ...['alliance-service', 'apk-transfer-service', 'auto-draft', 'auto-trade-engine', 'bag-service', 'big3-auto', 'buy-service',
    'card-factory-service', 'draft-service', 'equipment-service', 'labor-service', 'license-admin', 'market-pages', 'market-service', 'mcp-sync',
    'ots-service', 'owned-swap', 'players-service', 'rosters-service', 'scout-hunter', 'scout-service', 'skills-service', 'social-service',
    'split-roles', 'tk-transfer-service', 'tournament-level-service', 'tournament-live', 'tournament-service', 'trade-game-client', 'trade-rules',
    'trading-hall-service', 'value-predict-service', 'watch-alerts'].map(n => `services/${n}`),
  ...['AllianceService', 'ApkTransferService', 'AutoDraftService', 'AutoTradeEngine', 'BagService', 'Big3Auto', 'BuyService', 'CardFactoryService',
    'CardFactoryMulti', 'DraftService', 'EquipmentService', 'LaborService', 'MarketService', 'OtsService', 'OwnedSwap', 'PlayersService',
    'RostersService', 'ScoutHunter', 'ScoutService', 'SkillsService', 'SocialService', 'TkTransferService', 'TournamentLevelService',
    'TournamentLive', 'TournamentService', 'TradeGameAccount', 'TradingHallService', 'ValuePredictService'].map(n => `new ${n}(`),
  // left-out pages / tabs
  ...['AllianceTab', 'ApkTransferTab', 'AutoBuyPage', 'AutoTradePage', 'BagLabor', 'BagPage', 'BattlePassTab', 'Big3AutoTab', 'BuyParts',
    'CardFactoryPage', 'DraftPage', 'EquipmentBulk', 'EquipmentPage', 'HunterPage', 'MultiPick', 'OfficePage', 'OtsTab', 'PlayersPage',
    'RostersTab', 'SkillsTab', 'SocialPage', 'TkTransferPage', 'TournamentLevelTab', 'TournamentLiveTab', 'ValuePredictPage', 'TradeAccountModal'],
  // their IPC channels (as the source writes them) and the renderer API objects. (alliance:, big3: and
  // market: are left out of this list: the game's own socket events use them too, e.g. the daily
  // donation, Big 3 Magic Team and the injured player's sale)
  ...['auto-trade', 'buy', 'vp', 'apk', 'tk', 'office', 'skills', 'social', 'draft', 'auto-draft', 'rosters', 'tlive', 'ots',
    'hunter', 'labor', 'bag', 'players', 'scout', 'market', 'card-factory', 'equipment', 'tournament-level', 'tournament', 'trade'].map(p => `ipcMain.handle('${p}:`),
  ...['auto-trade', 'buy', 'vp', 'apk', 'tk', 'office', 'skills', 'social', 'draft', 'auto-draft', 'rosters', 'tlive', 'ots',
    'hunter', 'labor', 'bag', 'players', 'scout', 'market', 'card-factory', 'equipment', 'tournament-level', 'tournament', 'trade'].map(p => `ipcRenderer.invoke('${p}:`),
  'injury:parked-fire', 'injury:parked-relist', 'parkedFire', 'parkedRelist', 'onAutoTradeHotkey',
  ...['autoTrade', 'cardFactory', 'tkTransfer', 'apkTransfer', 'market', 'buy', 'hunter', 'scout', 'trade', 'tournament', 'tournamentLevel', 'tlive',
    'ots', 'office', 'alliance', 'big3', 'skills', 'social', 'players', 'rosters', 'valuePredict', 'draft', 'autoDraft', 'equipment', 'bag', 'labor']
    .map(n => `api.${n}.`),
  // the scheduled jobs of left-out systems (Auto Play's daily tournament registration, the market jobs)
  "'tournament-register'", "'market-claim'", "'market-relist'", 'addDailyTournamentSchedule', 'tickTournament', "'dailyTournament'",
  // the owner license panel and its token
  'licenseAdmin', 'LicenseAdmin', 'LicensePanel', 'ADMIN_TOKEN', 'license-admin-secret'
];
// None of these may be in the built page (dist/assets/*.js): left-out pages' IPC channels.
// (channel names as the minified bundle writes a string: "market:…")
const FORBIDDEN_BUNDLE = [
  ...['auto-trade:', 'card-factory:', 'tk:', 'apk:', 'market:', 'buy:', 'hunter:', 'scout:', 'draft:', 'auto-draft:', 'equipment:', 'tournament:',
    'tournament-level:', 'tlive:', 'ots:', 'office:', 'alliance:', 'big3:', 'skills:', 'social:', 'players:', 'rosters:', 'vp:', 'bag:', 'labor:',
    'trade:', 'injury:parked-fire', 'injury:parked-relist', 'tournament-register', 'market-claim', 'market-relist'].map(c => `"${c}`),
  'licenseAdmin', 'LicensePanel'
];

const rel = (root, p) => path.relative(root, p).split(path.sep).join('/');
// a source as this edition sees it (markers applied); already stripped text stays the same
const read = (root, file) => {
  const src = fs.readFileSync(file, 'utf8');
  return STRIPPED(file) ? stripText(src, EDITION, rel(root, file)).text : src;
};

// relative require() graph of the given entries (root-relative paths), markers applied
function requireGraph(root, entries) {
  const seen = new Set();
  const walk = file => {
    const r = rel(root, file);
    if (seen.has(r)) return;
    seen.add(r);
    for (const m of read(root, file).matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      let p = path.resolve(path.dirname(file), m[1]);
      if (!fs.existsSync(p) && fs.existsSync(p + '.cjs')) p += '.cjs';
      if (!fs.existsSync(p)) throw new Error(`${r}: require('${m[1]}') not found`);
      walk(p);
    }
  };
  for (const e of entries) walk(path.join(root, e));
  return [...seen].sort();
}

// relative import graph of the renderer entry (root-relative paths), markers applied
function importGraph(root, entry) {
  const seen = new Set();
  const walk = file => {
    const r = rel(root, file);
    if (seen.has(r)) return;
    seen.add(r);
    if (!/\.(jsx?|mjs)$/.test(file)) return;
    for (const m of read(root, file).matchAll(/(?:^|\n)\s*import\s+(?:[^'"]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const p = path.resolve(path.dirname(file), m[1]);
      const found = [p, p + '.jsx', p + '.js', p + '.mjs'].find(x => fs.existsSync(x) && fs.statSync(x).isFile());
      if (!found) throw new Error(`${r}: import '${m[1]}' not found`);
      walk(found);
    }
  };
  walk(path.join(root, entry));
  return [...seen].sort();
}

// The graphs must be exactly the lists: nothing missing (the build would break) and nothing extra
// (a new require/import has to be listed here on purpose). Returns a list of problems.
function checkGraphs(root) {
  const problems = [];
  const reqs = requireGraph(root, ['src/main/main.cjs', 'src/main/preload.cjs']);
  for (const f of reqs) if (!MAIN.includes(f)) problems.push(`main: ${f} is required but not in the match whitelist`);
  for (const f of MAIN) if (!reqs.includes(f)) problems.push(`main: ${f} is in the match whitelist but nothing requires it`);
  const imports = importGraph(root, 'src/renderer/main.jsx');
  const rendererCode = RENDERER.filter(f => f !== 'index.html');
  for (const f of imports) if (!rendererCode.includes(f) && !f.startsWith('node_modules/')) problems.push(`renderer: ${f} is imported but not in the match whitelist`);
  for (const f of rendererCode) if (!imports.includes(f)) problems.push(`renderer: ${f} is in the match whitelist but nothing imports it`);
  return problems;
}

function listFiles(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' || e.name === 'dist' ? [] : listFiles(p, base);
    return [rel(base, p)];
  });
}

// Every file in the staged tree must be on a list (package.json is written by the build).
function checkStage(stage) {
  const allowed = new Set([...MAIN, ...MAIN_ASSETS, ...TASKS, ...RENDERER, ...BUILD_ONLY, 'package.json']);
  return listFiles(stage).filter(f => !allowed.has(f)).map(f => `stage: ${f} is not in the match whitelist`);
}

// FORBIDDEN tokens in the staged (stripped) source; FORBIDDEN_BUNDLE in the built page's scripts.
function findTokens(files, tokens, text = f => fs.readFileSync(f, 'utf8')) {
  const hits = [];
  for (const f of files) {
    text(f).split(/\r?\n/).forEach((line, i) => { for (const t of tokens) if (line.includes(t)) hits.push(`${f}:${i + 1} ${t}`); });
  }
  return hits;
}
function checkForbidden(stage) {
  const code = [...MAIN, ...TASKS, ...RENDERER].filter(f => /\.(cjs|js|jsx|mjs|html)$/.test(f)).map(f => path.join(stage, f)).filter(f => fs.existsSync(f));
  return findTokens(code, FORBIDDEN, f => read(stage, f)).map(h => `forbidden: ${h.slice(stage.length + 1)}`);
}
function checkBundle(distDir) {
  const assets = path.join(distDir, 'assets');
  const js = fs.existsSync(assets) ? fs.readdirSync(assets).filter(f => f.endsWith('.js')).map(f => path.join(assets, f)) : [];
  if (!js.length) return ['bundle: no built script in dist/assets'];
  return findTokens(js, FORBIDDEN_BUNDLE).map(h => `bundle: ${path.basename(h)}`);
}

module.exports = { EDITION, MAIN, MAIN_ASSETS, TASKS, RENDERER, BUILD_ONLY, FORBIDDEN, FORBIDDEN_BUNDLE, STRIPPED, requireGraph, importGraph, checkGraphs, checkStage, checkForbidden, checkBundle, listFiles };
