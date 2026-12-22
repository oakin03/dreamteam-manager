// Sign in without a browser (user 2026-10-31: fewer errors, less RAM): the same NextAuth
// requests the game's login page sends — csrf token, credentials callback, session — read
// with plain HTTP. Returns { userId, cookieHeader }, the two things every socket service
// needs. Checked live 2026-10-31 (also for an account that has no team yet, where the
// browser login waits for a main screen that never comes).
const GAME = 'https://www.dreamteamph.com';

// Cloudflare Turnstile (2026-12-14): the login page sends a Turnstile token with the credentials
// and the game refuses a sign in without one ("Security check failed"). A token can only be made
// by the widget in a real browser page, so main.cjs sets a source (TurnstileFarm: hidden windows
// on the login page) and every HTTP sign in takes one fresh token. No source: no token is sent.
const { turnstileValue, turnstileReset } = require('./page-scripts.cjs');
let tokenSource = null;
function setTokenSource(fn) { tokenSource = typeof fn === 'function' ? fn : null; }
// route: the proxy url of an account routed through another IP (net-routes.cjs): its Cloudflare check
// is solved by a Chrome behind the same IP, so the home IP never takes part in its sign in
async function turnstileToken(signal, route = null) { return tokenSource ? tokenSource(signal, route) : ''; }
// the callback's answer: { url: '…/api/auth/error?error=Security%20check%20failed…' } when refused
function securityRefused(body) { return /security\s*check/i.test(decodeURIComponent(String(body?.url || body?.error || ''))); }

async function httpLogin(email, password, { fetchImpl = (...a) => fetch(...a), signal = null, timeoutMs = 20000, tokenWaitMs = 5 * 60 * 1000, tokenRoute = null } = {}) {
  const jar = {};
  const keep = r => {
    const list = typeof r.headers?.getSetCookie === 'function' ? r.headers.getSetCookie() : [];
    for (const c of list) { const kv = c.split(';')[0]; const i = kv.indexOf('='); if (i > 0) jar[kv.slice(0, i)] = kv.slice(i + 1); }
  };
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  // the time limit covers the game's answers, not the wait in the Cloudflare line (user 2026-12-14:
  // 20 sign-ins at once waited ~50 s for a token at ~0.4 token/s, hit the 20 s limit and started
  // over, ~45 failures a minute): one limit before the token, a new one after it
  const limit = ms => { const timer = AbortSignal.timeout ? AbortSignal.timeout(ms) : null; return signal && timer && AbortSignal.any ? AbortSignal.any([signal, timer]) : signal || timer; };
  let sig = limit(timeoutMs);
  // a busy game (429 / 5xx) is not a refusal: the caller tries again instead of opening Chromium
  const busy = (r, step) => { if (r?.status === 429 || r?.status >= 500) { const e = new Error(`sign in: game busy (${step} ${r.status})`); e.transient = true; throw e; } };
  let r = await fetchImpl(`${GAME}/api/auth/csrf`, { headers: { cookie: cookie() }, signal: sig });
  busy(r, 'csrf');
  keep(r);
  const csrfToken = (await r.json())?.csrfToken;
  if (!csrfToken) throw new Error('sign in: no csrf token');
  // The game took Cloudflare off its login page (update 2026-12-22: the page sends only email +
  // password). So the sign in goes without a token first; only when the game says "Security check
  // failed" (Cloudflare back) is a token fetched and the sign in sent again with it.
  const post = token => fetchImpl(`${GAME}/api/auth/callback/credentials`, {
    method: 'POST', redirect: 'manual', signal: sig,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', cookie: cookie() },
    body: new URLSearchParams({ email, password, redirect: 'false', callbackUrl: '/main', csrfToken, json: 'true', ...(token ? { turnstileToken: token } : {}) }).toString()
  });
  let token = '';
  r = await post('');
  busy(r, 'callback');
  keep(r);
  let answer = await r.json?.().catch(() => null);
  if (securityRefused(answer) && tokenSource) {
    token = await turnstileToken(limit(tokenWaitMs), tokenRoute);
    sig = limit(timeoutMs);
    r = await post(token);
    busy(r, 'callback');
    keep(r);
    answer = await r.json?.().catch(() => null);
  }
  if (securityRefused(answer)) {
    // an old / used token is not a refusal of the account: with a token source the caller tries
    // again over HTTP with a new token; without one the browser login is the only way
    const e = new Error('sign in: Cloudflare security check failed');
    e.security = true; if (token) e.transient = true;
    throw e;
  }
  r = await fetchImpl(`${GAME}/api/auth/session`, { headers: { cookie: cookie() }, signal: sig });
  busy(r, 'session');
  const session = await r.json().catch(() => null);
  const userId = session?.user?.id;
  if (!userId) throw new Error('sign in failed (wrong password or the game refused)');
  return { userId, cookieHeader: cookie() };
}

