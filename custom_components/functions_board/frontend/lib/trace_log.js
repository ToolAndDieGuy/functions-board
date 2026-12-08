import { clockShort } from './constants.js';
import { T } from './i18n.js';
import { OUTCOME, srcKey } from './wiring.js';

/* ---------- Whole-function timeline & "Why did this change?" (0.24.0) ----------
   Logbook (logbook/get_events) is the backbone; stored traces (trace/list, trace/get) enrich
   matching runs when still kept. Pure and read-only. */

const TRACE_NEAR_MS = 5000;

export function logTimeMs(when) {
  if (typeof when === 'number' && Number.isFinite(when)) {
    return when > 1e12 ? Math.round(when) : Math.round(when * 1000);
  }
  if (typeof when === 'string') {
    if (/^\d+(\.\d+)?$/.test(when.trim())) return logTimeMs(+when.trim());
    const p = Date.parse(when);
    return Number.isNaN(p) ? 0 : p;
  }
  return 0;
}

export function logCause(ev, opts = {}) {
  const nm = opts.nameOf || ((x) => x);
  const userName = opts.userName || (() => T('a_user'));
  if (!ev || typeof ev !== 'object') return { kind: 'external', text: T('wft_cause_ext') };
  const et = ev.context_event_type || '';
  const cid = ev.context_entity_id || '';
  const cname = ev.context_name || ev.context_entity_id_name || (cid ? nm(cid) : '');

  if (et === 'automation_triggered' || (cid && cid.startsWith('automation.'))) {
    return { kind: 'auto', key: cid || null, text: cname || T('an_automation_or_script') };
  }
  if (et === 'script_started' || (cid && cid.startsWith('script.'))) {
    return { kind: 'script', key: cid || null, text: cname || T('an_automation_or_script') };
  }
  if (et === 'call_service') {
    const who = ev.context_user_id ? userName(ev.context_user_id) : T('an_action');
    const svc = ev.context_domain && ev.context_service ? `${ev.context_domain}.${ev.context_service}` : '';
    return { kind: 'user', userId: ev.context_user_id || null, svc, text: svc ? `${who} (${svc})` : who };
  }
  if (ev.context_user_id) {
    return { kind: 'user', userId: ev.context_user_id, text: userName(ev.context_user_id) };
  }
  if (cid) {
    return { kind: 'entity', key: cid, text: cname };
  }
  if (et) {
    return { kind: 'event', text: et };
  }
  return { kind: 'external', text: T('wft_cause_ext') };
}

function indexTraces(traces) {
  const byRunId = new Map();
  const byCtx = new Map();
  const byKey = new Map();
  for (const r of (traces || [])) {
    if (!r) continue;
    const t = logTimeMs(r.timestamp && r.timestamp.start);
    const ref = {
      domain: r.domain || (r.key && r.key.startsWith('script.') ? 'script' : 'automation'),
      item_id: r.item_id,
      run_id: r.run_id,
      key: r.key || null,
      t,
      ctx: r.context_id || (r.context && r.context.id) || null,
      state: r.state || 'stopped',
      script_execution: r.script_execution || null,
      error: r.error || null,
      not_triggered: !!r.not_triggered,
      trigger: r.trigger || '',
    };
    if (ref.run_id) byRunId.set(String(ref.run_id), ref);
    if (ref.ctx) byCtx.set(String(ref.ctx), ref);
    if (ref.key) {
      const list = byKey.get(ref.key) || [];
      list.push(ref);
      byKey.set(ref.key, list);
    }
  }
  return { byRunId, byCtx, byKey };
}

function matchTrace(idx, { runId, ctx, key, t }) {
  if (runId && idx.byRunId.has(String(runId))) return idx.byRunId.get(String(runId));
  if (ctx && idx.byCtx.has(String(ctx))) {
    const cand = idx.byCtx.get(String(ctx));
    if (!key || !cand.key || cand.key === key) return cand;
  }
  if (key && idx.byKey.has(key) && t) {
    let best = null, bestDiff = TRACE_NEAR_MS + 1;
    for (const r of idx.byKey.get(key)) {
      const d = Math.abs((r.t || 0) - t);
      if (d < bestDiff) { best = r; bestDiff = d; }
    }
    if (best) return best;
  }
  return null;
}

