// Alliance power, counted by us (docs/KADRO-DUZENLEME.md): every member's starters + bench
// totalOffense / totalDefense. A team whose salaries are over its cap counts only its starters (the bench
// there is left over from an unfinished job, user 2026-12-26); the leader (main) always counts whole.
// Read-only, no sign-in. Usage: node scripts/alliance-power.cjs <alliance name> [label]
// Prints the totals, the rank they would have and the 32nd / 25th alliance of the game's list.
const io = require('socket.io-client');
const [name, label = ''] = process.argv.slice(2);
if (!name) { console.error('usage: node scripts/alliance-power.cjs <alliance name> [label]'); process.exit(1); }
const s = io('https://dreamteamph.com', { path: '/socket/', transports: ['websocket'], reconnection: false });
const call = (ev, p, reply) => new Promise(r => {
  const t = setTimeout(() => { s.off(reply, on); r(null); }, 20000);
  const on = d => { clearTimeout(t); s.off(reply, on); r(d); };
  s.on(reply, on); s.emit(ev, p);
});
const sum = (list, key) => list.reduce((t, p) => t + (Number(p[key]) || 0), 0);
s.on('connect', async () => {
  const ranks = (await call('getAllianceRankings', undefined, 'allianceRankingsList')) || [];
  ranks.sort((a, b) => a.ranking - b.ranking);
  const me = ranks.find(a => String(a.allianceName).toLowerCase() === name.toLowerCase());
  if (!me) { console.error('alliance not found'); process.exit(1); }
  const reply = await call('getAllianceMembers', { allianceId: me.allianceId }, 'allianceMembers');
  const members = Array.isArray(reply) ? reply : reply?.members || [];
  let offense = 0, defense = 0; const teams = [];
  for (const m of members) {
    let ti = null;
    for (let i = 0; i < 3 && !ti; i++) ti = await call('getTeamInfo', { userId: m.id }, 'teamInfoData');
    const all = [...(ti?.players?.starters || []), ...(ti?.players?.bench || [])];
    const salary = sum(all, 'signedSalary');
    const over = salary > Number(ti?.salaryCap);
    const counted = over && !m.isLeader ? (ti?.players?.starters || []) : all;
    const o = sum(counted, 'totalOffense'), d = sum(counted, 'totalDefense');
    offense += o; defense += d;
    teams.push({ name: m.name, offense: o, defense: d, salary, cap: ti?.salaryCap, over, players: all.length });
  }
  const power = offense + defense;
  const out = {
    at: new Date().toISOString(), label, members: members.length, offense, defense, power,
    rankByOurCount: ranks.filter(a => a.totalPower > power).length + 1,
    game: { power: me.totalPower, rank: me.ranking }, rank32: ranks[31]?.totalPower, rank25: ranks[24]?.totalPower,
    overCap: teams.filter(t => t.over).map(t => `${t.name} ${t.salary}/${t.cap}`)
  };
  console.log(JSON.stringify(out, null, 1));
  if (process.env.TEAMS) console.log(JSON.stringify(teams, null, 1));
  process.exit(0);
});
