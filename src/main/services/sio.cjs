const { io: rawIo } = require('socket.io-client');

// Every game socket of the app is made here. No per-message deflate (2026-12-03, 1146 accounts:
// ~1180 websockets open at once, each compressed one keeping its own zlib state and the zlib work
// showing in the main-thread profile). The game's messages are small; a caller's own option wins.
//
// IP routes (net-routes.cjs, 2026-12-17): a signed-in socket (it carries the account's session cookie)
// of an account routed through another IP gets that route's proxy agent here, for every caller —
// GameSocket, Auto Play's Quick Play task (it opened its own socket and went out through the home IP
// while the PK places were counted on the server), tournaments, Trading Hall. `router(cookie)` gives
// the agent or null; `noteCookie(cookie, userId)` (GameSessions) maps a session cookie to its user.
const cookieUsers = new Map();
let router = null;
function setRouter(fn) { router = typeof fn === 'function' ? fn : null; }
function noteCookie(cookie, userId) { if (cookie && userId) cookieUsers.set(String(cookie), String(userId)); }
function userOfCookie(cookie) { return cookie ? cookieUsers.get(String(cookie)) || null : null; }

function io(url, options = {}) {
  let agent = options.agent;
  const cookie = options.extraHeaders?.Cookie || options.extraHeaders?.cookie;
  if (!agent && cookie && router) agent = router(userOfCookie(cookie)) || undefined;
  return rawIo(url, { perMessageDeflate: false, ...options, ...(agent ? { agent } : {}) });
}

module.exports = { io, setRouter, noteCookie, userOfCookie };
