// "Match and Cards" edition ("match"): the whitelist build checks and what its @strip(match) /
// @only(match) markers leave of the full app's entry files.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const W = require('../scripts/edition/match-whitelist.cjs');
const { stripText } = require('../scripts/edition/strip.cjs');
const features = require('../src/shared/features.json');

const ROOT = path.join(__dirname, '..');
const stripped = rel => stripText(fs.readFileSync(path.join(ROOT, rel), 'utf8'), 'match', rel).text;
const loadGuide = rel => {
  const mod = { exports: {} };
  new Function('module', 'exports', stripped(rel).replace(/^export const (\w+)\s*=/mg, 'exports.$1 =').replace(/^export default /m, 'module.exports.default = '))(mod, mod.exports);
  return Object.values(mod.exports).find(v => v && Array.isArray(v.sections));
};

test('match whitelist: the require / import graphs (markers applied) are exactly the listed files', () => {
  assert.deepEqual(W.checkGraphs(ROOT), []);
  const reqs = W.requireGraph(ROOT, ['src/main/main.cjs', 'src/main/preload.cjs']);
  for (const name of ['auto-trade-engine', 'card-factory-service', 'trading-hall-service',
    'draft-service', 'tk-transfer-service', 'apk-transfer-service', 'bag-service', 'big3-auto', 'license-admin'])
    assert.ok(!reqs.some(f => f.includes(name)), name);
  // what the edition is for is there
  for (const name of ['task-engine', 'pvp-service', 'tower-service', 'goup-service', 'proving-service', 'quiz-service', 'synthesis-service',
    'activate-service', 'injury-guard', 'signup-service', 'browser-service', 'match-control', 'daily-batch',
    'tournament-service', 'tournament-live', 'tournament-level-service', 'ots-service', 'market-service',
    'scout-hunter', 'scout-service', 'equipment-service', 'skills-service', 'players-service', 'buy-service', 'trade-pricing',
    // Oyuncular (+ Kadrolar, Değer Tahmini) and Sosyal (user 2026-12-18)
    'social-service', 'rosters-service', 'value-predict-service'])
    assert.ok(reqs.some(f => f.includes(name)), name);
});

test('match whitelist: no forbidden token in the stripped source; a foreign file or token is caught', () => {
  assert.deepEqual(W.checkForbidden(ROOT), []);
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-match-stage-'));
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(stage, rel)), { recursive: true }); fs.writeFileSync(path.join(stage, rel), text); };
  put('src/main/main.cjs', "const { BagService } = require('./services/bag-service.cjs');\nconst m = new BagService({});\nipcMain.handle('market:scan', () => {});\n");
  put('src/main/services/bag-service.cjs', 'module.exports = {};\n');
  put('package.json', '{}');
  assert.deepEqual(W.checkStage(stage), ['stage: src/main/services/bag-service.cjs is not in the match whitelist']);
  const hits = W.checkForbidden(stage);
  for (const t of ['services/bag-service', 'new BagService(', "ipcMain.handle('market:"]) assert.ok(hits.some(h => h.includes(t)), t);
  put('dist/assets/x.js', 'const a="auto-trade:start",b="market-claim";');
  assert.equal(W.checkBundle(path.join(stage, 'dist')).length, 2);
  fs.rmSync(stage, { recursive: true, force: true });
});

