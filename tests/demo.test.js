// The demo's home (demo/home.js): the size it says it is, whole, and nobody's. That the demo runs, and does what a visitor would
// have it do, is demo/check.js, on the built website (.github/workflows/demo.yml).
const fs = require('fs');
const path = require('path');
const { check } = require('./lib/check');
const { demoHome } = require('../demo/home');

const h = demoHome(), f = h.files, house = f['packages/house.yaml'], c = h.counts;
check('demo: made the same every time', JSON.stringify(h) === JSON.stringify(demoHome()));
check('demo: a medium to large home', c.functions >= 15 && c.automations >= 100 && c.scripts >= 5 && c.helpers >= 30 && c.devices >= 60, c);
const have = new Set(f['automations.yaml'].map((a) => a.id));
const own = f['functions.json'].flatMap((x) => x.items.filter(([d]) => d === 'automation').map(([, id]) => id));
check('demo: every automation is there under an id of its own, and those of a function are in that one only', have.size === c.automations && own.every((id) => have.has(id)) && new Set(own).size === own.length && own.length > 90, own.filter((id, i) => !have.has(id) || own.indexOf(id) !== i));
// what the page says of the demo is what the demo is
const about = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
const said = /(\d+) functions, (\d+) automations and (\d+) devices/.exec(about) || [];
check('demo: the README says the size it is', +said[1] === c.functions && +said[2] === c.automations && +said[3] === c.devices, { said: said[0], c });
check('demo: nothing in it is worked out by a server, or sent to one', !/https?:|rest_command|shell_command|mqtt/i.test(JSON.stringify(house) + f['configuration.yaml']));
