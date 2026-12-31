const { GameSocket } = require('./game-socket.cjs');
const { eachAtOnce, WIDE } = require('./wide.cjs');

// Equipment for one account at a time over the game's /socket/: bag (equipment +
// materials), Strengthen Equipment (convert, craft, enchant, enhance, refine) and
// Item Collection (register sets, prepare a set: craft → enhance → register).
// Every write is followed by the server's own numbers, never by a guess.
const RARITIES = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];
// The game takes at most 100 at once for a convert or a craft (user 2026-10-31).
const MAX_PER_ACTION = 100;
const GEAR_TYPES = ['JERSEY', 'PANTS', 'SLEEVES', 'HEADBAND', 'SHOES'];
const CALC_URL = 'https://www.dreamteamph.com/api/enhancement/calculate';
const MAX_ENHANCE_ATTEMPTS = 300;
// Game update 2026-12: the enhance cap went from +12 to +20 (+10% per level). Refine Stones per try
// depend on the level being reached: +1..+12 cost 1, +13..+15 cost 10, +16..+20 cost 15.
const MAX_ENHANCE_LEVEL = 20;
const enhanceStoneCost = level => (level <= 12 ? 1 : level <= 15 ? 10 : 15);
// Stones the climb from +from to +to costs at the very least (every try that succeeds; a failed try costs the same again).
const stonesToClimb = (from, to) => { let n = 0; for (let l = Math.max(0, Number(from) || 0) + 1; l <= Math.min(MAX_ENHANCE_LEVEL, Number(to) || 0); l++) n += enhanceStoneCost(l); return n; };
// Minimum time between two writes; the game's cooldown is ~2 s for enhance.
const WRITE_GAP_MS = { 'enhance:item': 2100, 'refine:item': 2100, enchantItem: 2100 };
const DEFAULT_WRITE_GAP_MS = 1100;
const TIMEOUT_MS = 20000;

