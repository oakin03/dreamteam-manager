// Kartlar edition ("cards"): the whitelist build checks and the edition's account / Cards IPC.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const W = require('../scripts/edition/cards-whitelist.cjs');
const { filSubset } = require('../scripts/edition/fil-subset.cjs');
const { AppStore } = require('../src/main/services/store.cjs');
const { AccountProfileService } = require('../src/main/services/account-profile-service.cjs');
const { newAccountRecord } = require('../src/main/services/account-records.cjs');
const { registerCardsIpc, cardsSnapshot } = require('../src/main/cards-backend.cjs');
const { createLicenseGate } = require('../src/main/license-gate.cjs');

const ROOT = path.join(__dirname, '..');

test('cards whitelist: the require / import graphs of the Kartlar entry points are exactly the listed files', () => {
  assert.deepEqual(W.checkGraphs(ROOT), []);
  // the graph really is small: none of the other services is reachable
  const reqs = W.requireGraph(ROOT, ['src/main/main-cards.cjs']);
  for (const name of ['auto-trade-engine', 'task-engine', 'market-service', 'browser-service', 'activity.cjs', 'main.cjs'])
    assert.ok(!reqs.some(f => f.endsWith('/' + name) || f.includes(name + '.cjs') || f.endsWith(name)), name);
});

test('cards whitelist: no forbidden token in the shipped source; a foreign file or token is caught', () => {
  assert.deepEqual(W.checkForbidden(ROOT), []);
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-cards-stage-'));
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(stage, rel)), { recursive: true }); fs.writeFileSync(path.join(stage, rel), text); };
  put('src/main/main-cards.cjs', "const { AutoTradeEngine } = require('./services/auto-trade-engine.cjs');\n");
  put('src/main/services/market-service.cjs', 'module.exports = {};\n');
  put('package.json', '{}');
  assert.deepEqual(W.checkStage(stage), ['stage: src/main/services/market-service.cjs is not in the cards whitelist']);
  const hits = W.checkForbidden(stage);
  assert.ok(hits.some(h => h.includes('AutoTradeEngine')) && hits.some(h => h.includes('auto-trade-engine')), hits.join('\n'));
  put('dist/assets/x.js', 'const a="auto-trade:start";');
  assert.equal(W.checkBundle(path.join(stage, 'dist')).length, 1);
  fs.rmSync(stage, { recursive: true, force: true });
});

test('cards fil.json subset: only the English texts of the given sources (and the language code)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-cards-fil-'));
  fs.writeFileSync(path.join(dir, 'a.jsx'), "const TEXT = { tr: { a: 'Bir' }, en: { a: 'One', b: ['Two'] } };\n");
  const out = filSubset({ en: 'fil', One: 'Isa', Two: 'Dalawa', Three: 'Tatlo' }, dir);
  assert.deepEqual(out, { en: 'fil', One: 'Isa', Two: 'Dalawa' });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('account record: the same shape as the full app, password only encrypted', () => {
  const a = newAccountRecord({ name: ' Ali ', login: ' ali@x ', password: 'pw' }, { encryptSecret: s => `enc(${s})`, selectedTaskId: 't1' });
  assert.equal(a.name, 'Ali'); assert.equal(a.login, 'ali@x'); assert.equal(a.passwordEncrypted, 'enc(pw)'); assert.equal(a.selectedTaskId, 't1');
  assert.ok(a.id && a.createdAt && a.visibleBrowser === false);
  assert.ok(!('password' in a));
  assert.throws(() => newAccountRecord({ login: 'x' }, { encryptSecret: s => s }), /required/);
});

function backend() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-cards-ipc-'));
  const store = new AppStore(dir);
  const handlers = new Map();
  const ipcMain = { handle: (ch, fn) => handlers.set(ch, fn) };
  let emitted = 0;
  const accountProfile = new AccountProfileService({ store, onChanged: () => {} });
  const busy = { scan: 'idle', synth: false, act: false };
  const invalidated = [];
  const deps = {
    ipcMain, store, accountProfile,
    credentials: { encryptSecret: s => `enc(${s})` },
    sessions: { invalidate: id => invalidated.push(id) },
    cards: { snapshot: () => ({ scanRuntime: { status: busy.scan }, players: [] }), addRole: n => ({ id: 'r', name: n }) },
    synthesis: { snapshot: () => ({ running: busy.synth }) },
    activate: { snapshot: () => ({ running: busy.act }) },
    emitState: () => { emitted++; },
    snapshotJson: () => JSON.stringify(cardsSnapshot(deps)),
    systemLocale: 'tr-TR'
  };
  registerCardsIpc(deps);
  const call = (ch, arg) => handlers.get(ch)({}, arg);
  return { dir, store, call, handlers, busy, invalidated, emitted: () => emitted };
}

