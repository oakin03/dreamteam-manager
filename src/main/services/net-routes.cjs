const { spawn, execFile } = require('child_process');
const net = require('net');
const fs = require('fs');

// IP routes (user 2026-12-17): the game lets at most 20 teams of one IP play PK at once. Chosen
// accounts go out through other IPs: free cloud servers (Oracle Cloud Always Free) reached over an
// SSH tunnel. On each server a tiny HTTP proxy listens on 127.0.0.1:8888 only (installed by
// "prepare"), so it is never open to the internet; this PC runs `ssh -N -L <port>:127.0.0.1:8888`
// per server and the routed accounts' sign-ins (undici ProxyAgent), game sockets (HttpsProxyAgent)
// and browser windows (Chromium proxy) use http://127.0.0.1:<port>. A server whose tunnel is down
// does NOT fall back to the home IP (that would break the IP split): its accounts wait until it is
// back. Settings: settings.netRoutes = { proxies: [{ id, name, host, user, keyPath, enabled, accountIds }] }.
const REMOTE_PORT = 8888;
const BASE_PORT = 18890;
const SSH = process.platform === 'win32' ? 'C:\\Windows\\System32\\OpenSSH\\ssh.exe' : 'ssh';
const RESTART_MS = [3000, 5000, 10000, 30000, 60000];
// One ssh connection carried every account of a server: with ~1100 accounts a request through it took
// 6-17 s (a fresh second tunnel to the same server: 0.9 s) and sign-ins / sockets timed out. Each server
// now gets LANES parallel tunnels and every account always uses the same one (same IP for all of them).
const LANES = 8;
const laneOf = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % LANES; };
const laneKey = (id, lane) => `${id}#${lane}`;

// the proxy that runs on the server (Python 3, no packages)
const PROXY_PY = String.raw`import asyncio
from urllib.parse import urlsplit
PORT = ${REMOTE_PORT}
async def pipe(r, w):
    try:
        while True:
            d = await r.read(65536)
            if not d:
                break
            w.write(d)
            await w.drain()
    except Exception:
        pass
    finally:
        try:
            w.close()
        except Exception:
            pass
async def handle(cr, cw):
    try:
        head = await asyncio.wait_for(cr.readuntil(b'\r\n\r\n'), 30)
        line = head.split(b'\r\n', 1)[0].decode('latin1')
        method, target, _ = line.split(' ', 2)
        if method == 'CONNECT':
            host, port = target.rsplit(':', 1)
            ur, uw = await asyncio.wait_for(asyncio.open_connection(host, int(port)), 15)
            cw.write(b'HTTP/1.1 200 Connection established\r\n\r\n')
            await cw.drain()
        else:
            u = urlsplit(target)
            path = (u.path or '/') + ('?' + u.query if u.query else '')
            rest = head.split(b'\r\n', 1)[1]
            ur, uw = await asyncio.wait_for(asyncio.open_connection(u.hostname, u.port or 80), 15)
            uw.write(f'{method} {path} HTTP/1.1\r\n'.encode() + rest)
            await uw.drain()
    except Exception:
        try:
            cw.write(b'HTTP/1.1 502 Bad Gateway\r\n\r\n')
            await cw.drain()
            cw.close()
        except Exception:
            pass
        return
    await asyncio.gather(pipe(cr, uw), pipe(ur, cw))
async def main():
    s = await asyncio.start_server(handle, '127.0.0.1', PORT, limit=1 << 20)
    async with s:
        await s.serve_forever()
asyncio.run(main())
`;

