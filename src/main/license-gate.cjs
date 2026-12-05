// License gate shared by every shared build (pro, basic and the Kartlar edition). The full edition
// passes isLicensed: false and never loads the license client or its server settings.
//   const gate = createLicenseGate({ app, ipcMain, dialog, BrowserWindow, edition, isLicensed, icon });
//   if (!(await gate.gate())) app.quit();
// gate() checks the stored key; without a good one it opens license.html (the key window) and waits.
// A license that is lost later (periodic check: revoked, expired, blocked, offline past the grace)
// shows why and quits; quitting goes through before-quit, so the services stop cleanly first.
const path = require('path');

const LICENSE_LOST_TEXT = {
  revoked: 'Lisansınız iptal edildi.', expired: 'Lisansınızın süresi doldu.', blocked: 'Bu bilgisayar engellendi.',
  'other-machine': 'Bu lisans başka bir bilgisayara bağlı.', 'not-found': 'Lisans bulunamadı.', edition: 'Bu lisans bu sürüm için değil.',
  pending: 'Bu bilgisayar henüz onaylanmadı.', 'machine-limit': 'Bu lisansın cihaz sınırı dolu.',
  offline: 'Lisans sunucusuna 3 gündür ulaşılamıyor. İnternet bağlantınızı kontrol edin.'
};

function createLicenseGate({ app, ipcMain, dialog, BrowserWindow, edition, isLicensed, icon, title = 'DreamTeam Manager' }) {
  let client = null;

  function onLicenseLost(status) {
    if (status?.ok) return;
    const why = LICENSE_LOST_TEXT[status?.reason] || 'Lisans doğrulanamadı.';
    try { dialog.showErrorBox(title, `${why} Uygulama kapatılıyor.`); } catch {}
    app.__reallyQuit = true;
    app.quit();
  }

  function createLicenseWindow() {
    const win = new BrowserWindow({
      width: 480, height: 470, resizable: false, title, icon,
      autoHideMenuBar: true, webPreferences: { nodeIntegration: true, contextIsolation: false }
    });
    win.loadFile(path.join(__dirname, 'license.html'));
    return win;
  }

  // Returns true when the app may start. Without a license (full edition) it returns true at once.
  async function gate() {
    if (!isLicensed) return true;
    const { LicenseClient } = require('./services/license.cjs');
    client = new LicenseClient({ app, config: require('./license-config.cjs'), edition });
    ipcMain.handle('license:machine', () => client.machine);
    const first = await client.check('validate');
    if (first.ok) { client.startPeriodic(onLicenseLost); return true; }
    return await new Promise(resolve => {
      const win = createLicenseWindow();
      let done = false;
      ipcMain.handle('license:submit', async (_e, key) => {
        const s = await client.activate(key, 'activate', []);
        if (s.ok) { done = true; client.startPeriodic(onLicenseLost); try { win.close(); } catch {} resolve(true); }
        return s;
      });
      win.on('closed', () => { if (!done) resolve(false); });
    });
  }

  return { gate, onLicenseLost, get client() { return client; } };
}

module.exports = { createLicenseGate, LICENSE_LOST_TEXT };
