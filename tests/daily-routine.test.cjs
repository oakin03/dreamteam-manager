const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { DailyRoutineService } = require('../src/main/services/daily-routine-service.cjs');
const { TaskEngine } = require('../src/main/services/task-engine.cjs');

const USER = 'u1';
const NOW = Date.parse('2026-10-21T17:00:00Z'); // 20:00 TR, after the 19:10 reset

// Fake game: /socket/ (events + acks), /simulation-socket/ (acks) and the 600-day HTTP API.
function fakeGame(opts = {}) {
  const calls = [];
  const state = {
    signInClaimed: Boolean(opts.signInClaimed), streak: opts.streak !== false, signed600: Boolean(opts.signed600), tasksStarted: Boolean(opts.tasksStarted),
    fmDone: Boolean(opts.fmDone), matches: opts.matches ? opts.matches.map(m => ({ ...m })) : [],
    active: null, pending: null, hidden: 0, claimed: new Set(opts.claimed || []), claimCooldownOnce: Boolean(opts.claimCooldownOnce), activeLeft: 0, pendingPolls: 0, otherMatch: opts.otherMatch || 0,
    mails: (opts.mails || []).map(m => ({ ...m })),
    registered: false, donations: [], silentClaims: opts.silentClaims || 0,
    afterDone: 0, gmDone: opts.gmDone ?? true, parties: (opts.parties || []).map(p => ({ ...p, members: p.members.map(m => ({ ...m })) })), myParty: null, gmPolls: 0
  };
  const tasks = () => [
    { taskId: 't-pk', task: { key: 'win_1_match' }, completed: Boolean(opts.pkDone), isClaimed: state.claimed.has('t-pk') },
    { taskId: 't-fm', task: { key: 'friendly_match' }, completed: state.fmDone, isClaimed: state.claimed.has('t-fm') },
    { taskId: 't-gm', task: { key: 'group_match' }, completed: state.gmDone, isClaimed: true },
    // an account in an alliance has ALLIANCE tasks: only those donate (2026-12-03)
    ...(opts.alliance ? [{ taskId: 't-al', task: { key: 'alliance_donate', taskType: 'ALLIANCE' }, completed: false, isClaimed: false }] : [])
  ];
  // Group Match parties: the leader finds the match when the party is full and ready; the
  // match is found after a few polls and the task completes after a few more
  const partyOf = id => state.parties.find(p => p.party_id === id);
  const mine = () => state.parties.find(p => p.members.some(m => m.userId === USER)) || null;
  const sim = (event, p) => {
    const payload = p;
    if (event === 'getUserActiveMatch') {
      // like the game: our waiting match that got an opponent shows here as started
      if (state.pending && opts.opponentAfter != null && ++state.pendingPolls > opts.opponentAfter) {
        state.active = { ...state.pending, status: 'started', opponentName: 'Rival' }; state.pending = null; state.activeLeft = 2;
      }
      if (state.otherMatch > 0) { state.otherMatch--; return { success: true, match: { match_id: 'match-1', type: 'QP' } }; }
      // Like the game: a joined match can take a few polls to show up.
      if (state.active && state.hidden > 0) { state.hidden--; return { success: true, match: null }; }
      if (state.active && --state.activeLeft < 0) { state.active = null; state.fmDone = true; }
      return { success: true, match: state.active };
    }
    if (event === 'requestMatchList') {
      if (state.pending && opts.opponentAfter != null && ++state.pendingPolls > opts.opponentAfter) {
        state.active = { ...state.pending, status: 'started', opponentName: 'Rival' }; state.pending = null; state.activeLeft = 2;
      }
      return { success: true, myActive: state.hidden > 0 ? null : state.active, myPending: state.pending, matches: state.matches };
    }
    if (event === 'joinFM') {
      const m = state.matches.find(x => x.match_id === p.matchId);
      if (opts.joinFails?.includes(p.matchId)) return { success: false, error: 'Match is full' };
      state.active = { ...m, status: 'started' }; state.activeLeft = 2; state.hidden = opts.hiddenPolls || 0;
      return { success: true, matchId: p.matchId };
    }
    if (event === 'createFM') { state.pending = { match_id: 'fm-own', host: USER, status: 'waiting', type: 'FM' }; return { success: true, matchId: 'fm-own' }; }
    if (event === 'cancelMatch') { state.pending = null; return { success: true }; }
    if (event === 'requestPartyList') return { success: true, parties: state.parties };
    if (event === 'getMyParty') {
      const p = mine();
      if (p && p.status === 'open' && p.members.length >= 3 && p.members.every(m => m.ready) && p.leader !== USER && opts.otherLeaderFinds) p.status = 'searching';
      if (p && p.status === 'searching' && ++state.gmPolls > 2) p.status = 'matched';
      else if (p && p.status === 'matched' && ++state.gmPolls > 4) {
        state.gmDone = true;
        if (++state.afterDone > (opts.matchedAfterDone || 0)) { p.status = 'open'; p.members.forEach(m => { m.ready = m.userId === p.leader; }); }
      }
      return { success: true, party: p };
    }
    if (event === 'kickPartyMember') { const p = mine(); p.members = p.members.filter(m => m.userId !== payload.targetId); (state.kicked ||= []).push(payload.targetId); return { success: true, party: p }; }
    if (event === 'joinParty') {
      const p = partyOf(payload.partyId);
      if (opts.overCap) return { success: false, error: 'Trophy6 is over the salary cap. Total: 9000, Cap: 8000' };
      if (opts.partyJoinFails?.includes(p.party_id)) return { success: false, error: 'Party is full' };
      p.members.push({ userId: USER, teamName: 'Trophy6', ready: false });
      if (opts.fillOnJoin) while (p.members.length < 3) p.members.push({ userId: 'x' + p.members.length, ready: true });
      return { success: true, party: p };
    }
    if (event === 'createParty') { const p = { party_id: 'party-own', mode: 'GROUP', leader: USER, leaderName: 'Trophy6', members: [{ userId: USER, ready: true }], status: 'open', hasPassword: false, maxMembers: 3 }; state.parties.push(p); return { success: true, party: p }; }
    if (event === 'setPartyReady') { const p = mine(); p.members.find(m => m.userId === USER).ready = payload.ready; return { success: true, party: p }; }
    if (event === 'findPartyMatch') { const p = mine(); p.status = 'searching'; return { success: true, party: p }; }
    if (event === 'cancelPartySearch') { const p = mine(); p.status = 'open'; return { success: true }; }
    if (event === 'leaveParty') { const p = mine(); if (p?.status === 'matched') return { success: false, error: 'Nobody can leave while the games are being played' }; if (p) p.members = p.members.filter(m => m.userId !== USER); (state.left ||= []).push(p?.party_id); return { success: true, party: null }; }
    return { success: false, error: 'unknown' };
  };
  const main = (event, p, reply) => {
    if (event === 'register') { state.registered = true; return reply('registrationSuccess', {}); }
    if (event === 'getUserBasicInfo') return reply('userBasicInfo', { success: true, funds: opts.funds ?? 1000 });
    // a new account has no streak until startDailySignIn
    if (event === 'getSignInStatus') return state.streak ? reply('dailySignIn:data', { hasClaimedToday: state.signInClaimed, currentDay: 22 }) : reply('signInStatus', { started: false });
    if (event === 'startDailySignIn') { state.streak = true; return reply('dailySignIn:data', { started: true, hasClaimedToday: false, currentDay: 1 }); }
    if (event === 'claimSignInReward') {
      // the game does not answer (busy at 19:12 TR); `claimLostAfter`: it did the claim, the answer is lost
      if (state.silentClaims > 0) { state.silentClaims--; if (opts.claimLostAfter) state.signInClaimed = true; return; }
      if (state.signInClaimed) return reply('dailySignIn:error', 'Already signed in today.');
      state.signInClaimed = true; return reply('dailySignIn:claimed', { currentDay: 22 });
    }
  };
  const mainAck = (event, p) => {
    // alliance events read the account from a registered socket
    if (event.startsWith('alliance:') && !state.registered) return { success: false, error: 'Authentication required' };
    if (event === 'alliance:getInfo') return opts.alliance ? { success: true, data: { name: opts.alliance } } : { success: false, error: 'You are not in an alliance' };
    if (event === 'alliance:donate') {
      if (opts.newMember) return { success: false, error: 'New members must wait 1 day before donating' };
      state.donations.push(p.amount); return { success: true, message: 'Donation successful!' };
    }
    if (event === 'getUserMails') return { success: true, mails: state.mails };
    if (event === 'claimMailItems') { const m = state.mails.find(x => x.id === p.mailId); if (m) m.isClaimed = true; return { success: !!m, message: 'Claimed' }; }
    if (event === 'getDailyTasks') return state.tasksStarted ? { tasks: tasks() } : { needsStart: true };
    if (event === 'startDailyTasks') { state.tasksStarted = true; return { tasks: tasks(), success: true }; }
    if (event === 'claimAllDailyTaskRewards' || event === 'claimDailyTaskReward') {
      if (state.claimCooldownOnce) { state.claimCooldownOnce = false; return { success: false, error: 'Please wait 1 seconds before trying again.', retryAfter: 0 }; }
      const ready = tasks().filter(t => t.completed && !t.isClaimed);
      if (event === 'claimDailyTaskReward') {
        const t = ready.find(x => x.taskId === p.taskId);
        if (!t) return { success: false, error: 'Task not found or not eligible for claiming' };
        state.claimed.add(t.taskId);
        return { success: true, taskId: t.taskId, rewards: [{ type: 'XP', amount: 250 }, { type: 'ITEM', amount: 5, item: { name: 'Rare Fabric' } }] };
      }
      if (!ready.length) return { success: false, error: 'No completed tasks to claim' };
      for (const t of ready) state.claimed.add(t.taskId);
      return { success: true, claimedCount: ready.length, rewards: { xp: 250 * ready.length, items: [{ itemName: 'Rare Fabric', amount: 5 * ready.length }] } };
    }
  };
  const createSocket = (_url, options) => {
    const s = new EventEmitter();
    s.off = s.removeListener;
    s.close = () => { s.closed = true; };
    const emitLocal = EventEmitter.prototype.emit.bind(s);
    const path = options.path;
    s.emit = (event, payload) => {
      calls.push({ path, event, payload });
      main(event, payload, (name, data) => setTimeout(() => !s.closed && emitLocal(name, data), 1));
      return true;
    };
    s.timeout = () => ({
      emit: (event, payload, cb) => {
        calls.push({ path, event, payload });
        const data = path === '/simulation-socket/' ? sim(event, payload) : mainAck(event, payload);
        setTimeout(() => cb(null, data), 1);
      }
    });
    setTimeout(() => emitLocal('connect'), 1);
    return s;
  };
  const fetchImpl = async (url, init) => {
    calls.push({ path: 'http', event: url.split('/').pop(), payload: JSON.parse(init.body) });
    if (state.signed600) return { status: 400, json: async () => ({ success: false, error: 'Already signed in today' }) };
    state.signed600 = true;
    return { status: 200, json: async () => ({ success: true, data: { progress: { currentDay: 22 } } }) };
  };
  return { createSocket, fetchImpl, calls, state };
}

