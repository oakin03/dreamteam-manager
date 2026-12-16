const { test } = require('node:test');
const assert = require('node:assert/strict');
const { OwnedSwap, PARK_PRICE } = require('../src/main/services/owned-swap.cjs');

// A small fake account (2026-11-21): roster players with slots, own market listings, and the
// game's refusals — taking back a player already in the roster, selling a temporary player. A
// player taken back from the market lands on the BENCH, so the starting five must be checked.
function fakeAccount({ squad, listings, temporary = [], scout = [], funds = 1000, refuse = [], capFull = false }) {
  const st = { squad: squad.map(p => ({ ...p })), my: listings.map(l => ({ status: 'LISTED', createdAt: '2026-11-21T08:00:00Z', ...l })), seq: 0, events: [], scout: scout.map(a => ({ ...a })), fired: [] };
  const benchNext = () => Math.max(0, ...st.squad.map(p => p.benchSlot || 0)) + 1;
  const gs = {
    async call(event, p) {
      st.events.push(event);
      if (event === 'equipment:getUserPlayerAndInventory') return { players: st.squad.map(x => ({ ...x })) };
      if (event === 'market:getMyPlayerListings') return { tickets: st.my.filter(t => t.status !== 'CANCELLED').map(t => ({ id: t.id, playerId: t.playerId, price: t.price, paymentMode: t.paymentMode || 'TICKET', status: t.status, createdAt: t.createdAt, signedSalary: 10, player: { id: t.playerId, name: t.name } })), total: st.my.length };
      if (event === 'getUserBasicInfo') return { funds, salaryCap: capFull ? 1000 : 100000, totalSalaryUsed: capFull ? 1000 : 0 };
      if (event === 'equipment:unequipSelected' || event === 'equipment:equipItem' || event === 'skills:unassignContainer' || event === 'skills:assignContainerToPlayer') return { success: true };
      if (event === 'market:sellPlayer') {
        if (temporary.includes(p.playerId)) return { success: false, message: 'Temporary players cannot be sold' };
        st.squad = st.squad.filter(x => x.playerId !== p.playerId);
        st.my.push({ id: 'my' + (++st.seq), playerId: p.playerId, price: p.price, paymentMode: p.paymentMode, status: 'LISTED', createdAt: '2026-11-21T09:00:00Z' });
        return { success: true };
      }
      if (event === 'market:cancelPlayerListing') {
        const t = st.my.find(x => x.id === p.ticketId);
        if (st.squad.some(x => x.playerId === t.playerId)) return { success: false, message: 'You already own this player.' };
        t.status = 'CANCELLED';
        st.squad.push({ playerId: t.playerId, slot: null, benchSlot: benchNext() });
        return { success: true, playerId: t.playerId };
      }
      return { success: true };
    },
    async ack(event, p) {
      st.events.push(event);
      if (event === 'getFreeAgent') return { freeAgents: st.scout };
      if (event === 'signFreeAgent') {
        if (refuse.includes(p.playerId)) return { success: false, message: 'refused' };
        const a = st.scout.find(x => x.id === p.playerId); a.isSigned = true;
        st.squad.push({ playerId: a.id, slot: null, benchSlot: benchNext() });
        return { success: true };
      }
      if (event === 'firePlayer') { st.squad = st.squad.filter(x => x.playerId !== p.playerId); st.fired.push(p.playerId); return { success: true }; }
      if (event === 'updatePlayerPositions') {
        for (const x of st.squad) { const s = p.starters.find(y => y.playerId === x.playerId); const b = p.bench.find(y => y.playerId === x.playerId); x.slot = s ? s.slot : null; x.benchSlot = b ? b.benchSlot : null; }
      }
      return { success: true };
    }
  };
  return { st, os: new OwnedSwap({ gs, userId: 'u1', gapMs: 0 }) };
}
const five = ids => ids.map((playerId, i) => ({ playerId, slot: ['PG', 'SG', 'SF', 'PF', 'C'][i], benchSlot: null }));

// user 2026-12-11: the room-maker is a Scout player the account can pay, fired again afterwards (it
// was one of its own market listings taken back)
test('owned swap: with 5 players the room-maker is the cheapest Scout player TK covers, not in the roster; a refused one → the next', async () => {
  const { st, os } = fakeAccount({
    squad: five(['deni', 'b', 'c', 'd', 'e']),
    listings: [{ id: 'L-deni', playerId: 'deni', name: 'Deni Avdija', price: 50 }, { id: 'L-free', playerId: 'free', name: 'Listed one', price: 30 }],
    scout: [{ id: 'rich', name: 'Too Dear', baseSalary: 5000 }, { id: 'b', name: 'In Roster', baseSalary: 5 }, { id: 'cheap1', name: 'Cheap One', baseSalary: 10 }, { id: 'cheap2', name: 'Cheap Two', baseSalary: 20 }],
    funds: 100, refuse: ['cheap1']
  });
  const prep = await os.prepare('deni', 'Deni Avdija', { excludeTickets: ['L-deni'] });
  assert.equal(prep.ok, true, prep.message);
  assert.equal(prep.record.filler.name, 'Cheap Two');
  assert.equal(st.my.find(t => t.id === 'L-free').status, 'LISTED', 'no market listing taken back');
});

