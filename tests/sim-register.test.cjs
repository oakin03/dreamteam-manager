const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { GameSocket, noteSession } = require('../src/main/services/game-socket.cjs');

// a socket.io-like fake: records emits, connects on demand
function fakeIo(log) {
  return (url, options) => {
    const s = new EventEmitter();
    s.connected = false;
    s.emit = (ev, ...args) => { if (['connect', 'connect_error', 'disconnect'].includes(ev)) return EventEmitter.prototype.emit.call(s, ev, ...args); log.push({ path: options.path, ev, args }); return true; };
    s.close = () => {};
    s.off = s.removeListener;
    s.connectNow = () => { s.connected = true; EventEmitter.prototype.emit.call(s, 'connect'); };
    setImmediate(s.connectNow);
    log.sockets = [...(log.sockets || []), s];
    return s;
  };
}

test('signed-in sim / event sockets send register {userId} on connect and on every reconnect (2026-12-01 update)', async () => {
  const log = [];
  noteSession('session=x', 'U1');
  const gs = await GameSocket.open({ createSocket: fakeIo(log), path: '/simulation-socket/', cookie: 'session=x' });
  assert.deepEqual(log.filter(e => e.ev === 'register').map(e => e.args[0]), [{ userId: 'U1' }]);
  log.sockets[0].connectNow(); // reconnect
  assert.equal(log.filter(e => e.ev === 'register').length, 2);
  gs.close();
  await GameSocket.open({ createSocket: fakeIo(log), path: '/event-socket/', cookie: 'session=y', userId: 'U2' });
  assert.deepEqual(log.filter(e => e.ev === 'register').at(-1).args[0], { userId: 'U2' });
});

test('anonymous sockets and the main socket do not auto-register', async () => {
  const log = [];
  await GameSocket.open({ createSocket: fakeIo(log), path: '/simulation-socket/' });
  await GameSocket.open({ createSocket: fakeIo(log), path: '/socket/', cookie: 'session=x' });
  assert.equal(log.filter(e => e.ev === 'register').length, 0);
});