function routine(game, { selected = ['a1'], timing = {} } = {}) {
  const logs = [];
  const mem = { settings: { dailyRoutineAccountIds: selected }, daily: { version: 1, accounts: {} } };
  const store = {
    getSettings: () => mem.settings, getAccounts: () => [{ id: 'a1', name: 'Trophy6' }],
    getAccountProfile: () => ({ accounts: { a1: { userId: USER }, a2: { userId: 'our2' } } }),
    getDailyRoutine: () => mem.daily, saveDailyRoutine: v => { mem.daily = v; }
  };
  const s = new DailyRoutineService({
    store, activity: { add: e => logs.push(e) }, onChanged() {},
    sessions: { get: async () => ({ userId: USER, cookieHeader: 'session=x' }), invalidate() {} },
    createSocket: game.createSocket, fetchImpl: game.fetchImpl, now: () => NOW,
    timing: { pollMs: 2, appearMs: 1e9, busyRetryMs: 2, busyWaitMs: 1e9, opponentWaitMs: 1e9, matchWaitMs: 1e9, totalMs: 1e9, ...timing }
  });
  return { s, logs, mem };
}
const account = { id: 'a1', name: 'Trophy6' };
const codes = logs => logs.map(l => l.code);
const fm = (id, extra = {}) => ({ match_id: id, host: `h-${id}`, hostName: `Host ${id}`, opponent: null, status: 'waiting', type: 'FM', hasPassword: false, ...extra });

