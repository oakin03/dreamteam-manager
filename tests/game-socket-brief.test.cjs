const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { GameSocket } = require('../src/main/services/game-socket.cjs');

// A fake game: one registered socket per user; a newer register sends duplicateLogin to the older one.
function fakeGame() {
  const holder = new Map();
  const log = [];
  const createSocket = () => {
    const s = new EventEmitter();
    const local = EventEmitter.prototype.emit.bind(s);
    s.off = s.removeListener;
    s.connected = true;
    s.close = () => { s.closed = true; s.connected = false; };
    s.connect = () => {};
    s.emit = (event, payload) => {
      log.push(event);
      setImmediate(() => {
        if (s.closed) return;
        if (event === 'register') {
          const old = holder.get(payload.userId);
          if (old && old !== s && !old.closed) EventEmitter.prototype.emit.call(old, 'duplicateLogin', { message: 'Logged in elsewhere' });
          holder.set(payload.userId, s);
          local('registrationSuccess', { success: true });
        } else if (event === 'ping') local('pong', { ok: true });
      });
      return true;
    };
    setImmediate(() => local('connect'));
    return s;
  };
  return { createSocket, log };
}

test('a brief registration (Daily Reward claim) is waited for, not signed out; it never takes the account back', async t => {
  GameSocket._resetKicks();
  t.after(() => GameSocket._resetKicks());
  const kicks = [];
  GameSocket.onKick(k => kicks.push(k));
  t.after(() => GameSocket.onKick(null));
  const game = fakeGame();
  const brief = await GameSocket.open({ createSocket: game.createSocket });
  brief.noReclaim = true;
  await brief.register('u1', { owner: 'Daily Reward', brief: true });
  const market = await GameSocket.open({ createSocket: game.createSocket });
  let registered = false;
  const reg = market.register('u1', { owner: 'Market' }).then(() => { registered = true; });
  await new Promise(r => setTimeout(r, 30));
  assert.equal(registered, false, 'Market waits while the brief job holds the account');
  brief.close();
  await reg;
  assert.equal(kicks.length, 0, 'nobody was signed out');
  assert.equal(GameSocket.borrow('u1'), market);

  // a noReclaim connection that is signed out anyway does not sign in again
  const other = await GameSocket.open({ createSocket: game.createSocket });
  other.noReclaim = true;
  await other.register('u2', { owner: 'Daily routine', brief: true });
  // the game page signs the account in (not one of our services: no wait)
  EventEmitter.prototype.emit.call(other.socket, 'duplicateLogin', { message: 'Logged in elsewhere' });
  const registers = game.log.filter(e => e === 'register').length;
  await assert.rejects(other.call('ping', {}, 'pong'), e => e.code === 'KICKED');
  assert.equal(game.log.filter(e => e === 'register').length, registers, 'no register again');
});

test('a brief hold is waited for at most a few seconds; a stop ends the wait', async t => {
  GameSocket._resetKicks();
  t.after(() => GameSocket._resetKicks());
  const game = fakeGame();
  const brief = await GameSocket.open({ createSocket: game.createSocket });
  await brief.register('u3', { owner: 'Daily Reward', brief: true });
  const ctl = new AbortController();
  const later = await GameSocket.open({ createSocket: game.createSocket });
  const p = later.register('u3', { owner: 'Market', signal: ctl.signal });
  setTimeout(() => ctl.abort(), 10);
  await assert.rejects(p, /Aborted/);
  brief.close();
});

test('2026-12-28: a listing refused for equipped items takes the items off and is sent once more', async () => {
  const sent = [];
  let equipped = true;
  const createSocket = () => {
    const s = new EventEmitter();
    const local = EventEmitter.prototype.emit.bind(s);
    s.off = s.removeListener; s.connected = true; s.close = () => { s.connected = false; }; s.connect = () => {};
    s.emit = (event, p) => {
      sent.push(event);
      setImmediate(() => {
        if (event === 'equipment:unequipSelected') { equipped = false; local('equipment:unequipSelectedResult', { success: true, playerId: p.playerId }); }
        if (event === 'market:sellPlayer') local('market:sellResult', equipped ? { success: false, message: 'Player must unequip all items before selling.' } : { success: true });
      });
      return true;
    };
    setImmediate(() => local('connect'));
    return s;
  };
  const gs = await GameSocket.open({ createSocket });
  const r = await gs.call('market:sellPlayer', { userId: 'u', playerId: 'p', price: 10, paymentMode: 'TICKET' }, 'market:sellResult', { timeoutMs: 2000 });
  gs.close();
  assert.equal(r.success, true);
  assert.deepEqual(sent, ['market:sellPlayer', 'equipment:unequipSelected', 'market:sellPlayer']);
});
