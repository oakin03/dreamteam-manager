const test = require('node:test');
const assert = require('node:assert');
const { storeView } = require('../src/main/services/customer-cards.cjs');

function fakeStore() {
  const data = new Map(), rev = new Map();
  const settings = { language: 'tr', synthLevels: [1, 2], activateLevels: [5] };
  return {
    data, settings,
    _get: (k, f) => (data.has(k) ? data.get(k) : f),
    _save: (k, v) => { data.set(k, v); rev.set(k, (rev.get(k) || 0) + 1); },
    revision: k => rev.get(k) || 0,
    getAccounts: () => [{ id: 'me', name: 'Me' }, { id: 'c1', name: 'Cust1' }, { id: 'c2', name: 'Cust2' }],
    getAccountProfile: () => ({ mainAccountId: 'me', realMainAccountId: 'me' }),
    getSettings: () => settings,
    saveSettings: () => { throw new Error('user settings must not be written'); },
    getCards: () => ({ mine: true })
  };
}

test('customer cards view: own files, only customers, own settings', () => {
  const s = fakeStore();
  const v = storeView(s, () => ['c1', 'c2']);
  assert.deepStrictEqual(v.getAccounts().map(a => a.id), ['c1', 'c2']);
  assert.strictEqual(v.getAccountProfile().mainAccountId, 'c1');
  v.choose('c2');
  assert.strictEqual(v.getAccountProfile().mainAccountId, 'c2');
  assert.throws(() => v.choose('me'));
  v.saveCards({ players: { a: 1 } });
  assert.deepStrictEqual(s.data.get('customerCards'), { players: { a: 1 } });
  assert.strictEqual(v.revision('cards'), 1);
  assert.deepStrictEqual(v.getCards(), { players: { a: 1 } });
  // the user's synth/activate settings are not seen nor written; other settings are
  assert.strictEqual(v.getSettings().synthLevels, undefined);
  assert.strictEqual(v.getSettings().language, 'tr');
  v.saveSettings({ ...v.getSettings(), activateLevels: [3], language: 'en' });
  assert.deepStrictEqual(v.getSettings().activateLevels, [3]);
  assert.strictEqual(s.settings.language, 'tr');
  assert.deepStrictEqual(s.settings.activateLevels, [5]);
});
