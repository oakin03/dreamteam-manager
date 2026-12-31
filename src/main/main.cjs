const { dialog, app, BrowserWindow, ipcMain, shell, globalShortcut, Notification, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const crypto = require('crypto');

// Windows: own taskbar identity and DT icon (not Electron's), one window only — a second
// start (desktop shortcut, taskbar pin) brings the open window to the front.
// The installed app uses the build's appId; the development build has its own id so Windows
// never matches it with an old installer's shortcut (that showed the old name and icon).
const APP_ID = app.isPackaged ? 'com.dreamteam.automator' : 'com.dreamteam.manager.dev'; // @strip(match)
//@only(match) const APP_ID = app.isPackaged ? 'com.dreamteam.automator.match' : 'com.dreamteam.match.dev';
// the window / tray / license window name (the Match and Cards edition has its own)
const PRODUCT_NAME = 'DreamTeam Manager'; // @strip(match)
//@only(match) const PRODUCT_NAME = 'DreamTeam Match and Cards';
const ICON_PNG = path.join(__dirname, 'assets', 'icon.png');
const ICON_ICO = path.join(__dirname, 'assets', 'icon.ico');
const LAUNCHER = path.join(__dirname, '..', '..', 'scripts', 'DreamTeam Manager.vbs');
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);
const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) app.quit();

const { AppStore, ensureDir } = require('./services/store.cjs');
const credentials = require('./services/credentials.cjs');
const { newAccountRecord } = require('./services/account-records.cjs');
const { ActivityService } = require('./services/activity.cjs');
const { TaskRegistry } = require('./services/task-registry.cjs');
const { BrowserService } = require('./services/browser-service.cjs');
const { TaskEngine } = require('./services/task-engine.cjs');
const { SchedulerService, BUILTIN_TASKS } = require('./services/scheduler.cjs'); // @strip(basic)
const { ScoutService } = require('./services/scout-service.cjs');
const { TradingHallService } = require('./services/trading-hall-service.cjs');
const { DailyRewardService } = require('./services/daily-reward-service.cjs');
const { GameEvents } = require('./services/game-events.cjs');
const { SocialService } = require('./services/social-service.cjs');
const { AccountProfileService } = require('./services/account-profile-service.cjs');
const { CardsService } = require('./services/cards-service.cjs');
const { AutoTradeEngine } = require('./services/auto-trade-engine.cjs'); // @strip(match)
const { CardFactoryService, CardFactoryMulti } = require('./services/card-factory-service.cjs'); // @strip(match)
const { eachAtOnce } = require('./services/wide.cjs');
const { PkGate } = require('./services/pk-gate.cjs');
const { NetRoutes } = require('./services/net-routes.cjs');
let pkGate = null;
function isDummyRoleId(roleId) {
  const def = (store.getSettings()?.accountRoleDefs || []).find(d => d.id === roleId);
  return /^dummy$/i.test(String(def?.name || '').trim());
}
// Fixed roles of 2026-12-12 (user): found by id or by name, added to the saved list when missing so
// an account can hold them. Keep in step with LOCKED in AccountRoles.jsx.
const LOCKED_ROLES = [
  { id: 'tournament', name: 'Turnuva', color: '#0091ff' },
  { id: 'spender', name: 'Harcayıcı', color: '#2e9e5b' },
  { id: 'dummy', name: 'Dummy', color: '#e93d82' }
];
function ensureLockedRoles() {
  const settings = store.getSettings() || {};
  const defs = settings.accountRoleDefs;
  if (!Array.isArray(defs)) return;
  const norm = n => String(n || '').trim().toLocaleLowerCase('tr-TR');
  const add = LOCKED_ROLES.filter(l => !defs.some(d => d.id === l.id || norm(d.name) === norm(l.name)));
  if (add.length) store.saveSettings({ ...settings, accountRoleDefs: [...defs, ...add] });
}
// the account's role as the Accounts page shows it: Main, 2. Main, its own role, or Side
// worked out once per change of the accounts / profile / settings (2026-12-16 profile: each call searched
// the 1146 accounts, called per account by Scout Avcısı's scan → ~1.3 M steps every 10 s)
let roleCache = { key: null, roles: null };
function accountRoleOf(id) {
  const key = `${store.revision('accounts')}:${store.revision('accountProfile')}:${store.revision('settings')}`;
  if (roleCache.key !== key) {
    const prof = store.getAccountProfile?.() || {};
    const defs = store.getSettings()?.accountRoleDefs;
    const roles = new Map();
    for (const a of store.getAccounts()) roles.set(a.id, a.role && (!Array.isArray(defs) || defs.some(d => d.id === a.role)) ? a.role : 'side');
    if (prof.secondMainId) roles.set(prof.secondMainId, 'main2');
    if (prof.realMainAccountId) roles.set(prof.realMainAccountId, 'main');
    roleCache = { key, roles };
  }
  return roleCache.roles.get(id) || 'side';
}
// (2026-12-14: the Dummy 25-at-once start is gone — Auto Play waits for its PK place without signing
// in, so a start is quick for every account; one after another keeps the order of the line)
async function startInGroups(items, idOf, fn) {
  const rank = new Map((pkGate ? pkGate.sortForStart(items.map(idOf)) : items.map(idOf)).map((id, i) => [id, i]));
  await eachAtOnce([...items].sort((a, b) => (rank.get(idOf(a)) ?? 0) - (rank.get(idOf(b)) ?? 0)), fn, 1);
}
const { FriendNetwork } = require('./services/friend-network.cjs');
const { MarketService } = require('./services/market-service.cjs');
const { ListingMove } = require('./services/listing-move.cjs');
const { GameSessions } = require('./services/game-sessions.cjs');
const { TurnstileFarm, chromeOpener, setTokenSource } = require('./services/http-login.cjs');
// The old browser Player Market (player-market-*.cjs) is kept on disk but no longer used.
const { PlayersService } = require('./services/players-service.cjs');
const { RostersService } = require('./services/rosters-service.cjs');
const { BagService } = require('./services/bag-service.cjs');
const { ShopService } = require('./services/shop-service.cjs');
const { LaborService } = require('./services/labor-service.cjs');
const { InjuryGuard, setGuard: setInjuryGuard } = require('./services/injury-guard.cjs');
const { ScoutHunter } = require('./services/scout-hunter.cjs'); // @strip(basic)
const { MatchControl } = require('./services/match-control.cjs'); // @strip(basic)
const { TournamentLive } = require('./services/tournament-live.cjs'); // @strip(basic)
const { normName: normInjuryName } = require('./services/injury-service.cjs');
const { DraftService } = require('./services/draft-service.cjs');
const { AutoDraftService } = require('./services/auto-draft.cjs');
const { syncMcpConfig } = require('./services/mcp-sync.cjs'); // @strip(match)
const { TournamentService } = require('./services/tournament-service.cjs');
const { TournamentLevelService } = require('./services/tournament-level-service.cjs'); // @strip(basic)
const { DailyRoutineService } = require('./services/daily-routine-service.cjs');
// Müşteri accounts (user 2026-12-12): switches on the Müşteri page, never saved; inert in the other editions
const customerGuard = require('./services/customer-guard.cjs');
const { createCustomerCards, OWN_SETTINGS: CUSTOMER_CARD_SETTINGS } = require('./services/customer-cards.cjs'); // @strip(pro,basic,match)
const { PvpService } = require('./services/pvp-service.cjs');
const { GoUpService } = require('./services/goup-service.cjs');
const { DailyBossService, EliteAscentService, ProfessionalService } = require('./services/proving-service.cjs');
const { OtsService } = require('./services/ots-service.cjs'); // @strip(basic)
const { SecretArenaService, normDifficulty, normLimits, DIFFS: SECRET_DIFFS } = require('./services/secret-arena-service.cjs');
const { OfficeService, MagicTeamService } = require('./services/office-service.cjs');
const { AllianceService } = require('./services/alliance-service.cjs');
const { GuildTaskService } = require('./services/guild-tasks.cjs');
const { Big3Auto } = require('./services/big3-auto.cjs');
const { SkillsService } = require('./services/skills-service.cjs');
const { TkTransferService } = require('./services/tk-transfer-service.cjs'); // @strip(match)
const { ApkTransferService } = require('./services/apk-transfer-service.cjs'); // @strip(match)
const { ValuePredictService } = require('./services/value-predict-service.cjs');
const { InjuryService } = require('./services/injury-service.cjs');
const { ActivateService } = require('./services/activate-service.cjs');
const { PropService } = require('./services/prop-service.cjs');
const { QuizService } = require('./services/quiz-service.cjs');
const { CheerService } = require('./services/cheer-service.cjs');
const { DailySlotService } = require('./services/daily-slot-service.cjs');
const { ChatService } = require('./services/chat-service.cjs');
const { BuyService } = require('./services/buy-service.cjs');
const { TradePricing } = require('./services/trade-pricing.cjs');
const { TowerService } = require('./services/tower-service.cjs');
const { SynthesisService } = require('./services/synthesis-service.cjs');
const { CardSheets } = require('./services/card-sheets.cjs'); // Kartlar sayfaları (user 2026-12-15)
const { AutoPlayStop, splitPvp } = require('./services/autoplay-stop.cjs'); // @strip(basic)
const { GameHealth } = require('./services/game-health.cjs');
const { watchAlerts } = require('./services/watch-alerts.cjs'); // @strip(basic,match)
const { EquipmentService } = require('./services/equipment-service.cjs');
const { SignupService } = require('./services/signup-service.cjs'); // @strip(basic)
const { DataCleanup } = require('./services/data-cleanup.cjs');
const PROFILE_REFRESH_MS = 30 * 60 * 1000;

let mainWindow;
let store;
let activity;
let registry;
let browserService;
let engine;
let scheduler; // @strip(basic)
let scout;
let trading;
let dailyRewards;
let gameEvents;
let social;
let accountProfile;
let cards;
let autoTrade;
let cardFactory; // Kart Fabrikası (user 2026-11-24)
// @strip-begin(match)
// Auto Trade for several targets (user 2026-11-28): the first target is the usual engine, every other
// target an engine of its own (not resumed after a restart); targetId -> AutoTradeEngine
const autoTradeExtra = new Map();
let autoTradeDeps = null;
function extraTradeEngine(targetId) {
  if (autoTradeExtra.has(targetId)) return autoTradeExtra.get(targetId);
  const st = Object.create(store);
  st.getAutoTrade2 = () => null;
  st.saveAutoTrade2 = () => {};
  const e = new AutoTradeEngine({ ...autoTradeDeps, store: st, onCycleEnd: null });
  e.pricing = autoTrade.pricing;
  e.lastConfig = autoTrade.lastConfig;
  autoTradeExtra.set(targetId, e);
  return e;
}
function extraTradeSnapshots() {
  return [...autoTradeExtra.entries()].map(([targetId, e]) => ({ targetId, ...e.snapshot() })).filter(x => x.run);
}
// @strip-end
let lastCardFactoryRevision = -1;
let market;
let listingMove;
let gameSessions;
let netRoutes;
let players;
let rosters;
let bag;
let shop;
let labor;
let injuryGuard;
let hunter;
let matchControl; // @strip(basic)
let tournamentLive; // @strip(basic)
let ots; // @strip(basic)
// Auto Play start batches running in the main process (accounts:start-many)
const startBatches = new Set();
const apBatchState = () => { try { emitState(); } catch {} };
let lastRostersRevision = -1;
let draft;
let autoDraft;
let pvp;
let goup;
let quiz;
let cheer;
let dailySlot;
let chat;
let goupDone = null;
let dailyBoss;
let activate;
let customerCards = null; // @strip(pro,basic,match)
let turnstileFarm = null;
let closeRouteFarms = () => {};
let firstCardsId = () => null; // the account of Kartlar page 1 (set up with the Cards services)
let props;
let eliteAscent;
let office;
let alliance;
let guildTasks;
let big3;
let magicTeam;
let magicDone = null;
let skills;
let bossDone = null;
let ascentDone = null;
let secretArena;
let secretDone = null;
let professional;
let tkTransfer;
let apkTransfer;
let apkDone = null;
let valuePredict;
let injuries;
let lastInjuryRevision = -1;
let tkDone = null;
let proDone = null;
let quizDone = null;
let buy;
// Auto Trade's pricing without the engine (Match and Cards: Scout Avcısı, Anestezi); null in the full edition
let tradePricing = null;
let tower;
let gameHealth;
let dataCleanup;
let synthesis;
let cardSheets = null; // Kartlar sayfaları: more Kartlar pages next to the first (user 2026-12-15)
let lastCardSheetsKey = null;
let customerSheets = null; // Müşteri › Kartlar pages (user 2026-12-20) // @strip(pro,basic,match)
let lastCustomerSheetsKey = null; // @strip(pro,basic,match)
let towerDone = null;
let autoBuyDone = null; // @strip(basic)
let pvpDone = null;
let lastVpRevision = -1;
let lastBuyRevision = -1;
let lastDraftRevision = -1;
let lastPlayersKey = null;
let tournament;
let tournamentLevel; // @strip(basic)
let dailyRoutine;
let equipment;
let signup; // @strip(basic)
let lastEquipmentRevision = -1;
let lastAutoTradeRevision = -1;
let lastAutoTradeExtraRev = -1;
let dataDir;
let systemLocale = 'en-US';
let pendingState = null;
// The page gets a new state only after it has taken the last one (app:state-ack), and at
// most every STATE_GAP_MS: with many accounts (PVP: a log line every few ms) states piled
// up in the page faster than it could draw them, until it ran out of memory and went white.
const STATE_GAP_MS = 250;
const STATE_ACK_WAIT_MS = 5000;
let stateInFlightAt = 0;   // when the last unanswered state was sent (0: none waiting)
let stateDirty = false;
let lastStateSentAt = 0;
let lastCardsKey = null;
let lastTradeRows = null;
let lastTradeScanning = null;
let lastActivityRevision = null;

function bundledTasksDir() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'default-tasks');
  return path.join(__dirname, '..', '..', 'default-tasks');
}
function taskDir() { return path.join(dataDir, 'tasks'); }
function sanitizeAccount(account) { if (!account) return null; const { passwordEncrypted, ...safe } = account; return safe; }

function snapshot({ incremental = false, force = false } = {}) {
  // a big part still in its gap is not even built (2026-12-16 profile: Market's 2.8 MB / 87 ms snapshot,
  // daily slots, bag, profile… were built 4 times a second only to be held back)
  const now = Date.now();
  const lz = (key, fn) => (incremental && !force && inGap(key, now) ? STATE_SKIP : fn());
  const cardKey = [store.revision('cards'), store.revision('cardRoles'), store.revision('cardMetadata'), JSON.stringify(cards.runtime)].join(':');
  const scanning = ['starting', 'running'].includes(trading.runtime.status);
  const tradeRowsChanged = lastTradeRows !== trading.rows; // the rows stay during a scan and change only when it ends
  const state = {
    accounts: customersUnderMain(store.getAccounts()).map(sanitizeAccount),
    tradeAccount: sanitizeAccount(store.getTradeAccount()),
    tasks: registry.list(),
    builtinTasks: Object.entries(BUILTIN_TASKS).map(([id, task]) => ({ id, name: task.name })), // @strip(basic,match)
    //@only(match) builtinTasks: Object.entries(BUILTIN_TASKS).filter(([id]) => ['pvp-arena', 'goup', 'market-claim', 'market-relist'].includes(id)).map(([id, task]) => ({ id, name: task.name })),
    schedules: store.getSchedules(), // @strip(basic)
    settings: store.getSettings(),
    runtime: engine.states(),
    accountProfile: lz('accountProfile', () => accountProfile.snapshot()),
    scout: scout.snapshot(),
    market: lz('market', () => market?.snapshot() || {}),
    listingMove: listingMove?.snapshot() || null,
    trading: {
      runtime: trading.snapshot()
    },
    // Draft › Ayarlar: role directions + Harcayıcı TK floor (shared with the Auto Trade form in the full edition)
    draftRoutes: draftRoutes(),
    rewards: lz('rewards', () => dailyRewards?.snapshot() || {}),
    tournament: lz('tournament', () => tournament?.snapshot() || { runtime: { status: 'idle' }, accounts: {}, events: [] }),
    tournamentLevel: tournamentLevel?.snapshot() || null, // @strip(basic)
    bag: lz('bag', () => bag?.snapshot() || null),
    shop: lz('shop', () => shop?.snapshot() || null),
    labor: lz('labor', () => labor?.snapshot() || null),
    injuryGuard: lz('injuryGuard', () => injuryGuard?.snapshot() || null),
    injuryViewer: injuryViewerState(),
    hunter: lz('hunter', () => hunter?.snapshot() || null), // @strip(basic)
    rotation: matchControl?.snapshot() || null, // @strip(basic)
    tournamentLive: tournamentLive?.snapshot() || null, // @strip(basic)
    ots: ots?.snapshot() || null, // @strip(basic)
    autoPlayPk: lz('autoPlayPk', () => pkGate ? pkGate.snapshot() : null),
    netRoutes: netRoutes?.snapshot() || null,
    apBatch: startBatches.size ? [...startBatches].reduce((o, r) => ({ running: true, done: o.done + r.done, total: o.total + r.total, started: o.started + r.started }), { running: true, done: 0, total: 0, started: 0 }) : null,
    dailyRoutine: lz('dailyRoutine', () => dailyRoutine?.snapshot({ withTasks: false }) || { selected: [], accounts: {} }),
    dailyTasks: lz('dailyTasks', () => dailyRoutine?.tasksSnapshot?.() || {}),
    customer: customerGuard.snapshot(), // @strip(pro,basic,match)
    customerCards: customerCards?.snapshot() || null, // @strip(pro,basic,match)
    pvp: pvp?.snapshot() || { running: false, run: null, lastReport: null },
    dailyBoss: dailyBoss?.snapshot() || { running: false, run: null, info: {}, bosses: [] },
    eliteAscent: eliteAscent?.snapshot() || { running: false, run: null, info: {} },
    office: office?.snapshot() || { info: {}, busy: [], auto: { coach: [], big3: {} } },
    guildTasks: lz('guildTasks', () => guildTasks?.snapshot() || null),
    big3: lz('big3', () => big3?.snapshot() || null),
    magicTeam: magicTeam?.snapshot() || { running: false, run: null, info: {} },
    skills: skills?.snapshot() || { busy: [] },
    professional: professional?.snapshot() || { running: false, run: null, info: {} },
    secretArena: { ...(secretArena?.snapshot() || { running: false, run: null, info: {} }), config: secretArenaConfig() },
    tkTransfer: lz('tkTransfer', () => tkTransfer?.snapshot() || { running: false, run: null, config: null, lastReport: null }), // @strip(match)
    tkLoop: lz('tkLoop', () => tkLoopView()), // @strip(match)
    apkTransfer: lz('apkTransfer', () => apkTransfer?.snapshot() || { running: false, run: null, config: null, lastReport: null }), // @strip(match)
    goup: goup?.snapshot() || { running: false, run: null, points: {}, event: null, lastReport: null },
    quiz: lz('quiz', () => quiz?.snapshot() || { running: false, run: null, bankSize: 0, lastReport: null }),
    cheer: cheer?.snapshot() || { busy: false, last: null },
    dailySlot: lz('dailySlot', () => dailySlot?.snapshot() || { running: false, rows: {}, lastRun: null }),
    signup: signup?.snapshot() || { running: false, rows: [] }, // @strip(basic)
    chatFeed: gameEvents?.chatFeed() || [],
    social: social?.snapshot() || { badges: {}, totals: { requests: 0, unread: 0, mail: 0 } },
    chat: chat?.snapshot() || { running: false, run: null, limits: { minIntervalSec: 11, maxText: 50 }, lastReport: null },
    tower: lz('tower', () => tower?.snapshot() || { running: false, run: null, lastReport: null }),
    gameHealth: gameHealth?.snapshot() || { down: false },
    maintenance: { mode: store?.getSettings?.()?.maintenanceStop || 'off', paused: maintenance.paused, backAt: maintenance.backAt },
    dataCleanup: dataCleanup?.snapshot() || null,
    globalPause: globalPauseSnapshot(),
    synthesis: synthesis?.snapshot() || { running: false, run: null, summary: {} },
    props: props?.snapshot() || { runs: {}, bags: {}, busy: [] },
    activate: activate?.snapshot() || { running: false, run: null, levels: [5, 4, 3, 2] },
    systemLocale,
    dataDir,
    taskDir: taskDir()
  };
  if (!incremental || tradeRowsChanged) state.trading.rows = trading.rowsSnapshot();
  if (!incremental || lastCardsKey !== cardKey) state.cards = cards.snapshot();
  if (cardSheets) { const k = cardSheets.key(); if (!incremental || lastCardSheetsKey !== k) { state.cardSheets = cardSheets.snapshot(); lastCardSheetsKey = k; } }
  if (customerSheets) { const k = customerSheets.key(); if (!incremental || lastCustomerSheetsKey !== k) { state.customerCardSheets = customerSheets.snapshot(); lastCustomerSheetsKey = k; } } // @strip(pro,basic,match)
  if (autoTrade && (!incremental || lastAutoTradeRevision !== autoTrade.revision)) { state.autoTrade2 = autoTrade.snapshot(); lastAutoTradeRevision = autoTrade.revision; } // @strip(match)
  //@only(match) if (tradePricing) state.autoTrade2 = { pricing: tradePricing.pricing };
  { const rev = [...autoTradeExtra.values()].reduce((n, e) => n + (e.revision || 0), 0) + autoTradeExtra.size * 1e9; if (!incremental || lastAutoTradeExtraRev !== rev) { state.autoTradeExtra = extraTradeSnapshots(); lastAutoTradeExtraRev = rev; } } // @strip(match)
  if (cardFactory && (!incremental || lastCardFactoryRevision !== cardFactory.revision)) { state.cardFactory = cardFactoryState(cardFactory.snapshot()); lastCardFactoryRevision = cardFactory.revision; } // @strip(match)
  // 640 players: sent when the list or the roles changed.
  const playersKey = players ? `${players.revision}:${store.revision('cardMetadata')}:${store.revision('cardRoles')}:${store.revision('cards')}` : null;
  if (players && (!incremental || lastPlayersKey !== playersKey)) { state.players = players.snapshot(); lastPlayersKey = playersKey; }
  if (rosters && (!incremental || lastRostersRevision !== rosters.revision)) { state.rosters = rosters.snapshot(); lastRostersRevision = rosters.revision; }
  if (injuries && (!incremental || lastInjuryRevision !== injuries.revision)) { state.injuries = injuries.snapshot(); lastInjuryRevision = injuries.revision; }
  if (valuePredict && (!incremental || lastVpRevision !== valuePredict.revision)) { state.valuePredict = valuePredict.snapshot(); lastVpRevision = valuePredict.revision; }
  if (buy && (!incremental || lastBuyRevision !== buy.revision)) { state.buy = buy.snapshot(); lastBuyRevision = buy.revision; }
  if (draft && (!incremental || lastDraftRevision !== draft.revision)) { state.draft = draft.snapshot(); lastDraftRevision = draft.revision; }
  if (autoDraft) state.autoDraft = autoDraft.snapshot();
  state.dailyBatch = dailyBatchSnapshot();
  if (equipment && (!incremental || lastEquipmentRevision !== equipment.revision)) { state.equipment = equipment.snapshot(); lastEquipmentRevision = equipment.revision; }
  if (!incremental || lastActivityRevision !== store.revision('activity')) state.activity = store.getActivity();
  lastCardsKey = cardKey;
  lastTradeRows = trading.rows;
  lastTradeScanning = scanning;
  lastActivityRevision = store.revision('activity');
  return state;
}

// Card Factory for the page (2026-12-17: the window froze after ~2.5 h; 47 x 670 KB = 31 MB a minute went
// to it): the targets were an array (and the first target's whole run once more on top), so every row
// change sent every row of every target. Now the targets go keyed by id, so only changed rows go as a
// patch (onlyChanged); the page puts the array back.
function cardFactoryState(s) {
  if (!s?.targets?.length) return s;
  const { targets, run, history, ...rest } = s;
  const byId = {}; for (const t of targets) byId[t.targetId] = t;
  return { ...rest, targetOrder: targets.map(t => t.targetId), targetsById: byId };
}

function emitState() {
  stateDirty = true;
  if (pendingState || !mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isLoading()) return;
  // Services can report several changes in the same event-loop turn. Send the
  // latest complete state once, avoiding repeated disk work and IPC cloning.
  const wait = Math.max(50, STATE_GAP_MS - (Date.now() - lastStateSentAt));
  pendingState = setTimeout(sendState, wait);
}

function sendState() {
  pendingState = null;
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isLoading()) return;
  // the page is still on the last one: the ack sends the next (a page that never answers,
  // e.g. while reloading, gets one again after STATE_ACK_WAIT_MS)
  if (stateInFlightAt && Date.now() - stateInFlightAt < STATE_ACK_WAIT_MS) return;
  stateDirty = false;
  lastStateSentAt = Date.now();
  const force = Date.now() - stateForceAt < STATE_FORCE_MS;
  sentJsonParts.length = 0;
  const state = onlyChanged(snapshot({ incremental: true, force }), { force });
  // a big part held back (or not built): look at it again when its turn comes, even if nothing else changes
  if ((stateHeld.size || stateLazy.size) && !stateRecheck) { stateRecheck = setTimeout(() => { stateRecheck = null; emitState(); }, BIG_STATE_GAP_MS); stateRecheck.unref?.(); }
  if (!Object.keys(state).length) return; // nothing changed: no IPC, no page render
  stateInFlightAt = Date.now();
  // Sent as ONE JSON string built from the parts' JSON made for the comparison anyway (2026-12-03
  // renderer profile: ~60% of the page's time went into copying the state object — the IPC clone and
  // then the contextBridge copy into the page; a string crosses both almost for free and the page
  // parses it natively).
  const parts = [];
  for (let i = 0; i < sentJsonParts.length; i += 2) parts.push(`${JSON.stringify(sentJsonParts[i])}:${sentJsonParts[i + 1]}`);
  sentJsonParts.length = 0;
  parts.push(`"__seq":${++stateSeq}`);
  mainWindow.webContents.send('app:state', `{${parts.join(',')}}`);
}

// Only the parts of the state that changed since the last send (user 2026-11-24: the mouse wheel
// stuck, moved a little or not at all). Every send carried ~1.5 MB — settings with the old reports
// (~490 KB), the daily routine of every account, the Tower / APK / TK reports… — several times a
// second, and the page spent ~100 ms on each, so wheel turns were lost. The page merges a state
// into the one it has (a part that is not sent stays as it was). A bootstrap (full state, page
// (re)load) starts the comparison again.
//
// 2026-12-03 (same complaint again, 1146 accounts): the comparison itself had become the problem.
// Every state stringified ~25 MB (Office 10.8 MB, Quiz 2.5 MB, settings 2.1 MB, daily routine
// 2 MB, Market / Injury guard 1.2 MB each…) and Office deep-copied its 10.8 MB on each snapshot:
// ~57% of the main thread, which also passes the mouse wheel to the page. Now:
// - parts with a cheap version (settings, accounts, schedules, Office) are compared by version;
// - a part over BIG_STATE_BYTES is compared (and sent) at most every BIG_STATE_GAP_MS; the latest
//   value is held meanwhile, and a user action (any IPC call) lets the next state send it at once.
//
// 2026-12-16 (lag + the page's memory growing to 2.6 GB over hours, 1146 accounts): 35 MB went to the
// page every 15 s — the daily task lists of every account (1.6 MB) and Card Factory (600 KB) about once
// a second, each parsed and drawn again by the page. Now a big plain object goes as a PATCH: only its
// entries that changed (nested: a big entry is split again), {"__patch":1,"from":<seq of the value it
// changes>,"set":{…},"del":[…]}; the page applies it to the value it has (state-patch.mjs) and asks for
// the whole part again (app:state-resync) when it does not have that value. Unchanged entries keep
// their objects on the page, so memoised rows are not drawn again. A part over 1 MB is looked at every
// 3 s instead of every second.
const lastSentJson = new Map();
const lastSentTree = new Map();   // key -> { json, subs? } of the value last sent (for the patches)
const lastSentSeq = new Map();    // key -> number of the message that carried it
const lastSentVersion = new Map();
const lastCheckedAt = new Map();
const stateHeld = new Map();
const stateLazy = new Set();      // big parts skipped in their gap (not built): looked at again after it
const STATE_SKIP = Symbol('stateSkip');
const BIG_STATE_BYTES = 100_000;
const BIG_STATE_GAP_MS = 1000;
const HUGE_STATE_BYTES = 1_000_000;
const HUGE_STATE_GAP_MS = 3000;
const NO_PATCH = new Set(['trading', 'cards']); // merged specially by the page
const STATE_FORCE_MS = 1500;
function bigGap(key) { return (lastSentJson.get(key)?.length || 0) > HUGE_STATE_BYTES ? HUGE_STATE_GAP_MS : BIG_STATE_GAP_MS; }
function inGap(key, now) { return (lastSentJson.get(key)?.length || 0) > BIG_STATE_BYTES && now - (lastCheckedAt.get(key) || 0) < bigGap(key); }
const { stateNode, statePatch } = require('./services/state-diff.cjs');
function forgetSent(key) { lastSentJson.delete(key); lastSentTree.delete(key); lastSentSeq.delete(key); lastSentVersion.delete(key); lastCheckedAt.delete(key); }
let stateForceAt = 0;
let stateRecheck = null;
const STATE_VERSIONS = {
  settings: () => store.revision('settings'),
  schedules: () => store.revision('schedules'),
  accounts: () => store.revision('accounts'),
  office: () => office?.version?.(),
  ots: () => ots?.version?.(), // @strip(basic)
  // the task lists change only with the saved routine data, not with each step of a run
  dailyTasks: () => `${store.revision('dailyRoutine')}:${dailyRoutine?.cycle?.() || ''}`
};
function resetStateDiff() { lastSentJson.clear(); lastSentTree.clear(); lastSentSeq.clear(); lastSentVersion.clear(); lastCheckedAt.clear(); stateHeld.clear(); stateLazy.clear(); }
function onlyChanged(state, { force = false } = {}) {
  const now = Date.now();
  const seq = stateSeq + 1; // the number the message with these parts gets (sendState / app:refresh)
  for (const key of new Set([...Object.keys(state), ...stateHeld.keys()])) {
    let value = key in state ? state[key] : stateHeld.get(key);
    // trading carries its rows only when they changed: keep held rows under a newer runtime
    if (key === 'trading' && stateHeld.has(key) && key in state) value = { ...stateHeld.get(key), ...state[key] };
    delete state[key];
    if (value === STATE_SKIP) { stateLazy.add(key); continue; }
    stateLazy.delete(key);
    const version = STATE_VERSIONS[key]?.();
    if (version !== undefined && lastSentJson.has(key) && lastSentVersion.get(key) === version) { stateHeld.delete(key); continue; }
    if (!force && inGap(key, now)) { stateHeld.set(key, value); continue; }
    stateHeld.delete(key);
    lastCheckedAt.set(key, now);
    if (version !== undefined) lastSentVersion.set(key, version);
    const json = JSON.stringify(value ?? null);
    if (lastSentJson.get(key) === json) continue;
    const prev = lastSentTree.get(key);
    const node = NO_PATCH.has(key) ? { json } : stateNode(value, json);
    let out = json;
    if (prev?.subs && node.subs && lastSentSeq.has(key)) {
      const patch = statePatch(node, prev, lastSentSeq.get(key));
      if (patch.length < json.length / 2) out = patch;
    }
    lastSentJson.set(key, json);
    lastSentTree.set(key, node);
    lastSentSeq.set(key, seq);
    state[key] = value;
    sentJsonParts.push(key, out);
  }
  return state;
}
// The JSON of the parts onlyChanged() picked, so the send reuses it (see sendState).
const sentJsonParts = [];
// Every state / refresh reply is numbered: the page drops a part older than one it already has
// (2026-12-03: a Market scan stayed "Scanning" forever — a state held back on the page during a
// scroll / the 1 s render gap was applied AFTER the newer refresh reply, and the main side, which
// had already sent the final state with the refresh, never sent it again).
let stateSeq = 0;

