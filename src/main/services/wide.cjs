// Every account at once (user 2026-11-11: "RAM yemiyorsa hepsini aynı anda çalıştır"). A game
// socket is a small socket.io connection, not a browser: 141 of them cost a few MB. Only the
// Chromium login fallback stays limited (game-sessions.cjs).
const WIDE = 200;

// Runs fn(item, index) for every item, `limit` at a time. An error in one never stops the others.
async function eachAtOnce(items, fn, limit = WIDE) {
  const list = [...(items || [])];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), list.length) }, async () => {
    for (let i; (i = next++) < list.length;) { try { await fn(list[i], i); } catch {} }
  }));
}

// Same, each lane with a socket of its own (GameSocket.call() answers one request at a time per
// socket, so a shared socket would line the accounts up again). `open()` makes a socket; one that
// fails is closed and the lane opens a new one for its next item. onError(item, error) is told.
async function eachWithSocket(items, open, fn, { limit = WIDE, onError = null } = {}) {
  const list = [...(items || [])];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), list.length) }, async () => {
    let gs = null;
    try {
      for (let i; (i = next++) < list.length;) {
        try { gs ||= await open(); await fn(gs, list[i], i); }
        catch (error) { try { onError?.(list[i], error); } catch {} try { gs?.close(); } catch {} gs = null; }
      }
    } finally { try { gs?.close(); } catch {} }
  }));
}

// Long match runs (Go-up, PVP, Tower, Daily Boss…; user 2026-11-27): only the START is limited.
// At most `limit` accounts are starting at the same time; an account frees its place as soon as
// it calls `started()` (its first match began) or ends, so the next group starts while the first
// one is still playing — every account ends up playing at once, none waits for another's run.
async function eachStaggered(items, fn, limit = WIDE) {
  let active = 0;
  const waiters = [];
  const acquire = () => (active < limit ? (active++, Promise.resolve()) : new Promise(resolve => waiters.push(resolve)));
  const release = () => { const next = waiters.shift(); if (next) next(); else active--; };
  const feed = items instanceof Feed ? items : null;
  const one = async (item, i) => {
    feed?.live.add(item);
    try { await oneInner(item, i); } finally { feed?._settle(item); }
  };
  const oneInner = async (item, i) => {
    await acquire();
    let held = true;
    const started = () => { if (held) { held = false; release(); } };
    try { await fn(item, i, started); } catch {} finally { started(); }
  };
  if (items instanceof Feed) {
    const tasks = [];
    let i = 0;
    for await (const item of items) tasks.push(one(item, i++));
    await Promise.all(tasks);
    return;
  }
  await Promise.all([...(items || [])].map(one));
}

// Items that may still arrive while a run works on the first ones (Toplu Başlat, user
// 2026-11-27: an account that finished one system goes on to the next at once). The run ends
// when the feed is closed and every item is done.
// `auto` (a run started by hand, user 2026-12-25): the feed closes itself when every item that came
// is done (and `keep()` says nothing else will come), so accounts can be added while it goes.
class Feed {
  constructor(items = [], { auto = false, keep = null } = {}) { this.items = [...items]; this.closed = false; this.wake = null; this.auto = auto; this.keep = keep; this.live = new Set(); }
  push(items) { if (this.closed) return false; this.items.push(...items); this.wake?.(); return true; }
  close() { this.closed = true; this.wake?.(); }
  // the item is waiting or being worked on
  has(item) { return this.live.has(item) || this.items.includes(item); }
  _settle(item) { this.live.delete(item); this.check(); }
  check() { if (this.auto && !this.closed && !this.live.size && !this.items.length && !this.keep?.()) this.close(); }
  // accounts brought into a running run: new ones and ones whose part is over (error, stopped,
  // done) start again; one still waiting / working is left alone. → { added, busy } | null (closed)
  add(ids, init) {
    if (this.closed) return null;
    const added = [];
    const busy = [];
    for (const id of ids) { if (this.has(id) || added.includes(id)) busy.push(id); else { init(id); added.push(id); } }
    this.push(added);
    return { added, busy };
  }
  async *[Symbol.asyncIterator]() {
    for (;;) {
      if (this.items.length) { yield this.items.shift(); continue; }
      if (this.closed) return;
      await new Promise(resolve => { this.wake = resolve; });
      this.wake = null;
    }
  }
}

