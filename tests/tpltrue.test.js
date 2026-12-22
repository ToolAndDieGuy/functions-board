// Templates not true in a while (0.37.0, lib/tpltrue.js): the windows, what counts as watched, the two dismissals.
const { notTrue, notTrueLevel, unwatched, templateTriggers, lastOnFrom, tplSig, TRUE_WEEK, TRUE_MONTH } = require('./lib/board-lib');
const { check } = require('./lib/check');

const DAY = 86400000, NOW = 1000 * DAY;
const it = (o) => Object.assign({ key: 'sensor|binary_sensor.x', created: NOW - 400 * DAY, first: NOW - 400 * DAY, last: null, recorded: true, sig: 's1' }, o);

check('the windows are a week and a month', TRUE_WEEK === 7 * DAY && TRUE_MONTH === 30 * DAY);
{
  check('not true in eight days, there all along: a week', notTrueLevel(it({ last: NOW - 8 * DAY }), NOW) === 'week');
  check('true six days ago: nothing', notTrueLevel(it({ last: NOW - 6 * DAY }), NOW) === null);
  check('not true in forty days, watched for longer: a month', notTrueLevel(it({ last: NOW - 40 * DAY }), NOW) === 'month');
  check('never true, watched for over a month: a month', notTrueLevel(it({ last: null }), NOW) === 'month');
  check('made three days ago: nothing yet, however quiet', notTrueLevel(it({ created: NOW - 3 * DAY, first: NOW - 3 * DAY }), NOW) === null);
  check('made twenty days ago and never true: a week, not a month (it hasn\'t existed for one)', notTrueLevel(it({ created: NOW - 20 * DAY, first: NOW - 20 * DAY }), NOW) === 'week');
  // the month counts from when the integration began to watch it; the week works from the recorder on day one
  check('old, but watched for two days: a week from the recorder\'s history', notTrueLevel(it({ first: NOW - 2 * DAY, last: null, recorded: true }), NOW) === 'week');
  check('... and not a month: nothing kept watch that long', notTrueLevel(it({ first: NOW - 2 * DAY, last: null }), NOW) !== 'month');
  check('old, watched for two days, and the recorder has nothing on it: nothing can be said yet', notTrueLevel(it({ first: NOW - 2 * DAY, recorded: false }), NOW) === null);
  check('... until it has been watched for a week', notTrueLevel(it({ first: NOW - 8 * DAY, recorded: false }), NOW) === 'week');
  check('with no registry entry, it counts from when it was first seen', notTrueLevel(it({ created: null, first: NOW - 9 * DAY }), NOW) === 'week' && notTrueLevel(it({ created: null, first: NOW - 2 * DAY }), NOW) === null);
  check('never seen and not in the registry: nothing', notTrueLevel(it({ created: null, first: null }), NOW) === null);
}
{
  const a = it({ key: 'sensor|binary_sensor.a', last: NOW - 8 * DAY }), b = it({ key: 'trigger|automation.b', last: null }), c = it({ key: 'sensor|binary_sensor.c', last: NOW - DAY });
  const r = notTrue([a, b, c], {}, NOW);
  check('what hasn\'t been true is listed with how long, the month ones first; what has been isn\'t', r.list.map((x) => x.key + ':' + x.level).join() === 'trigger|automation.b:month,sensor|binary_sensor.a:week' && r.dismissed.length === 0, r.list);
  // dismissed at a week: quiet until a month
  const w = notTrue([a, b], { 'sensor|binary_sensor.a': { level: 'week', sig: 's1' } }, NOW);
  check('dismissed at a week, it is quiet, and says until a month', w.list.length === 1 && w.dismissed.length === 1 && w.dismissed[0].key === a.key && w.dismissed[0].until === 'month', w);
  const later = notTrue([it({ key: a.key, last: NOW - 31 * DAY })], { [a.key]: { level: 'week', sig: 's1' } }, NOW);
  check('... and at a month it is asked again', later.list.length === 1 && later.list[0].level === 'month' && later.dismissed.length === 0, later);
  // dismissed at a month: quiet until the template is edited
  const m = notTrue([b], { [b.key]: { level: 'month', sig: 's1' } }, NOW);
  check('dismissed at a month, it is quiet until its template is edited', m.list.length === 0 && m.dismissed[0].until === 'edited', m);
  const edited = notTrue([Object.assign({}, b, { sig: 's2' })], { [b.key]: { level: 'month', sig: 's1' } }, NOW);
  check('... its template edited, it is listed again', edited.list.length === 1 && edited.dismissed.length === 0, edited);
  check('a month\'s dismissal covers the week too', notTrue([a], { [a.key]: { level: 'month', sig: 's1' } }, NOW).list.length === 0);
  check('a dismissal for something true again shows nothing, dismissed or not', (() => { const x = notTrue([c], { [c.key]: { level: 'month', sig: 's1' } }, NOW); return x.list.length === 0 && x.dismissed.length === 0; })());
}
{
  const t = (o) => Object.assign({ trigger: 'template', value_template: '{{ a }}' }, o);
  check('an automation\'s template triggers, and that it has no other kind', JSON.stringify(templateTriggers({ triggers: [t(), t({ value_template: '{{ b }}' })] })) === JSON.stringify({ templates: ['{{ a }}', '{{ b }}'], only: true }));
  check('with another kind of trigger too, it isn\'t only templates', templateTriggers({ triggers: [t(), { trigger: 'state', entity_id: 'light.x' }] }).only === false && templateTriggers({ triggers: [t(), { trigger: 'state' }] }).templates.length === 1);
  check('the older spellings: trigger for the list, platform for the kind, one trigger without a list', templateTriggers({ trigger: { platform: 'template', value_template: '{{ c }}' } }).templates.join() === '{{ c }}');
  check('a trigger switched off isn\'t counted', templateTriggers({ triggers: [t({ enabled: false }), { trigger: 'state' }] }).templates.length === 0);
  check('none: no templates, and not "only"', templateTriggers({ triggers: [{ trigger: 'state' }] }).only === false && templateTriggers(null).templates.length === 0 && templateTriggers({ use_blueprint: {} }).templates.length === 0);
}
{
  const S = NOW / 1000;
  check('last on: the moment it stopped being on', lastOnFrom([{ s: 'off', lu: S - 600 }, { s: 'on', lu: S - 500 }, { s: 'off', lu: S - 400 }], NOW) === (S - 400) * 1000);
  check('still on: now', lastOnFrom([{ s: 'off', lu: S - 600 }, { s: 'on', lu: S - 500 }], NOW) === NOW);
  check('on as the period began, off since: when it went off', lastOnFrom([{ s: 'on', lu: S - 7 * 86400 }, { s: 'off', lu: S - 300, lc: S - 301 }], NOW) === (S - 301) * 1000);
  check('never on in the period, or no rows: null', lastOnFrom([{ s: 'off', lu: S - 600 }, { s: 'unavailable', lu: S - 5 }], NOW) === null && lastOnFrom([], NOW) === null && lastOnFrom(null, NOW) === null);
}
check('a template\'s mark changes with its text, and not with the same text', tplSig('{{ a }}') === tplSig(['{{ a }}']) && tplSig('{{ a }}') !== tplSig('{{ b }}') && tplSig(['a', 'b']) !== tplSig(['ab']) && tplSig(null) === tplSig(''));