function prepareScript(user) {
  return [
    'set -e',
    `cat > /home/${user}/dtproxy.py <<'PYEOF'`, PROXY_PY, 'PYEOF',
    "sudo tee /etc/systemd/system/dtproxy.service >/dev/null <<'SVCEOF'",
    '[Unit]', 'Description=DreamTeam Manager local proxy (127.0.0.1 only)', 'After=network-online.target', '',
    '[Service]', `ExecStart=/usr/bin/python3 /home/${user}/dtproxy.py`, 'Restart=always', 'RestartSec=3', `User=${user}`, 'OOMScoreAdjust=-900',
    // one proxied connection = 2 open files: at the default 1024 the proxy refused new connections past ~480
    // ('Too many open files', 2026-12-17: half of the Card Factory turns failed with 'websocket error')
    'LimitNOFILE=1048576', '',
    '[Install]', 'WantedBy=multi-user.target', 'SVCEOF',
    'sudo restorecon /etc/systemd/system/dtproxy.service >/dev/null 2>&1 || true',
    // The free 1 GB server froze twice a day: the hourly package-cache refresh (dnf makecache) takes
    // ~750 MB, the kernel runs out of memory and the server stops answering (seen on its console).
    'sudo systemctl disable --now dnf-makecache.timer >/dev/null 2>&1 || true',
    'sudo systemctl disable --now apt-daily.timer apt-daily-upgrade.timer >/dev/null 2>&1 || true',
    // a second free server came with 448 MB of its 1 GB kept for crash dumps (crashkernel): give it back
    // (takes effect at the next restart of the server)
    'sudo systemctl disable kdump >/dev/null 2>&1 || true',
    "grep -q crashkernel /proc/cmdline && command -v grubby >/dev/null && sudo grubby --update-kernel=ALL --remove-args=crashkernel >/dev/null 2>&1 || true",
    "swapon --show --noheadings | grep -q . || { sudo fallocate -l 1G /.swapfile && sudo chmod 600 /.swapfile && sudo mkswap /.swapfile >/dev/null && sudo swapon /.swapfile && echo '/.swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null; } || true",
    // a 1 GB server tracks at most 7680 connections (nf_conntrack_max) and keeps an idle one 5 days:
    // the 19:00 bursts filled it and the kernel dropped packets ("table full", 2026-12-20/21/23)
    "printf 'net.netfilter.nf_conntrack_max = 65536\\nnet.netfilter.nf_conntrack_tcp_timeout_established = 3600\\n' | sudo tee /etc/sysctl.d/90-dtproxy-conntrack.conf >/dev/null && sudo sysctl -q -p /etc/sysctl.d/90-dtproxy-conntrack.conf || true",
    'sudo systemctl daemon-reload', 'sudo systemctl enable dtproxy >/dev/null 2>&1', 'sudo systemctl restart dtproxy',
    'sleep 2', 'systemctl is-active dtproxy', ''
  ].join('\n');
}

const clean = s => String(s || '').trim();

class NetRoutes {
  constructor({ store, activity = null, onChanged = null, spawnImpl = spawn, now = () => Date.now(), liveUsers = () => require('./sio.cjs').liveUsers(), watchMs = 5000 }) {
    Object.assign(this, { store, activity, spawnImpl, now, liveUsers });
    // online accounts and new sign-ins per IP ('home' = this PC's own IP), user 2026-12-17
    this.logins = { day: null, byRoute: {} };
    this.hourLogins = {};
    if (watchMs) {
      let sig = '';
      this.watch = setInterval(() => { const s = JSON.stringify(this.online()); if (s !== sig) { sig = s; this.onChanged(); } }, watchMs);
      this.watch.unref?.();
      this.hourly = setInterval(() => this.flushLogins(), 60 * 60 * 1000);
      this.hourly.unref?.();
    }
    this.onChanged = onChanged || (() => {});
    this.tunnels = new Map();   // proxy id → { child, port, state, error, ip, restarts, timer, key }
    this.agents = new Map();    // url → HttpsProxyAgent
    this.dispatchers = new Map(); // url → undici ProxyAgent
    this.stopped = false;
  }

  config() {
    const r = this.store.getSettings?.()?.netRoutes || {};
    return { proxies: Array.isArray(r.proxies) ? r.proxies : [] };
  }

  // id → proxy for every routed account (an account in two servers: the first one wins)
  _map() {
    const settings = this.store.getSettings?.();
    if (this._memo?.settings === settings) return this._memo.map;
    const map = new Map();
    for (const p of this.config().proxies) if (p.enabled !== false) for (const id of p.accountIds || []) if (!map.has(id)) map.set(id, p);
    this._memo = { settings, map };
    return map;
  }
  routeOf(accountId) { return this._map().get(accountId)?.id || null; }
  _accountOfUser(userId) {
    if (!userId) return null;
    const accounts = this.store.getAccountProfile?.()?.accounts || {};
    if (this._users?.src !== accounts) this._users = { src: accounts, map: new Map(Object.entries(accounts).map(([id, a]) => [a?.userId, id])) };
    return this._users.map.get(userId) || null;
  }
  routeOfUser(userId) { const id = this._accountOfUser(userId); return id ? this.routeOf(id) : null; }