test('fresh day: claims, signs in, starts tasks, joins an open match and waits for its end', async () => {
  const game = fakeGame({ matches: [fm('fm-locked', { hasPassword: true }), fm('fm-full'), fm('fm-open'), fm('fm-started', { status: 'started', opponent: 'x' })], joinFails: ['fm-full'] });
  const { s, logs, mem } = routine(game);
  const results = await s.runIfDue(account);
  assert.deepEqual(results, { signIn: 'claimed', signIn600: 'signed', tasks: 'started', donate: 'noAlliance', friendly: 'played', group: 'already' });
  const joins = game.calls.filter(c => c.event === 'joinFM').map(c => c.payload.matchId);
  // joined in a random order now (2026-11-24: hundreds of accounts all went for the first match)
  assert.ok(joins.every(id => ['fm-full', 'fm-open'].includes(id)) && joins[joins.length - 1] === 'fm-open', 'never tries the passworded or started match');
  assert.ok(!game.calls.some(c => c.event === 'createFM'));
  assert.equal(game.calls.filter(c => /^alliance:/.test(c.event)).length, 0, 'no alliance task: the alliance is not even asked');
  // 2026-12-28: a task reward is claimed on a registered socket (the routine's own one, briefly)
  assert.equal(game.calls.filter(c => c.event === 'register').length, 1, 'registered once, for the claim');
  assert.deepEqual(codes(logs).filter(c => !['dr.fmJoinFailed', 'dr.fmRaced'].includes(c)), ['dr.start', 'dr.signIn', 'dr.signIn600', 'dr.tasksStarted', 'dr.fmJoined', 'dr.fmDone', 'dr.rewardsClaimed', 'dr.done']);
  assert.deepEqual(game.calls.filter(c => /TaskReward/.test(c.event)).map(c => [c.event, c.payload.taskId]), [['claimDailyTaskReward', 't-fm']], 'one task ready → Obtain');
  assert.deepEqual(s.snapshot().accounts.a1.rewards, { count: 1, xp: 250, at: new Date(NOW).toISOString() });
  assert.equal(mem.daily.accounts.a1.cycle, '2026-10-21T16:10:00.000Z');
  assert.equal(s.snapshot().accounts.a1.status, 'done');
  // Done for this cycle: the next Auto Play start goes straight on.
  game.calls.length = 0;
  assert.equal(await s.runIfDue(account), null);
  assert.equal(game.calls.length, 0);
});

test('only passworded matches: creates one, waits for an opponent, plays it', async () => {
  const game = fakeGame({ matches: [fm('fm-locked', { hasPassword: true })], opponentAfter: 2 });
  const { s, logs } = routine(game);
  const results = await s.runIfDue(account);
  assert.equal(results.friendly, 'played');
  assert.deepEqual(game.calls.filter(c => c.event === 'createFM').map(c => c.payload), [{ userId: USER, password: '' }]);
  assert.ok(codes(logs).includes('dr.fmCreated'));
  assert.equal(logs.find(l => l.code === 'dr.fmCreated').params.locked, 1);
});

test('everything already done today: no writes, still marked done', async () => {
  const game = fakeGame({ signInClaimed: true, signed600: true, tasksStarted: true, fmDone: true });
  const { s, logs } = routine(game);
  assert.deepEqual(await s.runIfDue(account), { signIn: 'already', signIn600: 'already', tasks: 'already', donate: 'noAlliance', friendly: 'already', group: 'already' });
  assert.ok(!game.calls.some(c => ['claimSignInReward', 'startDailyTasks', 'joinFM', 'createFM'].includes(c.event)));
  assert.equal(codes(logs).at(-1), 'dr.done');
});

test('new account: starts the Daily Signin streak, then claims day 1', async () => {
  const game = fakeGame({ streak: false, signed600: true, tasksStarted: true, fmDone: true });
  const { s, logs } = routine(game);
  const r = await s.runIfDue(account);
  assert.equal(r.signIn, 'claimed');
  assert.deepEqual(game.calls.filter(c => /SignIn/.test(c.event)).map(c => c.event), ['getSignInStatus', 'startDailySignIn', 'claimSignInReward']);
  assert.ok(codes(logs).includes('dr.signInStarted'));
});

test('alliance donation: 100 TK once a game day, only in an alliance and with the TK', async () => {
  const game = fakeGame({ alliance: 'Dream Club', signInClaimed: true, signed600: true, tasksStarted: true, fmDone: true });
  const { s, logs, mem } = routine(game);
  assert.equal((await s.runIfDue(account)).donate, 'donated');
  assert.deepEqual(game.state.donations, [100]);
  assert.equal(logs.find(l => l.code === 'dr.donated').params.alliance, 'Dream Club');
  // a routine run again the same game day does not give again
  mem.daily.accounts.a1.cycle = null;
  assert.equal((await s.runIfDue(account)).donate, 'already');
  assert.deepEqual(game.state.donations, [100]);

  const poor = fakeGame({ alliance: 'Dream Club', funds: 99, signInClaimed: true, signed600: true, tasksStarted: true, fmDone: true });
  const r2 = routine(poor);
  assert.equal((await r2.s.runIfDue(account)).donate, 'noFunds');
  assert.deepEqual(poor.state.donations, []);
  assert.equal(r2.s.snapshot().accounts.a1.status, 'done', 'not enough TK is not a failure');

  const fresh = fakeGame({ alliance: 'Dream Club', newMember: true, signInClaimed: true, signed600: true, tasksStarted: true, fmDone: true });
  const r3 = routine(fresh);
  assert.equal((await r3.s.runIfDue(account)).donate, 'newMember');
  assert.equal(r3.s.snapshot().accounts.a1.status, 'done');
});

test('accounts that are not selected are skipped', async () => {
  const game = fakeGame();
  const { s } = routine(game, { selected: [] });
  assert.equal(await s.runIfDue(account), null);
  assert.equal(game.calls.length, 0);
});

test('a Quick Play match still running is waited out first', async () => {
  const game = fakeGame({ matches: [fm('fm-open')], otherMatch: 3 });
  const { s } = routine(game);
  assert.equal((await s.runIfDue(account)).friendly, 'played');
  const join = game.calls.findIndex(c => c.event === 'joinFM');
  assert.equal(game.calls.slice(0, join).filter(c => c.event === 'getUserActiveMatch').length, 4, '3 busy answers, then free');
});