function onStateAck() {
  stateInFlightAt = 0;
  if (stateDirty) emitState();
}


// Auto Trade asks for the user (an error, a market listing, the end of a run): bring
// the window forward when minimized, flash the taskbar and show a Windows notification.
// A finished automation gets a Windows notification (Auto Trade has its own "done").
// Driven by the summary entry each service writes to Activity when it ends.
const DONE_NOTES = {
  'tw.summary': p => ({ tr: ['Kule bitti', `${p.count} hesap · ${p.wins} galibiyet`], en: ['Tower finished', `${p.count} account(s) · ${p.wins} win(s)`] }),
  'pvp.summary': p => ({ tr: ['PVP bitti', `${p.done}/${p.total} hesap tamamladı · ${p.played} maç`], en: ['PVP finished', `${p.done}/${p.total} account(s) done · ${p.played} match(es)`] }),
  'gu.summary': p => ({ tr: ['Go-up bitti', `${p.done}/${p.total} hesap tamamladı · ${p.played} maç`], en: ['Go-up finished', `${p.done}/${p.total} account(s) done · ${p.played} match(es)`] }),
  'qz.summary': p => ({ tr: ['Daily Quiz bitti', `${p.done}/${p.total} hesap tamamladı`], en: ['Daily Quiz finished', `${p.done}/${p.total} account(s) done`] }),
  'sy.done': p => ({ tr: ['Sentez bitti', `${p.ok} başarılı · ${p.fail} başarısız`], en: ['Synthesis finished', `${p.ok} success · ${p.fail} failed`] }),
  'mk.relistDone': p => ({ tr: ['Tekrar listeleme bitti', `${p.listed} listelendi · ${(p.failed || 0) + (p.removedNotListed || 0)} sorunlu`], en: ['Relist finished', `${p.listed} listed · ${(p.failed || 0) + (p.removedNotListed || 0)} with problems`] }),
  'so.newMessage': p => ({ tr: ['Yeni mesaj', `${p.from} · ${p.count} okunmamış`], en: ['New message', `${p.from} · ${p.count} unread`] }),
  'so.newRequest': p => ({ tr: ['Yeni arkadaşlık isteği', `${p.from}`], en: ['New friend request', `${p.from}`] }),
  'bo.summary': p => ({ tr: ['Daily Boss bitti', `${p.done}/${p.total} hesap · ${p.played} maç · ${p.won} galibiyet`], en: ['Daily Boss finished', `${p.done}/${p.total} account(s) · ${p.played} match(es) · ${p.won} won`] }),
  'tk.doneTarget': p => ({ tr: ['TK aktarımı bitti', `${p.tk} TK aktarıldı · ${p.apk} APK harcandı`], en: ['TK transfer finished', `${p.tk} TK transferred · ${p.apk} APK spent`] }),
  'tk.apkOut': p => ({ tr: ['APK bitti · TK aktarımı durdu', `${p.tk} TK aktarıldı · ${p.apk} APK harcandı`], en: ['APK ran out · TK transfer stopped', `${p.tk} TK transferred · ${p.apk} APK spent`] }),
  'tk.noListings': p => ({ tr: ['TK aktarımı durdu · uygun ilan kalmadı', `${p.tk} TK aktarıldı · ${p.apk} APK harcandı`], en: ['TK transfer stopped · no usable listing left', `${p.tk} TK transferred · ${p.apk} APK spent`] }),
  'tk.summaryError': p => ({ tr: ['TK aktarımı hatayla durdu', `${p.tk} TK aktarıldı · ${p.apk} APK harcandı`], en: ['TK transfer stopped with an error', `${p.tk} TK transferred · ${p.apk} APK spent`] }),
  'pf.summary': p => ({ tr: ['Professional bitti', `${p.done}/${p.total} hesap · ${p.played} maç · ${p.won} galibiyet`], en: ['Professional finished', `${p.done}/${p.total} account(s) · ${p.played} match(es) · ${p.won} won`] }),
  'ea.summary': p => ({ tr: ['Elite Ascent bitti', `${p.done}/${p.total} hesap · ${p.played} maç · ${p.won} galibiyet`], en: ['Elite Ascent finished', `${p.done}/${p.total} account(s) · ${p.played} match(es) · ${p.won} won`] }),
  'ac.summary': p => ({ tr: ['Kart aktivasyonu bitti', `${p.count} aktif edildi · ${p.failed} başarısız`], en: ['Card activation finished', `${p.count} activated · ${p.failed} failed`] }),
  'cs.summary': p => ({ tr: ['Chat bitti', `${p.sent} mesaj gönderildi · ${p.failed} başarısız`], en: ['Chat finished', `${p.sent} message(s) sent · ${p.failed} failed`] })
};
function notifyDone(entry) {
  const make = DONE_NOTES[entry?.code];
  if (!make || !Notification.isSupported()) return;
  try {
    const tr = !['en', 'fil'].includes(store?.getSettings()?.language || 'tr');
    const [title, body] = make(entry.params || {})[tr ? 'tr' : 'en'];
    const n = new Notification({ title, body });
    n.on('click', () => showMainWindow());
    n.show();
  } catch {}
}

function autoTradeAttention(kind, text) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isFocused()) mainWindow.flashFrame(true);
    }
    if (Notification.isSupported()) {
      const tr = !['en', 'fil'].includes(store?.getSettings()?.language || 'tr');
      const titles = { error: tr ? 'Auto Trade durdu' : 'Auto Trade stopped', listing: tr ? 'Auto Trade: pazara listeleme' : 'Auto Trade: market listing', roleAsk: tr ? 'Auto Trade: seçimini bekliyor' : 'Auto Trade: waiting for your choice', draftTurn: tr ? 'Draft: sıra sende' : 'Draft: your turn', done: tr ? 'Auto Trade bitti' : 'Auto Trade finished', conflict: tr ? 'Auto Trade: hesaplar kullanımda' : 'Auto Trade: accounts in use', autoPlayStop: tr ? 'Auto Play durduruldu (günlük saat)' : 'Auto Play stopped (daily time)', watchAlert: tr ? 'İzleme listesi: değer değişimi' : 'Watch list: value change', buyNoFunds: tr ? 'Auto Buy durdu' : 'Auto Buy stopped', buyCannot: tr ? 'Auto Buy: oyuncu alınamadı' : 'Auto Buy: could not buy', buyError: tr ? 'Auto Buy durdu' : 'Auto Buy stopped', maintStop: tr ? 'Oyun bakımda' : 'Game under maintenance', maintBack: tr ? 'Oyun geri geldi' : 'The game is back' };
      const bodies = { maintStop: tr ? 'Oyuna ulaşılamıyor · bütün otomasyonlar durduruldu' : 'The game cannot be reached · every automation is stopped', maintBack: tr ? 'Otomasyonlar durdurulmuş bekliyor · Devam ettir ile başlat' : 'The automations are stopped · start them with Resume', roleAsk: tr ? `${text} · rolü iki yönlü: karta mı çevrilsin, satılabilir mi kalsın?` : `${text} · roles both ways: card or Satılabilir?`, listing: tr ? `${text} kadrosu doldu · hangi oyuncuların listeleneceğini seç` : `${text}'s roster is full · choose players to list`, done: tr ? 'Tüm hesaplar tamamlandı' : 'All accounts are done', draftTurn: tr ? `${text} seçim yapacak · 30 saniye` : `${text} picks now · 30 seconds`, autoPlayStop: tr ? `${text} hesapta Auto Play durduruldu · turnuva öncesi` : `Auto Play stopped on ${text} account(s) · before the tournament`, watchAlert: text, buyNoFunds: tr ? `Hesapların ${text} miktarı yetersiz` : `The accounts do not have enough ${text}`, buyCannot: tr ? `${text} · hiçbir hesap alamadı (kadroda var / bakiye yetersiz) · tarama sürüyor` : `${text} · no account could buy it (already owned / not enough funds) · still scanning` };
      const n = new Notification({ title: titles[kind] || 'Auto Trade', body: bodies[kind] || String(text || '') });
      n.on('click', () => { if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.show(); mainWindow.focus(); } });
      n.show();
    }
  } catch {}
}

// Draft › Ayarlar (user 2026-12-31): which roles go to Main (Side → Main) and which stay on the sides
// (Main → Side), and the Harcayıcı TK floor. The full edition keeps them in Auto Trade's form (changing
// one page changes the other); Match and Cards, without Auto Trade, in the settings.
const DRAFT_ROUTE_KEYS = ['sideToMainRoleIds', 'mainToSideRoleIds', 'spenderMinTk'];
function draftRoutes() {
  const src = autoTrade ? (autoTrade.lastConfig || {}) : (store?.getSettings()?.draftRoutes || {});
  return Object.fromEntries(DRAFT_ROUTE_KEYS.filter(k => src[k] != null).map(k => [k, src[k]]));
}
function saveDraftRoutes(patch) {
  const ids = v => Array.isArray(v) ? v.filter(x => typeof x === 'string') : undefined;
  const clean = {};
  if (ids(patch.sideToMainRoleIds)) clean.sideToMainRoleIds = ids(patch.sideToMainRoleIds);
  if (ids(patch.mainToSideRoleIds)) clean.mainToSideRoleIds = ids(patch.mainToSideRoleIds);
  if (patch.spenderMinTk != null) clean.spenderMinTk = Math.max(0, Math.floor(Number(patch.spenderMinTk) || 0));
  if (autoTrade) { autoTrade.saveDraft(clean); autoTrade.revision = (autoTrade.revision || 0) + 1; }
  else store.saveSettings({ ...store.getSettings(), draftRoutes: { ...(store.getSettings()?.draftRoutes || {}), ...clean } });
  emitState();
  return draftRoutes();
}

// A drafted row carries the role Auto Draft gave it (user 2026-12-11: a Stok player the role list knew
// only by its draft id was listed at the Satılabilir price): Auto Trade's pricing takes that role
function draftRowStok(row) {
  if (!row?.role) return undefined;
  const role = (store.getCardRoles?.() || []).find(r => r.id === row.role);
  return role ? /^sto(k|ck)/i.test(String(role.name).trim()) : undefined;
}

// Systems that would clash with Auto Trade on the selected accounts.
// PVP page: whatever runs on the chosen accounts (Auto Play) is stopped first, so it
// does not start other matches, and started again when PVP is over.
// PVP and Auto Buy connect the accounts to the game, so whatever runs on them
// (Auto Play) is stopped first and started again when they are over.
// `taskName` / `prefix` name the service in the logs (e.g. 'PVP' / 'pvp').
// An Auto Play waiting to be started again belongs to the LAST service that paused the account
// (2026-12-06: a TK transfer that ended was still starting Auto Play on 1000 Kartc accounts one group
// after the other while the next TK transfer was using them → Auto Play signed in and the trades
// failed). A newer pause takes the waiting restart over; the older one then skips that account.
// 2026-12-28 (user: "PVP devam ederken durduk yere autoplayleri başlattı", Tower too): the newer pause
// taking the restart over was wrong when the newer service ends FIRST: Auto Buy / Card Factory / Tower
// borrowed a PVP account for a minute and, when done, started its Auto Play in the middle of PVP. Now
// every service holding the account is remembered and Auto Play comes back when the LAST one lets go.
const pendingAutoPlay = new Map(); // accountId -> { r, holders: Set<token> }
async function pauseTasksFor(accountIds, taskName, prefix, { keepSocket = false } = {}) {
  const resume = [];
  const token = Symbol(taskName);
  const pausedAt = Date.now(); // a user Stop after this wins over the resume below
  const name = id => store.getAccounts().find(a => a.id === id)?.name || '';
  for (const id of accountIds) {
    const worker = engine.workers.get(id);
    const prepared = engine.prepared.get(id);
    const active = worker && ['running', 'preparing', 'starting'].includes(worker.status) ? worker : prepared;
    const waiting = pendingAutoPlay.get(id);
    if (!active && waiting) { waiting.holders.add(token); resume.push(waiting.r); continue; }
    if (!active) continue;
    // Auto Trade with "keep Auto Play": Quick Play over its own socket does not clash with Auto
    // Trade's connection, only the browser fallback (one game page per account) does
    if (keepSocket && worker === active && worker.status === 'running' && worker.mode !== 'browser') continue;
    resume.push({ accountId: id, taskId: active.taskId, taskName: active.taskName, visibleBrowser: Boolean(active.visibleBrowser), config: active.config || null });
  }
  for (const r of resume) {
    const w = pendingAutoPlay.get(r.accountId);
    if (w && w.r === r) w.holders.add(token);
    else pendingAutoPlay.set(r.accountId, { r, holders: new Set([token]) }); // Auto Play was running: a fresh wait
  }
  // all of them at once (user 2026-11-12)
  await engine.stopMany(resume.map(r => r.accountId), { reason: `Stopped for ${taskName}`, quiet: true });
  for (const r of resume) activity.add({ level: 'info', accountId: r.accountId, accountName: name(r.accountId), taskName, code: `${prefix}.pausedTask`, params: { task: r.taskName || '' }, message: `${r.taskName} stopped for ${taskName}` });
  // `only`: just these accounts now (Toplu Başlat brings each account back when its last system is
  // over); every account is brought back once
  const back = new Set();
  return async (only = null) => {
    let list = resume.filter(r => !back.has(r.accountId) && (!only || only.includes(r.accountId)));
    list.forEach(r => back.add(r.accountId));
    // an account Secret Arena took over (queued start) gets its Auto Play back when ITS Secret Arena
    // run is over, not now (it would play Quick Play next to Secret Arena)
    if (taskName !== 'Secret Arena') {
      const held = list.filter(r => secretArena?.usesAccount?.(r.accountId));
      for (const r of held) deferredAutoPlay.set(r.accountId, () => startOne(r));
      if (held.length) list = list.filter(r => !held.includes(r));
    }
    // one after another: Auto Play now waits for its PK place without signing in, so a start is quick
    // (the 25-at-once Dummy start of 2026-11-25 is gone, user 2026-12-14)
    await startInGroups(list, r => r.accountId, startOne);
  };
  async function startOne(r) {
    const since = pausedAt;
    {
      try {
        // another service still holds the account: Auto Play comes back when that one is over
        const w = pendingAutoPlay.get(r.accountId);
        if (!w || !w.holders.has(token)) return;
        w.holders.delete(token);
        if (w.holders.size) return;
        pendingAutoPlay.delete(r.accountId);
        if (engine.stoppedByUserSince(r.accountId, since)) return;
        await engine.startAccount(r.accountId, r.taskId, { visibleBrowser: r.visibleBrowser, forceFresh: false, config: r.config, since });
        activity.add({ level: 'success', accountId: r.accountId, accountName: name(r.accountId), taskName, code: `${prefix}.resumedTask`, params: { task: r.taskName || '' }, message: `${r.taskName} started again` });
      } catch (error) {
        // another service paused the account while its Auto Play was starting (2026-12-10 19:55: Toplu
        // Başlat stopped every account, 431 "could not start again: aborted"): the restart is that
        // service's now (it took the waiting restart over), nothing is lost
        const taken = pendingAutoPlay.get(r.accountId);
        if ((error?.name === 'AbortError' || /abort/i.test(error?.message || '')) && taken && !taken.holders.has(token)) return;
        activity.add({ level: 'error', accountId: r.accountId, accountName: name(r.accountId), taskName, code: `${prefix}.resumeFailed`, params: { task: r.taskName || '', error: error.message }, message: `${r.taskName} could not start again: ${error.message}` });
      }
    }
  }
}
// Auto Play restarts another service handed over to Secret Arena (accountId -> start())
const deferredAutoPlay = new Map();
async function flushDeferredAutoPlay(ids = null) {
  const list = (ids || [...deferredAutoPlay.keys()]).filter(id => deferredAutoPlay.has(id)).map(id => { const fn = deferredAutoPlay.get(id); deferredAutoPlay.delete(id); return { id, fn }; });
  if (list.length) await startInGroups(list, x => x.id, x => x.fn());
}

// What an account is busy with right now, for Secret Arena's queued start (in memory only: read on
// every tick of its one shared timer). A service row that is not final holds the account; then a
// running / preparing Auto Play.
const JOB_FINAL = new Set(['done', 'finished', 'stopped', 'error', 'salaryCap', 'inactive', 'noAttempts', 'locked', 'eliminated', 'champion', 'needPick', 'hofDone', 'cleared', 'stopLimit', 'weeklyDone', 'claimed', 'pkLimit', 'already', 'askUser']);
function accountJob(id) {
  const jobs = [[dailyBoss, 'boss'], [eliteAscent, 'ascent'], [professional, 'pro'], [magicTeam, 'magic'], [tower, 'tower'], [pvp, 'pvp'], [goup, 'goup'], [quiz, 'quiz']];
  for (const [svc, job] of jobs) {
    const row = svc?.run?.accounts?.[id];
    if (!row || JOB_FINAL.has(row.status)) continue;
    if (svc === tower ? svc.controllers?.size > 0 : Boolean(svc.controller)) return { job };
  }
  const w = engine?.workers?.get(id);
  if ((w && ['running', 'preparing', 'starting'].includes(w.status)) || engine?.prepared?.has(id)) return { job: 'autoplay' };
  return null;
}
const secretArenaBusy = {
  of: accountJob,
  // Auto Play starts no new match while the account waits (its running match is not cut)
  holdAutoPlay: id => {
    let release = null;
    const held = new Promise(resolve => { release = resolve; });
    return engine.hold(id, () => held, 'secretArena') ? release : null;
  },
  pauseAutoPlay: async id => { const resume = await pauseTasksFor([id], 'Secret Arena', 'sa'); return () => resume(); }
};
// @strip-begin(basic)
// OTS (user 2026-12-03): ~6 min before a round ONLY the taking-part accounts stop what they run —
// Auto Play (pauseTasksFor, per account), their rows of Daily Boss / Elite Ascent / Professional /
// Magic Team / Secret Arena (stopAccounts: the run goes on for the others) and of Tower (stop(ids)).
// The tournament (registration, its matches, MP rotation) is never touched. PVP / Go-up / Quiz run
// as one job and are left alone (an account still in such a match is refused by the queue and tried
// again). resume() gives each account back what it ran; a service whose run is still going takes
// the rows back (Toplu Başlat feed) or starts them again when that run is over.
async function pauseForOts(ids) {
  const set = new Set(ids);
  const back = [];
  const note = (level, code, params, message) => activity.add({ level, accountId: null, accountName: '', taskName: 'OTS', code, params, message });
  const proving = [[dailyBoss, 'Daily Boss', 'bo', p => { bossDone = p; }, () => bossDone], [eliteAscent, 'Elite Ascent', 'ea', p => { ascentDone = p; }, () => ascentDone], [professional, 'Professional', 'pf', p => { proDone = p; }, () => proDone], [magicTeam, 'Magic Team', 'mt', p => { magicDone = p; }, () => magicDone], [secretArena, 'Secret Arena', 'sa', p => { secretDone = p; }, () => secretDone]];
  for (const [svc, label, prefix, setDone, getDone] of proving) {
    const plan = svc?.stopAccounts?.(ids) || {};
    if (!Object.keys(plan).length) continue;
    back.push([label, async () => {
      if (svc.readdAccounts?.(plan)) return;
      if (svc.snapshot().running) await getDone()?.catch(() => {});
      if (svc.snapshot().running) throw new Error(`${label} is running again · start these accounts by hand`);
      if (label === 'Secret Arena') startSecretArenaManual(plan); else await startProvingManual(svc, plan, label, prefix, setDone);
    }]);
  }
  const tw = tower?.snapshot();
  if (tw?.running) {
    const active = Object.values(tw.run?.accounts || {}).filter(r => set.has(r.accountId) && !['done', 'finished', 'stopped', 'error', 'salaryCap'].includes(r.status)).map(r => r.accountId);
    if (active.length) {
      tower.stop(active);
      back.push(['Kule', async () => {
        if (tower.snapshot().running) await towerDone?.catch(() => {});
        if (tower.snapshot().running) throw new Error('Tower is running again · start these accounts by hand');
        await startTower(active, { carry: true });
      }]);
    }
  }
  for (const [service] of back) note('info', 'ots.servicePaused', { service, task: 'OTS' }, `${service} stopped for OTS`);
  const resumeAutoPlay = await pauseTasksFor(ids, 'OTS', 'ots');
  return async () => {
    await resumeAutoPlay();
    // a service waits for its own run to end: in the background, the Auto Play above is not held up
    for (const [service, start] of back) {
      Promise.resolve().then(start)
        .then(() => note('success', 'ots.serviceResumed', { service, task: 'OTS' }, `${service} started again`))
        .catch(error => note('error', 'ots.serviceResumeFailed', { service, task: 'OTS', error: error.message }, `${service} could not start again: ${error.message}`));
    }
  };
}
// accounts whose Auto Play runs / prepares now (in memory)
const autoPlayIdsOf = ids => ids.filter(id => { const w = engine?.workers?.get(id); return (w && ['running', 'preparing', 'starting'].includes(w.status)) || engine?.prepared?.has(id); });
// @strip-end
// Secret Arena by hand (user 2026-12-03): accounts busy with another job are queued, each one
// starts the moment it is free (see SecretArenaService.runAndWait).
// ---------- More accounts for a run that is going (user 2026-12-25) ----------
// "an account stopped with an error, or I want to add one: I had to stop everything or wait for the
// end". A Start while the mode runs brings the ticked accounts in: new ones and the ones whose part
// is over (error, stopped, done) start at once, one still working is left alone. Auto Play steps
// aside on them and comes back when each is over.
const runExtras = new Map(); // key → Map id → resume
function openFeed(ids) { const { Feed } = require('./services/wide.cjs'); return new Feed(ids, { auto: true }); }
function extraDone(key, id) { const m = runExtras.get(key); const r = m?.get(id); if (r) { m.delete(id); r([id]).catch(() => {}); } }
function extrasOver(key) { const m = runExtras.get(key); if (!m) return; runExtras.delete(key); const all = [...new Set(m.values())]; for (const r of all) r().catch(() => {}); }
async function addToRun(key, svc, ids, label, prefix, add) {
  const feed = svc._feed;
  if (!feed?.auto) throw new Error(`${label} is already running (inside Toplu Başlat or a schedule): add the accounts there or wait for it to end.`);
  const fresh = ids.filter(id => !feed.has(id));
  if (!fresh.length) return { ...svc.snapshot(), added: { added: 0, busy: ids.length } };
  const resume = await pauseTasksFor(fresh, label, prefix);
  const res = add(fresh);
  if (!res) { await resume().catch(() => {}); throw new Error(`${label} is just ending: start again in a moment.`); }
  let m = runExtras.get(key);
  if (!m) runExtras.set(key, m = new Map());
  for (const id of res.added) m.set(id, resume);
  const notAdded = fresh.filter(id => !res.added.includes(id));
  if (notAdded.length) resume(notAdded).catch(() => {});
  activity.add({ level: 'info', accountId: null, accountName: '', taskName: label, code: 'run.added', params: { n: res.added.length, busy: ids.length - res.added.length }, message: `${res.added.length} account(s) added to the running ${label}` });
  emitState();
  return { ...svc.snapshot(), added: { added: res.added.length, busy: ids.length - res.added.length } };
}

function startSecretArenaManual(plan) {
  if (!Object.keys(plan || {}).length) throw new Error('Select at least one account.');
  if (secretArena.snapshot().running) return addToRun('secret', secretArena, Object.keys(plan), 'Secret Arena', 'sa', ids => secretArena.addAccounts(Object.fromEntries(ids.map(id => [id, plan[id]]))));
  secretDone = secretArena.runAndWait(plan, { source: 'manual', busy: secretArenaBusy, onAccountDone: id => { flushDeferredAutoPlay([id]).catch(() => {}); extraDone('secret', id); } })
    .catch(() => {}).finally(() => { flushDeferredAutoPlay().catch(() => {}); extrasOver('secret'); });
  return secretArena.snapshot();
}

// A scheduled task stops every service working on its accounts — Auto Trade, Auto Buy,
// Tower, PVP — and starts them again afterwards (Auto Play is handled by the scheduler).
// Each stopped service first finishes, which also gives back the Auto Play it had
// paused, so the scheduler then stops that Auto Play too and restores it in order.
// skipAutoBuy (a buy / listing of Auto Buy): Auto Buy itself goes on, and services that never
// sign in (PVP, Go-up, Quiz: cookie only, not kicked by a sign-in) are left alone.
async function pauseServicesFor(accountIds, taskName, { prefix = 'sc', logTask = 'Schedule', skipAutoBuy = false, skipFactory = false } = {}) {
  const ids = new Set(accountIds);
  const overlap = list => (list || []).some(id => ids.has(id));
  const resume = [];
  const note = (level, code, service, extra = {}) => activity.add({ level, accountId: null, accountName: '', taskName: logTask, code, params: { service, task: taskName, ...extra }, message: `${service} · ${code}` });
  // @strip-begin(match)
  const at = autoTrade.snapshot().run;
  if (at && ['running', 'paused', 'awaitingListing', 'awaitingRole', 'stopping'].includes(at.status) && overlap(at.config?.accountIds)) {
    // a quick buy / listing / fire by hand on an account Auto Trade is not on right now: Auto
    // Trade only waits for that account (user 2026-11-06,
    // the whole run stopped for every listing / fire by hand)
    if (prefix === 'ab' && autoTrade.holdAccounts && ![...ids].some(id => autoTrade.usesAccount(id))) {
      const release = autoTrade.holdAccounts([...ids]);
      resume.push(['Auto Trade', async () => release()]);
    } else {
      // paused stays paused afterwards; a run the user stops meanwhile stays stopped (user 2026-11-08)
      const wasPaused = at.status === 'paused';
      await autoTrade.stop({ hard: false });
      resume.push(['Auto Trade', () => autoTrade.resumeAfterTask({ paused: wasPaused })]);
    }
  }
  const cf = cardFactory?.snapshot();
  // the whole multi-target config, not the first target's run (2026-12-27: every pause / restart
  // started again with the first target's share only, split in two again: 502 -> 253 -> ... -> 9 sides)
  const cfIds = [...(cf?.config?.targetIds || []), ...(cf?.config?.sideIds || []), ...(cf?.targets || []).flatMap(t => [t.targetId, ...(t.run?.config?.sideIds || [])])];
  if (!skipFactory && cf?.running && overlap(cfIds)) {
    const cfg = cf.config || cf.run.config;
    cardFactory.stop({ keepEnd: true });
    await cardFactory.done?.catch(() => {});
    resume.push(['Kart Fabrikası', () => cardFactory.start(cfg)]);
  }
  // @strip-end
  // @strip-begin(basic,match)
  const ab = buy.snapshot();
  if (!skipAutoBuy && ab.auto?.status === 'running' && overlap(ab.config?.accountOrder)) {
    const options = { accountIds: ab.config.accountOrder, intervalSec: ab.config.intervalSec };
    buy.stopAuto();
    await (autoBuyDone || buy.done)?.catch(() => {});
    resume.push(['Auto Buy', () => startAutoBuy(options)]);
  }
  // @strip-end
  // Toplu Başlat (user 2026-12-12: PVP stops every match mode, the batch goes on where it was
  // after): stopped as a whole before its systems are looked at one by one, else a stopped system
  // would pass its accounts on to the next one
  if (!skipAutoBuy && dailyBatch?.running && overlap(dailyBatch.accountIds)) {
    const left = dailyBatch.remaining?.() || {};
    dailyBatch.stopped = true;
    dailyBatch.stopAll?.();
    await dailyBatch.done?.catch(() => {});
    if (Object.keys(left).length) resume.push(['Toplu Başlat', () => startDailyBatch({}, { only: left })]);
  }
  const tw = tower.snapshot();
  if (tw.running) {
    const active = Object.values(tw.run?.accounts || {}).filter(r => !['done', 'finished', 'stopped', 'error', 'salaryCap'].includes(r.status)).map(r => r.accountId);
    if (overlap(active)) {
      tower.stop();
      await towerDone?.catch(() => {});
      resume.push(['Kule', () => startTower(active, { carry: true })]);
    }
  }
  const pv = pvp.snapshot();
  if (!skipAutoBuy && pv.running) {
    const active = Object.values(pv.run?.accounts || {}).filter(r => !['done', 'inactive', 'error', 'stopped'].includes(r.status)).map(r => r.accountId);
    if (overlap(active)) {
      pvp.stop();
      await pvpDone?.catch(() => {});
      resume.push(['PVP', () => startPvpManual(active)]);
    }
  }
  for (const [svc, label, getDone] of [[dailyBoss, 'Daily Boss', () => bossDone], [eliteAscent, 'Elite Ascent', () => ascentDone], [professional, 'Professional', () => proDone], [secretArena, 'Secret Arena', () => secretDone], [magicTeam, 'Magic Team', () => magicDone]]) {
    const snap = svc.snapshot();
    if (skipAutoBuy || !snap.running) continue;
    const active = Object.values(snap.run?.accounts || {}).filter(r => !['done', 'noAttempts', 'locked', 'error', 'stopped', 'eliminated', 'champion', 'needPick', 'hofDone', 'cleared', 'stopLimit', 'weeklyDone'].includes(r.status)).map(r => r.accountId);
    if (!overlap(active)) continue;
    const plan = Object.fromEntries(active.map(id => [id, snap.run.accounts[id].target]));
    svc.stop();
    await getDone()?.catch(() => {});
    resume.push([label, () => label === 'Secret Arena' ? startSecretArenaManual(plan) : startProvingManual(svc, plan, label, { 'Daily Boss': 'bo', 'Elite Ascent': 'ea', Professional: 'pf', 'Secret Arena': 'sa', 'Magic Team': 'mt' }[label], p => { if (label === 'Daily Boss') bossDone = p; else if (label === 'Elite Ascent') ascentDone = p; else if (label === 'Secret Arena') secretDone = p; else if (label === 'Magic Team') magicDone = p; else proDone = p; })]);
  }
  const gu = goup.snapshot();
  if (!skipAutoBuy && gu.running) {
    const active = Object.values(gu.run?.accounts || {}).filter(r => !['done', 'noAttempts', 'inactive', 'error', 'stopped'].includes(r.status)).map(r => r.accountId);
    if (overlap(active)) {
      const options = { mode: gu.run?.mode, gapSec: gu.run?.gapSec };
      goup.stop();
      await goupDone?.catch(() => {});
      resume.push(['Go-up', () => startGoUpManual(active, options)]);
    }
  }
  if (!skipAutoBuy && quiz.snapshot().running && overlap(Object.keys(quiz.snapshot().run?.accounts || {}))) {
    quiz.stop();
    await quizDone?.catch(() => {});
  }
  for (const [service] of resume) note('info', `${prefix}.servicePaused`, service);
  return async () => {
    for (const [service, start] of resume) {
      try { await start(); note('success', `${prefix}.serviceResumed`, service); }
      catch (error) {
        // the user (or another job) already started it again: that is what resuming wanted
        if (/already running/i.test(error?.message || '')) continue;
        note('error', `${prefix}.serviceResumeFailed`, service, { error: error.message });
      }
    }
  };
}

