const { test } = require('node:test');
const assert = require('node:assert/strict');
const { TradeGameAccount } = require('../src/main/services/trade-game-client.cjs');
const { GuildTaskService, parkCandidates } = require('../src/main/services/guild-tasks.cjs');

// Office → Lonca → Görevler (user 2026-12-31): Sign Free Agent on the chosen alliance accounts.
const slots = ['PG', 'SG', 'SF', 'PF', 'C'];
function fakeGame({ squad, funds = 500, scout = [], friends = [], task = { completed: false } }) {
  const st = { squad: squad.map(p => ({ ...p })), my: [], seq: 0, events: [], fired: [], signed: [], sold: [], task: { ...task } };
  const benchNext = () => Math.max(0, ...st.squad.map(p => p.benchSlot || 0)) + 1;
  const sign = a => { a.isSigned = true; st.squad.push({ playerId: a.id, slot: null, benchSlot: benchNext(), signedSalary: a.baseSalary }); st.signed.push(a.id); st.task.completed = true; return { success: true, revealedPlayer: { id: a.id, name: a.name } }; };
  const gs = {
    async call(event, p) {
      st.events.push(event);
      if (event === 'equipment:getUserPlayerAndInventory') return { players: st.squad.map(x => ({ ...x })) };
      if (event === 'market:getMyPlayerListings') return { tickets: st.my.filter(t => t.status === 'LISTED').map(t => ({ id: t.id, playerId: t.playerId, price: t.price, paymentMode: 'TICKET', status: 'LISTED', createdAt: '2026-12-31T08:00:00Z', signedSalary: 10, player: { id: t.playerId, name: t.playerId } })), total: st.my.length };
      if (event === 'market:sellPlayer') {
        st.squad = st.squad.filter(x => x.playerId !== p.playerId);
        st.sold.push([p.playerId, p.price]);
        st.my.push({ id: 'T' + (++st.seq), playerId: p.playerId, price: p.price, status: 'LISTED' });
        return { success: true };
      }
      if (event === 'market:cancelPlayerListing') {
        const t = st.my.find(x => x.id === p.ticketId); t.status = 'CANCELLED';
        st.squad.push({ playerId: t.playerId, slot: null, benchSlot: benchNext() });
        return { success: true };
      }
      return { success: true };
    },
    async ack(event, p) {
      st.events.push(event);
      if (event === 'getDailyTasks') return { tasks: [{ taskId: 't1', progress: st.task.completed ? 1 : 0, completed: st.task.completed, isClaimed: false, task: { key: 'sign_free_agent', taskType: 'ALLIANCE', required: 1 } }] };
      if (event === 'getFreeAgent') return { freeAgents: scout };
      if (event === 'signFreeAgent') return sign(scout.find(a => a.id === p.playerId));
      if (event === 'getFriendsBootstrap') return { success: true, friends: friends.map(f => ({ id: f.userId })) };
      if (event === 'getFriendFreeAgents') { const f = friends.find(x => x.userId === p.friendId); return { success: true, freeAgents: f.board, refreshesIn: f.refreshesIn }; }
      if (event === 'signFriendFreeAgent') { const f = friends.find(x => x.userId === p.friendId); return sign(f.board.find(a => a.id === p.playerId)); }
      if (event === 'firePlayer') { st.squad = st.squad.filter(x => x.playerId !== p.playerId); st.fired.push(p.playerId); return { success: true }; }
      return { success: true };
    }
  };
  return { st, gs, funds };
}

function service(games, { tasks = {} } = {}) {
  const accounts = Object.keys(games).map(id => ({ id, name: id }));
  TradeGameAccount.open = async ({ account }) => { const g = games[account.id]; return { conn: g.gs, userId: 'u-' + account.id, funds: async () => g.funds, close() {} }; };
  const logs = [];
  const s = new GuildTaskService({
    store: { getAccounts: () => accounts, getAccountProfile: () => ({ accounts: {} }) },
    activity: { add: e => logs.push(e) }, sessions: {}, members: () => new Set(Object.keys(games))
  });
  s.tasks = tasks;
  s.readTasks = async () => s.snapshot();
  return { s, logs };
}
const full = () => [...slots.map((sl, i) => ({ playerId: 's' + i, slot: sl, benchSlot: null, signedSalary: 50 })),
  { playerId: 'one', slot: null, benchSlot: 1, signedSalary: 1 },
  { playerId: 'dressed', slot: null, benchSlot: 2, signedSalary: 20, jerseyInventoryId: 'j1', skillContainerId: 'k1' },
  { playerId: 'b3', slot: null, benchSlot: 3, signedSalary: 40 },
  { playerId: 'b4', slot: null, benchSlot: 4, signedSalary: 30 },
  { playerId: 'b5', slot: null, benchSlot: 5, signedSalary: 60 },
  { playerId: 'b6', slot: null, benchSlot: 6, signedSalary: 70 }];