// ---- 0.37.2: what was watched, what was edited, which quiet spell a dismissal was for
{
  // (N15) gaps nobody was listening
  const g = (a, b) => [NOW - a * DAY, NOW - b * DAY];
  check('N15 unwatched: how much of a window fell in the gaps', unwatched([g(10, 8), g(40, 35)], NOW - 30 * DAY, NOW) === 2 * DAY && unwatched([], NOW - 30 * DAY, NOW) === 0);
  const x = it({ last: null, recorded: false });
  check('N15 never true and watched all month: a month', notTrueLevel(x, NOW, []) === 'month');
  check('N15 ... with Home Assistant down for 5 of the 30 days, no month (it wasn\'t watched); the last week, watched, still is one', notTrueLevel(x, NOW, [g(20, 15)]) === 'week');
  check('N15 ... a gap of a day in the month is under a tenth: a month, and the row says how much', notTrueLevel(x, NOW, [g(20, 19)]) === 'month' && notTrue([x], {}, NOW, [g(20, 19)]).list[0].unwatched === DAY);
  check('N15 ... two days unwatched in the week, and nothing from the recorder: no week', notTrueLevel(it({ first: NOW - 8 * DAY, recorded: false }), NOW, [g(3, 1)]) === null && notTrueLevel(it({ first: NOW - 8 * DAY, recorded: false }), NOW, []) === 'week');
}
{
  // (N32) the clock starts again when the template was edited, or the automation turned on again
  check('N32 edited three days ago, quiet for months: nothing yet', notTrueLevel(it({ reset: NOW - 3 * DAY }), NOW, []) === null);
  check('N32 ... edited ten days ago: a week (the recorder\'s week is of the template as it is now), not a month', notTrueLevel(it({ reset: NOW - 10 * DAY }), NOW, []) === 'week');
  check('N32 ... edited forty days ago: a month', notTrueLevel(it({ reset: NOW - 40 * DAY }), NOW, []) === 'month');
}
{
  // (N16) a dismissal stands only for the template as it was and that quiet spell
  const a = it({ key: 'sensor|binary_sensor.a', last: NOW - 9 * DAY });
  const w = (o) => notTrue([Object.assign({}, a, o)], { [a.key]: Object.assign({ level: 'week', sig: 's1', at: NOW - 2 * DAY }, o && o.d) }, NOW, []);
  check('N16 dismissed at a week, the same template and spell: it stands', w().dismissed.length === 1 && w().list.length === 0);
  check('N16 ... the template edited since: a week\'s dismissal goes too (it stood for any template)', w({ sig: 's2' }).list.length === 1 && w({ sig: 's2' }).dismissed.length === 0);
  const again = notTrue([Object.assign({}, a, { last: NOW - 9 * DAY })], { [a.key]: { level: 'month', sig: 's1', at: NOW - 20 * DAY } }, NOW, []);
  check('N16 ... true again after it was dismissed, a new quiet spell is shown again (a month\'s dismissal too)', again.list.length === 1 && again.dismissed.length === 0, again);
  const old = notTrue([Object.assign({}, a, { last: NOW - 9 * DAY })], { [a.key]: { level: 'week', sig: 's1' } }, NOW, []);
  check('N16 ... one kept before dismissals had a time stands as before', old.dismissed.length === 1);
}