// "Stop all automations" switch (turned on by hand, e.g. before the 15:00 tournament):
// stops Auto Play on every account and every other service (Auto Trade, Auto Buy, Tower,
// PVP, Market jobs, Synthesis) and remembers what ran; "Resume" starts the same again.
let globalPause = null; // { at, resume: async () => {}, autoPlay: [...] }
// ---- System tray and start with Windows (settings.closeToTray, settings.openAtLogin) ----
// Closing the window hides it to the tray when closeToTray is on; automations keep
// running. "Quit" in the tray menu really quits. Services are never started on their own.
let tray = null;
function trayMenu() {
  const tr = !['en', 'fil'].includes(store?.getSettings()?.language || 'tr');
  const paused = Boolean(globalPause);
  return Menu.buildFromTemplate([
    { label: tr ? `${PRODUCT_NAME}'ı göster` : `Show ${PRODUCT_NAME}`, click: showMainWindow },
    { type: 'separator' },
    paused
      ? { label: tr ? 'Otomasyonları devam ettir' : 'Resume automations', click: () => resumeAll().then(updateTray).catch(() => {}) }
      : { label: tr ? 'Tüm otomasyonları durdur' : 'Stop all automations', click: () => pauseAll().then(updateTray).catch(() => {}) },
    { type: 'separator' },
    { label: tr ? 'Çıkış' : 'Quit', click: () => { app.__reallyQuit = true; app.quit(); } }
  ]);
}
function updateTray() { try { tray?.setContextMenu(trayMenu()); } catch {} }
// Brings the window back: from the tray (hidden), minimized or behind other windows.
// A second start of the app lands here too (single-instance lock), never a second copy.
function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) { if (app.isReady() && engine) createWindow(); return; }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  // Windows may refuse to bring a background window forward: a short always-on-top does it.
  mainWindow.setAlwaysOnTop(true);
  mainWindow.show();
  mainWindow.focus();
  app.focus({ steal: true });
  setTimeout(() => { try { if (!mainWindow.isDestroyed()) mainWindow.setAlwaysOnTop(false); } catch {} }, 300);
}
function setupTray() {
  if (tray) return;
  try {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')).resize({ width: 16, height: 16 }));
    tray.setToolTip(PRODUCT_NAME);
    tray.on('click', showMainWindow);
    updateTray();
  } catch (error) { console.warn('[tray]', error?.message || error); }
}
function applyLoginItem(enabled) {
  try {
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled), path: process.execPath, args: app.isPackaged ? [] : [app.getAppPath()] });
  } catch (error) { console.warn('[login item]', error?.message || error); }
}

let maintenance = { paused: false, backAt: null };
function maintenanceMode() { const m = store.getSettings()?.maintenanceStop; return m === 'resume' || m === 'manual' ? m : 'off'; }
async function maintenanceDown() {
  if (maintenanceMode() === 'off' || globalPause || maintenance.paused) return;
  maintenance = { paused: true, backAt: null };
  activity.add({ level: 'warning', accountId: null, accountName: '', taskName: 'Automations', code: 'mt.stopped', params: {}, message: 'The game is down (maintenance?) · every automation is stopped' });
  await pauseAll();
  autoTradeAttention('maintStop');
  emitState();
}
async function maintenanceUp() {
  if (!maintenance.paused) return;
  const mode = maintenanceMode();
  maintenance = { paused: false, backAt: new Date().toISOString() };
  if (mode === 'resume' && globalPause) {
    activity.add({ level: 'success', accountId: null, accountName: '', taskName: 'Automations', code: 'mt.resumed', params: {}, message: 'The game is back · the stopped automations start again' });
    await resumeAll();
  } else {
    activity.add({ level: 'warning', accountId: null, accountName: '', taskName: 'Automations', code: 'mt.back', params: {}, message: 'The game is back · the automations stay stopped until you resume them' });
    autoTradeAttention('maintBack');
  }
  emitState();
}

async function pauseAll() {
  if (globalPause) return globalPauseSnapshot();
  const ids = store.getAccounts().map(a => a.id);
  const resumeServices = await pauseServicesFor(ids, 'stop all', { prefix: 'gp', logTask: 'Automations' });
  const autoPlay = [];
  for (const id of ids) {
    const worker = engine.workers.get(id);
    const prepared = engine.prepared.get(id);
    const active = worker && ['running', 'preparing', 'starting'].includes(worker.status) ? worker : prepared;
    if (!active) continue;
    autoPlay.push({ accountId: id, taskId: active.taskId, taskName: active.taskName, visibleBrowser: Boolean(active.visibleBrowser), config: active.config || null });
  }
  for (const run of startBatches) run.cancelled = true;
  await engine.stopMany(autoPlay.map(a => a.accountId), { reason: 'Stop all automations', quiet: true });
  try { await market?.stop(); } catch {}
  try { synthesis?.stop(); } catch {}
  try { cardSheets?.stop(); } catch {}
  try { customerCards?.stop(); } catch {} // @strip(pro,basic,match)
  try { customerSheets?.stop(); } catch {} // @strip(pro,basic,match)
  try { chat?.stop(); } catch {}
  // Scout Hunter too; its saved "running" stays so Resume (or a restart after Resume) brings it back
  const hunterWasRunning = Boolean(hunter?.snapshot()?.running || hunter?.snapshot()?.draining);
  if (hunterWasRunning) { try { hunter.stop({ remember: false }); } catch {} } // @strip(basic)
  globalPause = { at: new Date().toISOString(), autoPlay, resumeServices, hunter: hunterWasRunning };
  saveGlobalPause();
  activity.add({ level: 'warning', accountId: null, accountName: '', taskName: 'Automations', code: 'gp.paused', params: { autoPlay: autoPlay.length }, message: `All automations stopped · Auto Play on ${autoPlay.length} account(s)` });
  emitState();
  updateTray();
  return globalPauseSnapshot();
}
async function resumeAll() {
  const p = globalPause;
  if (!p) return globalPauseSnapshot();
  globalPause = null;
  saveGlobalPause();
  let started = 0;
  const since = Date.parse(p.at) || Date.now();
  await startInGroups(p.autoPlay, item => item.accountId, async item => {
    try { const r = await engine.startAccount(item.accountId, item.taskId, { visibleBrowser: item.visibleBrowser, forceFresh: false, config: item.config, since }); if (!r?.skipped) started++; } catch {}
  });
  try { await p.resumeServices?.(); } catch {}
  if (p.hunter) { try { hunter?.resumeIfRunning(); } catch {} } // @strip(basic)
  activity.add({ level: 'success', accountId: null, accountName: '', taskName: 'Automations', code: 'gp.resumed', params: { autoPlay: started }, message: `Automations started again · Auto Play on ${started} account(s)` });
  emitState();
  updateTray();
  return globalPauseSnapshot();
}
// "Stop all automations" survives an app restart (user 2026-11-18: stopped, closed the app, it ran
// again on the next start). Only plain data is saved; services stopped through pauseServicesFor
// cannot be rebuilt after a restart, Auto Play and Scout Hunter can.
function saveGlobalPause() {
  try {
    const s = store.getSettings() || {};
    const gp = globalPause ? { at: globalPause.at, autoPlay: globalPause.autoPlay, hunter: Boolean(globalPause.hunter) } : null;
    store.saveSettings({ ...s, globalPause: gp });
  } catch {}
}
function restoreGlobalPause() {
  const gp = store.getSettings()?.globalPause;
  if (!gp?.at) return false;
  globalPause = { at: gp.at, autoPlay: Array.isArray(gp.autoPlay) ? gp.autoPlay : [], resumeServices: null, hunter: Boolean(gp.hunter) };
  return true;
}
function globalPauseSnapshot() { return globalPause ?{ active: true, at: globalPause.at, autoPlay: globalPause.autoPlay.length } : { active: false }; }

// Secret Arena settings (user 2026-12-03): the starting difficulty of every account (lowest when
// none is set) and how many losses in a row lower the difficulty / stop the account.
function secretArenaConfig() {
  const saved = store.getSettings()?.secretArena || {};
  const by = saved.difficulty && typeof saved.difficulty === 'object' ? saved.difficulty : {};
  return { difficulty: Object.fromEntries(Object.entries(by).filter(([, d]) => SECRET_DIFFS.includes(d))), ...normLimits(saved) };
}
function saveSecretArenaConfig(patch = {}) {
  const cur = secretArenaConfig();
  const difficulty = { ...cur.difficulty };
  for (const [id, d] of Object.entries(patch.difficulty || {})) { if (d == null) delete difficulty[id]; else difficulty[id] = normDifficulty(d); }
  const limits = normLimits({ dropAfter: patch.dropAfter ?? cur.dropAfter, stopAfter: patch.stopAfter ?? cur.stopAfter });
  store.saveSettings({ ...store.getSettings(), secretArena: { difficulty, ...limits } });
  emitState();
  return secretArenaConfig();
}
const secretArenaPlan = ids => { const by = secretArenaConfig().difficulty; return Object.fromEntries(ids.map(id => [id, by[id] || SECRET_DIFFS[0]])); };

// Daily Boss and Elite Ascent play matches: Auto Play on those accounts is stopped
// first and started again when they are over. plan = { accountId: bossId | true }.
async function startProvingManual(service, plan, label, prefix, setDone) {
  const ids = Object.keys(plan || {});
  if (!ids.length) throw new Error('Select at least one account.');
  if (service.snapshot().running) return addToRun(prefix, service, ids, label, prefix, list => service.addAccounts(Object.fromEntries(list.map(id => [id, plan[id]]))));
  const resume = await pauseTasksFor(ids, label, prefix);
  setDone(service.runAndWait(plan, { source: 'manual', feed: openFeed(ids), onAccountDone: id => { resume([id]).catch(() => {}); extraDone(prefix, id); } }).catch(() => {}).finally(() => { resume(); extrasOver(prefix); }));
  return service.snapshot();
}

// Go-up and Daily Quiz connect the accounts to the game: Auto Play on them is stopped
// first and started again when they are over (rule for every automation).
async function startGoUpManual(accountIds, options = {}) {
  if (!accountIds.length) throw new Error('Select at least one account.');
  if (goup.snapshot().running) return addToRun('gu', goup, accountIds, 'Go-up', 'gu', ids => goup.addAccounts(ids));
  const resume = await pauseTasksFor(accountIds, 'Go-up', 'gu');
  // one after another with a gap keeps its own timing (no feed: nothing can be added to it)
  const feed = options.mode === 'staggered' && Number(options.gapSec) > 0 ? null : openFeed(accountIds);
  goupDone = goup.runAndWait(accountIds, { source: 'manual', mode: options.mode, gapSec: options.gapSec, feed, onAccountDone: id => { resume([id]).catch(() => {}); extraDone('gu', id); } }).catch(() => {}).finally(() => { resume(); extrasOver('gu'); });
  return goup.snapshot();
}
async function startQuizManual(accountIds) {
  if (!accountIds.length) throw new Error('Select at least one account.');
  if (quiz.snapshot().running) return addToRun('qz', quiz, accountIds, 'Daily Quiz', 'qz', ids => quiz.addAccounts(ids));
  const resume = await pauseTasksFor(accountIds, 'Daily Quiz', 'qz');
  quizDone = quiz.runAndWait(accountIds, { source: 'manual', feed: openFeed(accountIds), onAccountDone: id => { resume([id]).catch(() => {}); extraDone('qz', id); } }).catch(() => {}).finally(() => { resume(); extrasOver('qz'); });
  return quiz.snapshot();
}

// @strip-begin(basic)
// Daily lines (Auto Play page): a one-off schedule of a built-in task for the accounts
// last chosen on its page (all accounts when none). The scheduler stops what runs on
// them, runs the task and starts the stopped tasks again.
async function addDailySchedule(taskId, name, settingsKey, pick = ids => ids) {
  const all = store.getAccounts().map(a => a.id);
  const saved = (store.getSettings()[settingsKey] || []).filter(id => all.includes(id));
  const chosen = pick(saved.length ? all.filter(id => saved.includes(id)) : all); // in account order
  const schedules = store.getSchedules();
  if (schedules.some(s => s.taskId === taskId && s.daily && !s.completed)) throw new Error(`${name} is already running.`);
  const item = {
    id: crypto.randomUUID(), name, taskId, taskName: BUILTIN_TASKS[taskId].name,
    scheduleType: 'task', accountIds: chosen, startAt: new Date().toISOString(), preparationMinutes: 0,
    executionMode: 'parallel', delaySeconds: 0, visibleBrowser: false, enabled: true, prepared: false, started: false, completed: false,
    daily: true, createdAt: new Date().toISOString()
  };
  if (!item.accountIds.length) throw new Error('No accounts.');
  schedules.push(item); store.saveSchedules(schedules); emitState();
  return item;
}
const addDailyTournamentSchedule = () => addDailySchedule('tournament-register', 'Turnuva kaydı (günlük)', 'tournamentAccountIds');
// session 'night' / 'day' (split PVP, autoplay-stop.cjs): the night half of every IP, or the day half and
// the night half again (attempts the night arena left are used in the day arena)
const addDailyPvpSchedule = session => addDailySchedule('pvp-arena', session === 'night' ? 'PVP Arena (günlük · gece)' : session === 'day' ? 'PVP Arena (günlük · gündüz)' : 'PVP Arena (günlük)', 'pvpAccountIds', ids => {
  if (!session) return ids;
  const { night, day } = splitPvp(ids, id => netRoutes?.routeOf?.(id) || null);
  return session === 'night' ? night : [...day, ...night];
});
// 19:02 TR clean-up (user 2026-12-12): a daily PVP task still not finished is cancelled (what it had
// stopped starts again); one that does not finish within a minute is marked done. Returns how many.
async function cleanStalePvp() {
  const open = () => store.getSchedules().filter(s => s.taskId === 'pvp-arena' && s.daily && !s.completed);
  const stale = open().map(s => s.id);
  if (!stale.length) return 0;
  if (pvp?.run?.source === 'schedule') pvp.stop();
  for (const id of stale) scheduler.cancel(id);
  for (let i = 0; i < 60 && open().some(s => stale.includes(s.id)); i++) await new Promise(r => setTimeout(r, 1000));
  if (open().some(s => stale.includes(s.id))) {
    const at = new Date().toISOString();
    store.saveSchedules(store.getSchedules().map(s => (stale.includes(s.id) && !s.completed ? { ...s, phase: 'done', completed: true, completedAt: at, result: 'cancelled', message: 'Cleaned up' } : s)));
  }
  emitState();
  return stale.length;
}
// @strip-end

async function startPvpManual(accountIds) {
  if (!accountIds.length) throw new Error('Select at least one account.');
  if (pvp.snapshot().running) return addToRun('pvp', pvp, accountIds, 'PVP', 'pvp', ids => pvp.addAccounts(ids));
  const resume = await pauseTasksFor(accountIds, 'PVP', 'pvp');
  pvpDone = pvp.runAndWait(accountIds, { source: 'manual', feed: openFeed(accountIds), onAccountDone: id => { resume([id]).catch(() => {}); extraDone('pvp', id); } }).catch(() => {}).finally(() => { resume(); extrasOver('pvp'); });
  return pvp.snapshot();
}

// ---------- Daily jobs one after another (user 2026-11-24: "Toplu Başlat" tab) ----------
// The chosen systems run in the chosen order on the chosen accounts; each starts like its own
// Start button and the next one waits until it is over. Order and ticks are remembered.
const DAILY_BATCH_STEPS = ['slot', 'quiz', 'goup', 'ascent', 'magic', 'boss', 'pro', 'tower', 'secret'];
const DAILY_BATCH_OFF = ['magic', 'tower', 'secret'];
let dailyBatch = null; // { running, current, accountIds, steps:[{ id, status, error }], startedAt, finishedAt }
function dailyBatchConfig() {
  const saved = store.getSettings()?.dailyBatch || {};
  const order = [...(Array.isArray(saved.order) ? saved.order.filter(id => DAILY_BATCH_STEPS.includes(id)) : []), ...DAILY_BATCH_STEPS].filter((id, i, a) => a.indexOf(id) === i);
  const enabled = saved.enabled && typeof saved.enabled === 'object' ? saved.enabled : {};
  // per system its own accounts (user 2026-11-24: Quiz / Slot on 1000+ accounts, some match modes on
  // 20–30); a system without its own list uses the shared one
  const by = saved.accountsBy && typeof saved.accountsBy === 'object' ? saved.accountsBy : {};
  const accountsBy = Object.fromEntries(DAILY_BATCH_STEPS.filter(id => Array.isArray(by[id])).map(id => [id, by[id]]));
  return { order, enabled: Object.fromEntries(DAILY_BATCH_STEPS.map(id => [id, enabled[id] ?? !DAILY_BATCH_OFF.includes(id)])), accountIds: Array.isArray(saved.accountIds) ? saved.accountIds : [], accountsBy };
}
function saveDailyBatchConfig(patch = {}) {
  const next = { ...dailyBatchConfig(), ...patch };
  // accountsBy: { [step]: ids | null } — null goes back to the shared list
  const by = { ...dailyBatchConfig().accountsBy };
  for (const [id, list] of Object.entries(patch.accountsBy || {})) { if (!DAILY_BATCH_STEPS.includes(id)) continue; if (Array.isArray(list)) by[id] = list; else delete by[id]; }
  store.saveSettings({ ...store.getSettings(), dailyBatch: { order: next.order, enabled: next.enabled, accountIds: next.accountIds, accountsBy: by } });
  emitState();
  return dailyBatchConfig();
}
function dailyBatchSnapshot() { return { config: dailyBatchConfig(), run: dailyBatch ? JSON.parse(JSON.stringify(dailyBatch)) : null }; }
// the best Daily Boss each account's level allows (or the one picked on the Daily Boss tab)
async function bossPlanFor(ids) {
  await dailyBoss.status(ids).catch(() => null);
  const snap = dailyBoss.snapshot();
  const saved = store.getSettings()?.bossPlan || {};
  const plan = {};
  for (const id of ids) {
    const lv = snap.info?.[id]?.level ?? store.getAccountProfile()?.accounts?.[id]?.level ?? null;
    const allowed = (snap.bosses || []).filter(b => lv == null || lv >= b.levelRequired);
    const pick = allowed.some(b => b.id === saved[id]) ? saved[id] : allowed.slice(-1)[0]?.id;
    if (pick) plan[id] = pick;
  }
  return plan;
}
// One system of Toplu Başlat as a run that takes accounts while it goes (user 2026-11-27: an
// account that finished one system goes on to the next at once, the others do not hold it up).
// start(ids, onDone) starts it, add(ids) brings more accounts in, close() says no more will come.
function dailyStepRunner(step) {
  const s = store.getSettings() || {};
  const { Feed } = require('./services/wide.cjs');
  const feed = new Feed();
  const all = (ids, v) => Object.fromEntries(ids.map(id => [id, v]));
  const proving = { ascent: [eliteAscent, true], magic: [magicTeam, 'auto'], pro: [professional, true] }[step];
  const runner = { feed, promise: null };
  if (step === 'slot') {
    // Daily Slot spins a group at a time: the accounts that came meanwhile are the next group
    runner.start = (ids, onDone) => {
      feed.push(ids);
      runner.promise = (async () => {
        for (;;) {
          const batch = feed.items.splice(0);
          if (!batch.length) { if (feed.closed) return; await new Promise(r => { feed.wake = r; }); feed.wake = null; continue; }
          await dailySlot.spin(batch).catch(() => {});
          batch.forEach(id => onDone(id));
        }
      })();
    };
    runner.add = ids => feed.push(ids);
  } else if (step === 'quiz' || step === 'goup' || step === 'tower') {
    const svc = { quiz, goup, tower }[step];
    runner.start = (ids, onDone) => {
      feed.push(ids);
      const opts = { source: 'batch', feed, onAccountDone: onDone, ...(step === 'goup' ? { mode: s.goupMode, gapSec: s.goupGapSec } : {}) };
      runner.promise = svc.runAndWait(ids, opts).catch(() => {});
    };
    runner.add = ids => svc.addAccounts(ids);
  } else if (proving) {
    const [svc, target] = proving;
    runner.start = (ids, onDone) => { feed.push(ids); runner.promise = svc.runAndWait(all(ids, target), { source: 'batch', feed, onAccountDone: onDone }).catch(() => {}); };
    runner.add = ids => svc.addAccounts(all(ids, target));
  } else if (step === 'secret') {
    // the saved starting difficulty of each account (lowest when none) and the saved limits
    runner.start = (ids, onDone) => { feed.push(ids); runner.promise = secretArena.runAndWait(secretArenaPlan(ids), { source: 'batch', feed, onAccountDone: onDone }).catch(() => {}); };
    runner.add = ids => secretArena.addAccounts(secretArenaPlan(ids));
  } else if (step === 'boss') {
    // the best boss each account's level allows; an account with none is passed on at once
    runner.start = async (ids, onDone) => {
      const plan = await bossPlanFor(ids);
      for (const id of ids) if (!plan[id]) onDone(id);
      const go = Object.keys(plan);
      if (!go.length) { runner.pendingStart = true; runner.onDone = onDone; return; }
      feed.push(go);
      runner.promise = dailyBoss.runAndWait(plan, { source: 'batch', feed, onAccountDone: onDone }).catch(() => {});
    };
    runner.add = async ids => {
      const plan = await bossPlanFor(ids);
      for (const id of ids) if (!plan[id]) runner.onDoneRef?.(id);
      if (!Object.keys(plan).length) return true;
      if (runner.pendingStart) { runner.pendingStart = false; feed.push(Object.keys(plan)); runner.promise = dailyBoss.runAndWait(plan, { source: 'batch', feed, onAccountDone: runner.onDone }).catch(() => {}); return true; }
      return dailyBoss.addAccounts(plan);
    };
  }
  runner.close = () => feed.close();
  return runner;
}
const stopDailyStep = step => ({ slot: () => dailySlot.stop(), quiz: () => quiz.stop(), goup: () => goup.stop(), ascent: () => eliteAscent.stop(), magic: () => magicTeam.stop(), boss: () => dailyBoss.stop(), pro: () => professional.stop(), secret: () => secretArena.stop(), tower: () => tower.stop(null) })[step]?.();
// `only` = { step: [accountIds] }: what a run stopped for PVP still had to do; it goes on from there
// in the saved order (the saved choices are not changed)
async function startDailyBatch(patch = {}, { only = null } = {}) {
  if (dailyBatch?.running) {
    // a Start while it runs (user 2026-12-25): the ticked accounts join it — each through the systems
    // it is ticked for; one still in the middle of its systems is left alone
    if (only || !dailyBatch.add) throw new Error('Toplu Başlat is already running.');
    const cfg = saveDailyBatchConfig(patch);
    const exists = id => store.getAccounts().some(a => a.id === id);
    const bySteps = Object.fromEntries(dailyBatch.steps.map(r => r.id).map(step => [step, (cfg.accountsBy[step] || cfg.accountIds).filter(exists)]));
    const want = [...new Set(Object.values(bySteps).flat())];
    const fresh = want.filter(id => !dailyBatch.busy(id));
    if (!fresh.length) return { ...dailyBatchSnapshot(), added: { added: 0, busy: want.length } };
    const pauseIds = fresh.filter(id => dailyBatch.steps.some(r => r.id !== 'slot' && bySteps[r.id].includes(id)));
    const resume = await pauseTasksFor(pauseIds, 'Toplu Başlat', 'db');
    const res = dailyBatch.add(Object.fromEntries(Object.entries(bySteps).map(([step, list]) => [step, list.filter(id => fresh.includes(id))])));
    if (!res) { await resume().catch(() => {}); throw new Error('Toplu Başlat is just ending: start again in a moment.'); }
    let m = runExtras.get('db');
    if (!m) runExtras.set('db', m = new Map());
    for (const id of res.added) m.set(id, resume);
    dailyBatch.accountIds = [...new Set([...dailyBatch.accountIds, ...res.added])];
    activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Toplu Başlat', code: 'run.added', params: { n: res.added.length, busy: want.length - res.added.length }, message: `${res.added.length} account(s) added to the running Toplu Başlat` });
    emitState();
    return { ...dailyBatchSnapshot(), added: { added: res.added.length, busy: want.length - res.added.length } };
  }
  const cfg = only ? dailyBatchConfig() : saveDailyBatchConfig(patch);
  const exists = id => store.getAccounts().some(a => a.id === id);
  const shared = cfg.accountIds.filter(exists);
  const idsFor = step => (only ? (only[step] || []).filter(exists) : cfg.accountsBy[step] ? cfg.accountsBy[step].filter(exists) : shared);
  const steps = only ? cfg.order.filter(id => idsFor(id).length) : cfg.order.filter(id => cfg.enabled[id]);
  if (!steps.length) throw new Error('Tick at least one system.');
  const empty = steps.filter(step => !idsFor(step).length);
  if (empty.length) throw new Error(`Select accounts for: ${empty.join(', ')}`);
  const busy = steps.filter(step => ({ slot: dailySlot, quiz, goup, ascent: eliteAscent, magic: magicTeam, boss: dailyBoss, pro: professional, secret: secretArena, tower })[step]?.snapshot?.().running);
  if (busy.length) throw new Error(`Already running: ${busy.join(', ')}`);
  const log = (level, code, params, message) => activity.add({ level, accountId: null, accountName: '', taskName: 'Toplu Başlat', code, params, message });
  const { runBatch } = require('./services/daily-batch.cjs');
  const sets = Object.fromEntries(steps.map(step => [step, new Set(idsFor(step))]));
  let resume = async () => {};
  const batch = runBatch({
    steps, sets, makeRunner: dailyStepRunner, log, stopRun: stopDailyStep,
    onChange: () => { dailyBatch.current = batch?.state.current ?? null; emitState(); },
    // each account gets its Auto Play back when its last system is over
    onAccountOver: id => { resume([id]).catch(() => {}); extraDone('db', id); }
  });
  const ids = batch.ids;
  dailyBatch = { running: true, current: null, accountIds: ids, startedAt: new Date().toISOString(), finishedAt: null, stopped: false, steps: batch.state.rows };
  dailyBatch.stopAll = () => batch.stop();
  dailyBatch.remaining = () => batch.remaining();
  dailyBatch.add = bySteps => batch.add(bySteps);
  dailyBatch.busy = id => Boolean(batch.path[id]) && !batch.isOver(id);
  log('info', only ? 'db.resumed' : 'db.start', { count: ids.length, steps: steps.length }, `Toplu Başlat · ${steps.length} system(s) on ${ids.length} account(s)`);
  emitState();
  dailyBatch.done = (async () => {
    // Auto Play steps aside on every account of the batch (Daily Slot alone needs no pause)
    try { resume = await pauseTasksFor(ids.filter(id => batch.path[id].some(step => step !== 'slot')), 'Toplu Başlat', 'db'); } catch {}
    await batch.start();
    await resume().catch(() => {});
    extrasOver('db');
    dailyBatch.running = false; dailyBatch.current = null; dailyBatch.finishedAt = new Date().toISOString();
    log(dailyBatch.stopped ? 'warning' : 'success', dailyBatch.stopped ? 'db.stopped' : 'db.done', {}, dailyBatch.stopped ? 'Toplu Başlat stopped' : 'Toplu Başlat finished');
    emitState();
  })();
  return dailyBatchSnapshot();
}
function stopDailyBatch() {
  if (!dailyBatch?.running) return dailyBatchSnapshot();
  dailyBatch.stopped = true;
  dailyBatch.stopAll?.();
  emitState();
  return dailyBatchSnapshot();
}

