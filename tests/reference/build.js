// Writes the reference home into a Home Assistant config folder: node tests/reference/build.js <config dir> [rooms]
// packages/fb_ref.yaml is the home (JSON, which is YAML); fb_ref.json beside the config says which entity is of which function,
// for the suite to label them (a function is a label, and labels are the registry's, not a file's).
const fs = require('fs');
const path = require('path');
const { refHome } = require('./home');

const dir = process.argv[2], rooms = process.argv[3] ? +process.argv[3] : undefined;
if (!dir) { console.error('usage: node tests/reference/build.js <config dir> [rooms]'); process.exit(2); }
const home = refHome({ rooms });
fs.mkdirSync(path.join(dir, 'packages'), { recursive: true });
fs.writeFileSync(path.join(dir, 'packages', 'fb_ref.yaml'), '# The reference home (tests/reference/home.js makes it: change that, not this)\n' + JSON.stringify(home.pkg, null, 1) + '\n');
fs.writeFileSync(path.join(dir, 'fb_ref.json'), JSON.stringify({ functions: home.functions, counts: home.counts }, null, 1) + '\n');
console.log('the reference home:', JSON.stringify(home.counts));