test('match: no IPC channel of a left-out system in main / preload, the game events stay', () => {
  const main = stripped('src/main/main.cjs');
  const preload = stripped('src/main/preload.cjs');
  const channels = src => [...src.matchAll(/(?:ipcMain\.handle|ipcRenderer\.invoke)\('([\w-]+):/g)].map(m => m[1]);
  const left = new Set(['auto-trade', 'card-factory', 'market', 'trade', 'office',
    'alliance', 'big3', 'draft', 'auto-draft', 'bag', 'labor', 'tk', 'apk', 'licenseAdmin']);
  for (const c of [...channels(main), ...channels(preload)]) assert.ok(!left.has(c), c);
  for (const c of ['accounts', 'tasks', 'schedules', 'pvp', 'tower', 'goup', 'boss', 'ascent', 'synthesis', 'activate', 'cards', 'injury', 'signup', 'quiz', 'tournament', 'tournament-level', 'tlive', 'ots',
    'hunter', 'scout', 'buy', 'players', 'equipment', 'skills', 'pricing', 'social', 'rosters', 'vp'])
    assert.ok(channels(preload).includes(c), c);
  // Auto Buy's own watch list / automatic run stay out (only the bought table Scout Avcısı lists to)
  assert.ok(!/buy:(start-auto|add-watch|set-config)/.test(main + preload));
  // Anestezi is whole (user 2026-12-11): the parked players are fired / listed again over the Market service
  assert.ok(/injury:parked-fire/.test(main) && /injury:parked-relist/.test(preload) && /market = new MarketService\(/.test(main));
  assert.ok(/PRODUCT_NAME = 'DreamTeam Match and Cards'/.test(main) && /com\.dreamteam\.automator\.match/.test(main));
});

test('match: Auto Play has the tournament registration, no market job; rotation has every mode', () => {
  const sched = stripped('src/main/services/scheduler.cjs');
  assert.ok(/tournament-register/.test(sched) && !/market-claim|market-relist/.test(sched));
  assert.ok(/tickTournament/.test(stripped('src/main/services/autoplay-stop.cjs')));
  const bar = stripped('src/renderer/components/AutoPlayStopBar.jsx');
  assert.ok(/saveTn/.test(bar) && !/ap-plan-grid two/.test(bar));
  const main = stripped('src/main/main.cjs');
  assert.ok(/addDailyTournamentSchedule/.test(main) && /registerBuiltin\('tournament-register'/.test(main));
  assert.ok(!/registerBuiltin\('(market-claim|market-relist)'/.test(main));
  assert.ok(!/mode !== 'tournament' && mode !== 'ots'/.test(main) && /tournamentLive\.rotationOn/.test(main));
  assert.ok(!/m !== 'tournament'/.test(stripped('src/renderer/components/RotationPanel.jsx')));
  // the full edition keeps all of it
  assert.ok(/tournament-register/.test(fs.readFileSync(path.join(ROOT, 'src/main/services/scheduler.cjs'), 'utf8')));
});

test('match: only its pages in the menu, the Bag is only Anestezi, the summary only its systems', () => {
  const out = features.excludedByEdition.match;
  for (const id of ['licenses', 'autotrade', 'cardfactory', 'autobuy', 'office', 'tktransfer', 'draft', 'market', 'trade'])
    assert.ok(out.includes(id), id);
  for (const id of ['home', 'accounts', 'autoplay', 'daily', 'cards', 'bag', 'tournament', 'hunter', 'equipment', 'activity', 'guide', 'settings', 'players', 'social']) assert.ok(!out.includes(id), id);
  const app = stripped('src/renderer/App.jsx');
  assert.ok(/<InjuryTab state=\{state\}/.test(app) && !/BagPage|TradeAccountModal|AutoTradePage|onAutoTradeHotkey\?\.\(/.test(app));
  const inj = stripped('src/renderer/components/BagInjury.jsx');
  assert.ok(/parkedFire/.test(inj) && /parkedRelist/.test(inj) && /value="list"/.test(inj));
  assert.ok(/<TournamentRegister/.test(app) && /<OtsTab/.test(app) && /<TournamentLiveTab/.test(app));
  const ds = stripped('src/renderer/components/DailySummary.jsx');
  assert.ok(!/\['(market|trade|draft|equipment)', \[|'draftPicks'/.test(ds) && /'tournamentRegistered'/.test(ds));
});

test('match guide: only the sections of its pages, no link to a left-out page', () => {
  for (const f of ['guide-tr.js', 'guide-en.js']) {
    const g = loadGuide(`src/renderer/components/${f}`);
    const ids = g.sections.map(s => s.id);
    assert.deepEqual(ids, ['start', 'concepts', 'general', 'home', 'accounts', 'social', 'autoplay', 'schedule', 'pvp', 'tower', 'daily', 'tournament', 'scout', 'players', 'valuepredict', 'cards', 'hunter', 'bag', 'equipment', 'activity', 'settings', 'troubleshoot'], f);
    // Scout / Scout Avcısı list at the Auto Trade pricing (its name stays), the other sections name no left-out page
    const text = JSON.stringify(g.sections.filter(s => !['scout', 'hunter'].includes(s.id)));
    for (const w of ['Auto Trade', 'Trading Hall', 'Kart Fabrikası', 'Card Factory', 'Auto Buy', 'Harcayıcı', 'Spender', 'X2 EXP']) assert.ok(!text.includes(w), `${f}: ${w}`);
  }
});

test('match: the shared editions and the license key type', () => {
  assert.match(fs.readFileSync(path.join(ROOT, 'supabase/functions/license-admin/index.ts'), 'utf8'), /EDITIONS = \["pro", "basic", "cards", "match"\]/);
  assert.match(fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8'), /'pro','basic','cards','match'/);
  assert.match(fs.readFileSync(path.join(ROOT, 'src/renderer/components/LicensePanel.jsx'), 'utf8'), /<option value="match">/);
  assert.match(fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8'), /'pro', 'basic', 'cards', 'match'/);
  // the full / pro / basic main process does not change name
  for (const ed of ['full', 'pro', 'basic']) {
    const src = fs.readFileSync(path.join(ROOT, 'src/main/main.cjs'), 'utf8');
    const t = ed === 'full' ? src : stripText(src, ed, 'src/main/main.cjs').text;
    assert.ok(t.includes("const PRODUCT_NAME = 'DreamTeam Manager';"), ed);
  }
});
