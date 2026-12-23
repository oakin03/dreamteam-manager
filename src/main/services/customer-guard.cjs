'use strict';
// Müşteri (customer) accounts (user 2026-12-12): a fixed account role whose accounts must not gain
// XP. Every feature that plays a match or collects a reward is off for them unless switched on on
// the Müşteri page; Daily Reward (no XP in its 6 tiers), Daily Sign-in, 600-Day Sign In and tournament registration
// (user 2026-12-24) are on.
// The switches are NOT saved: every launch starts from the defaults (user rule).
// Auto Play is never started on them by a bulk start ("start all", roles, schedules); only their own
// Play button starts it.
//
// A singleton: services ask `allows(accountId, key)`; until main calls configure() (Full edition
// only) everything is allowed, so the other editions behave as before. GameSocket also asks
// `blockedEvent(event, userId)` before it sends a game event: the safety net for every page.
const FEATURES = [
  { key: 'dailyReward', def: true, events: ['dailyRewards:claim'] },
  { key: 'signIn', def: true, events: ['claimSignInReward', 'startDailySignIn'] },
  { key: 'signIn600', def: true, events: [] },
  { key: 'tasks', def: false, events: ['claimDailyTaskReward', 'claimAllDailyTaskRewards'] },
  { key: 'friendly', def: false, events: ['createFM', 'joinFM'] },
  { key: 'group', def: false, events: ['createParty', 'joinParty', 'findPartyMatch'] },
  { key: 'tournament', def: true, events: ['registerMultiplayer'] },
  { key: 'pvp', def: false, events: ['findPvpMatch'] },
  { key: 'tower', def: false, events: ['playTowerChallengeMatch'] },
  { key: 'goup', def: false, events: ['findGoUpMatch'] },
  { key: 'proving', def: false, events: ['playDailyBossMatch', 'playBackToPeakMatch', 'playProfessionalMatch', 'playHOFMatch', 'playHonorWayMatch', 'playLegacyWayMatch'] },
  { key: 'big3', def: false, events: ['big3:startTraining', 'big3:finishTraining', 'superBig3:startTraining', 'superBig3:finishTraining'] },
  { key: 'ots', def: false, events: ['registerOtsSimulation'] },
  { key: 'quiz', def: false, events: ['quiz:start', 'quiz:submitAnswer', 'quiz:claimRewards'] },
  { key: 'slot', def: false, events: ['dailySlot:spin'] },
  { key: 'cheer', def: false, events: ['useCheer'] },
  { key: 'draft', def: false, events: ['joinDraftSlot', 'signDraftPlayer'] },
  { key: 'donate', def: false, events: ['alliance:donate'] }
];
const ROLE_ID = 'customer';
const ROLE_DEF = { id: ROLE_ID, name: 'Müşteri', color: '#1c2024' };
const RUN_AT = { h: 19, m: 12 }; // Daily Sign-in + 600-Day Sign In, once a day (local time)
const EVENT_KEY = new Map(FEATURES.flatMap(f => f.events.map(e => [e, f.key])));
const defaults = () => Object.fromEntries(FEATURES.map(f => [f.key, f.def]));

let ctx = null;            // { store, activity, onChanged, signIns }
let toggles = defaults();
let timer = null;
let lastRunDay = null;
let run = null;            // { at, done, total, running, results: {accountId: {signIn, signIn600, error}} }

function configure(options) {
  ctx = options;
  cache = null;
  toggles = defaults();
  migrate();
  schedule();
}

// The role used to be a custom one named "Müşteri": its accounts move to the fixed role.
function migrate() {
  const { store } = ctx;
  const settings = store.getSettings() || {};
  const defs = Array.isArray(settings.accountRoleDefs) ? settings.accountRoleDefs : null;
  const old = (defs || []).filter(d => d.id !== ROLE_ID && /^(müşteri|musteri|customer)$/i.test(String(d.name || '').trim()));
  const oldIds = new Set(old.map(d => d.id));
  if (oldIds.size) {
    const accounts = store.getAccounts();
    let changed = false;
    for (const a of accounts) if (oldIds.has(a.role)) { a.role = ROLE_ID; changed = true; }
    if (changed) store.saveAccounts(accounts);
  }
  if (defs && (oldIds.size || !defs.some(d => d.id === ROLE_ID))) {
    const color = old[0]?.color || defs.find(d => d.id === ROLE_ID)?.color || ROLE_DEF.color;
    const next = defs.filter(d => !oldIds.has(d.id) && d.id !== ROLE_ID);
    next.push({ ...ROLE_DEF, color });
    store.saveSettings({ ...settings, accountRoleDefs: next });
  }
}

