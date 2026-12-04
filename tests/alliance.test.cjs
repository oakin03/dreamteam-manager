const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { GameSocket } = require('../src/main/services/game-socket.cjs');
const { AllianceService, membershipOf, withCommon, planDonations, buildingsOf, upgraderOf, managerOf, capacityOf } = require('../src/main/services/alliance-service.cjs');

// a fake game: 2 alliances, ours a1 (leader), a2, a3 in Alpha; a4 Council in Beta; a5 none
function fakeGame() {
  const st = {
    funds: { u1: 5000, u2: 150, u3: 1000, u4: 300, u5: 900 },
    donations: [], upgrades: [], accepted: [], rejected: [], rejectAll: 0, sockets: 0, maxSockets: 0, open: 0,
    alliances: {
      A: { name: 'Alpha', members: [{ id: 'u1', role: 'Leader', isLeader: true, memberPoints: 12, contributionPoints: 40 }, { id: 'u2', role: 'member', memberPoints: 3, contributionPoints: 5 }, { id: 'u3', role: 'member', memberPoints: 0, contributionPoints: 0 }, { id: 'x9', role: 'member', memberPoints: 99 }],
        funds: 20000, contributionPoints: 2500, administrativeCenterLevel: 1, skyscraperLevel: 1, equipmentCenterLevel: 1, strategyCenterLevel: 1, requests: [] },
      B: { name: 'Beta', members: [{ id: 'y1', role: 'Leader', isLeader: true }, { id: 'u4', role: 'Council', memberPoints: 7, contributionPoints: 2 }],
        funds: 0, contributionPoints: 0, administrativeCenterLevel: 1, skyscraperLevel: 1, equipmentCenterLevel: 1, strategyCenterLevel: 1,
        requests: [{ id: 'r1', teamName: 'T1', level: 10 }, { id: 'r2', teamName: 'T2', level: 11 }, { id: 'r3', user: { teamName: 'T3' } }] }
    }
  };
  // Beta: 28 of 30, so 2 more fit
  for (let i = 0; i < 26; i++) st.alliances.B.members.push({ id: 'z' + i, role: 'member' });
  const allianceOf = uid => Object.entries(st.alliances).find(([, a]) => a.members.some(m => m.id === uid))?.[0];
  const createSocket = () => {
    const s = new EventEmitter(); s.off = s.removeListener; s.connected = true;
    st.open++; st.sockets++; st.maxSockets = Math.max(st.maxSockets, st.open);
    s.close = () => { if (s.connected) { s.connected = false; st.open--; } };
    const local = EventEmitter.prototype.emit.bind(s);
    let user = null;
    const answer = (event, p) => {
      const al = user && allianceOf(user) && st.alliances[allianceOf(user)];
      const me = al?.members.find(m => m.id === user);
      if (!user) return { success: false, error: 'User not authenticated' };
      if (event === 'alliance:getInfo') return al ? { success: true, data: { ...al, memberList: al.members, isLeader: Boolean(me?.isLeader), requests: undefined } } : { success: false };
      if (event === 'alliance:donate') {
        if (p.amount < 100) return { success: false, error: 'Minimum donation is 100 funds.' };
        if (st.funds[user] < p.amount) return { success: false, error: 'Insufficient funds' };
        st.funds[user] -= p.amount; al.funds += p.amount; st.donations.push([user, p.amount]);
        return { success: true, message: 'Donation successful!' };
      }
      if (event === 'alliance:upgradeBuilding') { if (!me?.isLeader) return { success: false, error: 'Only the leader' }; st.upgrades.push(p.buildingType); return { success: true }; }
      if (event === 'alliance:getRequests') return ['Leader', 'Deputy Leader', 'Council'].includes(me?.role) ? { success: true, requests: al.requests } : { success: false, error: 'No permission' };
      if (event === 'alliance:acceptJoinRequest') {
        if (al.members.length >= capacityOf(al.administrativeCenterLevel)) return { success: false, error: 'Alliance is full' };
        al.requests = al.requests.filter(r => r.id !== p.userId); al.members.push({ id: 'new-' + p.userId, role: 'member' }); st.accepted.push(p.userId); return { success: true };
      }
      if (event === 'alliance:rejectJoinRequest') { al.requests = al.requests.filter(r => r.id !== p.userId); st.rejected.push(p.userId); return { success: true }; }
      if (event === 'alliance:rejectAllJoinRequests') { st.rejectAll++; al.requests = []; return { success: true }; }
      return { success: false, error: 'unknown' };
    };
    s.timeout = () => ({ emit: (event, p, cb) => setTimeout(() => cb(null, answer(event, p)), 1) });
    s.emit = (event, p) => {
      if (event === 'register') { user = p.userId; setTimeout(() => local('registrationSuccess', {}), 1); }
      if (event === 'getAllianceRankings') setTimeout(() => local('allianceRankingsList', Object.entries(st.alliances).map(([id, a], i) => ({ allianceId: id, allianceName: a.name, ranking: i + 1, memberCount: a.members.length, memberInfo: `${a.members.length} / 30`, leaderName: 'L' }))), 1);
      if (event === 'getAllianceMembers') setTimeout(() => local('allianceMembers', { success: true, allianceId: p.allianceId, members: st.alliances[p.allianceId].members.map(({ memberPoints, contributionPoints, ...m }) => m) }), 1);
      if (event === 'getUserBasicInfo') setTimeout(() => local('userBasicInfo', { success: true, id: p.userId, funds: st.funds[p.userId] }), 1);
      return true;
    };
    setTimeout(() => local('connect'), 1);
    return s;
  };
  return { st, createSocket };
}
function service(f) {
  const logs = [], donated = [];
  const accounts = ['a1', 'a2', 'a3', 'a4', 'a5'].map((id, i) => ({ id, name: 'Acc' + (i + 1) }));
  const prof = { accounts: Object.fromEntries(accounts.map((a, i) => [a.id, { userId: 'u' + (i + 1) }])) };
  const store = { getAccounts: () => accounts, getAccountProfile: () => prof };
  const sessions = { get: async a => ({ userId: prof.accounts[a.id].userId, cookieHeader: 'c-' + a.id }) };
  const svc = new AllianceService({ store, activity: { add: e => logs.push(e) }, sessions, createSocket: f.createSocket, hooks: { donated: (id, n) => donated.push([id, n]) } });
  svc.acceptGapMs = 1;
  return { svc, logs, donated };
}

