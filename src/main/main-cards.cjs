// Kartlar edition — the main process of the build that has ONLY the Cards page (Takımlar, Oyuncu
// Listesi, Sentez, Aktive Et) and a small "Hesap ekle" form. Built by
// `node scripts/edition/build-public.cjs cards`, which ships this file and its require graph only:
// no other service, no Chromium, no Auto Play. The full app's main.cjs is not part of that build.
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { AppStore, ensureDir } = require('./services/store.cjs');
const credentials = require('./services/credentials.cjs');
const { AccountProfileService } = require('./services/account-profile-service.cjs');
const { GameSessions } = require('./services/game-sessions.cjs');
const { CardsService } = require('./services/cards-service.cjs');
const { SynthesisService } = require('./services/synthesis-service.cjs');
const { ActivateService } = require('./services/activate-service.cjs');
const { registerCardsIpc, cardsSnapshot } = require('./cards-backend.cjs');
const { createLicenseGate } = require('./license-gate.cjs');
const { isLicensed, EDITION } = require('./edition.cjs');

const TITLE = 'DreamTeam Kartlar';
const APP_ID = app.isPackaged ? 'com.dreamteam.automator.cards' : 'com.dreamteam.cards.dev';
const ICON_PNG = path.join(__dirname, 'assets', 'icon.png');
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);
// development / smoke runs keep their data apart from the full app (the packaged build gets its own
// folder from its package name, dreamteam-manager-cards)
if (!app.isPackaged && !process.env.DT_CARDS_USERDATA) app.setPath('userData', path.join(app.getPath('appData'), 'dreamteam-manager-cards-dev'));
if (process.env.DT_CARDS_USERDATA) app.setPath('userData', process.env.DT_CARDS_USERDATA);
const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) app.quit();

let mainWindow = null;
let store, accountProfile, sessions, cards, synthesis, activate;
let systemLocale = 'en-US';

// The services' log lines. This edition has no Activity page: the last lines are kept in memory
// (and printed), nothing is written to disk.
const activity = {
  entries: [],
  add(entry) {
    const e = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: new Date().toISOString(), ...entry };
    this.entries.push(e);
    if (this.entries.length > 200) this.entries.splice(0, this.entries.length - 200);
    if (entry?.level === 'error' || entry?.level === 'warning') console.warn(`[${entry.taskName || 'cards'}] ${entry.message || entry.code || ''}`);
    return e;
  }
};

// The page state: small (a few accounts), sent whole, at most every STATE_GAP_MS and only when it changed.
const STATE_GAP_MS = 250;
let stateTimer = null;
let lastJson = '';
const snapshotJson = () => JSON.stringify(cardsSnapshot({ store, accountProfile, cards, synthesis, activate, systemLocale }));
function emitState() {
  if (stateTimer) return;
  stateTimer = setTimeout(() => {
    stateTimer = null;
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isLoading()) return;
    const json = snapshotJson();
    if (json === lastJson) return;
    lastJson = json;
    mainWindow.webContents.send('app:state', json);
  }, STATE_GAP_MS);
}

function initServices() {
  systemLocale = app.getLocale() || 'en-US';
  const dataDir = path.join(app.getPath('userData'), 'DreamTeamAutomator');
  ensureDir(dataDir);
  store = new AppStore(dataDir);
  accountProfile = new AccountProfileService({ store, onChanged: emitState, activity });
  // sign in over HTTP only: this edition has no Chromium (the full app falls back to it)
  const noBrowser = { authenticate: async () => { throw new Error('Sign in failed. Check the login and password.'); } };
  sessions = new GameSessions({ browserService: noBrowser, credentials, accountProfile, activity });
  cards = new CardsService({ store, activity, accountProfile, sessions, onChanged: emitState });
  synthesis = new SynthesisService({ store, activity, sessions, cards, onChanged: emitState, onDone: () => cards.refresh() });
  activate = new ActivateService({ store, activity, sessions, cards, onChanged: emitState });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380, height: 860, minWidth: 1080, minHeight: 700,
    backgroundColor: '#F4F6F8', title: TITLE, icon: ICON_PNG, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload-cards.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) mainWindow.loadURL(`${devUrl.replace(/\/$/, '')}/cards.html`);
  else mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'cards.html'));
  mainWindow.webContents.on('did-finish-load', () => { lastJson = ''; emitState(); });
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); } });

const licenseGate = createLicenseGate({ app, ipcMain, dialog, BrowserWindow, edition: EDITION, isLicensed, icon: ICON_PNG, title: TITLE });

app.whenReady().then(async () => {
  if (!singleInstance) return;
  if (!(await licenseGate.gate())) { app.__reallyQuit = true; app.quit(); return; }
  initServices();
  registerCardsIpc({ ipcMain, store, credentials, accountProfile, sessions, cards, synthesis, activate, emitState, snapshotJson, getWindow: () => mainWindow, activity, systemLocale });
  createWindow();
});

app.on('before-quit', () => {
  try { synthesis?.stop(); } catch {}
  try { activate?.stop(); } catch {}
  try { store?.flush(); } catch {}
});
app.on('window-all-closed', () => app.quit());