test('cards IPC: add / remove accounts, the first one becomes the main account', async () => {
  const b = backend();
  const a1 = await b.call('accounts:add', { name: 'Main1', login: 'm1', password: 'secret' });
  assert.ok(!('passwordEncrypted' in a1), 'the page never gets the password');
  assert.equal(b.store.getAccounts()[0].passwordEncrypted, 'enc(secret)');
  assert.equal(b.store.getAccountProfile().mainAccountId, a1.id, 'first account = main');
  const a2 = await b.call('accounts:add', { name: 'Side', login: 'S2', password: 'x' });
  assert.equal(b.store.getAccountProfile().mainAccountId, a1.id, 'the main account stays');
  await assert.rejects(b.call('accounts:add', { name: 'again', login: 's2', password: 'y' }), /already added/);
  await assert.rejects(b.call('accounts:add', { name: 'nopw', login: 'z' }), /required/);
  // a running job keeps the accounts
  b.busy.synth = true;
  await assert.rejects(b.call('accounts:remove', a1.id), /Stop it first/);
  b.busy.synth = false;
  assert.equal(await b.call('accounts:remove', a1.id), true);
  assert.deepEqual(b.store.getAccounts().map(a => a.id), [a2.id]);
  assert.equal(b.store.getAccountProfile().mainAccountId, null, 'the removed main account is no longer main');
  assert.deepEqual(b.invalidated, [a1.id]);
  await b.call('accounts:set-main', a2.id);
  assert.equal(b.store.getAccountProfile().mainAccountId, a2.id);
  // the state the page gets: no password, only the Cards settings
  b.store.saveSettings({ synthLevels: [1, 2], theme: 'dark', language: 'en', secretThing: 1 });
  const snap = JSON.parse(await b.call('app:bootstrap'));
  assert.ok(!JSON.stringify(snap).includes('enc('), 'no encrypted password in the state');
  assert.deepEqual(snap.settings, { synthLevels: [1, 2] });
  assert.equal(snap.systemLocale, 'tr-TR');
  assert.deepEqual(Object.keys(snap).sort(), ['accountProfile', 'accounts', 'activate', 'cards', 'settings', 'synthesis', 'systemLocale']);
  b.store.flush();
  fs.rmSync(b.dir, { recursive: true, force: true });
});

test('cards IPC: settings:update takes only the Cards page settings; only the Cards channels exist', async () => {
  const b = backend();
  const before = b.store.getSettings();
  await b.call('settings:update', { synthMaxedNoTeam: true, theme: 'dark', language: 'en', navLayout: [] });
  const s = b.store.getSettings();
  assert.equal(s.synthMaxedNoTeam, true);
  for (const k of ['theme', 'language', 'navLayout']) assert.deepEqual(s[k], before[k], k);
  const channels = [...b.handlers.keys()];
  for (const ch of channels) assert.match(ch, /^(app|accounts|cards|synthesis|activate|settings):/, ch);
  for (const ch of ['accounts:start', 'accounts:update', 'auto-trade:start', 'market:scan', 'licenseAdmin:overview']) assert.ok(!channels.includes(ch), ch);
  b.store.flush();
  fs.rmSync(b.dir, { recursive: true, force: true });
});

test('license gate: without a license (full edition) it opens at once and loads no license client', async () => {
  const handled = [];
  const gate = createLicenseGate({ app: {}, ipcMain: { handle: ch => handled.push(ch) }, dialog: {}, BrowserWindow: function () { throw new Error('no window'); }, edition: 'full', isLicensed: false });
  assert.equal(await gate.gate(), true);
  assert.deepEqual(handled, []);
  assert.equal(gate.client, null);
});
