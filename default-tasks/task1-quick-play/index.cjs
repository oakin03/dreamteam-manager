function aborted(signal) {
  if (signal.aborted) {
    const error = new Error('Aborted');
    error.name = 'AbortError';
    throw error;
  }
}

function waitForSocket(socket, signal, timeoutMs = 15000) {
  if (socket.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => cleanup(new Error('Socket connection timed out.')), timeoutMs);
    const onConnect = () => cleanup();
    const onError = (error) => cleanup(error instanceof Error ? error : new Error(String(error || 'Socket error')));
    const onAbort = () => {
      const error = new Error('Aborted');
      error.name = 'AbortError';
      cleanup(error);
    };

    function cleanup(error) {
      clearTimeout(timer);
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
      signal.removeEventListener('abort', onAbort);
      error ? reject(error) : resolve();
    }

    socket.once('connect', onConnect);
    socket.once('connect_error', onError);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function emitAck(socket, event, payload, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    const ack = (err, response) => {
      if (err) reject(err instanceof Error ? err : new Error(String(err)));
      else resolve(response);
    };
    if (payload === undefined) socket.timeout(timeoutMs).emit(event, ack);
    else socket.timeout(timeoutMs).emit(event, payload, ack);
  });
}

// Sign in over HTTP and open the socket without any Chromium (user 2026-10-31: many
// accounts starting together overloaded the PC, the browser logins timed out and accounts
// got stuck in the browser fallback). Level / TK / APK are read every few minutes by the
// app and the Daily Reward has its own service, so the Stadium visit is not needed here.
async function openSocket(ctx, auth) {
  const socket = ctx.socket.create('https://dreamteamph.com', {
    path: '/simulation-socket/',
    transports: ['websocket'],
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    extraHeaders: {
      Cookie: auth.cookieHeader
    }
  });
  // since 2026-12-01 the sim socket refuses quickPlay ("You are not logged in") unless it sent
  // register {userId}; again after every reconnect
  const register = () => { try { socket.emit('register', { userId: auth.userId }); } catch {} };
  socket.on('connect', register);
  if (socket.connected) register();
  // a socket that failed here is always closed: left open it reconnects forever (reconnectionAttempts
  // Infinity) and every retry of a slow game added one more (2026-12-06 leak hunt)
  try {
    await waitForSocket(socket, ctx.signal, 15000);
    ctx.log('info', 'Socket connected. Verifying the session…', { quiet: true });
    const probe = await emitAck(socket, 'requestMatchList', undefined, 12000);
    if (!probe || probe.success !== true) throw new Error(probe?.error || 'Socket session verification failed.');
  } catch (error) {
    try { socket.disconnect(); } catch {}
    throw error;
  }
  return socket;
}

const BROWSER_FAILS_TO_SOCKET = 3; // browser-mode failures in a row before socket mode is tried again

// A sign in / socket that got no answer (busy or slow game, time out, dropped connection) — not a
// refusal of the account. Chromium would not do better, and every account opening its own Chromium
// at such a moment froze the computer (2026-12-05: 209 headless Chromiums at once after "fetch
// failed"). So these are tried again over HTTP after the game is up; only a refusal goes to Chromium.
function isTransient(error) {
  if (error?.transient) return true;
  if (error?.name === 'TimeoutError') return true;
  return /fetch failed|timed? ?out|timeout|ECONN|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket|websocket|network|busy|Unexpected token|JSON|no csrf|could not connect|disconnect|No reply|No answer/i.test(error?.message || '');
}
const HTTP_RETRY_WAITS = [5000, 15000, 30000, 60000, 120000];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms + Math.floor(Math.random() * 3000)));

