const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// The Match and Cards edition compiles the main process to bytecode, where a function's source text
// is gone; Playwright sends page functions as source. Every function that runs inside a page lives in
// page-scripts.cjs (not compiled); no other main-process file may pass an inline function or arrow
// to page.evaluate / waitForFunction / locator.evaluate / addInitScript (2026-12-14: the Cloudflare
// token was never read in that edition).
test('page functions only from page-scripts.cjs (bytecode editions)', () => {
  const dir = path.join(__dirname, '..', 'src', 'main');
  const files = [];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.c?js$/.test(e.name)) files.push(p); } };
  walk(dir);
  const bad = [];
  const call = /\.(evaluate|evaluateHandle|evaluateAll|waitForFunction|addInitScript|\$eval|\$\$eval)\(\s*(async\s+)?(function\b|\(|[A-Za-z_$][\w$]*\s*=>)/;
  for (const f of files) {
    if (path.basename(f) === 'page-scripts.cjs') continue;
    fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((line, i) => { if (call.test(line)) bad.push(`${path.relative(dir, f)}:${i + 1}`); });
  }
  assert.deepEqual(bad, []);
  const skip = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'edition', 'compile-bytecode.cjs'), 'utf8');
  assert.match(skip, /page-scripts\.cjs/);
});

test('page scripts keep their source text', () => {
  const s = require('../src/main/services/page-scripts.cjs');
  for (const [name, fn] of Object.entries(s)) assert.ok(/document|fetch|click|window/.test(fn.toString()), name);
});