  // a tunnel of this server: the given lane when it is open, else any open lane (same server, same IP)
  url(proxyId, lane = 0) {
    const own = this.tunnels.get(laneKey(proxyId, lane));
    if (own?.state === 'up') return `http://127.0.0.1:${own.port}`;
    for (let i = 0; i < LANES; i++) { const t = this.tunnels.get(laneKey(proxyId, i)); if (t?.state === 'up') return `http://127.0.0.1:${t.port}`; }
    return own ? `http://127.0.0.1:${own.port}` : null;
  }
  _urlForAccount(accountId) {
    const p = this._map().get(accountId);
    if (!p) return null;
    // a routed account never falls back to the home IP: a server without a tunnel yet gets a port
    // no one listens on, so its connections fail and are retried
    const lane = laneOf(accountId);
    return this.url(p.id, lane) || `http://127.0.0.1:${this._portFor(laneKey(p.id, lane))}`;
  }

  // a game socket of this user (cookie sockets): its proxy agent, or null for the home IP
  agentForUser(userId) {
    const id = this._accountOfUser(userId);
    const u = id ? this._urlForAccount(id) : null;
    if (!u) return null;
    if (!this.agents.has(u)) { const { HttpsProxyAgent } = require('https-proxy-agent'); this.agents.set(u, new HttpsProxyAgent(u)); }
    return this.agents.get(u);
  }
  // a fetch for the account's sign-in HTTP calls, or null for the normal one
  fetchFor(accountId) {
    const u = this._urlForAccount(accountId);
    if (!u) return null;
    const undici = require('undici');
    if (!this.dispatchers.has(u)) this.dispatchers.set(u, new undici.ProxyAgent(u));
    const dispatcher = this.dispatchers.get(u);
    const f = (url, init = {}) => undici.fetch(url, { ...init, dispatcher });
    // the sign-in check's Chrome of this server: one per server (its first lane), not one per lane
    f.proxyUrl = `http://127.0.0.1:${this._portFor(laneKey(this._map().get(accountId).id, 0))}`;
    return f;
  }
  // Chromium's proxy option for the account's browser window, or null
  browserProxy(accountId) { const u = this._urlForAccount(accountId); return u ? { server: u } : null; }

  // ---- online accounts / new sign-ins per IP
  _routeKey(accountId) { return this.routeOf(accountId) || 'home'; }
  // the accounts with an open signed-in game connection, per route
  onlineIds() {
    const out = { home: [] };
    for (const uid of this.liveUsers().keys()) {
      const id = this._accountOfUser(uid);
      if (!id) continue;
      (out[this._routeKey(id)] ||= []).push(id);
    }
    return out;
  }
  online() { const o = {}; for (const [k, v] of Object.entries(this.onlineIds())) o[k] = v.length; return o; }
  _day() { return new Date(this.now() + 3 * 3600e3).toISOString().slice(0, 10); } // the Turkish day
  noteLogin(accountId) {
    const day = this._day();
    if (this.logins.day !== day) this.logins = { day, byRoute: {} };
    const k = this._routeKey(accountId);
    this.logins.byRoute[k] = (this.logins.byRoute[k] || 0) + 1;
    this.hourLogins[k] = (this.hourLogins[k] || 0) + 1;
    this.onChanged();
  }
  loginsToday() { return this.logins.day === this._day() ? { ...this.logins.byRoute } : {}; }
  // one Activity line an hour when there were new sign-ins: how many, from which IP
  flushLogins() {
    const h = this.hourLogins; this.hourLogins = {};
    const total = Object.values(h).reduce((a, b) => a + b, 0);
    if (!total) return;
    const names = new Map(this.config().proxies.map(p => [p.id, p.name || p.host]));
    const servers = Object.entries(h).filter(([k]) => k !== 'home').map(([k, n]) => ` · ${names.get(k) || k} ${n}`).join('');
    this.activity?.add({ level: 'info', accountId: null, accountName: '', taskName: 'IP routes', code: 'nr.newLogins', params: { total, home: h.home || 0, servers }, message: `New sign-ins in the last hour: ${total} · home IP ${h.home || 0}${servers}` });
  }