test('nobody joins in time: our match is cancelled, the routine is left for the next start', async () => {
  const game = fakeGame({ tasksStarted: true, signInClaimed: true, signed600: true });
  let t = NOW;
  const { s, logs, mem } = routine(game, { timing: { opponentWaitMs: 5, totalMs: 12 } });
  s.now = () => (t += 1);
  const results = await s.runIfDue(account);
  assert.equal(results.friendly, 'failed');
  assert.ok(game.calls.some(c => c.event === 'cancelMatch' && c.payload.matchId === 'fm-own'));
  assert.ok(codes(logs).includes('dr.partial'));
  assert.equal(mem.daily.accounts.a1.cycle, undefined);
  assert.equal(game.state.pending, null, 'no open match left behind');
});

test('stopping Auto Play while waiting for an opponent cancels our match', async () => {
  const game = fakeGame({ tasksStarted: true, signInClaimed: true, signed600: true });
  const { s, mem } = routine(game, { timing: { pollMs: 20 } });
  const controller = new AbortController();
  const run = s.runIfDue(account, { signal: controller.signal });
  while (!game.state.pending) await new Promise(r => setTimeout(r, 5));
  controller.abort();
  await assert.rejects(run, { name: 'AbortError' });
  assert.ok(game.calls.some(c => c.event === 'cancelMatch'));
  assert.equal(mem.daily.accounts.a1?.cycle, undefined, 'not marked done');
});

test('TaskEngine runs the routine before the task loop and still runs the loop when it fails', async () => {
  const order = [];
  const plugin = { prepare: async () => ({ mode: 'socket' }), run: async () => { order.push('run'); } };
  const store = { getAccounts: () => [{ id: 'a1', name: 'Trophy6' }] };
  const make = beforeRun => new TaskEngine({
    store, credentials: {}, browserService: {}, activity: { add() {} }, onChanged() {},
    registry: { load: () => ({ plugin, manifest: { id: 't1', name: 'Quick Play' } }) }, beforeRun
  });
  const ok = make(async () => { order.push('daily'); });
  await ok.startAccount('a1', 't1');
  await ok.workers.get('a1')?.donePromise;
  const failing = make(async () => { order.push('daily-fail'); throw new Error('boom'); });
  await failing.startAccount('a1', 't1');
  await failing.workers.get('a1')?.donePromise;
  assert.deepEqual(order, ['daily', 'run', 'daily-fail', 'run']);
});

test('next run time: 19:12 TR, retry 30 min after a failure, nothing more once done', () => {
  const game = fakeGame();
  const { s, mem } = routine(game);
  const at = iso => { s.now = () => Date.parse(iso); };
  s.lastClaimCheck.set('a1', Date.parse('2030-01-01T00:00:00Z')); // reward checks are tested separately
  at('2026-10-21T15:00:00Z'); // 18:00 TR, yesterday's cycle not done yet → now
  assert.equal(s.nextDueAt('a1'), Date.parse('2026-10-21T15:00:00Z'));
  mem.daily.accounts.a1 = { cycle: '2026-10-20T16:10:00.000Z' }; // done → today's 19:12, rechecked within the hour
  assert.equal(s.nextDueAt('a1'), Date.parse('2026-10-21T16:00:00Z'));
  at('2026-10-21T16:05:00Z'); // 19:05 TR
  assert.equal(s.nextDueAt('a1'), Date.parse('2026-10-21T16:12:00Z'));
  at('2026-10-21T16:30:00Z'); // 19:30 TR, not done yet → now
  assert.equal(s.nextDueAt('a1'), Date.parse('2026-10-21T16:30:00Z'));
  mem.daily.accounts.a1 = { failedCycle: '2026-10-21T16:10:00.000Z', failedAt: '2026-10-21T16:20:00.000Z' };
  assert.equal(s.nextDueAt('a1'), Date.parse('2026-10-21T16:50:00Z'));
  mem.daily.accounts.a1 = { cycle: '2026-10-21T16:10:00.000Z' };
  assert.equal(s.nextDueAt('a1'), Date.parse('2026-10-21T17:30:00Z'), 'done → only the hourly recheck');
});

test('while Auto Play runs, the routine at its due time pauses the task loop until it ends', async () => {
  const order = [];
  let stop;
  const plugin = {
    prepare: async () => ({}),
    run: async ctx => { stop = ctx; for (;;) { order.push('action'); await ctx.sleep(20); } }
  };
  let calls = 0;
  const engine = new TaskEngine({
    store: { getAccounts: () => [{ id: 'a1', name: 'Trophy6' }] }, credentials: {}, browserService: {}, activity: { add() {} }, onChanged() {},
    registry: { load: () => ({ plugin, manifest: { id: 't1', name: 'Quick Play' } }) },
    beforeRun: async () => {
      if (calls++ === 0) return; // start: nothing due
      order.push('daily-start'); await new Promise(r => setTimeout(r, 150)); order.push('daily-end');
    },
    beforeRunNextAt: () => Date.now() // → engine's 1 s minimum
  });
  await engine.startAccount('a1', 't1');
  while (!order.includes('daily-end')) await new Promise(r => setTimeout(r, 20));
  await new Promise(r => setTimeout(r, 60));
  await engine.stopAccount('a1', { quiet: true });
  const s = order.indexOf('daily-start'), e = order.indexOf('daily-end');
  assert.ok(s > 0, 'actions ran before the routine');
  assert.ok(order.slice(s + 1, e).every(x => x !== 'action'), 'no action during the routine');
  assert.ok(order.slice(e + 1).includes('action'), 'the loop continued after it');
});

test('a selection that was never saved means every account', () => {
  const s = new DailyRoutineService({
    store: { getSettings: () => ({}), getAccounts: () => [{ id: 'a1' }, { id: 'a2' }], getDailyRoutine: () => ({ accounts: {} }) },
    activity: { add() {} }, sessions: {}, now: () => NOW
  });
  assert.deepEqual(s.selectedIds(), ['a1', 'a2']);
  assert.deepEqual(Object.keys(s.snapshot().accounts), ['a1', 'a2']);
});

test('a joined match that shows up late is still waited for, not taken as ended', async () => {
  const game = fakeGame({ signInClaimed: true, signed600: true, tasksStarted: true, matches: [fm('fm-open')], hiddenPolls: 4 });
  const { s, logs } = routine(game);
  assert.equal((await s.runIfDue(account)).friendly, 'played');
  assert.ok(codes(logs).includes('dr.fmDone'));
});

test('an FM already being played (retry) is waited for, not joined again', async () => {
  const game = fakeGame({ signInClaimed: true, signed600: true, tasksStarted: true, matches: [fm('fm-open')] });
  game.state.active = { match_id: 'fm-running', type: 'FM', hostName: 'Rival' }; game.state.activeLeft = 2;
  const { s } = routine(game);
  assert.equal((await s.runIfDue(account)).friendly, 'played');
  assert.ok(!game.calls.some(c => c.event === 'joinFM' || c.event === 'createFM'));
});

