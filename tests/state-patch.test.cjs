// State patches (2026-12-16: 35 MB of state went to the page every 15 s, the page lagged and its memory
// grew): main sends only the changed entries of a big part, the page applies them to what it has.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { stateNode, statePatch, SPLIT_BYTES } = require('../src/main/services/state-diff.cjs');

const load = () => import('../src/renderer/state-patch.mjs');
const tasks = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [`acc-${i}`, { cycle: 'c1', list: [{ id: 'win', done: i % 3, of: 3 }, { id: 'play', done: 0, of: 5 }], at: `2026-12-16T10:${String(i % 60).padStart(2, '0')}:00Z` }]));

test('a big part goes as a patch of its changed entries and the page rebuilds the same value', async () => {
  const { applyPatch } = await load();
  const a = tasks(2000);
  const b = JSON.parse(JSON.stringify(a));
  b['acc-5'].list[0].done = 3;
  b['acc-77'].at = 'later';
  delete b['acc-100'];
  b['acc-new'] = { cycle: 'c1', list: [], at: null };
  const ja = JSON.stringify(a); const jb = JSON.stringify(b);
  assert.ok(ja.length > SPLIT_BYTES);
  const patch = statePatch(stateNode(b, jb), stateNode(a, ja), 41);
  assert.ok(patch.length < jb.length / 50, `patch ${patch.length} of ${jb.length}`);
  const p = JSON.parse(patch);
  assert.equal(p.from, 41);
  assert.deepEqual(Object.keys(p.set).sort(), ['acc-5', 'acc-77', 'acc-new']);
  assert.deepEqual(p.del, ['acc-100']);
  const page = JSON.parse(ja);
  const out = applyPatch(page, p);
  assert.deepEqual(out, b);
  assert.equal(out['acc-6'], page['acc-6'], 'an unchanged entry keeps its object');
  assert.notEqual(out, page);
});

test('nested big entries are patched again (Market: 7000 listings under relist.rows)', async () => {
  const { applyPatch, isPatch } = await load();
  const rows = Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [`t${i}`, { ticketId: `t${i}`, accountId: `a${i % 40}`, name: `Player ${i}`, price: 20 + (i % 7), status: 'LISTED', kind: 'onSale' }]));
  const a = { busy: false, accounts: { a1: { counts: { listed: 3 } } }, relist: { status: 'idle', rows } };
  const b = JSON.parse(JSON.stringify(a));
  b.relist.rows.t10.status = 'EXPIRED';
  b.busy = true;
  const patch = JSON.parse(statePatch(stateNode(b, JSON.stringify(b)), stateNode(a, JSON.stringify(a)), 7));
  assert.equal(patch.set.busy, true);
  assert.ok(isPatch(patch.set.relist) && isPatch(patch.set.relist.set.rows), 'relist and its rows go as patches');
  assert.deepEqual(Object.keys(patch.set.relist.set.rows.set), ['t10']);
  const page = JSON.parse(JSON.stringify(a));
  const out = applyPatch(page, patch);
  assert.deepEqual(out, b);
  assert.equal(out.relist.rows.t11, page.relist.rows.t11);
  assert.equal(out.accounts, page.accounts);
});

test('the page applies a patch only to the value it came from; otherwise it asks for the part again once', async () => {
  const { takeState, resetState } = await load();
  resetState({});
  const asked = [];
  const resync = keys => asked.push(...keys);
  // a patch before any whole value: left out, asked again (once)
  let m = takeState({ __seq: 5, dailyTasks: { __patch: 1, from: 4, set: { x: 1 }, del: [] }, runtime: { a: 1 } }, resync);
  assert.ok(!('dailyTasks' in m));
  assert.deepEqual(m.runtime, { a: 1 });
  takeState({ __seq: 6, dailyTasks: { __patch: 1, from: 5, set: { y: 1 }, del: [] } }, resync);
  assert.deepEqual(asked, ['dailyTasks']);
  // the whole value, then a patch from it
  m = takeState({ __seq: 7, dailyTasks: { x: 1, y: 2 } }, resync);
  assert.deepEqual(m.dailyTasks, { x: 1, y: 2 });
  m = takeState({ __seq: 9, dailyTasks: { __patch: 1, from: 7, set: { y: 3 }, del: ['x'] } }, resync);
  assert.deepEqual(m.dailyTasks, { y: 3 });
  // an older whole value (a refresh reply that came late) does not replace the newer one
  takeState({ __seq: 8, dailyTasks: { old: true } }, resync);
  m = takeState({ __seq: 10, dailyTasks: { __patch: 1, from: 9, set: { z: 1 }, del: [] } }, resync);
  assert.deepEqual(m.dailyTasks, { y: 3, z: 1 });
  assert.deepEqual(asked, ['dailyTasks']);
});