// Build a whole-function chronological timeline from logbook/get_events enriched with stored traces.
// Returns entries sorted newest-first, each carrying its causal info and optional traceRef.
export function buildTimeline(events, traces, opts = {}) {
  const nm = opts.nameOf || ((x) => x);
  const idx = indexTraces(traces);
  const usedTraceIds = new Set();
  const entries = [];
  const seen = new Set();

  for (let i = 0; i < (events || []).length; i++) {
    const ev = events[i];
    if (!ev || typeof ev !== 'object') continue;
    const t = logTimeMs(ev.when);
    const key = ev.entity_id || null;
    const dom = ev.domain || (key && key.includes('.') ? key.split('.')[0] : '');
    const ctx = ev.context_id || null;
    const cause = logCause(ev, opts);

    const isRun = (dom === 'automation' || dom === 'script')
      && (!!ev.run_id || /triggered|started/i.test(String(ev.message || '')) || !!ev.source || ev.state == null);

    if (isRun && key) {
      const traceRef = matchTrace(idx, { runId: ev.run_id, ctx, key, t });
      if (traceRef && traceRef.run_id) usedTraceIds.add(String(traceRef.run_id));
      const id = traceRef ? 'run:' + traceRef.run_id : `run:${key}:${t}:${i}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const outcome = traceRef ? (traceRef.not_triggered ? { text: T('didn_t_fire_2'), cls: 'muted' } : OUTCOME(traceRef)) : null;
      entries.push({
        id,
        t,
        kind: 'run',
        key,
        name: ev.name || nm(key),
        src: ev.source || (traceRef && traceRef.trigger) || '',
        message: ev.message || '',
        ctx,
        cause,
        traceRef,
        hasTrace: !!traceRef,
        outcome,
      });
      continue;
    }

    if (key && ev.state != null) {
      if (dom === 'script') continue;
      const id = `st:${key}:${t}:${ev.state}:${i}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const causeKey = cause.kind === 'auto' || cause.kind === 'script' ? cause.key : null;
      const traceRef = causeKey ? matchTrace(idx, { ctx, key: causeKey, t }) : null;
      entries.push({
        id,
        t,
        kind: 'state',
        key,
        name: ev.name || nm(key),
        state: String(ev.state),
        ctx,
        cause,
        traceRef,
        hasTrace: !!traceRef,
      });
      continue;
    }

    if (ev.message) {
      const id = `log:${key || ''}:${t}:${i}`;
      if (seen.has(id)) continue;
      seen.add(id);
      entries.push({
        id,
        t,
        kind: 'log',
        key,
        name: ev.name || (key ? nm(key) : ''),
        text: `${ev.name || (key ? nm(key) : '')} ${ev.message}`.trim(),
        ctx,
        cause,
        traceRef: null,
        hasTrace: false,
      });
    }
  }

  // Include stored traces within the window that the logbook omitted (e.g. failed conditions / not_triggered)
  const minT = opts.sinceMs || 0;
  for (const r of (traces || [])) {
    if (!r || !r.key || !r.run_id || usedTraceIds.has(String(r.run_id))) continue;
    const t = logTimeMs(r.timestamp && r.timestamp.start);
    if (minT && t && t < minT) continue;
    const id = 'run:' + r.run_id;
    if (seen.has(id)) continue;
    seen.add(id);
    const traceRef = idx.byRunId.get(String(r.run_id)) || null;
    const outcome = traceRef ? (traceRef.not_triggered ? { text: T('didn_t_fire_2'), cls: 'muted' } : OUTCOME(traceRef)) : null;
    entries.push({
      id,
      t,
      kind: 'run',
      key: r.key,
      name: nm(r.key),
      src: r.trigger || '',
      message: '',
      ctx: traceRef && traceRef.ctx,
      cause: { kind: 'external', text: T('wft_cause_ext') },
      traceRef,
      hasTrace: !!traceRef,
      outcome,
    });
  }

  entries.sort((a, b) => (b.t - a.t) || a.id.localeCompare(b.id));
  return entries;
}

