const { io: rawIo } = require('socket.io-client');

// Every game socket of the app is made here. No per-message deflate (2026-12-03, 1146 accounts:
// ~1180 websockets open at once, each compressed one keeping its own zlib state and the zlib work
// showing in the main-thread profile). The game's messages are small; a caller's own option wins.
function io(url, options = {}) {
  return rawIo(url, { perMessageDeflate: false, ...options });
}

module.exports = { io };