test('owned swap: a temporary player in the roster is recognised (the game never sells it) and nothing is left changed', async () => {
  const { st, os } = fakeAccount({
    squad: [...five(['booker', 'b', 'c', 'd', 'e']), { playerId: 'f', slot: null, benchSlot: 1 }],
    listings: [{ id: 'L-booker', playerId: 'booker', name: 'Devin Booker', price: 40 }],
    temporary: ['booker']
  });
  const prep = await os.prepare('booker', 'Devin Booker');
  assert.equal(prep.ok, false);
  assert.equal(prep.reason, 'temporary');
  assert.ok(st.squad.some(p => p.playerId === 'booker' && p.slot === 'PG'), 'still a starter');
});

test('owned swap: after everything else (room-maker listed again too) the starting five are checked and put back on their positions', async () => {
  const { st, os } = fakeAccount({
    squad: five(['ace', 'b', 'c', 'd', 'e']),
    listings: [{ id: 'L-ace', playerId: 'ace', name: 'Ace', price: 50 }],
    scout: [{ id: 'free', name: 'Free Agent', baseSalary: 10 }]
  });
  const prep = await os.prepare('ace', 'Ace', { excludeTickets: ['L-ace'] });
  assert.equal(prep.ok, true, prep.message);
  // the blocked action: the listing comes back and goes out again at the new price
  const cancel = await os.cancel('L-ace'); assert.equal(cancel.success, true);
  await os.sell('ace', 77, 'APK');
  const back = await os.restore(prep.record);
  assert.equal(back.ok, true);
  assert.deepEqual(back.problems, []);
  // the original came back from the market onto the bench: the final check put it on PG again
  assert.equal(st.squad.find(p => p.playerId === 'ace').slot, 'PG');
  assert.ok(!st.squad.some(p => p.playerId === 'free'), 'the room-maker is gone again');
  assert.deepEqual(st.fired, ['free'], 'fired, not listed');
  assert.ok(st.squad.some(p => p.playerId === 'ace'), 'the original is back in the roster');
  // the lineup is set only after the room-maker was fired
  assert.ok(st.events.lastIndexOf('updatePlayerPositions') > st.events.lastIndexOf('firePlayer'), 'checked at the very end');
  assert.ok(!st.my.some(t => t.playerId === 'ace' && t.status === 'LISTED' && t.price === PARK_PRICE), 'no park left on the market');
});

test('owned swap: a full salary cap does not stop the room-maker (user 2026-12-16: the game lets an account go over the cap; the player is fired after)', async () => {
  const { st, os } = fakeAccount({
    squad: five(['deni', 'b', 'c', 'd', 'e']),
    listings: [{ id: 'L-deni', playerId: 'deni', name: 'Deni Avdija', price: 50 }],
    scout: [{ id: 'cheap1', name: 'Cheap One', baseSalary: 10 }],
    funds: 100, capFull: true
  });
  const prep = await os.prepare('deni', 'Deni Avdija');
  assert.equal(prep.ok, true, prep.message);
  assert.equal(prep.record.filler.playerId, 'cheap1');
  const back = await os.restore(prep.record);
  assert.equal(back.ok, true);
  assert.deepEqual(st.fired, ['cheap1']);
});

test('Market: a write job waits while Scout Avcısı signs on the account, and marks the account while it works (2026-12-16)', async () => {
  const { MarketService } = require('../src/main/services/market-service.cjs');
  let busy = true;
  setTimeout(() => { busy = false; }, 1500);
  const m = new MarketService({ store: { getAccounts: () => [{ id: 'a1', name: 'A1' }], getSettings: () => ({}) }, activity: { add() {} }, sessions: {}, onChanged() {}, createSocket: () => null, isBusy: () => busy, busyWaitMs: 10000 });
  let startedBusy = null, marked = null;
  await m._runJob('relist', ['a1'], async () => { startedBusy = busy; marked = m.usesAccount('a1'); return true; });
  assert.equal(startedBusy, false, 'it waited for the other service');
  assert.equal(marked, true);
  assert.equal(m.usesAccount('a1'), false, 'free again after the job');
});