// @strip-begin(basic,match)
// ---------- Müşteri seçimi / Scout Avcısı "fill to N" (user 2026-12-25) ----------
// the customer's order (pasted from the sheet) and the last choices are kept for both pages
// Players' ratings from low to high (Scout Avcısı fill: rating limit, user 2026-12-26)
const RATINGS = ['D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S-', 'S', 'S+'];
const ratingOf = v => { const r = String(v ?? '').trim().toUpperCase(); return RATINGS.includes(r) ? r : null; };
// within [lo, hi] (either may be null = open); a player with no known rating is out when a limit is set
const ratingIn = (rating, lo, hi) => {
  if (!lo && !hi) return true;
  const i = RATINGS.indexOf(ratingOf(rating));
  if (i < 0) return false;
  return (!lo || i >= RATINGS.indexOf(lo)) && (!hi || i <= RATINGS.indexOf(hi));
};
function customerPickSettings(patch = null) {
  const cur = { text: '', extra: 12, over: 25, minPct: 85, priority: '', target: 80, skipStars: 4, ...(store.getSettings()?.customerPick || {}) };
  if (!patch) return cur;
  const next = { ...cur };
  if (typeof patch.text === 'string') next.text = patch.text.slice(0, 20000);
  for (const k of ['extra', 'over', 'minPct', 'target']) if (patch[k] != null && Number.isFinite(Number(patch[k]))) next[k] = Math.max(0, Math.floor(Number(patch[k])));
  if ('skipStars' in patch) next.skipStars = patch.skipStars == null || patch.skipStars === '' ? null : Math.max(1, Math.floor(Number(patch.skipStars)) || 4);
  if (typeof patch.priority === 'string') next.priority = patch.priority.slice(0, 40);
  // auto-fill from a scanned account's cards (user 2026-12-26): the account, its scan, the target star
  // and the count per player (name -> n)
  if (typeof patch.scanAccountId === 'string') next.scanAccountId = patch.scanAccountId;
  if (patch.targetStar != null && Number.isFinite(Number(patch.targetStar))) next.targetStar = Math.min(5, Math.max(1, Math.floor(Number(patch.targetStar))));
  if (patch.counts && typeof patch.counts === 'object') next.counts = Object.fromEntries(Object.entries(patch.counts).filter(([k, v]) => k && Number(v) > 0).slice(0, 1000).map(([k, v]) => [String(k).slice(0, 80), Math.floor(Number(v))]));
  if (patch.scan && typeof patch.scan === 'object') next.scan = { accountId: String(patch.scan.accountId || ''), at: patch.scan.at || null, players: (patch.scan.players || []).slice(0, 1000) };
  if (patch.minSalary && typeof patch.minSalary === 'object') next.minSalary = Object.fromEntries(Object.entries(patch.minSalary).filter(([k, v]) => k && Number(v) > 0).slice(0, 500).map(([k, v]) => [String(k).slice(0, 80), Math.floor(Number(v))]));
  // fill to N: the account and star range it was pulled from and the player list (ticks kept)
  if (patch.fill && typeof patch.fill === 'object') {
    const f = patch.fill, star = (v, d) => Math.min(10, Math.max(0, Math.floor(Number(v)))) || (Number(v) === 0 ? 0 : d);
    next.fill = {
      accountId: typeof f.accountId === 'string' ? f.accountId : (cur.fill?.accountId || null),
      minStars: star(f.minStars ?? cur.fill?.minStars, 3), maxStars: star(f.maxStars ?? cur.fill?.maxStars, 3),
      pulledAt: f.pulledAt ?? cur.fill?.pulledAt ?? null,
      // rating limit (user 2026-12-26): D- … S+, empty = no limit
      minRating: 'minRating' in f ? ratingOf(f.minRating) : (cur.fill?.minRating ?? null),
      maxRating: 'maxRating' in f ? ratingOf(f.maxRating) : (cur.fill?.maxRating ?? null),
      list: Array.isArray(f.list) ? f.list.filter(p => p && p.id != null && p.name).slice(0, 1000).map(p => ({ id: p.id, name: String(p.name).slice(0, 80), stars: Number.isFinite(Number(p.stars)) && p.stars !== null ? Number(p.stars) : null, on: p.on !== false })) : (cur.fill?.list || [])
    };
  }
  store.saveSettings({ ...store.getSettings(), customerPick: next });
  return next;
}
const isCustomerAccount = id => accountRoleOf(id) === 'customer';
// Scout Avcısı: scans every account's listings (customers left out), counts each order player at
// 20–25 APK and makes a NEW plan that buys up to the target
async function runHunterFill(opts) {
  const cfg = customerPickSettings(opts);
  const cp = require('./services/customer-pick.cjs');
  // the ticked players of the pulled / edited list (user 2026-12-25: no pasting)
  const picked = (cfg.fill?.list || []).filter(p => p.on !== false);
  const names = picked.map(p => p.name);
  if (!names.length) throw new Error('Tick at least one player.');
  if (market.job) throw new Error('Another Market operation is running. Wait for it or press Stop.');
  const ids = store.getAccounts().filter(a => !a.signupPending && !isCustomerAccount(a.id)).map(a => a.id);
  await market.loadRelist(ids);
  const rows = Object.values(market.snapshot().relist.rows || {});
  const starOf = new Map(picked.map(p => [cp.norm(p.name), p.stars]));
  const list = cp.fillCounts({ names, rows, players: players.snapshot().players, isCustomer: isCustomerAccount, target: cfg.target, skipStars: null })
    .map(x => ({ ...x, stars: starOf.get(cp.norm(x.name)) ?? x.stars }));
  const short = list.filter(x => x.need > 0);
  const res = short.length ? hunter.fillPlan(short.map(x => ({ player: { id: x.player.id, name: x.player.name, team: x.player.team, rating: x.player.rating, position: x.player.position }, need: x.need }))) : null;
  emitState();
  return { rows: list.map(({ player: _p, ...x }) => x), plan: res?.plan || null, added: res?.added || [] };
}
// pulls the players of one account whose star level is in the range; the list is kept and can be edited
async function pullHunterFill({ accountId, minStars = 3, maxStars = 3, minRating = null, maxRating = null, byRating = false } = {}) {
  let rLo = ratingOf(minRating), rHi = ratingOf(maxRating);
  if (rLo && rHi && RATINGS.indexOf(rLo) > RATINGS.indexOf(rHi)) [rLo, rHi] = [rHi, rLo];
  const ratingById = new Map((players.snapshot().players || []).map(p => [p.id, p.rating]));
  // "Rating ile doldur": no account's cards are read, the Players list within the rating range
  if (byRating) {
    if (!rLo && !rHi) throw new Error('Choose a rating range first.');
    const order = r => RATINGS.indexOf(ratingOf(r));
    const list = (players.snapshot().players || []).filter(p => p.id && p.name && ratingIn(p.rating, rLo, rHi))
      .sort((a, b) => order(b.rating) - order(a.rating) || a.name.localeCompare(b.name)).map(p => ({ id: p.id, name: p.name, stars: null, on: true }));
    if (!list.length) throw new Error('No player on the Players list in this rating range (read the Players page first).');
    const cfg = customerPickSettings({ fill: { minRating: rLo, maxRating: rHi, pulledAt: new Date().toISOString(), list } });
    emitState();
    return cfg.fill;
  }
  if (!accountId) throw new Error('Choose an account.');
  const lo = Math.max(0, Math.floor(Number(minStars)) || 0), hi = Math.max(lo, Math.floor(Number(maxStars)) || lo);
  const all = await cards.readStarsOf(accountId);
  const list = all.filter(p => p.stars >= lo && p.stars <= hi && ratingIn(ratingById.get(p.id), rLo, rHi)).sort((a, b) => a.stars - b.stars || a.name.localeCompare(b.name)).map(p => ({ id: p.id, name: p.name, stars: p.stars, on: true }));
  const cfg = customerPickSettings({ fill: { accountId, minStars: lo, maxStars: hi, minRating: rLo, maxRating: rHi, pulledAt: new Date().toISOString(), list } });
  emitState();
  return cfg.fill;
}
// @strip-end
// @strip-begin(pro,basic,match)
// Müşteri seçimi: which of our listings to tick for the customer's order (the Market page ticks them)
// "Tabloyu otomatik doldur" (user 2026-12-26): read one account's cards; the table gets each player's
// stars and cards, and a count to pick that the market can give (customerPickAvail)
async function scanCustomerCards({ accountId } = {}) {
  if (!accountId) throw new Error('Choose an account.');
  const list = (await cards.readStarsOf(accountId)).filter(p => !p.x).map(p => ({ id: p.id, name: p.name, stars: p.stars, cards: p.cards || {} }))
    .sort((a, b) => a.stars - b.stars || a.name.localeCompare(b.name));
  const cfg = customerPickSettings({ scanAccountId: accountId, scan: { accountId, at: new Date().toISOString(), players: list } });
  emitState();
  return cfg.scan;
}
// how many listings the pick could take per name (the floors / % rule of `opts` when given)
function customerPickAvail(opts = {}) {
  const cfg = customerPickSettings();
  const cp = require('./services/customer-pick.cjs');
  const names = Array.isArray(opts.names) ? opts.names : (cfg.scan?.players || []).map(p => p.name);
  return cp.availableFor({ names, rows: Object.values(market.snapshot().relist.rows || {}), players: players.snapshot().players, isCustomer: isCustomerAccount,
    minPct: Number.isFinite(Number(opts.minPct)) ? Number(opts.minPct) : cfg.minPct, minSalary: opts.minSalary || cfg.minSalary || {} });
}
async function runCustomerPick(opts) {
  const cfg = customerPickSettings(opts);
  const cp = require('./services/customer-pick.cjs');
  const rows = Object.values(market.snapshot().relist.rows || {});
  if (!rows.length) throw new Error('No listings yet: choose the accounts and press "Scan selected".');
  // the counts of the scanned table (clamped to what the market can give), or the old pasted list
  const order = opts.mode === 'paste' ? cp.parseOrder(cfg.text) : cp.orderFromCounts(cfg.counts, customerPickAvail({ names: Object.keys(cfg.counts || {}), minPct: cfg.minPct, minSalary: cfg.minSalary }));
  if (!order.length) throw new Error(opts.mode === 'paste' ? 'Paste the players first (one per line).' : 'Enter a count for at least one player (or fill them by a target star).');
  const accounts = new Map(store.getAccounts().map(a => [a.id, a.name]));
  const prefix = cfg.priority.trim().toLowerCase();
  const prof = store.getAccountProfile()?.accounts || {};
  return cp.pickForCustomer({
    order, rows, players: players.snapshot().players, accountName: id => accounts.get(id) || id,
    isCustomer: isCustomerAccount, isPriority: id => Boolean(prefix) && String(accounts.get(id) || '').toLowerCase().startsWith(prefix),
    tkOf: id => (Number.isFinite(Number(prof[id]?.tk)) ? Number(prof[id].tk) : null),
    rule: { extra: cfg.extra, over: cfg.over }, minPct: cfg.minPct, minSalary: cfg.minSalary || {}
  });
}
// @strip-end

// @strip-begin(match)
// TK + APK loop (user 2026-12-25): APK transfer to the TK target account, then TK transfer, again and
// again until the TK moved in all rounds together reaches the target. The APK transfer uses the APK
// tab's saved settings (receiver = the TK target); each TK round asks only what is still missing.
let tkLoop = null;
let tkLoopCtl = null;
const TK_LOOP_MAX = 100;
// a loop that did not reach its target (stopped, an error, the app closed…) can be continued: the
// total so far is carried and it counts on to the same target
const tkLoopView = () => {
  if (tkLoop) return JSON.parse(JSON.stringify(tkLoop));
  const r = store.getSettings()?.tkLoopReport || null;
  return r ? { ...r, running: false, paused: false, canContinue: r.reason !== 'target' && r.total < r.target } : null;
};
// pause: the running transfer waits at its next safe point, the loop does not start the next one
function setTkLoopPaused(on) {
  if (!tkLoop) return tkLoopView();
  tkLoop.paused = Boolean(on);
  apkTransfer.setPaused(on);
  tkTransfer.setPaused(on);
  emitState();
  return tkLoopView();
}
async function startTkLoop(raw, { carry = null } = {}) {
  if (tkLoopCtl) throw new Error('The TK + APK loop is already running.');
  if (tkTransfer.snapshot().running || apkTransfer.snapshot().running) throw new Error('A TK or APK transfer is already running.');
  const tkCfg = tkTransfer.validate(raw);
  if (tkCfg.mainIds.length !== 1) throw new Error('The loop works with one target account.');
  const mainId = tkCfg.mainIds[0];
  const apkSaved = apkTransfer.snapshot().config || {};
  const apkCfg = { ...apkSaved, mainId, mode: apkSaved.mode === 'TIX' ? 'APK' : (apkSaved.mode || 'APK'), sideIds: (apkSaved.sideIds || []).filter(id => id !== mainId) };
  apkTransfer.validate(apkCfg); // "choose at least one account to transfer from" on the APK tab
  if (!carry) tkTransfer.saveConfig(tkCfg);
  const target = tkCfg.targetTk;
  const name = store.getAccounts().find(a => a.id === mainId)?.name || mainId;
  const ctl = new AbortController();
  tkLoopCtl = ctl;
  tkLoop = { running: true, paused: false, startedAt: carry?.startedAt || new Date().toISOString(), mainId, main: name, target, total: Number(carry?.total) || 0, apk: Number(carry?.apk) || 0, cycle: Number(carry?.cycle) || 0, phase: 'apk', cycles: Array.isArray(carry?.cycles) ? carry.cycles : [], reason: null, error: null, continued: Boolean(carry) };
  const hold = async () => { while (tkLoop.paused && !ctl.signal.aborted) await new Promise(r => setTimeout(r, 500)); };
  // kept after every round: the app may close in the middle
  const keep = () => store.saveSettings({ ...store.getSettings(), tkLoopReport: { ...tkLoop, running: false, paused: false, phase: null, reason: 'interrupted' } });
  const log = (level, code, params, message) => activity.add({ level, accountId: null, accountName: '', taskName: 'TK + APK loop', code: `tkl.${code}`, params, message });
  log('info', 'start', { main: name, target }, `TK + APK loop started · ${name} · target ${target} TK`);
  emitState();
  const resume = await pauseTasksFor([mainId], 'TK Transfer', 'tk');
  const go = async () => {
    let reason = 'limit';
    try {
      while (tkLoop.cycle < TK_LOOP_MAX) {
        if (ctl.signal.aborted) { reason = 'stopped'; break; }
        tkLoop.cycle += 1;
        const row = { n: tkLoop.cycle, apk: 0, tk: 0, apkReason: null, tkReason: null };
        tkLoop.cycles.push(row);
        await hold();
        if (ctl.signal.aborted) { reason = 'stopped'; break; }
        tkLoop.phase = 'apk'; emitState();
        await apkTransfer.runAndWait(apkCfg, { signal: ctl.signal }).catch(() => {});
        const ar = apkTransfer.snapshot().lastReport || {};
        row.apk = Number(ar.totals?.APK?.received) || 0; row.apkReason = ar.reason || null;
        tkLoop.apk += row.apk;
        if (ctl.signal.aborted) { reason = 'stopped'; break; }
        if (ar.reason === 'error') { reason = 'error'; tkLoop.error = ar.error || null; break; }
        await hold();
        if (ctl.signal.aborted) { reason = 'stopped'; break; }
        tkLoop.phase = 'tk'; emitState();
        // the form keeps the loop's whole target (save: false)
        await tkTransfer.runAndWait({ ...tkCfg, targetTk: Math.max(1, target - tkLoop.total) }, { signal: ctl.signal, save: false }).catch(() => {});
        const tr = tkTransfer.snapshot().lastReport || {};
        row.tk = Number(tr.transferred) || 0; row.tkReason = tr.reason || null;
        tkLoop.total += row.tk;
        keep();
        emitState();
        if (tkLoop.total >= target) { reason = 'target'; break; }
        if (ctl.signal.aborted || tr.reason === 'stopped') { reason = 'stopped'; break; }
        if (tr.reason === 'error') { reason = 'error'; tkLoop.error = tr.error || null; break; }
        // no usable listing on the sides: more APK does not help
        if (tr.reason === 'noListings') { reason = 'noListings'; break; }
        // a round that moved neither APK nor TK would only repeat itself
        if (!row.tk && !row.apk) { reason = 'noProgress'; break; }
      }
    } catch (error) {
      reason = 'error'; tkLoop.error = error.message;
    } finally {
      tkLoop.running = false; tkLoop.paused = false; tkLoop.phase = null; tkLoop.reason = reason; tkLoop.finishedAt = new Date().toISOString();
      const p = { main: name, tk: tkLoop.total, target, apk: tkLoop.apk, cycles: tkLoop.cycle, error: tkLoop.error || '' };
      const [level, code, msg] = {
        target: ['success', 'done', `TK + APK loop finished · ${p.tk} TK transferred (target ${target}) · ${p.apk} APK moved · ${p.cycles} round(s)`],
        stopped: ['info', 'stopped', `TK + APK loop stopped · ${p.tk} TK transferred · ${p.cycles} round(s)`],
        noListings: ['warning', 'noListings', `TK + APK loop: no usable listing left on the side accounts · ${p.tk} TK transferred · ${p.cycles} round(s)`],
        noProgress: ['warning', 'noProgress', `TK + APK loop: a round moved neither APK nor TK · ${p.tk} TK transferred · ${p.cycles} round(s)`],
        limit: ['warning', 'limit', `TK + APK loop: ${TK_LOOP_MAX} rounds reached · ${p.tk} TK transferred`],
        error: ['error', 'failed', `TK + APK loop stopped: ${p.error} · ${p.tk} TK transferred`]
      }[reason];
      log(level, code, p, msg);
      store.saveSettings({ ...store.getSettings(), tkLoopReport: tkLoop });
      tkLoopCtl = null;
      tkLoop = null;
      emitState();
      await resume();
    }
  };
  tkDone = go();
  return tkLoopView();
}
// @strip-end

async function startTower(accountIds, { carry = false } = {}) {
  if (!accountIds.length) throw new Error('Select at least one account.');
  if (tower.snapshot().running) return addToRun('tw', tower, accountIds, 'Tower', 'tw', ids => tower.addAccounts(ids));
  const resume = await pauseTasksFor(accountIds, 'Tower', 'tw');
  // a finished account goes back to Auto Play (the PK line) at once (user 2026-12-14)
  towerDone = tower.runAndWait(accountIds, { carry, feed: openFeed(accountIds), onAccountDone: id => { resume([id]).catch(() => {}); extraDone('tw', id); } }).catch(() => {}).finally(() => { resume(); extrasOver('tw'); });
  return tower.snapshot();
}

// @strip-begin(basic,match)
// Auto Buy scans without signing in, so it runs next to the other automations. Only
// for a buy / listing it signs in on one account: pauseAccountForBuy stops what runs
// there (Auto Play and the other automations, never Auto Buy itself) and the returned
// function starts them again once the account is closed.
async function startAutoBuy(options) {
  if (buy.snapshot().auto.status === 'running') throw new Error('Auto Buy is already running.');
  const snap = await buy.startAuto(options);
  autoBuyDone = buy.done;
  return snap;
}
// @strip-end
// Çanta → Anestezi "Sakat hesapları sırayla aç" (user 2026-11-19): the injured accounts open in a
// visible browser, a few at a time (signed in with the saved password); the account's other
// services step aside while its window is open (so the app's own connection does not sign the
// window out), and when the user closes a window the next account opens.
const injuryViewer = { queue: [], open: new Map(), max: 3 };
function injuryViewerState() {
  const name = id => store.getAccounts().find(a => a.id === id)?.name || id;
  return { max: injuryViewer.max, queue: injuryViewer.queue.map(id => ({ id, name: name(id) })), open: [...injuryViewer.open.entries()].map(([id, v]) => ({ id, name: name(id), status: v.status, error: v.error || null })) };
}
function injuryViewLog(level, accountId, code, params, message) {
  activity.add({ level, accountId, accountName: store.getAccounts().find(a => a.id === accountId)?.name || '', taskName: 'Anestezi', code: `inj.${code}`, params, message });
}
async function injuryViewStart(accountIds, max) {
  injuryViewer.max = Math.min(6, Math.max(1, Number(max) || 3));
  const have = new Set([...injuryViewer.queue, ...injuryViewer.open.keys()]);
  for (const id of accountIds) if (!have.has(id) && store.getAccounts().some(a => a.id === id)) { injuryViewer.queue.push(id); have.add(id); }
  injuryViewNext();
  emitState();
  return injuryViewerState();
}
async function injuryViewStop() {
  injuryViewer.queue = [];
  for (const [, v] of injuryViewer.open) await v.close?.().catch(() => {});
  emitState();
  return injuryViewerState();
}
function injuryViewNext() {
  while (injuryViewer.open.size < injuryViewer.max && injuryViewer.queue.length) injuryViewOne(injuryViewer.queue.shift());
}
async function injuryViewOne(accountId) {
  const account = store.getAccounts().find(a => a.id === accountId);
  if (!account) return;
  const owner = `injury-view:${accountId}`;
  const entry = { status: 'opening' };
  injuryViewer.open.set(accountId, entry);
  emitState();
  let resume = null;
  let session = null;
  let finished = false;
  const finish = async () => {
    if (finished) return;
    finished = true;
    injuryViewer.open.delete(accountId);
    await browserService.release(accountId, owner, { closeWhenUnused: true }).catch(() => {});
    await resume?.().catch(() => {});
    // the player may be healed / swapped by hand meanwhile
    injuryGuard?.scan([accountId]).catch(() => {});
    injuryViewNext();
    emitState();
  };
  entry.close = async () => { await session?.close?.().catch(() => {}); await finish(); };
  try {
    resume = await pauseAccountForBuy(accountId, 'Anestezi').catch(() => null);
    const creds = { login: account.login, password: credentials.decryptSecret(account.passwordEncrypted) };
    // the installed Chrome (user 2026-12-14): Cloudflare's check on the login does not pass in the
    // Playwright Chromium, in Chrome it passes by itself; the sign in fills the form and clicks when
    // the check is done. Each account keeps its own Chrome profile, so the next open is signed in.
    // an account routed through another IP opens through that route too (user 2026-12-17)
    const chrome = await chromeOpener({ profileDir: path.join(dataDir, 'view-chrome', accountId), windowSize: '1280,860', proxy: netRoutes?.browserProxy(accountId)?.server || null, connect: url => require('playwright').chromium.connectOverCDP(url) })();
    const page = await chrome.newPage();
    session = { accountId, page, context: page.context(), close: () => chrome.close() };
    page.context().browser()?.on?.('disconnected', () => { session.closed = true; finish(); });
    await browserService.ensureAuthenticated(account, creds, session, { log: () => {} });
    entry.status = 'open';
    injuryViewLog('info', accountId, 'viewOpened', {}, 'Opened in the browser · close the window to open the next one');
    const onGone = () => { finish(); };
    // Diagnostics (user 2026-12-12: on a customer's PC the whole Chromium closed 10-15 s after the
    // sign-in): a crashed page, or the browser process ending without its window being closed
    // first (antivirus, memory, a crash): every close is written with the seconds the window stayed
    // open, a crash of the page on its own line.
    const openedAt = Date.now();
    const secs = () => Math.round((Date.now() - openedAt) / 1000);
    const gone = () => { if (!finished) injuryViewLog('info', accountId, 'viewClosed', { sec: secs() }, `Browser closed · it was open ${secs()} s`); onGone(); };
    session.page.on('crash', () => injuryViewLog('error', accountId, 'viewCrashed', { sec: secs() }, `The browser page crashed after ${secs()} s`));
    session.page.on('close', () => { session.close?.().catch(() => {}); gone(); });
    session.context.on('close', gone);
    if (session.closed) onGone();
    emitState();
  } catch (error) {
    entry.status = 'error';
    entry.error = error.message;
    injuryViewLog('warning', accountId, 'viewFailed', { error: error.message }, `Could not be opened in the browser: ${error.message}`);
    await finish();
  }
}

// accounts Auto Buy leaves alone: the ones Card Factory or a Tower run is working with
function busyForBuy() {
  const out = new Set();
  const cf = cardFactory?.snapshot?.(); // @strip(match)
  if (cf?.running) for (const t of cf.targets || []) if (t.running !== false && t.run) for (const id of [t.targetId, ...(t.run.config?.sideIds || [])]) out.add(id); // @strip(match)
  const tw = tower?.snapshot?.();
  if (tw?.running) for (const r of Object.values(tw.run?.accounts || {})) if (!['done', 'finished', 'stopped', 'error', 'salaryCap'].includes(r.status)) out.add(r.accountId);
  return out;
}

async function pauseAccountForBuy(accountId, taskName) {
  // Card Factory is not stopped for a buy (2026-12-27: 127 stops in 4 days, each restart took half of
  // its side accounts); Auto Buy does not buy with an account the factory or Tower uses (busyAccounts)
  const resumeServices = await pauseServicesFor([accountId], taskName, { prefix: 'ab', logTask: taskName, skipAutoBuy: true, skipFactory: true });
  const resumeTasks = await pauseTasksFor([accountId], taskName, 'ab');
  return async () => { await resumeTasks(); await resumeServices(); };
}

// @strip-begin(match)
// A Harcayıcı opened by Auto Trade (it is not one of the run's accounts): its Auto Play and
// other services step aside while the connection is open.
async function pauseAccountForTrade(accountId, taskName) {
  const resumeServices = await pauseServicesFor([accountId], taskName, { prefix: 'atp', logTask: taskName });
  const resumeTasks = await pauseTasksFor([accountId], taskName, 'atp', { keepSocket: Boolean(autoTrade?.keepsAutoPlay?.()) });
  return async () => { await resumeTasks(); await resumeServices(); };
}

// keepAutoPlay (Auto Trade's option): only Auto Play in the browser fallback has to stop.
const autoPlayClashes = (id, r, keepAutoPlay) => ['running', 'preparing', 'starting'].includes(r.status) && !(keepAutoPlay && r.status === 'running' && engine.workers.get(id)?.mode !== 'browser');
function autoTradeConflicts(accountIds, { keepAutoPlay = false } = {}) {
  const ids = new Set(accountIds);
  const name = id => store.getAccounts().find(a => a.id === id)?.name || id;
  const out = [];
  for (const [id, r] of Object.entries(engine.states())) {
    if (ids.has(id) && autoPlayClashes(id, r, keepAutoPlay)) out.push({ kind: 'autoplay', accountId: id, name: name(id) });
  }
  if (equipment?.accountId && ids.has(equipment.accountId)) out.push({ kind: 'equipment', accountId: equipment.accountId, name: name(equipment.accountId) });
  if (market?.snapshot()?.busy) out.push({ kind: 'market' });
  if (tournament?.snapshot()?.runtime?.status === 'running') out.push({ kind: 'tournament' });
  for (const sc of store.getSchedules()) { // @strip(basic)
    if (sc.enabled && !sc.completed && (sc.accountIds || []).some(id => ids.has(id))) out.push({ kind: 'schedule', name: sc.name || sc.taskName, startAt: sc.startAt, accounts: sc.accountIds.filter(id => ids.has(id)).map(name) }); // @strip(basic)
  } // @strip(basic)
  return out;
}

async function stopAutoTradeConflicts(accountIds, { keepAutoPlay = false } = {}) {
  const ids = new Set(accountIds);
  await engine.stopMany(Object.entries(engine.states()).filter(([id, r]) => ids.has(id) && autoPlayClashes(id, r, keepAutoPlay)).map(([id]) => id), { reason: 'Stopped for Auto Trade' });
  if (equipment?.accountId && ids.has(equipment.accountId)) await equipment.close();
  if (market?.snapshot()?.busy) await market.stop();
  if (tournament?.snapshot()?.runtime?.status === 'running') await tournament.stop();
}
// @strip-end

