const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { OtsService, planRound, fallbackStart, participantsOf, battleStats, rankingView, aboutOther, ROUND_MS } = require('../src/main/services/ots-service.cjs');
const { MatchControl, MODE_OF_TYPE, MODES } = require('../src/main/services/match-control.cjs');
const { DailyBossService } = require('../src/main/services/proving-service.cjs');

const Z = s => Date.parse(s);

test('OTS schedule: Thu–Sun 13:00 UTC, in epoch ms whatever the PC time zone', () => {
  const run = () => [
    planRound(Z('2026-12-02T10:00:00Z')),                // Wednesday -> round 1 Thursday
    planRound(Z('2026-12-03T13:20:00Z')),                // during round 1 -> still round 1
    planRound(Z('2026-12-03T13:40:00Z')),                // after round 1 + 5 min -> round 2 Friday
    planRound(Z('2026-12-06T14:00:00Z'))                 // Sunday after the final -> next Thursday
  ].map(p => [p.round, new Date(p.startAt).toISOString()]);
  const before = process.env.TZ;
  try {
    process.env.TZ = 'Europe/Istanbul';
    const tr = run();
    process.env.TZ = 'Asia/Manila';
    const ph = run();
    assert.deepEqual(tr, ph);
    assert.deepEqual(tr, [[1, '2026-12-03T13:00:00.000Z'], [1, '2026-12-03T13:00:00.000Z'], [2, '2026-12-04T13:00:00.000Z'], [1, '2026-12-10T13:00:00.000Z']]);
  } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
  // shown in the PC's own zone: 16:00 in Turkey, 21:00 in Manila
  const start = planRound(Z('2026-12-02T10:00:00Z')).startAt;
  const hm = tz => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(start));
  assert.equal(hm('Europe/Istanbul'), '16:00');
  assert.equal(hm('Asia/Manila'), '21:00');
  assert.equal(new Date(fallbackStart(4, Z('2026-12-03T00:00:00Z'))).toISOString(), '2026-12-06T13:00:00.000Z');
});

test('OTS schedule: the pending round of the data wins; round 1 starts at its scheduledAt', () => {
  const arenas = { status: 'READY_FOR_NEXT_ROUND', arenas: [
    { id: 'r1', roundNumber: 1, stadium: 'UNITED_CENTER', matches: [{ id: 'x', status: 'Win', oppStatus: 'Loss' }] },
    { id: 'r2', roundNumber: 2, stadium: 'TOYOTA_CENTER', matches: [{ id: 'y', status: '', oppStatus: '' }] },
    { id: 'r3', roundNumber: 3, stadium: 'STAPLES_CENTER', matches: [] }] };
  const p = planRound(Z('2026-12-03T14:00:00Z'), arenas);
  assert.equal(p.round, 2); assert.equal(p.stadium, 'TOYOTA_CENTER'); assert.ok(p.fromData);
  assert.equal(new Date(p.startAt).toISOString(), '2026-12-04T13:00:00.000Z');
  assert.equal(p.endAt - p.startAt, ROUND_MS);
  const r1 = { arenas: [{ id: 'r1', roundNumber: 1, stadium: 'UNITED_CENTER', matches: [{ id: 'x', status: '', oppStatus: '' }] }] };
  const q = planRound(Z('2026-12-03T10:00:00Z'), r1, Z('2026-12-03T13:00:00.532Z'));
  assert.equal(q.startAt, Z('2026-12-03T13:00:00.532Z'));
});