test('task rewards: Claim All for several, nothing sent when none are ready, cooldown retried', async () => {
  const game = fakeGame({ signInClaimed: true, signed600: true, tasksStarted: true, fmDone: true, pkDone: true, claimCooldownOnce: true });
  const { s, logs } = routine(game);
  const res = await s.claimRewards(['a1']);
  assert.deepEqual(res.a1, { count: 2, xp: 500, items: '10 Rare Fabric' });
  assert.equal(game.calls.filter(c => c.event === 'claimAllDailyTaskRewards').length, 2, 'cooldown answer retried once');
  assert.ok(codes(logs).includes('dr.rewardsClaimed'));
  game.calls.length = 0;
  assert.deepEqual((await s.claimRewards(['a1'])).a1, { count: 0 });
  assert.ok(!game.calls.some(c => /TaskReward/.test(c.event)), 'nothing ready → no claim call');
});

test('while Auto Play runs, a done routine still claims rewards every 10 minutes', async () => {
  const game = fakeGame({ signInClaimed: true, signed600: true, tasksStarted: true, fmDone: true });
  let t = NOW;
  const { s, mem } = routine(game);
  s.now = () => t;
  mem.daily.accounts.a1 = { cycle: '2026-10-21T16:10:00.000Z' };
  assert.equal(s.nextDueAt('a1'), t, 'never checked → now');
  await s.runIfDue(account);
  assert.equal(game.calls.filter(c => c.event === 'claimDailyTaskReward').length, 1);
  assert.equal(s.nextDueAt('a1'), t + 10 * 60 * 1000);
  t += 5 * 60 * 1000; game.calls.length = 0;
  await s.runIfDue(account);
  assert.equal(game.calls.length, 0, 'not again within 10 minutes');
});

test('Mail rewards are NOT claimed automatically (the user collects them by hand)', async () => {
  const game = fakeGame({ tasksStarted: true, pkDone: true, mails: [
    { id: 'm1', isClaimed: false, items: [{ item: { name: 'Gift Box' }, quantity: 2 }] },
    { id: 'm2', isClaimed: false, items: [{ name: 'Gift Box', quantity: 1 }, { itemName: 'Energy Drink', amount: 3 }] },
    { id: 'm3', isClaimed: true, items: [{ name: 'Old', quantity: 1 }] },
    { id: 'm4', isClaimed: false, items: [] }
  ] });
  const { s } = routine(game);
  await s.claimRewards(['a1']);
  assert.equal(game.calls.filter(c => c.event === 'claimMailItems' || c.event === 'getUserMails').length, 0);
});

test('Auto Play: what the plugin reports while running (opponent, message) reaches the page state', async () => {
  let release;
  const plugin = {
    prepare: async () => ({ mode: 'socket' }),
    run: async ctx => { ctx.setState({ opponent: 'LEVIATHAN', opponentOwn: false }); ctx.log('success', 'Quick Play started · vs LEVIATHAN.'); await new Promise(r => { release = r; }); }
  };
  const engine = new TaskEngine({
    store: { getAccounts: () => [{ id: 'a1', name: 'Trophy6' }] }, credentials: {}, browserService: {}, activity: { add() {} }, onChanged() {},
    registry: { load: () => ({ plugin, manifest: { id: 't1', name: 'Quick Play' } }) }
  });
  await engine.startAccount('a1', 't1');
  while (!release) await new Promise(r => setTimeout(r, 10));
  const st = engine.states().a1;
  assert.equal(st.opponent, 'LEVIATHAN');
  assert.equal(st.message, 'Quick Play started · vs LEVIATHAN.');
  assert.equal(st.mode, '', 'no "socket" label');
  release();
  await engine.stopAccount('a1', { quiet: true });
});

test('a day whose routine read every account as "not in an alliance" donates on the next check', async () => {
  const game = fakeGame({ alliance: 'Dream Club', signInClaimed: true, signed600: true, tasksStarted: true, fmDone: true });
  const { s, mem } = routine(game);
  mem.daily.accounts.a1 = { cycle: s.cycle(), doneAt: 'x', results: { donate: 'noAlliance' } };
  assert.equal(await s.runIfDue(account), null);
  assert.deepEqual(game.state.donations, [100]);
  await s.runIfDue(account);
  assert.deepEqual(game.state.donations, [100], 'once a day');
});

test('the donation uses a connection another service registered for the account instead of signing it out', async () => {
  const { GameSocket } = require('../src/main/services/game-socket.cjs');
  GameSocket._resetKicks();
  const game = fakeGame({ alliance: 'Dream Club', signInClaimed: true, signed600: true, tasksStarted: true, fmDone: true });
  // Daily Reward already holds a registered connection for the account
  const other = await GameSocket.open({ createSocket: game.createSocket });
  await other.register(USER, { owner: 'Daily Reward' });
  const before = game.calls.filter(c => c.event === 'register').length;
  const { s } = routine(game);
  assert.equal((await s.runIfDue(account)).donate, 'donated');
  assert.equal(game.calls.filter(c => c.event === 'register').length, before, 'no second register: Daily Reward keeps its connection');
  assert.equal(other.closed, undefined, 'the borrowed connection stays open');
  other.close();
  GameSocket._resetKicks();
});

const party = (id, members, extra = {}) => ({ party_id: id, mode: 'GROUP', leader: members[0].userId, leaderName: 'L-' + id, members, status: 'open', hasPassword: false, maxMembers: 3, createdAt: 1, ...extra });
test('Group Match: joins the open party of one of our accounts first (no password), readies up, plays, then leaves the party', async () => {
  const game = fakeGame({ fmDone: true, tasksStarted: true, gmDone: false, otherLeaderFinds: true, fillOnJoin: true, parties: [
    party('p-locked', [{ userId: 'z1', ready: true }, { userId: 'z2', ready: true }], { hasPassword: true }),
    party('p-stranger', [{ userId: 's1', ready: true }, { userId: 's2', ready: true }]),
    party('p-ours', [{ userId: 'our2', ready: true }])
  ] });
  const { s, logs } = routine(game);
  const results = await s.runIfDue(account);
  assert.equal(results.group, 'played', JSON.stringify(logs.map(l => l.message)));
  const joins = game.calls.filter(c => c.event === 'joinParty').map(c => c.payload.partyId);
  assert.deepEqual(joins, ['p-ours'], 'only a party led by one of ours; strangers\' parties are never joined');
  assert.ok(game.calls.some(c => c.event === 'setPartyReady' && c.payload.ready === true));
  assert.ok(game.state.left?.includes('p-ours'), 'left the party afterwards (Quick Play needs it) ' + JSON.stringify(game.calls.filter(c => c.path === '/simulation-socket/').map(c => c.event).slice(-8)));
  assert.ok(codes(logs).includes('dr.gmJoined') && codes(logs).includes('dr.gmDone'));
});