  // ---- settings from the page
  save(list) {
    const seen = new Set();
    const proxies = (Array.isArray(list) ? list : []).slice(0, 20).map((p, i) => {
      const id = clean(p.id) || `px${this.now().toString(36)}${i}`;
      const accountIds = [...new Set((p.accountIds || []).map(String))].filter(a => !seen.has(a) && seen.add(a));
      return { id, name: clean(p.name).slice(0, 40) || clean(p.host), host: clean(p.host), user: clean(p.user) || 'opc', keyPath: clean(p.keyPath), enabled: p.enabled !== false, accountIds };
    }).filter(p => p.host);
    const s = this.store.getSettings?.() || {};
    this.store.saveSettings?.({ ...s, netRoutes: { proxies } });
    this.apply();
    return this.snapshot();
  }

  _portFor(id) {
    this.ports ||= new Map();
    if (!this.ports.has(id)) {
      const used = new Set(this.ports.values());
      let port = BASE_PORT;
      while (used.has(port)) port++;
      this.ports.set(id, port);
    }
    return this.ports.get(id);
  }

  // ---- tunnels
  apply() {
    if (this.stopped) return;
    const want = new Map(this.config().proxies.filter(p => p.enabled !== false && p.host && p.keyPath).map(p => [p.id, p]));
    for (const [key, t] of this.tunnels) {
      const p = want.get(t.proxyId);
      if (!p || t.key !== `${p.host}|${p.user}|${p.keyPath}`) this._closeLane(key);
    }
    for (const [, p] of want) for (let lane = 0; lane < LANES; lane++) if (!this.tunnels.has(laneKey(p.id, lane))) this._open(p, lane);
    this.onChanged();
  }

  _close(id) { for (let lane = 0; lane < LANES; lane++) this._closeLane(laneKey(id, lane)); }
  _closeLane(key) {
    const t = this.tunnels.get(key);
    if (!t) return;
    t.closing = true;
    clearTimeout(t.timer);
    try { t.child?.kill(); } catch {}
    this.tunnels.delete(key);
  }

  _fixKey(keyPath) {
    if (process.platform !== 'win32') { try { fs.chmodSync(keyPath, 0o600); } catch {} return Promise.resolve(); }
    // OpenSSH on Windows refuses a key others can read
    const user = process.env.USERNAME;
    const run = args => new Promise(res => execFile('icacls', args, { windowsHide: true }, () => res()));
    return run([keyPath, '/inheritance:r']).then(() => run([keyPath, '/grant:r', `${user}:(R)`])).then(() => run([keyPath, '/remove:g', '*S-1-5-11', '*S-1-5-32-545', '*S-1-1-0']));
  }