async function prepareSocketMode(ctx) {
  if (ctx.httpLogin) {
    for (let attempt = 0; ; attempt++) {
      try {
        ctx.log('info', 'Signing in (no browser)…', { quiet: true });
        const auth = await ctx.httpLogin();
        const socket = await openSocket(ctx, auth);
        ctx.log('success', 'Socket mode ready (no browser).', { quiet: true });
        return { mode: 'socket', socket, userId: auth.userId };
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        if (isTransient(error)) {
          if (attempt >= HTTP_RETRY_WAITS.length) throw new Error(`Sign in got no answer from the game (${error.message}).`);
          if (ctx.gameHealth?.isDown?.()) await ctx.gameHealth.waitUp();
          else await wait(HTTP_RETRY_WAITS[attempt]);
          continue;
        }
        ctx.log('warning', `Sign in without a browser failed (${error.message}) · trying with Chromium.`);
        break;
      }
    }
  }
  ctx.log('info', 'Opening a temporary Chromium session…');
  const auth = await ctx.browser.authenticate(ctx.account, ctx.credentials(), {
    visible: false,
    forceFresh: ctx.forceFresh,
    keepOpen: true,
    log: ctx.log
  });

  try {
    // First Start must always pass through Stadium before switching to the
    // browserless socket. This is the safe point where APK/LV/EXP and Daily
    // Rewards are checked, including an immediately claimable reward.
    ctx.log('info', 'Checking Stadium data and Daily Reward…');
    await ctx.browser.normalizeToStadium(auth.session, ctx.log);
  } catch (error) {
    await ctx.browser.release(ctx.account.id, auth.owner, { closeWhenUnused: true }).catch(() => {});
    throw error;
  }

  if (!auth.userId || !auth.cookieHeader) {
    await ctx.browser.release(ctx.account.id, auth.owner, { closeWhenUnused: true }).catch(() => {});
    throw new Error('Session or user ID could not be read for socket mode.');
  }

  await ctx.browser.release(ctx.account.id, auth.owner, { closeWhenUnused: true }).catch(() => {});

  const socket = await openSocket(ctx, auth);
  ctx.log('success', 'Socket mode ready. Chromium is closed to save RAM.');
  return { mode: 'socket', socket, userId: auth.userId };
}

async function prepareBrowserMode(ctx, visible) {
  ctx.log('info', visible ? 'Opening visible Chromium…' : 'Opening headless Chromium fallback…');
  const auth = await ctx.browser.authenticate(ctx.account, ctx.credentials(), {
    visible,
    forceFresh: ctx.forceFresh,
    keepOpen: true,
    log: ctx.log
  });
  try {
    // Even in visible browser mode, perform the first telemetry/reward check on
    // Stadium before navigating to Match.
    ctx.log('info', 'Checking Stadium data and Daily Reward…');
    await ctx.browser.normalizeToStadium(auth.session, ctx.log);
    if (visible && !auth.session.visible) {
      throw new Error('Visible Chromium was requested but the active browser session is hidden.');
    }
    const button = await ctx.browser.openMatchScreen(auth.session, ctx.log);
    ctx.log('success', 'Quick Play screen is ready.');
    return { mode: 'browser', session: auth.session, owner: auth.owner, accountId: ctx.account.id, browserRelease: (id, owner) => ctx.browser.release(id, owner, { closeWhenUnused: true }), button };
  } catch (error) {
    await ctx.browser.release(ctx.account.id, auth.owner, { closeWhenUnused: true }).catch(() => {});
    throw error;
  }
}

async function prepare(ctx) {
  // PK places (2026-12-14): the account signs in only when its place comes (see run)
  if (ctx.pk) return { mode: 'socket', lazy: true };
  if (ctx.visibleBrowser) {
    return prepareBrowserMode(ctx, true);
  }

  try {
    return await prepareSocketMode(ctx);
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    // no answer from the game: no headless Chromium (one per account froze the computer)
    if (isTransient(error)) throw error;
    ctx.log('warning', `Socket mode unavailable: ${error.message}`);
    ctx.log('warning', 'Switching to headless Chromium fallback.');
    return prepareBrowserMode(ctx, false);
  }
}

// The run loop decides: wait for Auto Trade to make room (ctx.capWait) or stop with an alert.
function throwSalaryCap(ctx, reason) {
  const clean = String(reason || 'Your team is over the salary cap.').trim();
  const error = new Error(`Quick Play stopped: ${clean}`);
  error.fatal = true;
  error.salaryCap = true;
  error.capReason = clean;
  error.suppressEngineLog = true;
  throw error;
}

// The started match as the game sees it: { status 'waiting' | 'started', host, opponent, opponentName }.
async function activeMatch(socket, userId) {
  const r = await emitAck(socket, 'getUserActiveMatch', { userId }, 8000).catch(() => null);
  return r?.match || null;
}