// Auto Play over the salary cap while Auto Trade (with "keep Auto Play") works on that account
// (user 2026-11-13): instead of stopping, Quick Play waits for Auto Trade to make room (it lists,
// trades, fires or makes cards there: capRelief) or 2 minutes, at most 10 times.
const CAP_WAIT_MS = 2 * 60 * 1000;
const CAP_WAIT_TRIES = 10;
const capWaiters = new Map(); // accountId -> Set(resolve)
function capRelief(accountId) {
  const set = capWaiters.get(accountId);
  if (!set) return;
  capWaiters.delete(accountId);
  for (const done of set) done('relief');
}
function autoPlayCapWait({ accountId, attempt, signal }) {
  // Auto Trade (with "keep Auto Play") or the automatic Draft makes room on that account
  const helper = (autoTrade?.keepsAutoPlay?.() && autoTrade.worksWith(accountId)) || autoDraft?.worksWith?.(accountId);
  if (!helper || attempt > CAP_WAIT_TRIES) return Promise.resolve(false);
  return new Promise(resolve => {
    let timer = null;
    const done = why => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); capWaiters.get(accountId)?.delete(done); resolve(why !== 'abort'); };
    const onAbort = () => done('abort');
    timer = setTimeout(() => done('timeout'), CAP_WAIT_MS);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (!capWaiters.has(accountId)) capWaiters.set(accountId, new Set());
    capWaiters.get(accountId).add(done);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#F4F6F8',
    title: PRODUCT_NAME,
    icon: ICON_PNG,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  // Development build: pinning the taskbar button relaunches through the launcher with the DT icon.
  if (process.platform === 'win32' && !app.isPackaged) {
    try { mainWindow.setAppDetails({ appId: APP_ID, appIconPath: ICON_ICO, appIconIndex: 0, relaunchCommand: `wscript.exe "${LAUNCHER}"`, relaunchDisplayName: PRODUCT_NAME }); } catch {}
  }
  setupTray();
  mainWindow.on('close', event => {
    if (app.__reallyQuit || app.__closingTasks || !store?.getSettings()?.closeToTray) return;
    event.preventDefault();
    mainWindow.hide();
  });
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) mainWindow.loadURL(devUrl);
  else mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  // also after a reload (the page crashed and came back): a full new start
  mainWindow.webContents.on('did-finish-load', () => { stateInFlightAt = 0; emitState(); });
  // The page process died (out of memory, GPU): it used to stay white while the tasks went
  // on. It is logged and the page loaded again; the tasks keep running.
  let reloads = [];
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    stateInFlightAt = 0;
    if (details?.reason === 'clean-exit' || app.__reallyQuit || app.__closingTasks) return;
    activity?.add({ level: 'warning', taskName: 'App', code: 'app.rendererGone', params: { reason: details?.reason || '?', code: details?.exitCode ?? '' }, message: `The window crashed (${details?.reason || '?'}) and was reloaded; the tasks went on.` });
    reloads = reloads.filter(at => Date.now() - at < 60000);
    if (reloads.length >= 3) return; // crashing again and again: left as it is
    reloads.push(Date.now());
    setTimeout(() => { try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.reload(); } catch {} }, 1000);
  });
}

function initServices() {
  systemLocale = app.getLocale() || 'en-US';
  dataDir = path.join(app.getPath('userData'), 'DreamTeamAutomator');
  ensureDir(dataDir);
  store = new AppStore(dataDir);
  // Trading Hall is session-only: old scan results must never survive an app restart.
  store.saveTradingRows([]);
  activity = new ActivityService(store, emitState, { logDir: path.join(dataDir, 'logs') });
  const addActivity = activity.add.bind(activity);
  activity.add = entry => { const r = addActivity(entry); notifyDone(entry); return r; };
  gameHealth = new GameHealth({ activity, onChanged: emitState });
  // Bakım seçeneği (user 2026-12-14): when the game is down (the quick checks failed) every automation
  // stops like "Stop all automations"; when it is back they start again ('resume') or wait for the
  // user with a notice and a sound ('manual'). Off by default.
  gameHealth.onDeclaredDown = () => { maintenanceDown().catch(() => {}); };
  gameHealth.onBack = () => { maintenanceUp().catch(() => {}); };
  accountProfile = new AccountProfileService({ store, onChanged: emitState, activity });
  // IP routes (user 2026-12-17): chosen accounts go out through other IPs (free cloud servers over SSH)
  netRoutes = new NetRoutes({ store, activity, onChanged: emitState });
  require('./services/game-socket.cjs').GameSocket.routeAgent = userId => netRoutes.agentForUser(userId);
  // every signed-in socket (also Auto Play's Quick Play task, tournaments, Trading Hall) takes its account's route
  require('./services/sio.cjs').setRouter(userId => (userId ? netRoutes.agentForUser(userId) : null));
  registry = new TaskRegistry({ taskDir: taskDir(), bundledTaskDir: bundledTasksDir() });
  browserService = new BrowserService({
    dataDir,
    activity,
    stadiumObserver: (accountId, page) => accountProfile.captureStadium(accountId, page)
  });
  accountProfile.setBasicInfoSource(page => browserService.basicInfoFor(page));
  // Cloudflare Turnstile on the game's login (2026-12-14): the installed Chrome (own profile)
  // makes the tokens every HTTP sign in needs (an Electron window always failed the check)
  {
    let tsLoggedAt = 0;
    turnstileFarm = new TurnstileFarm({ open: chromeOpener({ profileDir: path.join(dataDir, 'turnstile-chrome'), connect: url => require('playwright').chromium.connectOverCDP(url) }), tabs: 4, log: (level, message) => {
      if (Date.now() - tsLoggedAt < 60000) return; tsLoggedAt = Date.now();
      activity.add({ level, accountId: null, accountName: '', taskName: 'Sign in', code: /tick the box/.test(message) ? 'gs.tsClick' : 'gs.tsError', params: { error: message }, message });
    } });
    // a routed account's check is solved behind its own IP: one Chrome per route, opened on first need
    const routeFarms = new Map();
    const farmFor = route => {
      if (!routeFarms.has(route)) {
        const port = String(route).split(':').pop().replace(/\D/g, '');
        routeFarms.set(route, new TurnstileFarm({ open: chromeOpener({ profileDir: path.join(dataDir, `turnstile-chrome-${port}`), proxy: route, connect: url => require('playwright').chromium.connectOverCDP(url) }), tabs: 1, log: (level, message) => {
          if (Date.now() - tsLoggedAt < 60000) return; tsLoggedAt = Date.now();
          activity.add({ level, accountId: null, accountName: '', taskName: 'Sign in', code: /tick the box/.test(message) ? 'gs.tsClick' : 'gs.tsError', params: { error: message }, message });
        } }));
      }
      return routeFarms.get(route);
    };
    closeRouteFarms = () => { for (const f of routeFarms.values()) { try { f.close(); } catch {} } routeFarms.clear(); };
    setTokenSource((signal, route) => (route ? farmFor(route).token(signal) : turnstileFarm.token(signal)));
  }
  browserService.routeProxy = id => netRoutes.browserProxy(id);
  gameSessions = new GameSessions({ browserService, credentials, accountProfile, activity, savePath: path.join(dataDir, 'sessions.dat'), routeFetch: id => netRoutes.fetchFor(id), onNewLogin: id => netRoutes?.noteLogin(id) });
  netRoutes.apply();
  gameSessions.startRecheck();
  require('./services/game-socket.cjs').GameSocket.onAuthLost(cookie => { gameSessions.authLost(cookie, id => store.getAccounts().find(a => a.id === id)).catch(() => {}); });
  // Kartlar page 1 (user 2026-12-17): its account is the page's own (settings.cardsFirstAccountId) and
  // choosing it no longer makes the account Main; not chosen = Main, as before
  firstCardsId = () => {
    const own = store.getSettings?.()?.cardsFirstAccountId;
    if (own && store.getAccounts().some(a => a.id === own)) return own;
    return accountProfile?.snapshot?.()?.mainAccountId || store.getAccountProfile?.()?.mainAccountId || null;
  };
  const firstCardsStore = new Proxy(store, { get(t, k) {
    if (k === 'getAccountProfile') return () => ({ ...(t.getAccountProfile() || {}), mainAccountId: firstCardsId() });
    const v = t[k]; return typeof v === 'function' ? v.bind(t) : v;
  } });
  const firstCardsProfile = { snapshot: () => ({ ...(accountProfile?.snapshot?.() || {}), mainAccountId: firstCardsId() }) };
  cards = new CardsService({ store: firstCardsStore, activity, accountProfile: firstCardsProfile, sessions: gameSessions, onChanged: emitState });
  if (cards.clearedCustomTeams) activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Cards', code: 'cd.customCleared', params: { count: cards.clearedCustomTeams }, message: `User-given teams were removed · ${cards.clearedCustomTeams} player(s) back on the game's own team · roles kept` });
  ensureLockedRoles();
  dailyRoutine = new DailyRoutineService({ store, activity, sessions: gameSessions, gameHealth, onChanged: emitState, routeFetch: id => netRoutes.fetchFor(id) });
  customerGuard.configure({ store, activity, onChanged: emitState, signIns: (id, steps) => dailyRoutine.signInsFor(id, steps) }); // @strip(pro,basic,match)
  // PK places (game patch 2026-12-14: 20 teams per IP in PK matches at once) + daily match counts
  pkGate = new PkGate({ store, roleOf: accountRoleOf, accounts: () => store.getAccounts(), onChanged: emitState, routeOf: id => netRoutes.routeOf(id) });
  dailyRoutine.pkGate = pkGate; // Friendly / Group Match refused for the IP limit wait for a place
  engine = new TaskEngine({
    gameHealth,
    sessions: gameSessions,
    // Quick Play search queue: the other accounts one at a time (never paired with each other);
    // Dummy accounts search whenever they are ready (user 2026-11-25)
    // one Quick Play search at a time for every account: two of ours never meet (user 2026-12-14)
    laneOf: () => 'main',
    pkGate,
    capWait: autoPlayCapWait,
    store, credentials, registry, browserService, activity, onChanged: emitState,
    beforeRun: ({ account, signal }) => dailyRoutine.runIfDue(account, { signal }),
    beforeRunNextAt: accountId => dailyRoutine.nextDueAt(accountId)
  });
  // Group Match helpers: accounts whose Auto Play runs fill a short party / form the opponent party
  dailyRoutine.setHelpers({ idle: () => engine.idleRunning(), hold: (id, fn) => engine.hold(id, fn) });
  scheduler = new SchedulerService({ store, engine, activity, onChanged: emitState, pauseServices: (ids, name) => pauseServicesFor(ids, name) }); // @strip(basic)
  // @strip-begin(match)
  // @strip-end
  scout = new ScoutService({ store, activity, sessions: gameSessions, cardsService: cards, accountProfile, gameHealth, onChanged: emitState });
  trading = new TradingHallService({ store, credentials, browserService, activity, onChanged: emitState });
  // Trading Hall auto refresh: N after the previous scan ended, waits while the game is down / everything is stopped
  trading.startAuto({
    getConfig: () => { const s = store.getSettings() || {}; return { enabled: s.tradeAutoRefresh, value: s.tradeAutoValue, unit: s.tradeAutoUnit, stopPrice: s.tradeStopPrice, scanCurrency: s.tradeScanCurrency }; },
    isPaused: () => Boolean(gameHealth?.isDown?.() || globalPause)
  });
  dailyRewards = new DailyRewardService({ store, activity, engine, sessions: gameSessions, gameHealth, isPaused: () => Boolean(globalPause), onChanged: emitState });
  const friendNet = new FriendNetwork({ store, sessions: gameSessions, activity, perSide: () => autoTrade?.lastConfig?.spendersPerSide, onChanged: () => { if (autoTrade) autoTrade.revision++; emitState(); } }); // @strip(match)
  //@only(match) const friendNet = new FriendNetwork({ store, sessions: gameSessions, activity, onChanged: emitState });
  // @strip-begin(match)
  autoTradeDeps = { onRoster: id => capRelief(id), cardBusy: () => Boolean(synthesis?.snapshot().running || activate?.snapshot().running), friendNet, pauseAccount: pauseAccountForTrade, onSpenderListed: e => buy?.recordListed?.(e), gameHealth, store, credentials, activity, sessions: gameSessions, accountProfile, onChanged: emitState, onAttention: autoTradeAttention, onScout: (id, reply) => scout.showSocketScout?.(id, reply), onCycleEnd: () => cards.refresh() };
  autoTrade = new AutoTradeEngine(autoTradeDeps);
  // the other targets' runs count as Auto Trade for every other service
  { const uses = autoTrade.usesAccount.bind(autoTrade); autoTrade.usesAccount = id => uses(id) || [...autoTradeExtra.values()].some(e => e.usesAccount(id)); }
  { const works = autoTrade.worksWith?.bind(autoTrade); if (works) autoTrade.worksWith = id => works(id) || [...autoTradeExtra.values()].some(e => e.worksWith?.(id) && e.isRunning?.()); }
  // its own accounts never in Auto Trade at the same time (and the other way round)
  cardFactory = new CardFactoryMulti({ store, activity, sessions: gameSessions, createSocket: undefined, friendNet, gameHealth, onChanged: emitState,
    roomDetails: () => autoTrade?.roomDetails?.() || null,
    usedElsewhere: id => Boolean(autoTrade?.usesAccount?.(id) || autoTrade?.worksWith?.(id) && autoTrade?.isRunning?.()),
    pauseAccount: async (id, task) => { const r1 = await pauseServicesFor([id], task, { prefix: 'cfp', logTask: task, skipFactory: true, skipAutoBuy: true }); const r2 = await pauseTasksFor([id], task, 'cfp'); return async () => { await r2(); await r1(); }; } });
  // @strip-end
  market = new MarketService({ store, activity, accountProfile, sessions: gameSessions, onChanged: emitState, isBusy: id => Boolean(hunter?.usesAccount?.(id)) || Boolean(listingMove?.usesAccount?.(id)) });
  // Pazar · move picked listings to an account and list them there at the same price (user 2026-12-17)
  listingMove = new ListingMove({ store, activity, sessions: gameSessions, onChanged: emitState, rowsOf: ids => ids.map(id => market.relist?.rows?.[id]).filter(Boolean), allRows: () => Object.values(market.relist?.rows || {}), afterRun: ids => { market.loadRelist?.(ids)?.catch?.(() => {}); }, pauseAccounts: ids => pauseTasksFor(ids, 'Listing move', 'lm') }); // @strip(match)
  const alertedDays = new Map(); // playerId -> day already reported // @strip(basic,match)
  rosters = new RostersService({ store, activity, onChanged: emitState });
  bag = new BagService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState, onCardPlayers: (id, rows) => draft?.addRows(id, rows) });
  //@only(match) tradePricing = new TradePricing({ store, onChanged: emitState });
  // injured starters: a new player off the Scouts (user 2026-11-24); accounts Auto Trade uses are left alone
  injuryGuard = new InjuryGuard({ store, activity, sessions: gameSessions, onChanged: emitState, friendNet, isBusy: id => Boolean(autoTrade?.usesAccount?.(id)),
    priceOf: (row, accountId) => { const r = (autoTrade || tradePricing)?._listPrice?.({ id: row.id, baseSalary: row.value, signedSalary: row.salary ?? row.value, stok: draftRowStok(row) }, accountId); return r && !r.fire ? { price: r.price, currency: r.currency, isDefault: Boolean(r.isDefault) } : null; } });
  setInjuryGuard(injuryGuard);
  labor = new LaborService({ store, activity, sessions: gameSessions, onChanged: emitState, onLaborPlayers: (id, rows) => draft?.addRows(id, rows) });
  players = new PlayersService({
    store, activity, onChanged: emitState,
    onRefreshed: (list, previousById, { day }) => {
      // @strip-begin(basic,match)
      const hits = watchAlerts(buy?.snapshot().watch, list, previousById).filter(h => alertedDays.get(h.playerId) !== day);
      for (const h of hits) {
        alertedDays.set(h.playerId, day);
        activity.add({ level: 'warning', accountId: null, accountName: '', taskName: 'Auto Buy', code: 'wl.alert', params: { name: h.name, value: h.value, base: h.base, pct: h.pct, kind: h.becameBase ? 'base' : 'drop' }, message: `Watched ${h.name}: ${h.becameBase ? 'fell to its Base' : `value ${h.pct}%`} · ${h.value} (Base ${h.base})` });
      }
      if (hits.length) autoTradeAttention('watchAlert', hits.map(h => `${h.name} ${h.becameBase ? 'Base' : h.pct + '%'}`).join(', '));
      // @strip-end
      // a new game list: compare it with the value prediction made before
      valuePredict?.refresh({ automatic: true }).catch(() => {});
      // the game's injury flags change with the daily list: the automatic replacement (when on)
      injuryGuard?.autoRun('daily').catch(() => {});
    }
  });
  synthesis = new SynthesisService({ store: firstCardsStore, activity, sessions: gameSessions, cards, onChanged: emitState, onDone: () => cards.refresh() });
  // Auto Trade over (done, Stop, TK out, an error) with "then Synthesis" on (user 2026-11-24): the
  // Synthesis "Do both" button — No Team first, then Team — with the levels chosen on its page
  // @strip-begin(match)
  autoTrade.onFinished = state => {
    if (state.config?.synthAfter === false) return;
    const add = (level, code, params, message) => activity.add({ level, accountId: state.config?.mainId || null, accountName: '', taskName: 'Auto Trade', code, params, message });
    // the run's main is not the profile's Main (user 2026-12-14: it always started on Main): a customer
    // account gets the customer Cards synthesis; any other account none (Synthesis works on Main only)
    const runMain = state.config?.mainId || null;
    const accountNameOf = id => store.getAccounts().find(a => a.id === id)?.name || id;
    const profileMain = firstCardsId(); // the account of Kartlar page 1 (Main unless another is chosen there)
    if (runMain && profileMain && runMain !== profileMain) {
      if (customerGuard.snapshot().ids.includes(runMain) && customerCards) { // @strip(pro,basic)
        // a Müşteri › Kartlar page that has this account open is used; else the first page
        const page = [...(customerSheets?.sheets.values() || [])].find(p => p.view.chosen() === runMain); // @strip(pro,basic)
        const syn = page ? page.synthesis : customerCards.synthesis; // @strip(pro,basic)
        if (syn.snapshot().running) { add('info', 'at2.synthBusy', {}, 'Synthesis is already running · not started again'); return; } // @strip(pro,basic)
        try { if (!page) customerCards.view.choose(runMain); syn.start({ mode: 'both' }); add('info', 'at2.synthAfterCustomer', { name: accountNameOf(runMain) }, `Auto Trade is over · Synthesis started on ${accountNameOf(runMain)} (Customers › Cards)`); } // @strip(pro,basic)
        catch (error) { add('warning', 'at2.synthFailed', { error: error.message }, `Synthesis could not start: ${error.message}`); } // @strip(pro,basic)
        return; // @strip(pro,basic)
      } // @strip(pro,basic)
      add('info', 'at2.synthNotMain', { name: accountNameOf(runMain) }, `Synthesis was not started · it works on Main only, this run's main was ${accountNameOf(runMain)}`);
      return;
    }
    if (synthesis.snapshot().running) { add('info', 'at2.synthBusy', {}, 'Synthesis is already running · not started again'); return; }
    const levels = store.getSettings()?.synthLevels;
    try { synthesis.start({ mode: 'both', levels: Array.isArray(levels) && levels.length ? levels : undefined }); add('info', 'at2.synthAfter', {}, 'Auto Trade is over · Synthesis started (No Team, then Team)'); }
    catch (error) { add('warning', 'at2.synthFailed', { error: error.message }, `Synthesis could not start: ${error.message}`); }
  };
  // @strip-end
  props = new PropService({ store, activity, sessions: gameSessions, onChanged: emitState });
  activate = new ActivateService({ store: firstCardsStore, activity, sessions: gameSessions, cards, onChanged: emitState });
  cardSheets = new CardSheets({ store, activity, sessions: gameSessions, onChanged: emitState, first: { synthesis, activate, mainId: () => firstCardsId() } });
  customerCards = createCustomerCards({ store, activity, sessions: gameSessions, customerIds: () => customerGuard.snapshot().ids, onChanged: emitState }); // @strip(pro,basic,match)
  // @strip-begin(pro,basic,match)
  customerSheets = new CardSheets({
    store, activity, sessions: gameSessions, onChanged: emitState, listKey: 'customerCardSheets', listFile: 'customer-card-sheets.json', keyPrefix: 'csheet', filePrefix: 'customer-card-sheet',
    accounts: () => { const ids = new Set(customerGuard.snapshot().ids); return store.getAccounts().filter(a => ids.has(a.id)); },
    starChoice: true, ownSettings: CUSTOMER_CARD_SETTINGS,
    first: { synthesis: customerCards.synthesis, activate: customerCards.activate, mainId: () => customerCards.view.chosen() },
    extraBusy: id => { const o = cardSheets?.busyElsewhere(id); return o ? `Kartlar ${cardSheets._nameOf(o)}` : null; }
  });
  cardSheets.extraBusy = id => { const o = customerSheets?.busyElsewhere(id); return o ? `Müşteri ${customerSheets._nameOf(o)}` : null; };
  // @strip-end
  tower = new TowerService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState });
  buy = new BuyService({ store, activity, gameHealth, sessions: gameSessions, accountProfile, onChanged: emitState, onAttention: autoTradeAttention, /* Auto Buy no longer updates the Trading Hall (user 2026-12-04); only a buy from the hall's own table removes that listing */ onBought: (ticketId, source) => { if (source === 'hall') trading?.removeTicket(ticketId); }, pauseAccount: pauseAccountForBuy, busyAccounts: () => busyForBuy() });
  // @strip-begin(basic)
  // Scout Avcısı: its own friend connections (Auto Trade keeps its own), Auto Trade's pricing, the
  // bought table of Auto Buy; an account Auto Trade uses or whose Auto Play is in the browser is left alone
  hunter = new ScoutHunter({
    store, activity, gameHealth, sessions: gameSessions, onChanged: emitState,
    friendNet: new FriendNetwork({ store, sessions: gameSessions, activity, onChanged: emitState }),
    priceOf: (player, accountId) => { const r = (autoTrade || tradePricing)?._listPrice?.(player, accountId); return r ? (r.fire ? { fire: true } : { price: r.price, currency: r.currency, isDefault: r.isDefault }) : null; },
    recordListed: e => buy?.recordListed?.(e),
    roleOf: accountRoleOf,
    isBusy: id => Boolean(autoTrade?.usesAccount?.(id)) || Boolean(market?.usesAccount?.(id)) || Boolean(listingMove?.usesAccount?.(id)) || (engine?.workers?.get(id)?.status === 'running' && engine.workers.get(id).mode === 'browser')
  });
  // @strip-end
  // a "Stop all automations" from before the restart holds: nothing resumes until Resume
  const pausedAtBoot = restoreGlobalPause();
  setTimeout(() => { if (!globalPause) hunter.resumeIfRunning(); }, 15000).unref?.(); // @strip(basic)
  if (pausedAtBoot) activity.add({ level: 'warning', accountId: null, accountName: '', taskName: 'Automations', code: 'gp.stillPaused', params: {}, message: 'All automations are still stopped (stopped before the app was closed)' });
  // own-account pairing tells Dummies by the role id 'dummy'; the user's Dummy role may have an id
  // of its own (found by its name, like everywhere else): 2026-12-26 the 1000 Dummies (id
  // 'rmwv…') counted as main accounts, 508 / 1016 "mains" stood in the pairing line
  const pairRoleOf = id => { const r = accountRoleOf(id); return r !== 'dummy' && isDummyRoleId(r) ? 'dummy' : r; };
  pvp = new PvpService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState, roleOf: pairRoleOf, pauseAccounts: ids => pauseTasksFor(ids, 'PVP', 'pvp') });
  goup = new GoUpService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState, roleOf: pairRoleOf, pauseAccounts: ids => pauseTasksFor(ids, 'Go-up', 'gu') });
  dailyBoss = new DailyBossService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState });
  eliteAscent = new EliteAscentService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState });
  office = new OfficeService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState });
  // Office → Lonca: reads only when the page asks; a manual donation counts as the day's routine one
  alliance = new AllianceService({ store, activity, gameHealth, sessions: gameSessions, hooks: { donated: id => dailyRoutine?.noteDonation?.(id) } });
  // Office → Lonca → Görevler: the alliance task Sign Free Agent on the chosen accounts (user 2026-12-31)
  guildTasks = new GuildTaskService({ store, activity, sessions: gameSessions, onChanged: emitState, pauseAccounts: ids => pauseTasksFor(ids, 'Guild tasks', 'gt'),
    members: () => (alliance?.scannedAt ? new Set(alliance.alliances.flatMap(a => a.members.map(m => m.accountId))) : null) });
  // Çanta → Mağazalar: PVP / Guild / Go-up shop points + exclusive equipment; guild points from the Lonca read
  shop = new ShopService({ store, activity, sessions: gameSessions, onChanged: emitState, readGuild: () => alliance.readPoints().catch(error => { error.points = alliance.points; throw error; }) });
  big3 = new Big3Auto({ store, activity, office, gameHealth, isPaused: () => Boolean(globalPause), onChanged: emitState });
  office.big3AutoOn = () => big3.enabled();
  magicTeam = new MagicTeamService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState });
  skills = new SkillsService({ store, activity, sessions: gameSessions, onChanged: emitState });
  professional = new ProfessionalService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState });
  secretArena = new SecretArenaService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState });
  valuePredict = new ValuePredictService({ store, activity, onChanged: emitState, injuries: () => injuries?.snapshot() });
  injuries = new InjuryService({ store, activity, onChanged: emitState });
  // Auto Play stops only on a side the TK transfer signs in, while it uses it (user 2026-12-06) // @strip(match)
  tkTransfer = new TkTransferService({ store, activity, sessions: gameSessions, onChanged: emitState, pauseAccounts: ids => pauseTasksFor(ids, 'TK Transfer', 'tk') }); // @strip(match)
  // @strip-begin(match)
  apkTransfer = new ApkTransferService({ store, activity, sessions: gameSessions, friendNet, accountProfile, onChanged: emitState,
    // every other account may supply cheap players: Auto Trade's own accounts are skipped, the others' Auto Play is stopped only while they help
    isBusy: id => Boolean(autoTrade?.usesAccount?.(id)), pauseHelpers: ids => pauseTasksFor(ids, 'APK Transfer', 'apk') });
  // @strip-end
  quiz = new QuizService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState });
  cheer = new CheerService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState });
  dailySlot = new DailySlotService({ store, activity, engine, gameHealth, sessions: gameSessions, onChanged: emitState });
  chat = new ChatService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState });
  draft = new DraftService({
    store, activity, gameHealth, sessions: gameSessions, accountProfile, onChanged: emitState, onAttention: autoTradeAttention,
    quietFor: id => Boolean(autoDraft?.worksWith?.(id)),
    // Auto Trade's pricing for a drafted player (its Stok / Satılabilir price, the discounted one
    // when it was signed at the 5% cut)
    priceOf: (row, accountId) => { const r = (autoTrade || tradePricing)?._listPrice?.({ id: row.id, baseSalary: row.value, signedSalary: row.salary ?? row.value, stok: draftRowStok(row) }, accountId); return r ? (r.fire ? { fire: true } : { price: r.price, currency: r.currency, isDefault: Boolean(r.isDefault) }) : null; }
  });
  // Automatic Draft (user 2026-11-24): accounts Auto Trade works on are left alone; Auto Play over
  // the cap waits for it (capRelief); role directions and the cheap price come from Auto Trade's form
  autoDraft = new AutoDraftService({ store, activity, draft, onChanged: emitState, isBusy: id => Boolean(autoTrade?.usesAccount?.(id)), capRelief: id => capRelief(id), atConfig: () => draftRoutes() });
  equipment = new EquipmentService({ store, activity, sessions: gameSessions, onChanged: emitState });
  // @strip-begin(basic)
  signup = new SignupService({
    store, activity, sessions: gameSessions, onChanged: emitState,
    addAccount: payload => addAccountRecord({ ...payload, role: signupRole }),
    // the starting roster must have no injured player: the game's flag or the NBA injury list
    injuredName: name => Boolean(name && (store.getInjuries?.()?.players || {})[normInjuryName(name)]),
    // registered by an earlier run that stopped before the team (no team name seen yet)
    // a prefix goes on after its highest number, kept per prefix
    lastNumber: prefix => Number(store.getSettings().signupNumbers?.[prefix.toLowerCase()]) || 0,
    saveLastNumber: (prefix, n) => { const s = store.getSettings(); const k = prefix.toLowerCase(); if ((Number(s.signupNumbers?.[k]) || 0) < n) store.saveSettings({ ...s, signupNumbers: { ...(s.signupNumbers || {}), [k]: n } }); },
    isUnfinished: a => String(a.login || '').toLowerCase().startsWith(`${String(a.name).toLowerCase()}@`) && !store.getAccountProfile().accounts?.[a.id]?.teamName,
    // the new account joins the daily routine (Daily Signin streak, tasks, Friendly Match)
    setDaily: id => {
      const settings = store.getSettings();
      const ids = Array.isArray(settings.dailyRoutineAccountIds) ? settings.dailyRoutineAccountIds : [];
      if (!ids.includes(id)) store.saveSettings({ ...settings, dailyRoutineAccountIds: [...ids, id] });
    },
    startAccount: async id => {
      const account = store.getAccounts().find(a => a.id === id);
      const taskId = account?.selectedTaskId || defaultTaskId();
      if (!account || !taskId) throw new Error('Task 1 is not available.');
      await engine.startAccount(id, taskId, { visibleBrowser: false, forceFresh: false });
    }
  });
  // @strip-end
  tournament = new TournamentService({ store, credentials, browserService, accountProfile, activity, sessions: gameSessions, onChanged: emitState });
  tournamentLevel = new TournamentLevelService({ store, activity, tournament, onChanged: emitState, createSocket: (url, options) => tournament.createSocket(url, options) }); // @strip(basic)
  tournamentLevel.start(); // @strip(basic)
  // Turnuva → Canlı and Rotasyon (user 2026-11-13): both run by themselves, nothing to start
  tournamentLive = new TournamentLive({ store, activity, engine, gameHealth, onChanged: emitState }); // @strip(basic)
  tournamentLive.start(); // @strip(basic)
  matchControl = new MatchControl({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState, roleOf: accountRoleOf, isDummyRole: roleId => isDummyRoleId(roleId), allowed: (id, mode) => mode !== 'tournament' || tournamentLive.rotationOn(id) }); // @strip(basic)
  matchControl.start(); // @strip(basic)
  // OTS (user 2026-12-03): its own weekly schedule (Thu–Sun rounds), one timer, switch on the OTS tab
  ots = new OtsService({ store, activity, gameHealth, sessions: gameSessions, onChanged: emitState, hooks: { pauseFor: pauseForOts, autoPlayIds: autoPlayIdsOf } }); // @strip(basic)
  ots.start(); // @strip(basic)
  // @strip-begin(basic)
  scheduler.registerBuiltin('tournament-register', (accountIds, { signal }) => tournament.runAndWait(accountIds, { signal }));
  scheduler.registerBuiltin('market-claim', async (accountIds, { signal }) => {
    const onAbort = () => market.stop();
    signal?.addEventListener('abort', onAbort, { once: true });
    try { await market.claim(accountIds, { concurrency: store.getSettings()?.marketScanParallel }); } finally { signal?.removeEventListener('abort', onAbort); }
  });
  scheduler.registerBuiltin('pvp-arena', (accountIds, { signal, onAccountDone }) => pvp.runAndWait(customerGuard.filter(accountIds, 'pvp', 'PVP Arena'), { signal, source: 'schedule', onAccountDone }), { gate: (accountIds, { signal }) => pvp.waitForArena(signal) });
  scheduler.registerBuiltin('goup', (accountIds, { signal, onAccountDone }) => goup.runAndWait(customerGuard.filter(accountIds, 'goup', 'Go-up'), { signal, source: 'schedule', onAccountDone, mode: store.getSettings()?.goupMode, gapSec: store.getSettings()?.goupGapSec }));
  scheduler.registerBuiltin('market-relist', (accountIds, { signal }) => market.relistRecent(accountIds, { signal }));
  scheduler.start();
  new AutoPlayStop({ store, engine, activity, onChanged: emitState, onAttention: autoTradeAttention, scheduleTournament: addDailyTournamentSchedule, schedulePvp: addDailyPvpSchedule, cleanPvp: cleanStalePvp }).start();
  // @strip-end
  // daily data cleanup: browser caches, profiles of removed accounts, old logs (never passwords / settings / license)
  dataCleanup = new DataCleanup({ store, activity, dataDir, isOpen: id => Boolean(browserService?.shared?.has(id)), onChanged: emitState });
  dataCleanup.start();
  players.start();
  valuePredict.start();
  injuries.start();
  dailyRewards.start();
  office.start();
  big3.start();
  gameEvents = new GameEvents({ store, activity, onChat: emitState, onSalaryUpdate: async () => { await players.refresh({ automatic: true, pushed: true }); } });
  gameEvents.start();
  social = new SocialService({ store, activity, sessions: gameSessions, onChanged: emitState, roleOf: accountRoleOf });
  social.start();
  // @strip-begin(basic)
  // an account creation the app was closed in the middle of: go on with it
  const pendingSignup = store.getSettings().signupJob;
  if (pendingSignup?.count > 0 && pendingSignup.passwordEncrypted) {
    setTimeout(() => {
      activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Account creation', code: 'su.resume', params: { prefix: pendingSignup.prefix, n: pendingSignup.count }, message: `Account creation continues · ${pendingSignup.prefix} · ${pendingSignup.count} left` });
      runSignupJob(pendingSignup);
    }, 30000);
  }
  // @strip-end
  // Level / TK / TIX / APK of every account, read from the game every few minutes
  // (the Stadium is seen only when Auto Play opens Chromium).
  const { GameSocket } = require('./services/game-socket.cjs');
  const refreshProfiles = () => accountProfile.refreshFromGame({ openSocket: signal => GameSocket.open({ signal }) }).catch(() => {});
  setTimeout(refreshProfiles, 20000);
  setInterval(refreshProfiles, PROFILE_REFRESH_MS);
  syncMcpServers(); // @strip(match)
}