test('Group Match: no joinable party → creates one; as leader of a full ready party it finds the match', async () => {
  const game = fakeGame({ fmDone: true, tasksStarted: true, gmDone: false, parties: [party('p-full', [{ userId: 'a', ready: true }, { userId: 'b', ready: true }, { userId: 'c', ready: true }])] });
  const { s, logs } = routine(game);
  const run = s.runIfDue(account);
  // two strangers join our party meanwhile
  const fill = setInterval(() => { const p = game.state.parties.find(x => x.party_id === 'party-own'); if (p) { clearInterval(fill); p.members.push({ userId: 'm1', ready: true }, { userId: 'm2', ready: true }); } }, 5);
  const results = await run;
  assert.equal(results.group, 'played', JSON.stringify(logs.map(l => l.message)));
  assert.ok(game.calls.some(c => c.event === 'createParty'));
  assert.ok(game.calls.some(c => c.event === 'findPartyMatch'));
  assert.ok(codes(logs).includes('dr.gmCreated') && codes(logs).includes('dr.gmFind'));
});

test('Group Match: a party not matched in time is left and the search starts again', async () => {
  const game = fakeGame({ fmDone: true, tasksStarted: true, gmDone: false, parties: [party('p-afk', [{ userId: 'our2', ready: true }], { createdAt: NOW })] });
  let clock = NOW;
  const { s, logs } = routine(game, { timing: { partyWaitMs: 50, groupTotalMs: 400 } });
  s.now = () => (clock += 5);
  const results = await s.runIfDue(account);
  // No opponent party in time is NOT a failure any more: Group Match is left for the next day so it
  // does not keep retrying and spamming the error (user 2026-11-21).
  assert.equal(results.group, 'noOpponent');
  assert.ok(codes(logs).includes('dr.gmNoMatch'));
  assert.ok(codes(logs).includes('dr.gmGaveUp'));
  assert.ok(game.state.left?.includes('p-afk'));
  assert.ok(!game.state.parties.some(p => p.members.some(m => m.userId === USER)), 'not left in any party');
});

test('Group Match: the party is left only after its games end (it cannot be left while matched)', async () => {
  const game = fakeGame({ fmDone: true, tasksStarted: true, gmDone: false, otherLeaderFinds: true, fillOnJoin: true, matchedAfterDone: 3, parties: [party('p-ours', [{ userId: 'our2', ready: true }])] });
  const { s, logs } = routine(game);
  const results = await s.runIfDue(account);
  assert.equal(results.group, 'played');
  assert.ok(game.state.left?.includes('p-ours'), JSON.stringify(logs.map(l => l.code)));
  assert.ok(!game.state.parties.some(p => p.members.some(m => m.userId === USER)), 'not in any party any more');
  assert.ok(codes(logs).includes('dr.gmLeft'));
});

test('Group Match: as leader of a full party, a member who does not get ready is put out', async () => {
  const game = fakeGame({ fmDone: true, tasksStarted: true, gmDone: false, parties: [] });
  const { s, logs } = routine(game, { timing: { unreadyKickMs: 20 } });
  const t0 = Date.now();
  s.now = () => NOW + (Date.now() - t0);
  const run = s.runIfDue(account);
  let added = false;
  const fill = setInterval(() => {
    const p = game.state.parties.find(x => x.party_id === 'party-own');
    if (!p) return;
    if (!added) { added = true; p.members.push({ userId: 'afk', teamName: 'Afk', ready: false }, { userId: 'm2', ready: true }); }
    else if (game.state.kicked?.includes('afk') && p.members.length < 3) { clearInterval(fill); p.members.push({ userId: 'm3', ready: true }); }
  }, 5);
  const results = await run;
  clearInterval(fill);
  assert.equal(results.group, 'played', JSON.stringify(logs.map(l => l.message)));
  assert.deepEqual(game.state.kicked, ['afk']);
  assert.ok(codes(logs).includes('dr.gmKicked'));
});

test('Group Match: over the salary cap → stops at once with the game message, no endless join tries', async () => {
  const game = fakeGame({ fmDone: true, tasksStarted: true, gmDone: false, overCap: true, parties: [party('p1', [{ userId: 'our2', ready: true }], { createdAt: NOW }), party('p2', [{ userId: 'our2', ready: true }], { createdAt: NOW })] });
  const { s, logs } = routine(game);
  const results = await s.runIfDue(account);
  assert.equal(results.group, 'failed');
  assert.equal(game.calls.filter(c => c.event === 'joinParty').length, 1);
  // the per-account error is only counted; the round summary line carries the reason
  s.batch.flush();
  assert.ok(logs.some(l => l.code === 'bt.failOnly' && /salary cap/.test(l.message)), JSON.stringify(logs.map(l => l.message)));
});

test('a routine done earlier: an account still sitting in its Group Match party leaves it on the next check', async () => {
  const game = fakeGame({ fmDone: true, tasksStarted: true, gmDone: true, parties: [party('p-stale', [{ userId: USER, ready: true }, { userId: 'x', ready: false }, { userId: 'y', ready: false }])] });
  const { s, mem } = routine(game);
  const cycle = s.cycle();
  mem.daily.accounts.a1 = { cycle, doneAt: new Date(NOW).toISOString(), results: { group: 'played' } };
  await s.runIfDue(account);
  assert.ok(game.state.left?.includes('p-stale'));
  const again = game.calls.filter(c => c.event === 'getMyParty').length;
  await s.runIfDue(account);
  assert.equal(game.calls.filter(c => c.event === 'getMyParty').length, again, 'checked once per day');
});

