// The demo's sandbox: the board's bench (custom_components/functions_board/bench), a second Home Assistant core that knows nothing of the home but
// what it is told. At a home it is a sealed process of its own; here it is a web worker of its own (py/bench.py).
import { loadPyodide } from './pyodide/pyodide.mjs';

const waiting = [];
let bench = null, port = null;
const answer = (line) => port.postMessage(bench(line));

onmessage = async ({ data }) => {
  if (data.port) { port = data.port; port.onmessage = ({ data: line }) => { if (bench) answer(line); else waiting.push(line); }; }
  if (!data.start) return;
  const files = fetch(new URL('py/python.zip', import.meta.url)).then((r) => r.arrayBuffer());
  const py = await loadPyodide({ indexURL: new URL('./pyodide/', import.meta.url).href, env: { HOME: '/home/pyodide', PYTHONHASHSEED: '0' } });
  await py.loadPackage((await (await fetch(new URL('py/packages.json', import.meta.url))).json()).bench, { messageCallback() {}, checkIntegrity: false });
  py.unpackArchive(await files, 'zip', { extractDir: '/python' });
  py.runPython(`
import sys, types
sys.path[:0] = ["/python/demo"]
sys.path.append("/python/site")
import shims
shims.install()
its = types.ModuleType("functions_bench")
its.__path__ = ["/python/bench"]
sys.modules["functions_bench"] = its
import bench
`);
  bench = py.globals.get('bench').ask;
  while (waiting.length) answer(waiting.shift());
};
