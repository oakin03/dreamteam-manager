// A new saved game account, the same in every build: the full app's Hesaplar page ("Hesap Ekle") and
// the Kartlar edition's "Hesap ekle" both make it here. The password is stored only encrypted
// (encryptSecret = credentials.cjs, Windows secure storage); it is never kept or sent in plain text.
const crypto = require('crypto');

function newAccountRecord(payload, { encryptSecret, selectedTaskId = null, now = () => new Date() } = {}) {
  const p = payload || {};
  const account = {
    id: crypto.randomUUID(),
    name: String(p.name || p.login || 'Account').trim(),
    login: String(p.login || '').trim(),
    passwordEncrypted: encryptSecret(String(p.password || '')),
    selectedTaskId: selectedTaskId || null,
    visibleBrowser: false,
    taskConfig: {},
    createdAt: now().toISOString(),
    // bulk creation: registered, first steps (team, logo) not done yet
    ...(p.signupPending ? { signupPending: true } : {})
  };
  if (!account.login || !p.password) throw new Error('Login and password are required.');
  return account;
}

// The account as the page may see it: everything but the encrypted password.
function sanitizeAccount(account) {
  if (!account) return null;
  const { passwordEncrypted, ...safe } = account;
  return safe;
}

module.exports = { newAccountRecord, sanitizeAccount };
