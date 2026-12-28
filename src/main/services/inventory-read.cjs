const { GameSocket } = require('./game-socket.cjs');

// The game update of 2026-12-28 took `getUserInventory` away (no reply on any socket, signed in
// or not). The game's own Bag now reads `equipment:getUserPlayerAndInventory`, which answers only
// a socket registered for that account; a registration needs no sign-in. The rows are the same
// inventory rows as before ({id, itemId, quantity, isEquipped, equippedSlot, level, item}).
//
// A live connection another service registered for the account is used as it is (registering
// again would sign that service out); otherwise the reading socket registers briefly and gives
// the account back at once, so a lane socket can read one account after another.
async function readInventory(gs, userId, { timeoutMs = 15000, signal = null, owner = 'Bag read' } = {}) {
  const borrowed = GameSocket.borrow?.(userId) || null;
  const conn = borrowed && borrowed !== gs ? borrowed : gs;
  const own = conn === gs && gs.userId !== String(userId) && gs.userId !== userId;
  if (own) await gs.register(userId, { signal, owner, brief: true, timeoutMs: Math.min(timeoutMs, 10000) });
  try {
    const d = await conn.call('equipment:getUserPlayerAndInventory', { userId }, 'equipment:userPlayerAndInventory', { timeoutMs, signal });
    if (d && d.success === false) throw new Error(d.error || d.message || 'The bag could not be read.');
    return Array.isArray(d?.inventory) ? d.inventory : [];
  } finally { if (own) gs.releaseUser?.(userId); }
}

// How many of one item an account holds: `getItemCount` answers without a sign-in or a
// registration (the game's own healing items read it).
async function itemCount(gs, userId, itemId, { timeoutMs = 15000, signal = null } = {}) {
  const d = await gs.call('getItemCount', { userId, itemId }, 'itemCountData', { timeoutMs, signal });
  if (d && d.success === false) throw new Error(d.error || d.message || 'The item count could not be read.');
  return Number(d?.quantity) || 0;
}

module.exports = { readInventory, itemCount };