// ---- 0.38.0rc20: an automation turned off and on again (a function paused and resumed) starts no clock again; the
// stretch it was off counts as unwatched for it
{
  const trig = (o) => it(Object.assign({ key: 'trigger|automation.x', last: NOW - 9 * DAY, recorded: true }, o));
  check('0.38.0rc20 off for an hour yesterday: still not true in a week (Resume restarted its clock, and it was never listed)', notTrueLevel(trig({ offs: [[NOW - DAY, NOW - DAY + 3600000]] }), NOW, []) === 'week');
  check('0.38.0rc20 ... off for three of the seven days: no claim', notTrueLevel(trig({ offs: [[NOW - 5 * DAY, NOW - 2 * DAY]] }), NOW, []) === null);
  check('0.38.0rc20 ... off now, since last night: no claim on the month either once it adds up', notTrueLevel(trig({ last: NOW - 40 * DAY, offs: [[NOW - 6 * DAY, NOW]] }), NOW, []) === null);
}

// 0.38.0rc21: a template trigger inside a group is one of the automation's triggers
{
  const { templateTriggers: tt } = require('./lib/board-lib');
  const r = tt({ triggers: [{ triggers: [{ trigger: 'template', value_template: '{{ true }}' }] }] });
  check('0.38.0rc21 a template trigger inside a group is found', r.templates.join() === '{{ true }}' && r.only === true, r);
}