// Is a saved session still good? One /api/auth/session read; the cookie the game sends back
// (NextAuth moves the expiry forward) replaces the old one. null when it is not.
async function checkSession(saved, { fetchImpl = (...a) => fetch(...a), signal = null, timeoutMs = 15000 } = {}) {
  const jar = {};
  for (const part of String(saved?.cookieHeader || '').split(/;\s*/)) { const i = part.indexOf('='); if (i > 0) jar[part.slice(0, i)] = part.slice(i + 1); }
  const timer = AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : null;
  const sig = signal && timer && AbortSignal.any ? AbortSignal.any([signal, timer]) : signal || timer;
  const r = await fetchImpl(`${GAME}/api/auth/session`, { headers: { cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, signal: sig });
  if (r?.status === 429 || r?.status >= 500) { const e = new Error(`session check: game busy (${r.status})`); e.transient = true; throw e; }
  const list = typeof r.headers?.getSetCookie === 'function' ? r.headers.getSetCookie() : [];
  for (const c of list) { const kv = c.split(';')[0]; const i = kv.indexOf('='); if (i > 0) jar[kv.slice(0, i)] = kv.slice(i + 1); }
  const session = await r.json().catch(() => null);
  if (!session?.user?.id || String(session.user.id) !== String(saved.userId)) return null;
  return { userId: saved.userId, cookieHeader: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') };
}

// Turnstile tokens from the user's installed Chrome (user 2026-12-14). Tried live: an Electron
// window always got the "verify you are human" box and failed even when the user ticked it; a
// normal Chrome (own profile, no automation flags, read over the DevTools port) got a token by
// itself in ~1.5 s. Each tab waits for the widget's token, hands it to the first sign in waiting,
// resets the widget and waits for the next. Tokens are single use and live ~5 minutes, so they
// are made on demand (a few kept ready at most); Chrome closes after a quiet minute. A widget that
// asks for a click (no token in 45 s) brings its tab to the front so the user can tick the box.
const TS_TTL_MS = 4 * 60 * 1000;
const TS_SHOW_AFTER_MS = 45 * 1000;
const TS_IDLE_CLOSE_MS = 60 * 1000;

function findChrome() {
  const fs = require('fs');
  const path = require('path');
  const env = process.env;
  const list = [
    env.PROGRAMFILES && path.join(env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
    env['PROGRAMFILES(X86)'] && path.join(env['PROGRAMFILES(X86)'], 'Google/Chrome/Application/chrome.exe'),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    env['PROGRAMFILES(X86)'] && path.join(env['PROGRAMFILES(X86)'], 'Microsoft/Edge/Application/msedge.exe'),
    env.PROGRAMFILES && path.join(env.PROGRAMFILES, 'Microsoft/Edge/Application/msedge.exe')
  ].filter(Boolean);
  return list.find(p => { try { return fs.existsSync(p); } catch { return false; } }) || null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = require('net').createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
  });
}

// opens the installed Chrome with its own profile and returns { newPage, close }; `connect(url)`
// is the DevTools client (main.cjs passes chromium.connectOverCDP)
// proxy: 'http://127.0.0.1:<port>' for an account routed through another IP (net-routes.cjs), else null
function chromeOpener({ profileDir, connect, chromePath = null, windowSize = '460,760', proxy = null }) {
  return async () => {
    const exe = chromePath || findChrome();
    if (!exe) throw new Error('Google Chrome or Microsoft Edge is not installed');
    const port = await freePort();
    const { spawn } = require('child_process');
    const proc = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check',
      `--window-size=${windowSize}`, ...(proxy ? [`--proxy-server=${proxy}`] : []), '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore', windowsHide: false });
    let browser = null;
    for (let i = 0; i < 40 && !browser; i++) {
      await sleep(250);
      browser = await connect(`http://127.0.0.1:${port}`).catch(() => null);
    }
    if (!browser) { try { proc.kill(); } catch {} throw new Error('Chrome did not open'); }
    const ctx = browser.contexts()[0];
    const blank = ctx.pages()[0] || null;
    return {
      newPage: async () => {
        const page = blank && !blank.__used ? blank : await ctx.newPage();
        page.__used = true;
        return page;
      },
      close: async () => { await browser.close().catch(() => {}); try { proc.kill(); } catch {} }
    };
  };
}

