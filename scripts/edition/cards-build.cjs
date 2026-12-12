// Builds the Kartlar edition (build-public.cjs cards): a staged copy holding ONLY the whitelisted
// files (cards-whitelist.cjs), checked, the page built from cards.html and obfuscated, the main
// process bytecode-compiled, packaged with its own name / data folder, fuses flipped (afterPack).
//   node scripts/edition/build-public.cjs cards [--check]
// Output: release-public/cards/DreamTeamKartlar-Setup.exe
const fs = require('fs');
const path = require('path');
const { spawnSync, execSync } = require('child_process');
const W = require('./cards-whitelist.cjs');

module.exports = function buildCards({ ROOT, CHECK_ONLY }) {
  const STAGE = path.join(ROOT, 'build-public', 'cards');
  const OUT = path.join(ROOT, 'release-public', 'cards');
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

  console.log('=== DreamTeam Manager — cards (Kartlar) build ===');
  // 0. the source graphs match the whitelist (a new require/import must be listed on purpose)
  fail('the Kartlar edition needs files outside its whitelist (scripts/edition/cards-whitelist.cjs)', W.checkGraphs(ROOT));

  // 1. clean + stage ONLY the whitelisted files
  fs.rmSync(STAGE, { recursive: true, force: true });
  fs.mkdirSync(STAGE, { recursive: true });
  run(node, ['scripts/ensure-runtime.cjs']);
  for (const relPath of [...W.MAIN, ...W.MAIN_ASSETS, ...W.RENDERER, ...W.BUILD_ONLY]) {
    const to = path.join(STAGE, relPath);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(ROOT, relPath), to);
  }
  // 2. flag the edition in the staged copy
  fs.writeFileSync(path.join(STAGE, 'src', 'main', 'edition.cjs'),
    "module.exports = { EDITION: 'cards', isFull: false, isPro: false, isBasic: false, isCards: true, isLicensed: true };\n");
  // 3. staged package.json: its own name (own data folder %APPDATA%/dreamteam-manager-cards and its own
  //    single-instance lock), main-cards as the entry, runtime deps: the game socket + bytenode only
  const pkg = {
    name: 'dreamteam-manager-cards', version: rootPkg.version, private: true,
    description: 'DreamTeam Kartlar', author: rootPkg.author, license: rootPkg.license,
    main: 'src/main/main-cards.cjs',
    dependencies: {
      'socket.io-client': rootPkg.dependencies['socket.io-client'],
      bytenode: require(path.join(ROOT, 'node_modules', 'bytenode', 'package.json')).version
    }
  };
  fs.writeFileSync(path.join(STAGE, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');

  // 4. checks: nothing but the whitelist, no forbidden token, the main process parses
  fail('files outside the whitelist in the staged tree', W.checkStage(STAGE));
  fail('forbidden code in the staged tree', W.checkForbidden(STAGE));
  for (const rel of W.MAIN.filter(f => f.endsWith('.cjs'))) {
    const r = spawnSync(node, ['--check', path.join(STAGE, rel)], { encoding: 'utf8' });
    if (r.status !== 0) { console.error('! syntax error:', rel, '\n', r.stderr); process.exit(1); }
  }
  console.log(`  check: ${W.MAIN.length + W.RENDERER.length} whitelisted file(s), ${W.FORBIDDEN.length} forbidden token(s) absent, main process parses`);

  // 5. node_modules junction (vite and electron-builder need it)
  const stageModules = path.join(STAGE, 'node_modules');
  if (!fs.existsSync(stageModules)) execSync(`mklink /J "${stageModules}" "${path.join(ROOT, 'node_modules')}"`, { shell: 'cmd.exe' });

  // 6. build the page from cards.html, then check the bundle
  run(node, [path.join(STAGE, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: STAGE, env: { ...process.env, DT_EDITION: 'cards' } });
  fail('forbidden text in the built page', W.checkBundle(path.join(STAGE, 'dist')));
  if (!fs.existsSync(path.join(STAGE, 'dist', 'cards.html'))) fail('build', ['dist/cards.html was not built']);
  console.log(`  bundle: ${W.FORBIDDEN_BUNDLE.length} forbidden text(s) absent`);
  if (CHECK_ONLY) { console.log(`\n=== cards check passed (staged in ${STAGE}) ===`); process.exit(0); }

  // 7. protect: obfuscated page, bytecode main process
  run(node, ['scripts/edition/obfuscate.cjs', 'browser:' + path.join(STAGE, 'dist', 'assets')]);
  run(electronBin, ['scripts/edition/compile-bytecode.cjs', path.join(STAGE, 'src', 'main')], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_PATH: path.join(ROOT, 'node_modules') }
  });

  // 8. package (no Chromium, no task scripts), fuses flipped in afterPack
  const builder = require(path.join(ROOT, 'node_modules', 'electron-builder'));
  const { Platform, Arch } = builder;
  const afterPack = require('./afterPack.cjs').default;
  const absIcon = path.join(ROOT, 'build', 'icon.ico');
  const productName = 'DreamTeam Kartlar';
  builder.build({
    projectDir: STAGE,
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    config: {
      appId: 'com.dreamteam.automator.cards',
      productName,
      artifactName: 'DreamTeamKartlar-Setup.${ext}',
      electronVersion,
      directories: { output: OUT },
      files: ['dist/**/*', 'src/main/**/*', 'package.json'],
      win: { ...rootPkg.build.win, icon: absIcon },
      nsis: { ...rootPkg.build.nsis, include: path.join(ROOT, 'build', 'installer.nsh'), installerIcon: absIcon, uninstallerIcon: absIcon, shortcutName: productName },
      afterPack
    }
  }).then(res => {
    console.log('\n=== cards build done ===');
    for (const f of res) console.log(' ', f);
    process.exit(0);
  }).catch(err => { console.error('electron-builder failed:', err); process.exit(1); });
};