// Walk causal chain backward from `entry` through `allEntries` (oldest -> newest, ending at `entry`).
export function timelineChain(entry, allEntries) {
  if (!entry) return [];
  const asc = (allEntries || []).slice().sort((a, b) => a.t - b.t);
  const steps = [entry];
  const seen = new Set([entry.id]);

  const findPrev = (pred, before, withinMs = 600000) => {
    for (let i = asc.length - 1; i >= 0; i--) {
      const x = asc[i];
      if (x.id === before.id || seen.has(x.id)) continue;
      if (x.t > before.t + 150) continue;
      if (before.t - x.t > withinMs) break;
      if (pred(x)) return x;
    }
    return null;
  };

  let cur = entry;
  for (let hop = 0; hop < 12 && cur; hop++) {
    let prev = null;
    if (cur.cause && (cur.cause.kind === 'auto' || cur.cause.kind === 'script') && cur.cause.key && cur.cause.key !== cur.key) {
      prev = (cur.ctx && findPrev((x) => x.kind === 'run' && x.key === cur.cause.key && x.ctx === cur.ctx, cur, 600000))
        || findPrev((x) => x.kind === 'run' && x.key === cur.cause.key, cur, 600000);
    }
    if (!prev && cur.kind === 'run' && cur.src) {
      const sk = srcKey(cur.src);
      if (sk) {
        prev = (cur.ctx && findPrev((x) => x.key === sk && x.ctx === cur.ctx, cur, 60000))
          || findPrev((x) => x.kind === 'state' && x.key === sk, cur, 60000);
      }
    }
    if (!prev && cur.cause && cur.cause.kind === 'entity' && cur.cause.key && cur.cause.key !== cur.key) {
      prev = findPrev((x) => x.key === cur.cause.key, cur, 60000);
    }
    if (!prev) break;
    steps.unshift(prev);
    seen.add(prev.id);
    cur = prev;
  }
  return steps;
}

// Entity-first "Why did this change?" trace built from logbook/get_events + stored traces.
// Returns recent state changes of `entityId` (newest first), each with plain-English cause,
// causal step chain, causing automation/script key (if any), and matching traceRef (if still kept).
export function traceWhy(entityId, events, traces, opts = {}) {
  const nm = opts.nameOf || ((x) => x);
  const all = buildTimeline(events, traces, opts);
  const idx = indexTraces(traces);
  const mine = all.filter((e) => e.kind === 'state' && e.key === entityId);
  const changes = mine.slice(0, 25).map((ev) => {
    const chain = timelineChain(ev, all);
    // Synthesize causing automation/script step if logbook named context_entity_id even without a separate run row
    let steps = chain.slice();
    let runKey = null;
    let traceRef = ev.traceRef || null;

    const runStep = steps.find((s) => s.kind === 'run');
    if (runStep) {
      runKey = runStep.key;
      traceRef = runStep.traceRef || traceRef;
    } else if (ev.cause && (ev.cause.kind === 'auto' || ev.cause.kind === 'script') && ev.cause.key) {
      runKey = ev.cause.key;
      traceRef = traceRef || matchTrace(idx, { ctx: ev.ctx, key: runKey, t: ev.t });
      const synthRun = {
        id: 'synth:' + runKey + ':' + ev.t,
        t: ev.t,
        kind: 'run',
        key: runKey,
        name: ev.cause.text || nm(runKey),
        src: '',
        ctx: ev.ctx,
        traceRef,
        hasTrace: !!traceRef,
      };
      steps.unshift(synthRun);
      // If the trace tells us what triggered it, add that trigger entity at the start of the chain too
      if (traceRef && traceRef.trigger) {
        const sk = srcKey(traceRef.trigger);
        if (sk && sk !== runKey && sk !== entityId) {
          steps.unshift({ id: 'trig:' + sk + ':' + ev.t, t: ev.t, kind: 'state', key: sk, name: nm(sk), state: '' });
        }
      }
    }

    const whenText = clockShort(ev.t);
    const what = `${ev.name} → ${ev.state}`;
    let summary = '';
    if (ev.cause.kind === 'auto' || ev.cause.kind === 'script') {
      summary = T('wft_why_by_logic', { what, who: ev.cause.text, time: whenText });
    } else if (ev.cause.kind === 'user') {
      summary = T('wft_why_by_user', { what, who: ev.cause.text, time: whenText });
    } else if (ev.cause.kind === 'entity') {
      summary = T('wft_why_by_logic', { what, who: ev.cause.text, time: whenText });
    } else {
      summary = T('wft_why_by_ext', { what, time: whenText });
    }

    return {
      id: ev.id,
      t: ev.t,
      state: ev.state,
      summary,
      cause: ev.cause,
      steps,
      runKey,
      traceRef,
      hasTrace: !!traceRef,
    };
  });

  return { entityId, name: nm(entityId), changes };
}