test('OTS membership: only our accounts in seated alliances; ranking cut-off by leaderId', () => {
  const ours = new Map([['u1', 'a1'], ['u2', 'a2'], ['u3', 'a3']]);
  const parts = participantsOf([
    { allianceId: 'al1', allianceName: 'Alpha', matchId: 'm1', members: [{ id: 'u1', role: 'Deputy Leader' }, { id: 'u7' }] },
    { allianceId: 'al2', allianceName: 'Beta', matchId: 'm1', members: [{ id: 'u9' }] }
  ], ours);
  assert.deepEqual(parts.map(p => [p.accountId, p.allianceName, p.matchId, p.role]), [['a1', 'Alpha', 'm1', 'Deputy Leader']]);
  assert.deepEqual(battleStats([{ memberAId: 'u1', memberBId: 'u9', winnerId: 'u1', pointsA: 5 }, { memberAId: 'u9', memberBId: 'u1', winnerId: 'u9', pointsB: 2 }, { memberAId: 'u1', memberBId: null, winnerId: null, pointsA: 24 }], 'u1'), { played: 3, wins: 1, losses: 1, points: 31 });
  const list = Array.from({ length: 40 }, (_, i) => ({ allianceId: `al${i + 1}`, allianceName: `A${i + 1}`, ranking: i + 1, totalPower: 1000 - i * 10, leaderId: i === 34 ? 'u2' : `x${i}`, leaderName: 'L' }));
  const v = rankingView(list, new Set(['u2', 'u3']), 32);
  assert.deepEqual(v.cutoff.map(c => c.rank), [28, 29, 30, 31, 32]);
  assert.equal(v.mine.length, 1);
  assert.equal(v.mine[0].rank, 35);
  assert.equal(v.mine[0].needLast, (1000 - 31 * 10) - (1000 - 34 * 10) + 1);
  assert.equal(v.mine[0].need30, (1000 - 29 * 10) - (1000 - 34 * 10) + 1);
  assert.equal(rankingView(list, new Set(['nobody'])).mine.length, 0);
  assert.equal(aboutOther({ host: 'u9', opponent: 'u8' }, 'u1'), true);
  assert.equal(aboutOther({ host: { userId: 'u1' } }, 'u1'), false);
  assert.equal(aboutOther({ matchId: 'z' }, 'u1'), false);
});

// ---- a fake game: every socket.io socket the service opens ----
function fakeGame(data) {
  const sockets = [];
  const createSocket = (_url, opts) => {
    const s = new EventEmitter();
    const push = (ev, d) => EventEmitter.prototype.emit.call(s, ev, d);
    Object.assign(s, { path: opts.path, cookie: opts.extraHeaders?.Cookie || null, sent: [], connected: true, push });
    s.off = s.removeListener;
    s.close = () => { s.closed = true; s.connected = false; };
    s.emit = (ev, payload) => {
      s.sent.push([ev, payload]);
      setImmediate(() => {
        const key = `${s.path}${ev}`;
        if (key === '/event-socket/getArenas') push('arenasData', data.arenas);
        else if (key === '/event-socket/getAllianceMatch') push('allianceMatchData', data.matches[payload.matchId]);
        else if (key === '/socket/getAllianceRankings') push('allianceRankingsList', data.rankings);
        else if (key === '/socket/getAllianceMembers') push('allianceMembers', { success: true, members: data.members[payload.allianceId] || [] });
        else if (key === '/simulation-socket/getOtsMatchesByAllianceMatchId' && !s.cookie) push('otsMatchesByAllianceMatchId', []);
        else if (key === '/simulation-socket/getOtsCooldowns' && !s.cookie) push('otsCooldownData', []);
      });
      return true;
    };
    setImmediate(() => push('connect'));
    sockets.push(s);
    return s;
  };
  return { sockets, createSocket, sim: cookie => sockets.find(s => s.path === '/simulation-socket/' && s.cookie === cookie) };
}

