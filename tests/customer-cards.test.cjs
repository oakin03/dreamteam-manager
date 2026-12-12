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

test('customer cards share the user roles and player roles; followed teams stay their own', () => {
  const s = fakeStore();
  s.getCardRoles = () => s._get('cardRoles', []);
  s.saveCardRoles = v => s._save('cardRoles', v);
  s.getCardMetadata = () => s._get('cardMetadata', { version: 1, players: { 'id:1': { roleIds: ['card'] } }, trackedTeams: ['LAL'] });
  s.saveCardMetadata = v => s._save('cardMetadata', v);
  const v = storeView(s, () => ['c1']);
  v.saveCardRoles([{ id: 'x', name: 'X' }]);
  assert.deepStrictEqual(s.getCardRoles(), [{ id: 'x', name: 'X' }]);
  const m = v.getCardMetadata();
  assert.deepStrictEqual(m.players['id:1'].roleIds, ['card']);
  assert.deepStrictEqual(m.trackedTeams, []);
  v.saveCardMetadata({ ...m, players: { 'id:1': { roleIds: ['x'] } }, trackedTeams: ['BOS'] });
  assert.deepStrictEqual(s.getCardMetadata().players['id:1'].roleIds, ['x']);
  assert.deepStrictEqual(s.getCardMetadata().trackedTeams, ['LAL']);
  assert.deepStrictEqual(v.getCardMetadata().trackedTeams, ['BOS']);
});

test('Stok is a permanent card role: added when missing, an old user-made Stok keeps its id', () => {
  const { CardsService } = require('../src/main/services/cards-service.cjs');
  const mk = roles => { const st = { roles, getCardRoles: () => st.roles, saveCardRoles: v => { st.roles = v; }, getCardMetadata: () => ({ players: {} }), saveCardMetadata() {}, getCards: () => ({ players: {} }), saveCards() {}, revision: () => 0 }; return { st, svc: new CardsService({ store: st, activity: { add() {} } }) }; };
  const a = mk([{ id: 'sellable', name: 'Satılabilir' }]);
  const r = a.svc._roles();
  assert.ok(r.some(x => x.id === 'stock' && x.stock && x.builtIn && x.name === 'Stok'));
  const b = mk([{ id: 'role-9', name: 'Stok' }]);
  const rb = b.svc._roles();
  assert.strictEqual(rb.filter(x => x.stock).length, 1);
  assert.strictEqual(rb.find(x => x.stock).id, 'role-9');
  b.st.roles = rb;
  assert.throws(() => b.svc.deleteRole('role-9'));
});
