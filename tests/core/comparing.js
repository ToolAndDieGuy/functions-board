// A comparison among other things done on the board (0.39.0b4): the home it is tried on, and one comparison with what it
// left behind. Compare tries an edit that isn't saved on the function's saved checks, in the sandbox: it has nothing to write.
const { Driver } = require('../judge/driver');
const { wrote } = require('../judge/calls');
const { garage, same, diff } = require('./home');

// the garage with one automation Edit has a time of, and a saved check that goes by it (04:50 in the home's zone, an hour on:
// 05:30 comes in it, 06:20 doesn't)
const DAWN = 'automation.dawn_light', DONE = 'input_boolean.dawn_done', SAVED = '05:30';
const HOME = (more = {}) => garage({ ...more, automations: { dawn: { alias: 'Dawn light', triggers: [{ trigger: 'time', at: SAVED + ':00' }], actions: [{ action: 'input_boolean.turn_on', target: { entity_id: DONE } }] }, ...(more.automations || {}) },
  helpers: { [DONE]: { name: 'Dawn done' }, ...(more.helpers || {}) }, garage: [DAWN, DONE, ...(more.garage || [])] });
const CHECK = { id: 'dawn', name: 'Dawn', at: Date.parse('2026-01-12T09:50:00Z'), items: [DAWN], start: { [DONE]: { state: 'off', attributes: {} } }, steps: [{ op: 'advance', ms: 60 * 6e4 }], answers: [], expect: [{ k: 'state', id: DONE, state: 'on' }] };

// → compare(to): the dawn light's time typed in Edit, compared, the edit taken back and Edit closed. list: of each one, what
// it answered (null: nothing to compare), what was asked to change meanwhile, how the home differs from before it (null: it
// doesn't) and whether Undo and Redo would take what they would have
async function comparing({ home, page, board }, kept = CHECK) {
  const d = new Driver({ home, page }), list = [];
  // (a board takes a snapshot of its own five seconds after it opens: before the first comparison, or it falls in one of them)
  await home.settled({ looks: 6 });
  await home.conn.ask({ type: 'functions_board/set_checks', label: home.labelOf.Garage, checks: [kept] });
  return { list, async compare(to) {
    const before = await home.picture(), steps = JSON.stringify(await board.steps());
    await d.openEdit(DAWN); await d.setTime(to);
    // (0.39.0b15: ... and so is what the step before it left to be told: how the checks came out is told once more a second or two after a
    // delete, by the page's clock. Compare tells none of it, and it fell inside one, one time in 1,100)
    await home.settled({ looks: 6 });
    const from = home.calls.length;
    let res = null;
    if (await d.canCompare()) { await d.compare(); res = await d.result(); await d.cancel(); }
    const asked = wrote(home.calls.slice(from));
    // (the edit is taken back before Edit is closed: left as a draft, closing says so in a message that stays nine seconds
    // over the bottom of the board, and the next step's box may be under it)
    await d.setTime(SAVED);
    await d.closeEdit(); await home.settled();
    const now = await home.picture();
    list.push({ to, answer: res && res.overall, asked, home: same(now, before) ? null : diff(before, now), undo: JSON.stringify(await board.steps()) === steps });
    return list.at(-1);
  } };
}
module.exports = { DAWN, DONE, HOME, CHECK, comparing };