function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => { clearTimeout(timer); reject(abortError()); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function abortError() { const e = new Error('Aborted'); e.name = 'AbortError'; return e; }
const titleCase = s => s.charAt(0) + s.slice(1).toLowerCase();
const isGear = item => GEAR_TYPES.includes(item?.type);

// Fabric / Refine Stone / Refine Ore / Scroll of Enhancement counts.
function materialSummary(inventory) {
  const fabric = {}; const stone = {};
  let ore = 0; let scroll = 0;
  const other = [];
  for (const row of inventory || []) {
    const item = row.item || {};
    if (item.type !== 'MATERIAL') continue;
    const q = Number(row.quantity) || 0;
    if (/ Fabric$/.test(item.name) && RARITIES.includes(item.rarity)) fabric[item.rarity] = (fabric[item.rarity] || 0) + q;
    else if (/ Refine Stone$/.test(item.name) && RARITIES.includes(item.rarity)) stone[item.rarity] = (stone[item.rarity] || 0) + q;
    else if (item.name === 'Refine Ore') ore += q;
    else if (item.name === 'Scroll of Enhancement') scroll += q;
    else other.push({ name: item.name, rarity: item.rarity, quantity: q });
  }
  return { fabric, stone, ore, scroll, other };
}

function gearRows(data) {
  const owner = new Map();
  for (const [index, p] of (data?.players || []).entries()) {
    for (const slot of ['headband', 'jersey', 'pants', 'shoes', 'sleeves']) {
      const id = p[`${slot}InventoryId`];
      if (id) owner.set(id, { name: p.player?.visualName || p.player?.name || '', index });
    }
  }
  return (data?.inventory || []).filter(r => isGear(r.item)).map(r => ({
    id: r.id,
    itemId: r.itemId,
    name: r.item.name,
    type: r.item.type,
    rarity: r.item.rarity,
    icon: r.item.icon,
    level: Number(r.level) || 0,
    refine: Number(r.refineLevel) || 0,
    enchantPct: Number(r.enchantPct) || 0,
    enchantOffense: Number(r.enchantOffense) || 0,
    enchantDefense: Number(r.enchantDefense) || 0,
    hasEnchant: Boolean(r.enchantPct || r.enchantOffense || r.enchantDefense),
    offense: Number(r.item.offenseBoost) || 0,
    defense: Number(r.item.defenseBoost) || 0,
    equipped: Boolean(r.isEquipped),
    equippedBy: owner.get(r.id)?.name || null,
    playerIndex: owner.get(r.id)?.index ?? null, // roster order, as the game lists players
    exclusive: r.item.exclusivePlayerId ? true : false
  }));
}

function recipeRows(recipes) {
  return (recipes || []).map(r => ({
    id: r.id,
    resultItemId: r.resultItemId,
    name: r.resultItem?.name,
    type: r.resultItem?.type,
    rarity: r.resultItem?.rarity,
    exclusive: Boolean(r.resultItem?.exclusivePlayerId),
    ingredients: (r.ingredients || []).map(i => ({ itemId: i.materialId, name: i.material?.name, type: i.material?.type, rarity: i.material?.rarity, quantity: i.quantity, level: isGear(i.material) ? i.requiredLevel || 0 : 0 }))
  }));
}

function collectionRows(collections) {
  return (collections || []).map(c => ({
    id: c.id,
    name: c.name,
    description: c.description,
    bonus: { pts: c.ptsPct, ast: c.astPct, reb: c.rebPct, stl: c.stlPct, blk: c.blkPct },
    items: (c.items || []).map(i => ({ slot: i.slot, minLevel: i.minLevel || 0, itemId: i.item?.id, name: i.item?.name, rarity: i.item?.rarity, icon: i.item?.icon })),
    completed: Boolean(c.isCompleted),
    registered: c.registeredSlots || [],
    available: c.availableSlots || []
  }));
}

// What preparing a set needs. Owned, unequipped gear is used first (the game never
// registers equipped gear); missing pieces are crafted, recursively for gear made
// from other gear (All-Star +12 → Legend's). Returns steps or the missing materials.
function planCollection(collection, gear, recipes, materials) {
  const free = gear.filter(g => !g.equipped).map(g => ({ ...g }));
  const used = new Set();
  const need = {}; // material name -> quantity
  const steps = [];
  const recipeFor = itemId => recipes.find(r => r.resultItemId === itemId);
  const missing = [];

  function obtain(itemId, name, level, depth) {
    if (depth > 4) { missing.push({ name, reason: 'depth' }); return null; }
    // The game registers a piece only at exactly the set's + level (a +5 does not
    // count for +4), so higher copies are skipped; lower ones are enhanced up to it.
    const copies = free.filter(g => g.itemId === itemId && !used.has(g.id));
    const ready = copies.find(g => g.level === level);
    if (ready) { used.add(ready.id); return { kind: 'owned', id: ready.id, name, level: ready.level }; }
    const lower = copies.filter(g => g.level < level).sort((a, b) => b.level - a.level)[0];
    if (lower) {
      used.add(lower.id);
      steps.push({ kind: 'enhance', ref: lower.id, name, from: lower.level, to: level, rarity: lower.rarity });
      return { kind: 'enhanced', id: lower.id, name, level };
    }
    const recipe = recipeFor(itemId);
    if (!recipe) { missing.push({ name, reason: 'noRecipe' }); return null; }
    const ref = `craft:${steps.length}:${itemId}`;
    for (const ing of recipe.ingredients) {
      if (isGear({ type: ing.type })) {
        const part = obtain(ing.itemId, ing.name, ing.level, depth + 1);
        if (!part) return null;
      } else {
        need[ing.name] = (need[ing.name] || 0) + ing.quantity;
      }
    }
    steps.push({ kind: 'craft', ref, recipeId: recipe.id, itemId, name, rarity: recipe.rarity });
    if (level > 0) steps.push({ kind: 'enhance', ref, name, from: 0, to: level, rarity: recipe.rarity });
    return { kind: 'crafted', ref, name, level };
  }

  const pieces = [];
  for (const it of collection.items) {
    if (collection.registered.includes(it.slot)) continue;
    const got = obtain(it.itemId, it.name, it.minLevel, 0);
    pieces.push({ slot: it.slot, name: it.name, minLevel: it.minLevel, source: got?.kind || 'missing' });
  }
  const owned = name => {
    const m = name.match(/^(\w+) (Fabric|Refine Stone)$/);
    if (m && RARITIES.includes(m[1].toUpperCase())) return (m[2] === 'Fabric' ? materials.fabric : materials.stone)[m[1].toUpperCase()] || 0;
    return (materials.other.find(o => o.name === name)?.quantity) || 0;
  };
  const short = Object.entries(need).filter(([n, q]) => owned(n) < q).map(([n, q]) => ({ name: n, need: q, have: owned(n) }));
  // Refine Stones: every + level costs at least its tier price (1 up to +12, 10 for +13..+15, 15 for
  // +16..+20; a failed try costs the same again). Fewer stones than the climb needs cannot work, so nothing is crafted for it (user 2026-11-27: the sets after
  // the stones ran out still crafted and tried)
  const climb = {};
  for (const st of steps) if (st.kind === 'enhance' && st.rarity) climb[st.rarity] = (climb[st.rarity] || 0) + stonesToClimb(st.from, st.to);
  for (const [rarity, levels] of Object.entries(climb)) {
    const have = materials.stone ? (materials.stone[String(rarity).toUpperCase()] || 0) : null;
    if (have != null && have < levels) short.push({ name: `${rarity.charAt(0).toUpperCase()}${rarity.slice(1).toLowerCase()} Refine Stone`, need: levels, have });
  }
  return { pieces, steps, materials: need, short, missing, ok: !missing.length && !short.length };
}

class EquipmentService {
  constructor({ store, activity, sessions, onChanged, createSocket, fetchImpl = (...a) => fetch(...a), writeGapScale = 1 }) {
    this.writeGapScale = writeGapScale;
    this.store = store;
    this.activity = activity;
    this.sessions = sessions;
    // The page gets the equipment state only when this revision moved.
    this.revision = 0;
    this.onChanged = () => { this.revision++; onChanged?.(); };
    this.createSocket = createSocket;
    this.fetch = fetchImpl;
    this.conn = null;
    this.userId = null;
    this.accountId = null;
    this.raw = null;           // last equipment:userPlayerAndInventory
    this.recipes = null;       // raw recipes (same for everyone)
    this.collections = null;
    this.refineConfig = null;
    this.state = { status: 'closed', step: null, stepParams: {}, error: null, job: null, scannedAt: null, lastResult: null, eventRewards: 0 };
    this.controller = null;
    this.queue = Promise.resolve();
  }

  snapshot() {
    const gear = this.raw ? gearRows(this.raw) : [];
    return {
      ...this.state,
      accountId: this.accountId,
      gear,
      materials: this.raw ? materialSummary(this.raw.inventory) : null,
      hasRecipes: Boolean(this.recipes),
      collections: this.collections ? collectionRows(this.collections) : [],
      roster: this.raw ? rosterRows(this.raw) : [],
      refineConfig: this.refineConfig,
      batch: this.batch ? { running: this.batch.running, mode: this.batch.mode, total: this.batch.total, done: this.batch.done, account: this.batch.account, results: this.batch.results.slice(-200) } : null
    };
  }

  _set(patch) { Object.assign(this.state, patch); this.onChanged?.(); }

  _account() {
    const account = this.store.getAccounts().find(a => a.id === this.accountId);
    if (!account) throw new Error('Account not found.');
    return account;
  }

  _log(level, code, params, message) {
    const account = this.store.getAccounts().find(a => a.id === this.accountId);
    this.activity.add({ level, accountId: this.accountId, accountName: account?.name || '', taskName: 'Equipment', code, params, message });
  }

  // One operation at a time; a new one waits for the previous to finish.
  _exclusive(job, fn) {
    const run = async () => {
      this.controller = new AbortController();
      this._set({ job, error: null });
      try {
        return await fn(this.controller.signal);
      } catch (error) {
        if (error?.name === 'AbortError') { this._log('warning', 'eq.stopped', {}, 'Equipment job stopped'); return { stopped: true }; }
        this._set({ error: error.message });
        this._log('error', 'eq.failed', { error: error.message }, `Equipment error: ${error.message}`);
        throw error;
      } finally {
        this.controller = null;
        this._set({ job: null, step: null, stepParams: {} });
      }
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => {});
    return result;
  }

  stop() { this.controller?.abort(); return true; }

  recipeList() { return this.recipes ? recipeRows(this.recipes) : []; }

  async open(accountId) {
    if (this.accountId !== accountId) await this.close();
    this.accountId = accountId;
    return this.scan();
  }

  async close() {
    this.stop();
    try { this.conn?.close(); } catch {}
    this.conn = null; this.userId = null; this.raw = null; this.collections = null; this.accountId = null;
    this.state = { status: 'closed', step: null, stepParams: {}, error: null, job: null, scannedAt: null, lastResult: null, eventRewards: 0 };
    this.onChanged?.();
    return true;
  }

  shutdown() { return this.close(); }

  async _connect(signal) {
    if (this.conn?.socket?.connected) return this.conn;
    try { this.conn?.close(); } catch {}
    const account = this._account();
    this._set({ step: 'login' });
    const session = await this.sessions.get(account, { owner: 'equipment' });
    const conn = await GameSocket.open({ createSocket: this.createSocket, cookie: session.cookieHeader, signal });
    // The bag and every write answer only on a socket registered as the user.
    await conn.register(session.userId, { signal, owner: 'Equipment' });
    this.conn = conn; this.userId = session.userId;
    return conn;
  }

  async _call(event, payload, reply, signal, timeoutMs = TIMEOUT_MS, errorEvents = []) {
    const conn = await this._connect(signal);
    return conn.call(event, payload, reply, { signal, timeoutMs, errorEvents });
  }

  // Writes have a short cooldown. The game answers a too-early write on a separate
  // error event ("enhance:itemError" {error:"Please wait 2 seconds…", retryAfter:2}),
  // so those are listened to as well; writes are also spaced by the known gap.
  async _write(event, payload, reply, signal) {
    const errorEvents = [`${event}Error`, `${event}:error`, `${event.split(':')[0]}:error`, `${reply}Error`];
    const gap = (WRITE_GAP_MS[event] ?? DEFAULT_WRITE_GAP_MS) * this.writeGapScale;
    for (let attempt = 0; ; attempt++) {
      const wait0 = (this.lastWriteAt || 0) + gap - Date.now();
      if (wait0 > 0) await sleep(wait0, signal);
      const r = await this._call(event, payload, reply, signal, TIMEOUT_MS, [...new Set(errorEvents)]);
      this.lastWriteAt = Date.now();
      const text = String(r?.message || r?.error || '');
      const wait = r?.retryAfter ?? Number(text.match(/please wait (\d+)/i)?.[1]);
      if (r?.success === false && Number.isFinite(wait) && attempt < 8) {
        await sleep(wait * 1000 + 250, signal);
        continue;
      }
      return r;
    }
  }

  async _loadInventory(signal) {
    const data = await this._call('equipment:getUserPlayerAndInventory', { userId: this.userId }, 'equipment:userPlayerAndInventory', signal);
    if (!Array.isArray(data?.inventory)) throw new Error('The bag could not be read.');
    // the account level decides the highest quality its players can wear (rarityCap)
    const lv = Number(this.store.getAccountProfile?.()?.accounts?.[this.accountId]?.level);
    if (Number.isFinite(lv) && lv > 0) data.accountLevel = lv;
    this.raw = data;
    return data;
  }

  async _loadCollections(signal) {
    const data = await this._call('collection:getData', { userId: this.userId }, 'collection:data', signal);
    if (!Array.isArray(data?.collections)) throw new Error('Collections could not be read.');
    this.collections = data.collections;
    return data;
  }

  scan() {
    return this._exclusive('scan', async signal => {
      const started = Date.now();
      this._set({ status: 'scanning', step: 'login' });
      await this._connect(signal);
      this._set({ step: 'bag' });
      await this._loadInventory(signal);
      this._set({ step: 'collections' });
      await this._loadCollections(signal);
      if (!this.recipes) {
        this._set({ step: 'recipes' });
        const recipes = await this._call('craft:getCraftingRecipes', undefined, 'craft:craftingRecipes', signal);
        if (Array.isArray(recipes)) this.recipes = recipes;
      }
      if (!this.refineConfig) {
        const cfg = await this._call('refine:getConfig', {}, 'refine:configSuccess', signal).catch(() => null);
        this.refineConfig = cfg?.configs || null;
      }
      const gear = gearRows(this.raw);
      const m = materialSummary(this.raw.inventory);
      const sets = collectionRows(this.collections);
      this._set({ status: 'ready', scannedAt: new Date().toISOString() });
      this._log('success', 'eq.scanned', {
        gear: gear.length, equipped: gear.filter(g => g.equipped).length, ore: m.ore, scroll: m.scroll,
        sets: sets.filter(s => s.completed).length, total: sets.length, seconds: Math.round((Date.now() - started) / 100) / 10
      }, `Equipment scanned · ${gear.length} gear · ${sets.filter(s => s.completed).length}/${sets.length} sets`);
      return this.snapshot();
    });
  }

  _requireOpen() { if (!this.accountId) throw new Error('Select an account first.'); }

  convert(rarity, conversions) {
    this._requireOpen();
    const n = Math.max(1, Math.min(MAX_PER_ACTION, Math.floor(Number(conversions) || 0)));
    if (!RARITIES.includes(rarity)) throw new Error('Unknown rarity.');
    return this._exclusive('convert', async signal => {
      this._set({ step: 'convert', stepParams: { rarity, count: n } });
      const r = await this._write('convert:convertFabricToStone', { userId: this.userId, rarity, conversions: n }, 'convert:convertFabricToStoneResult', signal);
      if (!r?.success) throw new Error(r?.message || r?.error || 'Convert refused');
      this._log('success', 'eq.converted', { rarity: titleCase(rarity), fabric: n * 5, stone: n, left: r.updatedFabricItems?.[0]?.quantity ?? '?', stones: r.refineStoneItem?.quantity ?? '?' }, r.message);
      await this._loadInventory(signal);
      this._set({ lastResult: { kind: 'convert', ok: true, message: r.message } });
      return r;
    });
  }

  // Equipment or material recipe, `count` times (material upgrades are 10:1 / 4:1).
  craft(recipeId, count = 1) {
    this._requireOpen();
    const n = Math.max(1, Math.min(MAX_PER_ACTION, Math.floor(Number(count) || 1)));
    return this._exclusive('craft', async signal => this._craft(recipeId, n, signal));
  }

  async _craft(recipeId, n, signal) {
    const recipe = recipeRows(this.recipes).find(r => r.id === recipeId);
    if (!recipe) throw new Error('Recipe not found.');
    this._set({ step: 'craft', stepParams: { name: recipe.name, count: n } });
    const before = new Set((this.raw?.inventory || []).map(r => r.id));
    let r;
    if (n === 1) {
      r = await this._write('craft:craftItem', { recipeId }, 'craft:craftItemResult', signal);
    } else {
      r = await this._write('craft:bulkCraftItems', { recipeIds: Array(n).fill(recipeId) }, 'craft:bulkCraftResult', signal);
    }
    if (!r?.success) throw new Error(r?.message || r?.error || 'Craft refused');
    this._log('success', 'eq.crafted', { name: recipe.name, count: n }, `Crafted ${n} × ${recipe.name}`);
    await this._loadInventory(signal);
    this._set({ lastResult: { kind: 'craft', ok: true, message: r.message || `${n} × ${recipe.name}` } });
    const created = r.craftedItem?.id || (this.raw.inventory.find(x => !before.has(x.id) && x.itemId === recipe.resultItemId)?.id) || null;
    return { ...r, createdId: created };
  }

  _gear(inventoryId) {
    const g = gearRows(this.raw).find(x => x.id === inventoryId);
    if (!g) throw new Error('Item not found in the bag.');
    return g;
  }

  enchant(inventoryId) {
    this._requireOpen();
    return this._exclusive('enchant', async signal => {
      const g = this._gear(inventoryId);
      this._set({ step: 'enchant', stepParams: { name: g.name } });
      const r = await this._write('enchantItem', { userId: this.userId, inventoryId }, 'enchantItemResult', signal);
      if (!r?.success) throw new Error(r?.message || r?.error || 'Enchant refused');
      const u = r.updatedInventory || {};
      this._log('success', 'eq.enchanted', { name: g.name, pct: u.enchantPct ?? 0, off: u.enchantOffense ?? 0, def: u.enchantDefense ?? 0, scroll: r.updatedScroll?.quantity ?? '?' }, `${g.name} enchanted`);
      await this._loadInventory(signal);
      this._set({ lastResult: { kind: 'enchant', ok: true, id: inventoryId, pct: u.enchantPct, off: u.enchantOffense, def: u.enchantDefense } });
      return r;
    });
  }

  async enhanceRate(inventoryId) {
    const g = this._gear(inventoryId);
    const res = await this.fetch(CALC_URL, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ inventoryId, level: g.level, itemRarity: g.rarity, itemOffense: g.offense, itemDefense: g.defense })
    });
    const body = await res.json().catch(() => ({}));
    return { level: g.level, successRate: body?.successRate ?? null, stats: body?.stats || null };
  }

  // Enhance until +target (or one try when target is null). A failed try keeps
  // the level; the item's refine stone is used either way.
  enhance(inventoryId, target = null) {
    this._requireOpen();
    return this._exclusive('enhance', async signal => this._enhanceTo(inventoryId, target, signal));
  }

  async _enhanceTo(inventoryId, target, signal, { quiet = false } = {}) {
    let g = this._gear(inventoryId);
    const goal = Math.min(MAX_ENHANCE_LEVEL, target == null ? g.level + 1 : Number(target));
    let tries = 0; let fails = 0;
    const startLevel = g.level;
    // Running out of the item's Refine Stone is a normal end, not an error: the run
    // stops and a report says how far it got.
    let noStone = null;
    const stonesLeft = () => { try { return materialSummary(this.raw?.inventory || []).stone[g.rarity] ?? null; } catch { return null; } };
    while (g.level < goal) {
      if (signal.aborted) throw abortError();
      const left = stonesLeft();
      if (left != null && left < enhanceStoneCost(g.level + 1)) { noStone = 'none'; break; }
      if (++tries > MAX_ENHANCE_ATTEMPTS) throw new Error(`Stopped after ${MAX_ENHANCE_ATTEMPTS} tries.`);
      this._set({ step: 'enhance', stepParams: { name: g.name, level: g.level, target: goal, tries, fails } });
      const r = await this._write('enhance:item', { inventoryId, useGodsBlessing: false, godsBlessingInventoryId: null }, 'enhance:itemSuccess', signal);
      this._applyStone(r?.updatedRefineStone);
      if (r?.eventReward) {
        this.state.eventRewards += 1;
        this._log('success', 'eq.eventReward', { reward: describeReward(r.eventReward) }, `Equipment event reward: ${describeReward(r.eventReward)}`);
        await this._loadInventory(signal); // the reward changes the material counts
      }
      if (r?.success && r.updatedInventory) {
        this._applyGear(r.updatedInventory);
        g = this._gear(inventoryId);
        this._log('success', 'eq.enhanced', { name: g.name, level: g.level }, r.message || `${g.name} +${g.level}`);
      } else if (/failed at/i.test(String(r?.message))) {
        fails++;
        this._log('info', 'eq.enhanceFailed', { name: g.name, level: g.level, message: r.message }, r.message);
      } else if (/not enough|insufficient|don.?t have|do not have|no (refine )?stone|out of|required|need/i.test(String(r?.message || r?.error || ''))) {
        noStone = String(r?.message || r?.error);
        break;
      } else {
        throw new Error(r?.message || r?.error || 'Enhance refused');
      }
      if (target == null) break;
    }
    await this._loadInventory(signal);
    g = this._gear(inventoryId);
    this._set({ lastResult: { kind: 'enhance', ok: g.level >= goal, id: inventoryId, name: g.name, from: startLevel, level: g.level, target: goal, tries: noStone && noStone !== 'none' ? tries - 1 : tries, fails, noStone: Boolean(noStone), rarity: g.rarity, at: new Date().toISOString() } });
    if (quiet) { /* the batch writes one summary */ }
    else if (noStone) this._log('info', 'eq.noStone', { name: g.name, from: startLevel, level: g.level, target: goal }, `${g.name}: Refine Stone ran out · +${startLevel} → +${g.level} (target +${goal})`);
    else if (target != null) this._log(g.level >= goal ? 'success' : 'warning', 'eq.enhanceDone', { name: g.name, from: startLevel, level: g.level, tries, fails }, `${g.name} +${startLevel} → +${g.level} · ${tries} tries`);
    return { level: g.level, tries, fails, noStone: Boolean(noStone) };
  }

  _applyGear(updated) {
    const row = this.raw?.inventory?.find(x => x.id === updated.id);
    if (row) Object.assign(row, updated, { item: updated.item || row.item });
    this.onChanged?.();
  }

  _applyStone(updated) {
    if (!updated?.id) return;
    const row = this.raw?.inventory?.find(x => x.id === updated.id);
    if (row) row.quantity = updated.quantity;
  }

  refineDetails(inventoryId) {
    this._requireOpen();
    return this._call('refine:getDetails', { inventoryId }, 'refine:detailsSuccess', null);
  }

  refine(inventoryId) {
    this._requireOpen();
    return this._exclusive('refine', async signal => {
      const g = this._gear(inventoryId);
      this._set({ step: 'refine', stepParams: { name: g.name, level: g.refine } });
      const r = await this._write('refine:item', { inventoryId }, 'refine:itemSuccess', signal);
      if (r?.updatedInventory) this._applyGear(r.updatedInventory);
      const ok = Boolean(r?.success);
      const level = r?.newRefineLevel ?? r?.updatedInventory?.refineLevel ?? g.refine;
      if (!ok && !r?.updatedOre && !r?.updatedInventory) throw new Error(r?.message || r?.error || 'Refine refused');
      this._log(ok ? 'success' : 'warning', ok ? 'eq.refined' : (r?.downgraded ? 'eq.refineDowngraded' : 'eq.refineFailed'), { name: g.name, from: g.refine, level, ore: r?.updatedOre?.quantity ?? '?' }, r?.message || `${g.name} refine ${g.refine} → ${level}`);
      await this._loadInventory(signal);
      this._set({ lastResult: { kind: 'refine', ok, id: inventoryId, from: g.refine, level, downgraded: Boolean(r?.downgraded) } });
      return r;
    });
  }

  registerCollection(collectionId) {
    this._requireOpen();
    return this._exclusive('register', async signal => this._register(collectionId, signal));
  }

  // Without `slot` every ready piece of the set is registered (quickRegister); with a
  // slot only that piece (collection:register, like clicking the piece in the game).
  async _register(collectionId, signal, slot = null) {
    const set = collectionRows(this.collections).find(c => c.id === collectionId);
    if (!set) throw new Error('Set not found.');
    this._set({ step: 'register', stepParams: { name: set.name } });
    const r = slot
      ? await this._write('collection:register', { userId: this.userId, collectionId, slot }, 'collection:registerResult', signal)
      : await this._write('collection:quickRegister', { userId: this.userId, collectionId }, 'collection:registerResult', signal);
    if (!r?.success) throw new Error(r?.message || r?.error || 'Register refused');
    await this._loadCollections(signal);
    await this._loadInventory(signal);
    this._log('success', r.completed ? 'eq.setCompleted' : 'eq.registered', { name: set.name, count: r.registeredCount ?? '?' }, r.message || `${set.name} registered`);
    this._set({ lastResult: { kind: 'register', ok: true, name: set.name, completed: Boolean(r.completed), count: r.registeredCount } });
    return r;
  }

  planCollection(collectionId, slot = null) {
    this._requireOpen();
    if (!this.raw || !this.collections || !this.recipes) throw new Error('Scan first.');
    const set = collectionRows(this.collections).find(c => c.id === collectionId);
    if (!set) throw new Error('Set not found.');
    const piece = slot ? set.items.find(i => i.slot === slot) : null;
    return { set: piece ? `${set.name} · ${piece.name}` : set.name, slot, ...planCollection(onlySlot(set, slot), gearRows(this.raw), recipeRows(this.recipes), materialSummary(this.raw.inventory)) };
  }

  // Craft what is missing, enhance to each piece's level, then register the set.
  // With `slot`: only that piece is made, raised to its level and registered.
  prepareCollection(collectionId, slot = null) {
    this._requireOpen();
    return this._exclusive('prepare', async signal => {
      await this._loadInventory(signal);
      await this._loadCollections(signal);
      const set = collectionRows(this.collections).find(c => c.id === collectionId);
      if (!set) throw new Error('Set not found.');
      if (set.completed) { this._log('info', 'eq.setAlready', { name: set.name }, `${set.name} is already complete`); return { completed: true }; }
      if (slot && set.registered.includes(slot)) { this._log('info', 'eq.setAlready', { name: set.name }, `${set.name} · ${slot} is already registered`); return { completed: false }; }
      const plan = planCollection(onlySlot(set, slot), gearRows(this.raw), recipeRows(this.recipes), materialSummary(this.raw.inventory));
      if (!plan.ok) {
        const text = [...plan.short.map(s => `${s.name} ${s.have}/${s.need}`), ...plan.missing.map(m => m.name)].join(', ');
        // user 2026-12-11: not an error, not even a warning: counted, one summary line for the run
        this._log('info', 'eq.prepareShort', { name: set.name, short: text }, `${set.name} cannot be prepared · missing ${text}`);
        this._set({ lastResult: { kind: 'prepare', ok: false, name: set.name, short: plan.short, missing: plan.missing } });
        return { ok: false, plan };
      }
      this._log('info', 'eq.prepareStart', { name: set.name, crafts: plan.steps.filter(s => s.kind === 'craft').length, enhances: plan.steps.filter(s => s.kind === 'enhance').length }, `Preparing ${set.name}`);
      const made = new Map(); // craft ref -> inventory id
      const total = plan.steps.length;
      for (const [i, step] of plan.steps.entries()) {
        if (signal.aborted) throw abortError();
        this._set({ step: 'prepare', stepParams: { name: set.name, done: i, total } });
        if (step.kind === 'craft') {
          const r = await this._craft(step.recipeId, 1, signal);
          if (!r.createdId) throw new Error(`${step.name} was crafted but not found in the bag.`);
          made.set(step.ref, r.createdId);
        } else {
          const id = made.get(step.ref) || step.ref;
          const er = await this._enhanceTo(id, step.to, signal);
          // the stones ran out: the job went as far as they did (counted, no error line)
          if (er?.noStone) { this._log('info', 'eq.stoneOut', { name: step.name, level: er.level, target: step.to }, `Refine Stone ran out while enhancing ${step.name} (+${er.level} of +${step.to})`); return { ok: false, noStone: true }; }
        }
      }
      if (signal.aborted) throw abortError();
      const r = await this._register(collectionId, signal, slot);
      return { ok: true, completed: Boolean(r.completed) };
    });
  }
}

