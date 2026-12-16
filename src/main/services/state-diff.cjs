// The parts of the state sent to the page as patches (main.cjs, onlyChanged; the page applies them in
// src/renderer/state-patch.mjs). A plain object over SPLIT_BYTES keeps the JSON of each entry (a big
// entry split again); the next value is compared entry by entry and only the changed ones go:
// {"__patch":1,"from":<number of the message that carried the old value>,"set":{…},"del":[…]}.
const SPLIT_BYTES = 32_000;

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || typeof v.toJSON === 'function') return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}
// a big plain object keeps the JSON of each entry (a big entry split again) to compare the next one with
function stateNode(value, json) {
  if (json.length <= SPLIT_BYTES || !isPlainObject(value)) return { json };
  const subs = new Map();
  for (const k of Object.keys(value)) { const j = JSON.stringify(value[k]); if (j !== undefined) subs.set(k, stateNode(value[k], j)); }
  return { json, subs };
}
function statePatch(node, prev, from) {
  const set = [];
  for (const [k, sub] of node.subs) {
    const p = prev.subs.get(k);
    if (p && p.json === sub.json) continue;
    set.push(`${JSON.stringify(k)}:${p?.subs && sub.subs ? statePatch(sub, p) : sub.json}`);
  }
  const del = [];
  for (const k of prev.subs.keys()) if (!node.subs.has(k)) del.push(k);
  return `{"__patch":1${from != null ? `,"from":${from}` : ''},"set":{${set.join(',')}},"del":${JSON.stringify(del)}}`;
}

module.exports = { SPLIT_BYTES, isPlainObject, stateNode, statePatch };