class TurnstileFarm {
  // open: async () => ({ newPage, close }); a page has goto / evaluate / bringToFront / close / isClosed
  constructor({ open, tabs = 2, log = () => {}, url = `${GAME}/login` }) {
    this.open = open;
    this.size = tabs;
    this.log = log;
    this.url = url;
    this.waiters = [];       // { resolve, reject }
    this.ready = [];         // { token, at }
    this.pages = new Set();
    this.browser = null;     // Promise<{ newPage, close }>
    this.made = 0;
    this.idleTimer = null;
    this.opening = 0;
  }

  token(signal) {
    this._dropOld();
    if (this.ready.length) { this._touch(); return Promise.resolve(this.ready.shift().token); }
    return new Promise((resolve, reject) => {
      const w = { resolve, reject };
      if (signal) {
        if (signal.aborted) return reject(signal.reason || new Error('aborted'));
        signal.addEventListener('abort', () => { const i = this.waiters.indexOf(w); if (i >= 0) { this.waiters.splice(i, 1); reject(signal.reason || new Error('aborted')); } }, { once: true });
      }
      this.waiters.push(w);
      this._touch();
      while (this.pages.size + this.opening < Math.min(this.size, this.waiters.length + 1)) this._openTab();
    });
  }

  snapshot() { return { tabs: this.pages.size, waiting: this.waiters.length, ready: this.ready.length, made: this.made }; }

  close() {
    const b = this.browser;
    this.browser = null;
    this.pages.clear();
    if (b) b.then(x => x.close()).catch(() => {});
  }

  _dropOld() { const now = Date.now(); this.ready = this.ready.filter(t => now - t.at < TS_TTL_MS); }

  _touch() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => { if (!this.waiters.length) this.close(); }, TS_IDLE_CLOSE_MS);
    this.idleTimer.unref?.();
  }

  _give(token) {
    this.made++;
    const w = this.waiters.shift();
    if (w) w.resolve(token);
    else if (this.ready.length < this.size) this.ready.push({ token, at: Date.now() });
  }

  _failAll(error) { for (const w of this.waiters.splice(0)) w.reject(error); }

  // the token could not be read from the page: written once a minute (it was swallowed before)
  _readFailed(error) {
    const now = Date.now();
    if (now - (this.readFailAt || 0) < 60000) return;
    this.readFailAt = now;
    this.log('warning', `Cloudflare check: the token could not be read (${String(error?.message || error).slice(0, 120)})`);
  }

  _openTab() {
    this.opening++;
    if (!this.browser) this.browser = this.open();
    const browser = this.browser;
    (async () => {
      let page = null;
      try {
        const b = await browser;
        page = await b.newPage();
        this.pages.add(page);
        this.opening--;
        await this._run(page, browser);
      } catch (error) {
        if (!page) this.opening--;
        this.log('warning', `Cloudflare check: ${error?.message || error}`);
        if (this.browser === browser && !this.pages.size) { this.browser = null; this._failAll(error); }
      } finally {
        if (page) { this.pages.delete(page); page.close?.().catch?.(() => {}); }
      }
    })();
  }

  async _run(page, browser) {
    await page.goto(this.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    let last = '';
    let since = Date.now();
    let fronted = false;
    while (this.browser === browser && !page.isClosed?.()) {
      if (!this.waiters.length && this.ready.length >= this.size) { await sleep(500); since = Date.now(); continue; }
      const value = await page.evaluate(turnstileValue).catch(error => { this._readFailed(error); return ''; });
      if (value && value !== last) {
        last = value; since = Date.now(); fronted = false;
        this._give(value);
        await page.evaluate(turnstileReset).catch(() => {});
        continue;
      }
      const waited = Date.now() - since;
      if (waited > TS_SHOW_AFTER_MS && !fronted && this.waiters.length) {
        fronted = true;
        this.log('warning', 'Cloudflare asks for a click · tick the box in the Chrome window');
        await page.bringToFront?.().catch?.(() => {});
      }
      // a page that has made nothing for 3 minutes is loaded again (the widget can stop for good)
      if (waited > 3 * 60 * 1000) { since = Date.now(); fronted = false; await page.goto(this.url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {}); }
      await sleep(300);
    }
  }
}
function sleep(ms) { return new Promise(resolve => { const t = setTimeout(resolve, ms); t.unref?.(); }); }

module.exports = { httpLogin, checkSession, setTokenSource, turnstileToken, securityRefused, TurnstileFarm, chromeOpener, findChrome };
