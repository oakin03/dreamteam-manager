const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CardFactoryService } = require('../src/main/services/card-factory-service.cjs');
const { ScoutHunter } = require('../src/main/services/scout-hunter.cjs');
const { FriendNetwork } = require('../src/main/services/friend-network.cjs');
const { createWorld, player } = require('./fake-trade-game.cjs');

// user 2026-12-06: Kart Fabrikası and Scout Avcısı on the same accounts at once (only the factory's
// target is never shared). Each must finish its own job and never touch the other's players.
const cheap = (id, price = 40) => player(id, price);
const wanted = (id, price = 300) => player(id, price);

function setup(users, { kicks = true, slowAuthMs = 0 } = {}) {
  const { world, createSocket } = createWorld(users);
  world.options.kicks = kicks;
  world.options.slowAuthMs = slowAuthMs;
  const ids = Object.keys(users);
  const accs = ids.map(id => ({ id, name: id, role: id === 'M' ? 'main' : 'side' }));
  let cf = null, sh = { watch: ['w1', 'w2'].map(id => ({ playerId: id, name: id, lv30: false, qty: null, bought: 0, enabled: true })), running: false, warnings: [] };
  const logs = [];
  const store = {
    getAccounts: () => accs,
    getAccountProfile: () => ({ mainAccountId: 'M', accounts: Object.fromEntries(ids.map(id => [id, { userId: id, level: 40 }])) }),
    getCardFactory: () => cf, saveCardFactory: v => { cf = JSON.parse(JSON.stringify(v)); },
    getScoutHunter: () => sh, saveScoutHunter: v => { sh = JSON.parse(JSON.stringify(v)); },
    getPlayersData: () => ({ players: [] })
  };
  const sessions = { get: async a => ({ userId: a.id, cookieHeader: 'c-' + a.id }) };
  const activity = { add: e => logs.push(e) };
  const factory = new CardFactoryService({ store, activity, sessions, createSocket, friendNet: new FriendNetwork({ store, sessions, createSocket, activity }), timing: { stepMs: 0, idleMs: 50, makeRetryMs: [20, 40], makeGapMs: 0 } });
  const listed = [];
  const hunter = new ScoutHunter({ store, activity, sessions, createSocket, friendNet: new FriendNetwork({ store, sessions, createSocket, activity }), priceOf: () => ({ price: 999, currency: 'TIX' }), recordListed: e => listed.push(e), tickMs: 40 });
  return { world, factory, hunter, logs, listed, sh: () => sh };
}

for (const [kicks, slowAuthMs] of [[false, 0], [true, 0], [true, 60]]) {
  test(`Kart Fabrikası + Scout Avcısı on shared side accounts${kicks ? ' (the game signs older registrations out)' : ''}${slowAuthMs ? ' (slow game: the registrations overlap)' : ''}: both finish, neither touches the other's players`, async () => {
    const { world, factory, hunter, logs } = setup({
      T: { funds: 100000, lists: [[]] },
      M: { funds: 100000, lists: [[]] },
      A: { funds: 5000, lists: [[cheap('a1'), cheap('a2'), wanted('w1'), cheap('a3')]] },
      B: { funds: 5000, lists: [[wanted('w2'), cheap('b1'), cheap('b2')]] }
    }, { kicks, slowAuthMs });
    hunter.start({ workRoles: ['side'], listerRoles: ['side'] });
    await factory.start({ targetId: 'T', sideIds: ['A', 'B'], maxPrice: 70, goal: 5, parallel: 3 });
    await factory.done;
    // let the hunter finish what it found
    for (let i = 0; i < 300 && !(world.users.A.listed.length && world.users.B.listed.length); i++) await new Promise(r => setTimeout(r, 30));
    hunter.stop({ remember: false });
    if (process.env.DBG) console.log('kicked', (world.kicked || []).join(','), 'order', world.calls.filter(c => ['signFreeAgent', 'market:sellPlayer', 'starcard:makeStarCards'].includes(c.event)).map(c => c.event.slice(0, 6) + ':' + (c.payload.playerId || (c.payload.playerIds || []).join('+'))).join(' '));
    const snap = factory.snapshot();
    assert.equal(snap.run.status, 'done', JSON.stringify(snap.run.error) + ' ' + logs.filter(l => l.level !== 'success' && l.level !== 'info').map(l => l.code + ':' + l.message).slice(0, 8).join(' | '));
    assert.equal(snap.made, 5);
    const made = world.users.T.made;
    assert.ok(!made.includes('w1') && !made.includes('w2'), 'the hunter\'s players never became factory cards: ' + made);
    assert.deepEqual([...made].sort(), ['a1', 'a2', 'a3', 'b1', 'b2']);
    const listedIds = [...world.users.A.listed, ...world.users.B.listed].map(x => x.id);
    assert.ok(listedIds.includes('w1') && listedIds.includes('w2'), 'the hunter signed and listed its players: ' + listedIds + ' // ' + logs.filter(l => !/^cf\./.test(l.code)).map(l => (l.code || '-') + ':' + l.message).slice(0, 12).join(' | ') + ' // ' + [...new Set(world.calls.filter(c => c.payload?.userId === 'A').map(c => c.event))].join(','));
    assert.ok(!listedIds.some(id => /^[ab]\d$/.test(id)), 'no factory player was listed');
    assert.ok(!logs.some(l => l.level === 'error'), logs.filter(l => l.level === 'error').map(l => l.message).join(' | '));
  });
}
