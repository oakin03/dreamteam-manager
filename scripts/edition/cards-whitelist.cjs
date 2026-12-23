// Kartlar edition ("cards"): the ONLY files that go into its build. Unlike pro/basic (the whole tree
// with modules cut out), this build starts empty and copies the files listed here; every other
// service, page and script of the app is simply not there.
// Checks (build-public.cjs cards, also in --check mode, and tests/cards-edition.test.cjs):
//   - the require graph of main-cards.cjs / preload-cards.cjs and the import graph of
//     cards-main.jsx are exactly these lists (a new require stops the build until it is listed here
//     on purpose);
//   - the staged tree holds nothing but these files;
//   - no FORBIDDEN token (other services' modules / classes / IPC channels, the owner panel, the
//     admin token, Chromium) is in the staged source or in the built page.
const fs = require('fs');
const path = require('path');

// main process (shipped, bytecode-compiled); paths relative to the repo root
const MAIN = [
  'src/main/main-cards.cjs',
  'src/main/cards-backend.cjs',
  'src/main/license-gate.cjs',
  'src/main/license-config.cjs',
  'src/main/edition.cjs',
  'src/main/preload-cards.cjs',
  'src/main/services/store.cjs',
  'src/main/services/credentials.cjs',
  'src/main/services/account-records.cjs',
  'src/main/services/account-profile-service.cjs',
  'src/main/services/game-sessions.cjs',
  'src/main/services/http-login.cjs',
  'src/main/services/page-scripts.cjs',
  'src/main/services/game-socket.cjs',
  'src/main/services/customer-guard.cjs',
  'src/main/services/sio.cjs',
  'src/main/services/cards-service.cjs',
  'src/main/services/synthesis-service.cjs',
  'src/main/services/synthesis-estimate.cjs',
  'src/main/services/synthesis-rules.cjs',
  'src/main/services/activate-service.cjs',
  'src/main/services/license.cjs'
];
// main-process files that are not code
const MAIN_ASSETS = ['src/main/license.html', 'src/main/assets/icon.png', 'src/main/assets/icon.ico'];
// renderer sources (build input only: the installer gets the built, obfuscated page, not these)
const RENDERER = [
  'cards.html',
  'src/renderer/cards-main.jsx',
  'src/renderer/CardsApp.jsx',
  'src/renderer/state-patch.mjs',
  'src/renderer/styles.css',
  'src/renderer/i18n-fil.js',
  'src/renderer/i18n/fil.json',
  'src/renderer/components/CardsPage.jsx',
  'src/renderer/components/ui.jsx',
  'src/renderer/components/SortTable.jsx',
  'src/renderer/components/InjuryMark.jsx',
  'src/renderer/components/SynthesisTab.jsx',
  'src/renderer/components/ActivateTab.jsx',
  'src/renderer/components/AccountGroups.jsx',
  'src/renderer/components/RatingBadge.jsx',
  'src/renderer/components/roleColors.js'
];
// build tools staged next to the sources (never packaged: electron-builder takes dist + src/main)
const BUILD_ONLY = ['vite.config.js', 'scripts/edition/fil-subset.cjs'];

// None of these may be in the staged source (main + renderer) of the Kartlar edition.
const FORBIDDEN = [
  // other services (module names and classes)
  'auto-trade-engine', 'AutoTradeEngine', 'task-engine', 'TaskEngine', 'task-registry', 'market-service', 'MarketService',
  'browser-service', 'BrowserService', 'playwright', 'scout-hunter.cjs', 'card-factory-service', 'CardFactoryService', 'CardFactoryMulti',
  'tk-transfer-service', 'TkTransferService', 'apk-transfer', 'trading-hall-service', 'TradingHallService', 'scheduler.cjs', 'SchedulerService',
  'pvp-service', 'PvpService', 'tower-service', 'TowerService', 'draft-service', 'DraftService', 'auto-draft', 'AutoDraftService',
  'equipment-service', 'EquipmentService', 'signup-service', 'SignupService', 'buy-service', 'BuyService', 'quiz-service', 'QuizService',
  'daily-routine-service', 'DailyRoutineService', 'office-service', 'OfficeService', 'match-control', 'MatchControl', 'rotation-plan', 'scout-service',
  'ScoutService', 'players-service', 'PlayersService', 'friend-network', 'FriendNetwork', 'game-events', 'GameEvents', 'activity.cjs',
  'ActivityService', 'mcp-sync', 'default-tasks',
  // the owner license panel and its token
  'license-admin', 'licenseAdmin', 'LicenseAdmin', 'LicensePanel', 'ADMIN_TOKEN', 'license-admin-secret',
  // the full app's pages and entry points
  "'./App.jsx'", "from './App'", 'AutoTradePage', 'HunterPage', 'AutoBuyPage', 'TkTransferPage', 'CardFactoryPage', 'DailyPage', 'PvpPage',
  'TowerPage', 'DraftPage', 'GuidePage', 'SettingsExtras', 'preload.cjs', "'main.cjs'", 'guide-tr', 'guide-en'
];
// None of these may be in the built page (dist/assets/*.js): other pages' IPC channels and texts.
// (channel names as the minified bundle writes a string: "market:…")
const FORBIDDEN_BUNDLE = [
  ...['auto-trade:', 'card-factory:', 'tk-transfer:', 'market:', 'buy:', 'pvp:', 'tower:', 'hunter:', 'scout:', 'signup:', 'draft:',
    'equipment:', 'schedules:', 'accounts:start', 'tasks:'].map(c => `"${c}`),
  'licenseAdmin', 'Tümünü Başlat', 'Trading Hall', 'Auto Buy'
];

