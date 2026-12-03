// The builders (0.11.3): the notification builder's script, made from a spec, and run in the sandbox engine.
// Run: node --test tests/builder.test.js. Templates go to a stand-in that knows the forms the builder writes;
// tests/e2e/builder.test.js has Home Assistant itself take the script and render them.

const lib = require('./lib/board-lib');
const { cleanNotify, notifyScript, nbSame, nbDesc, notifyTargets, slugify, cleanLayout, Sandbox, localAt, T, generateAutoRecipe, cleanAutoRecipe, autoSame, autoSameV015, leftOpenStates } = lib;
const { check } = require('./lib/check');

const TZ = 'America/New_York';
const at = (hhmm) => localAt(Date.parse('2026-11-17T12:00:00Z'), hhmm.split(':').map(Number), TZ);
const S = (state, attributes) => ({ state, attributes: attributes || {}, last_changed: '2026-11-17T10:00:00Z', last_updated: '2026-11-17T10:00:00Z' });
const MIN = 60000;

// the template forms the builder writes, read from the run's variables and the sandbox's clock
function stub(sb) {
  const hm = () => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(sb.now));
  return async (t, v) => {
    v = v || {};
    let m;
    if ((m = /^\{\{ 'fb_' ~ context\.id \}\}$/.exec(t))) return v.context ? { ok: true, value: 'fb_' + v.context.id } : { ok: false, err: "'context' is undefined" };
    if ((m = /^\{\{ fb_id \}\}(_\d)?$/.exec(t))) return { ok: true, value: v.fb_id + (m[1] || '') };
    if ((m = /^\{\{ wait\.trigger is not none and wait\.trigger\.id == '(b\d)' \}\}$/.exec(t))) return { ok: true, value: !!(v.wait && v.wait.trigger && v.wait.trigger.id === m[1]) };
    if ((m = /^\{\{ now\(\) >= today_at\('(\d\d:\d\d)'\) or now\(\) < today_at\('(\d\d:\d\d)'\) \}\}$/.exec(t))) return { ok: true, value: hm() >= m[1] || hm() < m[2] };
    if ((m = /^\{\{ today_at\('(\d\d:\d\d)'\) <= now\(\) < today_at\('(\d\d:\d\d)'\) \}\}$/.exec(t))) return { ok: true, value: m[1] <= hm() && hm() < m[2] };
    if (t === '{{ not fb_quiet }}') return { ok: true, value: !v.fb_quiet };
    if ((m = /^\{\{ '([^']*)' if fb_quiet else '([^']*)' \}\}$/.exec(t))) return { ok: true, value: v.fb_quiet ? m[1] : m[2] };
    // the motion light's (0.16.2): which lights are off, the run's own time, every sensor clear, a light still its own
    const on = (e) => ((sb.get(e) || {}).state) === 'on', E = "'([a-z_]+\\.[a-z0-9_]+)'";
    if (/^\{\{ \[\] (\+ \(\['[^']+'\] if is_state\('[^']+', 'off'\) else \[\]\) ?)+\}\}$/.test(t)) return { ok: true, value: [...t.matchAll(/is_state\('([^']+)', 'off'\)/g)].map((x) => x[1]).filter((e) => ((sb.get(e) || {}).state) === 'off') };
    if (t === '{{ fb_mine | count > 0 }}') return { ok: true, value: (v.fb_mine || []).length > 0 };
    if ((m = new RegExp('^\\{\\{ ' + E + ' in fb_mine \\}\\}$').exec(t))) return { ok: true, value: (v.fb_mine || []).includes(m[1]) };
    if ((m = /^\{\{ as_timestamp\(now\(\)\) \+ (\d+) \}\}$/.exec(t))) return { ok: true, value: sb.now / 1000 + +m[1] };
    if ((m = /^\{\{ not \((.*)\) \}\}$/.exec(t))) return { ok: true, value: ![...m[1].matchAll(/is_state\('([^']+)', 'on'\)/g)].some((x) => on(x[1])) };
    if (t === '{{ wait.trigger is none }}') return { ok: true, value: !(v.wait && v.wait.trigger) };
    if ((m = new RegExp('^\\{\\{ ' + E + ' in fb_mine and is_state\\(\'\\1\', \'on\'\\) and as_timestamp\\(states\\[\'\\1\'\\]\\.last_changed\\) <= fb_at \\}\\}$').exec(t)))
      return { ok: true, value: (v.fb_mine || []).includes(m[1]) && on(m[1]) && Date.parse(sb.get(m[1]).last_changed) / 1000 <= v.fb_at };
    return { ok: false, err: 'unknown to the stub: ' + t };
  };
}
function make(states, cfg, now) {
  let sb;
  sb = new Sandbox({
    states, items: [{ id: 'script.n', cfg }], now: now || at('20:00'), tz: TZ,
    tpl: (t, v) => stub(sb)(t, v), ask: async () => true, name: (id) => id, condText: (c) => c.condition || 'condition',
  });
  return sb;
}
const calls = (sb) => sb.log.filter((e) => e.kind === 'call');
const errs = (sb) => sb.log.filter((e) => e.kind === 'run' && e.outcome === 'error');

const IOS = { svc: 'mobile_app_ann_iphone', os: 'ios', name: 'Ann iPhone' };
const PIX = { svc: 'mobile_app_bob_pixel', os: 'android', name: 'Bob Pixel' };
const base = {
  title: 'Garage', message: 'The garage is open',
  people: [{ id: 'person.ann', phones: [IOS] }, { id: 'person.bob', away: true, phones: [PIX] }],
  buttons: [{ title: 'Close it', then: [{ action: 'cover.close_cover', target: { entity_id: 'cover.garage' } }] }, { title: 'Leave it', then: [] }],
  timeout: [{ action: 'light.turn_on', target: { entity_id: 'light.porch' } }], wait: 15,
};
const home = { 'cover.garage': S('open'), 'light.porch': S('off'), 'person.ann': S('home'), 'person.bob': S('not_home'), 'zone.home': S('1'), 'script.n': S('off') };

// ---- the spec as kept
{
  const c = cleanNotify({ title: 'x'.repeat(500), level: 'loud', tag: 'a b/c', buttons: [{ title: ' ' }, { title: 'One' }, { title: 'Two' }, { title: 'Three' }, { title: 'Four' }], wait: 99999,
    phones: [{ svc: 'mobile_app_x', os: 'ios' }, { svc: 'telegram' }], people: [{ id: 'light.x' }, { id: 'person.p', phones: [{ svc: 'mobile_app_y' }] }], speakers: ['media_player.k', 'media_player.k', 'switch.s'], tts: 'media_player.t', quiet: { from: '22:00', to: '22:00' } });
  check('0.11.3 builder: a kept spec is only what it can be (lengths, levels, a tag a word, three buttons, a phone the mobile app\'s)',
    c.title.length === 200 && c.level === 'normal' && c.tag === 'abc' && c.buttons.map((b) => b.title).join() === 'One,Two,Three' && c.wait === 1440
    && c.phones.length === 1 && c.phones[0].os === 'ios' && c.people.length === 1 && c.people[0].phones[0].os === 'android' && c.speakers.join() === 'media_player.k' && c.tts === null && c.quiet === null, c);
  const L = cleanLayout({ builders: { 'script.n': { kind: 'notify', spec: { message: 'm' } }, 'light.x': { kind: 'notify', spec: {} }, 'script.o': { kind: 'other' } } });
  check('0.11.3 builder: a layout keeps a script\'s builder, cleaned, and nothing else there', Object.keys(L.builders).join() === 'script.n' && L.builders['script.n'].spec.message === 'm' && L.builders['script.n'].spec.kind === 'notify', L.builders);
}

// ---- the script it makes
{
  const cfg = notifyScript(base, { alias: 'Garage open', description: 'Tells us' });
  const txt = JSON.stringify(cfg);
  check('0.11.3 builder: an ordinary script: its name, the description saying how it was made, parallel runs', cfg.alias === 'Garage open' && cfg.description === 'Tells us\n\n' + T('nb_mark') && cfg.mode === 'parallel' && cfg.max === 10 && Array.isArray(cfg.sequence));
  check('0.11.3 builder: each run gets button ids of its own, from its context, set by its first step (a script\'s own variables are rendered before it has one)', cfg.sequence[0].variables.fb_id === "{{ 'fb_' ~ context.id }}" && !cfg.variables && txt.includes('"action":"{{ fb_id }}_1"') && txt.includes('"action":"{{ fb_id }}_2"'));
  const ann = cfg.sequence[1], bob = cfg.sequence[2];
  check('0.11.3 builder: a person\'s phone is sent to; with buttons and a tag of the run\'s own', ann.action === 'notify.mobile_app_ann_iphone' && ann.data.title === 'Garage' && ann.data.data.tag === '{{ fb_id }}' && ann.data.data.actions.length === 2 && !ann.data.data.push, ann);
  check('0.11.3 builder: only when away: the phone is sent to only when the person isn\'t home', !!bob.if && bob.if[0].condition === 'not' && bob.if[0].conditions[0].entity_id === 'person.bob' && bob.then[0].action === 'notify.mobile_app_bob_pixel', bob);
  const w = cfg.sequence.find((a) => a.wait_for_trigger);
  check('0.11.3 builder: it waits for a button, the minutes asked, and goes on when nobody answers', !!w && w.timeout.minutes === 15 && w.continue_on_timeout === true && w.wait_for_trigger[0].event_type === 'mobile_app_notification_action' && w.wait_for_trigger[1].id === 'b2', w);
  const clears = cfg.sequence.filter((a) => a.data && a.data.message === 'clear_notification');
  check('0.11.3 builder: then clears it on every phone', clears.length === 2 && clears.every((a) => a.data.data.tag === '{{ fb_id }}'));
  const ch = cfg.sequence[cfg.sequence.length - 1];
  check('0.11.3 builder: and does what the button pressed does, or what\'s done when nobody answers', ch.choose.length === 2 && ch.choose[0].sequence[0].action === 'cover.close_cover' && ch.default[0].action === 'light.turn_on', ch);
  check('0.11.3 builder: the same spec makes the same script, every time', JSON.stringify(notifyScript(base, { alias: 'Garage open', description: 'Tells us' })) === txt);

  const crit = notifyScript(Object.assign({}, base, { level: 'critical', quiet: { from: '22:00', to: '07:00' }, buttons: [] }), {});
  const sendTo = (c, svc) => { for (const a of c.sequence) { if (a.action === 'notify.' + svc) return a; const t = a.then && a.then.find((x) => x.action === 'notify.' + svc); if (t) return t; } return { data: { data: {} } }; };
  const ci = sendTo(crit, 'mobile_app_ann_iphone').data.data, ca = sendTo(crit, 'mobile_app_bob_pixel').data.data;
  check('0.11.3 builder: critical on iOS: the critical level and sound (quiet hours don\'t hold it back)', (ci.push || {})['interruption-level'] === 'critical' && ((ci.push || {}).sound || {}).critical === 1 && !crit.variables, ci);
  check('0.11.3 builder: critical on Android: high priority, at once, on the alarm stream', ca.priority === 'high' && ca.ttl === 0 && ca.channel === 'alarm_stream', ca);
  check('0.11.3 builder: no buttons, no wait and no ids', !JSON.stringify(crit).includes('wait_for_trigger') && !JSON.stringify(crit).includes('fb_id'));

  const quiet = notifyScript(Object.assign({}, base, { level: 'time', quiet: { from: '22:00', to: '07:00' }, speakers: ['media_player.kitchen'], tts: 'tts.cloud' }), {});
  const qi = sendTo(quiet, 'mobile_app_ann_iphone').data.data, qa = sendTo(quiet, 'mobile_app_bob_pixel').data.data, say = quiet.sequence.find((a) => a.if && a.then[0].action === 'tts.speak');
  check('0.11.3 builder: quiet hours over midnight', quiet.variables.fb_quiet === "{{ now() >= today_at('22:00') or now() < today_at('07:00') }}");
  check('0.11.3 builder: time-sensitive on iOS, passive in quiet hours', (qi.push || {})['interruption-level'] === "{{ 'passive' if fb_quiet else 'time-sensitive' }}", qi);
  check('0.11.3 builder: on Android a quiet channel of low importance in quiet hours', qa.channel === "{{ 'Quiet' if fb_quiet else 'General' }}" && qa.importance === "{{ 'low' if fb_quiet else 'default' }}" && qa.priority === 'high', qa);
  check('0.11.3 builder: spoken when someone\'s home and it isn\'t quiet hours', !!say && say.if.length === 2 && say.if[0].entity_id === 'zone.home' && say.then[0].target.entity_id === 'tts.cloud' && say.then[0].data.media_player_entity_id === 'media_player.kitchen' && say.then[0].data.message === 'The garage is open', say);
  const day = notifyScript(Object.assign({}, base, { quiet: { from: '09:00', to: '17:00' } }), {});
  check('0.11.3 builder: quiet hours within a day', day.variables.fb_quiet === "{{ today_at('09:00') <= now() < today_at('17:00') }}");

  const both = notifyScript({ message: 'm', phones: [IOS], people: [{ id: 'person.ann', away: true, phones: [IOS] }] }, {});
  check('0.11.3 builder: a phone picked itself and a person\'s is sent to once', both.sequence.length === 1 && both.sequence[0].action === 'notify.mobile_app_ann_iphone', both.sequence);
}

// ---- the same, or edited by hand past what the builder understands
{
  const cfg = notifyScript(base, { alias: 'A', description: 'D' });
  const reordered = Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(cfg))).reverse());
  check('0.11.3 builder: the script is still the builder\'s with another name, icon or description, or its keys in another order',
    nbSame(Object.assign({}, cfg, { alias: 'B', icon: 'mdi:x', description: 'other' }), base) && nbSame(reordered, base) && Object.keys(reordered)[0] === 'sequence');
  const edited = JSON.parse(JSON.stringify(cfg)); edited.sequence.push({ delay: 5 });
  const tweaked = JSON.parse(JSON.stringify(cfg)); tweaked.sequence[1].data.message = 'changed';
  check('0.11.3 builder: edited by hand, it isn\'t (it opens in Home Assistant\'s editor)', !nbSame(edited, base) && !nbSame(tweaked, base) && !nbSame(null, base));
  check('0.11.3 builder: the person\'s description, without the line saying how it was made', nbDesc(cfg.description) === 'D' && nbDesc(T('nb_mark')) === '');
}

