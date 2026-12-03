const test = require('node:test');
const assert = require('node:assert/strict');
const { BatchSummary, normalizeReason } = require('../src/main/services/batch-summary.cjs');

const make = opts => {
  const lines = [];
  const batch = new BatchSummary({ log: (level, message, code, params) => lines.push({ level, message, code, params }), ...opts });
  return { batch, lines };
};

test('Daily Reward format: 1140 succeeded, 5 failed with one shared reason, accounts named', () => {
  const { batch, lines } = make({ base: 'dw', prefixEn: 'Daily Reward collected {tier}/6 · ' });
  for (let i = 0; i < 1140; i++) batch.ok('A' + i, { tier: 5 });
  for (let i = 0; i < 5; i++) batch.fail('F' + i, 'Connection timed out');
  assert.equal(batch.flush(), true);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].code, 'dw.sumFail');
  assert.equal(lines[0].level, 'warning');
  assert.equal(lines[0].message, 'Daily Reward collected 5/6 · 1140 succeeded, 5 failed (F0, F1, F2, F3, F4) · Reason: Connection timed out');
  assert.deepEqual([lines[0].params.ok, lines[0].params.fail, lines[0].params.tier], [1140, 5, 5]);
  assert.equal(batch.flush(), false, 'nothing is written twice');
});

test('several reasons are grouped with counts, no names above five accounts, a failure wins over a success', () => {
  const { batch, lines } = make();
  batch.ok('A'); batch.ok('B');
  for (let i = 0; i < 4; i++) batch.fail('X' + i, 'busy');
  batch.fail('Y', 'timeout'); batch.fail('Y', 'other'); // one account counts once
  batch.fail('A', 'late failure');
  batch.flush();
  assert.equal(lines[0].code, 'bt.sumFail');
  assert.equal(lines[0].message, '1 succeeded, 6 failed · Reason: busy (4), timeout (1), late failure (1)');
  assert.equal(lines[0].params.names, '');
});

test('only successes: plain line; only failures of a failOnly batch: no "0 succeeded"', () => {
  const a = make(); a.batch.ok('A'); a.batch.ok('B'); a.batch.flush();
  assert.equal(a.lines[0].code, 'bt.sumOk'); assert.equal(a.lines[0].message, '2 succeeded'); assert.equal(a.lines[0].level, 'success');
  const b = make({ failOnly: true, normalize: normalizeReason });
  b.batch.fail('P', 'Quick Play stopped: injured starter Josh Hart · heal on Bag');
  b.batch.fail('Q', 'Quick Play stopped: injured starter Caleb Martin · heal on Bag');
  b.batch.flush();
  assert.equal(b.lines[0].code, 'bt.failOnly');
  assert.equal(b.lines[0].message, '2 failed (P, Q) · Reason: injured starter · heal on Bag');
  assert.equal(b.lines[0].level, 'error');
});

test('the idle timer writes the line once the wave is over', async () => {
  const { batch, lines } = make({ idleMs: 20 });
  batch.ok('A'); batch.ok('B');
  await new Promise(r => setTimeout(r, 80));
  assert.equal(lines.length, 1);
});

test('Activity: per-account failures and routine lines are only counted; one summary line per service', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { ActivityService } = require('../src/main/services/activity.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-batch-'));
  let items = [];
  const store = { getSettings: () => ({}), getActivity: () => items, saveActivity: v => { items = v; } };
  const a = new ActivityService(store, () => {}, { logDir: dir });
  for (let i = 0; i < 6; i++) a.add({ level: 'error', accountName: 'P' + i, taskName: 'PVP', code: 'pvp.failed', params: { error: 'Socket timed out' }, message: 'PVP stopped: x' });
  a.add({ level: 'warning', accountName: 'P0', code: 'dr.fmNoOpponent', params: {}, message: 'x' });
  a.add({ level: 'info', accountName: 'P0', code: 'dr.start', params: {}, message: 'x' });
  assert.equal(items.length, 0, 'no line per account');
  a.alertOnlyTest = true;
  a.add({ level: 'error', accountName: 'P1', message: 'injured', alertType: 'injured', alertOnly: true });
  assert.equal(items.length, 1, 'an alert-only entry opens the alert window ...');
  assert.equal(a.readDay(require('../src/main/services/activity.cjs').trDay()).length, 0, '... but is not archived');
  a.flushBatches();
  assert.equal(items[0].code, 'bt.failOnly');
  assert.equal(items[0].message, '6 failed · Reason: Socket timed out');
  assert.equal(items[0].taskName, 'PVP');
  fs.rmSync(dir, { recursive: true, force: true });
});