// @strip-begin(match)
// Dev only: one Playwright MCP server per account in the project's .mcp.json.
let mcpSyncChain = Promise.resolve();
function syncMcpServers() {
  if (app.isPackaged) return;
  // Many account changes in a row (bulk creation) make one sync a few seconds later.
  clearTimeout(mcpSyncTimer);
  mcpSyncTimer = setTimeout(runMcpSync, 5000);
}
let mcpSyncTimer = null;
function runMcpSync() {
  // Serialized so two quick account changes never seed the same profile twice.
  mcpSyncChain = mcpSyncChain
    .then(() => syncMcpConfig({ projectRoot: path.join(__dirname, '..', '..'), dataDir, accounts: store.getAccounts() }))
    .then(result => { for (const err of result.errors) console.warn('[mcp] seed failed', err); })
    .catch(err => console.warn('[mcp] sync failed:', err.message));
}
// @strip-end

function defaultTaskId() { return registry.list().find(t => !t.loadError)?.id || null; }

// @strip-begin(basic)
// Bulk account creation keeps its job in the settings until it ends, so closing the app
// mid-run continues it at the next start (user 2026-10-31). `count` = accounts still to make.
let signupRole = null; // the role the bulk-created accounts get (the job's form)
function runSignupJob(job) {
  signupRole = job.role || null;
  store.saveSettings({ ...store.getSettings(), signupJob: job });
  const password = credentials.decryptSecret(job.passwordEncrypted);
  return signup.create({ prefix: job.prefix, count: job.count, password, avatar: job.avatar, parallel: job.parallel }, {
    onProgress: ({ created }) => { const s = store.getSettings(); if (s.signupJob) store.saveSettings({ ...s, signupJob: { ...s.signupJob, count: Math.max(0, job.count - created) } }); }
  }).catch(() => null).finally(() => { const { signupJob, ...rest } = store.getSettings(); if (signupJob) store.saveSettings(rest); emitState(); });
}
// @strip-end

// Adds an account (Accounts page, bulk account creation).
// The accounts as the app shows them: the Müşteri-role accounts always right under Main
// (user 2026-12-12), whatever the dragged order; the rest keep it.
function customersUnderMain(list) {
  const main = store.getAccountProfile()?.realMainAccountId;
  const isCust = a => a.role === 'customer' && a.id !== main;
  if (!main || !list.some(isCust)) return list;
  const rest = list.filter(a => !isCust(a));
  const i = rest.findIndex(a => a.id === main);
  if (i < 0) return list;
  rest.splice(i + 1, 0, ...list.filter(isCust));
  return rest;
}

function addAccountRecord(payload) {
  const accounts = store.getAccounts();
  // the same record (and encryption) as the Kartlar edition's "Hesap ekle": account-records.cjs
  const account = newAccountRecord(payload, { encryptSecret: credentials.encryptSecret, selectedTaskId: payload?.selectedTaskId || defaultTaskId() });
  const id = account.id;
  // the role chosen on the form (user 2026-12-12; Side by default = no role)
  const role = String(payload?.role || '');
  if (role && !['main', 'main2', 'side'].includes(role) && (role === 'customer' || (store.getSettings()?.accountRoleDefs || []).some(d => d.id === role))) account.role = role;
  accounts.push(account); store.saveAccounts(accounts);
  if (role === 'main') accountProfile.setMainAccount(id);
  if (role === 'main2') accountProfile.setSecondMain(id);
  activity.add({ level: 'success', accountId: id, accountName: account.name, message: 'Account added.' });
  syncMcpServers(); // @strip(match)
  emitState(); return sanitizeAccount(account);
}