// read often (every game event of a switched-off feature, every filter): kept for 2 s
let cache = null;
function current() {
  const now = Date.now();
  if (cache && now - cache.at < 2000) return cache;
  const prof = ctx.store.getAccountProfile?.() || {};
  const ids = (ctx.store.getAccounts() || []).filter(a => a.role === ROLE_ID && a.id !== prof.realMainAccountId && a.id !== prof.secondMainId).map(a => a.id);
  const users = prof.accounts || {};
  cache = { at: now, ids, set: new Set(ids), userIds: new Set(ids.map(id => String(users[id]?.userId || '')).filter(Boolean)) };
  return cache;
}
function customerIds() { return ctx ? current().ids : []; }
function isCustomer(id) { return Boolean(ctx) && current().set.has(id); }
function allows(id, key) { return !ctx || Boolean(toggles[key]) || !isCustomer(id); }
// ids without the customers a switch keeps out; `taskName` writes one line when some were left out
function filter(ids, key, taskName = null) {
  if (!ctx) return ids;
  const cust = current().set;
  const out = (ids || []).filter(id => toggles[key] || !cust.has(id));
  const left = (ids || []).length - out.length;
  if (left && taskName) note(taskName, left);
  return out;
}
// bulk Auto Play starts never take a customer (only its own Play button)
function withoutCustomers(ids, taskName = null) {
  if (!ctx) return ids;
  const cust = current().set;
  const out = (ids || []).filter(id => !cust.has(id));
  const left = (ids || []).length - out.length;
  if (left && taskName) note(taskName, left);
  return out;
}
function note(taskName, n) {
  ctx.activity?.add?.({ level: 'info', accountId: null, accountName: null, taskName, code: 'cu.skipped', params: { n }, message: `${n} Müşteri account(s) left out (Müşteri page)` });
}

// GameSocket's check: the event of a switched-off feature for a customer's user id
function blockedEvent(event, userId) {
  if (!ctx || !userId) return null;
  const key = EVENT_KEY.get(event);
  if (!key || toggles[key]) return null;
  return current().userIds.has(String(userId)) ? `Müşteri account: “${key}” is switched off (Müşteri page)` : null;
}

function set(key, value) {
  if (!(key in toggles)) throw new Error(`Unknown switch: ${key}`);
  toggles = { ...toggles, [key]: Boolean(value) };
  ctx?.onChanged?.();
  if ((key === 'signIn' || key === 'signIn600') && value && pastRunTime()) runSignIns().catch(() => {});
  return snapshot();
}

const dayOf = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
function pastRunTime(now = new Date()) { return now.getHours() * 60 + now.getMinutes() >= RUN_AT.h * 60 + RUN_AT.m; }
function nextRunAt(now = new Date()) {
  const t = new Date(now); t.setHours(RUN_AT.h, RUN_AT.m, 0, 0);
  if (t <= now) t.setDate(t.getDate() + 1);
  return t;
}
// 19:12 every day; opened later than that, the day's run is done a minute after the start
function schedule() {
  clearTimeout(timer);
  const now = new Date();
  const wait = pastRunTime(now) && lastRunDay !== dayOf(now) ? 60 * 1000 : nextRunAt(now) - now;
  timer = setTimeout(async () => { await runSignIns().catch(() => {}); schedule(); }, Math.max(1000, wait));
  timer.unref?.();
}

async function runSignIns() {
  if (!ctx?.signIns || run?.running) return run;
  const ids = customerIds();
  lastRunDay = dayOf(new Date());
  const steps = { signIn: toggles.signIn, signIn600: toggles.signIn600 };
  if (!ids.length || (!steps.signIn && !steps.signIn600)) return run;
  run = { at: new Date().toISOString(), done: 0, total: ids.length, running: true, results: {} };
  ctx.onChanged?.();
  ctx.activity?.add?.({ level: 'info', taskName: 'Müşteri', code: 'cu.start', params: { n: ids.length }, message: `Müşteri: Daily Sign-in / 600-Day Sign In started · ${ids.length} account(s)` });
  let ok = 0; const failed = [];
  for (const id of ids) {
    try { run.results[id] = await ctx.signIns(id, steps); ok++; }
    catch (error) { run.results[id] = { error: error.message }; failed.push(`${ctx.store.getAccounts().find(a => a.id === id)?.name || id}: ${error.message}`); }
    run.done++; ctx.onChanged?.();
  }
  run.running = false;
  ctx.activity?.add?.({ level: failed.length ? 'warning' : 'success', taskName: 'Müşteri', code: 'cu.done', params: { ok, failed: failed.length, errors: failed.join(' · ') }, message: `Müşteri: sign-ins done · ${ok} ok${failed.length ? ` · ${failed.length} failed: ${failed.join(' · ')}` : ''}` });
  ctx.onChanged?.();
  return run;
}

function snapshot() {
  return { toggles: { ...toggles }, defaults: defaults(), keys: FEATURES.map(f => f.key), ids: customerIds(), run, nextAt: nextRunAt().toISOString(), runAt: `${RUN_AT.h}:${String(RUN_AT.m).padStart(2, '0')}` };
}

function shutdown() { clearTimeout(timer); timer = null; }

module.exports = { configure, allows, filter, withoutCustomers, isCustomer, customerIds, blockedEvent, set, snapshot, runSignIns, shutdown, FEATURES, ROLE_ID, _reset: () => { ctx = null; cache = null; toggles = defaults(); run = null; lastRunDay = null; shutdown(); } };