test('alliance: membership by userId; only alliances with our accounts; roles', async () => {
  GameSocket._resetKicks();
  const f = fakeGame();
  const { svc } = service(f);
  const snap = await svc.scan();
  assert.deepEqual(snap.alliances.map(a => [a.name, a.members.map(m => [m.accountId, m.role])]), [
    ['Alpha', [['a1', 'Leader'], ['a2', 'member'], ['a3', 'member']]], ['Beta', [['a4', 'Council']]]]);
  assert.equal(f.st.open, 0, 'every socket closed');
  // pure: unknown ids ignored, an alliance without ours left out
  const ours = new Map([['u1', 'a1']]);
  assert.deepEqual(membershipOf([{ allianceId: 'Q', allianceName: 'Q' }], { Q: [{ id: 'zz' }] }, ours), []);
  assert.equal(upgraderOf(snap.alliances[0]).accountId, 'a1');
  assert.equal(upgraderOf(snap.alliances[1]), null);
  assert.equal(managerOf(snap.alliances[1]).accountId, 'a4');
});

test('alliance: common amount on the ticked rows only; TK read anonymously', async () => {
  assert.deepEqual(withCommon({ a1: '500', a2: '200' }, ['a2', 'a3'], '300'), { a1: '500', a2: '300', a3: '300' });
  GameSocket._resetKicks();
  const f = fakeGame();
  const { svc } = service(f);
  await svc.scan();
  const tk = await svc.readTk(['a1', 'a2', 'a3']);
  assert.deepEqual(tk, { a1: 5000, a2: 150, a3: 1000 });
  assert.ok(f.st.maxSockets <= 8, `at most 8 sockets (${f.st.maxSockets})`);
});

test('alliance: donation batch respects min 100 and TK; one summary; daily routine told', async () => {
  GameSocket._resetKicks();
  const f = fakeGame();
  const { svc, logs, donated } = service(f);
  await svc.scan();
  await svc.readTk(['a1', 'a2', 'a3']);
  const plan = planDonations([{ accountId: 'a1', amount: '1000' }, { accountId: 'a2', amount: 200 }, { accountId: 'a3', amount: 50 }], id => svc.tk[id]);
  assert.deepEqual(plan.go, [{ accountId: 'a1', amount: 1000 }]);
  assert.deepEqual(plan.skip.map(s => [s.accountId, s.reason]), [['a2', 'noFunds'], ['a3', 'belowMin']]);
  const r = await svc.donate('A', [{ accountId: 'a1', amount: 1000 }, { accountId: 'a2', amount: 200 }, { accountId: 'a3', amount: 100 }, { accountId: 'a4', amount: 100 }]);
  assert.equal(r.ok, 2); assert.equal(r.total, 1100); assert.equal(r.skipped, 1);
  assert.deepEqual(f.st.donations, [['u1', 1000], ['u3', 100]]);
  assert.equal(r.results.a2.error, 'noFunds');
  assert.equal(r.results.a4, undefined, 'an account of another alliance is not donated');
  assert.deepEqual(donated, [['a1', 1000], ['a3', 100]]);
  assert.equal(svc.tk.a1, 4000);
  assert.deepEqual(logs.map(l => l.code), ['al.donateStart', 'al.donateDone']);
  assert.equal(svc.busy, null);
  assert.equal(f.st.open, 0);
});

