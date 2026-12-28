// The page's modules sent as one file (custom_components/functions_board/joined.py): what it makes of them does what the
// modules do. Needs python3 (nothing of Home Assistant's). Run: node --test tests/joined.test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawnSync } = require('child_process');
const { check } = require('./lib/check');

const FB = path.join(__dirname, '..', 'custom_components', 'functions_board'), FRONT = path.join(FB, 'frontend');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'joined-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
// files joined: { code, map } or { error }
function join(files, entry) {
  const py = `import json,sys\nsys.path.insert(0, ${JSON.stringify(FB)})\nimport joined\nq = json.load(sys.stdin)\ntry:\n    c, m = joined.join(q["files"], q["entry"])\n    print(json.dumps({"code": c, "map": json.loads(m)}))\nexcept joined.JoinError as e:\n    print(json.dumps({"error": str(e)}))`;
  const r = spawnSync('python3', ['-B', '-c', py], { input: JSON.stringify({ files, entry }), encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status) return { error: 'crashed: ' + r.stderr.trim().split('\n').pop() };
  return JSON.parse(r.stdout);
}
let n = 0;
const load = async (code) => { const f = path.join(tmp, `j${++n}.mjs`); fs.writeFileSync(f, code); return import(pathToFileURL(f).href); };
const run = async (files, entry = 'a.js') => { try { const r = join(files, entry); if (r.error) return r.error; globalThis.__out = []; await load(r.code); return globalThis.__out; } catch (e) { return String(e); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  // ---- small ones
  let out = await run({ 'a.js': "import { b, sum } from './lib/index.js';\n__out.push('a', b, sum(2, 3));", 'lib/index.js': "export * from './b.js';\nexport * from './c.js';\n",
    'lib/b.js': "import {\n  three,\n} from './c.js';\n__out.push('b');\nexport const b = three;\n", 'lib/c.js': "__out.push('c');\nconst own = 1;\nexport function sum(x, y) { return x + y + own; }\nexport const three = 3;\n" });
  check('each module runs once, after what it imports; its own names stay its own', same(out, ['c', 'b', 'a', 3, 6]), out);
  out = await run({ 'a.js': "import { WORD, set } from './b.js';\nconst say = () => WORD;\n__out.push(say());\nset('hola');\n__out.push(say());", 'b.js': "export let WORD = 'hello';\nexport let LATER;\nexport function set(w) { WORD = w; LATER = w; }" });
  check('an exported let that changes is seen changed by who imported it', same(out, ['hello', 'hola']), out);
  out = await run({ 'a.js': "import { a, B, c } from './b.js';\nc().then((x) => __out.push(x));\n__out.push(a.k, new B().k);", 'b.js': "export const a = { k: 1 };\nexport class B { constructor() { this.k = 2; } }\nexport async function c() { return 3; }" });
  await new Promise((r) => setTimeout(r));
  check('a const, a class and an async function', same(out, [1, 2, 3]), out);
  out = await run({ 'a.js': "import { X, set } from './index.js';\nimport { x } from './d.js';\n__out.push(X, x);\nset(2);\n__out.push(X, x);", 'index.js': "export * from './c.js';", 'c.js': 'export let X = 1;\nexport function set(v) { X = v; }', 'd.js': 'const X = 7;\nexport const x = X;' });
  check('a changing name passed on by another module, and a module\'s own of that name', same(out, [1, 7, 2, 7]), out);
  for (const [what, files, why] of [
    ['a name taken under another', { 'a.js': "import { b as c } from './b.js';", 'b.js': 'export const b = 1;' }, "isn't an export"],
    ['a name that isn\'t exported (or is the second of one const)', { 'a.js': "import { c } from './b.js';", 'b.js': 'export const b = 1, c = 2;' }, "isn't an export"],
    ['a default export', { 'a.js': 'export default 1;' }, "can't be joined"],
    ['a list of exports', { 'a.js': 'const b = 1;\nexport { b };' }, "can't be joined"],
    ['a whole module under a name', { 'a.js': "import * as b from './b.js';", 'b.js': '' }, "can't be joined"],
    ['two that import each other', { 'a.js': "import { b } from './b.js';", 'b.js': "import { c } from './c.js';\nexport const b = 1;", 'c.js': "import { b } from './b.js';\nexport const c = 1;" }, 'import each other'],
    ['a changing name from a module that hasn\'t got it, though another has', { 'a.js': "import { X } from './b.js';", 'b.js': "import { y } from './c.js';\nexport const z = y;", 'c.js': 'export let X = 1;\nexport const y = 1;' }, "'X' isn't an export of b.js"],
    ['the first one isn\'t there', { 'b.js': '' }, 'there is no a.js'],
    ['one that isn\'t there', { 'a.js': "import { b } from './b.js';" }, 'there is no b.js'],
    ['the same name from two modules', { 'a.js': "export * from './b.js';\nexport * from './c.js';", 'b.js': 'export const x = 1;', 'c.js': 'export const x = 2;' }, 'twice'],
    ['the same changing name in two', { 'a.js': "import { X } from './b.js';\nimport { y } from './c.js';", 'b.js': 'export let X = 1;', 'c.js': 'export let X = 2;\nexport const y = 1;' }, 'changes'],
    ['an address beside a module in another folder', { 'a.js': "import { u } from './lib/b.js';", 'lib/b.js': "export const u = new URL('./x.js', import.meta.url);" }, 'import.meta'],
  ]) { const r = join(files, 'a.js'); check(`refused, not guessed: ${what}`, (r.error || '').includes(why), r); }

  // ---- the board's own
  const files = {};
  (function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith('.js')) files[path.relative(FRONT, p).split(path.sep).join('/')] = fs.readFileSync(p, 'utf8'); } })(FRONT);
  const page = join(files, 'functions-board.js'), worker = join(files, 'lib/layworker.js');
  check('the page and its worker can be joined (joined.py says in which forms a module imports and exports)', !page.error && !worker.error, [page.error, worker.error]);
  if (page.error || worker.error) return;
  check('nothing is left to fetch', ![page.code, worker.code].some((c) => /^(import|export)\b/m.test(c)));
  // (a line of the joined file is a line of the module the map says)
  const lines = page.code.split('\n'), off = page.map.sections.filter((s) => { const src = files[s.map.sources[0]].split('\n'), k = src.findIndex((l) => /^(const|function) \w/.test(l)); return k >= 0 && lines[s.offset.line + k] !== src[k]; }).map((s) => s.map.sources[0]);
  check('the source map puts every module\'s lines where they are', page.map.sections.length > 100 && off.length === 0, off);
  // the class both ways, in a page of nothing
  const els = new Map();
  Object.assign(globalThis, { HTMLElement: class {}, window: globalThis, document: { querySelector: () => null }, customElements: { get: (k) => els.get(k), define: (k, c) => els.set(k, c) } });
  const shape = (C) => Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(C.prototype)).map(([k, d]) => [k, String(d.value || d.get || d.set)]));
  const info = console.info; console.info = () => {};
  await load(page.code); const one = els.get('functions-board'); els.clear();
  // (Node reads the modules as they are from a folder that says they are modules)
  const dir = path.join(tmp, 'apart'); fs.cpSync(FRONT, dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  await import(pathToFileURL(path.join(dir, 'functions-board.js')).href); const apart = els.get('functions-board'); console.info = info;
  const a = shape(one), b = shape(apart), diff = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
  check('the board joined is the board: every method, the same', Object.keys(b).length > 1000 && diff.length === 0, diff);
  check('... and its version and words', one.VERSION === apart.VERSION && JSON.stringify(one.STR) === JSON.stringify(apart.STR));
})();
