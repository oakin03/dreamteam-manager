// Accounts added to a running run (user 2026-12-25): an auto feed closes itself when everything that
// came is done; new accounts and finished ones join, one still working is left alone.
const test = require('node:test');
const assert = require('node:assert');
const { Feed, eachStaggered } = require('../src/main/services/wide.cjs');
const { runBatch } = require('../src/main/services/daily-batch.cjs');

const tick = (ms = 5) => new Promise(r => setTimeout(r, ms));

test('auto feed: ends by itself, takes accounts while it runs, re-runs a finished one', async () => {
  const feed = new Feed(['a', 'b'], { auto: true });
  const seen = [];
  const gates = {};
  const run = eachStaggered(feed, id => { seen.push(id); return new Promise(r => { gates[id] = r; }); }, 10);
  await tick();
  assert.deepStrictEqual(seen, ['a', 'b']);
  const inits = [];
  // a is still working: left alone; c is new
  assert.deepStrictEqual(feed.add(['a', 'c'], id => inits.push(id)), { added: ['c'], busy: ['a'] });
  await tick();
  gates.a();
  await tick();
  // a is over: it can come again
  assert.deepStrictEqual(feed.add(['a'], id => inits.push(id)).added, ['a']);
  await tick();
  assert.deepStrictEqual(inits, ['c', 'a']);
  for (const id of ['a', 'b', 'c']) gates[id]?.();
  await tick();
  gates.a();
  await run;
  assert.strictEqual(feed.closed, true);
  assert.strictEqual(feed.add(['d'], () => {}), null);
  assert.deepStrictEqual(seen, ['a', 'b', 'c', 'a']);
});

test('auto feed with keep(): stays open while something will still come', async () => {
  let waiting = 1;
  const feed = new Feed(['a'], { auto: true, keep: () => waiting > 0 });
  const run = eachStaggered(feed, async () => {}, 10);
  await tick();
  assert.strictEqual(feed.closed, false);
  waiting = 0;
  feed.push(['b']);
  await run;
  assert.strictEqual(feed.closed, true);
});

// a fake system run like main.cjs dailyStepRunner: a feed that the batch closes
function fakeRunner(log, hold) {
  return step => {
    const feed = new Feed();
    const r = { promise: null };
    r.start = (ids, onDone) => { feed.push(ids); r.promise = eachStaggered(feed, async id => { log.push(`${step}:${id}`); await hold(step, id); onDone(id); }, 10); };
    r.add = ids => feed.push(ids);
    r.close = () => feed.close();
    return r;
  };
}

test('Toplu Başlat: accounts added while it runs go through their systems; a busy one is left alone', async () => {
  const log = [];
  const gates = {};
  const hold = (step, id) => (id === 'a' ? new Promise(r => { gates[`${step}:a`] = r; }) : tick(2));
  const over = [];
  const batch = runBatch({ steps: ['quiz', 'goup'], sets: { quiz: new Set(['a']), goup: new Set(['a']) }, makeRunner: fakeRunner(log, hold), onAccountOver: id => over.push(id) });
  const done = batch.start();
  await tick();
  assert.deepStrictEqual(batch.add({ quiz: ['a', 'b'], goup: ['b'] }), { added: ['b'], busy: ['a'] });
  await tick(20);
  gates['quiz:a']();
  await tick(20);
  // b is over (a still plays Go-up, so the batch goes on): it can be added again (only Go-up this time)
  assert.deepStrictEqual(batch.add({ goup: ['b'] }), { added: ['b'], busy: [] });
  await tick(20);
  gates['goup:a']();
  await done;
  assert.deepStrictEqual(log.filter(x => x.endsWith(':b')), ['quiz:b', 'goup:b', 'goup:b']);
  assert.deepStrictEqual(log.filter(x => x.endsWith(':a')), ['quiz:a', 'goup:a']);
  assert.deepStrictEqual(over.sort(), ['a', 'b', 'b']);
  assert.ok(batch.state.rows.every(r => r.status === 'done'));
  assert.strictEqual(batch.add({ quiz: ['c'] }), null);
});