test('Group Match: only parties led by our accounts are joined; none of ours open → our own party (strangers may join it)', async () => {
  const game = fakeGame({ fmDone: true, tasksStarted: true, gmDone: false, fillOnJoin: true, parties: [
    party('p-stranger', [{ userId: 's1', ready: true }, { userId: 's2', ready: true }], { createdAt: NOW }),
    party('p-member', [{ userId: 's3', ready: true }, { userId: 'our2', ready: true }], { createdAt: NOW }),
    party('p-ours', [{ userId: 'our2', ready: true }], { createdAt: NOW })
  ] });
  const { s, logs } = routine(game, { timing: { idleLeaderMs: 30, groupTotalMs: 2000 } });
  const t0 = Date.now();
  s.now = () => NOW + (Date.now() - t0);
  await s.runIfDue(account);
  const joins = game.calls.filter(c => c.event === 'joinParty').map(c => c.payload.partyId);
  assert.deepEqual(joins, ['p-ours'], 'a stranger-led party is never joined, even with one of ours inside');
  assert.ok(game.calls.some(c => c.event === 'createParty'), 'nothing of ours left: our own party');
  assert.ok(codes(logs).includes('dr.gmCreated'));
});

test('Stop while the account is held (routine / Group Match help): the task ends at once', async () => {
  let release;
  const held = new Promise(r => { release = r; });
  const plugin = { prepare: async () => ({}), run: async ctx => { for (;;) await ctx.sleep(10); } };
  const logs = [];
  const engine = new TaskEngine({
    store: { getAccounts: () => [{ id: 'a1', name: 'Trophy6' }] }, credentials: {}, browserService: {}, activity: { add: e => logs.push(e.message) }, onChanged() {},
    registry: { load: () => ({ plugin, manifest: { id: 't1', name: 'Quick Play' } }) }
  });
  await engine.startAccount('a1', 't1');
  await new Promise(r => setTimeout(r, 30));
  engine.hold('a1', () => held); // e.g. helping another account's Group Match for minutes
  await new Promise(r => setTimeout(r, 30));
  const t0 = Date.now();
  await engine.stopAccount('a1');
  assert.ok(Date.now() - t0 < 1000, `stopped in ${Date.now() - t0} ms`);
  assert.ok(!engine.workers.has('a1'));
  release();
});

test('a task that does not end after Stop counts as stopped after the wait, and starts no new action', async () => {
  let actions = 0;
  const plugin = { prepare: async () => ({}), run: async ctx => { actions++; await new Promise(r => setTimeout(r, 15000)); if (!ctx.signal.aborted) actions++; } };
  const logs = [];
  const engine = new TaskEngine({
    store: { getAccounts: () => [{ id: 'a1', name: 'Trophy6' }] }, credentials: {}, browserService: {}, activity: { add: e => logs.push(e.message) }, onChanged() {},
    registry: { load: () => ({ plugin, manifest: { id: 't1', name: 'Quick Play' } }) }
  });
  await engine.startAccount('a1', 't1');
  await new Promise(r => setTimeout(r, 30));
  const t0 = Date.now();
  await engine.stopAccount('a1');
  const took = Date.now() - t0;
  assert.ok(took >= 9000 && took < 12000, `took ${took} ms`);
  assert.ok(!engine.workers.has('a1'), 'no longer listed as running');
  assert.equal(logs.filter(m => /stopped\.$/.test(m)).length, 0, 'no "stopped" line any more (status only, 2026-12-02)');
  await new Promise(r => setTimeout(r, 6000));
  assert.equal(actions, 1, 'the late task did nothing after the Stop');
  assert.equal(logs.filter(m => /stopped\.$/.test(m)).length, 0, 'still no line');
}, { timeout: 30000 });

test('Quick Play search queues: the main lane one at a time, Dummy accounts (no lane) all at once', async () => {
  const engine = new TaskEngine({ store: { getAccounts: () => [] }, credentials: {}, browserService: {}, activity: { add() {} }, onChanged() {}, registry: {}, laneOf: id => (id.startsWith('d') ? null : 'main') });
  const live = { main: 0, dummy: 0 }, max = { main: 0, dummy: 0 };
  let both = false;
  const turn = kind => engine._matchTurn(async () => { live[kind]++; max[kind] = Math.max(max[kind], live[kind]); if (live.main && live.dummy) both = true; await new Promise(r => setTimeout(r, 40)); live[kind]--; }, null, kind === 'main' ? 'main' : null);
  await Promise.all([turn('main'), turn('main'), turn('dummy'), turn('dummy'), turn('dummy')]);
  assert.equal(max.main, 1, 'one at a time in the main lane');
  assert.equal(max.dummy, 3, 'every dummy at once');
  assert.ok(both, 'dummies search while a main account searches');
  assert.equal(engine.laneOf('d1'), null);
  const ctl = new AbortController(); ctl.abort();
  await assert.rejects(engine._matchTurn(() => 1, ctl.signal, null), /Aborted/);
});

test('reward check: nothing ready is read over ONE shared anonymous socket (no sign-in); a ready reward signs in; the game down knocks nowhere', async () => {
  const game = fakeGame({ signInClaimed: true, signed600: true, tasksStarted: true });
  const opened = [];
  const create = game.createSocket;
  game.createSocket = (url, options) => { opened.push(options.extraHeaders?.Cookie ? 'cookie' : 'anon'); return create(url, options); };
  const { s } = routine(game);
  let signIns = 0;
  s.sessions = { get: async () => { signIns++; return { userId: USER, cookieHeader: 'session=x' }; }, invalidate() {} };
  for (let i = 0; i < 5; i++) assert.deepEqual(await s._claimSafely(account, null), { count: 0 });
  assert.deepEqual(opened, ['anon'], 'one shared reading socket');
  assert.equal(signIns, 0);
  game.state.fmDone = true;
  assert.equal((await s._claimSafely(account, null)).count, 1);
  assert.equal(signIns, 1);
  assert.deepEqual(opened, ['anon', 'cookie']);
  s.gameHealth = { isDown: () => true };
  game.state.claimed.clear();
  assert.equal((await s._claimSafely(account, null)).skipped, 'down');
  assert.equal(opened.length, 2, 'no socket while the game is down');
  s.peek?.gs.then(g => g.close());
});

test('reward check: at most 20 signed-in claims at once', async () => {
  const { s } = routine(fakeGame({ tasksStarted: true }));
  const rel = [];
  for (let i = 0; i < 20; i++) rel.push(await s._claimSlot(null));
  let got = false;
  const waiting = s._claimSlot(null).then(r => { got = true; return r; });
  await new Promise(r => setTimeout(r, 10));
  assert.equal(got, false, 'the 21st waits');
  rel[0]();
  rel[0](); // a second release does nothing
  (await waiting)();
  assert.equal(s.claimSlots.used, 19);
});