function registerIpc() {
  // A user action shows its result at once: the states around any page call compare every part,
  // big ones too (see onlyChanged).
  if (!ipcMain.__stateForce) {
    const rawHandle = ipcMain.handle.bind(ipcMain);
    ipcMain.handle = (channel, fn) => rawHandle(channel, (...args) => {
      stateForceAt = Date.now();
      return Promise.resolve().then(() => fn(...args)).finally(() => { stateForceAt = Date.now(); if (stateHeld.size) emitState(); });
    });
    ipcMain.__stateForce = true;
  }
  ipcMain.handle('app:bootstrap', async () => { resetStateDiff(); return JSON.stringify(snapshot()); });
  // A page action's refresh (2026-12-03): only what changed since the last send, at once — it used
  // to be a full bootstrap (~25 MB with 1146 accounts) on almost every button click.
  ipcMain.handle('app:refresh', async () => {
    sentJsonParts.length = 0;
    onlyChanged(snapshot({ incremental: true, force: true }), { force: true });
    const parts = [];
    for (let i = 0; i < sentJsonParts.length; i += 2) parts.push(`${JSON.stringify(sentJsonParts[i])}:${sentJsonParts[i + 1]}`);
    sentJsonParts.length = 0;
    parts.push(`"__seq":${++stateSeq}`);
    return `{${parts.join(',')}}`;
  });
  ipcMain.on('app:state-ack', onStateAck);
  ipcMain.handle('routes:save', async (_event, proxies) => netRoutes.save(proxies));
  ipcMain.handle('routes:check', async (_event, id) => netRoutes.check(id));
  ipcMain.handle('routes:online', async (_event, route) => netRoutes.onlineIds()[route || 'home'] || []);
  ipcMain.handle('routes:prepare', async (_event, id) => netRoutes.prepare(id));
  ipcMain.handle('routes:pick-key', async () => { const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters: [{ name: 'SSH key', extensions: ['key', 'pem', '*'] }] }); return r.canceled ? null : r.filePaths[0]; });
  // the page got a patch for a value it does not have: those parts go whole with the next state
  ipcMain.on('app:state-resync', (_event, keys) => {
    for (const key of Array.isArray(keys) ? keys.slice(0, 200) : []) if (typeof key === 'string') forgetSent(key);
    stateForceAt = Date.now();
    emitState();
  });

  ipcMain.handle('accounts:add', async (_event, payload) => addAccountRecord(payload));
  // @strip-begin(basic)
  ipcMain.handle('signup:create', async (_event, form) => {
    const clean = SignupService.validate(form || {});
    if (signup.snapshot().running) throw new Error('Account creation is already running.');
    runSignupJob({ prefix: clean.prefix, count: clean.count, avatar: clean.avatar, parallel: clean.parallel, role: ['main', 'main2', 'side'].includes(form?.role) ? null : (form?.role || null), passwordEncrypted: credentials.encryptSecret(clean.password) });
    await new Promise(r => setTimeout(r, 50));
    const snap = signup.snapshot();
    if (!snap.running && snap.error) throw new Error(snap.error);
    return snap;
  });
  ipcMain.handle('signup:stop', async () => { signup.stop(); return true; });
  // @strip-end

  // The saved order is the order every page lists the accounts in.
  ipcMain.handle('accounts:reorder', async (_event, ids) => {
    const accounts = store.getAccounts();
    const byId = new Map(accounts.map(a => [a.id, a]));
    const listed = [...new Set(Array.isArray(ids) ? ids : [])].filter(id => byId.has(id)).map(id => byId.get(id));
    // Accounts missing from `ids` (e.g. added meanwhile) keep their place at the end.
    const ordered = [...listed, ...accounts.filter(a => !listed.includes(a))];
    store.saveAccounts(ordered); emitState(); return ordered.map(a => a.id);
  });

  ipcMain.handle('accounts:update', async (_event, { id, patch }) => {
    const accounts = store.getAccounts();
    const account = accounts.find(a => a.id === id);
    if (!account) throw new Error('Account not found.');
    if (typeof patch.name === 'string') account.name = patch.name.trim() || account.name;
    if (typeof patch.login === 'string') account.login = patch.login.trim();
    if (typeof patch.password === 'string' && patch.password.length) account.passwordEncrypted = credentials.encryptSecret(patch.password);
    if (typeof patch.visibleBrowser === 'boolean') account.visibleBrowser = patch.visibleBrowser;
    if (patch.taskConfig && typeof patch.taskConfig === 'object') account.taskConfig = { ...(account.taskConfig || {}), ...patch.taskConfig };
    store.saveAccounts(accounts);
    if (typeof patch.name === 'string') syncMcpServers(); // @strip(match)
    emitState(); return sanitizeAccount(account);
  });

  ipcMain.handle('accounts:remove', async (_event, id) => {
    await market.remove(id);
    gameSessions.invalidate(id);
    await engine.stopAccount(id, { reason: 'Account removed', quiet: true });
    const accounts = store.getAccounts();
    const account = accounts.find(a => a.id === id);
    store.saveAccounts(accounts.filter(a => a.id !== id));
    accountProfile.removeAccount(id);
    browserService.deleteProfile(id);
    const schedules = store.getSchedules().map(s => ({ ...s, accountIds: s.accountIds.filter(x => x !== id) })).filter(s => s.accountIds.length); // @strip(basic)
    store.saveSchedules(schedules); // @strip(basic)
    if (account) activity.add({ level: 'warning', accountId: id, accountName: account.name, message: 'Account removed.' });
    syncMcpServers(); // @strip(match)
    emitState(); return true;
  });

  ipcMain.handle('customer:set', async (_event, key, value) => customerGuard.set(key, value)); // @strip(pro,basic,match)
  ipcMain.handle('customer:run', async () => customerGuard.runSignIns()); // @strip(pro,basic,match)
  // @strip-begin(pro,basic,match)
  const cc = () => customerCards;
  const ccDone = v => { emitState(); return v; };
  ipcMain.handle('ccards:choose', async (_event, id) => { cc().view.choose(id); return ccDone(true); });
  ipcMain.handle('ccards:settings', async (_event, patch) => { cc().view.updateOwn(patch || {}); return ccDone(true); });
  ipcMain.handle('ccards:add-role', async (_event, payload) => cc().cards.addRole(payload?.name ?? payload, payload?.color));
  ipcMain.handle('ccards:update-role', async (_event, { id, patch, name, color }) => cc().cards.updateRole(id, patch || { name, color }));
  ipcMain.handle('ccards:delete-role', async (_event, id) => cc().cards.deleteRole(id));
  ipcMain.handle('ccards:set-player-roles', async (_event, { playerKey, roleIds }) => cc().cards.setPlayerRoles(playerKey, roleIds));
  ipcMain.handle('ccards:set-hidden-roles', async (_event, { playerKey, roleIds }) => cc().cards.setHiddenRoles(playerKey, roleIds));
  ipcMain.handle('ccards:set-tracked-teams', async (_event, teams) => cc().cards.setTrackedTeams(teams));
  ipcMain.handle('ccards:refresh', async () => cc().cards.refresh());
  ipcMain.handle('ccards:reset', async () => cc().cards.resetData());
  // the customers' first page: the same account must not run on another page (either book)
  const ccGuard = () => {
    const acc = cc().view.chosen();
    const o = customerSheets?.busyElsewhere(acc, 'first');
    if (o) throw new Error(`This account already runs synthesis / activation on page "${customerSheets._nameOf(o)}".`);
    const m = cardSheets?.busyElsewhere(acc);
    if (m) throw new Error(`This account already runs synthesis / activation on page "Kartlar ${cardSheets._nameOf(m)}".`);
  };
  ipcMain.handle('ccards:synthesis-start', async (_event, options) => { ccGuard(); return cc().synthesis.start(options || {}); });
  ipcMain.handle('ccards:synthesis-stop', async () => cc().synthesis.stop());
  ipcMain.handle('ccards:activate-start', async (_event, options) => { ccGuard(); return cc().activate.start(options || {}); });
  // Müşteri › Kartlar pages (user 2026-12-20): the same calls as the Kartlar pages, on the customers' book
  const cs = () => customerSheets;
  ipcMain.handle('ccsheets:add', async () => ccDone(cs().add('')));
  ipcMain.handle('ccsheets:remove', async (_event, id) => ccDone(cs().remove(id)));
  ipcMain.handle('ccsheet:choose', async (_event, { id, accountId } = {}) => { cs().get(id).view.choose(accountId); return ccDone(true); });
  ipcMain.handle('ccsheet:settings', async (_event, { id, patch } = {}) => { cs().get(id).view.updateOwn(patch || {}); return ccDone(true); });
  ipcMain.handle('ccsheet:add-role', async (_event, { id, name, color } = {}) => cs().get(id).cards.addRole(name, color));
  ipcMain.handle('ccsheet:update-role', async (_event, { id, roleId, patch } = {}) => cs().get(id).cards.updateRole(roleId, patch || {}));
  ipcMain.handle('ccsheet:delete-role', async (_event, { id, roleId } = {}) => cs().get(id).cards.deleteRole(roleId));
  ipcMain.handle('ccsheet:set-player-roles', async (_event, { id, playerKey, roleIds } = {}) => cs().get(id).cards.setPlayerRoles(playerKey, roleIds));
  ipcMain.handle('ccsheet:set-hidden-roles', async (_event, { id, playerKey, roleIds } = {}) => cs().get(id).cards.setHiddenRoles(playerKey, roleIds));
  ipcMain.handle('ccsheet:set-tracked-teams', async (_event, { id, teams } = {}) => cs().get(id).cards.setTrackedTeams(teams));
  ipcMain.handle('ccsheet:refresh', async (_event, id) => cs().get(id).cards.refresh());
  ipcMain.handle('ccsheet:reset', async (_event, id) => cs().get(id).cards.resetData());
  ipcMain.handle('ccsheet:synthesis-start', async (_event, { id, options } = {}) => cs().synthesisStart(id, options));
  ipcMain.handle('ccsheet:synthesis-stop', async (_event, id) => cs().get(id).synthesis.stop());
  ipcMain.handle('ccsheet:activate-start', async (_event, { id, options } = {}) => cs().activateStart(id, options));
  ipcMain.handle('ccsheet:activate-stop', async (_event, id) => cs().get(id).activate.stop());
  ipcMain.handle('ccsheet:activate-levels', async (_event, { id, levels } = {}) => { const sh = cs().get(id); sh.view.updateOwn({ activateLevels: Array.isArray(levels) ? levels : [] }); emitState(); return sh.activate.snapshot(); });
  ipcMain.handle('ccards:activate-stop', async () => cc().activate.stop());
  ipcMain.handle('ccards:activate-levels', async (_event, levels) => { cc().view.updateOwn({ activateLevels: Array.isArray(levels) ? levels : [] }); emitState(); return cc().activate.snapshot(); });
  // @strip-end
  ipcMain.handle('accounts:start', async (_event, id) => {
    const account = store.getAccounts().find(a => a.id === id);
    if (!account) throw new Error('Account not found.');
    const taskId = account.selectedTaskId || defaultTaskId();
    if (!taskId) throw new Error('Task 1 is not available.');
    await engine.startAccount(id, taskId, { visibleBrowser: Boolean(account.visibleBrowser), forceFresh: false });
    emitState(); return true;
  });
  // Start many (Auto Play page "Start all" / selected / group): one account after another, here in
  // the main process so a Stop from any page cancels what is not started yet (user 2026-11-14: after
  // "stop all" 131 accounts kept opening one by one). Every start carries `since`: an account the
  // user stopped after the batch began is skipped, and one that was starting is stopped once up.
  ipcMain.handle('autoplay:pk-counts', async (_event, { ids, value } = {}) => { pkGate.setCounts(Array.isArray(ids) ? ids : [], value); emitState(); return pkGate.snapshot(); });
  ipcMain.handle('autoplay:pk-config', async (_event, patch) => { pkGate.setConfig(patch || {}); emitState(); return pkGate.snapshot(); });
  ipcMain.handle('autoplay:pk-closer', async (_event, { route, accountId } = {}) => { pkGate.setCloser(String(route || 'home'), accountId || null); emitState(); return pkGate.snapshot(); });
  ipcMain.handle('accounts:start-many', async (_event, ids) => {
    // Müşteri accounts are never started by a bulk start, only by their own Play button
    const list = customerGuard.withoutCustomers((Array.isArray(ids) ? ids : []).filter(id => store.getAccounts().some(a => a.id === id)), 'Auto Play');
    const run = { since: Date.now(), total: list.length, done: 0, started: 0, cancelled: false };
    startBatches.add(run);
    apBatchState();
    const failed = [];
    try {
      // one after another (PK places decide who plays)
      await startInGroups(list, id => id, async id => {
        if (run.cancelled) return;
        run.done++;
        // one worker, not states() of every account for each start (O(n²) on 1146 accounts, 2026-12-28)
        const r = engine.workers.get(id);
        if (r && ['running', 'preparing', 'starting', 'stopping'].includes(r.status)) return;
        if (engine.stoppedByUserSince(id, run.since)) return;
        const account = store.getAccounts().find(a => a.id === id);
        const taskId = account?.selectedTaskId || defaultTaskId();
        if (!account || !taskId) return;
        try {
          const res = await engine.startAccount(id, taskId, { visibleBrowser: Boolean(account.visibleBrowser), forceFresh: false, since: run.since });
          if (!res?.skipped) run.started++;
        } catch (error) { failed.push(`${account.name}: ${error.message}`); }
        apBatchState();
      });
    } finally {
      startBatches.delete(run);
      apBatchState();
    }
    return { started: run.started, failed, cancelled: run.cancelled };
  });
  ipcMain.handle('accounts:stop', async (_event, id) => { engine.markUserStop([id]); await engine.stopAccount(id, { reason: 'Stopped by user' }); emitState(); return true; });
  // the Auto Play page's bulk Stop: every selected account at once
  ipcMain.handle('accounts:stop-many', async (_event, ids) => {
    const list = Array.isArray(ids) ? ids : [];
    engine.markUserStop(list);
    // every account asked (or all of them): the start batches stop going on at once
    const all = new Set(list);
    for (const run of startBatches) if (store.getAccounts().every(a => all.has(a.id))) run.cancelled = true;
    apBatchState();
    await engine.stopMany(list, { reason: 'Stopped by user' });
    emitState(); return true;
  });
  ipcMain.handle('accounts:select-task', async (_event, { id, taskId }) => {
    const accounts = store.getAccounts(); const account = accounts.find(a => a.id === id); if (!account) throw new Error('Account not found.');
    account.selectedTaskId = taskId; store.saveAccounts(accounts); emitState(); return true;
  });

  ipcMain.handle('accounts:set-main', async (_event, id) => {
    accountProfile.setMainAccount(id || null);
    emitState();
    return true;
  });
  // Account roles (user 2026-10-31): Main and "2. Main" live in the profile (one account
  // each), the others on the account; no role = Side. Every role but Main counts as Side for
  // the automations, "2. Main" as main while there is no Main.
  ipcMain.handle('accounts:set-role', async (_event, { id, role }) => {
    const accounts = store.getAccounts();
    const account = accounts.find(a => a.id === id);
    if (!account) throw new Error('Account not found.');
    const prof = accountProfile.snapshot();
    if (role !== 'main' && prof.realMainAccountId === id) accountProfile.setMainAccount(null);
    if (role !== 'main2' && prof.secondMainId === id) accountProfile.setSecondMain(null);
    if (role === 'main') accountProfile.setMainAccount(id);
    if (role === 'main2') accountProfile.setSecondMain(id);
    account.role = ['main', 'main2', 'side'].includes(role) || !role ? null : String(role);
    store.saveAccounts(accounts);
    emitState();
    return true;
  });

  // @strip-begin(match)
  // @strip-end
  ipcMain.handle('scout:open', async (_event, accountId) => scout.open(accountId));
  ipcMain.handle('scout:refresh', async (_event, accountId) => scout.refresh(accountId));
  ipcMain.handle('scout:callback', async (_event, accountId) => scout.callback(accountId));
  ipcMain.handle('scout:sign', async (_event, { accountId, playerKey }) => scout.sign(accountId, playerKey));
  ipcMain.handle('scout:close', async (_event, accountId) => scout.close(accountId));

  ipcMain.handle('market:scan', async (_event, accountIds, options) => market.scan(accountIds, options || {}));
  ipcMain.handle('market:claim', async (_event, accountIds, options) => market.claim(accountIds, options || {}));
  ipcMain.handle('market:load-relist', async (_event, accountIds) => market.loadRelist(accountIds));
  ipcMain.handle('market:relist', async (_event, items, options) => market.relistPlayers(items, options || {}));
  ipcMain.handle('market:move', async (_event, { ticketIds, targetId, mode } = {}) => { if (market.job) throw new Error('Another Market operation is running. Wait for it or press Stop.'); return listingMove.start({ ticketIds, targetId, mode: ['auto', 'manual', 'cards'].includes(mode) ? mode : 'auto' }); }); // @strip(match)
  // Match and Cards: no "Hedefte karta çevir" (user 2026-12-31)
  //@only(match) ipcMain.handle('market:move', async (_event, { ticketIds, targetId, mode } = {}) => { if (market.job) throw new Error('Another Market operation is running. Wait for it or press Stop.'); return listingMove.start({ ticketIds, targetId, mode: mode === 'manual' ? 'manual' : 'auto' }); });
  ipcMain.handle('market:move-stop', async () => { listingMove.stop(); return true; });
  ipcMain.handle('market:move-pause', async () => listingMove.pause());
  ipcMain.handle('market:move-resume', async () => listingMove.resume());
  ipcMain.handle('market:move-retry', async () => { if (market.job) throw new Error('Another Market operation is running. Wait for it or press Stop.'); return listingMove.retry(); });
  ipcMain.handle('market:clear-relist', async () => { market.clearRelist(); return true; });
  ipcMain.handle('customer-pick:run', async (_event, opts) => runCustomerPick(opts || {})); // @strip(pro,basic,match)
  ipcMain.handle('customer-pick:scan', async (_event, opts) => scanCustomerCards(opts || {})); // @strip(pro,basic,match)
  ipcMain.handle('customer-pick:avail', async (_event, opts) => customerPickAvail(opts || {})); // @strip(pro,basic,match)
  ipcMain.handle('customer-pick:save', async (_event, patch) => { const c = customerPickSettings(patch || {}); emitState(); return c; }); // @strip(pro,basic,match)
  ipcMain.handle('market:remove', async (_event, ticketIds, options) => market.removePlayers(ticketIds, options || {}));
  ipcMain.handle('market:stop', async () => market.stop());

  ipcMain.handle('trade:save-account', async (_event, payload) => trading.saveAccount(payload));
  ipcMain.handle('trade:start', async (_event, options) => trading.start(options));
  ipcMain.handle('trade:stop', async () => trading.stop());
  ipcMain.handle('trade:clear', async () => { trading.clearRows(); return true; });
  // the Trading Hall page: the user is working on it → the auto scan waits (send, no reply, no state push)
  ipcMain.on('trade:hold', (_event, busy) => trading?.setHold(Boolean(busy)));
  ipcMain.handle('equipment:open', async (_event, accountId) => equipment.open(accountId));
  ipcMain.handle('equipment:scan', async () => equipment.scan());
  ipcMain.handle('equipment:close', async () => equipment.close());
  ipcMain.handle('equipment:stop', async () => equipment.stop());
  ipcMain.handle('equipment:recipes', async () => equipment.recipeList());
  ipcMain.handle('equipment:convert', async (_event, { rarity, conversions }) => equipment.convert(rarity, conversions));
  ipcMain.handle('equipment:craft', async (_event, { recipeId, count }) => equipment.craft(recipeId, count));
  ipcMain.handle('equipment:enchant', async (_event, inventoryId) => equipment.enchant(inventoryId));
  ipcMain.handle('equipment:enhance', async (_event, { inventoryId, target }) => equipment.enhance(inventoryId, target));
  ipcMain.handle('equipment:enhance-rate', async (_event, inventoryId) => equipment.enhanceRate(inventoryId));
  ipcMain.handle('equipment:refine-details', async (_event, inventoryId) => equipment.refineDetails(inventoryId));
  ipcMain.handle('equipment:refine', async (_event, inventoryId) => equipment.refine(inventoryId));
  ipcMain.handle('equipment:register', async (_event, collectionId) => equipment.registerCollection(collectionId));
  ipcMain.handle('equipment:plan', async (_event, collectionId, slot) => equipment.planCollection(collectionId, slot || null));
  ipcMain.handle('equipment:batch', async (_event, opts) => equipment.batchCollections(opts || {}));
  ipcMain.handle('equipment:batch-stop', async () => equipment.stopBatch());
  ipcMain.handle('equipment:materials', async (_event, opts) => equipment.batchMaterials(opts || {}));
  ipcMain.handle('equipment:outfit', async (_event, opts) => equipment.batchOutfit(opts || {}));
  ipcMain.handle('equipment:starter-enhance', async (_event, opts) => equipment.batchStarterEnhance(opts || {}));
  ipcMain.handle('equipment:exclusive-scan', async (_event, opts) => equipment.batchExclusiveScan(opts || {}));
  ipcMain.handle('equipment:exclusive-craft', async (_event, opts) => equipment.batchExclusiveCraft(opts || {}));
  ipcMain.handle('equipment:convert-batch', async (_event, opts) => equipment.batchConvert(opts || {}));
  ipcMain.handle('equipment:refine-batch', async (_event, opts) => equipment.batchRefine(opts || {}));
  ipcMain.handle('equipment:enchant-batch', async (_event, opts) => equipment.batchEnchant(opts || {}));
  ipcMain.handle('equipment:dismantle', async (_event, opts) => equipment.batchDismantle(opts || {}));
  ipcMain.handle('equipment:many', async (_event, opts) => equipment.strengthenMany(opts || {}));
  ipcMain.handle('equipment:equip', async (_event, { playerId, inventoryId }) => equipment.equip(playerId, inventoryId));
  ipcMain.handle('equipment:unequip', async (_event, { playerId, slot }) => equipment.unequip(playerId, slot || null));
  ipcMain.handle('equipment:quick-equip', async (_event, playerIds) => equipment.quickEquip(playerIds || null));
  ipcMain.handle('equipment:unequip-all', async () => equipment.unequipAll());
  ipcMain.handle('equipment:prepare', async (_event, collectionId, slot) => equipment.prepareCollection(collectionId, slot || null));
  // @strip-begin(match)
  ipcMain.handle('tournament:start', async (_event, accountIds) => tournament.start(accountIds));
  ipcMain.handle('tournament:stop', async () => tournament.stop());
  // @strip-end
  //@only(match) ipcMain.handle('tournament:start', async (_event, accountIds) => tournament.start(accountIds));
  //@only(match) ipcMain.handle('tournament:stop', async () => tournament.stop());
  //@only(match) ipcMain.handle('tournament:refresh', async () => tournament.refreshEvents());
  ipcMain.handle('tournament-level:check', async (_event, { swap } = {}) => tournamentLevel.check({ swap: Boolean(swap) })); // @strip(basic)
  ipcMain.handle('tournament-level:auto', async (_event, { on } = {}) => tournamentLevel.setAuto(Boolean(on))); // @strip(basic)
  // @strip-begin(match)
  ipcMain.handle('tournament:refresh', async () => tournament.refreshEvents());

  ipcMain.handle('auto-trade:preflight', async (_event, options) => ({ conflicts: autoTradeConflicts(options.accountIds || [], { keepAutoPlay: Boolean(options.keepAutoPlay ?? options.config?.keepAutoPlay) }), ...(await autoTrade.preflight(options)) }));
  ipcMain.handle('auto-trade:attention', async (_event, kind) => { autoTradeAttention(kind); return true; });
  ipcMain.handle('auto-trade:start', async (_event, options) => {
    const clash = (options.accountIds || []).filter(id => cardFactory?.usesAccount(id));
    if (clash.length) throw new Error(`Kart Fabrikası is using: ${clash.map(id => store.getAccounts().find(a => a.id === id)?.name || id).join(', ')}`);
    if (options.stopConflicts) await stopAutoTradeConflicts(options.accountIds || [], { keepAutoPlay: Boolean(options.keepAutoPlay ?? options.config?.keepAutoPlay) });
    const targets = [...new Set((options.targetIds || []).filter(id => store.getAccounts().some(a => a.id === id)))];
    if (targets.length < 2) return autoTrade.start(options);
    // several targets (user 2026-11-28): each is a main of its own run; the chosen accounts (each
    // role evenly) and the Harcayıcı accounts are split among them; one run that ends or fails
    // never stops or holds up the others
    const { splitByRole } = require('./services/split-roles.cjs');
    const busy = targets.filter(t => t !== targets[0] && extraTradeEngine(t).isRunning?.());
    if (autoTrade.isRunning?.() || busy.length) throw new Error('Auto Trade is already running.');
    const realMain = store.getAccountProfile()?.mainAccountId || null;
    const acc = id => store.getAccounts().find(a => a.id === id);
    const sides = (options.accountIds || []).filter(id => !targets.includes(id) && id !== realMain && acc(id)?.role !== 'spender');
    const spenders = store.getAccounts().filter(a => a.role === 'spender' && !targets.includes(a.id)).map(a => a.id);
    const sideShare = splitByRole(sides, targets, id => acc(id)?.role || 'side');
    const spenderShare = splitByRole(spenders, targets, () => 'spender');
    const runOne = async (t, i) => {
      const engine = i === 0 ? autoTrade : extraTradeEngine(t);
      if (i > 0) { engine.pricing = autoTrade.pricing; }
      const ids = [t, ...sideShare[t], ...spenderShare[t].filter(id => (options.accountIds || []).includes(id))];
      try {
        return await engine.start({ ...options, accountIds: ids, actingMainId: t, spenderIds: spenderShare[t], targetIds: undefined });
      } catch (error) {
        activity.add({ level: 'error', accountId: t, accountName: acc(t)?.name || '', taskName: 'Auto Trade', code: 'at2.targetFailed', params: { error: error.message }, message: `Auto Trade could not start for this target: ${error.message}` });
        return null;
      }
    };
    const results = await Promise.all(targets.map(runOne));
    emitState();
    return results[0] || autoTrade.snapshot();
  });
  // Hazırlık: a run that only does the bench decisions (list, fire, trade / card to main).
  // Auto Play steps aside on main and the accounts with a decision.
  ipcMain.handle('auto-trade:prepare', async (_event, options) => {
    // only main and the accounts with a decision step aside (the others are not touched)
    if (options.stopConflicts) await stopAutoTradeConflicts(autoTrade.prepAccounts(options));
    return autoTrade.prepare(options);
  });
  ipcMain.handle('auto-trade:stop-prepare', async () => autoTrade.stopPrepare());
  // Kart Fabrikası: the run's accounts step aside like for Auto Trade (Auto Play, equipment, market)
  ipcMain.handle('card-factory:config', async (_event, patch) => cardFactory.saveConfig(patch || {}));
  ipcMain.handle('card-factory:tk-check', async (_event, patch) => cardFactory.tkCheck(patch || {}));
  ipcMain.handle('card-factory:start', async (_event, { config, fresh, force } = {}) => {
    const cfg = { ...(cardFactory.snapshot().config || {}), ...(config || {}) };
    // force (user 2026-12-24): with the Kart role switch the TK warning can be passed
    if (!(force && cfg.cardRole)) {
      const tk = await cardFactory.tkCheck(cfg, { fresh: Boolean(fresh) });
      if (!tk.ok) return { ...cardFactory.snapshot(), tkShort: tk };
    }
    return cardFactory.start(cfg, { fresh: Boolean(fresh), force: Boolean(force && cfg.cardRole) });
  });
  ipcMain.handle('card-factory:stop', async (_event, { force } = {}) => cardFactory.stop({ force: Boolean(force) }));
  ipcMain.handle('card-factory:finish', async () => cardFactory.finish());
  ipcMain.handle('card-factory:benches', async () => cardFactory.benches());
  ipcMain.handle('card-factory:prepare', async (_event, picks) => cardFactory.prepare(picks || {}));
  ipcMain.handle('card-factory:set-end', async (_event, time) => cardFactory.setEndTime(time));
  ipcMain.handle('card-factory:reset-count', async () => cardFactory.resetCount());
  ipcMain.handle('auto-trade:clear-prepare', async () => autoTrade.clearPrepare());
  ipcMain.handle('auto-trade:pause', async () => { for (const e of autoTradeExtra.values()) { try { await e.pause(); } catch {} } return autoTrade.pause(); });
  ipcMain.handle('auto-trade:resume', async () => { for (const e of autoTradeExtra.values()) { try { await e.resume(); } catch {} } return autoTrade.resume(); });
  ipcMain.handle('auto-trade:stop', async () => { for (const e of autoTradeExtra.values()) { try { await e.stop(); } catch {} } return autoTrade.stop(); });
  ipcMain.handle('auto-trade:continue', async () => { for (const e of autoTradeExtra.values()) { try { await e.continue(); } catch {} } return autoTrade.continue(); });
  ipcMain.handle('auto-trade:set-end', async (_event, time) => { for (const e of autoTradeExtra.values()) { try { e.setEndTime(time); } catch {} } return autoTrade.setEndTime(time); });
  ipcMain.handle('auto-trade:reset', async () => autoTrade.reset());
  ipcMain.handle('auto-trade:reset-cards', async () => autoTrade.resetCardCounts());
  ipcMain.handle('auto-trade:respond-listing', async (_event, items) => autoTrade.respondListing(items));
  ipcMain.handle('auto-trade:respond-role', async (_event, dir) => autoTrade.respondRole(dir));
  ipcMain.handle('auto-trade:list-players', async (_event, { accountId, items }) => autoTrade.listPlayers(accountId, items));
  ipcMain.handle('auto-trade:fire-player', async (_event, { accountId, playerId }) => autoTrade.firePlayer(accountId, playerId));
  ipcMain.handle('auto-trade:save-draft', async (_event, form) => autoTrade.saveDraft(form));
  ipcMain.handle('auto-trade:save-pricing', async (_event, pricing) => autoTrade.savePricing(pricing));
  ipcMain.handle('auto-trade:friend-sync', async () => autoTrade.friendNet.sync({ force: true }));
  ipcMain.handle('auto-trade:fire-players', async (_event, { accountId, playerIds }) => autoTrade.firePlayers(accountId, playerIds));
  // @strip-end


  ipcMain.handle('cards:add-role', async (_event, payload) => cards.addRole(payload?.name ?? payload, payload?.color));
  ipcMain.handle('cards:update-role', async (_event, { id, patch, name, color }) => cards.updateRole(id, patch || { name, color }));
  ipcMain.handle('cards:delete-role', async (_event, id) => cards.deleteRole(id));
  ipcMain.handle('cards:set-player-roles', async (_event, { playerKey, roleIds }) => cards.setPlayerRoles(playerKey, roleIds));
  ipcMain.handle('cards:set-hidden-roles', async (_event, { playerKey, roleIds }) => cards.setHiddenRoles(playerKey, roleIds));
  ipcMain.handle('cards:set-tracked-teams', async (_event, teams) => cards.setTrackedTeams(teams));
  ipcMain.handle('cards:refresh', async () => cards.refresh());
  ipcMain.handle('cards:choose', async (_event, accountId) => {
    if (synthesis?.snapshot().running || activate?.snapshot().running) throw new Error('Stop the synthesis / activation of this page first.');
    if (accountId && !store.getAccounts().some(a => a.id === accountId)) throw new Error('Account not found.');
    store.saveSettings({ ...(store.getSettings() || {}), cardsFirstAccountId: accountId || null });
    emitState();
    return true;
  });
  ipcMain.handle('cards:reset', async () => cards.resetData());

  ipcMain.handle('tasks:refresh', async () => { registry.refresh(); emitState(); return registry.list(); });
  ipcMain.handle('tasks:open-folder', async () => { ensureDir(taskDir()); return shell.openPath(taskDir()); });

  // @strip-begin(basic)
  ipcMain.handle('schedules:add', async (_event, payload) => {
    const schedules = store.getSchedules();
    const builtin = BUILTIN_TASKS[payload.taskId];
    const task = builtin ? { id: payload.taskId, name: builtin.name } : registry.get(payload.taskId || defaultTaskId());
    if (!task) throw new Error('Task not found.');
    const item = {
      id: crypto.randomUUID(),
      name: String(payload.name || task.name).trim(),
      taskId: task.id,
      taskName: task.name,
      scheduleType: payload.scheduleType || 'autoplay',
      accountIds: Array.isArray(payload.accountIds) ? payload.accountIds : [],
      startAt: payload.startAt,
      preparationMinutes: Number(payload.preparationMinutes ?? store.getSettings().defaultPreparationMinutes ?? 6),
      executionMode: payload.executionMode || 'parallel',
      delaySeconds: Number(payload.delaySeconds || 0),
      visibleBrowser: Boolean(payload.visibleBrowser),
      enabled: true,
      prepared: false,
      started: false,
      completed: false,
      createdAt: new Date().toISOString()
    };
    if (!item.accountIds.length) throw new Error('Select at least one account.');
    if (!item.startAt) throw new Error('Start time is required.');
    schedules.push(item); store.saveSchedules(schedules); emitState(); return item;
  });
  ipcMain.handle('schedules:remove', async (_event, id) => { scheduler.cancel(id); store.saveSchedules(store.getSchedules().filter(s => s.id !== id)); emitState(); return true; }); // @strip(basic)
  ipcMain.handle('schedules:toggle', async (_event, { id, enabled }) => {
    const schedules = store.getSchedules(); const item = schedules.find(s => s.id === id); if (!item) throw new Error('Schedule not found.');
    item.enabled = Boolean(enabled); store.saveSchedules(schedules); emitState(); return true;
  });
  // @strip-end

  ipcMain.handle('daily:refresh-tasks', async (_event, accountIds) => dailyRoutine.refreshTasks(Array.isArray(accountIds) ? accountIds : store.getAccounts().map(a => a.id)));
  ipcMain.handle('daily:claim-rewards', async (_event, accountIds) => dailyRoutine.claimRewards(Array.isArray(accountIds) ? accountIds : []));
  ipcMain.handle('settings:update', async (_event, patch) => {
    const settings = { ...store.getSettings(), ...patch };
    store.saveSettings(settings);
    if ('dailyRoutineAccountIds' in (patch || {})) for (const id of Object.keys(engine.states())) engine.recheckBeforeRun(id);
    // a deleted role: its accounts go back to Side
    if (Array.isArray(patch?.accountRoleDefs)) {
      const known = new Set(patch.accountRoleDefs.map(r => r.id));
      const accounts = store.getAccounts();
      let changed = false;
      for (const a of accounts) if (a.role && !known.has(a.role)) { a.role = null; changed = true; }
      if (changed) store.saveAccounts(accounts);
    }
    if ('openAtLogin' in (patch || {})) applyLoginItem(patch.openAtLogin);
    if ('language' in (patch || {})) updateTray();
    if (['tradeAutoRefresh', 'tradeAutoValue', 'tradeAutoUnit'].some(k => k in (patch || {}))) trading?.armAuto();
    emitState(); return settings;
  });
  ipcMain.handle('activity:days', async () => activity.days());
  // Daily summary: the day's file read line by line (60+ MB a day with 1141 accounts), past days
  // kept once read, today read again at most once a minute.
  const summaryCache = new Map(); // day -> { at, promise }
  ipcMain.handle('summary:day', async (_event, day) => {
    const { summarizeFile } = require('./services/daily-summary.cjs');
    const days = activity.days();
    const d = day || days[0];
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return { day: null, days, summary: null };
    const today = d === days[0];
    const hit = summaryCache.get(d);
    if (!hit || (today && Date.now() - hit.at > 60000)) {
      activity.flushArchive();
      const promise = summarizeFile(path.join(dataDir, 'logs', `${d}.jsonl`));
      summaryCache.set(d, { at: Date.now(), promise });
      promise.catch(() => summaryCache.delete(d));
    }
    for (const k of summaryCache.keys()) if (!days.includes(k)) summaryCache.delete(k);
    return { day: d, days, summary: await summaryCache.get(d).promise };
  });
  ipcMain.handle('activity:day', async (_event, day) => activity.readDay(day));
  ipcMain.handle('activity:search', async (_event, text) => activity.search(text));
  ipcMain.handle('activity:open-folder', async () => shell.openPath(path.join(dataDir, 'logs')));
  // Error report: warnings and errors of the last days plus a short environment summary
  // (no passwords or cookies), saved where the user chooses.
  ipcMain.handle('activity:export', async () => {
    const os = require('os');
    const days = activity.days().slice(0, 3);
    const entries = days.flatMap(d => activity.readDay(d)).filter(e => e.level === 'error' || e.level === 'warning').slice(0, 1000);
    const lines = [
      `${PRODUCT_NAME} · error report`,
      `Created: ${new Date().toISOString()}`,
      `App: ${app.getVersion()} · Electron ${process.versions.electron} · ${os.type()} ${os.release()}`,
      `Accounts: ${store.getAccounts().length} · days: ${days.join(', ')}`,
      `Running: Auto Play ${Object.values(engine.states()).filter(w => w.status === 'running').length} · Auto Buy ${buy?.snapshot().auto?.status || '-'} · Auto Trade ${autoTrade?.snapshot().run?.status || '-'} · game reachable ${!gameHealth?.isDown()}`, // @strip(basic,match)
      //@only(match) `Running: Auto Play ${Object.values(engine.states()).filter(w => w.status === 'running').length} · game reachable ${!gameHealth?.isDown()}`,
      //@only(basic) `Running: Auto Play ${Object.values(engine.states()).filter(w => w.status === 'running').length} · Auto Trade ${autoTrade?.snapshot().run?.status || '-'} · game reachable ${!gameHealth?.isDown()}`,
      '',
      ...entries.map(e => `${e.at} [${e.level}] ${e.taskName || ''} ${e.accountName || ''} ${e.code || ''} · ${e.message}`)
    ];
    const result = await dialog.showSaveDialog(mainWindow, { defaultPath: `dreamteam-hata-raporu-${new Date().toISOString().slice(0, 10)}.txt`, filters: [{ name: 'Text', extensions: ['txt'] }] });
    if (result.canceled || !result.filePath) return null;
    require('fs').writeFileSync(result.filePath, lines.join('\r\n'), 'utf8');
    return result.filePath;
  });
  ipcMain.handle('app:pause-all', async () => pauseAll());
  // After a native confirm()/alert() Electron may leave the page without keyboard focus: inputs
  // then take no typing until the window is clicked away and back (user 2026-11-13, Draft prices).
  ipcMain.handle('app:refocus', async () => { if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.blur(); mainWindow.focus(); mainWindow.webContents.focus(); } return true; });
  ipcMain.handle('app:resume-all', async () => resumeAll());
  ipcMain.handle('app:factory-reset', async (_event, options) => { setTimeout(() => factoryReset(options || {}).catch(error => console.warn('[factory reset]', error)), 300); return true; });
  ipcMain.handle('settings:open-data-folder', async () => shell.openPath(dataDir));
  ipcMain.handle('data-cleanup:run', async () => dataCleanup.run({ source: 'manual' }));
  ipcMain.handle('data-cleanup:set-days', async (_event, days) => dataCleanup.setDays(days));
  ipcMain.handle('activity:clear', async () => { activity.clear(); return true; });
  ipcMain.handle('players:refresh', async () => players.refresh());
  ipcMain.handle('rosters:refresh', async () => rosters.refresh());
  ipcMain.handle('rotation:set-mode', async (_event, { mode, on }) => matchControl.setMode(mode, on)); // @strip(basic)
  ipcMain.handle('rotation:set-style', async (_event, style) => matchControl.setStyle(style)); // @strip(basic)
  ipcMain.handle('rotation:stop', async (_event, accountId) => matchControl.stopAccount(accountId)); // @strip(basic)
  ipcMain.handle('rotation:set-role', async (_event, { mode, roleId, on }) => matchControl.setRole(mode, roleId, on)); // @strip(basic)
  ipcMain.handle('ots:set-enabled', async (_event, on) => ots.setEnabled(Boolean(on))); // @strip(basic)
  ipcMain.handle('ots:scan', async () => ots.scan()); // @strip(basic)
  ipcMain.handle('ots:ranking', async () => ots.readRanking()); // @strip(basic)
  ipcMain.handle('tlive:set-auto', async (_event, ids) => tournamentLive.setAuto(Array.isArray(ids) ? ids : [])); // @strip(basic)
  ipcMain.handle('tlive:set-rotation', async (_event, { ids, on }) => tournamentLive.setRotation(Array.isArray(ids) ? ids : [], Boolean(on))); // @strip(basic)
  ipcMain.handle('hunter:add', async (_event, players) => hunter.addWatch(players || [])); // @strip(basic)
  ipcMain.handle('hunter:update', async (_event, { playerId, patch }) => hunter.updateWatch(playerId, patch || {})); // @strip(basic)
  ipcMain.handle('hunter:remove', async (_event, ids) => hunter.removeWatch(ids || [])); // @strip(basic)
  ipcMain.handle('hunter:plan', async (_event, action) => hunter.plan(action || {})); // @strip(basic)
  ipcMain.handle('hunter:start', async (_event, opts) => hunter.start(opts || null)); // @strip(basic)
  ipcMain.handle('hunter:stop', async (_event, opts) => hunter.stop({ keepWaiting: Boolean(opts?.keepWaiting) })); // @strip(basic)
  ipcMain.handle('hunter:clear-warnings', async () => hunter.clearWarnings()); // @strip(basic)
  ipcMain.handle('hunter:clear-waiting', async () => hunter.clearWaiting()); // @strip(basic)
  ipcMain.handle('hunter:set-end', async (_event, time) => hunter.setEndTime(time)); // @strip(basic)
  ipcMain.handle('hunter:set-option', async (_event, patch) => hunter.setOption(patch || {})); // @strip(basic)
  ipcMain.handle('hunter:set-accounts', async (_event, opts) => hunter.setAccounts(opts || {})); // @strip(basic)
  ipcMain.handle('hunter:set-refresh', async (_event, patch) => hunter.setRefresh(patch || {})); // @strip(basic)
  ipcMain.handle('hunter:fill-plan', async (_event, opts) => runHunterFill(opts || {})); // @strip(basic,match)
  ipcMain.handle('hunter:fill-pull', async (_event, opts) => pullHunterFill(opts || {})); // @strip(basic,match)
  ipcMain.handle('hunter:fill-save', async (_event, fill) => { const c = customerPickSettings({ fill: fill || {} }); emitState(); return c.fill; }); // @strip(basic,match)
  // the pricing Scout Avcısı (and Anestezi) lists at: Auto Trade's, or its copy without the engine
  ipcMain.handle('pricing:save', async (_event, pricing) => (tradePricing || autoTrade).savePricing(pricing || {}));
  ipcMain.handle('bag:read', async (_event, { accountIds } = {}) => bag.read(Array.isArray(accountIds) ? accountIds : null));
  ipcMain.handle('bag:use', async (_event, { accountIds, itemId } = {}) => bag.use(Array.isArray(accountIds) ? accountIds : [], { itemId: itemId || null }));
  ipcMain.handle('bag:open-cards', async (_event, { accountIds, itemIds, count } = {}) => bag.openCards({ accountIds: Array.isArray(accountIds) ? accountIds : [], itemIds: Array.isArray(itemIds) ? itemIds : [], count }));
  ipcMain.handle('bag:use-funds', async (_event, { accountIds, itemIds, count } = {}) => bag.useFunds({ accountIds: Array.isArray(accountIds) ? accountIds : [], itemIds: Array.isArray(itemIds) ? itemIds : [], count: count || null }));
  ipcMain.handle('bag:use-gifts', async (_event, { accountIds, itemIds, count } = {}) => bag.useGifts({ accountIds: Array.isArray(accountIds) ? accountIds : [], itemIds: Array.isArray(itemIds) ? itemIds : [], count: count || null }));
  ipcMain.handle('shop:read', async (_event, { accountIds } = {}) => shop.read(Array.isArray(accountIds) ? accountIds : null));
  ipcMain.handle('shop:plans', async (_event, { orders } = {}) => shop.plans(Array.isArray(orders) ? orders : []));
  ipcMain.handle('shop:buy', async (_event, { orders } = {}) => shop.buy(Array.isArray(orders) ? orders : []));
  ipcMain.handle('shop:stop', async () => shop.stop());
  ipcMain.handle('bag:status', async (_event, { accountId } = {}) => { await bag.status(accountId); return bag.snapshot(); });
  ipcMain.handle('vp:refresh', async () => valuePredict.refresh());
  ipcMain.handle('injuries:refresh', async () => injuries.refresh());
  // @strip-begin(match)
  // @strip-end
  ipcMain.handle('buy:buy', async (_event, { accountId, ticket }) => buy.buy(accountId, ticket));
  ipcMain.handle('buy:cheapest', async (_event, query) => buy.cheapest(query || {}));
  ipcMain.handle('buy:sell', async (_event, { entryId, price, currency }) => buy.sell(entryId, price, currency));
  ipcMain.handle('buy:remove-bought', async (_event, ids) => buy.removeBought(ids || []));
  ipcMain.handle('buy:bulk-buy', async (_event, { accountId, tickets, convert }) => buy.bulkBuy(accountId, tickets || [], { convert: Boolean(convert) }));
  ipcMain.handle('buy:stop-bulk', async () => buy.stopBulk());
  ipcMain.handle('buy:clear-bulk', async () => buy.clearBulk());
  ipcMain.handle('buy:convert', async (_event, entryId) => buy.convert(entryId));
  ipcMain.handle('buy:fire', async (_event, ids) => buy.fire(ids || []));
  // @strip-begin(match)
  // @strip-end
  ipcMain.handle('buy:add-watch', async (_event, players) => buy.addWatch(players || [])); // @strip(basic,match)
  ipcMain.handle('buy:update-watch', async (_event, { id, patch }) => buy.updateWatch(id, patch || {})); // @strip(basic,match)
  ipcMain.handle('buy:add-range', async (_event, id) => buy.addRange(id)); // @strip(basic,match)
  ipcMain.handle('buy:remove-watch', async (_event, ids) => buy.removeWatch(ids || [])); // @strip(basic,match)
  ipcMain.handle('buy:set-config', async (_event, patch) => buy.setConfig(patch || {})); // @strip(basic,match)
  ipcMain.handle('buy:start-auto', async (_event, options) => startAutoBuy(options || {})); // @strip(basic,match)
  ipcMain.handle('buy:stop-auto', async () => buy.stopAuto()); // @strip(basic,match)
  ipcMain.handle('buy:clear-missed', async (_event, ids) => buy.clearMissed(ids || null)); // @strip(basic,match)
  // props with rotation on: only the starting five get them, the aces go back on court first (user 2026-11-13)
  ipcMain.handle('props:run', async (_event, accountId) => { matchControl?.forProps(accountId); return props.run(accountId); }); // @strip(basic)
  //@only(basic) ipcMain.handle('props:run', async (_event, accountId) => props.run(accountId));
  ipcMain.handle('props:stop', async (_event, accountId) => { props.stop(accountId); return props.snapshot(); });
  ipcMain.handle('props:options', async (_event, patch) => props.setOptions(patch || {}));
  ipcMain.handle('props:bags', async (_event, accountIds) => props.bagsOf(Array.isArray(accountIds) ? accountIds : null));
  const firstPageGuard = () => {
    const main = firstCardsId();
    const other = cardSheets?.busyElsewhere(main, 'first');
    if (other) throw new Error(`This account already runs synthesis / activation on page "${cardSheets._nameOf(other)}".`);
    const ext = cardSheets?.extraBusy?.(main);
    if (ext) throw new Error(`This account already runs synthesis / activation on page "${ext}".`);
  };
  ipcMain.handle('activate:start', async (_event, options) => { firstPageGuard(); return activate.start(options || {}); });
  ipcMain.handle('activate:stop', async () => activate.stop());
  ipcMain.handle('activate:levels', async (_event, levels) => { store.saveSettings({ ...store.getSettings(), activateLevels: Array.isArray(levels) ? levels : [] }); emitState(); return activate.snapshot(); });
  ipcMain.handle('synthesis:start', async (_event, options) => { firstPageGuard(); return synthesis.start(options || {}); });
  // Kartlar sayfaları (user 2026-12-15): every call names its page
  const sheetDone = v => { emitState(); return v; };
  ipcMain.handle('csheets:add', async (_event, name) => sheetDone(cardSheets.add(name)));
  ipcMain.handle('csheets:rename', async (_event, { id, name } = {}) => sheetDone(cardSheets.rename(id, name)));
  ipcMain.handle('csheets:remove', async (_event, id) => sheetDone(cardSheets.remove(id)));
  ipcMain.handle('csheet:choose', async (_event, { id, accountId } = {}) => { cardSheets.get(id).view.choose(accountId); return sheetDone(true); });
  ipcMain.handle('csheet:settings', async (_event, { id, patch } = {}) => { cardSheets.get(id).view.updateOwn(patch || {}); return sheetDone(true); });
  ipcMain.handle('csheet:add-role', async (_event, { id, name, color } = {}) => cardSheets.get(id).cards.addRole(name, color));
  ipcMain.handle('csheet:update-role', async (_event, { id, roleId, patch } = {}) => cardSheets.get(id).cards.updateRole(roleId, patch || {}));
  ipcMain.handle('csheet:delete-role', async (_event, { id, roleId } = {}) => cardSheets.get(id).cards.deleteRole(roleId));
  ipcMain.handle('csheet:set-player-roles', async (_event, { id, playerKey, roleIds } = {}) => cardSheets.get(id).cards.setPlayerRoles(playerKey, roleIds));
  ipcMain.handle('csheet:set-hidden-roles', async (_event, { id, playerKey, roleIds } = {}) => cardSheets.get(id).cards.setHiddenRoles(playerKey, roleIds));
  ipcMain.handle('csheet:set-tracked-teams', async (_event, { id, teams } = {}) => cardSheets.get(id).cards.setTrackedTeams(teams));
  ipcMain.handle('csheet:refresh', async (_event, id) => cardSheets.get(id).cards.refresh());
  ipcMain.handle('csheet:reset', async (_event, id) => cardSheets.get(id).cards.resetData());
  ipcMain.handle('csheet:synthesis-start', async (_event, { id, options } = {}) => cardSheets.synthesisStart(id, options));
  ipcMain.handle('csheet:synthesis-stop', async (_event, id) => cardSheets.get(id).synthesis.stop());
  ipcMain.handle('csheet:activate-start', async (_event, { id, options } = {}) => cardSheets.activateStart(id, options));
  ipcMain.handle('csheet:activate-stop', async (_event, id) => cardSheets.get(id).activate.stop());
  ipcMain.handle('csheet:activate-levels', async (_event, { id, levels } = {}) => { const sh = cardSheets.get(id); sh.view.updateOwn({ activateLevels: Array.isArray(levels) ? levels : [] }); emitState(); return sh.activate.snapshot(); });
  ipcMain.handle('synthesis:stop', async () => synthesis.stop());
  ipcMain.handle('tower:start', async (_event, accountIds) => startTower(Array.isArray(accountIds) ? accountIds : []));
  ipcMain.handle('tower:stop', async (_event, accountIds) => tower.stop(Array.isArray(accountIds) && accountIds.length ? accountIds : null));
  ipcMain.handle('pvp:stop', async () => { pvp.stop(); return pvp.snapshot(); });
  ipcMain.handle('pvp:status', async (_event, accountIds) => pvp.status(Array.isArray(accountIds) ? accountIds : store.getAccounts().map(a => a.id)));
  ipcMain.handle('pvp:start', async (_event, accountIds) => startPvpManual(Array.isArray(accountIds) ? accountIds : []));
  ipcMain.handle('boss:start', async (_event, plan) => startProvingManual(dailyBoss, plan, 'Daily Boss', 'bo', p => { bossDone = p; }));
  ipcMain.handle('boss:stop', async () => { dailyBoss.stop(); return dailyBoss.snapshot(); });
  ipcMain.handle('boss:status', async (_event, accountIds) => dailyBoss.status(Array.isArray(accountIds) ? accountIds : null));
  ipcMain.handle('ascent:start', async (_event, plan) => startProvingManual(eliteAscent, plan, 'Elite Ascent', 'ea', p => { ascentDone = p; }));
  // @strip-begin(match)
  // TK transfer: Auto Play on the chosen accounts is stopped first and started again afterwards.
  const startTk = async (raw, opts = {}) => {
    const config = tkTransfer.validate(raw || {});
    if (tkTransfer.snapshot().running || tkLoopCtl) throw new Error('TK transfer is already running.');
    // only the targets now; a side is paused when the run signs it in (tkTransfer.pauseAccounts)
    const resume = await pauseTasksFor([...config.mainIds], 'TK Transfer', 'tk');
    tkDone = tkTransfer.runAndWait(config, opts).catch(() => {}).finally(resume);
    return tkTransfer.snapshot();
  };
  ipcMain.handle('tk:start', async (_event, raw) => startTk(raw));
  ipcMain.handle('tk:pause', async (_event, on) => tkTransfer.setPaused(on));
  // continue a run that did not finish: the same settings and target, the TK moved so far counted
  ipcMain.handle('tk:continue', async () => {
    const carry = tkTransfer.carry();
    const cfg = tkTransfer.snapshot().config;
    if (!carry || !cfg) throw new Error('There is no unfinished TK transfer to continue.');
    const mainIds = Object.keys(carry);
    return startTk({ ...cfg, mainId: mainIds[0], mainIds }, { carry, save: false });
  });
  ipcMain.handle('tk:stop', async () => { tkTransfer.stop(); return tkTransfer.snapshot(); });
  ipcMain.handle('tk:loop-start', async (_event, raw) => startTkLoop(raw || {}));
  ipcMain.handle('tk:loop-pause', async (_event, on) => setTkLoopPaused(on));
  ipcMain.handle('tk:loop-continue', async () => {
    const r = tkLoopView();
    const cfg = tkTransfer.snapshot().config;
    if (!r?.canContinue || !cfg) throw new Error('There is no unfinished TK + APK loop to continue.');
    return startTkLoop({ ...cfg, mainId: r.mainId, mainIds: [r.mainId], targetTk: r.target }, { carry: r });
  });
  ipcMain.handle('tk:loop-stop', async () => { tkLoopCtl?.abort(); if (tkLoopCtl) { apkTransfer.stop(); tkTransfer.stop(); } return tkLoopView(); });
  // @strip-end
  // APK / TIX transfer: Auto Play on the chosen accounts (and the spenders it may use) is stopped first.
  ipcMain.handle('game:probe-now', async () => gameHealth.probeNow());
  // Owner license panel — FULL edition only. All its code lives in license-admin-ipc.cjs, which the @strip(pro,basic,match)
  // build pipeline deletes for pro/basic, so none of it is compiled into a shared edition. @strip(pro,basic,match)
  if (BUILD_EDITION === 'full') { try { require('./license-admin-ipc.cjs').register(ipcMain); } catch { /* shared edition */ } } // @strip(pro,basic,match)
  // @strip-begin(match)
  ipcMain.handle('apk:scan', async (_event, ids) => apkTransfer.scanBalances(Array.isArray(ids) ? ids : []));
  // continue (user 2026-12-25): the same saved settings again; the balances are read again and the
  // waiting sales claimed first, so what already moved is not moved twice
  ipcMain.handle('apk:continue', async () => {
    const snap = apkTransfer.snapshot();
    if (!snap.canContinue || !snap.config) throw new Error('There is no unfinished APK transfer to continue.');
    return ipcStartApk(snap.config);
  });
  const ipcStartApk = async raw => {
    const config = apkTransfer.validate(raw || {});
    if (apkTransfer.snapshot().running || tkLoopCtl) throw new Error('APK transfer is already running.');
    // only main now; a side is paused when the run signs it in (pauseHelpers), user 2026-12-06
    const resume = await pauseTasksFor([config.mainId], 'APK Transfer', 'apk');
    apkDone = apkTransfer.runAndWait(config).catch(() => {}).finally(resume);
    return apkTransfer.snapshot();
  };
  ipcMain.handle('apk:start', async (_event, raw) => ipcStartApk(raw));
  ipcMain.handle('apk:stop', async () => { apkTransfer.stop(); return apkTransfer.snapshot(); });
  ipcMain.handle('apk:pause', async (_event, on) => apkTransfer.setPaused(on));
  ipcMain.handle('apk:save-config', async (_event, raw) => apkTransfer.saveConfig(raw || {}));
  // @strip-end
  ipcMain.handle('pro:start', async (_event, plan) => startProvingManual(professional, plan, 'Professional', 'pf', p => { proDone = p; }));
  ipcMain.handle('pro:stop', async () => { professional.stop(); return professional.snapshot(); });
  ipcMain.handle('pro:status', async (_event, accountIds) => professional.status(Array.isArray(accountIds) ? accountIds : null));
  ipcMain.handle('pro:reset', async (_event, ids) => professional.resetProgress(Array.isArray(ids) ? ids : []));
  ipcMain.handle('ascent:reset', async (_event, ids) => eliteAscent.resetProgress(Array.isArray(ids) ? ids : []));
  ipcMain.handle('pro:createHof', async (_event, accountId) => professional.createHof(accountId));
  ipcMain.handle('secret:start', async (_event, accountIds) => {
    const ids = [...new Set(Array.isArray(accountIds) ? accountIds : [])];
    return startSecretArenaManual(secretArenaPlan(ids));
  });
  ipcMain.handle('secret:stop', async () => { secretArena.stop(); return secretArena.snapshot(); });
  ipcMain.handle('secret:status', async (_event, accountIds) => secretArena.status(Array.isArray(accountIds) ? accountIds : null));
  ipcMain.handle('secret:config', async (_event, patch) => saveSecretArenaConfig(patch || {}));
  ipcMain.handle('ascent:stop', async () => { eliteAscent.stop(); return eliteAscent.snapshot(); });
  ipcMain.handle('ascent:status', async (_event, accountIds) => eliteAscent.status(Array.isArray(accountIds) ? accountIds : null));
  ipcMain.handle('magic:start', async (_event, plan) => startProvingManual(magicTeam, plan, 'Magic Team', 'mt', p => { magicDone = p; }));
  ipcMain.handle('magic:stop', async () => { magicTeam.stop(); return magicTeam.snapshot(); });
  ipcMain.handle('magic:status', async (_event, accountIds) => magicTeam.status(Array.isArray(accountIds) ? accountIds : null));
  ipcMain.handle('big3:scan', async (_event, { accountIds } = {}) => big3.scanAccounts(Array.isArray(accountIds) ? accountIds : null));
  ipcMain.handle('big3:setup', async (_event, { accountIds } = {}) => big3.setup(Array.isArray(accountIds) ? accountIds : []));
  ipcMain.handle('big3:enable', async (_event, { on } = {}) => big3.setEnabled(Boolean(on)));
  ipcMain.handle('big3:bonus', async (_event, { accountId, type } = {}) => big3.setBonus(accountId, type));
  ipcMain.handle('alliance:snapshot', async () => alliance.snapshot());
  ipcMain.handle('alliance:scan', async () => alliance.scan());
  ipcMain.handle('alliance:read-tk', async (_event, { accountIds } = {}) => { await alliance.readTk(accountIds || []); return alliance.snapshot(); });
  ipcMain.handle('alliance:info', async (_event, { allianceId }) => { await alliance.readInfo(allianceId); return alliance.snapshot(); });
  ipcMain.handle('alliance:donate', async (_event, { allianceId, items }) => ({ ...(await alliance.donate(allianceId, items || [])), snapshot: alliance.snapshot() }));
  ipcMain.handle('alliance:upgrade', async (_event, { allianceId, buildingType }) => ({ ...(await alliance.upgrade(allianceId, buildingType)), snapshot: alliance.snapshot() }));
  ipcMain.handle('alliance:requests', async (_event, { allianceId }) => { await alliance.readRequests(allianceId); return alliance.snapshot(); });
  ipcMain.handle('alliance:answer', async (_event, { allianceId, ids, accept }) => ({ ...(await alliance.answerRequests(allianceId, ids || [], Boolean(accept))), snapshot: alliance.snapshot() }));
  ipcMain.handle('alliance:points', async () => { await alliance.readPoints(); return alliance.snapshot(); });
  ipcMain.handle('guild-tasks:read', async (_event, { accountIds } = {}) => guildTasks.readTasks(accountIds || []));
  ipcMain.handle('guild-tasks:start', async (_event, { accountIds } = {}) => guildTasks.start(accountIds || []));
  ipcMain.handle('guild-tasks:stop', async () => { guildTasks.stop(); return guildTasks.snapshot(); });
  ipcMain.handle('office:status', async (_event, { accountIds, teamIds } = {}) => office.status(accountIds, { teamIds: teamIds || {} }));
  ipcMain.handle('office:select-coach', async (_event, { accountId, coachId }) => { await office.selectCoach(accountId, coachId); return office.snapshot(); });
  ipcMain.handle('office:tactics-read', async (_event, { accountIds } = {}) => office.readTactics(accountIds));
  ipcMain.handle('office:tactics-swap', async (_event, { accountIds } = {}) => ({ result: await office.tacticSwapMany(accountIds || []), snapshot: office.snapshot() }));
  ipcMain.handle('office:coach-tick',async (_event, { accountId }) => ({ result: await office.coachTick(accountId, { manual: true }), snapshot: office.snapshot() }));
  ipcMain.handle('office:big3-tick', async (_event, { accountId, teamId }) => ({ result: await office.big3Tick(accountId, teamId, { manual: true }), snapshot: office.snapshot() }));
  ipcMain.handle('office:bonus', async (_event, { accountId, teamId, type }) => { await office.upgradeBonus(accountId, teamId, type); return office.snapshot(); });
  ipcMain.handle('office:active', async (_event, { accountId, on }) => { await office.setActive(accountId, Boolean(on)); return office.snapshot(); });
  ipcMain.handle('office:read-team', async (_event, { accountId, teamId }) => office.status([accountId], { teamIds: { [accountId]: teamId } }));
  ipcMain.handle('office:super-players', async (_event, { accountId }) => office.superPlayers(accountId));
  ipcMain.handle('office:super-set', async (_event, { accountId, playerIds }) => { await office.superSetPlayers(accountId, playerIds); return office.snapshot(); });
  ipcMain.handle('office:super-bonus', async (_event, { accountId, type }) => { await office.superBonus(accountId, type); return office.snapshot(); });
  ipcMain.handle('office:super-active', async (_event, { accountId, on }) => { await office.superActive(accountId, Boolean(on)); return office.snapshot(); });
  ipcMain.handle('office:super-tick', async (_event, { accountId }) => ({ result: await office.superTick(accountId, { manual: true }), snapshot: office.snapshot() }));
  ipcMain.handle('skills:view', async (_event, { accountId }) => skills.view(accountId));
  ipcMain.handle('skills:learn', async (_event, { accountId }) => skills.learn(accountId));
  ipcMain.handle('skills:shuffle', async (_event, { accountId, containerId }) => skills.shuffle(accountId, containerId));
  ipcMain.handle('skills:lock', async (_event, { accountId, containerId, slot, locked }) => skills.toggleLock(accountId, containerId, slot, locked));
  ipcMain.handle('skills:assign', async (_event, { accountId, containerId, playerId }) => skills.assign(accountId, containerId, playerId || null));
  ipcMain.handle('skills:auto', async (_event, { accountIds, plan, scope }) => skills.autoMany(accountIds || [], plan || null, scope || 'all'));
  ipcMain.handle('skills:auto-stop', async () => skills.stopAuto());
  ipcMain.handle('skills:catalog', async () => skills.catalog());
  // @strip-begin(match)
  // @strip-end
  ipcMain.handle('goup:start', async (_event, { accountIds, mode, gapSec } = {}) => startGoUpManual(Array.isArray(accountIds) ? accountIds : [], { mode, gapSec }));
  ipcMain.handle('goup:stop', async () => { goup.stop(); return goup.snapshot(); });
  ipcMain.handle('goup:status', async (_event, accountIds) => goup.status(Array.isArray(accountIds) ? accountIds : null));
  ipcMain.handle('quiz:start', async (_event, accountIds) => startQuizManual(Array.isArray(accountIds) ? accountIds : []));
  ipcMain.handle('quiz:stop', async () => { quiz.stop(); return quiz.snapshot(); });
  ipcMain.handle('daily-batch:start', async (_event, patch) => startDailyBatch(patch || {}));
  ipcMain.handle('daily-batch:stop', async () => stopDailyBatch());
  ipcMain.handle('daily-batch:config', async (_event, patch) => saveDailyBatchConfig(patch || {}));
  ipcMain.handle('quiz:answer', async (_event, { accountId, letter } = {}) => quiz.answer(accountId, letter));
  ipcMain.handle('social:view', async (_event, accountId) => social.view(accountId));
  ipcMain.handle('social:conversation', async (_event, { accountId, friendId } = {}) => social.conversation(accountId, friendId));
  ipcMain.handle('social:send', async (_event, { accountId, friendId, text } = {}) => social.send(accountId, friendId, text));
  ipcMain.handle('social:search', async (_event, { accountId, text } = {}) => social.search(accountId, text));
  ipcMain.handle('social:friend-scout', async (_event, { accountId, friendId } = {}) => social.friendScout(accountId, friendId));
  ipcMain.handle('social:friend-sign', async (_event, { accountId, friendId, playerId } = {}) => social.friendSign(accountId, friendId, playerId));
  ipcMain.handle('social:act', async (_event, { accountId, action, targetId } = {}) => social.act(accountId, action, targetId));
  ipcMain.handle('social:claimAllMail', async () => social.claimAllMail());
  ipcMain.handle('social:passView', async () => social.passView());
  ipcMain.handle('social:passScan', async () => social.passScan());
  ipcMain.handle('social:passClaim', async (_event, { accountId } = {}) => social.claimPass(accountId || null));
  ipcMain.handle('social:claimMail', async (_event, { accountId, mailId } = {}) => social.claimMail(accountId, mailId || null));
  ipcMain.handle('social:poll', async () => { await social.poll(true); return social.snapshot(); });
  ipcMain.handle('slot:scan', async (_event, ids) => dailySlot.scan(Array.isArray(ids) ? ids : []));
  ipcMain.handle('slot:spin', async (_event, ids) => dailySlot.spin(Array.isArray(ids) ? ids : []));
  ipcMain.handle('slot:stop', async () => { dailySlot.stop(); return dailySlot.snapshot(); });
  ipcMain.handle('cheer:start', async (_event, { fromIds, targetIds } = {}) => cheer.start(Array.isArray(fromIds) ? fromIds : [], Array.isArray(targetIds) ? targetIds : []));
  ipcMain.handle('cheer:stop', async () => cheer.stopRun());
  ipcMain.handle('cheer:send', async (_event, { fromIds, targetId } = {}) => cheer.cheer(Array.isArray(fromIds) ? fromIds : [], targetId));
  ipcMain.handle('chat:start', async (_event, config) => { chat.runAndWait(config || {}).catch(() => {}); await new Promise(r => setTimeout(r, 50)); if (!chat.snapshot().running) throw new Error(chat.snapshot().lastReport?.lastError || 'Chat could not start.'); return chat.snapshot(); });
  ipcMain.handle('chat:stop', async () => { chat.stop(); return chat.snapshot(); });
  ipcMain.handle('draft:watch', async () => draft.watch());
  ipcMain.handle('draft:unwatch', async () => draft.unwatch());
  ipcMain.handle('draft:join', async (_event, { accountId, slot }) => draft.join(accountId, slot));
  ipcMain.handle('draft:pick', async (_event, { accountId, playerId }) => draft.pick(accountId, playerId));
  ipcMain.handle('draft:list-players', async (_event, { accountId, items }) => draft.listPlayers(accountId, items));
  ipcMain.handle('draft:clear-drafted', async (_event, arg) => (arg && typeof arg === 'object' ? draft.clearDrafted(arg.accountId, arg.source) : draft.clearDrafted(arg, 'draft')));
  // Kov / Karta çevir on drafted players: like a quick hand action, the accounts' other services
  // step aside for it; an account Auto Trade is working on right now is not touched.
  const draftHand = async (ids, fn) => {
    const busy = ids.filter(id => autoTrade?.usesAccount?.(id));
    if (busy.length) throw new Error(`Auto Trade is using ${busy.map(id => store.getAccounts().find(a => a.id === id)?.name || id).join(', ')} right now · try again when it is done.`);
    const resumes = [];
    try { for (const id of ids) resumes.push(await pauseAccountForBuy(id, 'Draft')); return await fn(); }
    finally { for (const r of resumes.reverse()) await r().catch(() => {}); }
  };
  // Kov while Auto Trade runs (user 2026-11-13): an account of the run fires over Auto Trade's own
  // connection; another account Auto Trade holds waits and is fired once it is free.
  const draftFireNow = async (accountId, playerIds) => {
    const rows = (draft.snapshot().drafted?.[accountId] || []).filter(p => playerIds.includes(p.id));
    if (autoTrade?.isRunning?.()) {
      const fired = await autoTrade.fireForDraft(accountId, rows);
      if (fired) { draft.firedByAutoTrade(accountId, fired); if (fired.length < rows.length) throw new Error(`${rows.length - fired.length} player(s) could not be fired.`); return { firedByAT: fired.length }; }
    }
    if (autoTrade?.usesAccount?.(accountId)) { draft.queueFire(accountId, playerIds); return { queued: rows.length }; }
    await draftHand([accountId], () => draft.firePlayers(accountId, playerIds));
    return { done: rows.length };
  };
  ipcMain.handle('draft:fire-players', async (_event, { accountId, playerIds }) => draftFireNow(accountId, playerIds || []));
  // Karta çevir while Auto Trade runs (user 2026-11-13): an account of the run hands the players to
  // Auto Trade (its own trade to main + Make does it); otherwise, while Auto Trade holds the
  // account or main, the request waits and runs by itself once both are free.
  const draftCardIds = accountId => [...new Set([accountId, store.getAccountProfile()?.mainAccountId].filter(Boolean))];
  const draftCardsNow = async (accountId, playerIds) => {
    const rows = (draft.snapshot().drafted?.[accountId] || []).filter(p => playerIds.includes(p.id));
    if (autoTrade?.isRunning?.() && autoTrade.handToCards(accountId, rows)) { draft.handedToAutoTrade(accountId, playerIds); return { handed: rows.length }; }
    if (draftCardIds(accountId).some(id => autoTrade?.usesAccount?.(id))) { draft.queueCards(accountId, playerIds); return { queued: rows.length }; }
    await draftHand(draftCardIds(accountId), () => draft.toCards(accountId, playerIds));
    return { done: rows.length };
  };
  ipcMain.handle('draft:to-cards', async (_event, { accountId, playerIds }) => draftCardsNow(accountId, playerIds || []));
  // Automatic Draft: Satılabilir / Stok to a Harcayıcı (it lists them); accounts Auto Trade holds wait
  const draftSpenderNow = async (accountId, spenderId, playerIds, fallback = null) => {
    const ids = [...new Set([accountId, spenderId])];
    if (ids.some(id => autoTrade?.usesAccount?.(id))) throw new Error('Auto Trade is using the account right now');
    return draftHand(ids, () => draft.toSpender(accountId, spenderId, playerIds, { fallback }));
  };
  autoDraft.setActions({ toCards: (a, ids) => draftCardsNow(a, ids), fire: (a, ids) => draftFireNow(a, ids), toSpender: (a, sp, ids, fallback) => draftSpenderNow(a, sp, ids, fallback) });
  ipcMain.handle('auto-draft:start', async (_event, patch) => autoDraft.start(patch || {}));
  ipcMain.handle('auto-draft:stop', async () => autoDraft.stop());
  ipcMain.handle('auto-draft:config', async (_event, patch) => autoDraft.saveConfig(patch || {}));
  // Draft › Ayarlar (user 2026-12-31): the full edition writes Auto Trade's form (one setting, two pages)
  ipcMain.handle('draft:routes-save', async (_event, patch) => saveDraftRoutes(patch || {}));
  // Laborer Contract (user 2026-11-18): the two accounts' other services step aside like for Draft's Kov.
  ipcMain.handle('labor:read', async () => labor.read());
  // Sakatlık / Anestezi (user 2026-11-18)
  ipcMain.handle('injury:scan', async (_event, ids) => injuryGuard.scan(Array.isArray(ids) ? ids : null));
  ipcMain.handle('injury:heal', async (_event, { items, quantity } = {}) => injuryGuard.heal(Array.isArray(items) ? items : [], quantity || 1));
  ipcMain.handle('injury:swap', async (_event, ids) => injuryGuard.swap(Array.isArray(ids) ? ids : []));
  // injured starters → a new player (by hand: the chosen action; the page opened: the automatic run)
  ipcMain.handle('injury:decide', async (_event, { decisions } = {}) => {
    const list = (Array.isArray(decisions) ? decisions : []).filter(d => d?.accountId && d?.playerId && ['list', 'fire'].includes(d.action));
    // a "list" row carries the price typed on it (user 2026-12-11); without one the Auto Trade price
    return injuryGuard.replace([...new Set(list.map(d => d.accountId))], 'fire', new Map(list.map(d => [`${d.accountId}:${d.playerId}`, d.action === 'list' && Number(d.price) >= 1 ? { action: 'list', price: d.price, currency: d.currency } : d.action])));
  });
  ipcMain.handle('injury:replace', async (_event, { accountIds, action } = {}) => injuryGuard.replace(Array.isArray(accountIds) ? accountIds : [], ['fire', 'list', 'park'].includes(action) ? action : 'park'));
  ipcMain.handle('injury:page-open', async () => { injuryGuard.autoRun('page').catch(() => {}); return injuryGuard.snapshot(); });
  // the parked injured players (999999 TIX): fired or listed again, over the Market's own actions
  const parkedTickets = async items => {
    const ids = [...new Set((items || []).map(x => x.accountId))];
    await market.loadRelist(ids);
    const rows = Object.values(market.snapshot().relist?.rows || {});
    return (items || []).map(x => ({ ...x, ticketId: rows.find(r => r.accountId === x.accountId && r.playerId === x.playerId)?.ticketId || null }));
  };
  ipcMain.handle('injury:parked-fire', async (_event, items) => {
    const found = await parkedTickets(items);
    const ok = found.filter(x => x.ticketId);
    if (ok.length) await market.removePlayers(ok.map(x => x.ticketId), { fire: true });
    // not on the market any more (sold / taken off by hand): it only leaves the list
    injuryGuard.dropParked(found);
    return { done: ok.length, missing: found.length - ok.length, ...injuryGuard.snapshot() };
  });
  ipcMain.handle('injury:parked-relist', async (_event, { items, price, currency } = {}) => {
    const found = await parkedTickets(items);
    const ok = found.filter(x => x.ticketId);
    if (ok.length) await market.relistPlayers(ok.map(x => ({ ticketId: x.ticketId, price, currency })));
    injuryGuard.dropParked(ok);
    return { done: ok.length, missing: found.length - ok.length, ...injuryGuard.snapshot() };
  });
  ipcMain.handle('injury:parked-drop', async (_event, items) => injuryGuard.dropParked(items));
  ipcMain.handle('injury:view-start', async (_event, { accountIds, max } = {}) => injuryViewStart(Array.isArray(accountIds) ? accountIds : [], max));
  ipcMain.handle('injury:view-stop', async () => injuryViewStop());
  ipcMain.handle('injury:settings', async (_event, patch) => injuryGuard.saveSettings(patch || {}));
  ipcMain.handle('labor:range', async (_event, playerId) => labor.range(playerId));
  ipcMain.handle('labor:apply', async (_event, o = {}) => draftHand([...new Set([o.fromAccountId, o.toAccountId].filter(Boolean))], () => labor.apply(o)));
  let draftCardsBusy = false;
  setInterval(async () => {
    if (draftCardsBusy) return;
    const queued = draft?.queuedCards?.() || {};
    const fires = draft?.queuedFire?.() || {};
    if (!Object.keys(queued).length && !Object.keys(fires).length) return;
    draftCardsBusy = true;
    try {
      for (const [accountId, ids] of Object.entries(fires)) {
        const inRun = autoTrade?.isRunning?.() && autoTrade.state?.config?.accountIds?.includes(accountId);
        if (autoTrade?.usesAccount?.(accountId) && !inRun) continue;
        draft.queueFire(accountId, ids, false);
        await draftFireNow(accountId, ids).catch(() => {});
      }
      for (const [accountId, ids] of Object.entries(queued)) {
        if (draftCardIds(accountId).some(id => autoTrade?.usesAccount?.(id)) && !(autoTrade?.isRunning?.() && autoTrade.state?.config?.accountIds?.includes(accountId))) continue;
        await draftCardsNow(accountId, ids).catch(() => draft.queueCards(accountId, ids, false));
      }
    } finally { draftCardsBusy = false; }
  }, 20000).unref?.();
  ipcMain.handle('players:set-roles', async (_event, { playerId, roleIds }) => cards.setRolesById(playerId, roleIds));
}

