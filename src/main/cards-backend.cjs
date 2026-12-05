// Kartlar edition (main process): the page state and the IPC channels of the Cards page, and the
// few account actions that edition has (add / remove / choose the main account). Electron-free, so
// tests run it with a fake ipcMain. main-cards.cjs builds the services and calls these.
const { newAccountRecord, sanitizeAccount } = require('./services/account-records.cjs');

// settings the Cards page may change (Synthesis levels and its 5★ switch); theme and language are fixed
const SETTING_KEYS = ['synthLevels', 'synthMaxedNoTeam', 'synthFast'];
const BUSY_SCAN = new Set(['starting', 'scanning', 'running']);

// The parts of the state the Cards page reads (App's state has many more; nothing else is sent).
function cardsSnapshot({ store, accountProfile, cards, synthesis, activate, systemLocale }) {
  const settings = store.getSettings() || {};
  return {
    accounts: store.getAccounts().map(sanitizeAccount),
    accountProfile: accountProfile.snapshot(),
    settings: Object.fromEntries(SETTING_KEYS.filter(k => k in settings).map(k => [k, settings[k]])),
    cards: cards.snapshot(),
    synthesis: synthesis.snapshot(),
    activate: activate.snapshot(),
    systemLocale
  };
}

function isBusy({ cards, synthesis, activate }) {
  return BUSY_SCAN.has(cards.snapshot()?.scanRuntime?.status) || Boolean(synthesis.snapshot()?.running) || Boolean(activate.snapshot()?.running);
}

// deps: { ipcMain, store, credentials, accountProfile, sessions, cards, synthesis, activate,
//         emitState, snapshotJson, getWindow, activity }
function registerCardsIpc(deps) {
  const { ipcMain, store, credentials, accountProfile, sessions, cards, synthesis, activate, emitState, snapshotJson, getWindow, activity } = deps;
  const changed = value => { emitState(); return value; };

  ipcMain.handle('app:bootstrap', async () => snapshotJson());
  ipcMain.handle('app:refresh', async () => snapshotJson());
  ipcMain.handle('app:refocus', async () => { const w = getWindow?.(); if (w && !w.isDestroyed()) { w.blur(); w.focus(); w.webContents.focus(); } return true; });

  // accounts: the same record and encryption as the full app's Hesaplar page
  ipcMain.handle('accounts:add', async (_event, payload) => {
    const p = payload || {};
    const accounts = store.getAccounts();
    const login = String(p.login || '').trim().toLowerCase();
    if (login && accounts.some(a => String(a.login || '').trim().toLowerCase() === login)) throw new Error('This account is already added.');
    const account = newAccountRecord({ name: p.name, login: p.login, password: p.password }, { encryptSecret: credentials.encryptSecret });
    accounts.push(account);
    store.saveAccounts(accounts);
    // the first account (or the first after the main one was removed) becomes the main account:
    // the Cards scan, Synthesis and Activate all work on it
    if (!accountProfile.snapshot().mainAccountId) accountProfile.setMainAccount(account.id);
    activity?.add({ level: 'success', accountId: account.id, accountName: account.name, taskName: 'Accounts', message: 'Account added.' });
    return changed(sanitizeAccount(account));
  });
  ipcMain.handle('accounts:remove', async (_event, id) => {
    const accounts = store.getAccounts();
    const account = accounts.find(a => a.id === id);
    if (!account) throw new Error('Account not found.');
    if (isBusy(deps)) throw new Error('A card scan, Synthesis or Activate is running. Stop it first.');
    sessions.invalidate?.(id);
    store.saveAccounts(accounts.filter(a => a.id !== id));
    accountProfile.removeAccount(id);
    activity?.add({ level: 'warning', accountId: id, accountName: account.name, taskName: 'Accounts', message: 'Account removed.' });
    return changed(true);
  });
  ipcMain.handle('accounts:set-main', async (_event, id) => { accountProfile.setMainAccount(id || null); return changed(true); });

  // the Cards page (the same channels as the full app)
  ipcMain.handle('cards:add-role', async (_event, payload) => changed(cards.addRole(payload?.name ?? payload, payload?.color)));
  ipcMain.handle('cards:update-role', async (_event, { id, patch, name, color } = {}) => changed(cards.updateRole(id, patch || { name, color })));
  ipcMain.handle('cards:delete-role', async (_event, id) => changed(cards.deleteRole(id)));
  ipcMain.handle('cards:set-player-roles', async (_event, { playerKey, roleIds } = {}) => changed(cards.setPlayerRoles(playerKey, roleIds)));
  ipcMain.handle('cards:set-hidden-roles', async (_event, { playerKey, roleIds } = {}) => changed(cards.setHiddenRoles(playerKey, roleIds)));
  ipcMain.handle('cards:set-tracked-teams', async (_event, teams) => changed(cards.setTrackedTeams(teams)));
  ipcMain.handle('cards:refresh', async () => cards.refresh());
  ipcMain.handle('cards:reset', async () => changed(cards.resetData()));

  ipcMain.handle('synthesis:start', async (_event, options) => synthesis.start(options || {}));
  ipcMain.handle('synthesis:stop', async () => synthesis.stop());
  ipcMain.handle('activate:start', async (_event, options) => activate.start(options || {}));
  ipcMain.handle('activate:stop', async () => activate.stop());
  ipcMain.handle('activate:levels', async (_event, levels) => {
    store.saveSettings({ ...store.getSettings(), activateLevels: Array.isArray(levels) ? levels : [] });
    emitState();
    return activate.snapshot();
  });
  ipcMain.handle('settings:update', async (_event, patch) => {
    const clean = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => SETTING_KEYS.includes(k)));
    const settings = { ...store.getSettings(), ...clean };
    store.saveSettings(settings);
    emitState();
    return cardsSnapshot(deps).settings;
  });
}

module.exports = { registerCardsIpc, cardsSnapshot, isBusy, SETTING_KEYS };