const rel = (root, p) => path.relative(root, p).split(path.sep).join('/');

// relative require() graph of the given entries (root-relative paths)
function requireGraph(root, entries) {
  const seen = new Set();
  const walk = file => {
    const r = rel(root, file);
    if (seen.has(r)) return;
    seen.add(r);
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      let p = path.resolve(path.dirname(file), m[1]);
      if (!fs.existsSync(p) && fs.existsSync(p + '.cjs')) p += '.cjs';
      if (!fs.existsSync(p)) throw new Error(`${r}: require('${m[1]}') not found`);
      walk(p);
    }
  };
  for (const e of entries) walk(path.join(root, e));
  return [...seen].sort();
}

// relative import graph of the renderer entry (root-relative paths)
function importGraph(root, entry) {
  const seen = new Set();
  const walk = file => {
    const r = rel(root, file);
    if (seen.has(r)) return;
    seen.add(r);
    if (!/\.(jsx?|mjs)$/.test(file)) return;
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(?:^|\n)\s*import\s+(?:[^'"]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/g)) {
      let p = path.resolve(path.dirname(file), m[1]);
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
  const mainCode = MAIN;
  const reqs = requireGraph(root, ['src/main/main-cards.cjs', 'src/main/preload-cards.cjs']);
  for (const f of reqs) if (!mainCode.includes(f)) problems.push(`main: ${f} is required but not in the cards whitelist`);
  for (const f of mainCode) if (!reqs.includes(f)) problems.push(`main: ${f} is in the cards whitelist but nothing requires it`);
  const imports = importGraph(root, 'src/renderer/cards-main.jsx');
  const rendererCode = RENDERER.filter(f => f !== 'cards.html');
  for (const f of imports) if (!rendererCode.includes(f) && !f.startsWith('node_modules/')) problems.push(`renderer: ${f} is imported but not in the cards whitelist`);
  for (const f of rendererCode) if (!imports.includes(f)) problems.push(`renderer: ${f} is in the cards whitelist but nothing imports it`);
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
  const allowed = new Set([...MAIN, ...MAIN_ASSETS, ...RENDERER, ...BUILD_ONLY, 'package.json']);
  return listFiles(stage).filter(f => !allowed.has(f)).map(f => `stage: ${f} is not in the cards whitelist`);
}

// FORBIDDEN tokens in the staged source; FORBIDDEN_BUNDLE in the built page's scripts.
function findTokens(files, tokens) {
  const hits = [];
  for (const f of files) {
    const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => { for (const t of tokens) if (line.includes(t)) hits.push(`${f}:${i + 1} ${t}`); });
  }
  return hits;
}
function checkForbidden(stage) {
  const code = [...MAIN, ...RENDERER].filter(f => /\.(cjs|js|jsx|mjs|html)$/.test(f)).map(f => path.join(stage, f)).filter(f => fs.existsSync(f));
  return findTokens(code, FORBIDDEN).map(h => `forbidden: ${path.relative(stage, h)}`);
}
function checkBundle(distDir) {
  const assets = path.join(distDir, 'assets');
  const js = fs.existsSync(assets) ? fs.readdirSync(assets).filter(f => f.endsWith('.js')).map(f => path.join(assets, f)) : [];
  if (!js.length) return ['bundle: no built script in dist/assets'];
  return findTokens(js, FORBIDDEN_BUNDLE).map(h => `bundle: ${path.basename(h)}`);
}

module.exports = { MAIN, MAIN_ASSETS, RENDERER, BUILD_ONLY, FORBIDDEN, FORBIDDEN_BUNDLE, requireGraph, importGraph, checkGraphs, checkStage, checkForbidden, checkBundle, listFiles };
