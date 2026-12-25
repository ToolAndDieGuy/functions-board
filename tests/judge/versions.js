// What this ran on, in a line: both builds are judged on the same
const { execFileSync, spawnSync } = require('child_process');
const path = require('path');
module.exports = async (root = path.join(__dirname, '..', '..')) => {
  const py = spawnSync(path.join(root, 'venv314', 'bin', 'python'), ['-c', 'import sys,homeassistant.const as c; print("Home Assistant", c.__version__ + ", Python", sys.version.split()[0])'], { encoding: 'utf8' }).stdout.trim();
  const { chromium } = require(path.join(root, 'node_modules', 'playwright')), b = await chromium.launch(), v = b.version(); await b.close();
  const at = execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  return `${at}: ${py}, Node ${process.versions.node}, Playwright ${require(path.join(root, 'node_modules', '@playwright', 'test', 'package.json')).version}, Chromium ${v}`;
};
if (require.main === module) module.exports().then((l) => console.log(l));
