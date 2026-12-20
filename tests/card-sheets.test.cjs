const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AppStore } = require('../src/main/services/store.cjs');
const { CardSheets } = require('../src/main/services/card-sheets.cjs');

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-sheets-'));
  const store = new AppStore(dir);
  store.saveAccounts([{ id: 'a', name: 'Yozgat' }, { id: 'b', name: 'Eithan' }, { id: 'c', name: 'OdunSpor' }]);
  store.saveSettings({ ...store.getSettings(), synthLevels: [1, 2], activateLevels: [5] });
  const first = { synthesis: { snapshot: () => ({ running: false }) }, activate: { snapshot: () => ({ running: false }) }, mainId: () => 'a' };
  const sheets = new CardSheets({ store, activity: { add() {} }, sessions: null, onChanged() {}, first });
  return { dir, store, sheets, first };
}

test('card sheets: add, rename, own account and settings, kept after a restart', () => {
  const { dir, store, sheets } = setup();
  const list = sheets.add('Eithan kartları');
  assert.strictEqual(list.length, 1);
  const id = list[0].id;
  sheets.get(id).view.choose('b');
  sheets.get(id).view.updateOwn({ synthLevels: [3], language: 'en' });
  sheets.get(id).view.saveCards({ version: 1, players: { x: 1 } });
  sheets.rename(id, 'Eithan');
  // the user's own settings and cards are untouched
  assert.deepStrictEqual(store.getSettings().synthLevels, [1, 2]);
  assert.notStrictEqual(store.getSettings().language, 'en');
  assert.deepStrictEqual(store.getCards().players, {});
  const snap = sheets.snapshot()[0];
  assert.strictEqual(snap.name, 'Eithan');
  assert.strictEqual(snap.accountId, 'b');
  assert.deepStrictEqual(snap.settings.synthLevels, [3]);
  store.flush();
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, `card-sheet-${id}-cards.json`), 'utf8')).players, { x: 1 });
  // a new start reads the pages back
  const again = new CardSheets({ store: new AppStore(dir), activity: { add() {} }, sessions: null, onChanged() {}, first: {} });
  const s2 = again.snapshot()[0];
  assert.strictEqual(s2.name, 'Eithan');
  assert.strictEqual(s2.accountId, 'b');
});

test('card sheets: one account runs synthesis on one page at a time; a running page cannot be deleted', () => {
  const { dir, store, sheets, first } = setup();
  const [p1] = sheets.add('P1'); const p2 = sheets.add('P2')[1];
  sheets.get(p1.id).view.choose('b');
  sheets.get(p2.id).view.choose('b');
  // page P1 runs synthesis on Eithan
  const syn = sheets.get(p1.id).synthesis;
  syn.controller = new AbortController(); syn.run = { accountId: 'b' };
  assert.throws(() => sheets.synthesisStart(p2.id, { mode: 'team' }), /already runs synthesis/);
  assert.strictEqual(sheets.busyElsewhere('b', 'first'), p1.id);
  assert.throws(() => sheets.remove(p1.id), /Stop the synthesis/);
  // the first page running on Yozgat blocks a page on Yozgat
  sheets.get(p2.id).view.choose('a');
  first.synthesis.snapshot = () => ({ running: true, run: { accountId: 'a' } });
  assert.throws(() => sheets.synthesisStart(p2.id, { mode: 'team' }), /page "1"/);
  // stopped: P1 can be deleted, its files go with it
  syn.controller = null;
  store.flush();
  sheets.remove(p1.id);
  assert.strictEqual(sheets.snapshot().length, 1);
  assert.ok(!fs.readdirSync(dir).some(f => f.includes(p1.id)));
  assert.throws(() => sheets.get(p1.id), /no longer exists/);
});

test('card sheets (Müşteri book): own list and files, only the customer accounts, the star choice kept per page; a page busy in the other book blocks', () => {
  const { dir, store, sheets } = setup();
  const book = new CardSheets({ store, activity: { add() {} }, sessions: null, onChanged() {}, first: {}, listKey: 'customerCardSheets', listFile: 'customer-card-sheets.json', keyPrefix: 'csheet', filePrefix: 'customer-card-sheet', accounts: () => store.getAccounts().filter(a => a.id === 'c'), starChoice: true, ownSettings: ['synthLevels', 'synthMaxedNoTeam', 'synthMaxedStars'], extraBusy: id => (id === 'c' ? 'Kartlar 2' : null) });
  const id = book.add('')[0].id;
  assert.strictEqual(sheets.snapshot().length, 0, 'the Kartlar book is apart');
  assert.throws(() => book.get(id).view.choose('a'), /not found/);
  book.get(id).view.choose('c');
  book.get(id).view.updateOwn({ synthMaxedStars: 4 });
  const snap = book.snapshot()[0];
  assert.strictEqual(snap.accountName, 'OdunSpor');
  assert.strictEqual(snap.settings.synthMaxedStars, 4);
  assert.strictEqual(snap.synthesis.starChoice, true);
  assert.throws(() => book.synthesisStart(id, {}), /Kartlar 2/);
  store.flush();
  assert.ok(fs.existsSync(path.join(dir, 'customer-card-sheets.json')));
  assert.ok(fs.existsSync(path.join(dir, `customer-card-sheet-${id}-settings.json`)));
});
