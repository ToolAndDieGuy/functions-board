#!/usr/bin/env node
// Set the version everywhere it is written: node scripts/bump.js 0.4.0
// Board file (VERSION and header comment), manifest.json, README, and a new CHANGELOG.md heading.
const fs = require('fs');
const path = require('path');

const ver = process.argv[2];
// (a pre-release is written as Home Assistant's own: 0.37.0b1, 0.37.0rc1; release.yml publishes it as one)
// (rc21) ... and nothing else is a version: 0.38.0-rc20 was taken here, and is no pre-release to release.yml, which
// would have published it from main as a full release
if (!/^\d+\.\d+\.\d+((a|b|rc)\d+)?$/.test(ver || '')) { console.error('usage: node scripts/bump.js <version>'); process.exit(2); }
const root = path.join(__dirname, '..');
const edit = (rel, fn) => {
  const p = path.join(root, rel), before = fs.readFileSync(p, 'utf8'), after = fn(before);
  if (after !== before) { fs.writeFileSync(p, after); console.log('updated ' + rel); }
};
edit('custom_components/functions_board/frontend/lib/i18n.js', (s) => s
  .replace(/export const VERSION = '[^']+'/, `export const VERSION = '${ver}'`));
edit('custom_components/functions_board/frontend/functions-board.js', (s) => s
  .replace(/Functions board v[0-9][^ ]*(?: \(prototype\))?/, `Functions board v${ver}`));
edit('custom_components/functions_board/manifest.json', (s) => s.replace(/"version": "[^"]+"/, `"version": "${ver}"`));
edit('README.md', (s) => s
  .replace(/functions-board\.js\?v=[0-9][^`)\s]*/g, `functions-board.js?v=${ver}`)
  .replace(/This is an early release \(v[^)]+\)/, `This is an early release (v${ver})`));
const cl = path.join(root, 'CHANGELOG.md');
const head = `## ${ver} (${new Date().toISOString().slice(0, 10)})\n\n`;
let log = fs.existsSync(cl) ? fs.readFileSync(cl, 'utf8') : '# Changelog\n\n';
if (!log.includes(`## ${ver} `)) {
  // what earlier PRs of a stack wrote under "## Unreleased" becomes this version's entry; so does the entry of a
  // pre-release of this same version (0.37.0b1 becomes 0.37.0b2, then 0.37.0: one entry, not one per pre-release),
  // with whatever was written under "## Unreleased" since put at its top
  const base = ver.replace(/(a|b|rc)\d+$/, ''), pre = new RegExp('^## ' + base.replace(/\./g, '\\.') + '(?:a|b|rc)\\d+ \\(\\d{4}-\\d\\d-\\d\\d\\)\\n\\n?', 'm');
  if (pre.test(log)) {
    const un = /^## Unreleased\n\n?([\s\S]*?)(?=^## )/m.exec(log), more = un ? un[1].trim() : '';
    if (un) log = log.replace(un[0], '');
    log = log.replace(pre, head + (more ? more + '\n\n' : ''));
  } else if (/^## Unreleased\n/m.test(log)) log = log.replace(/^## Unreleased\n\n?/m, head);
  else log = log.replace(/^# Changelog\n\n/, '# Changelog\n\n' + head);
  fs.writeFileSync(cl, log);
  console.log('added CHANGELOG.md heading ' + ver);
}
