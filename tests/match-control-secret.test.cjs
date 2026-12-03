const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { MatchControl, Controller, MODE_OF_TYPE, MODES } = require('../src/main/services/match-control.cjs');

test('Rotation covers Secret Arena (game type SECRET_ARENA) and it is on by default', () => {
  assert.equal(MODE_OF_TYPE.SECRET_ARENA, 'secret');
  assert.ok(MODES.includes('secret'));
});

// getUserActiveMatch answers a SECRET_ARENA match for every account: one our service started and
// one the user started by hand look the same to rotation.
test('Rotation takes over a running Secret Arena match (hand-started too); the per-mode switch turns it off', async () => {
  const createSocket = () => {
    const s = new EventEmitter();
    s.connected = true; s.off = s.removeListener; s.close = () => { s.connected = false; };
    s.timeout = () => ({ emit: (event, p, cb) => setImmediate(() => cb(null, event === 'getUserActiveMatch'
      ? { success: true, match: { match_id: `secret-arena-3-NORMAL-${p.userId}`, type: 'SECRET_ARENA', status: 'started', Server: 1 } }
      : { success: false })) });
    setImmediate(() => s.emit('connect'));
    return s;
  };
  let settings = {};
  const logs = [];
  const mc = new MatchControl({
    store: { getAccounts: () => [{ id: 'a1', name: 'Pipelne1' }, { id: 'a2', name: 'Pipelne2' }], getAccountProfile: () => ({ accounts: { a1: { userId: 'u1' }, a2: { userId: 'u2' } } }), getSettings: () => settings, saveSettings: v => { settings = v; } },
    activity: { add: e => logs.push(e) }, sessions: {}, createSocket
  });
  const attach = Controller.prototype.attach;
  Controller.prototype.attach = async function () {};
  try {
    await mc.scan();
    assert.deepEqual([...mc.controllers.values()].map(c => [c.accountId, c.mode]).sort(), [['a1', 'secret'], ['a2', 'secret']]);
    assert.ok(!logs.some(l => l.code === 'rt.unknownType'), 'no "not covered" line any more');
    assert.equal(mc.snapshot().modes.secret, true);
    for (const c of mc.controllers.values()) c.end = function () { this.ended = true; mc._drop(this.accountId, this); };
    mc.setMode('secret', false);
    assert.equal(mc.controllers.size, 0);
    assert.equal(mc.modes().secret, false);
  } finally { Controller.prototype.attach = attach; mc.stop(); }
});
