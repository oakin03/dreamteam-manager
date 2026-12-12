// Builds the "Match and Cards" edition (build-public.cjs match): a staged copy holding ONLY the
// whitelisted files (match-whitelist.cjs), cut by their @strip(match) / @only(match) markers,
// checked, the page built from index.html and obfuscated, the main process bytecode-compiled, the
// Auto Play task obfuscated, packaged with its own name / data folder (and the Chromium the
// "Tarayıcıda aç" button needs, like the full edition), fuses flipped (afterPack).
//   node scripts/edition/build-public.cjs match [--check]
// Output: release-public/match/DreamTeamMatchCards-Setup.exe
const fs = require('fs');
const path = require('path');
const { spawnSync, execSync } = require('child_process');
const W = require('./match-whitelist.cjs');
const { stripTree } = require('./strip.cjs');

const PRODUCT_NAME = 'DreamTeam Match and Cards';

module.exports = function buildMatch({ ROOT, CHECK_ONLY }) {
  const STAGE = path.join(ROOT, 'build-public', 'match');
  const OUT = path.join(ROOT, 'release-public', 'match');
  const rootPkg = require(path.join(ROOT, 'package.json'));
  const node = process.execPath;
  const electronBin = require(path.join(ROOT, 'node_modules', 'electron'));
  const electronVersion = require(path.join(ROOT, 'node_modules', 'electron', 'package.json')).version;
  const run = (cmd, args, opts = {}) => {
    console.log('\n>', path.basename(String(cmd)), args.join(' '));
    const r = spawnSync(cmd, args, { stdio: 'inherit', cwd: ROOT, ...opts });
    if (r.status !== 0) { console.error('FAILED:', cmd); process.exit(r.status || 1); }
  };
  const fail = (title, list) => { if (!list.length) return; console.error(`! ${title}:\n  ${list.join('\n  ')}`); process.exit(1); };

  console.log('=== DreamTeam Manager — match (Match and Cards) build ===');
  // 0. the source graphs (markers applied) match the whitelist (a new require/import must be listed on purpose)
  fail('the Match and Cards edition needs files outside its whitelist (scripts/edition/match-whitelist.cjs)', W.checkGraphs(ROOT));

  // 1. clean + prebuild (the browsers for "Tarayıcıda aç", the bundled quiz answers) + stage ONLY the whitelisted files
  fs.rmSync(STAGE, { recursive: true, force: true });
  fs.mkdirSync(STAGE, { recursive: true });
  run(node, ['scripts/ensure-runtime.cjs']);
  run(node, ['scripts/quiz-bundle.cjs']);
  for (const relPath of [...W.MAIN, ...W.MAIN_ASSETS, ...W.TASKS, ...W.RENDERER, ...W.BUILD_ONLY]) {
    const to = path.join(STAGE, relPath);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(ROOT, relPath), to);
  }
  // 2. cut the code of the left-out systems (the @strip(match) / @only(match) markers)
  const stripped = stripTree(path.join(STAGE, 'src'), W.EDITION);
  console.log(`  markers: ${stripped.lines} line(s) removed in ${stripped.files} file(s)`);
  // 3. flag the edition + its name in the staged copy
  fs.writeFileSync(path.join(STAGE, 'src', 'main', 'edition.cjs'),
    "module.exports = { EDITION: 'match', isFull: false, isPro: false, isBasic: false, isCards: false, isMatch: true, isLicensed: true };\n");
  for (const [file, from, to] of [['index.html', '<title>DreamTeam Manager</title>', `<title>${PRODUCT_NAME}</title>`],
    ['src/main/license.html', '<title>DreamTeam Manager — Lisans</title>', `<title>${PRODUCT_NAME} — Lisans</title>`]]) {
    const p = path.join(STAGE, file);
    const s = fs.readFileSync(p, 'utf8');
    if (!s.includes(from)) fail('title', [`${file}: "${from}" not found`]);
    fs.writeFileSync(p, s.replace(from, to));
  }
  // 4. staged package.json: its own name (own data folder %APPDATA%/dreamteam-manager-match and its own
  //    single-instance lock), main.cjs as the entry, the full app's runtime deps (game socket,
  //    playwright for the visible browser) + bytenode
  const pkg = {
    name: 'dreamteam-manager-match', version: rootPkg.version, private: true,
    description: PRODUCT_NAME, author: rootPkg.author, license: rootPkg.license,
    main: 'src/main/main.cjs',
    dependencies: { ...rootPkg.dependencies, bytenode: require(path.join(ROOT, 'node_modules', 'bytenode', 'package.json')).version }
  };
  fs.writeFileSync(path.join(STAGE, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');

  // 5. checks: nothing but the whitelist, no forbidden token, every main-process file parses
  fail('files outside the whitelist in the staged tree', W.checkStage(STAGE));
  fail('forbidden code in the staged tree', W.checkForbidden(STAGE));
  for (const rel of [...W.MAIN, ...W.TASKS].filter(f => f.endsWith('.cjs'))) {
    const r = spawnSync(node, ['--check', path.join(STAGE, rel)], { encoding: 'utf8' });
    if (r.status !== 0) { console.error('! syntax error:', rel, '\n', r.stderr); process.exit(1); }
  }
  console.log(`  check: ${W.MAIN.length + W.RENDERER.length + W.TASKS.length} whitelisted file(s), ${W.FORBIDDEN.length} forbidden token(s) absent, main process parses`);

  // 6. node_modules junction (vite and electron-builder need it)
  const stageModules = path.join(STAGE, 'node_modules');
  if (!fs.existsSync(stageModules)) execSync(`mklink /J "${stageModules}" "${path.join(ROOT, 'node_modules')}"`, { shell: 'cmd.exe' });

  // 7. build the page, then check the bundle
  run(node, [path.join(STAGE, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: STAGE, env: { ...process.env, DT_EDITION: 'match' } });
  fail('forbidden text in the built page', W.checkBundle(path.join(STAGE, 'dist')));
  if (!fs.existsSync(path.join(STAGE, 'dist', 'index.html'))) fail('build', ['dist/index.html was not built']);
  console.log(`  bundle: ${W.FORBIDDEN_BUNDLE.length} forbidden text(s) absent`);
  if (CHECK_ONLY) { console.log(`\n=== match check passed (staged in ${STAGE}) ===`); process.exit(0); }

  // 8. protect: obfuscated page, bytecode main process, obfuscated task script (outside the asar)
  run(node, ['scripts/edition/obfuscate.cjs', 'browser:' + path.join(STAGE, 'dist', 'assets')]);
  run(electronBin, ['scripts/edition/compile-bytecode.cjs', path.join(STAGE, 'src', 'main')], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_PATH: path.join(ROOT, 'node_modules') }
  });
  run(node, ['scripts/edition/obfuscate.cjs', 'node:' + path.join(STAGE, 'default-tasks')]);

  // 9. package (the Auto Play task next to the app, Chromium unpacked like the full edition), fuses flipped in afterPack
  const builder = require(path.join(ROOT, 'node_modules', 'electron-builder'));
  const { Platform, Arch } = builder;
  const afterPack = require('./afterPack.cjs').default;
  const absIcon = path.join(ROOT, 'build', 'icon.ico');
  builder.build({
    projectDir: STAGE,
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    config: {
      appId: 'com.dreamteam.automator.match',
      productName: PRODUCT_NAME,
      artifactName: 'DreamTeamMatchCards-Setup.${ext}',
      electronVersion,
      directories: { output: OUT },
      files: ['dist/**/*', 'src/main/**/*', 'package.json'],
      extraResources: rootPkg.build.extraResources,
      asarUnpack: rootPkg.build.asarUnpack,
      win: { ...rootPkg.build.win, icon: absIcon },
      nsis: { ...rootPkg.build.nsis, include: path.join(ROOT, 'build', 'installer.nsh'), installerIcon: absIcon, uninstallerIcon: absIcon, shortcutName: PRODUCT_NAME },
      afterPack
    }
  }).then(res => {
    console.log('\n=== match build done ===');
    for (const f of res) console.log(' ', f);
    process.exit(0);
  }).catch(err => { console.error('electron-builder failed:', err); process.exit(1); });
};