test('alliance: buildings cost, order rule and leader-only upgrade', async () => {
  const b = buildingsOf({ administrativeCenterLevel: 2, skyscraperLevel: 1, equipmentCenterLevel: 1, strategyCenterLevel: 5, funds: 12000, contributionPoints: 1500 });
  const by = Object.fromEntries(b.map(x => [x.type, x]));
  assert.deepEqual(by.SKYSCRAPER.cost, { funds: 10000, contribution: 2000 });
  assert.equal(by.SKYSCRAPER.block, 'contribution');
  assert.equal(by.STRATEGY_CENTER.block, 'max');
  assert.equal(by.ADMINISTRATIVE_CENTER.effect.value, 35);
  const c = buildingsOf({ administrativeCenterLevel: 2, skyscraperLevel: 1, equipmentCenterLevel: 1, strategyCenterLevel: 1, funds: 1e6, contributionPoints: 1e6 });
  assert.equal(c.find(x => x.type === 'ADMINISTRATIVE_CENTER').block, 'order');
  assert.equal(c.find(x => x.type === 'SKYSCRAPER').block, null);

  GameSocket._resetKicks();
  const f = fakeGame();
  const { svc } = service(f);
  await svc.scan();
  const r = await svc.upgrade('A', 'SKYSCRAPER');
  assert.equal(r.level, 2);
  assert.deepEqual(f.st.upgrades, ['SKYSCRAPER']);
  await assert.rejects(svc.upgrade('B', 'SKYSCRAPER'), /only the leader/i);
  assert.deepEqual(f.st.upgrades, ['SKYSCRAPER'], 'nothing sent without a leader');
  assert.equal(svc.infos.A.upgrader, 'a1');
});

test('alliance: join requests through Council; accept one by one, stops when full; reject all', async () => {
  GameSocket._resetKicks();
  const f = fakeGame();
  const { svc, logs } = service(f);
  await svc.scan();
  // only plain members of ours: no read, nothing sent
  svc.alliances.push({ allianceId: 'C', name: 'Gamma', members: [{ accountId: 'a5', userId: 'u5', role: 'member', isLeader: false }] });
  await assert.rejects(svc.readRequests('C'), /none of our accounts/i);
  await assert.rejects(svc.answerRequests('C', ['r1'], true), /none of our accounts/i);
  svc.alliances.pop();
  // Beta: a4 is Council -> may
  const list = await svc.readRequests('B');
  assert.deepEqual(list.map(q => [q.id, q.teamName]), [['r1', 'T1'], ['r2', 'T2'], ['r3', 'T3']]);
  await svc.readInfo('B');
  assert.equal(svc.infos.B.capacity, 30); assert.equal(svc.infos.B.memberCount, 28);
  const r = await svc.answerRequests('B', ['r1', 'r2', 'r3'], true);
  assert.deepEqual(f.st.accepted, ['r1', 'r2']);
  assert.equal(r.full, true); assert.equal(r.results.r3.error, 'full');
  assert.ok(logs.some(l => l.code === 'al.acceptDone'));
  const left = await svc.readRequests('B');
  assert.deepEqual(left.map(q => q.id), ['r3']);
  await svc.answerRequests('B', ['r3'], false);
  assert.equal(f.st.rejectAll, 1, 'every request: the game\'s reject all');
});

test('alliance: points of every account, members from one read per alliance', async () => {
  GameSocket._resetKicks();
  const f = fakeGame();
  const { svc } = service(f);
  const p = await svc.readPoints();
  assert.deepEqual(p.rows.map(r => [r.accountId, r.alliance, r.points, r.contribution]), [
    ['a1', 'Alpha', 12, 40], ['a2', 'Alpha', 3, 5], ['a3', 'Alpha', 0, 0], ['a4', 'Beta', 7, 2], ['a5', null, null, null]]);
  assert.equal(f.st.open, 0);
});
