// Work done off the page's thread (0.37.0, lib/offload.js), against a pretend worker: one job at a time, a newer job
// for a slot taking a waiting one's place, a job that throws, a worker that can't start or dies (the work goes on
// here), and stop() leaving nothing asked or running.
const { Offload } = require('./lib/board-lib');
const { check } = require('./lib/check');

// a worker that answers when told to (answer(), fail(), die()); it remembers what it was sent
function pretend() {
  const w = { sent: [], dead: false, postMessage(m) { if (w.throws) throw new Error('could not post'); w.sent.push(m); }, terminate() { w.dead = true; } };
  w.answer = (res) => { const m = w.sent.shift(); w.onmessage({ data: { id: m.id, ok: true, res: res === undefined ? m.job * 2 : res } }); };
  w.fail = (error) => { const m = w.sent.shift(); w.onmessage({ data: { id: m.id, ok: false, error } }); };
  w.die = () => w.onerror({ message: 'worker died' });
  return w;
}
const tick = () => new Promise((r) => setImmediate(r));
const settle = (p) => { const s = { state: 'waiting' }; p.then((v) => { s.state = 'ok'; s.v = v; }, (e) => { s.state = 'err'; s.e = e; }); return s; };

(async () => {
  {
    const made = [], here = [], o = new Offload({ make: () => { const w = pretend(); made.push(w); return w; }, local: (kind, job) => { here.push(job); return job * 2; } });
    check('no worker is made until something is asked', made.length === 0 && o.idle && !o.broken);
    const a = settle(o.run('lay', 1)), b = settle(o.run('lay', 2)), c = settle(o.run('route', 3));
    check('the first job goes to the worker, made then; the others wait their turn', made.length === 1 && made[0].sent.length === 1 && made[0].sent[0].job === 1 && made[0].sent[0].kind === 'lay' && !o.idle);
    made[0].answer(); await tick();
    check('its answer is the job\'s result, and the next job goes over', a.state === 'ok' && a.v === 2 && b.state === 'waiting' && made[0].sent.length === 1 && made[0].sent[0].job === 2);
    made[0].answer(); made[0].answer('routes'); await tick();
    check('each job gets its own answer, in order, from the one worker; nothing was done here', b.v === 4 && c.v === 'routes' && made.length === 1 && here.length === 0 && o.idle);
  }
  {
    // a slot: a job waiting gives way to a newer one for the same slot; the one in the worker is finished
    const w = pretend(), o = new Offload({ make: () => w, local: () => 'here' });
    const first = settle(o.run('route', 1, { slot: 'arrows' })), second = settle(o.run('route', 2, { slot: 'arrows' })), third = settle(o.run('route', 3, { slot: 'arrows' })), other = settle(o.run('lay', 7, { slot: 'layout' })), free = settle(o.run('lay', 8));
    await tick();
    check('a job waiting in a slot gives way to a newer one for that slot: it answers undefined', second.state === 'ok' && second.v === undefined && third.state === 'waiting');
    check('... the job already in the worker is finished, and another slot\'s job and one with no slot are left alone', first.state === 'waiting' && other.state === 'waiting' && free.state === 'waiting' && w.sent.length === 1);
    w.answer(); w.answer(); w.answer(); w.answer(); await tick();
    check('... and what ran is the first, the other slot\'s, the one with no slot and the newest', first.v === 2 && other.v === 14 && free.v === 16 && third.v === 6);
  }
  {
    // a job that throws there rejects its own promise; the next goes on
    const w = pretend(), o = new Offload({ make: () => w, local: () => 'here' });
    const bad = settle(o.run('lay', 1)), good = settle(o.run('lay', 2));
    w.fail('no such box'); await tick();
    check('a job that throws in the worker rejects with what it said, and the worker is kept', bad.state === 'err' && /no such box/.test(bad.e.message) && !o.broken && w.sent.length === 1);
    // (an answer for some other job, while this one is in hand, is not this one's)
    w.onmessage({ data: { id: 12345, ok: true, res: 'stray' } }); await tick();
    check('an answer that names another job doesn\'t answer the one in hand', good.state === 'waiting');
    w.answer(); await tick();
    check('... the next job is answered as ever', good.v === 4);
    // an answer that is nobody's (a job stopped, another worker's) is let go
    w.onmessage({ data: { id: 999, ok: true, res: 'stray' } }); w.onmessage({ data: null });
    check('an answer to no job in hand changes nothing', o.idle);
  }
  {
    // a worker that dies: what was asked is done here, and it is not tried again
    const made = [], errs = [], o = new Offload({ make: () => { const w = pretend(); made.push(w); return w; }, local: (kind, job) => (job === 'boom' ? (() => { throw new Error('boom here'); })() : kind + ':' + job), onError: (e, what) => errs.push(what) });
    const a = settle(o.run('lay', 1)), b = settle(o.run('route', 2)), c = settle(o.run('lay', 'boom'));
    made[0].die(); await tick();
    check('the worker died: what was in it and what waited is done here, each with its own answer', a.v === 'lay:1' && b.v === 'route:2' && c.state === 'err' && /boom here/.test(c.e.message));
    check('... it is let go, said once, and not made again', o.broken && made[0].dead && errs.join() === 'worker' && o.idle);
    const d = settle(o.run('lay', 3)); await tick();
    check('... from then on the work is done here', d.v === 'lay:3' && made.length === 1 && errs.length === 1);
    made[0].die();
    check('a dead worker heard from again changes nothing', errs.length === 1);
  }
  {
    const errs = [], o = new Offload({ make: () => { throw new Error('no workers here'); }, local: (kind, job) => job + 1, onError: (e) => errs.push(e.message) });
    const a = settle(o.run('lay', 1)); await tick();
    check('a worker that can\'t be made: the work is done here, and it says why once', a.v === 2 && o.broken && errs.join() === 'no workers here');
    const none = new Offload({ local: (kind, job) => job + 1 });
    const b = settle(none.run('lay', 5)); await tick();
    check('with no way to make one at all, everything is done here from the start', b.v === 6 && none.broken);
    const w = pretend(); w.throws = true;
    const p = new Offload({ make: () => w, local: () => 'here', onError: () => errs.push('post') });
    const c = settle(p.run('lay', { big: 1 })); await tick();
    check('a job the worker can\'t be sent is done here too', c.v === 'here' && p.broken && errs.includes('post'));
  }
  {
    // stop(): the worker let go, what was asked answers undefined, and the next run makes a new one
    const made = [], o = new Offload({ make: () => { const w = pretend(); made.push(w); return w; }, local: () => 'here' });
    const a = settle(o.run('lay', 1)), b = settle(o.run('lay', 2));
    o.stop(); await tick();
    check('stopped: the worker is let go and nothing is left asked', made[0].dead && o.idle && a.state === 'ok' && a.v === undefined && b.v === undefined && !o.broken);
    made[0].answer(); await tick();
    check('... an answer the old worker still sends is nobody\'s', a.v === undefined && o.idle);
    const c = settle(o.run('lay', 3));
    made[0].onmessage({ data: { id: made[1].sent[0].id, ok: true, res: 'from the old one' } }); await tick();
    check('... even one that names the new worker\'s job', c.state === 'waiting');
    made[1].answer(); await tick();
    check('... and the next job makes a new worker', made.length === 2 && c.v === 6);
    o.stop(); o.stop();
    check('stopping twice is no harm', made[1].dead && o.idle);
  }
  {
    // (0.37.3, N34) a worker that never answers: past the limit the job fails, the worker goes, the next has a new one
    const made = [], timers = [];
    const after = (ms, fn) => { const t = { ms, fn, off: false }; timers.push(t); return () => { t.off = true; }; };
    const fire = () => timers.filter((t) => !t.off).forEach((t) => { t.off = true; t.fn(); });
    const o = new Offload({ make: () => { const w = pretend(); made.push(w); return w; }, local: () => 'here', limit: 5000, after });
    const a = settle(o.run('lay', 1)), b = settle(o.run('lay', 2));
    check('0.37.3 N34 a job in the worker has a time limit', timers.length === 1 && timers[0].ms === 5000 && !timers[0].off);
    fire(); await tick();
    check('0.37.3 N34 past it, the job fails saying so, and its worker is let go', a.state === 'err' && /didn't answer within 5 s/.test(a.e.message) && made[0].dead, a.e && a.e.message);
    check('0.37.3 N34 ... and the next job goes to a new worker, with a limit of its own (nothing is done here, nothing is broken)', made.length === 2 && made[1].sent.length === 1 && made[1].sent[0].job === 2 && timers.length === 2 && !o.broken);
    made[1].answer(); await tick();
    check('0.37.3 N34 an answer in time cancels its limit', b.state === 'ok' && b.v === 4 && timers[1].off && o.idle);
    made[0].onmessage({ data: { id: made[0].sent.length ? made[0].sent[0].id : 1, ok: true, res: 'late' } }); await tick();
    check('0.37.3 N34 ... and the late worker\'s answer is nobody\'s', a.state === 'err' && o.idle);
    const c = settle(o.run('lay', 3)); o.stop(); await tick();
    check('0.37.3 N34 stopping cancels the limit of the job in hand', c.state === 'ok' && c.v === undefined && timers[2].off);
  }
})();