app.on('second-instance', () => showMainWindow());

// --- License gate (shared editions only; the full edition skips all of this) --------------------
const { isLicensed: IS_LICENSED, EDITION: BUILD_EDITION } = require('./edition.cjs');
// The gate itself (key window, LicenseClient with this edition, periodic check, quitting when the
// license is lost) is shared with the Kartlar edition: license-gate.cjs.
const licenseGate = require('./license-gate.cjs').createLicenseGate({ app, ipcMain, dialog, BrowserWindow, edition: BUILD_EDITION, isLicensed: IS_LICENSED, icon: ICON_PNG, title: PRODUCT_NAME });
const gateLicense = () => licenseGate.gate();

app.whenReady().then(async () => {
  if (!singleInstance) return;
  if (!(await gateLicense())) { app.__reallyQuit = true; app.quit(); return; }
  initServices(); registerIpc(); createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

// Stops every service (and their Chromium processes). Used when quitting and before a
// factory reset.
async function shutdownServices() {
  customerGuard.shutdown(); // @strip(pro,basic,match)
  // Each step on its own: one failing service must not leave the others
  // (or their Chromium processes) running.
  const steps = [
    () => netRoutes?.stop(),
    () => matchControl?.stop(), // @strip(basic)
    () => tournamentLive?.stop(), // @strip(basic)
    () => ots?.stop(), // @strip(basic)
    () => hunter?.stop({ remember: false }), // @strip(basic)
    () => scheduler?.stop(), // @strip(basic)
    () => { trading?.stopAuto?.(); return trading?.stop(); },
    () => autoTrade?.shutdown?.(),
    () => cardFactory?.shutdown?.(),
    () => market?.shutdown(),
    () => players?.stop(),
    () => autoDraft?.shutdown(),
    () => draft?.shutdown(),
    () => pvp?.stop(),
    () => goup?.stop(),
    () => activate?.stop(),
    () => cardSheets?.stop(),
    () => customerCards?.stop(), // @strip(pro,basic,match)
    () => customerSheets?.stop(), // @strip(pro,basic,match)
    () => dailyBoss?.stop(),
    () => eliteAscent?.stop(),
    () => magicTeam?.stop(),
    () => office?.stop(),
    () => tournamentLevel?.stop(), // @strip(basic)
    () => big3?.stop(),
    () => professional?.stop(),
    () => secretArena?.stop(),
    () => tkLoopCtl?.abort(), // @strip(match)
    () => tkTransfer?.stop(),
    () => apkTransfer?.stop(),
    () => valuePredict?.stop(),
    () => injuries?.stop(),
    () => quiz?.stop(),
    () => chat?.stop(),
    () => cheer?.stop(),
    () => dailySlot?.stop(),
    () => tower?.stop(),
    () => dataCleanup?.stop(),
    () => gameHealth?.shutdown(),
    () => { activity?.flushBatches(); activity?.flushArchive(); },
    () => synthesis?.stop(),
    () => buy?.shutdown(),
    () => tournament?.shutdown(),
    () => equipment?.shutdown(),
    () => dailyRewards?.stop(),
    () => gameEvents?.stop(),
    () => social?.stop(),
    () => engine.stopAll(),
    () => scout.shutdown(),
    () => browserService.closeAll()
  ];
  // a step that does not end (a match, a socket that never answers) may not hold up the rest: the
  // Chromium windows are closed last (user 2026-12-14: they stayed open after the app was closed,
  // kept the install folder's files locked and the setup said the app "cannot be closed")
  for (const step of steps) {
    try { await Promise.race([Promise.resolve().then(step), new Promise(r => { const t = setTimeout(r, SHUTDOWN_STEP_MS); t.unref?.(); })]); }
    catch (error) { console.warn('[shutdown]', error?.message || error); }
  }
}
const SHUTDOWN_STEP_MS = 5000;

// Factory reset: everything back to a fresh install — settings, saved data, logs,
// browser logins. Saved accounts/passwords are kept when asked (default). The app
// restarts afterwards.
const KEEP_ON_RESET = ['accounts.json', 'trade-account.json', 'player-market-account.json'];
async function factoryReset({ keepPasswords = true } = {}) {
  app.__closingTasks = true;
  if (pendingState) clearTimeout(pendingState);
  pendingState = null;
  await shutdownServices();
  store.freeze();
  // Learned Daily Quiz answers are game knowledge, not personal data: always kept.
  // The license key (userData/license.json) is outside the data folder, so a reset never asks
  // for the license again; 'license.json' is listed too in case it ever lives here.
  const keep = new Set(['mcp-profiles', 'quiz-bank.json', 'license.json', ...(keepPasswords ? KEEP_ON_RESET : [])]);
  for (const name of require('fs').readdirSync(dataDir)) {
    if (keep.has(name)) continue;
    try { require('fs').rmSync(path.join(dataDir, name), { recursive: true, force: true, maxRetries: 3 }); } catch (error) { console.warn('[factory reset]', name, error?.message || error); }
  }
  app.relaunch();
  app.exit(0);
}

app.on('before-quit', async (event) => {
  if (!engine || app.__closingTasks) return;
  event.preventDefault(); app.__closingTasks = true;
  // whatever still waits, the app is gone after 30 s (no process left without a window)
  setTimeout(() => { try { browserService?.closeAll(); turnstileFarm?.close(); closeRouteFarms(); } catch {} app.exit(0); }, 30000);
  try {
    try { store?.flush(); } catch {}
    try { gameSessions?.flush(); turnstileFarm?.close(); closeRouteFarms(); pkGate?.flush(); } catch {}
    if (pendingState) clearTimeout(pendingState);
    pendingState = null;
    await shutdownServices();
    try { globalShortcut.unregisterAll(); } catch {}
  } finally { try { store?.flush(); } catch {} app.quit(); }
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
