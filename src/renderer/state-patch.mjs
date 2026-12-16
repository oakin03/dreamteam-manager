// Big parts of the state come as patches (main.cjs, onlyChanged, 2026-12-16): only the entries that
// changed, {"__patch":1,"from":<number of the message whose value it changes>,"set":{…},"del":[…]}
// (a set entry may be a patch itself). The page keeps the last value of every part here and applies
// the patch to it; unchanged entries keep their objects, so memoised rows are not drawn again. A patch
// for a value the page does not have (a message dropped as stale, a reload) is not applied: those parts
// are asked again whole (app:state-resync), once until a whole value comes.
const base = new Map(); // key -> { value, seq }
const asked = new Set();

export const isPatch = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v) && v.__patch === 1;

export function applyPatch(prev, patch) {
  const out = prev && typeof prev === 'object' && !Array.isArray(prev) ? { ...prev } : {};
  for (const [k, v] of Object.entries(patch.set || {})) out[k] = isPatch(v) ? applyPatch(out[k], v) : v;
  for (const k of patch.del || []) delete out[k];
  return out;
}

// next: a parsed state message (with __seq). Patches become whole values; a patch that cannot be
// applied is left out of the message.
export function takeState(next, resync) {
  if (!next || typeof next !== 'object') return next;
  const seq = next.__seq;
  const lost = [];
  for (const k of Object.keys(next)) {
    if (k === '__seq') continue;
    const v = next[k];
    const had = base.get(k);
    if (isPatch(v)) {
      if (!had || had.seq !== v.from) {
        delete next[k];
        if (!asked.has(k)) { asked.add(k); lost.push(k); }
        continue;
      }
      next[k] = applyPatch(had.value, v);
    } else if (seq != null && had && had.seq > seq) {
      continue; // an older whole value: the page drops it (keepFresh)
    } else {
      asked.delete(k);
    }
    base.set(k, { value: next[k], seq: seq ?? 0 });
  }
  if (lost.length) { try { resync?.(lost); } catch { /* the next whole value comes with a bootstrap */ } }
  return next;
}

// a whole state (bootstrap): the values every later patch starts from
export function resetState(full) {
  base.clear();
  asked.clear();
  for (const k of Object.keys(full || {})) base.set(k, { value: full[k], seq: 0 });
  return full;
}