test('guild tasks: never parks a salary-1 player; fewest items first, then the lowest salary', () => {
  assert.deepEqual(parkCandidates(full()).map(p => p.playerId), ['b4', 'b3', 'b5', 'b6', 'dressed']);
});

test('guild tasks: full roster — a bench player parked at 999,999 TIX, the cheapest Scout player the TK covers signed and fired, the parked one back', async () => {
  const g = fakeGame({ squad: full(), funds: 300, scout: [{ id: 'dear', name: 'Dear', baseSalary: 900 }, { id: 'cheap', name: 'Cheap', baseSalary: 120 }, { id: 'cheaper', name: 'Cheaper', baseSalary: 80 }] });
  const { s, logs } = service({ A: g });
  s.start(['A']);
  await s.done;
  assert.deepEqual(g.st.sold, [['b4', 999999]]);
  assert.deepEqual(g.st.signed, ['cheaper']);
  assert.deepEqual(g.st.fired, ['cheaper']);
  assert.ok(g.st.squad.some(p => p.playerId === 'b4'), 'the parked player is back');
  assert.equal(g.st.squad.length, 11);
  assert.equal(s.run.rows.A.state, 'done');
  assert.equal(s.lastReport.ok, 1);
  assert.ok(logs.some(l => l.code === 'gt.finished'));
});

test('guild tasks: under 50 TK the account fails and nothing is touched', async () => {
  const g = fakeGame({ squad: full(), funds: 40, scout: [{ id: 'x', name: 'X', baseSalary: 30 }] });
  const { s, logs } = service({ A: g });
  s.start(['A']);
  await s.done;
  assert.equal(s.run.rows.A.state, 'failed');
  assert.match(s.run.rows.A.message, /50 TK/);
  assert.deepEqual(g.st.sold, []);
  assert.deepEqual(g.st.signed, []);
  assert.ok(logs.some(l => l.code === 'gt.failed' && l.level === 'error'));
});

test('guild tasks: nothing on its own Scout → a friend\'s board in its signing window; roster with room parks nobody', async () => {
  const squad = full().slice(0, 8);
  const g = fakeGame({ squad, funds: 200, scout: [{ id: 'dear', name: 'Dear', baseSalary: 900 }], friends: [
    { userId: 'f1', refreshesIn: 1500, board: [{ id: 'later', name: 'Later', baseSalary: 60 }] },
    { userId: 'f2', refreshesIn: 300, board: [{ id: 'now', name: 'Now', baseSalary: 100 }] }
  ] });
  const { s } = service({ A: g });
  s.start(['A']);
  await s.done;
  assert.ok(g.st.events.includes('signFriendFreeAgent'));
  assert.deepEqual(g.st.signed, ['now']);
  assert.deepEqual(g.st.fired, ['now']);
  assert.deepEqual(g.st.sold, []);
});

test('guild tasks: only accounts in an alliance with the task still open start', () => {
  const games = { A: fakeGame({ squad: full() }), B: fakeGame({ squad: full() }), C: fakeGame({ squad: full() }) };
  const { s } = service(games, { tasks: { B: { inAlliance: true, completed: true }, C: { inAlliance: false } } });
  s.members = () => new Set(['A', 'B']);
  s.start(['A', 'B', 'C']);
  assert.deepEqual(s.run.accountIds, ['A']);
  s.stop();
  assert.throws(() => service({ C: games.C }, { tasks: { C: { inAlliance: false } } }).s.start(['C']), /alliance/);
});
