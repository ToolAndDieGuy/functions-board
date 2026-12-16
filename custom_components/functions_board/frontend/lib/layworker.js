// The board's worker (0.37.0, the rebuild's fifth phase): a big function's layout and its arrows' routes, worked out
// off the page's thread (lib/offload.js hands the jobs over, lib/laywork.js is the work). It is given plain data and
// answers plain data; it reads nothing of Home Assistant and reaches nothing.
import { layRun, routeRun } from './laywork.js';

const RUN = { lay: layRun, route: routeRun };
self.onmessage = (ev) => {
  const { id, kind, job } = ev.data || {};
  try { self.postMessage({ id, ok: true, res: RUN[kind](job) }); } catch (e) { self.postMessage({ id, ok: false, error: String((e && e.message) || e) }); }
};
