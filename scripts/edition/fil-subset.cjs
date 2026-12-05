// The Kartlar edition ships only the Filipino texts its own pages use: every string of the
// `en: { ... }` language tables in the renderer files that are there (the staged copy holds only
// the Cards page's files). The full fil.json (every page's texts) never goes into that build.
const fs = require('fs');
const path = require('path');

function blockEnd(src, start) {
  let depth = 0, q = null;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

// every string of the en tables in a source text
function englishTexts(src, out = new Set()) {
  const walk = v => { if (typeof v === 'string') out.add(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  const re = /(^|[\s,{])en\s*:\s*\{/gm;
  let m;
  while ((m = re.exec(src))) {
    const open = src.indexOf('{', m.index + m[0].length - 1);
    const close = blockEnd(src, open);
    if (close < 0) continue;
    try { walk(new Function(`return (${src.slice(open, close + 1)})`)()); } catch {}
    re.lastIndex = close;
  }
  return out;
}

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? sourceFiles(path.join(dir, e.name)) : /\.(jsx?|mjs)$/.test(e.name) ? [path.join(dir, e.name)] : []);
}

// fil: the full table; rendererDir: the folder whose sources decide what is kept
function filSubset(fil, rendererDir) {
  const used = new Set(['en']); // "en" -> "fil" is the language code of the Filipino table
  for (const f of sourceFiles(rendererDir)) englishTexts(fs.readFileSync(f, 'utf8'), used);
  return Object.fromEntries(Object.entries(fil).filter(([k]) => used.has(k)));
}

module.exports = { filSubset, englishTexts, blockEnd };