// After quickPlay: wait (up to 30 s) until the match has its opponent, so the next own
// account does not search at the same moment and get paired with this one.
async function waitPaired(ctx, socket, userId, seen = {}) {
  for (let i = 0; i < 15; i++) {
    const m = await activeMatch(socket, userId);
    if (m) seen.match = m;
    // right after quickPlay the match can take a moment to show up: a few empty polls are
    // waited out instead of giving up (the opponent name was often missing)
    if (!m && i >= 3) return null;
    if (m && (m.status === 'started' || (m.opponent && m.opponent !== userId))) return m;
    await new Promise(resolve => setTimeout(resolve, 2000));
    aborted(ctx.signal);
  }
  return null;
}

async function doSocketAction(ctx, prepared) {
  aborted(ctx.signal);
  const { socket, userId } = prepared;
  if (!socket.connected) {
    ctx.log('warning', 'Socket disconnected; waiting for reconnection…', { quiet: true });
    await waitForSocket(socket, ctx.signal, 15000);
  }

  const turn = ctx.matchTurn || (fn => fn());
  const { response, match, cancelled } = await turn(async () => {
    const response = await emitAck(socket, 'quickPlay', { userId }, 15000);
    const seen = {};
    const match = response?.success ? await waitPaired(ctx, socket, userId, seen).catch(() => null) : null;
    // no opponent in 30 s: the waiting match is closed before the next own account searches, so two
    // of our accounts never meet (user 2026-12-14: both teams of such a match use our IP's PK places)
    const open = !match && seen.match && seen.match.status !== 'started' && (!seen.match.opponent || seen.match.opponent === userId) ? seen.match : null;
    if (open) {
      const matchId = open.match_id ?? open.matchId ?? open.id;
      const r = matchId != null ? await emitAck(socket, 'cancelMatch', { userId, matchId }, 10000).catch(() => null) : null;
      if (r?.success) return { response, match: null, cancelled: true };
    }
    return { response, match };
  });
  if (cancelled) {
    ctx.log('info', 'Quick Play found no opponent in 30 s · the waiting match was closed', { tally: 'qp.noOpponent' });
    return false;
  }
  if (response?.success) {
    const mine = match && match.host === userId;
    const opponentId = match ? (mine ? match.opponent : match.host) : null;
    const opponent = match ? (mine ? match.opponentName : match.hostName) : null;
    const own = Boolean(opponentId && ctx.ownUserIds?.().has(opponentId));
    ctx.setState({ opponent: opponent || null, opponentOwn: own });
    // paired with one of our accounts (Dummy accounts play each other all day): counted, no line
    if (own) ctx.log('info', `Quick Play started · vs ${opponent} (own account)`, { tally: 'qp.own' });
    else ctx.log('success', `Quick Play started${opponent ? ` · vs ${opponent}` : ''}.`, { tally: 'qp.started' });
    return true;
  }

  const reason = String(response?.error || 'server rejected the request');
  if (/over the salary cap/i.test(reason)) throwSalaryCap(ctx, reason);
  // the game's daily PK limit (2026-11-05): no more Quick Play until midnight Manila
  if (response?.code === 'PK_DAILY_LIMIT' || /PK limit/i.test(reason)) return 'limit';
  // a match of this account is still running (often our own previous one): wait for its end
  if (/already in a match/i.test(reason)) return 'inMatch';
  // the game dropped this account's session (2026-12-01: 199 682 lines in two hours, every account
  // asking again every few seconds on the dead session): sign in again instead
  if (/not logged in|login required|authentication required|session expired/i.test(reason)) return 'relogin';
  // an injured starter (2026-11-18): the shared guard swaps in a bench player or heals; when it
  // cannot, Quick Play waits for it instead of asking again every few seconds
  if (/injured and not healed/i.test(reason)) {
    const fixed = ctx.injury ? await ctx.injury.report(reason) : false;
    if (fixed) { ctx.log('info', 'Injured starter replaced · Quick Play tries again'); return false; }
    return { injured: reason };
  }
  // an empty starter slot (a player was traded / listed / fired): the game's own AUTO LINEUP
  // (refreshTeamPosition) fills it, then the next try plays (326 refusals on 2026-11-14..17)
  if (/missing starter|starter positions/i.test(reason)) {
    const fixed = await emitAck(socket, 'refreshTeamPosition', { userId }, 15000).catch(() => null);
    if (fixed?.success) { ctx.log('info', 'Empty starter slot · Auto Lineup filled the lineup'); return false; }
    // Auto Lineup cannot (e.g. two SG and no C, nobody for C on the bench): the starters are
    // spread over the five positions by the shared guard (2026-11-24)
    const moved = ctx.injury ? await ctx.injury.report(reason).catch(() => false) : false;
    ctx.log(moved ? 'info' : 'warning', moved ? 'Empty starter slot · the lineup was rearranged · Quick Play tries again' : `Quick Play was not started: ${reason} · Auto Lineup failed`);
    return false;
  }

  // the game's 20-teams-per-IP PK limit (patch 2026-12-14), live text 2026-12-14: "# teams from your
  // network are already in PK matches. Please try again when one of them finishes." Teams of our IP
  // that are not in Auto Play's line (Friendly / Group Match of the daily routine, a match that is
  // still ending) fill it: the account keeps its place and asks again a little later (counted only)
  if (/from your network|already in PK matches|\bIP\b|same (network|internet)|too many teams/i.test(reason)) return 'ipLimit';
  ctx.log('warning', `Quick Play was not started: ${reason}`);
  return false;
}

