// Whether a file of the judge's was changed since it was frozen: node tests/judge/frozen.js   (--write: freeze them as they are)
// driver.js is the builder's, and the sealed cases come later. The page tests stand on tests/core and the fake as well, so the
// files they load from there are held too.
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');

const root = path.join(__dirname, '..', '..'), list = path.join(__dirname, 'frozen.json');
const files = () => [...fs.readdirSync(__dirname).filter((f) => /\.(js|py|ini|json|md)$/.test(f) && !['driver.js', 'frozen.json'].includes(f)).map((f) => 'tests/judge/' + f),
  ...['board.js', 'core.js', 'fixtures.js', 'home.js', 'host.py'].map((f) => 'tests/core/' + f), 'tests/board/fake-ha.js', 'tests/core.config.js', 'tests/e2e/lib.js', ...['checks.js', 'pw-setup.js', 'pw-teardown.js'].map((f) => 'tests/lib/' + f)].sort();
const now = () => Object.fromEntries(files().map((f) => [f, createHash('sha256').update(fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n')).digest('hex')]));

if (process.argv.includes('--write')) { fs.writeFileSync(list, JSON.stringify(now(), null, 1) + '\n'); console.log('frozen'); } else {
  const was = JSON.parse(fs.readFileSync(list, 'utf8')), is = now(), bad = [...new Set([...Object.keys(was), ...Object.keys(is)])].filter((f) => was[f] !== is[f]);
  console.log(bad.length ? 'changed since they were frozen:\n' + bad.map((f) => '  ' + f + (!is[f] ? ' (gone)' : !was[f] ? ' (new)' : '')).join('\n') : 'as they were frozen'); process.exitCode = bad.length ? 1 : 0;
}