function setup(clock) {
  const data = {
    arenas: { status: 'READY_FOR_NEXT_ROUND', arenas: [
      { id: 'r1', roundNumber: 1, stadium: 'UNITED_CENTER', matches: [{ id: 'm0', team: 'Alpha', status: 'Win', opponent: 'Zeta', oppStatus: 'Loss' }] },
      { id: 'r2', roundNumber: 2, stadium: 'TOYOTA_CENTER', matches: [{ id: 'm1', team: 'Alpha', status: '', opponent: 'Beta', oppStatus: '', pointsA: 0, pointsB: 0 }] }] },
    matches: { m1: { id: 'm1', scheduledAt: '2026-12-03T13:35:01.027Z', round: { roundNumber: 2 }, allianceAId: 'al1', allianceBId: 'al2', allianceAName: 'Alpha', allianceBName: 'Beta', pointsA: 0, pointsB: 0, membersA: [], membersB: [], memberBattles: [] } },
    rankings: [{ allianceId: 'al1', allianceName: 'Alpha', ranking: 1, totalPower: 900, leaderId: 'x' }, { allianceId: 'al2', allianceName: 'Beta', ranking: 2, totalPower: 800, leaderId: 'y' }, { allianceId: 'al3', allianceName: 'Gamma', ranking: 40, totalPower: 100, leaderId: 'u2' }],
    // a1 in a seated alliance, a2 in an alliance that is not seated (Gamma), a3 in none
    members: { al1: [{ id: 'u1', role: 'member' }, { id: 'u7', role: 'Leader', isLeader: true }], al2: [{ id: 'u9' }], al3: [{ id: 'u2', isLeader: true }] }
  };
  const game = fakeGame(data);
  let settings = {};
  const logs = [];
  const pauses = [];
  const resumed = [];
  const accounts = [{ id: 'a1', name: 'Pipelne1' }, { id: 'a2', name: 'Pipelne2' }, { id: 'a3', name: 'Pipelne3' }];
  const userOf = { a1: 'u1', a2: 'u2', a3: 'u3' };
  const svc = new OtsService({
    store: { getAccounts: () => accounts, getAccountProfile: () => ({ accounts: Object.fromEntries(Object.entries(userOf).map(([k, v]) => [k, { userId: v }])) }), getSettings: () => settings, saveSettings: v => { settings = v; } },
    activity: { add: e => logs.push(e) },
    sessions: { get: async a => ({ cookieHeader: `c=${a.id}`, userId: userOf[a.id] }) },
    createSocket: game.createSocket,
    now: () => clock.t,
    timing: { tickMs: 1e9 },
    hooks: {
      pauseFor: async ids => { pauses.push([...ids]); return async () => { resumed.push([...ids]); }; },
      autoPlayIds: ids => (clock.autoPlay ? ids.filter(id => clock.autoPlay.delete(id)) : [])
    }
  });
  return { svc, game, data, logs, pauses, resumed };
}
const sentOf = (s, ev) => s.sent.filter(([e]) => e === ev);
const flush = () => new Promise(r => setImmediate(r));

test('OTS round: only the seated accounts stop, all queue at once, re-queue after the cooldown, resume after the end', async () => {
  const clock = { t: Z('2026-12-04T12:45:00Z') };
  const { svc, game, data, logs, pauses, resumed } = setup(clock);
  try {
    await svc._newPlan();
    assert.equal(svc.plan.round, 2);
    assert.equal(svc.plan.startAt, Z('2026-12-04T13:00:00Z'));
    await svc.scan();
    assert.deepEqual([...svc.entries.keys()], ['a1'], 'Pipelne2 (alliance not seated) and Pipelne3 (no alliance) do not take part');
    assert.equal(svc.snapshot().rows.length, 1);
    assert.deepEqual(svc.war.ours, { Alpha: ['a1'] });

    clock.t = Z('2026-12-04T12:54:00Z');
    await svc._prepare();
    assert.deepEqual(pauses, [['a1']], 'only the taking-part account is stopped');
    const sim = game.sim('c=a1');
    assert.ok(sim, 'its own signed-in simulation socket');

    clock.t = Z('2026-12-04T13:00:00Z');
    svc._go();
    assert.deepEqual(sentOf(sim, 'registerOtsSimulation').map(x => x[1]), [{ matchId: 'm1', userId: 'u1' }]);
    assert.ok(logs.some(l => l.code === 'ots.roundStart' && l.params.accounts === 1));

    sim.push('otsMatchCreated', { host: 'u1', opponent: 'u9' });
    assert.equal(svc.entries.get('a1').status, 'inDuel');
    sim.push('otsMatchCreated', { host: 'u5', opponent: 'u9' }); // someone else's duel
    assert.equal(svc.entries.get('a1').duels, 1);
    clock.t += 4 * 60000;
    sim.push('otsCooldownStarted', { userId: 'u1', expiresAt: clock.t + 60000 });
    assert.equal(svc.entries.get('a1').status, 'cooldown');
    clock.t += 30000;
    await svc._tick();
    assert.equal(sentOf(sim, 'registerOtsSimulation').length, 1, 'not before the cooldown ends');
    clock.t += 31000;
    clock.autoPlay = new Set(['a1']); // something restarted Auto Play meanwhile
    await svc._tick();
    assert.equal(sentOf(sim, 'registerOtsSimulation').length, 2, 'queued again the moment its cooldown ended');
    await flush();
    assert.deepEqual(pauses, [['a1'], ['a1']], 'stopped again for the round');

    // a refusal is logged once with its text and tried again
    sim.push('otsMatchJoinError', { message: 'You are already in a match' });
    sim.push('otsMatchJoinError', { message: 'You are already in a match' });
    assert.equal(logs.filter(l => l.code === 'ots.joinError').length, 1);
    assert.equal(svc.entries.get('a1').status, 'retry');
    clock.t += 16000;
    await svc._tick();
    assert.equal(sentOf(sim, 'registerOtsSimulation').length, 3);

    // the end: no new queue, the queued one leaves
    clock.t = Z('2026-12-04T13:30:00Z');
    svc._endQueue();
    assert.equal(sentOf(sim, 'cancelOtsMatch').length, 1);
    assert.equal(svc._queue(svc.entries.get('a1')), false);
    assert.equal(resumed.length, 0, 'nothing comes back before the extra 5 minutes');

    data.matches.m1 = { ...data.matches.m1, pointsA: 700, pointsB: 300, memberBattles: [{ memberAId: 'u1', memberBId: 'u9', winnerId: 'u1', pointsA: 5, pointsB: 2 }, { memberAId: 'u1', memberBId: null, winnerId: null, pointsA: 24, pointsB: 0 }] };
    clock.t = Z('2026-12-04T13:35:00Z');
    await svc._finish();
    assert.deepEqual(resumed, [['a1'], ['a1']], 'every stopped account gets its job back');
    assert.ok(sim.closed);
    const end = logs.find(l => l.code === 'ots.roundEnd');
    assert.deepEqual([end.params.accounts, end.params.duels, end.params.wins, end.params.losses, end.params.points], [1, 2, 1, 0, 700]);
    const row = svc.snapshot().rows[0];
    assert.deepEqual([row.played, row.wins, row.losses, row.status], [2, 1, 0, 'done']);
    // per-duel lines are tallies only (activity.cjs)
    const { TALLY_ONLY } = require('../src/main/services/activity.cjs');
    for (const c of ['ots.queued', 'ots.duelStarted', 'ots.duelEnded']) assert.ok(TALLY_ONLY.has(c), c);
  } finally { await svc.stop(); }
});