async function waitUntilEnabled(button, signal, timeoutMs = 45000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    aborted(signal);
    if (await button.isEnabled().catch(() => false)) return true;
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  return false;
}

async function doBrowserAction(ctx, prepared) {
  aborted(ctx.signal);
  if (ctx.browser.isFeatureLocked?.(ctx.account.id)) {
    ctx.log('info', 'Quick Play paused while another game screen is in use.');
    return true;
  }

  // Reserve the shared page for the duration of this click/recovery cycle.
  // Daily Rewards and Scout check the same feature lock before navigating.
  ctx.browser.lockFeature?.(ctx.account.id, 'autoplay-action');
  try {
    let button = prepared.button;

    if (!(await button.isVisible().catch(() => false))) {
      button = await ctx.browser.openMatchScreen(prepared.session, ctx.log);
      prepared.button = button;
    }

    let enabled = await waitUntilEnabled(button, ctx.signal, 45000);
    if (!enabled) {
      for (let attempt = 1; attempt <= 2 && !enabled; attempt++) {
        ctx.log('warning', `Quick Play is still disabled. Recovery attempt ${attempt}/2…`);
        button = await ctx.browser.recoverMatchScreen(prepared.session, ctx.log);
        prepared.button = button;
        enabled = await waitUntilEnabled(button, ctx.signal, 30000);
      }
    }

    if (!enabled) {
      ctx.log('error', 'Quick Play remained disabled after recovery. The task will retry shortly.');
      return false;
    }

    await button.click();

    // Browser fallback can surface the same rejection as an in-game toast/modal.
    // Catch it immediately so the task stops instead of retrying forever.
    const salaryCapText = await prepared.session.page
      .getByText(/over the salary cap/i)
      .first()
      .textContent({ timeout: 2500 })
      .catch(() => null);
    if (salaryCapText) throwSalaryCap(ctx, salaryCapText);

    try {
      await button.waitFor({ state: 'visible', timeout: 10000 });
      const disabled = await button.isDisabled().catch(() => false);
      if (!disabled) {
        ctx.log('warning', 'Quick Play was clicked but the disabled state was not observed.');
      }
    } catch {}

    ctx.log('success', 'Quick Play clicked.');
    return true;
  } finally {
    ctx.browser.unlockFeature?.(ctx.account.id, 'autoplay-action');
  }
}

// Midnight Manila (UTC+8) = the game's day (19:00 TR), but its daily rights turn at ~19:10 TR.
function nextManilaMidnight(now = Date.now()) {
  const H8 = 8 * 3600 * 1000;
  const d = new Date(now + H8);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 30) - H8;
}

// When to try Quick Play again after the daily PK limit (user 2026-12-14: an Auto Play started
// before 19:00 did not see the new day on some accounts). It woke at 19:00:30, the limit was still
// there (the rights turn at ~19:10) and the next wait went to the NEXT midnight: 24 h asleep until
// the user stopped and started it. Now: wake at 19:10:30; still refused within the first hour of
// the day → try again every 5 minutes instead of waiting a whole day.
const LIMIT_RESET_MS = 10.5 * 60 * 1000;
const LIMIT_GRACE_MS = 60 * 60 * 1000;
function limitRetryAt(now = Date.now()) {
  const next = nextManilaMidnight(now) - 30000;
  const last = next - 24 * 3600 * 1000;
  if (now - last < LIMIT_GRACE_MS) return now + 5 * 60 * 1000;
  return next + LIMIT_RESET_MS;
}