// Many anonymous reads (ack) over a few sockets (2026-12-03: Scout Avcısı opened 200 sockets on
// every 10-second scan and the app's RAM climbed): `sockets` connections, each with `perSocket`
// requests in flight, so the same speed with 8 sockets instead of 200. A socket that drops is
// replaced for the lane's next item. Only for ack()-style requests (several may share a socket).
// 2026-12-28: the game refuses more than ~30 requests in 10 s on one connection; each connection now
// paces itself (~1.8/s), so more lanes keep the speed
async function eachOnFewSockets(items, open, fn, { sockets = 32, perSocket = 25, onError = null } = {}) {
  const list = [...(items || [])];
  if (!list.length) return;
  let next = 0;
  const lanes = Math.max(1, Math.min(sockets, Math.ceil(list.length / perSocket)));
  await Promise.all(Array.from({ length: lanes }, async () => {
    let gs = null, opening = null;
    const get = () => {
      if (gs) return Promise.resolve(gs);
      opening ||= open().then(s => (gs = s), error => { opening = null; throw error; });
      return opening;
    };
    try {
      await Promise.all(Array.from({ length: perSocket }, async () => {
        for (let i; (i = next++) < list.length;) {
          try { await fn(await get(), list[i], i); }
          catch (error) {
            try { onError?.(list[i], error); } catch {}
            if (gs?.socket && gs.socket.connected === false) { try { gs.close(); } catch {} gs = null; opening = null; }
          }
        }
      }));
    } finally { try { gs?.close(); } catch {} }
  }));
}

// Anonymous ack() reads of a long run shared over a few sockets (2026-12-04 Go-up: 1145 accounts
// polled ONE shared /simulation-socket/, it stopped answering, it was closed for everyone and every
// account reopened it at once). At most `perSocket` requests are in flight on a socket; the rest
// wait their turn here (their timeout starts when sent, not while waiting). A socket that does not
// answer or drops is replaced, the other sockets go on.
class AckPool {
  constructor(open, { sockets = 8, perSocket = 10 } = {}) {
    this.open = open;
    this.perSocket = Math.max(1, perSocket);
    this.lanes = Array.from({ length: Math.max(1, sockets) }, () => ({ gs: null, opening: null, load: 0 }));
    this.waiters = [];
    this.closed = false;
  }
  _abort() { const e = new Error('Aborted'); e.name = 'AbortError'; return e; }
  async _acquire(signal) {
    for (;;) {
      if (this.closed || signal?.aborted) throw this._abort();
      let lane = null;
      for (const l of this.lanes) if (l.load < this.perSocket && (!lane || l.load < lane.load)) lane = l;
      if (lane) { lane.load++; return lane; }
      await new Promise((resolve, reject) => {
        const w = () => { signal?.removeEventListener('abort', onAbort); resolve(); };
        const onAbort = () => { const i = this.waiters.indexOf(w); if (i >= 0) this.waiters.splice(i, 1); reject(this._abort()); };
        this.waiters.push(w);
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    }
  }
  _release(lane) { lane.load--; this.waiters.shift()?.(); }
  _drop(lane, gs) { if (gs && lane.gs === gs) { try { gs.close(); } catch {} lane.gs = null; } }
  _socket(lane) {
    if (lane.gs && lane.gs.socket?.connected !== false) return Promise.resolve(lane.gs);
    this._drop(lane, lane.gs);
    lane.opening ||= this.open().then(gs => {
      lane.opening = null;
      if (this.closed) { try { gs.close(); } catch {} throw this._abort(); }
      lane.gs = gs;
      return gs;
    }, error => { lane.opening = null; throw error; });
    return lane.opening;
  }
  async ack(event, payload, options = {}) {
    const lane = await this._acquire(options.signal);
    let gs = null;
    try {
      gs = await this._socket(lane);
      return await gs.ack(event, payload, options);
    } catch (error) {
      if (error?.name !== 'AbortError') this._drop(lane, gs);
      throw error;
    } finally { this._release(lane); }
  }
  close() {
    this.closed = true;
    for (const lane of this.lanes) this._drop(lane, lane.gs);
    for (const w of this.waiters.splice(0)) w();
  }
}

module.exports = { WIDE, eachAtOnce, eachWithSocket, eachOnFewSockets, eachStaggered, Feed, AckPool };
