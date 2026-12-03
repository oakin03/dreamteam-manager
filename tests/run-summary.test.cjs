const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { RunSummary, englishText } = require('../src/main/services/run-summary.cjs');
const { ActivityService } = require('../src/main/services/activity.cjs');

test('summary joins outcomes and groups failure reasons', () => {
  const lines = [];
  const s = new RunSummary({ log: (level, message, code, params) => lines.push({ level, message, code, params }) });
  s.add('bought', 12).add('listed', 11).add('converted', 10);
  s.fail('not enough TK', 'A').fail('not enough TK', 'B');
  assert.ok(s.flush());
  assert.equal(lines.length, 1);
  assert.equal(lines[0].code, 'run.summary');
  assert.equal(lines[0].message, '12 bought · 11 listed · 10 converted to cards · 2 failed (Reason: not enough TK) [A, B]');
  assert.equal(s.flush(), false, 'nothing pending = no line');
});

test('different reasons are listed with counts, many names are left out', () => {
  const s = new RunSummary({ log() {} });
  for (let i = 0; i < 6; i++) s.fail(i < 3 ? 'x' : 'y', 'P' + i);
  const p = s.payload();
  assert.deepEqual(p.reasons, [{ r: 'x', n: 3 }, { r: 'y', n: 3 }]);
  assert.deepEqual(p.names, []);
  assert.match(englishText(p), /6 failed \(Reason: x \(3\), y \(3\)\)/);
});

test('continuous services write at most one line per interval', async () => {
  const lines = [];
  let t = 1000;
  const s = new RunSummary({ everyMs: 50, now: () => t, log: (l, m) => lines.push(m) });
  s.add('bought');
  s.flush();
  s.add('bought', 2); s.add('bought');
  assert.equal(lines.length, 1);
  s.flush();
  assert.equal(lines[1], '3 bought');
});

test('Activity counts per-item codes only and writes one summary per task when a run ends', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'act-'));
  const store = { getSettings: () => ({}), getActivity: () => store.items, saveActivity: x => { store.items = x; }, items: [] };
  const act = new ActivityService(store, null, { logDir: dir });
  const add = (code, level = 'info', params = {}) => act.add({ level, taskName: 'Draft', accountName: 'A', code, params, message: code });
  add('df.joined', 'success'); add('df.picked', 'success'); add('df.picked', 'success'); add('df.pickFailed', 'warning', { player: 'Z', error: 'room full' });
  assert.equal(store.items.length, 0, 'per-item lines are not listed');
  act.add({ level: 'success', taskName: 'Draft', code: 'df.finished', message: 'end' });
  const sum = store.items.find(e => e.code === 'run.summary');
  assert.ok(sum);
  assert.equal(sum.message, '1 rooms joined · 2 players picked · 1 failed (Reason: room full) [Z]');
  assert.ok(store.items.some(e => e.code === 'df.finished'));
  act.flushTallies();
  const tally = JSON.parse(fs.readFileSync(fs.readdirSync(dir).map(f => path.join(dir, f)).find(f => f.endsWith('.tally.json')), 'utf8'));
  assert.equal(tally.codes['df.picked'].n, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});