// Waits (polling every 20 s, at most 20 min) until the account has no running match.
async function waitMatchEnd(ctx, prepared) {
  const until = Date.now() + 20 * 60 * 1000;
  while (Date.now() < until) {
    aborted(ctx.signal);
    const m = await activeMatch(prepared.socket, prepared.userId).catch(() => null);
    if (!m) return;
    await ctx.sleep(20000);
  }
}

// Auto Play under the PK places (pk-gate.cjs): wait for a place, sign in, play until the account's
// daily count is played (or it cannot play), give the place back and sign out, wait again.
async function run(ctx, prepared) {
  if (!ctx.pk) return runLoop(ctx, prepared);
  const onWait = w => ctx.setState(w.state === 'done'
    ? { message: `Daily match count played (${w.played}/${w.count})`, messageCode: 'ap.pkDone', messageParams: { played: w.played, count: w.count }, nextActionAt: null }
    : { message: `Waiting for a PK place · ${w.pos}. in line`, messageCode: 'ap.pkQueue', messageParams: { pos: w.pos }, nextActionAt: null });
  while (!ctx.signal.aborted) {
    // the daily routine runs first (19:12 TR while Auto Play runs): a place that came free
    // meanwhile must not start a Quick Play next to its Friendly / Group Match
    await ctx.sleep(0);
    await ctx.pk.acquire({ onWait });
    if (ctx.pk.busy?.()) { ctx.pk.release(); continue; }
    let out;
    try {
      ctx.setState({ message: 'Signing in', messageCode: null, messageParams: null });
      if (prepared.lazy) {
        const real = await prepare({ ...ctx, pk: null });
        for (const k of ['session', 'owner', 'accountId', 'browserRelease', 'button', 'lazy']) delete prepared[k];
        Object.assign(prepared, real);
      }
      out = await runLoop(ctx, prepared);
    } finally {
      ctx.pk.release();
      await disposePrepared(prepared).catch(() => {});
      for (const k of Object.keys(prepared)) delete prepared[k];
      Object.assign(prepared, { mode: 'socket', lazy: true });
    }
    if (out?.pkWaitUntil) {
      ctx.setState({ message: 'Daily PK limit reached', messageCode: null, nextActionAt: new Date(out.pkWaitUntil).toISOString() });
      ctx.pk.away?.(true);
      try { await ctx.sleep(Math.max(30000, out.pkWaitUntil - Date.now())); } finally { ctx.pk.away?.(false); }
    }
  }
}