  _open(p, lane = 0) {
    const tk = laneKey(p.id, lane);
    const port = this._portFor(tk);
    const t = { proxyId: p.id, lane, port, state: 'starting', error: null, restarts: 0, key: `${p.host}|${p.user}|${p.keyPath}`, child: null, timer: null };
    this.tunnels.set(tk, t);
    const start = async () => {
      if (t.closing || this.stopped) return;
      if (!fs.existsSync(p.keyPath)) { t.state = 'down'; t.error = 'key file not found'; this.onChanged(); return; }
      await this._fixKey(p.keyPath);
      t.state = 'starting'; this.onChanged();
      const args = ['-i', p.keyPath, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=4', '-o', 'ConnectTimeout=20',
        '-o', 'ExitOnForwardFailure=yes', '-N', '-L', `${port}:127.0.0.1:${REMOTE_PORT}`, `${p.user}@${p.host}`];
      let child;
      try { child = this.spawnImpl(SSH, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }); } catch (error) { t.state = 'down'; t.error = error.message; this.onChanged(); return; }
      t.child = child;
      let err = '';
      child.stderr?.on('data', d => { err = (err + d).slice(-400); });
      const ready = setTimeout(() => this._probe(port).then(ok => { if (ok && t.child === child) { t.state = 'up'; t.error = null; t.restarts = 0; this.onChanged(); } }), 2500);
      child.on('exit', () => {
        clearTimeout(ready);
        if (t.closing || this.stopped) return;
        t.state = 'down';
        t.error = err.trim().split('\n').filter(l => !/^Warning: Permanently added/.test(l)).pop() || 'the tunnel closed';
        // all lanes of a server usually close together: one line a minute per server
        this.downLogged ||= new Map();
        if (this.now() - (this.downLogged.get(p.id) || 0) > 60000) {
          this.downLogged.set(p.id, this.now());
          this.activity?.add({ level: 'warning', accountId: null, accountName: '', taskName: 'IP routes', code: 'nr.tunnelDown', params: { name: p.name, error: t.error }, message: `${p.name}: the tunnel closed (${t.error}) · opening it again` });
        }
        this.onChanged();
        t.timer = setTimeout(start, RESTART_MS[Math.min(t.restarts++, RESTART_MS.length - 1)]);
        t.timer.unref?.();
      });
    };
    start();
  }

  _probe(port) {
    return new Promise(res => {
      const s = net.connect(port, '127.0.0.1');
      s.once('connect', () => { s.destroy(); res(true); });
      s.once('error', () => res(false));
      setTimeout(() => { s.destroy(); res(false); }, 3000);
    });
  }

  // the IP the world sees through this server
  async check(id) {
    const u = this.url(id);
    if (!u) throw new Error('The tunnel of this server is not open.');
    const undici = require('undici');
    const r = await undici.fetch('https://api.ipify.org', { dispatcher: new undici.ProxyAgent(u), signal: AbortSignal.timeout(15000) });
    const ip = (await r.text()).trim();
    this.ips ||= new Map();
    this.ips.set(id, ip);
    this.onChanged();
    return ip;
  }

  // installs / restarts the proxy on the server (Python 3 and sudo, as on Oracle Linux / Ubuntu)
  prepare(id) {
    const p = this.config().proxies.find(x => x.id === id);
    if (!p) return Promise.reject(new Error('Server not found.'));
    return this._fixKey(p.keyPath).then(() => new Promise((resolve, reject) => {
      const child = this.spawnImpl(SSH, ['-i', p.keyPath, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=20', `${p.user}@${p.host}`, 'bash -s'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '', err = '';
      child.stdout.on('data', d => { out += d; });
      child.stderr.on('data', d => { err += d; });
      child.on('error', reject);
      child.on('exit', code => {
        if (code === 0 && /active/.test(out)) {
          this.activity?.add({ level: 'success', accountId: null, accountName: '', taskName: 'IP routes', code: 'nr.prepared', params: { name: p.name }, message: `${p.name}: the proxy is installed and running` });
          this._close(id); this.apply();
          resolve(true);
        } else reject(new Error((err || out).trim().split('\n').filter(l => !/^Warning: Permanently added/.test(l)).slice(-2).join(' · ') || `ssh exited with ${code}`));
      });
      child.stdin.end(prepareScript(p.user));
    }));
  }

  snapshot() {
    return {
      online: this.online(),
      logins: this.loginsToday(),
      proxies: this.config().proxies.map(p => {
        const lanes = Array.from({ length: LANES }, (_, i) => this.tunnels.get(laneKey(p.id, i))).filter(Boolean);
        const up = lanes.filter(t => t.state === 'up').length;
        const first = lanes.find(t => t.state !== 'up') || lanes[0];
        // up while any lane is open (accounts of a closed lane use an open one); the error tells how many
        const state = p.enabled === false ? 'off' : up ? 'up' : first?.state || 'down';
        const error = up && up < lanes.length ? `${up}/${lanes.length}` : up ? null : first?.error || null;
        return { ...p, state, error, ip: this.ips?.get(p.id) || null, port: lanes[0]?.port || null, lanes: `${up}/${LANES}` };
      })
    };
  }

  stop() {
    this.stopped = true;
    clearInterval(this.watch); clearInterval(this.hourly);
    try { this.flushLogins(); } catch {}
    for (const id of [...this.tunnels.keys()]) this._close(id);
  }
}

module.exports = { NetRoutes, prepareScript, REMOTE_PORT, LANES, laneOf };