// Several sets on several accounts at once (user 2026-10-30): every account runs at the
// same time on its own connection (the account open on the page uses this instance, the
// others a worker of their own); each chosen set is registered ('register': the pieces
// already in the bag) or made and registered ('prepare'). A set that cannot be done is
// reported and skipped.
EquipmentService.prototype.batchCollections = async function batchCollections({ accountIds = [], sets = [], mode = 'register' } = {}) {
  if (this.batch?.running) throw new Error('A collection batch is already running.');
  const accounts = [...new Set(accountIds)].filter(id => this.store.getAccounts().some(a => a.id === id));
  if (!accounts.length) throw new Error('Choose at least one account.');
  if (!sets.length) throw new Error('Choose at least one set.');
  const wanted = sets.map(s => ({ id: s.id, name: String(s.name || '').toLowerCase() }));
  const results = [];
  const active = new Set();
  const workers = new Map();
  this.batch = { running: true, mode, total: accounts.length * sets.length, done: 0, account: null, results, stop: false, workers };
  this.onChanged?.();
  const name = id => this.store.getAccounts().find(a => a.id === id)?.name || id;
  const showActive = () => { this.batch.account = [...active].map(name).join(', ') || null; this.onChanged?.(); };
  const runAccount = async accountId => {
    const own = this.accountId === accountId;
    const eq = own ? this : new EquipmentService({ store: this.store, activity: this.activity, sessions: this.sessions, createSocket: this.createSocket, fetchImpl: this.fetch, writeGapScale: this.writeGapScale });
    if (!own) { eq.recipes = this.recipes; workers.set(accountId, eq); }
    active.add(accountId); showActive();
    try {
      if (this.batch.stop) return;
      try { await eq.open(accountId); } catch (error) {
        for (const w of wanted) results.push({ account: name(accountId), set: w.name, result: 'error', detail: error.message });
        this.batch.done += wanted.length;
        return;
      }
      for (const w of wanted) {
        if (this.batch.stop) break;
        // the same set on another account: by id, or by name
        const set = collectionRows(eq.collections).find(c => c.id === w.id) || collectionRows(eq.collections).find(c => c.name.toLowerCase() === w.name);
        const row = { account: name(accountId), set: set?.name || w.name, result: 'skipped', detail: '' };
        try {
          if (!set) row.detail = 'not found';
          else if (set.completed) row.result = 'already';
          else if (mode === 'register') {
            if (!set.available.length) row.detail = 'nothing ready';
            else { const r = await eq.registerCollection(set.id); row.result = r?.stopped ? 'stopped' : r?.completed ? 'completed' : 'registered'; }
          } else {
            const r = await eq.prepareCollection(set.id);
            row.result = r?.stopped ? 'stopped' : r?.ok === false ? 'short' : r?.completed ? 'completed' : 'registered';
            if (r?.ok === false) row.detail = [...r.plan.short.map(s => `${s.name} ${s.have}/${s.need}`), ...r.plan.missing.map(m => m.name)].join(', ');
          }
        } catch (error) { row.result = 'error'; row.detail = error.message; }
        results.push(row);
        this.batch.done++;
        this.onChanged?.();
        if (row.result === 'stopped') this.stopBatch();
      }
    } finally {
      if (!own) { if (!this.recipes && eq.recipes) this.recipes = eq.recipes; await eq.close().catch(() => {}); workers.delete(accountId); }
      active.delete(accountId); showActive();
    }
  };
  try {
    await Promise.all(accounts.map(runAccount));
  } finally {
    const ok = results.filter(r => ['registered', 'completed'].includes(r.result)).length;
    this.activity.add({ level: ok ? 'success' : 'warning', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.batchDone', params: { ok, total: results.length, accounts: accounts.length }, message: `Collections · ${ok}/${results.length} set(s) registered on ${accounts.length} account(s)` });
    this.batch = { ...this.batch, running: false, account: null, workers: null };
    this.onChanged?.();
  }
  return results;
};
EquipmentService.prototype.stopBatch = function stopBatch() {
  if (this.batch) { this.batch.stop = true; for (const w of this.batch.workers?.values() || []) w.stop(); }
  return this.stop();
};

// ---- Roster: equip / unequip (game client 2026-11-13) -----------------------------------
//   equipment:equipItem {playerId, inventoryId, equipmentSlot}   -> equipment:equipmentUpdated
//   equipment:unequipItem {playerId, equipmentSlot}              -> equipment:unequipItemResult
//   equipment:quickEquip {playerId}                              -> equipment:quickEquipResult
//   equipment:unequipSelected {userId, playerId}                 -> equipment:unequipSelectedResult
//   equipment:unequipAll {userId}                                -> equipment:unequipAllResult
const SLOT_KEYS = { HEADBAND: 'headbandInventoryId', JERSEY: 'jerseyInventoryId', SLEEVES: 'sleevesInventoryId', PANTS: 'pantsInventoryId', SHOES: 'shoesInventoryId' };
function rosterRows(data) {
  return (data?.players || []).map(p => ({
    playerId: p.playerId,
    name: p.player?.visualName || p.player?.name || '?',
    position: p.player?.position || '',
    rating: p.player?.rating || '',
    slot: p.slot || null,
    benchSlot: p.benchSlot ?? null,
    gear: Object.fromEntries(Object.entries(SLOT_KEYS).map(([type, key]) => [type, p[key] || null]))
  })).sort((a, b) => (a.slot ? 0 : 1) - (b.slot ? 0 : 1) || ['PG', 'SG', 'SF', 'PF', 'C'].indexOf(a.slot) - ['PG', 'SG', 'SF', 'PF', 'C'].indexOf(b.slot) || (a.benchSlot || 0) - (b.benchSlot || 0));
}

EquipmentService.prototype._equipWrite = async function _equipWrite(event, payload, reply, signal) {
  // The answer event is not always sent; a missing answer is checked against the bag instead.
  let r = null;
  try { r = await this._write(event, payload, reply, signal); } catch (error) { if (error?.name === 'AbortError') throw error; r = { timeout: true, error: error.message }; }
  if (r && r.success === false) throw new Error(r.message || r.error || 'Refused by the game');
  await this._loadInventory(signal);
  return r;
};

EquipmentService.prototype.equip = function equip(playerId, inventoryId) {
  this._requireOpen();
  return this._exclusive('equip', async signal => {
    const g = this._gear(inventoryId);
    const p = rosterRows(this.raw).find(x => x.playerId === playerId);
    if (!p) throw new Error('Player not found in the roster.');
    if (g.equipped) throw new Error('This item is already equipped.');
    this._set({ step: 'equip', stepParams: { name: g.name, player: p.name } });
    await this._equipWrite('equipment:equipItem', { playerId, inventoryId, equipmentSlot: g.type }, 'equipment:equipmentUpdated', signal);
    const now = rosterRows(this.raw).find(x => x.playerId === playerId);
    if (now?.gear[g.type] !== inventoryId) throw new Error(`${g.name} could not be equipped.`);
    this._log('success', 'eq.equipped', { name: g.name, player: p.name }, `${g.name} → ${p.name}`);
    return true;
  });
};

EquipmentService.prototype.unequip = function unequip(playerId, slot) {
  this._requireOpen();
  return this._exclusive('equip', async signal => {
    const p = rosterRows(this.raw).find(x => x.playerId === playerId);
    if (!p) throw new Error('Player not found in the roster.');
    this._set({ step: 'unequip', stepParams: { player: p.name } });
    if (slot) await this._equipWrite('equipment:unequipItem', { playerId, equipmentSlot: slot }, 'equipment:unequipItemResult', signal);
    else await this._equipWrite('equipment:unequipSelected', { userId: this.userId, playerId }, 'equipment:unequipSelectedResult', signal);
    this._log('success', 'eq.unequipped', { player: p.name, slot: slot || '*' }, `${p.name}: gear taken off`);
    return true;
  });
};

EquipmentService.prototype.quickEquip = function quickEquip(playerIds) {
  this._requireOpen();
  return this._exclusive('equip', async signal => {
    const ids = playerIds?.length ? playerIds : rosterRows(this.raw).map(p => p.playerId);
    for (const playerId of ids) {
      if (signal.aborted) throw abortError();
      const p = rosterRows(this.raw).find(x => x.playerId === playerId);
      this._set({ step: 'quickEquip', stepParams: { player: p?.name || '' } });
      await this._equipWrite('equipment:quickEquip', { playerId }, 'equipment:quickEquipResult', signal);
    }
    this._log('success', 'eq.quickEquipped', { count: ids.length }, `Quick equip · ${ids.length} player(s)`);
    return true;
  });
};

EquipmentService.prototype.unequipAll = function unequipAll() {
  this._requireOpen();
  return this._exclusive('equip', async signal => {
    this._set({ step: 'unequip', stepParams: { player: '*' } });
    await this._equipWrite('equipment:unequipAll', { userId: this.userId }, 'equipment:unequipAllResult', signal);
    this._log('success', 'eq.unequippedAll', {}, 'All gear taken off');
    return true;
  });
};

// ---- Several pieces in a row (user 2026-11-13): "seçilenleri +7 yap" -------------------------
// mode enhance: up to +target; refine: up to refine level target; enchant: until the enchant % is
// at least target (at most maxTries scrolls a piece). One piece after the other, the game's
// cooldown kept by _write. A piece that runs out of stone / ore / scroll ends the run.
const MAX_REFINE_TRIES = 200;
EquipmentService.prototype.strengthenMany = function strengthenMany({ ids = [], mode = 'enhance', target, maxTries = 20 } = {}) {
  this._requireOpen();
  const goal = Number(target);
  if (!Number.isFinite(goal) || goal < 1) throw new Error('Enter a target.');
  if (!ids.length) throw new Error('Select at least one item.');
  return this._exclusive(mode === 'enchant' ? 'enchant' : mode === 'refine' ? 'refine' : 'enhance', async signal => {
    const rows = [];
    this._set({ lastResult: { kind: 'many', mode, target: goal, rows, running: true } });
    for (const [i, id] of ids.entries()) {
      if (signal.aborted) throw abortError();
      let g;
      try { g = this._gear(id); } catch { rows.push({ id, name: '?', result: 'missing' }); continue; }
      this._set({ step: 'many', stepParams: { done: i, total: ids.length, name: g.name } });
      const row = { id, name: g.name, rarity: g.rarity, from: mode === 'refine' ? g.refine : mode === 'enchant' ? g.enchantPct : g.level, result: 'ok' };
      try {
        if (mode === 'enhance') {
          if (g.level >= goal) row.result = 'already';
          else { const r = await this._enhanceTo(id, Math.min(MAX_ENHANCE_LEVEL, goal), signal); row.to = r.level; row.tries = r.tries; if (r.noStone) row.result = 'noStone'; }
        } else if (mode === 'refine') {
          row.to = await this._refineTo(id, goal, signal, row);
        } else {
          row.to = await this._enchantTo(id, goal, Math.max(1, Number(maxTries) || 1), signal, row);
        }
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        row.result = 'error'; row.detail = error.message;
      }
      rows.push(row);
      this._set({ lastResult: { kind: 'many', mode, target: goal, rows: [...rows], running: true } });
      if (['noStone', 'noOre', 'noScroll'].includes(row.result)) break;
    }
    const ok = rows.filter(r => r.result === 'ok' || r.result === 'already').length;
    this._log(ok === ids.length ? 'success' : 'warning', 'eq.manyDone', { mode, ok, total: ids.length, target: goal }, `${mode} · ${ok}/${ids.length} piece(s) reached ${goal}`);
    this._set({ lastResult: { kind: 'many', mode, target: goal, rows, running: false } });
    return rows;
  });
};

EquipmentService.prototype._refineTo = async function _refineTo(id, goal, signal, row, { quiet = false } = {}) {
  let g = this._gear(id);
  if (g.refine >= goal) { row.result = 'already'; return g.refine; }
  for (let tries = 0; g.refine < goal; tries++) {
    if (signal.aborted) throw abortError();
    if (tries >= MAX_REFINE_TRIES) { row.result = 'error'; row.detail = `${MAX_REFINE_TRIES} tries`; break; }
    const d = await this._call('refine:getDetails', { inventoryId: id }, 'refine:detailsSuccess', signal).catch(() => null);
    if (d?.isMaxLevel || (d && !d.next)) { row.result = 'max'; break; }
    const ore = materialSummary(this.raw.inventory).ore;
    if (d?.next?.stoneCost && ore < d.next.stoneCost) { row.result = 'noOre'; break; }
    this._set({ step: 'refine', stepParams: { name: g.name, level: g.refine } });
    const r = await this._write('refine:item', { inventoryId: id }, 'refine:itemSuccess', signal);
    if (!r?.success && !r?.updatedOre && !r?.updatedInventory) {
      if (/not enough|insufficient|ore/i.test(String(r?.message || r?.error))) { row.result = 'noOre'; break; }
      throw new Error(r?.message || r?.error || 'Refine refused');
    }
    if (r?.updatedInventory) this._applyGear(r.updatedInventory);
    if (r?.updatedOre?.id) this._applyStone(r.updatedOre);
    row.tries = tries + 1;
    if (r?.downgraded) row.downgrades = (row.downgrades || 0) + 1;
    g = this._gear(id);
    if (r?.newRefineLevel != null && g.refine !== r.newRefineLevel) { const raw = this.raw.inventory.find(x => x.id === id); if (raw) raw.refineLevel = r.newRefineLevel; g = this._gear(id); }
  }
  await this._loadInventory(signal);
  g = this._gear(id);
  if (!quiet) this._log(g.refine >= goal ? 'success' : 'warning', 'eq.refineDone', { name: g.name, from: row.from, level: g.refine, tries: row.tries || 0 }, `${g.name} refine ${row.from} → ${g.refine}`);
  return g.refine;
};

EquipmentService.prototype._enchantTo = async function _enchantTo(id, goal, maxTries, signal, row, { quiet = false } = {}) {
  let g = this._gear(id);
  if (!['EPIC', 'LEGENDARY', 'MYTHIC'].includes(g.rarity)) { row.result = 'notEnchantable'; return g.enchantPct; }
  if (g.enchantPct >= goal) { row.result = 'already'; return g.enchantPct; }
  let tries = 0;
  while (g.enchantPct < goal && tries < maxTries) {
    if (signal.aborted) throw abortError();
    if (!materialSummary(this.raw.inventory).scroll) { row.result = 'noScroll'; break; }
    this._set({ step: 'enchant', stepParams: { name: g.name } });
    const r = await this._write('enchantItem', { userId: this.userId, inventoryId: id }, 'enchantItemResult', signal);
    if (!r?.success) throw new Error(r?.message || r?.error || 'Enchant refused');
    tries++;
    if (r.updatedInventory) this._applyGear(r.updatedInventory);
    if (r.updatedScroll?.id) this._applyStone(r.updatedScroll);
    g = this._gear(id);
  }
  row.tries = tries;
  if (row.result === 'ok' && g.enchantPct < goal) row.result = 'notReached';
  await this._loadInventory(signal);
  g = this._gear(id);
  if (!quiet) this._log(g.enchantPct >= goal ? 'success' : 'warning', 'eq.enchantDone', { name: g.name, pct: g.enchantPct, tries }, `${g.name} enchant ${g.enchantPct}% · ${tries} scroll(s)`);
  return g.enchantPct;
};

// ---- Materials on many accounts at once (user 2026-11-13) ------------------------------------
// "Common'dan Rare'e kadar hepsini yükselt": every step from `from` to `to` crafts all it can
// (Uncommon shows the Common → Uncommon recipe), at most 100 a craft (the game's limit), with
// the write cooldown between crafts. Every account at the same time, each on its own connection.
function materialPlan(recipes, kinds, from, to) {
  const a = RARITIES.indexOf(from); const b = RARITIES.indexOf(to);
  if (a < 0 || b <= a) throw new Error('Choose a higher target rarity.');
  const steps = [];
  for (let i = a; i < b; i++) {
    for (const kind of kinds) {
      const name = `${titleCase(RARITIES[i + 1])} ${kind}`;
      const r = recipes.find(x => x.type === 'MATERIAL' && x.name === name);
      if (r && r.ingredients.length === 1) steps.push({ kind, from: RARITIES[i], to: RARITIES[i + 1], recipeId: r.id, per: r.ingredients[0].quantity, name });
    }
  }
  return steps;
}
EquipmentService.prototype._upgradeMaterials = async function _upgradeMaterials(kinds, from, to, signal) {
  await this._connect(signal);
  await this._loadInventory(signal);
  if (!this.recipes) {
    const recipes = await this._call('craft:getCraftingRecipes', undefined, 'craft:craftingRecipes', signal);
    if (Array.isArray(recipes)) this.recipes = recipes;
  }
  const made = [];
  for (const step of materialPlan(recipeRows(this.recipes), kinds, from, to)) {
    let total = 0;
    for (;;) {
      if (signal.aborted) throw abortError();
      const m = materialSummary(this.raw.inventory);
      const have = (step.kind === 'Fabric' ? m.fabric : m.stone)[step.from] || 0;
      const n = Math.min(MAX_PER_ACTION, Math.floor(have / step.per));
      if (n < 1) break;
      await this._craft(step.recipeId, n, signal);
      total += n;
    }
    if (total) made.push({ name: step.name, count: total });
  }
  return made;
};
EquipmentService.prototype.batchMaterials = async function batchMaterials({ accountIds = [], kinds = ['Fabric', 'Refine Stone'], from = 'COMMON', to = 'RARE' } = {}) {
  if (this.batch?.running) throw new Error('A batch is already running.');
  const accounts = [...new Set(accountIds)].filter(id => this.store.getAccounts().some(a => a.id === id));
  if (!accounts.length) throw new Error('Choose at least one account.');
  const ks = kinds.filter(k => ['Fabric', 'Refine Stone'].includes(k));
  if (!ks.length) throw new Error('Choose Fabric or Refine Stone.');
  if (RARITIES.indexOf(to) <= RARITIES.indexOf(from)) throw new Error('Choose a higher target rarity.');
  const results = []; const active = new Set(); const workers = new Map();
  this.batch = { running: true, mode: 'materials', total: accounts.length, done: 0, account: null, results, stop: false, workers };
  this.onChanged?.();
  const name = id => this.store.getAccounts().find(a => a.id === id)?.name || id;
  const showActive = () => { this.batch.account = [...active].map(name).join(', ') || null; this.onChanged?.(); };
  const runAccount = async accountId => {
    if (this.batch.stop) return;
    const own = this.accountId === accountId;
    const eq = own ? this : new EquipmentService({ store: this.store, activity: this.activity, sessions: this.sessions, createSocket: this.createSocket, fetchImpl: this.fetch, writeGapScale: this.writeGapScale });
    if (!own) { eq.recipes = this.recipes; eq.accountId = accountId; workers.set(accountId, eq); }
    active.add(accountId); showActive();
    const row = { account: name(accountId), set: '', result: 'skipped', detail: '' };
    try {
      const made = await eq._exclusive('craft', signal => eq._upgradeMaterials(ks, from, to, signal));
      if (made?.stopped) row.result = 'stopped';
      else { row.result = made.length ? 'upgraded' : 'nothing'; row.detail = made.map(m => `${m.count} × ${m.name}`).join(', '); }
    } catch (error) { row.result = 'error'; row.detail = error.message; }
    finally {
      results.push(row); this.batch.done++;
      if (!own) { if (!this.recipes && eq.recipes) this.recipes = eq.recipes; await eq.close().catch(() => {}); workers.delete(accountId); }
      active.delete(accountId); showActive();
    }
  };
  try { await Promise.all(accounts.map(runAccount)); }
  finally {
    const ok = results.filter(r => r.result === 'upgraded').length;
    this.activity.add({ level: 'success', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.materialsDone', params: { ok, accounts: accounts.length }, message: `Materials upgraded on ${ok}/${accounts.length} account(s)` });
    this.batch = { ...this.batch, running: false, account: null, workers: null };
    this.onChanged?.();
  }
  return results;
};

// Dismantle (user 2026-11-18): every gear piece in the bag that is BELOW both limits — level under
// maxPlus and rarity under maxRarity (+7 & Epic → up to +6 and up to Rare). Worn pieces are never
// touched (the game refuses them too). The game's own button sends at most 20 pieces at a time:
//   dismantle:dismantleMultiple {userId, itemIds} (ack) -> {success, rewards[], message}
const DISMANTLE_CHUNK = 20;
function dismantlePick(gear, maxPlus, maxRarity) {
  const cap = RARITIES.indexOf(String(maxRarity || '').toUpperCase());
  const plus = Math.floor(Number(maxPlus));
  if (cap < 0 || !Number.isFinite(plus)) return [];
  return (gear || []).filter(g => !g.equipped && g.level < plus && RARITIES.indexOf(String(g.rarity).toUpperCase()) < cap);
}
EquipmentService.prototype._dismantle = async function _dismantle(maxPlus, maxRarity, signal) {
  const conn = await this._connect(signal);
  this._set({ step: 'bag' });
  await this._loadInventory(signal);
  const pick = dismantlePick(gearRows(this.raw), maxPlus, maxRarity);
  const got = new Map();
  let done = 0;
  for (let i = 0; i < pick.length; i += DISMANTLE_CHUNK) {
    if (signal.aborted) throw abortError();
    const chunk = pick.slice(i, i + DISMANTLE_CHUNK);
    const wait0 = (this.lastWriteAt || 0) + DEFAULT_WRITE_GAP_MS * this.writeGapScale - Date.now();
    if (wait0 > 0) await sleep(wait0, signal);
    this._set({ step: 'dismantle', stepParams: { done, total: pick.length } });
    const r = await conn.ack('dismantle:dismantleMultiple', { userId: this.userId, itemIds: chunk.map(g => g.id) }, { timeoutMs: TIMEOUT_MS, signal });
    this.lastWriteAt = Date.now();
    if (!r?.success) throw new Error(r?.message || r?.error || 'Dismantle refused');
    done += chunk.length;
    for (const w of r.rewards || []) { const n = w?.item?.name || w?.name || w?.itemName || '?'; got.set(n, (got.get(n) || 0) + (Number(w?.quantity ?? w?.amount) || 1)); }
  }
  if (done) await this._loadInventory(signal);
  return { count: done, rewards: [...got].map(([name, quantity]) => ({ name, quantity })) };
};
EquipmentService.prototype.batchDismantle = async function batchDismantle({ accountIds = [], maxPlus, maxRarity } = {}) {
  if (this.batch?.running) throw new Error('A batch is already running.');
  const accounts = [...new Set(accountIds)].filter(id => this.store.getAccounts().some(a => a.id === id));
  if (!accounts.length) throw new Error('Choose at least one account.');
  const plus = Math.floor(Number(maxPlus));
  if (!(plus >= 1 && plus <= 30)) throw new Error('Choose the + limit.');
  if (!RARITIES.includes(String(maxRarity || '').toUpperCase())) throw new Error('Choose the rarity limit.');
  const rarity = String(maxRarity).toUpperCase();
  const results = []; const active = new Set(); const workers = new Map();
  this.batch = { running: true, mode: 'dismantle', total: accounts.length, done: 0, account: null, results, stop: false, workers };
  this.onChanged?.();
  const name = id => this.store.getAccounts().find(a => a.id === id)?.name || id;
  const showActive = () => { this.batch.account = [...active].map(name).join(', ') || null; this.onChanged?.(); };
  this.activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.dismantleStart', params: { plus: plus - 1, rarity: titleCase(RARITIES[RARITIES.indexOf(rarity) - 1] || 'COMMON'), accounts: accounts.length }, message: `Dismantle started · up to +${plus - 1} and below ${titleCase(rarity)} · ${accounts.length} account(s)` });
  const runAccount = async accountId => {
    if (this.batch.stop) return;
    const own = this.accountId === accountId;
    const eq = own ? this : new EquipmentService({ store: this.store, activity: this.activity, sessions: this.sessions, createSocket: this.createSocket, fetchImpl: this.fetch, writeGapScale: this.writeGapScale });
    if (!own) { eq.accountId = accountId; workers.set(accountId, eq); }
    active.add(accountId); showActive();
    const row = { account: name(accountId), set: '', result: 'skipped', detail: '' };
    try {
      const r = await eq._exclusive('dismantle', signal => eq._dismantle(plus, rarity, signal));
      if (r?.stopped) row.result = 'stopped';
      else {
        row.result = r.count ? 'dismantled' : 'nothing';
        row.detail = r.count ? `${r.count} · ${r.rewards.map(w => `${w.quantity} × ${w.name}`).join(', ')}` : '';
        if (r.count) this.activity.add({ level: 'success', accountId, accountName: name(accountId), taskName: 'Equipment', code: 'eq.dismantled', params: { count: r.count, rewards: r.rewards.map(w => `${w.quantity} × ${w.name}`).join(', ') }, message: `Dismantled ${r.count} piece(s) · ${r.rewards.map(w => `${w.quantity} × ${w.name}`).join(', ')}` });
      }
    } catch (error) { row.result = 'error'; row.detail = error.message; }
    finally {
      results.push(row); this.batch.done++;
      if (!own) { await eq.close().catch(() => {}); workers.delete(accountId); }
      active.delete(accountId); showActive();
    }
  };
  try { await Promise.all(accounts.map(runAccount)); }
  finally {
    const ok = results.filter(r => r.result === 'dismantled').length;
    this.activity.add({ level: 'success', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.dismantleDone', params: { ok, accounts: accounts.length }, message: `Dismantle done on ${ok}/${accounts.length} account(s)` });
    this.batch = { ...this.batch, running: false, account: null, workers: null };
    this.onChanged?.();
  }
  return results;
};

function onlySlot(set, slot) { return slot ? { ...set, items: set.items.filter(i => i.slot === slot) } : set; }

function describeReward(reward) {
  if (!reward) return '';
  if (Array.isArray(reward)) return reward.map(describeReward).join(', ');
  if (typeof reward !== 'object') return String(reward);
  const name = reward.item?.name || reward.name || reward.itemName || '';
  const amount = reward.amount ?? reward.quantity ?? '';
  return [amount, name].filter(x => x !== '').join(' ') || JSON.stringify(reward).slice(0, 80);
}

// ---- The first five (user 2026-12-11) ------------------------------------------------------------
// Quality, high to low: Mythic > Exclusive > Legendary > Epic > Rare > Uncommon > Common. An
// exclusive piece is worn only by its own player (exclusivePlayerId / exclusivePlayerName) and
// ranks just above its rarity. Players get gear from the highest Price down; an X player is the
// highest whatever his Price; exclusive pieces go on their owner first.
const gearScore = g => RARITIES.indexOf(String(g.rarity).toUpperCase()) * 2 + (g.exclusive ? 1 : 0);
const rarityScore = r => RARITIES.indexOf(String(r).toUpperCase()) * 2;
// The card's letter (X, S+, S, S-, A+ …) as a number. The game: "An EPIC item requires level 20+ and rating A- or
// above." (live 2026-12-27, bench players C- / D+ / D-), so a player below A- wears at most Rare (a Pro piece went on).
function gradeScore(r) {
  const m = String(r || '').trim().toUpperCase().match(/^([A-Z])([+-]?)/);
  if (!m) return 0;
  if (m[1] === 'X') return 1000;
  return (26 - (m[1] === 'S' ? 0 : m[1].charCodeAt(0) - 64)) * 3 + (m[2] === '+' ? 2 : m[2] === '-' ? 0 : 1);
}
const EPIC_MIN_GRADE = gradeScore('A-');
// The account level too (user 2026-12-28): Epic needs level 20, Legendary and Exclusive 40, Mythic 60;
// below that the account owns the piece but its players cannot wear it (Rare and lower: no limit).
const LEVEL_CAPS = [[20, 'RARE'], [40, 'EPIC'], [60, 'LEGENDARY']];
const levelCap = lv => (lv > 0 ? (LEVEL_CAPS.find(([min]) => lv < min) || [])[1] || null : null); // level unknown: no cap
const lowerCap = (a, b) => (!a ? b : !b ? a : RARITIES.indexOf(a) <= RARITIES.indexOf(b) ? a : b);
const rarityCap = pl => lowerCap(!pl.grade || pl.grade >= EPIC_MIN_GRADE ? null : 'RARE', levelCap(pl.accountLevel)); // no rating read: no cap
// who: 'five' (the first five), 'bench', 'all' (the first five first, then the bench); each group from the
// highest Price down, an X player first
function wearers(raw, who = 'five') {
  const pick = p => (who === 'bench' ? !p.slot && p.benchSlot != null : who === 'all' ? Boolean(p.slot) || p.benchSlot != null : Boolean(p.slot));
  return (raw?.players || []).filter(pick).map(p => ({
    playerId: p.playerId,
    accountLevel: Number(raw?.accountLevel) || 0,
    bench: !p.slot,
    grade: gradeScore(p.player?.rating),
    playerId: p.playerId,
    ids: [p.playerId, p.player?.id, p.player?.playerId].filter(Boolean).map(String),
    names: [p.player?.visualName, p.player?.name].filter(Boolean).map(n => String(n).trim().toLowerCase()),
    name: p.player?.visualName || p.player?.name || '?',
    rating: p.player?.rating || '',
    price: Number(p.player?.baseSalary ?? p.player?.salary) || 0,
    x: /^x$/i.test(String(p.player?.rating || '').trim()),
    gear: Object.fromEntries(Object.entries(SLOT_KEYS).map(([type, key]) => [type, p[key] || null]))
  })).sort((a, b) => (a.bench - b.bench) || (b.x - a.x) || (b.price - a.price));
}
function starters(raw) { return wearers(raw, 'five'); }
// every gear piece with who wears it and, for an exclusive, whose it is
function gearPieces(raw) {
  const wearer = new Map();
  for (const p of raw?.players || []) for (const [type, key] of Object.entries(SLOT_KEYS)) if (p[key]) wearer.set(p[key], { playerId: p.playerId, type });
  return (raw?.inventory || []).filter(r => isGear(r.item)).map(r => ({
    id: r.id, itemId: r.itemId, name: r.item.name, type: r.item.type, rarity: r.item.rarity, level: Number(r.level) || 0,
    exclusive: Boolean(r.item.exclusivePlayerId || r.item.isExclusive),
    ownerIds: [r.item.exclusivePlayerId, r.item.exclusivePlayerId2].filter(Boolean).map(String),
    ownerNames: [r.item.exclusivePlayerName, r.item.exclusivePlayerName2].filter(Boolean).map(n => String(n).trim().toLowerCase()),
    wornBy: wearer.get(r.id)?.playerId || null
  }));
}
const fitsGrade = (g, pl) => {
  if (g.exclusive && pl.accountLevel > 0 && pl.accountLevel < 40) return false; // Exclusive needs level 40 whatever its rarity
  const c = rarityCap(pl); return !c || RARITIES.indexOf(String(g.rarity).toUpperCase()) <= RARITIES.indexOf(c);
};
const canWear = (g, pl) => fitsGrade(g, pl) && (!g.exclusive || g.ownerIds.some(id => pl.ids.includes(id)) || g.ownerNames.some(n => pl.names.includes(n)));
// the quality a player is outfitted at: the chosen one, or the highest his rating allows
const rarityFor = (rarity, pl) => { const c = rarityCap(pl); return c && RARITIES.indexOf(rarity) > RARITIES.indexOf(c) ? c : rarity; };
const better = (a, b) => (gearScore(b) - gearScore(a)) || (b.level - a.level);
// The best gear for the first five, slot by slot: exclusives on their owners first, then the best
// remaining piece from the highest Price down. `skip`: pieces kept out (craft ingredients).
function outfitPlan(raw, skip = new Set(), who = 'five') {
  const five = wearers(raw, who);
  // outfitting the bench alone never takes a piece off the first five
  const keep = who === 'bench' ? new Set(starters(raw).map(p => p.playerId)) : new Set();
  const pieces = gearPieces(raw).filter(g => !skip.has(g.id) && !(g.wornBy && keep.has(g.wornBy)));
  const out = [];
  for (const type of GEAR_TYPES) {
    const pool = pieces.filter(g => g.type === type).sort(better);
    const used = new Set();
    const got = new Map();
    for (const pl of five) {
      const ex = pool.find(g => g.exclusive && !used.has(g.id) && canWear(g, pl));
      if (ex) { used.add(ex.id); got.set(pl.playerId, ex); }
    }
    // a Legendary / Mythic piece stays on the player who wears it: it belongs to his set (user
    // 2026-12-28: sets are completed player by player, a piece is not moved to a higher Price player)
    for (const pl of five) {
      if (got.has(pl.playerId)) continue;
      const own = pool.find(g => g.id === pl.gear[type] && !g.exclusive && !used.has(g.id) && gearScore(g) >= SET_MIN && fitsGrade(g, pl));
      if (own) { used.add(own.id); got.set(pl.playerId, own); }
    }
    for (const pl of five) {
      if (got.has(pl.playerId)) continue;
      const g = pool.find(x => !x.exclusive && !used.has(x.id) && fitsGrade(x, pl));
      if (g) { used.add(g.id); got.set(pl.playerId, g); }
    }
    for (const pl of five) out.push({ type, player: pl, piece: got.get(pl.playerId) || null });
  }
  return { five, slots: out };
}
const SET_MIN = RARITIES.indexOf('LEGENDARY') * 2;

// Legendary / Mythic for the outfit (user 2026-12-28): one player's set at a time. Players who already
// have pieces at that quality (Exclusive pieces count: 3 Exclusive + 2 Legendary make the Legendary set)
// first, the most first; then the others in the usual order (X, Price). In a player the missing slots
// in the game's order (Jersey, Pants, Sleeves, Headband, Shoes). → [{ player, type }]
function setUpgradeTargets(raw, rarity, who = 'five') {
  const min = rarityScore(rarity);
  const byId = new Map(gearPieces(raw).map(g => [g.id, g]));
  return wearers(raw, who).map((pl, i) => {
    const cap = rarityCap(pl);
    if (cap && RARITIES.indexOf(cap) < RARITIES.indexOf(String(rarity).toUpperCase())) return null;
    const worn = GEAR_TYPES.map(t => byId.get(pl.gear[t]));
    const has = worn.map(g => Boolean(g && gearScore(g) >= min));
    const missing = GEAR_TYPES.filter((t, k) => !has[k]);
    return missing.length ? { pl, i, have: has.filter(Boolean).length, missing } : null;
  }).filter(Boolean).sort((a, b) => (b.have - a.have) || (a.i - b.i))
    .flatMap(r => r.missing.map(type => ({ player: r.pl, type })));
}

// how many pieces of each slot the first five still miss at `rarity` or better
function outfitNeed(raw, rarity, skip = new Set(), who = 'five') {
  const { five, slots } = outfitPlan(raw, skip, who);
  const min = rarityScore(rarity);
  return Object.fromEntries(GEAR_TYPES.map(type => [type, five.length - slots.filter(s => s.type === type && s.piece && gearScore(s.piece) >= min).length]));
}
// the same per quality: a player below A- is counted at Rare (he cannot wear Epic or above)
// -> [{ type, rarity, n }]
function outfitNeeds(raw, rarity, skip = new Set(), who = 'five') {
  const { slots } = outfitPlan(raw, skip, who);
  const m = new Map();
  for (const s of slots) {
    const r = rarityFor(rarity, s.player);
    if (s.piece && gearScore(s.piece) >= rarityScore(r)) continue;
    const k = `${s.type}|${r}`;
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m].map(([k, n]) => { const [type, r] = k.split('|'); return { type, rarity: r, n }; })
    .sort((a, b) => (RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity)) || (GEAR_TYPES.indexOf(a.type) - GEAR_TYPES.indexOf(b.type)));
}

// One recipe per slot and rarity (not an exclusive); Legendary / Mythic need the lower piece at
// +12 of the same slot (All-Star +12 → Legend's, Legend's +12 → Mythic).
EquipmentService.prototype._recipeFor = function _recipeFor(type, rarity) {
  return recipeRows(this.recipes).find(r => r.type === type && r.rarity === rarity && !r.exclusive) || null;
};
EquipmentService.prototype._haveMaterial = function _haveMaterial(name) {
  const m = materialSummary(this.raw.inventory);
  const k = String(name || '').match(/^(\w+) (Fabric|Refine Stone)$/);
  if (k && RARITIES.includes(k[1].toUpperCase())) return (k[2] === 'Fabric' ? m.fabric : m.stone)[k[1].toUpperCase()] || 0;
  return m.other.find(o => o.name === name)?.quantity || 0;
};
// how many crafts of this recipe the materials (not gear) cover
EquipmentService.prototype._craftsCovered = function _craftsCovered(recipe) {
  let n = Infinity;
  for (const ing of recipe.ingredients) if (!isGear({ type: ing.type })) n = Math.min(n, Math.floor(this._haveMaterial(ing.name) / Math.max(1, ing.quantity)));
  return n;
};
// A lower piece at +level for a Legendary / Mythic craft, in the bag (the game takes it from there).
// opts.base: 'make' — craft / enhance one when there is none; 'ready' — only ready ones.
// opts.worn: a ready piece a player wears may be taken off for it.
EquipmentService.prototype._baseReady = async function _baseReady(ing, opts, signal, depth = 0) {
  const pieces = () => gearPieces(this.raw).filter(g => g.itemId === ing.itemId);
  const free = pieces().filter(g => !g.wornBy && g.level >= ing.level).sort((a, b) => a.level - b.level);
  if (free.length) return { ok: true };
  if (opts.worn) {
    const worn = pieces().filter(g => g.wornBy && g.level >= ing.level).sort((a, b) => a.level - b.level)[0];
    if (worn) {
      await this._equipWrite('equipment:unequipItem', { playerId: worn.wornBy, equipmentSlot: worn.type }, 'equipment:unequipItemResult', signal);
      return { ok: true, tookOff: 1 };
    }
  }
  if (opts.base !== 'make') return { ok: false, why: 'noBase' };
  if (depth > 2) return { ok: false, why: 'noBase' };
  // a lower copy in the bag is enhanced; else one is crafted and enhanced
  let low = pieces().filter(g => !g.wornBy).sort((a, b) => b.level - a.level)[0];
  if (!low) {
    const recipe = recipeRows(this.recipes).find(r => r.resultItemId === ing.itemId);
    if (!recipe) return { ok: false, why: 'noRecipe' };
    if (this._craftsCovered(recipe) < 1) return { ok: false, why: 'material', detail: recipe.name };
    for (const sub of recipe.ingredients) {
      if (!isGear({ type: sub.type })) continue;
      const r = await this._baseReady(sub, opts, signal, depth + 1);
      if (!r.ok) return r;
    }
    const made = await this._craft(recipe.id, 1, signal);
    low = gearPieces(this.raw).find(g => g.id === made.createdId) || pieces().filter(g => !g.wornBy).sort((a, b) => b.level - a.level)[0];
    if (!low) return { ok: false, why: 'error', detail: `${recipe.name} not found after the craft` };
  }
  if (low.level < ing.level) {
    const er = await this._enhanceTo(low.id, ing.level, signal, { quiet: true });
    if (er.noStone) return { ok: false, why: 'stone', detail: low.rarity };
  }
  return { ok: true };
};

// The +12 lower piece for one player's Legendary / Mythic: the one he wears in that slot first (taken
// off him: the new piece replaces it), then a free one in the bag, then (opts.worn) one another player
// of the account wears (a bench player first), else the usual make / ready way.
EquipmentService.prototype._upgradeBase = async function _upgradeBase(ing, player, opts, signal) {
  const pieces = () => gearPieces(this.raw).filter(g => g.itemId === ing.itemId && g.level >= ing.level);
  const own = pieces().find(g => g.wornBy === player.playerId);
  if (own) {
    await this._equipWrite('equipment:unequipItem', { playerId: player.playerId, equipmentSlot: own.type }, 'equipment:unequipItemResult', signal);
    return { ok: true, tookOff: 1 };
  }
  if (pieces().some(g => !g.wornBy)) return { ok: true };
  if (opts.worn) {
    const bench = new Set(wearers(this.raw, 'bench').map(p => p.playerId));
    const other = pieces().filter(g => g.wornBy).sort((a, b) => (bench.has(b.wornBy) - bench.has(a.wornBy)) || (a.level - b.level))[0];
    if (other) {
      await this._equipWrite('equipment:unequipItem', { playerId: other.wornBy, equipmentSlot: other.type }, 'equipment:unequipItemResult', signal);
      return { ok: true, tookOff: 1 };
    }
  }
  return this._baseReady(ing, { ...opts, worn: false }, signal);
};

// Legendary / Mythic sets player by player (setUpgradeTargets): craft, then put it on that player at once.
EquipmentService.prototype._upgradeSets = async function _upgradeSets(rarity, opts, who, signal, res) {
  const done = new Set(); // slots that cannot go on (no recipe / materials)
  for (const t of setUpgradeTargets(this.raw, rarity, who)) {
    if (signal.aborted) throw abortError();
    if (done.has(t.type)) continue;
    const recipe = this._recipeFor(t.type, rarity);
    if (!recipe) { done.add(t.type); res.short.push(`${t.type}: no recipe`); continue; }
    if (this._craftsCovered(recipe) < 1) { done.add(t.type); res.short.push(`${recipe.name} (${recipe.ingredients.filter(i => !isGear({ type: i.type })).map(i => i.name).join(', ')})`); continue; }
    let why = null;
    for (const ing of recipe.ingredients.filter(i => isGear({ type: i.type }))) {
      const r = await this._upgradeBase(ing, t.player, opts, signal);
      if (!r.ok) { why = r.why === 'noBase' ? `${ing.name} +${ing.level}` : r.why === 'stone' ? `${titleCase(String(r.detail || ''))} Refine Stone` : (r.detail || r.why); break; }
    }
    if (why) { done.add(t.type); res.short.push(`${recipe.name} → ${t.player.name} (${why})`); continue; }
    const made = await this._craft(recipe.id, 1, signal);
    res.crafted++;
    const id = made?.createdId || gearPieces(this.raw).filter(g => g.itemId === recipe.resultItemId && !g.wornBy).sort((a, b) => b.level - a.level)[0]?.id;
    if (!id) continue;
    try {
      const cur = wearers(this.raw, 'all').find(p => p.playerId === t.player.playerId);
      if (cur?.gear[t.type]) await this._equipWrite('equipment:unequipItem', { playerId: t.player.playerId, equipmentSlot: t.type }, 'equipment:unequipItemResult', signal);
      await this._equipWrite('equipment:equipItem', { playerId: t.player.playerId, inventoryId: id, equipmentSlot: t.type }, 'equipment:equipmentUpdated', signal);
      if (wearers(this.raw, 'all').find(p => p.playerId === t.player.playerId)?.gear[t.type] === id) res.equipped++;
      else res.failed++;
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      res.failed++; res.error = error.message;
    }
  }
};

// Crafts what the first five miss at `rarity` (worn + bag pieces at that quality or better
// count), then puts the best gear on them. opts: { base: 'make' | 'ready', worn: bool }
EquipmentService.prototype._outfit = async function _outfit(rarity, opts, signal) {
  await this._connect(signal);
  await this._loadInventory(signal);
  if (!this.recipes) {
    const recipes = await this._call('craft:getCraftingRecipes', undefined, 'craft:craftingRecipes', signal);
    if (Array.isArray(recipes)) this.recipes = recipes;
  }
  const who = ['five', 'bench', 'all'].includes(opts.who) ? opts.who : 'five';
  const res = { crafted: 0, equipped: 0, short: [], failed: 0 };
  if (!wearers(this.raw, who).length) return { ...res, noPlayers: true };
  // Legendary / Mythic: set by set, the +12 lower piece the player wears is used for his new one
  const setMode = ['LEGENDARY', 'MYTHIC'].includes(rarity);
  if (setMode) await this._upgradeSets(rarity, opts, who, signal, res);
  for (const { type, rarity: want, n } of outfitNeeds(this.raw, rarity, new Set(), who)) {
    if (n <= 0) continue;
    if (setMode && want === rarity) continue; // done above (what is left is in res.short)
    const recipe = this._recipeFor(type, want);
    if (!recipe) { res.short.push(`${type}: no recipe`); continue; }
    const gearIng = recipe.ingredients.filter(i => isGear({ type: i.type }));
    if (!gearIng.length) {
      // only materials: all of them at once (the game's bulk craft)
      const k = Math.min(n, this._craftsCovered(recipe));
      for (let left = k; left > 0;) {
        if (signal.aborted) throw abortError();
        const step = Math.min(MAX_PER_ACTION, left);
        await this._craft(recipe.id, step, signal);
        res.crafted += step; left -= step;
      }
      if (k < n) res.short.push(`${recipe.name} ${k}/${n} (${recipe.ingredients.map(i => i.name).join(', ')})`);
      continue;
    }
    // one by one: each needs a lower piece at +12 in the bag
    let made = 0; let why = null;
    for (; made < n; made++) {
      if (signal.aborted) throw abortError();
      if (this._craftsCovered(recipe) < 1) { why = recipe.ingredients.filter(i => !isGear({ type: i.type })).map(i => i.name).join(', '); break; }
      let ok = true;
      for (const ing of gearIng) {
        const r = await this._baseReady(ing, opts, signal);
        if (!r.ok) { ok = false; why = r.why === 'noBase' ? `${ing.name} +${ing.level}` : r.why === 'stone' ? `${titleCase(String(r.detail || ''))} Refine Stone` : (r.detail || r.why); break; }
      }
      if (!ok) break;
      await this._craft(recipe.id, 1, signal);
      res.crafted++;
    }
    if (made < n) res.short.push(`${recipe.name} ${made}/${n}${why ? ` (${why})` : ''}`);
  }
  // put the best gear on the first five: a piece another player wears is taken off him first,
  // the slot's old piece too
  const { slots } = outfitPlan(this.raw, new Set(), who);
  for (const s of slots) {
    if (signal.aborted) throw abortError();
    if (!s.piece) continue;
    const cur = wearers(this.raw, who).find(p => p.playerId === s.player.playerId);
    if (!cur || cur.gear[s.type] === s.piece.id) continue;
    try {
      const wearer = gearPieces(this.raw).find(g => g.id === s.piece.id)?.wornBy;
      if (wearer) await this._equipWrite('equipment:unequipItem', { playerId: wearer, equipmentSlot: s.type }, 'equipment:unequipItemResult', signal);
      const now = wearers(this.raw, who).find(p => p.playerId === s.player.playerId);
      if (now?.gear[s.type]) await this._equipWrite('equipment:unequipItem', { playerId: s.player.playerId, equipmentSlot: s.type }, 'equipment:unequipItemResult', signal);
      await this._equipWrite('equipment:equipItem', { playerId: s.player.playerId, inventoryId: s.piece.id, equipmentSlot: s.type }, 'equipment:equipmentUpdated', signal);
      if (wearers(this.raw, who).find(p => p.playerId === s.player.playerId)?.gear[s.type] === s.piece.id) res.equipped++;
      else res.failed++;
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      res.failed++; res.error = error.message;
    }
  }
  return res;
};

// Enhance what the first five wear at `rarity` or better up to +target: the best pieces first
// (exclusive before its rarity), then the higher ones; a rarity whose stones run out stops,
// the others go on.
function starterEnhanceOrder(raw, rarity) {
  const worn = new Set(starters(raw).flatMap(p => Object.values(p.gear).filter(Boolean)));
  const min = rarityScore(rarity);
  return gearPieces(raw).filter(g => worn.has(g.id) && gearScore(g) >= min).sort(better);
}
EquipmentService.prototype._starterEnhance = async function _starterEnhance(rarity, target, signal) {
  await this._connect(signal);
  await this._loadInventory(signal);
  const goal = Math.min(MAX_ENHANCE_LEVEL, Number(target));
  const order = starterEnhanceOrder(this.raw, rarity);
  const res = { pieces: order.length, reached: 0, already: 0, stoneOut: [] };
  const out = new Set();
  for (const g of order) {
    if (signal.aborted) throw abortError();
    if (g.level >= goal) { res.already++; res.reached++; continue; }
    const rar = String(g.rarity).toUpperCase();
    if (out.has(rar)) continue;
    const r = await this._enhanceTo(g.id, goal, signal, { quiet: true });
    if (r.level >= goal) res.reached++;
    if (r.noStone) out.add(rar);
  }
  res.stoneOut = [...out].map(titleCase);
  return res;
};

// Bulk refine (user 2026-12-28): every piece at the chosen quality or better up to +target, group by
// group: Mythic, then Exclusive, then Legendary, then Epic (only the groups down to the chosen one).
// Within a group the worn pieces first, then the higher refine (closer to the goal). `worn` = only
// pieces a player wears. Ore is one pool, so the account stops when it runs out.
const REFINE_GROUPS = ['MYTHIC', 'EXCLUSIVE', 'LEGENDARY', 'EPIC'];
function refineGroupOf(g) {
  const r = String(g.rarity).toUpperCase();
  if (r === 'MYTHIC') return 'MYTHIC';
  if (g.exclusive) return 'EXCLUSIVE';
  return REFINE_GROUPS.includes(r) ? r : null;
}
function refineBatchOrder(raw, min, { worn = true } = {}) {
  const last = REFINE_GROUPS.indexOf(String(min).toUpperCase());
  if (last < 0) return [];
  const on = new Set();
  for (const p of raw?.players || []) for (const key of Object.values(SLOT_KEYS)) if (p[key]) on.add(p[key]);
  return (raw?.inventory || []).filter(r => isGear(r.item)).map(r => {
    const g = { id: r.id, name: r.item.name, rarity: r.item.rarity, refine: Number(r.refineLevel) || 0, exclusive: Boolean(r.item.exclusivePlayerId || r.item.isExclusive), worn: on.has(r.id) };
    return { ...g, group: REFINE_GROUPS.indexOf(refineGroupOf(g)) };
  }).filter(g => g.group >= 0 && g.group <= last && (!worn || g.worn))
    .sort((a, b) => (a.group - b.group) || (b.worn - a.worn) || (b.refine - a.refine));
}
EquipmentService.prototype._refineTier = async function _refineTier(min, goal, worn, signal) {
  if (!this.raw) await this._loadInventory(signal);
  const order = refineBatchOrder(this.raw, min, { worn });
  const res = { pieces: order.length, reached: 0, already: 0, maxed: 0, oreOut: false };
  for (const g of order) {
    if (signal.aborted) throw abortError();
    if (g.refine >= goal) { res.already++; res.reached++; continue; }
    const row = { from: g.refine };
    const level = await this._refineTo(g.id, goal, signal, row, { quiet: true });
    if (level >= goal) res.reached++;
    if (row.result === 'max') res.maxed++;
    if (row.result === 'noOre') { res.oreOut = true; break; }
    if (row.result === 'error') throw new Error(row.detail || 'Refine failed');
  }
  return res;
};

// Bulk enchant (user 2026-12-31, like bulk refine): Epic / Legendary / Mythic pieces at the chosen
// quality or better, in the refine order (Mythic → Exclusive → Legendary → Epic, worn first), are
// enchanted until their % reaches the target or `maxTries` scrolls are used on a piece. An account
// stops when its scrolls run out.
const ENCHANTABLE = ['EPIC', 'LEGENDARY', 'MYTHIC'];
function enchantBatchOrder(raw, min, opts) { return refineBatchOrder(raw, min, opts).filter(g => ENCHANTABLE.includes(String(g.rarity).toUpperCase())); }
EquipmentService.prototype._enchantTier = async function _enchantTier(min, goal, maxTries, worn, signal) {
  if (!this.raw) await this._loadInventory(signal);
  const order = enchantBatchOrder(this.raw, min, { worn });
  const res = { pieces: order.length, reached: 0, already: 0, scrolls: 0, scrollOut: false };
  for (const g of order) {
    if (signal.aborted) throw abortError();
    const row = { result: 'ok' };
    const pct = await this._enchantTo(g.id, goal, maxTries, signal, row, { quiet: true });
    res.scrolls += row.tries || 0;
    if (pct >= goal) res.reached++;
    if (row.result === 'already') res.already++;
    if (row.result === 'noScroll') { res.scrollOut = true; break; }
  }
  return res;
};

// Bulk convert (user 2026-12-28): Fabric → Refine Stone (5:1) per rarity, up to the chosen number
// of conversions ('all' = every full 5 the bag has), 100 a write as the game allows.
// `limits` = { RARITY: n | 'all' }; 0 / missing = that rarity is left alone.
function convertPlan(fabric, limits) {
  const out = [];
  for (const r of RARITIES) {
    const lim = limits?.[r];
    if (lim == null || lim === '' || lim === 0 || lim === '0') continue;
    const can = Math.floor((Number(fabric?.[r]) || 0) / 5);
    const want = lim === 'all' ? can : Math.min(can, Math.max(0, Math.floor(Number(lim) || 0)));
    if (want > 0) out.push({ rarity: r, count: want });
  }
  return out;
}
EquipmentService.prototype._convertMany = async function _convertMany(limits, signal) {
  await this._loadInventory(signal);
  const plan = convertPlan(materialSummary(this.raw.inventory).fabric, limits);
  const res = { converted: 0, stones: {}, writes: 0 };
  for (const { rarity, count } of plan) {
    let left = count;
    while (left > 0) {
      if (signal.aborted) throw abortError();
      const n = Math.min(MAX_PER_ACTION, left);
      this._set({ step: 'convert', stepParams: { rarity, count: n } });
      const r = await this._write('convert:convertFabricToStone', { userId: this.userId, rarity, conversions: n }, 'convert:convertFabricToStoneResult', signal);
      if (!r?.success) throw new Error(r?.message || r?.error || 'Convert refused');
      res.writes++; res.converted += n; res.stones[titleCase(rarity)] = (res.stones[titleCase(rarity)] || 0) + n;
      left -= n;
    }
  }
  if (res.writes) await this._loadInventory(signal);
  return res;
};

// Exclusive pieces (user 2026-12-28): 50 Shattered <Slot> Essence make the exclusive piece of ONE player
// (790 recipes). Never a random player: a roster player who already has exclusive pieces of his own
// but not this slot gets it (the most pieces first); otherwise the user chooses among the roster
// players this slot has an exclusive for. A wrong piece costs money to change.
// → [{ type, essence, units:[{ auto: candidate|null }], candidates:[{ playerId, name, rating, recipeId, recipeName, own, gear }] }]
function exclusiveChoices(raw, recipes) {
  const m = materialSummary(raw?.inventory);
  const qty = name => m.other.find(o => o.name === name)?.quantity || 0;
  const roster = wearers(raw, 'all');
  const pieces = gearPieces(raw);
  const byId = new Map(pieces.map(g => [g.id, g]));
  const ownOf = pl => pieces.filter(g => g.exclusive && (g.ownerIds.some(id => pl.ids.includes(id)) || g.ownerNames.some(n => pl.names.includes(n))));
  const recs = (recipes || []).filter(r => r.resultItem?.exclusivePlayerId && GEAR_TYPES.includes(r.resultItem?.type) && (r.ingredients || []).length && r.ingredients.every(i => !isGear(i.material)));
  const out = [];
  for (const type of GEAR_TYPES) {
    const forType = recs.filter(r => r.resultItem.type === type);
    if (!forType.length) continue;
    const ing = forType[0].ingredients[0];
    const essence = qty(ing.material?.name);
    const units = Math.floor(essence / Math.max(1, ing.quantity));
    if (units < 1) continue;
    const candidates = [];
    for (const pl of roster) {
      const r = forType.find(x => [x.resultItem.exclusivePlayerId, x.resultItem.exclusivePlayerId2].filter(Boolean).map(String).some(id => pl.ids.includes(id))
        || [x.resultItem.exclusivePlayerName, x.resultItem.exclusivePlayerName2].filter(Boolean).map(n => String(n).trim().toLowerCase()).some(n => pl.names.includes(n)));
      if (!r) continue;
      const own = ownOf(pl);
      if (own.some(g => g.type === type)) continue; // he has this slot already
      const gear = Object.fromEntries(GEAR_TYPES.map(t => { const g = byId.get(pl.gear[t]); return [t, g ? (g.exclusive ? 'EXCLUSIVE' : String(g.rarity).toUpperCase()) : null]; }));
      candidates.push({ playerId: pl.playerId, name: pl.name, rating: pl.rating, bench: pl.bench, recipeId: r.id, recipeName: r.resultItem.name, own: own.length, gear });
    }
    // the automatic choice per unit: players with exclusive pieces of their own, the most first
    const autos = candidates.filter(c => c.own > 0).sort((a, b) => b.own - a.own);
    out.push({ type, essence, essenceName: ing.material?.name, units: Array.from({ length: Math.min(units, Math.max(1, candidates.length)) }, (_, k) => ({ auto: autos[k] || null })), candidates });
  }
  return out;
}
EquipmentService.prototype._exclusiveScan = async function _exclusiveScan(signal) {
  await this._connect(signal);
  await this._loadInventory(signal);
  if (!this.recipes) {
    const recipes = await this._call('craft:getCraftingRecipes', undefined, 'craft:craftingRecipes', signal);
    if (Array.isArray(recipes)) this.recipes = recipes;
  }
  return { slots: exclusiveChoices(this.raw, this.recipes) };
};
// picks: [{ recipeId, playerId }] on this account: crafted and put on that player
EquipmentService.prototype._exclusiveCraft = async function _exclusiveCraft(picks, signal) {
  await this._connect(signal);
  await this._loadInventory(signal);
  if (!this.recipes) {
    const recipes = await this._call('craft:getCraftingRecipes', undefined, 'craft:craftingRecipes', signal);
    if (Array.isArray(recipes)) this.recipes = recipes;
  }
  const res = { crafted: 0, equipped: 0, short: [], failed: 0 };
  for (const p of picks) {
    if (signal.aborted) throw abortError();
    const recipe = recipeRows(this.recipes).find(r => r.id === p.recipeId && r.exclusive);
    if (!recipe) { res.short.push('no recipe'); continue; }
    if (this._craftsCovered(recipe) < 1) { res.short.push(`${recipe.name} (${recipe.ingredients.map(i => i.name).join(', ')})`); continue; }
    const made = await this._craft(recipe.id, 1, signal);
    res.crafted++;
    const id = made?.createdId || gearPieces(this.raw).filter(g => g.itemId === recipe.resultItemId && !g.wornBy)[0]?.id;
    const pl = wearers(this.raw, 'all').find(x => x.playerId === p.playerId);
    if (!id || !pl) continue;
    try {
      if (pl.gear[recipe.type]) await this._equipWrite('equipment:unequipItem', { playerId: pl.playerId, equipmentSlot: recipe.type }, 'equipment:unequipItemResult', signal);
      await this._equipWrite('equipment:equipItem', { playerId: pl.playerId, inventoryId: id, equipmentSlot: recipe.type }, 'equipment:equipmentUpdated', signal);
      if (wearers(this.raw, 'all').find(x => x.playerId === pl.playerId)?.gear[recipe.type] === id) res.equipped++; else res.failed++;
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      res.failed++; res.error = error.message;
    }
  }
  return res;
};

// The same on many accounts at once (each on its own connection, as the other batches).
EquipmentService.prototype._batchEach = async function _batchEach(mode, accountIds, job, work) {
  if (this.batch?.running) throw new Error('A batch is already running.');
  const accounts = [...new Set(accountIds)].filter(id => this.store.getAccounts().some(a => a.id === id));
  if (!accounts.length) throw new Error('Choose at least one account.');
  const results = []; const active = new Set(); const workers = new Map();
  this.batch = { running: true, mode, total: accounts.length, done: 0, account: null, results, stop: false, workers };
  this.onChanged?.();
  const name = id => this.store.getAccounts().find(a => a.id === id)?.name || id;
  const showActive = () => { this.batch.account = [...active].map(name).join(', ') || null; this.onChanged?.(); };
  const runAccount = async accountId => {
    if (this.batch.stop) return;
    const own = this.accountId === accountId;
    const eq = own ? this : new EquipmentService({ store: this.store, activity: this.activity, sessions: this.sessions, createSocket: this.createSocket, fetchImpl: this.fetch, writeGapScale: this.writeGapScale });
    if (!own) { eq.recipes = this.recipes; eq.accountId = accountId; workers.set(accountId, eq); }
    active.add(accountId); showActive();
    const row = { account: name(accountId), accountId, result: 'skipped', detail: '' };
    try {
      const r = await eq._exclusive(job, signal => work(eq, signal));
      if (r?.stopped) row.result = 'stopped';
      else Object.assign(row, r, { result: 'done' });
    } catch (error) { row.result = 'error'; row.detail = error.message; }
    finally {
      results.push(row); this.batch.done++;
      if (!own) { if (!this.recipes && eq.recipes) this.recipes = eq.recipes; await eq.close().catch(() => {}); workers.delete(accountId); }
      active.delete(accountId); showActive();
    }
  };
  try { await eachAtOnce(accounts, runAccount, WIDE); }
  finally {
    this.batch = { ...this.batch, running: false, account: null, workers: null };
    this.onChanged?.();
  }
  return results;
};

EquipmentService.prototype.batchOutfit = async function batchOutfit({ accountIds = [], rarity, base = 'make', worn = false, who = 'five' } = {}) {
  const r = String(rarity || '').toUpperCase();
  if (!RARITIES.includes(r)) throw new Error('Choose the quality.');
  const opts = { base: base === 'ready' ? 'ready' : 'make', worn: Boolean(worn), who: ['five', 'bench', 'all'].includes(who) ? who : 'five' };
  this.activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.outfitStart', params: { rarity: titleCase(r), accounts: accountIds.length }, message: `First five: ${titleCase(r)} gear on ${accountIds.length} account(s)` });
  const results = await this._batchEach('outfit', accountIds, 'outfit', (eq, signal) => eq._outfit(r, opts, signal));
  const done = results.filter(x => x.result === 'done');
  const crafted = done.reduce((n, x) => n + (x.crafted || 0), 0);
  const equipped = done.reduce((n, x) => n + (x.equipped || 0), 0);
  const short = done.filter(x => x.short?.length).length;
  const errors = results.filter(x => x.result === 'error').length;
  this.activity.add({ level: errors ? 'warning' : 'success', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.outfitDone', params: { rarity: titleCase(r), accounts: done.length, crafted, equipped, short, errors }, message: `First five (${titleCase(r)}): ${done.length} account(s) · ${crafted} crafted · ${equipped} put on · ${short} short of materials · ${errors} error(s)` });
  return results;
};

EquipmentService.prototype.batchStarterEnhance = async function batchStarterEnhance({ accountIds = [], rarity, target } = {}) {
  const r = String(rarity || '').toUpperCase();
  if (!RARITIES.includes(r)) throw new Error('Choose the quality.');
  const goal = Math.floor(Number(target));
  if (!(goal >= 1 && goal <= MAX_ENHANCE_LEVEL)) throw new Error('Enter a target.');
  this.activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.starEnhStart', params: { rarity: titleCase(r), target: goal, accounts: accountIds.length }, message: `First five enhance: ${titleCase(r)} and up to +${goal} on ${accountIds.length} account(s)` });
  const results = await this._batchEach('starEnhance', accountIds, 'enhance', (eq, signal) => eq._starterEnhance(r, goal, signal));
  const done = results.filter(x => x.result === 'done');
  const pieces = done.reduce((n, x) => n + (x.pieces || 0), 0);
  const reached = done.reduce((n, x) => n + (x.reached || 0), 0);
  const stoneOut = done.filter(x => x.stoneOut?.length).length;
  const errors = results.filter(x => x.result === 'error').length;
  this.activity.add({ level: errors ? 'warning' : 'success', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.starEnhDone', params: { target: goal, accounts: done.length, pieces, reached, stoneOut, errors }, message: `First five enhance +${goal}: ${done.length} account(s) · ${reached}/${pieces} piece(s) at +${goal} · stones ran out on ${stoneOut} · ${errors} error(s)` });
  return results;
};

EquipmentService.prototype.batchRefine = async function batchRefine({ accountIds = [], rarity, target, worn = true } = {}) {
  const min = String(rarity || '').toUpperCase();
  if (!REFINE_GROUPS.includes(min)) throw new Error('Choose the quality.');
  const goal = Math.floor(Number(target));
  if (!(goal >= 1 && goal <= 50)) throw new Error('Enter a target.');
  const label = titleCase(min);
  this.activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.refineBatchStart', params: { rarity: label, target: goal, accounts: accountIds.length }, message: `Bulk refine: ${label} and up to refine ${goal} on ${accountIds.length} account(s)` });
  const results = await this._batchEach('refineBatch', accountIds, 'refine', (eq, signal) => eq._refineTier(min, goal, Boolean(worn), signal));
  const done = results.filter(x => x.result === 'done');
  const pieces = done.reduce((n, x) => n + (x.pieces || 0), 0);
  const reached = done.reduce((n, x) => n + (x.reached || 0), 0);
  const oreOut = done.filter(x => x.oreOut).length;
  const errors = results.filter(x => x.result === 'error').length;
  this.activity.add({ level: errors ? 'warning' : 'success', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.refineBatchDone', params: { target: goal, accounts: done.length, pieces, reached, oreOut, errors }, message: `Bulk refine ${goal}: ${done.length} account(s) · ${reached}/${pieces} piece(s) at ${goal} · Ore ran out on ${oreOut} · ${errors} error(s)` });
  return results;
};

EquipmentService.prototype.batchEnchant = async function batchEnchant({ accountIds = [], rarity, target, maxTries = 10, worn = true } = {}) {
  const min = String(rarity || '').toUpperCase();
  if (!REFINE_GROUPS.includes(min)) throw new Error('Choose the quality.');
  const goal = Math.floor(Number(target));
  if (!(goal >= 1 && goal <= 100)) throw new Error('Enter a target %.');
  const tries = Math.floor(Number(maxTries));
  if (!(tries >= 1 && tries <= 1000)) throw new Error('Enter the scrolls per piece.');
  const label = titleCase(min);
  this.activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.enchantBatchStart', params: { rarity: label, target: goal, tries, accounts: accountIds.length }, message: `Bulk enchant: ${label} and up to ${goal}% on ${accountIds.length} account(s) · at most ${tries} scroll(s) a piece` });
  const results = await this._batchEach('enchantBatch', accountIds, 'enchant', (eq, signal) => eq._enchantTier(min, goal, tries, Boolean(worn), signal));
  const done = results.filter(x => x.result === 'done');
  const pieces = done.reduce((n, x) => n + (x.pieces || 0), 0);
  const reached = done.reduce((n, x) => n + (x.reached || 0), 0);
  const scrolls = done.reduce((n, x) => n + (x.scrolls || 0), 0);
  const scrollOut = done.filter(x => x.scrollOut).length;
  const errors = results.filter(x => x.result === 'error').length;
  this.activity.add({ level: errors ? 'warning' : 'success', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.enchantBatchDone', params: { target: goal, accounts: done.length, pieces, reached, scrolls, scrollOut, errors }, message: `Bulk enchant ${goal}%: ${done.length} account(s) · ${reached}/${pieces} piece(s) at ${goal}% · ${scrolls} scroll(s) used · scrolls ran out on ${scrollOut} · ${errors} error(s)` });
  return results;
};

EquipmentService.prototype.batchConvert = async function batchConvert({ accountIds = [], limits = {} } = {}) {
  const clean = {};
  for (const r of RARITIES) { const v = limits?.[r]; if (v === 'all') clean[r] = 'all'; else if (Math.floor(Number(v)) > 0) clean[r] = Math.floor(Number(v)); }
  if (!Object.keys(clean).length) throw new Error('Choose at least one rarity.');
  const what = Object.entries(clean).map(([r, v]) => `${titleCase(r)} ${v === 'all' ? 'all' : v}`).join(', ');
  this.activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.convertBatchStart', params: { what, accounts: accountIds.length }, message: `Bulk convert (${what}) on ${accountIds.length} account(s)` });
  const results = await this._batchEach('convertBatch', accountIds, 'convert', (eq, signal) => eq._convertMany(clean, signal));
  const done = results.filter(x => x.result === 'done');
  const stones = done.reduce((n, x) => n + (x.converted || 0), 0);
  const errors = results.filter(x => x.result === 'error').length;
  this.activity.add({ level: errors ? 'warning' : 'success', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.convertBatchDone', params: { accounts: done.length, stones, errors }, message: `Bulk convert: ${done.length} account(s) · ${stones} Refine Stone(s) made · ${errors} error(s)` });
  return results;
};

EquipmentService.prototype.batchExclusiveScan = async function batchExclusiveScan({ accountIds = [] } = {}) {
  return this._batchEach('exclusiveScan', accountIds, 'scan', (eq, signal) => eq._exclusiveScan(signal));
};
// picks: [{ accountId, recipeId, playerId }] (what the user chose / confirmed)
EquipmentService.prototype.batchExclusiveCraft = async function batchExclusiveCraft({ picks = [] } = {}) {
  const by = new Map();
  for (const p of picks) if (p?.accountId && p.recipeId && p.playerId) { if (!by.has(p.accountId)) by.set(p.accountId, []); by.get(p.accountId).push(p); }
  if (!by.size) throw new Error('Choose at least one player.');
  this.activity.add({ level: 'info', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.exclusiveStart', params: { pieces: picks.length, accounts: by.size }, message: `Exclusive: ${picks.length} piece(s) on ${by.size} account(s)` });
  const results = await this._batchEach('exclusiveCraft', [...by.keys()], 'craft', (eq, signal) => eq._exclusiveCraft(by.get(eq.accountId), signal));
  const done = results.filter(x => x.result === 'done');
  const crafted = done.reduce((n, x) => n + (x.crafted || 0), 0);
  const equipped = done.reduce((n, x) => n + (x.equipped || 0), 0);
  const errors = results.filter(x => x.result === 'error').length;
  this.activity.add({ level: errors ? 'warning' : 'success', accountId: null, accountName: '', taskName: 'Equipment', code: 'eq.exclusiveDone', params: { accounts: done.length, crafted, equipped, errors }, message: `Exclusive: ${done.length} account(s) · ${crafted} crafted · ${equipped} put on · ${errors} error(s)` });
  return results;
};

module.exports = { EquipmentService, refineBatchOrder, enchantBatchOrder, convertPlan, rarityCap, setUpgradeTargets, exclusiveChoices, outfitPlan, outfitNeed, outfitNeeds, gradeScore, starterEnhanceOrder, gearScore, enhanceStoneCost, stonesToClimb, MAX_ENHANCE_LEVEL, materialSummary, gearRows, recipeRows, collectionRows, planCollection, rosterRows, materialPlan, dismantlePick, RARITIES };