async function runLoop(ctx, prepared) {
  const intervalMs = Math.max(60, Number(ctx.config?.intervalSeconds || 270)) * 1000;
  const retryMs = Math.max(10, Number(ctx.config?.retrySeconds || 30)) * 1000;
  ctx.setState({ mode: prepared.mode === 'socket' ? '' : 'browser', message: prepared.mode === 'socket' ? 'Running' : 'Browser mode' });

  // A browser-mode page element that did not show up ("Timed out waiting for img[alt=Match]")
  // is this account's own trouble, not the game being down: reporting it would pause every
  // account's Quick Play (seen 2026-10-30 with a new account in browser fallback).
  const netError = error => { const m = String(error?.message || error); return !/waiting for/i.test(m) && /could not connect|websocket error|disconnect|timed out|transport|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT/i.test(m); };
  // While the game is unreachable every account waits for the one shared check
  // (every 2 minutes) instead of reconnecting on its own every few seconds.
  const waitForGame = async () => {
    if (prepared.socket) { try { prepared.socket.disconnect(); } catch {} }
    ctx.setState({ message: 'Waiting for the game' });
    await ctx.gameHealth.waitUp();
    if (prepared.socket) { try { prepared.socket.connect(); } catch {} }
    ctx.log('info', 'The game is reachable again · Quick Play continues.', { quiet: true });
  };

  let browserFailures = 0;
  let capTries = 0;
  let reloginTries = 0;
  let ipTries = 0; // IP PK limit refusals in a row: the next ask waits longer (20 s … 2 min)
  while (!ctx.signal.aborted) {
    if (ctx.gameHealth?.isDown()) { await waitForGame(); continue; }
    let success = false;
    try {
      success = prepared.mode === 'socket'
        ? await doSocketAction(ctx, prepared)
        : await doBrowserAction(ctx, prepared);
    } catch (error) {
      if (error?.salaryCap) {
        // Auto Trade works on this account: wait for it to list / trade / fire (or 2 minutes)
        const wait = ctx.capWait ? await ctx.capWait(++capTries).catch(() => false) : false;
        if (wait && !ctx.signal.aborted) {
          ctx.setState({ message: `Over the salary cap · waiting for Auto Trade (${capTries}/10)` });
          ctx.log('warning', `Over the salary cap · Auto Trade is making room, Quick Play tries again (${capTries}/10).`);
          continue;
        }
        ctx.alert?.('salary-cap', error.message);
        throw error;
      }
      if (error?.name === 'AbortError' || error?.fatal) throw error;
      if (ctx.gameHealth && netError(error)) {
        // the game's outage is logged once for all accounts (gh.down / gh.up)
        ctx.log('warning', `Game not reachable (${error.message}) · waiting, checked every 2 minutes with one connection.`, { quiet: true });
        ctx.gameHealth.reportDown(error);
        await waitForGame();
        continue;
      }
      ctx.log('error', `Quick Play error: ${error.message}`);
      // stuck in the browser fallback (the page never shows the Match screen): after a few
      // failures go back to socket mode instead of failing every 2 minutes for hours
      if (prepared.mode === 'browser' && !ctx.visibleBrowser && ++browserFailures >= BROWSER_FAILS_TO_SOCKET) {
        browserFailures = 0;
        try {
          const next = await prepareSocketMode(ctx);
          await disposePrepared(prepared);
          for (const k of ['session', 'owner', 'accountId', 'browserRelease', 'button']) delete prepared[k];
          Object.assign(prepared, next);
          ctx.setState({ mode: '', message: 'Running' });
          ctx.log('success', 'Back in socket mode.');
          continue;
        } catch (e) {
          if (e?.name === 'AbortError') throw e;
          ctx.log('warning', `Socket mode still unavailable: ${e.message}`);
        }
      }
    }
    if (success && success.injured) {
      // The guard could not swap in a bench player or heal (user 2026-11-21): no silent wait that
      // looks like running — Auto Play stops with a clear error and the page offers "Anesteziye git".
      const names = (String(success.injured).match(/not healed:\s*([^.]*)\./i) || [])[1] || '?';
      const error = new Error(`Quick Play stopped: injured starter ${names} · heal on Bag → Anesthesia or put a healthy player in, then start again`);
      error.fatal = true;
      error.code = 'injured';
      error.params = { names };
      error.suppressEngineLog = true;
      ctx.alert?.('injured', error.message);
      throw error;
    }
    if (success === 'relogin') {
      // After the game's own restarts (2026-12-04 07:47 / 09:50, 12-03 23:01: 682, 426 and 699 accounts
      // right after "the game is reachable again") the reconnected socket's register had not been
      // taken yet when Quick Play asked: register again and ask once more before a new sign-in
      // (that one is an HTTP login per account — hundreds at once)
      if (!reloginTries && !prepared.reRegistered && prepared.mode === 'socket' && prepared.socket && prepared.userId) {
        prepared.reRegistered = true;
        try { prepared.socket.emit('register', { userId: prepared.userId }); } catch {}
        await ctx.sleep(2000 + Math.floor(Math.random() * 1000));
        continue;
      }
      // a fresh sign-in and socket; while the game keeps refusing, the next try waits longer
      // (30 s, 1 min … 5 min, spread out). The first one is only counted (it recovers by itself);
      // still refused after a fresh sign-in → written to Activity once
      reloginTries += 1;
      ctx.setState({ message: 'Signing in again' });
      if (reloginTries === 1) ctx.log('warning', 'The game says this account is not logged in · signing in again', { tally: 'qp.relogin' });
      if (reloginTries === 2) ctx.log('warning', 'The game says this account is not logged in · signing in again');
      if (reloginTries > 1) await ctx.sleep(Math.min(5 * 60000, 30000 * (reloginTries - 1)) + Math.floor(Math.random() * 10000));
      // over HTTP only: with every account refused at once a Chromium fallback each would be a storm
      try {
        if (ctx.httpLogin) {
          const auth = await ctx.httpLogin({ fresh: true });
          const socket = await openSocket(ctx, auth);
          await disposePrepared(prepared);
          for (const k of ['session', 'owner', 'accountId', 'browserRelease', 'button']) delete prepared[k];
          Object.assign(prepared, { mode: 'socket', socket, userId: auth.userId });
        }
      } catch (e) {
        if (e?.name === 'AbortError') throw e;
      }
      continue;
    }
    if (success && success !== 'relogin' && reloginTries) { reloginTries = 0; }
    if (success && success !== 'relogin') prepared.reRegistered = false;
    if (success === 'ipLimit') {
      ipTries += 1;
      ctx.log('warning', 'Quick Play refused: the IP\'s PK limit is full · asked again shortly', { tally: 'qp.ipLimit' });
      ctx.setState({ message: 'IP PK limit full · waiting for a match of the network to end' });
      await ctx.sleep(Math.min(120000, 20000 * ipTries) + Math.floor(Math.random() * 10000));
      continue;
    }
    if (success === true) ipTries = 0;
    if (success === 'inMatch') {
      ctx.setState({ message: 'Waiting for the running match to end' });
      await waitMatchEnd(ctx, prepared);
      continue;
    }
    if (success === 'limit') {
      const at = limitRetryAt();
      // right after the reset the game may still refuse for a few minutes: only the status line
      const early = at - Date.now() <= 5 * 60 * 1000;
      if (ctx.pk) {
        ctx.log('warning', 'Daily PK limit reached · the PK place goes to the next account, Quick Play continues after the daily reset (19:10 TR).', { quiet: early });
        return { pkWaitUntil: at };
      }
      ctx.setState({ message: 'Daily PK limit reached', nextActionAt: new Date(at).toISOString() });
      ctx.log('warning', 'Daily PK limit reached · Quick Play continues after the daily reset (19:10 TR).', { quiet: early });
      await ctx.sleep(Math.max(30000, at - Date.now()));
      continue;
    }
    if (success) { browserFailures = 0; if (capTries) { ctx.log('success', 'Back under the salary cap · Quick Play continues.'); capTries = 0; } }
    // one more match of the account's daily count; the last one ends its turn (the place goes on)
    if (success === true && ctx.pk && ctx.pk.played() <= 0) {
      // the place is given back when that last match is over, not when it starts (user 2026-12-14: the
      // next account started while it was still played, the IP had 21 teams in PK and the game refused
      // the unlimited priority accounts "# teams from your network are already in PK matches")
      if (prepared.mode === 'socket' && prepared.socket) {
        ctx.setState({ message: 'Last match of the day · the PK place goes on when it ends', nextActionAt: null });
        await ctx.sleep(30000);
        await waitMatchEnd(ctx, prepared).catch(error => { if (error?.name === 'AbortError') throw error; });
      }
      ctx.log('info', 'Daily match count played · the PK place goes to the next account', { tally: 'qp.countDone' });
      return 'pkDone';
    }

    const delay = success ? intervalMs : retryMs;
    const next = new Date(Date.now() + delay).toISOString();
    ctx.setState({
      lastActionAt: new Date().toISOString(),
      nextActionAt: next,
      message: success ? `Next Quick Play in ${Math.round(delay / 1000)}s` : `Retrying in ${Math.round(delay / 1000)}s`
    });
    // under the PK places: another job holding the account (Secret Arena, a Group Match help, the
    // daily routine) gives the place to the next account meanwhile, then it waits in line again
    if (ctx.pk?.busy && ctx.pause) {
      for (const end = Date.now() + delay; Date.now() < end;) {
        if (ctx.pk.busy()) return 'held';
        await ctx.pause(Math.min(2000, end - Date.now()));
      }
      if (ctx.pk.busy()) return 'held';
      continue;
    }
    await ctx.sleep(delay);
  }
}

async function disposePrepared(prepared) {
  if (!prepared) return;
  if (prepared.socket) {
    try { prepared.socket.disconnect(); } catch {}
  }
  if (prepared.session && prepared.owner && prepared.accountId && prepared.browserRelease) {
    try { await prepared.browserRelease(prepared.accountId, prepared.owner); } catch {}
  } else if (prepared.session && prepared.owner && prepared.accountId) {
    try { await prepared.session.close(); } catch {}
  }
}

module.exports = { prepare, run, disposePrepared, _limitRetryAt: limitRetryAt };
