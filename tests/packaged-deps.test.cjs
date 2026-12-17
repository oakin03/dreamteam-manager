// Every package the main process requires must be a direct dependency, or the installed app does not
// have it (2026-12-17: undici and https-proxy-agent came only through other packages in development,
// so IP routes worked here and failed in the setup with "Cannot find module").
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { builtinModules } = require('module');

const ROOT = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const deps = new Set(Object.keys(pkg.dependencies || {}));
const builtins = new Set([...builtinModules, ...builtinModules.map(m => `node:${m}`), 'electron', 'original-fs']);

function files(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p));
    else if (/\.c?js$/.test(e.name)) out.push(p);
  }
  return out;
}

test('every package the main process requires is a direct dependency', () => {
  const missing = new Set();
  for (const f of [...files(path.join(ROOT, 'src', 'main')), ...files(path.join(ROOT, 'default-tasks'))]) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/require\(\s*['"]([^'"./][^'"]*)['"]\s*\)/g)) {
      const name = m[1].startsWith('@') ? m[1].split('/').slice(0, 2).join('/') : m[1].split('/')[0];
      if (builtins.has(name) || builtins.has(m[1]) || deps.has(name)) continue;
      missing.add(`${name} (${path.relative(ROOT, f)})`);
    }
  }
  assert.deepEqual([...missing], []);
});