// ---- who and what it can go to
{
  const t = notifyTargets({
    states: { 'person.ann': S('home', { friendly_name: 'Ann', device_trackers: ['device_tracker.ann_iphone'] }), 'person.cy': S('home', { friendly_name: 'Cy' }), 'media_player.kitchen': S('idle', { friendly_name: 'Kitchen' }), 'tts.cloud': S('unknown', { friendly_name: 'Cloud' }), 'light.x': S('on') },
    entities: [{ entity_id: 'device_tracker.ann_iphone', device_id: 'd1' }],
    devices: [{ id: 'd1', name: 'Ann’s iPhone', manufacturer: 'Apple', identifiers: [['mobile_app', 'x']] }, { id: 'd2', name: 'Bob Pixel', manufacturer: 'Google', identifiers: [['mobile_app', 'y']] }, { id: 'd3', name: 'Lamp', identifiers: [['hue', 'z']] }],
    services: { mobile_app_ann_s_iphone: {}, mobile_app_bob_pixel: {}, mobile_app_old_tablet: {}, send_message: {} },
  });
  check('0.11.3 builder: the phones are the mobile app\'s, by the action it names after each, iOS when Apple made it', t.phones.map((p) => p.svc + '/' + p.os).join() === 'mobile_app_ann_s_iphone/ios,mobile_app_bob_pixel/android,mobile_app_old_tablet/android', t.phones);
  check('0.11.3 builder: a person with the phones they carry', t.people.length === 2 && t.people[0].id === 'person.ann' && t.people[0].phones.length === 1 && t.people[0].phones[0].svc === 'mobile_app_ann_s_iphone' && t.people[1].phones.length === 0, t.people);
  check('0.11.3 builder: speakers and TTS engines', t.speakers.length === 1 && t.speakers[0].name === 'Kitchen' && t.tts.length === 1 && t.tts[0].id === 'tts.cloud');
  check('0.11.3 builder: names slugified as Home Assistant does', slugify('Ann’s iPhone') === 'ann_s_iphone' && slugify('Café 12') === 'cafe_12');
  // 0.13.2 renamed iPhone matched by name_by_user or entity slug keeps os: 'ios'
  const renamed = notifyTargets({
    states: { 'person.sam': S('home', { friendly_name: 'Sam', device_trackers: ['device_tracker.sam_old_phone'] }) },
    entities: [{ entity_id: 'device_tracker.sam_old_phone', device_id: 'd_ios' }],
    devices: [
      { id: 'd_ios', name: 'Sam iPhone 16', name_by_user: 'Sam Work', manufacturer: 'Apple', identifiers: [['mobile_app', 'ios1']] },
      { id: 'd_ios2', name: 'Renamed Phone', name_by_user: 'Pat iPhone', manufacturer: 'Apple', identifiers: [['mobile_app', 'ios2']] },
    ],
    services: { mobile_app_sam_old_phone: {}, mobile_app_pat_iphone: {} },
  });
  check('0.13.2 builder: renamed iPhones matched by entity slug or name_by_user stay iOS',
    renamed.phones.every((p) => p.os === 'ios') && renamed.phones.length === 2
    && renamed.people[0].phones.length === 1 && renamed.people[0].phones[0].os === 'ios', renamed);
}