test('Daily Signin: no reply to claimSignInReward (2026-12-04: 64 accounts at 19:13) → asked again after a pause, no failure', async () => {
  const game = fakeGame({ silentClaims: 2, signed600: true, tasksStarted: true, fmDone: true });
  const { s, logs } = routine(game, { timing: { raceTimeoutMs: 20, transientWaitsMs: [1, 1] } });
  const r = await s.runIfDue(account);
  assert.equal(r.signIn, 'claimed');
  assert.equal(game.calls.filter(c => c.event === 'claimSignInReward').length, 3);
  assert.ok(!codes(logs).some(c => c === 'dr.signInFailed' || c === 'dr.partial'), codes(logs).join(','));
  assert.equal(codes(logs).at(-1), 'dr.done');
});

test('Daily Signin: a claim the game did but did not answer is not claimed twice (status read first)', async () => {
  const game = fakeGame({ silentClaims: 1, claimLostAfter: true, signed600: true, tasksStarted: true, fmDone: true });
  const { s } = routine(game, { timing: { raceTimeoutMs: 20, transientWaitsMs: [1, 1] } });
  const r = await s.runIfDue(account);
  assert.equal(r.signIn, 'already');
  assert.equal(game.calls.filter(c => c.event === 'claimSignInReward').length, 1);
});

test('Daily Signin: still no reply after the retries → one failure, retried at the next check', async () => {
  const game = fakeGame({ silentClaims: 9, signed600: true, tasksStarted: true, fmDone: true });
  const { s, logs } = routine(game, { timing: { raceTimeoutMs: 20, transientWaitsMs: [1, 1] } });
  const r = await s.runIfDue(account);
  assert.equal(r.signIn, 'failed');
  assert.equal(game.calls.filter(c => c.event === 'claimSignInReward').length, 3);
  assert.ok(codes(logs).includes('dr.partial'), 'the routine is left for the next check');
});

test('day turn (19:00–19:12 TR): the routine and reward claims wait for 19:12, the timer points there', async () => {
  const at = iso => Date.parse(iso);
  for (const [now, until] of [['2026-12-13T16:03:00Z', '2026-12-13T16:12:00Z'], ['2026-12-13T16:11:00Z', '2026-12-13T16:12:00Z']]) {
    const s = new DailyRoutineService({
      store: { getSettings: () => ({ dailyRoutineAccountIds: ['a1'] }), getAccounts: () => [], getDailyRoutine: () => ({ version: 1, accounts: {} }), saveDailyRoutine() {} },
      activity: { add() {} }, onChanged() {}, sessions: { get: async () => { throw new Error('must not sign in'); } }, now: () => at(now)
    });
    assert.equal(s.dayTurningUntil(), at(until));
    assert.equal(await s.runIfDue({ id: 'a1', name: 'x' }), null, 'nothing runs while the day turns');
    assert.equal(s.nextDueAt('a1'), at(until), 'next look at 19:12 TR (no 1-second loop)');
  }
});

test('Friendly Match: our accounts meet in each other\'s match without the game\'s list (it shows only 100 started matches, 2026-12-16)', async () => {
  // two of our accounts start together; the game's list never shows a waiting match
  const g = { pending: {}, active: {}, left: {}, done: {}, hostOf: {}, calls: [] };
  const sim = u => ({
    ack: async (event, p) => {
      await new Promise(r => setTimeout(r, 1));
      g.calls.push([u, event]);
      if (event === 'requestMatchList') return { success: true, myPending: g.pending[u] || null, myActive: null, matches: [] };
      if (event === 'getUserActiveMatch') {
        if (g.active[u] && --g.left[u] < 0) { g.active[u] = null; g.done[u] = true; }
        return { success: true, match: g.active[u] || null };
      }
      if (event === 'createFM') { const id = `fm-${u}`; g.pending[u] = { match_id: id, host: u, status: 'waiting', type: 'FM' }; g.hostOf[id] = u; return { success: true, matchId: id }; }
      if (event === 'joinFM') {
        const host = g.hostOf[p.matchId];
        if (!host || !g.pending[host]) return { success: false, error: 'Match not found' };
        g.pending[host] = null;
        for (const x of [u, host]) { g.active[x] = { match_id: p.matchId, type: 'FM', status: 'started' }; g.left[x] = 3; }
        return { success: true };
      }
      if (event === 'cancelMatch') { const id = g.pending[u]?.match_id; g.pending[u] = null; delete g.hostOf[id]; return { success: true }; }
      return { success: false };
    }
  });
  const main = u => ({ ack: async event => (event === 'getDailyTasks' ? { tasks: [{ task: { key: 'friendly_match' }, completed: Boolean(g.done[u]) }] } : {}) });
  const game = fakeGame();
  const { s, logs } = routine(game, { timing: { listEveryMs: 1e9, taskEveryPolls: 1 } });
  const a = { id: 'a1', name: 'Host' }, b = { id: 'a2', name: 'Other' };
  const [ra, rb] = await Promise.all([
    s._friendlyMatch(a, sim('u1'), main('u1'), 'u1'),
    new Promise(r => setTimeout(r, 5)).then(() => s._friendlyMatch(b, sim('u2'), main('u2'), 'u2'))
  ]);
  assert.deepEqual([ra, rb], ['played', 'played']);
  assert.equal(g.calls.filter(c => c[1] === 'createFM').length, 1, 'one created, the other joined it');
  assert.ok(codes(logs).includes('dr.fmJoined'));
  assert.equal(s._fmBoard().size, 0, 'nothing left on the board');
  // waiting hosts did not read the whole list on every look
  assert.ok(g.calls.filter(c => c[1] === 'requestMatchList').length <= 4);
});

test('Friendly Match: no answer to the list does not end the routine; it looks again', async () => {
  const game = fakeGame({ matches: [fm('fm-open')], tasksStarted: true });
  const { s } = routine(game);
  let fails = 2;
  const sim = {};
  // the other events go to the normal fake through a socket of its own
  const { GameSocket } = require('../src/main/services/game-socket.cjs');
  const real = await GameSocket.open({ createSocket: game.createSocket, path: '/simulation-socket/' });
  sim.ack = async (event, p, o) => { if (event === 'requestMatchList' && fails-- > 0) throw new Error('No reply to requestMatchList.'); return real.ack(event, p, o); };
  const mainS = await GameSocket.open({ createSocket: game.createSocket });
  const res = await s._friendlyMatch(account, sim, mainS, USER);
  real.close(); mainS.close();
  assert.equal(res, 'played');
});