test('OTS switch off: nothing is scanned or stopped', async () => {
  const clock = { t: Z('2026-12-04T12:55:00Z') };
  const { svc, pauses } = setup(clock);
  await svc.setEnabled(false);
  try {
    await svc._step();
    assert.equal(pauses.length, 0);
    assert.equal(svc.entries.size, 0);
    assert.equal(svc.snapshot().enabled, false);
  } finally { await svc.stop(); }
});

test('OTS stop of a running service: only the taking-part rows stop, the run goes on for the others', async () => {
  let settings = {};
  const svc = new DailyBossService({ store: { getAccounts: () => [{ id: 'a1', name: 'A1' }, { id: 'a2', name: 'A2' }], getSettings: () => settings, saveSettings: v => { settings = v; } }, activity: { add() {} }, sessions: {} });
  const seen = {};
  svc._account = (id, signal) => new Promise((resolve, reject) => { seen[id] = 'running'; signal.addEventListener('abort', () => { seen[id] = 'aborted'; reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })); }); setTimeout(resolve, 200); });
  const run = svc.runAndWait({ a1: 'x', a2: 'x' });
  await flush(); await flush();
  const plan = svc.stopAccounts(['a1']);
  assert.deepEqual(plan, { a1: 'x' });
  await flush();
  assert.equal(seen.a1, 'aborted');
  assert.equal(seen.a2, 'running');
  assert.equal(svc.run.accounts.a1.status, 'stopped');
  await run;
  assert.equal(seen.a2, 'running', 'a2 finished its own run');
});

test('OTS never touches the tournament: the stop helper names no tournament system', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/main/main.cjs'), 'utf8').replace(/\r\n/g, '\n'); // CRLF checkouts (autocrlf)
  const start = src.indexOf('async function pauseForOts');
  const body = src.slice(start, src.indexOf('\n}\n', start));
  assert.ok(start > 0);
  assert.ok(!/tournament|matchControl|pauseServicesFor|pauseAll/.test(body));
});

test('Rotation: OTS mode exists and is off by default; the user can turn it on', () => {
  assert.equal(MODE_OF_TYPE.OTS, 'ots');
  assert.ok(MODES.includes('ots'));
  let settings = {};
  const mc = new MatchControl({ store: { getAccounts: () => [], getSettings: () => settings, saveSettings: v => { settings = v; } }, activity: { add() {} }, sessions: {} });
  assert.equal(mc.modes().ots, false);
  assert.equal(mc.modes().tournament, true);
  assert.equal(mc.modes().secret, true);
  mc.setMode('ots', true);
  assert.equal(mc.modes().ots, true);
});