// ---- run in the sandbox: sent, a button pressed, nobody answering
(async () => {
  {
    // as in Home Assistant: a script's own variables are rendered before the run has a context; its actions have one
    const seen = [];
    let sb;
    sb = new Sandbox({ states: { 'script.p': S('off') }, items: [{ id: 'script.p', cfg: { variables: { a: '{{ probe }}' }, sequence: [{ variables: { b: '{{ probe }}' } }] } }], now: at('20:00'), tz: TZ,
      tpl: async (t, v) => { seen.push(!!(v && v.context && v.context.id)); return { ok: true, value: 1 }; }, ask: async () => true, name: (id) => id, condText: () => '' });
    await sb.start(); await sb.userRun('script.p', true);
    check('0.11.3 sandbox: a script\'s own variables don\'t see the run\'s context; its actions do', seen.join() === 'false,true', seen);
  }
  const cfg = notifyScript(base, { alias: 'Garage open' });
  {
    const sb = make(home, cfg);
    await sb.start();
    await sb.userRun('script.n', true);
    const sent = calls(sb).filter((c) => c.svc.startsWith('notify.') && c.data && c.data.message !== 'clear_notification');
    check('0.11.3 builder sandbox: sent to Ann; not to Bob, away (only when away? he is away, so he gets it)', sent.map((c) => c.svc).sort().join() === 'notify.mobile_app_ann_iphone,notify.mobile_app_bob_pixel' && !errs(sb).length, { sent: sent.map((c) => c.svc), errs: errs(sb) });
    const ids = sent.length ? sent[0].data.data.actions.map((x) => x.action) : [];
    check('0.11.3 builder sandbox: the buttons have the run\'s own ids, rendered', /^fb_SBX0+\d+_1$/.test(ids[0]) && ids[1] === ids[0].replace(/_1$/, '_2'), ids);
    await sb.userEvent('mobile_app_notification_action', { action: ids[0] || 'none' });
    check('0.11.3 builder sandbox: pressing Close it closes the garage and clears the notification', sb.get('cover.garage').state === 'closed' && calls(sb).filter((c) => c.data && c.data.message === 'clear_notification').length === 2 && sb.get('light.porch').state === 'off');
  }
  {
    const sb = make(home, cfg);
    await sb.start();
    await sb.userRun('script.n', true);
    await sb.userEvent('mobile_app_notification_action', { action: 'fb_somebody_else_1' });
    check('0.11.3 builder sandbox: another run\'s button doesn\'t answer this one', sb.get('cover.garage').state === 'open' && !calls(sb).some((c) => c.data && c.data.message === 'clear_notification'));
    await sb.advance(15 * MIN);
    check('0.11.3 builder sandbox: nobody answers in 15 minutes: what\'s done then is done', sb.get('light.porch').state === 'on' && sb.get('cover.garage').state === 'open' && !errs(sb).length, errs(sb));
  }
  {
    const sb = make(Object.assign({}, home, { 'person.bob': S('home') }), cfg);
    await sb.start();
    await sb.userRun('script.n', true);
    check('0.11.3 builder sandbox: Bob home: only Ann\'s phone', calls(sb).filter((c) => c.svc.startsWith('notify.')).map((c) => c.svc).join() === 'notify.mobile_app_ann_iphone');
  }
  {
    const q = notifyScript(Object.assign({}, base, { buttons: [], level: 'time', quiet: { from: '22:00', to: '07:00' }, speakers: ['media_player.kitchen'], tts: 'tts.cloud' }), {});
    const night = make(home, q, at('23:30')), day = make(home, q, at('20:00'));
    for (const sb of [night, day]) { await sb.start(); await sb.userRun('script.n', true); }
    const lvl = (sb) => calls(sb).find((c) => c.svc === 'notify.mobile_app_ann_iphone').data.data.push['interruption-level'];
    check('0.11.3 builder sandbox: in quiet hours passive and not spoken; at eight in the evening time-sensitive and spoken',
      lvl(night) === 'passive' && !calls(night).some((c) => c.svc === 'tts.speak') && lvl(day) === 'time-sensitive' && calls(day).some((c) => c.svc === 'tts.speak'), { n: calls(night).map((c) => c.svc), d: calls(day).map((c) => c.svc), e: errs(night).concat(errs(day)) });
  }

  // ---- 0.16.2 the automation recipes, run: what they do, not only what they look like ----
  const S0 = (state, attrs) => ({ state, attributes: attrs || {}, last_changed: new Date(0).toISOString() });
  const run = async (kind, spec, states) => {
    const cfg = generateAutoRecipe(kind, cleanAutoRecipe(kind, spec), { alias: 'r' });
    let sb;
    sb = new Sandbox({ states, items: [{ id: 'automation.r', cfg }], now: at('20:00'), tz: TZ, tpl: (t, v) => stub(sb)(t, v), ask: async () => true, name: (id) => id, condText: (c) => c.condition || 'condition' });
    await sb.start();
    return sb;
  };
  const svcs = (sb) => calls(sb).map((c) => c.svc);
  {
    const lo = (repeat) => ({ entity: 'cover.garage', state: 'open', minutes: 10, repeat, then: [{ action: 'script.alert' }], cleared: [{ action: 'script.all_clear' }] });
    for (const repeat of [0, 15]) {
      const sb = await run('auto_left_open', lo(repeat), { 'cover.garage': S0('closed') });
      await sb.userSet('cover.garage', 'open');
      await sb.advance(31 * 60000);
      const before = svcs(sb).slice();
      await sb.userSet('cover.garage', 'closed');
      const want = repeat ? ['script.alert', 'script.alert'] : ['script.alert'];
      check(`0.16.2 left open (repeat ${repeat}): alerts after 10 min${repeat ? ' and again every 15' : ''}, and "once it's closed" runs the moment it closes`,
        JSON.stringify(before) === JSON.stringify(want) && JSON.stringify(svcs(sb)) === JSON.stringify(want.concat(['script.all_clear'])), svcs(sb));
    }
    // closed while the alert's own action is still running: "once it's closed" still runs
    const sb = await run('auto_left_open', Object.assign(lo(0), { then: [{ action: 'script.alert' }, { delay: { seconds: 30 } }] }), { 'cover.garage': S0('closed') });
    await sb.userSet('cover.garage', 'open');
    await sb.advance(10 * 60000 + 5000);
    await sb.userSet('cover.garage', 'closed');
    await sb.advance(60000);
    check('0.16.2 left open: closed while the alert was still running, "once it\'s closed" runs anyway', JSON.stringify(svcs(sb)) === '["script.alert","script.all_clear"]', svcs(sb));
    const lock = leftOpenStates('lock.front', S0('locked')), door = leftOpenStates('binary_sensor.d', S0('off', { device_class: 'door' })), light = leftOpenStates('light.a', S0('off'));
    check('0.16.2 left open offers the states that mean "left" for each kind: a lock unlocked, a door sensor on (open), a light on', lock[0][0] === 'unlocked' && door[0][0] === 'on' && door[0][1] === 'open' && light[0][0] === 'on', [lock, door, light]);
  }
  {
    const ml = { sensors: ['binary_sensor.m1', 'binary_sensor.m2'], lights: ['light.hall'], timeout: 5 };
    const sb = await run('auto_motion_light', ml, { 'binary_sensor.m1': S0('off'), 'binary_sensor.m2': S0('off'), 'light.hall': S0('off') });
    await sb.userSet('binary_sensor.m1', 'on');
    await sb.userSet('binary_sensor.m2', 'on');
    await sb.userSet('binary_sensor.m1', 'off');
    await sb.advance(6 * 60000);
    const mid = (sb.get('light.hall') || {}).state;
    await sb.userSet('binary_sensor.m2', 'off');
    await sb.advance(6 * 60000);
    check('0.16.2 motion light with two sensors: on while either sees someone, off once both have been clear for the time', mid === 'on' && (sb.get('light.hall') || {}).state === 'off', [mid, svcs(sb)]);
  }
  {
    // 0.16.2 it turns off only what it turned on: a light a person had on, or turned on again by hand, stays on
    const ml = { sensors: ['binary_sensor.m1'], lights: ['light.hall', 'light.lamp'], timeout: 5 };
    const st = (sb, e) => (sb.get(e) || {}).state;
    let sb = await run('auto_motion_light', ml, { 'binary_sensor.m1': S0('off'), 'light.hall': S0('off'), 'light.lamp': S0('on') });
    await sb.userSet('binary_sensor.m1', 'on');
    await sb.userSet('binary_sensor.m1', 'off');
    await sb.advance(6 * 60000);
    check('0.16.2 motion light: a light that was already on is left on; the one it turned on goes off', st(sb, 'light.lamp') === 'on' && st(sb, 'light.hall') === 'off'
      && JSON.stringify(calls(sb).map((c) => [c.svc, c.ents])) === '[["light.turn_on",["light.hall"]],["light.turn_off",["light.hall"]]]', calls(sb));
    sb = await run('auto_motion_light', ml, { 'binary_sensor.m1': S0('off'), 'light.hall': S0('off'), 'light.lamp': S0('off') });
    await sb.userSet('binary_sensor.m1', 'on');
    await sb.advance(60000);
    await sb.userSet('light.lamp', 'off');
    await sb.userSet('light.lamp', 'on');
    await sb.userSet('binary_sensor.m1', 'off');
    await sb.advance(6 * 60000);
    check('0.16.2 motion light: a light turned off and on again by hand while it waited is the person\'s, and stays on', st(sb, 'light.lamp') === 'on' && st(sb, 'light.hall') === 'off', calls(sb));
    sb = await run('auto_motion_light', ml, { 'binary_sensor.m1': S0('off'), 'light.hall': S0('on'), 'light.lamp': S0('on') });
    await sb.userSet('binary_sensor.m1', 'on');
    await sb.userSet('binary_sensor.m1', 'off');
    await sb.advance(6 * 60000);
    check('0.16.2 motion light: with every light already on it does nothing at all', !calls(sb).length && st(sb, 'light.hall') === 'on', calls(sb));
    sb = await run('auto_motion_light', ml, { 'binary_sensor.m1': S0('off'), 'light.hall': S0('off'), 'light.lamp': S0('off') });
    await sb.userSet('binary_sensor.m1', 'on');
    await sb.userSet('binary_sensor.m1', 'off');
    await sb.advance(4 * 60000);
    await sb.userSet('binary_sensor.m1', 'on');
    await sb.userSet('binary_sensor.m1', 'off');
    await sb.advance(4 * 60000);
    const mid = st(sb, 'light.hall');
    await sb.advance(2 * 60000);
    check('0.16.2 motion light: motion again while it waits starts the time over (one run, not a second one)', mid === 'on' && st(sb, 'light.hall') === 'off' && st(sb, 'light.lamp') === 'off'
      && calls(sb).filter((c) => c.svc === 'light.turn_on').length === 2, calls(sb));
    // what 0.15 to 0.16.1 made is still the recipe's (Edit reopens it there and saving writes this one)
    const spec = cleanAutoRecipe('auto_motion_light', ml);
    const old = { mode: 'restart', triggers: [{ trigger: 'state', entity_id: 'binary_sensor.m1', to: 'on', id: 'motion' }, { trigger: 'state', entity_id: 'binary_sensor.m1', to: 'off', for: { minutes: 5 }, id: 'clear' }],
      conditions: [], actions: [{ choose: [{ conditions: [{ condition: 'trigger', id: 'motion' }], sequence: [{ action: 'light.turn_on', target: { entity_id: ['light.hall', 'light.lamp'] } }] },
        { conditions: [{ condition: 'trigger', id: 'clear' }], sequence: [{ action: 'light.turn_off', target: { entity_id: ['light.hall', 'light.lamp'] } }] }] }] };
    const nu = generateAutoRecipe('auto_motion_light', spec, {});
    check('0.16.2 a motion light 0.16.1 made is recognised (to reopen and fix), and the new one is the recipe\'s own',
      autoSameV015(old, 'auto_motion_light', spec) && !autoSame(old, 'auto_motion_light', spec) && autoSame(nu, 'auto_motion_light', spec) && !autoSameV015(nu, 'auto_motion_light', spec));
  }
  {
    // what 0.15 made is still recognised as the recipe's, so Edit reopens it there and saving writes the fixed version
    const spec = cleanAutoRecipe('auto_left_open', { entity: 'cover.g', state: 'open', minutes: 10, repeat: 15, then: [{ action: 'script.a' }], cleared: [{ action: 'script.b' }] });
    const old = { mode: 'restart', triggers: [{ trigger: 'state', entity_id: 'cover.g', to: 'open', for: { minutes: 10 } }], conditions: [],
      actions: [{ repeat: { while: [{ condition: 'state', entity_id: 'cover.g', state: 'open' }], sequence: [{ action: 'script.a' }, { delay: { minutes: 15 } }] } },
        { wait_for_trigger: [{ trigger: 'state', entity_id: 'cover.g', from: 'open' }] }, { action: 'script.b' }] };
    const nu = generateAutoRecipe('auto_left_open', spec, {});
    check('0.16.2 a left-open alert 0.15 made is recognised (to reopen and fix), and the new one is the recipe\'s own',
      autoSameV015(old, 'auto_left_open', spec) && !autoSame(old, 'auto_left_open', spec) && autoSame(nu, 'auto_left_open', spec) && !autoSameV015(nu, 'auto_left_open', spec));
  }
  {
    // 0.20.0 mixed light.* + switch.* motion light preserves brightness_pct on lights while legacy mixed shape still reopens
    const spec = cleanAutoRecipe('auto_motion_light', { sensors: ['binary_sensor.m1'], lights: ['light.hall', 'switch.fan'], brightness: 60, timeout: 5 });
    const cfg = generateAutoRecipe('auto_motion_light', spec, { alias: 'Hall' });
    const acts = cfg.actions.filter((a) => a && Array.isArray(a.then)).map((a) => a.then[0]);
    const lightOn = acts.find((a) => a.target && a.target.entity_id === 'light.hall' && a.action.endsWith('turn_on'));
    const switchOn = acts.find((a) => a.target && a.target.entity_id === 'switch.fan' && a.action.endsWith('turn_on'));
    const lightOff = acts.find((a) => a.target && a.target.entity_id === 'light.hall' && a.action.endsWith('turn_off'));
    const switchOff = acts.find((a) => a.target && a.target.entity_id === 'switch.fan' && a.action.endsWith('turn_off'));
    const legacy = JSON.parse(JSON.stringify(cfg));
    legacy.actions = legacy.actions.map((a) => {
      if (!a || !Array.isArray(a.then) || !a.then[0]) return a;
      if (a.then[0].action === 'light.turn_on') return Object.assign({}, a, { then: [{ action: 'homeassistant.turn_on', target: a.then[0].target }] });
      if (a.then[0].action === 'light.turn_off') return Object.assign({}, a, { then: [{ action: 'homeassistant.turn_off', target: a.then[0].target }] });
      return a;
    });
    check('0.20.0 mixed motion light preserves light.turn_on + brightness_pct on light.* and homeassistant.turn_on on switch.*, and legacy shape still reopens',
      lightOn && lightOn.action === 'light.turn_on' && lightOn.data && lightOn.data.brightness_pct === 60
      && switchOn && switchOn.action === 'homeassistant.turn_on' && !switchOn.data
      && lightOff && lightOff.action === 'light.turn_off'
      && switchOff && switchOff.action === 'homeassistant.turn_off'
      && autoSame(cfg, 'auto_motion_light', spec) && autoSameV015(legacy, 'auto_motion_light', spec),
      { lightOn, switchOn, lightOff, switchOff });
  }
})();
