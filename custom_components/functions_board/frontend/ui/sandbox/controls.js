// part: sandbox (ui/sandbox.js, which joins its files): what the person can do: each row of the controls, its choices, and doing it.
import { errText, esc, EXACT_RE, fmtDurLong, localAt, nextLocal, P, parseHMS, parseLoose, scalar, SBX_OTHER, SBX_PRESS, sbxDoStep, sbxKnownPayloads, sbxNum, sbxPayloadFor, sbxPressAttrs, sbxPressKey, sbxTopic, sbxZwCoerce, shorten, T, toList, tzParts, WD } from '../../lib/index.js';

export const sandboxPartControls = {
    // the drawer's controls (0.11.1: everything a dropdown, with Other… to type anything else). Set: every entity or
    // attribute the automations read (triggers, waits, conditions), with the values that matter to them, then the
    // rest of the board's. A row for each other thing that starts one of them, when one does: a device's own
    // button, an event, MQTT, a webhook, a tag, a calendar, Assist, Home Assistant starting or stopping. Run, and the
    // clock: advance by, jump to a time, what's due next
    _renderSbxCtl() {
      const g = this._sbx, box = this._$.drawer.querySelector('.sbctl');
      // (rc23, found by the weekly monkey) ... nor with no function open: one closed while a step was still being done
      if (!g || !box || !this._model) return;
      const m = this._model, nm = (k) => this._boxName(k), byName = (a, b) => nm(a).localeCompare(nm(b));
      const ins = g.ins = g.eng.inputs();
      const read = [...new Set(ins.ents.map((x) => x.id))].filter((k) => g.eng.get(k)).sort(byName);
      const rest = [...m.nodes.keys()].filter((k) => !k.includes(':') && g.eng.get(k) && !read.includes(k)).sort(byName);
      const ents = read.concat(rest);
      const evs = [...m.nodes.keys()].filter((k) => k.startsWith('event:')).map((k) => k.slice(6));
      ['timer.finished', 'timer.cancelled'].forEach((x) => { if (!evs.includes(x) && ents.some((e) => e.startsWith('timer.'))) evs.push(x); });
      const runs = [...g.eng.items.keys()].sort(byName);
      const topics = new Set([...m.nodes.keys()].filter((k) => k.startsWith('mqtt:')).map((k) => k.slice(5)));
      g.eng.items.forEach((it) => { if (it.kind === 'automation') g.eng._trigs(it).forEach((t) => { if (g.eng._plat(t) === 'mqtt' && t.topic && !/[+#]/.test(t.topic)) topics.add(String(t.topic)); }); });
      const opt = (k) => `<option value="${esc(k)}">${esc(nm(k))}</option>`, o2 = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
      // (0.37.0rc3) one thing at a time: a row has a name of its own, and unless every control is asked for only the
      // one picked is shown (with the clock, which is always wanted)
      const all = this._sbxAllOn(), rows = [];
      const row = (key, label, body) => { rows.push(key); return `<div class="sbrow" data-row="${key}"><span class="sbl">${label}</span>${body}</div>`; };
      // the rows in sections under a header each (0.13.1): what you change, the events you send, runs and replays, the
      // clock, and how the sandbox behaves; a header folds its section away, remembered as your own display setting
      const sec = { change: [], events: [], run: [], time: [], setup: [] };
      const sel = (cls, aria, opts) => `<select class="${cls}" aria-label="${esc(aria)}">${opts}</select>`;
      const entOpts = (read.length && rest.length ? `<optgroup label="${esc(T('sbx_g_read'))}">${read.map(opt).join('')}</optgroup><optgroup label="${esc(T('sbx_g_rest'))}">${rest.map(opt).join('')}</optgroup>` : ents.map(opt).join(''));
      // (0.37.0rc3) a long list is found by typing: the field narrows the list under it
      g.ents = { read, rest };
      const find = ents.length > 12 ? `<input class="sbentf" type="search" placeholder="${esc(T('sbx_find'))}" aria-label="${esc(T('sbx_find'))}">` : '';
      sec.change.push(row('set', T('sbx_set'), find + sel('sbent', T('sbx_entity'), entOpts) + sel('sbattr', T('sbx_attr'), '') + this._sbxField('sbval', [], T('sbx_state')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-set">${T('sbx_set_b')}</button>`));
      // (0.37.0rc3) a number that moves: a temperature climbing, a level falling, in ten steps over a time
      const nums = ents.filter((k) => /^(sensor|input_number|number)\./.test(k) && isFinite(parseFloat(g.eng.get(k).state)));
      if (nums.length) sec.change.push(row('ramp', T('sbx_ramp'), sel('sbramp', T('sbx_entity'), nums.map(opt).join('')) + `<input class="sbrampto" inputmode="decimal" placeholder="${esc(T('sbx_ramp_to'))}" aria-label="${esc(T('sbx_ramp_to'))}">` + sel('sbrampms', T('sbx_ramp_over'), [[6e5, '10 min'], [18e5, '30 min'], [36e5, '1 h'], [108e5, '3 h'], [432e5, '12 h']].map(([v, l]) => o2(String(v), T('sbx_ramp_over_t', { t: l }))).join('')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-ramp">${T('sbx_go')}</button>`));
      // what the automations' triggers press, then (0.13.0) the devices' other triggers, each with its choices
      const used = ins.presses, more = (g.devPress || []).filter((x) => !used.some((u) => u.key === x.key)).map((x) => ({ key: x.key, label: g.eng._pressText(Object.assign({ trigger: 'device' }, x.t)) })).sort((a, b) => a.label.localeCompare(b.label));
      const pOpts = (l) => l.map((x) => o2(x.key, x.label)).join('');
      if (used.length || more.length) sec.change.push(row('press', T('sbx_press'), sel('sbpress', T('sbx_press_what'), used.length && more.length ? `<optgroup label="${esc(T('sbx_g_used'))}">${pOpts(used)}</optgroup><optgroup label="${esc(T('sbx_g_devtrig'))}">${pOpts(more)}</optgroup>` : pOpts(used.concat(more))) + '<span class="sbpressx" hidden></span>' + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-press">${T('sbx_press_b')}</button>`));
      // the values of its Z-Wave devices to report (0.13.0)
      const zwl = this._sbxZwList(), zopt = (l) => l.map((x) => o2(x.k, x.l)).join('');
      if (zwl.length) {
        const used = zwl.filter((x) => x.used), rest = zwl.filter((x) => !x.used);
        sec.change.push(row('zw', T('sbx_zw'), sel('sbzw', T('sbx_zw_what'), used.length && rest.length ? `<optgroup label="${esc(T('sbx_g_zw_used'))}">${zopt(used)}</optgroup><optgroup label="${esc(T('sbx_g_rest'))}">${zopt(rest)}</optgroup>` : zopt(zwl)) + this._sbxField('sbzwv', [], T('sbx_zw_val')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-zw">${T('sbx_zw_b')}</button>`));
      }
      sec.events.push(row('event', T('sbx_event'), this._sbxField('sbev', evs.map((x) => ({ v: x, l: x })), T('sbx_event_type')) + this._sbxField('sbevd', [], T('sbx_event_data_ph')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-fire">${T('sbx_fire')}</button>`));
      const btns = this._sbxButtons();
      g.btnSig = btns.map((x) => x.action).join('|');
      if (btns.length) sec.events.push(row('nact', T('sbx_nact'), sel('sbnact', T('sbx_nact_what'), btns.map((x) => o2(x.action, x.title === x.action ? x.title : T('sbx_nact_opt', { t: x.title, id: x.action }))).join('')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-nact" title="${esc(T('sbx_nact_t'))}">${T('sbx_nact_b')}</button>`));
      if (topics.size) sec.change.push(row('mqtt', 'MQTT', this._sbxField('sbtop', [...topics].map((x) => ({ v: x, l: x })), T('sbx_topic')) + this._sbxField('sbpay', [], T('sbx_payload')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-mqtt">${T('sbx_send')}</button>`));
      if (ins.hooks.length) sec.events.push(row('hook', T('sbx_webhook'), sel('sbhook', T('sbx_webhook'), ins.hooks.map((x) => o2(x.id, x.id)).join('')) + sel('sbhookm', T('sbx_method'), '') + this._sbxField('sbhookd', [{ v: '{}', l: T('sbx_body_empty') }], T('sbx_body_ph')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-hook">${T('sbx_call')}</button>`));
      if (ins.tags.length) sec.events.push(row('tag', T('sbx_tag'), this._sbxField('sbtag', ins.tags.map((x) => ({ v: x, l: x })), T('sbx_tag_id')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-tag">${T('sbx_scan')}</button>`));
      if (ins.cals.length) sec.events.push(row('cal', T('sbx_calendar'), sel('sbcal', T('sbx_calendar'), ins.cals.map((x) => opt(x.id)).join('')) + sel('sbcalev', T('sbx_cal_what'), o2('start', T('sbx_cal_start')) + o2('end', T('sbx_cal_end'))) + this._sbxField('sbcals', [{ v: T('sbx_cal_summary'), l: T('sbx_cal_summary') }], T('sbx_cal_title')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-cal">${T('sbx_go')}</button>`));
      if (ins.says.length) sec.events.push(row('say', T('sbx_say'), this._sbxField('sbsay', ins.says.map((x) => ({ v: x.v, l: T('sbx_say_as', { s: x.v, name: x.name }) })), T('sbx_sentence')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-say">${T('sbx_say_b')}</button>`));
      if (ins.ha.length) sec.events.push(row('ha', T('sbx_ha'), sel('sbha', T('sbx_ha'), ins.ha.map((x) => o2(x, x === 'shutdown' ? T('sbx_ha_stops') : T('sbx_ha_starts'))).join('')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-ha">${T('sbx_go')}</button>`));
      sec.run.push(row('run', T('sbx_run'), sel('sbrun', T('sbx_run_what'), runs.map(opt).join('')) + `<select class="sbtrig" aria-label="${T('sbx_as_if')}"></select>` + `<span class="sbvarsw" hidden>${this._sbxField('sbvars', [], T('sbx_vars_ph'))}</span>` + `<label class="sbcb"><input type="checkbox" class="sbconds" checked>${T('sbx_check_conds')}</label>` + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-run">${T('sbx_run_b')}</button>`));
      // what if: a few things at once (0.11.2)
      const presets = this._sbxPresets();
      sec.run.push(row('whatif', T('sbx_whatif'), sel('sbwhat', T('sbx_whatif'), presets.map((x) => o2(x.k, x.l)).join('')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-whatif">${T('sbx_go')}</button>`));
      // how a device answers what the automations ask of it (0.11.2)
      const outs = this._sbxOutputs();
      if (outs.length) sec.setup.push(row('device', T('sbx_device'), sel('sbdev', T('sbx_device_what'), outs.map(opt).join('')) + sel('sbhow', T('sbx_how'), o2('ok', T('sbx_how_ok')) + o2('slow', T('sbx_how_slow')) + o2('fails', T('sbx_how_fails')) + o2('unavailable', T('sbx_how_unav'))) + '<span class="sbmsw" hidden>' + this._sbxField('sbms', [[5e3, '5 s'], [15e3, '15 s'], [3e4, '30 s'], [6e4, '1 min'], [3e5, '5 min']].map(([v, l]) => ({ v: String(v), l: T('sbx_after_t', { t: l }), pick: v === 15e3 })), T('sbx_ms_ph'), T('sbx_after_a')) + '</span>' + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-behave">${T('sbx_apply')}</button>`));
      // step-through: pause before every condition and action (breakpoints: Pause here on a box)
      sec.run.push(row('replay', T('sbx_replay'), sel('sbhist', T('sbx_replay_when'), [['night', T('sbx_hist_night')], ['h6', T('sbx_hist_h6')], ['h12', T('sbx_hist_h12')], ['h24', T('sbx_hist_h24')]].map(([v, l]) => o2(v, l)).join('')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-history" title="${esc(T('sbx_replay_t'))}">${T('sbx_replay_b')}</button>`));
      sec.setup.push(row('home', T('sbx_home'), `<label class="sbcb" title="${esc(T('sbx_whole_t'))}"><input type="checkbox" class="sbwhole"${this._data.ui.sbxWhole ? ' checked' : ''}>${T('sbx_whole')}</label>${g.outside.size ? `<span class="muted">${esc(P('sbx_whole_k', g.outside.size))}</span>` : ''}`));
      // (0.37.0rc3) a value changed and tried again without hunting for the way: Edit has Try in sandbox, and comes back
      if (!this._ver && !(this._dw.state && (this._dw.state.tune || this._dw.state.studio))) sec.setup.push(row('edit', T('sbx_edit'), `<span class="muted">${esc(T('sbx_edit_note'))}</span><button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-edit">${T('sbx_edit_b')}</button>`));
      sec.setup.push(row('debug', T('sbx_debug'), `<label class="sbcb"><input type="checkbox" class="sbstep"${g.eng.stepping ? ' checked' : ''}>${T('sbx_step_through')}</label><span class="sbbrk muted">${g.eng.breaks.size ? P('sbx_breaks_n', g.eng.breaks.size) : T('sbx_breaks_how')}</span>`));
      const steps = [[1e3, '1 s'], [1e4, '10 s'], [6e4, '1 min'], [3e5, '5 min'], [6e5, '10 min'], [18e5, '30 min'], [36e5, '1 h'], [108e5, '3 h'], [216e5, '6 h'], [432e5, '12 h'], [864e5, T('sbx_1day')], [6048e5, T('sbx_1week')]];
      sec.time.push(row('clock', T('sbx_clock'), this._sbxField('sbadv', steps.map(([v, l]) => ({ v: String(v), l: '+' + l, pick: v === 6e4 })), T('sbx_adv_ph'), T('sbx_adv_by')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-advby">${T('sbx_advance')}</button>` + `<button type="button" class="fbb fbb-secondary sbgo sbnext" data-act="sbx-next"></button>` + sel('sbspeed', T('sbx_speed'), [[0, T('sbx_speed_0')], [1, '1×'], [10, '10×'], [60, '60×'], [600, '600×']].map(([v, l]) => o2(String(v), l)).join(''))));
      sec.time.push(row('jump', T('sbx_jump'), this._sbxField('sbjump', [], T('sbx_jump_ph'), T('sbx_jump')) + `<button type="button" class="fbb fbb-secondary sbgo" data-act="sbx-jump">${T('sbx_go')}</button>`));
      const shut = new Set(this._data.ui.sbxShut || []);
      const heads = { change: T('sbx_sec_change'), events: T('sbx_sec_events'), run: T('sbx_sec_run'), time: T('sbx_sec_time'), setup: T('sbx_sec_setup') };
      const verbs = { set: T('sbx_do_set'), ramp: T('sbx_do_ramp'), press: T('sbx_do_press'), zw: T('sbx_do_zw'), mqtt: T('sbx_do_mqtt'), event: T('sbx_do_event'), nact: T('sbx_do_nact'), hook: T('sbx_do_hook'), tag: T('sbx_do_tag'), cal: T('sbx_do_cal'), say: T('sbx_do_say'), ha: T('sbx_do_ha'), run: T('sbx_do_run'), whatif: T('sbx_do_whatif'), replay: T('sbx_do_replay'), jump: T('sbx_do_jump'), device: T('sbx_do_device'), home: T('sbx_do_home'), edit: T('sbx_do_edit'), debug: T('sbx_do_debug') };
      if (!rows.includes(g.verb) || g.verb === 'clock') g.verb = rows[0];
      const inSec = (k) => Object.keys(sec).find((x) => sec[x].some((h) => h.includes(`data-row="${k}"`)));
      const vopts = Object.keys(sec).map((k) => { const mine = rows.filter((r) => r !== 'clock' && inSec(r) === k); return mine.length ? `<optgroup label="${esc(heads[k])}">${mine.map((r) => `<option value="${r}"${r === g.verb ? ' selected' : ''}>${esc(verbs[r])}</option>`).join('')}</optgroup>` : ''; }).join('');
      const top = `<div class="sbverbs" data-key="verbs">${all ? '' : `<label class="sbvl"><span>${T('sbx_verb')}</span><select class="sbverb">${vopts}</select></label>`}<button type="button" class="fbb fbb-text" data-act="sbx-all" aria-pressed="${all ? 'true' : 'false'}">${all ? T('sbx_one') : T('sbx_all')}</button></div>`;
      box.classList.toggle('one', !all);
      this._put(box, top + Object.keys(sec).filter((k) => sec[k].length).map((k) => { const off = all && shut.has(k); return `<section class="sbsec" data-key="sec-${k}" aria-labelledby="sbsech-${k}">`
        + `<h3 class="sbsech"><button id="sbsech-${k}" data-act="sbx-sec" data-k="${k}" aria-expanded="${off ? 'false' : 'true'}" aria-controls="sbsecb-${k}"><ha-icon icon="mdi:chevron-down"></ha-icon>${heads[k]}</button></h3>`
        + `<div class="sbsecb" id="sbsecb-${k}"${off ? ' hidden' : ''}>${sec[k].join('')}</div></section>`; }).join(''));
      this._sbxVerb(g.verb);
      const spd = box.querySelector('.sbspeed');
      if (spd) spd.value = String(g.speed || 0);
      const pick = this._sel && ents.includes(this._sel) ? this._sel : ents[0];
      if (pick) this._sbxPick(pick);
      this._sbxTrigs();
      this._sbxPressFields();
      this._sbxZwVals();
      this._sbxEvData();
      this._sbxPayloads();
      this._sbxHookM();
      this._sbxJumps();
      this._sbxHow();
    },
    // the entities whose name or id has what was typed, in the Set row's list (all of them again when it's cleared)
    _sbxFind(q) {
      const g = this._sbx, sel = this._$.drawer.querySelector('.sbent');
      if (!g || !g.ents || !sel) return;
      const want = String(q || '').trim().toLowerCase(), hit = (k) => !want || k.toLowerCase().includes(want) || this._boxName(k).toLowerCase().includes(want);
      const opt = (k) => `<option value="${esc(k)}">${esc(this._boxName(k))}</option>`, read = g.ents.read.filter(hit), rest = g.ents.rest.filter(hit), was = sel.value;
      sel.innerHTML = read.length && rest.length ? `<optgroup label="${esc(T('sbx_g_read'))}">${read.map(opt).join('')}</optgroup><optgroup label="${esc(T('sbx_g_rest'))}">${rest.map(opt).join('')}</optgroup>` : read.concat(rest).map(opt).join('');
      const all = read.concat(rest), pick = all.includes(was) ? was : all[0];
      if (pick) { sel.value = pick; if (pick !== was) this._sbxPick(pick); }
    },
    // (0.37.0rc3) every control at once: a person's own setting (a test asks for it, to reach each row)
    _sbxAllOn() { return !!(this._data.ui.sbxAll || (typeof window !== 'undefined' && window.__fbSbxAll)); },
    // the row shown, of one thing at a time (the clock's row stays)
    _sbxVerb(v, focus, show) {
      const g = this._sbx, box = this._$.drawer.querySelector('.sbctl');
      if (!g || !box) return;
      if (v && box.querySelector(`.sbrow[data-row="${v}"]`)) { g.verb = v; if (show && g.view === 'see') { g.view = 'do'; this._renderSbx(); } }
      box.querySelectorAll('.sbrow').forEach((r) => r.classList.toggle('on', r.dataset.row === g.verb || r.dataset.row === 'clock'));
      box.querySelectorAll('.sbsec').forEach((x) => x.classList.toggle('has', !!x.querySelector('.sbrow.on')));
      const sel = box.querySelector('.sbverb');
      if (sel && sel.value !== g.verb) sel.value = g.verb;
      if (focus) { const f = box.querySelector(`.sbrow[data-row="${g.verb}"] select, .sbrow[data-row="${g.verb}"] input, .sbrow[data-row="${g.verb}"] button`); if (f) f.focus(); }
    },
    // a device answering late is the only answer with a delay to pick
    _sbxHow() { const d = this._$.drawer, h = d.querySelector('.sbhow'), w = d.querySelector('.sbmsw'); if (h && w) w.hidden = h.value !== 'slow'; },
    // what if (0.11.2): a few things at once, as steps you could have done one by one
    _sbxPresets() {
      const g = this._sbx, ins = g.ins || { ents: [] }, read = [...new Set(ins.ents.map((x) => x.id))].filter((k) => g.eng.get(k));
      const people = read.filter((k) => /^(person|device_tracker)\./.test(k)), out = [];
      if (people.length) { out.push({ k: 'leave', l: T('sbx_w_leave') }); out.push({ k: 'home', l: T('sbx_w_home') }); }
      if (g.cut) out.push({ k: 'back', l: T('sbx_w_back') }); else if (read.length) out.push({ k: 'cut', l: T('sbx_w_cut') });
      out.push({ k: 'restart', l: T('sbx_w_restart') });
      if (g.eng.get('sun.sun')) { out.push({ k: 'sunset', l: T('sbx_w_sunset') }); out.push({ k: 'sunrise', l: T('sbx_w_sunrise') }); }
      out.push({ k: 'night', l: T('sbx_w_night') }, { k: 'morning', l: T('sbx_w_morning') }, { k: 'day', l: T('sbx_w_day') }, { k: 'week', l: T('sbx_w_week') });
      return out;
    },
    async _sbxWhatIf(k) {
      const g = this._sbx, eng = g.eng, ins = g.ins || { ents: [] }, read = [...new Set(ins.ents.map((x) => x.id))].filter((x) => eng.get(x));
      const skip = /^(sun|zone|automation|script|person|device_tracker|input_[a-z]+|counter|timer|schedule)\./;
      const steps = [];
      const to = (at) => { if (at != null && at > eng.now) steps.push({ op: 'advance', ms: at - eng.now }); };
      if (k === 'leave') read.filter((x) => /^(person|device_tracker)\./.test(x)).forEach((id) => steps.push({ op: 'set', id, state: 'not_home' }));
      if (k === 'home') read.filter((x) => /^(person|device_tracker)\./.test(x)).forEach((id) => steps.push({ op: 'set', id, state: 'home' }));
      if (k === 'cut') { g.cut = new Map(); read.filter((x) => !skip.test(x)).forEach((id) => { g.cut.set(id, eng.get(id).state); steps.push({ op: 'set', id, state: 'unavailable' }); }); }
      if (k === 'back' && g.cut) { g.cut.forEach((st, id) => steps.push({ op: 'set', id, state: st })); g.cut = null; }
      if (k === 'restart') steps.push({ op: 'ha', event: 'shutdown' }, { op: 'ha', event: 'start' });
      if (k === 'sunset' || k === 'sunrise') to(eng._sunAt(k, eng.now));
      if (k === 'night') to(eng._timeAt('23:00:00', eng.now));
      if (k === 'morning') to(eng._timeAt('07:00:00', eng.now));
      if (k === 'day') steps.push({ op: 'advance', ms: 864e5 });
      if (k === 'week') steps.push({ op: 'advance', ms: 6048e5 });
      if (!steps.length) { this._toast(T('sbx_w_nothing')); return; }
      await this._sbxDo(async (e) => { for (const st of steps) { this._sbxRec(st); await sbxDoStep(e, st); } });
      this._renderSbxCtl();
    },
    // what the automations change (the entities their calls reach), for how a device answers
    _sbxOutputs() {
      const m = this._model, g = this._sbx, out = new Set();
      m.edges.forEach((e) => {
        if (e.role !== 'action') return;
        if (e.to.startsWith('device:') || /^(area|floor|label):/.test(e.to)) { const t = e.to.startsWith('device:') ? this._ents.filter((x) => x.device_id === e.to.slice(7)).map((x) => x.entity_id) : ((this._tgt.get(e.to) || {}).entities || []); t.forEach((x) => out.add(x)); }
        else if (!e.to.includes(':')) out.add(e.to);
      });
      return [...out].filter((k) => g.eng.get(k) && !/^(automation|script|notify|tts|scene|timer|counter|schedule|input_[a-z]+)\./.test(k)).sort((a, b) => this._boxName(a).localeCompare(this._boxName(b)));
    },
    // the attributes the automations read of the entity picked, as a choice beside its state
    _sbxAttrs(k) {
      const g = this._sbx, sel = this._$.drawer.querySelector('.sbattr');
      if (!g || !sel) return;
      const attrs = [...new Set(((g.ins && g.ins.ents) || []).filter((x) => x.id === k && x.attr).map((x) => x.attr))];
      // the rest of its attributes too, for whoever wants them (0.11.2)
      const st = g.eng.get(k), rest = Object.keys((st && st.attributes) || {}).filter((a) => !attrs.includes(a) && !['friendly_name', 'icon', 'entity_picture', 'supported_features', 'attribution'].includes(a)).sort();
      const o = (a) => `<option value="${esc(a)}">${esc(a)}</option>`;
      sel.innerHTML = `<option value="">${esc(T('sbx_state'))}</option>` + (attrs.length && rest.length ? `<optgroup label="${esc(T('sbx_g_read'))}">${attrs.map(o).join('')}</optgroup><optgroup label="${esc(T('sbx_g_attrs'))}">${rest.map(o).join('')}</optgroup>` : attrs.concat(rest).map(o).join(''));
      sel.hidden = !attrs.length && !rest.length;
    },
    // the values for the entity (or attribute) picked: the ones that matter to an automation first, with why, then
    // its usual states, then unavailable and unknown
    _sbxValOpts(k, attr) {
      const g = this._sbx, n = this._model.nodes.get(k), s = g.eng.get(k);
      const now = s ? (attr ? (s.attributes || {})[attr] : s.state) : null, nowS = now == null ? null : typeof now === 'object' ? JSON.stringify(now) : String(now);
      const out = [], seen = new Set(), put = (v, l, pick) => { if (seen.has(v)) return; seen.add(v); out.push({ v, l, pick }); };
      ((g.ins && g.ins.ents) || []).filter((x) => x.id === k && (x.attr || '') === (attr || '')).forEach((x) => x.vals.forEach((y) => {
        if (y.v.startsWith(SBX_PRESS)) put(y.v, y.why, true);
        else put(y.v, y.why ? T('sbx_v_l', { v: y.v === nowS ? T('sbx_state_now', { state: y.v }) : y.v, why: y.why }) : y.v, y.v !== nowS);
      }));
      const dom = k.split('.')[0];
      if (!attr) {
        if (['button', 'input_button', 'scene'].includes(dom)) put(SBX_PRESS, T('sbx_press_now'), true);
        if (dom === 'event') toList(s && s.attributes && s.attributes.event_types).forEach((ty) => put(SBX_PRESS + ty, T('sbx_press_type', { type: ty }), true));
        (n ? this._stateHints(n) : []).forEach((x) => put(x, x === nowS ? T('sbx_state_now', { state: x }) : x, x !== nowS));
      }
      if (nowS != null) put(nowS, T('sbx_state_now', { state: nowS }), false);
      if (!attr) ['unavailable', 'unknown'].forEach((x) => put(x, x, false));
      // the first value that changes something is picked, so Set does something
      const first = out.find((o) => o.pick);
      out.forEach((o) => { o.pick = o === first; });
      return { opts: out, now: nowS };
    },
    _sbxPick(k, soft) {
      const d = this._$.drawer, sel = d.querySelector('.sbent'), val = d.querySelector('input.sbval');
      if (!sel || !this._sbx) return;
      if (soft && sel.value !== k) return;
      sel.value = k;
      if (!soft) this._sbxAttrs(k);
      this._sbxVals(soft);
    },
    _sbxVals(soft) {
      const d = this._$.drawer, sel = d.querySelector('.sbent'), at = d.querySelector('.sbattr'), val = d.querySelector('input.sbval');
      if (!sel || !this._sbx) return;
      const { opts, now } = this._sbxValOpts(sel.value, at && !at.hidden ? at.value : '');
      this._sbxOpts('sbval', opts, soft ? true : 'pick');
      if (val) { if (!soft) val.value = ''; val.placeholder = now != null ? T('sbx_now_is', { state: now }) : T('sbx_state'); }
    },
    // a webhook's methods, as its trigger allows them
    _sbxHookM() {
      const d = this._$.drawer, h = d.querySelector('.sbhook'), m = d.querySelector('.sbhookm'), g = this._sbx;
      if (!h || !m || !g) return;
      const x = (g.ins.hooks || []).find((y) => y.id === h.value);
      m.innerHTML = (x ? x.methods : ['POST']).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
    },
    // the times worth jumping to: what's due, sunrise and sunset, the function's time triggers and the edges of its
    // time conditions, and midnight; each with how far off it is
    _sbxJumps() {
      const g = this._sbx;
      if (!g || !this._$.drawer.querySelector('.sbjump-sel')) return;
      const eng = g.eng, out = new Map(), put = (at, l) => { if (at != null && at > eng.now && !out.has(at)) out.set(at, l); };
      eng.pending().forEach((x) => put(x.at, x.label));
      put(eng._sunAt('sunrise', eng.now), T('sbx_sunrise'));
      put(eng._sunAt('sunset', eng.now), T('sbx_sunset'));
      eng.items.forEach((it) => eng._walk(it, (t) => { if (eng._plat(t) === 'time') toList(t.at).forEach((a) => put(eng._timeAt(a, eng.now), T('sbx_time_label', { name: this._boxName(it.id) }))); }, (c) => {
        if (c.condition !== 'time') return;
        [['after', c.after], ['before', c.before]].forEach(([w, v]) => { if (v != null && !EXACT_RE.test(String(v))) put(eng._timeAt(v, eng.now), T('sbx_time_edge', { name: this._boxName(it.id), w: w === 'after' ? T('sbx_after') : T('sbx_before'), t: String(v) })); });
      }));
      put(nextLocal(eng.now, [0, 0, 0], eng.tz), T('sbx_midnight'));
      const opts = [...out].sort((a, b) => a[0] - b[0]).slice(0, 30).map(([at, l]) => ({ v: String(at), l: T('sbx_jump_l', { t: this._sbxWhen(at), what: l, d: fmtDurLong(at - eng.now) }) }));
      const sel = this._$.drawer.querySelector('.sbjump-sel'), inp = this._$.drawer.querySelector('input.sbjump');
      this._sbxOpts('sbjump', opts, sel.value !== SBX_OTHER || (inp && inp.value) ? true : 'pick');
    },
    // a time on the sandbox clock: Fri 20 Nov, 22:00:53 (the day only when it isn't today)
    _sbxWhen(ms, full) {
      const eng = this._sbx && this._sbx.eng, tz = eng ? eng.tz : undefined, p = tzParts(ms, tz), q = eng ? tzParts(eng.now, tz) : p;
      const hms = `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}:${String(p.s).padStart(2, '0')}`;
      if (!full && p.y === q.y && p.mo === q.mo && p.d === q.d) return hms;
      let day = `${WD[p.wd]} ${p.d}/${p.mo}`;
      try { day = new Intl.DateTimeFormat(this._hass.language || undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz || undefined }).format(new Date(ms)); } catch (e) { /* the plain one */ }
      return `${day}, ${hms}`;
    },
    // a time typed under Jump to: 21:30 (the next one), 2026-11-21 07:00, or +90 min / +2 h / +1 d
    _sbxParseWhen(txt) {
      const eng = this._sbx.eng, s = String(txt || '').trim();
      let m = /^\+\s*(\d+(?:\.\d+)?)\s*(s|sec|m|min|h|hr|d|day|days|w|week)?$/i.exec(s);
      if (m) { const u = (m[2] || 'min').toLowerCase()[0]; return eng.now + parseFloat(m[1]) * ({ s: 1e3, m: 6e4, h: 36e5, d: 864e5, w: 6048e5 }[u]); }
      m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
      if (m) { const base = Date.UTC(+m[1], +m[2] - 1, +m[3], 12); return localAt(base, [+m[4], +m[5], +(m[6] || 0)], eng.tz); }
      const hms = parseHMS(s);
      return hms ? eng._timeAt(s, eng.now) : null;
    },
    // a dropdown of what fits, ending with Other… which opens a box to type anything else
    _sbxField(cls, opts, ph, aria) {
      const pick = opts.find((o) => o.pick), sel = (o) => (o === pick ? ' selected' : '');
      return `<span class="sbf"><select class="sbsel ${cls}-sel" data-f="${cls}" aria-label="${esc(aria || ph)}">${opts.map((o) => `<option value="${esc(o.v)}"${sel(o)}>${esc(o.l)}</option>`).join('')}<option value="${SBX_OTHER}">${T('sbx_other')}</option></select><input class="${cls}" placeholder="${esc(ph)}" aria-label="${esc(aria || ph)}"${opts.length ? ' hidden' : ''}></span>`;
    },
    _sbxOpts(cls, opts, keep) {
      const sel = this._$.drawer.querySelector(`.${cls}-sel`);
      if (!sel) return;
      const was = sel.value;
      sel.innerHTML = opts.map((o) => `<option value="${esc(o.v)}">${esc(o.l)}</option>`).join('') + `<option value="${SBX_OTHER}">${T('sbx_other')}</option>`;
      // keep: what was picked stays (a refresh); otherwise the suggested one, else the first
      if (keep === true && [...sel.options].some((o) => o.value === was)) sel.value = was;
      else if (opts.length) sel.value = (opts.find((o) => o.pick) || opts[0]).v;
      this._sbxOther(sel);
    },
    // Other… shows the typing box (and focuses it); anything picked from the list hides it
    _sbxOther(sel, focus) {
      const inp = sel.parentNode.querySelector('input');
      if (!inp) return;
      const other = sel.value === SBX_OTHER;
      inp.hidden = !other;
      if (other && focus) inp.focus();
    },
    // (0.37.1b5) what was typed for data (JSON, or "key: value" lines) or for an answer: one that can't be read says why
    // (it threw, and nothing was said). An answer is a value as it is typed ("21.5", "on", or JSON): it went through
    // the data's reading, which takes only "key: value", so no plain value could be given. undefined: not read
    _sbxLoose(raw, value) {
      if (value) { const t = String(raw == null ? '' : raw).trim(); try { return JSON.parse(t); } catch (e) { return scalar(t); } }
      try { return parseLoose(raw); } catch (e) { this._toast(`${T('sbx_bad_data')} ${errText(e)}`); return undefined; }
    },
    // (0.37.1b5) whether this Home Assistant's templates have as_function (2025.x), which the sandbox's stand-ins need:
    // only its answer is kept. A failure that isn't one (no answer in time, the connection gone) is asked again next
    // time; kept, it said "needs a newer Home Assistant" for the rest of the visit
    async _sbxAsFn() {
      try { return String(await this._renderRaw('{%- macro m(returns) -%}{%- do returns(1) -%}{%- endmacro -%}{{ (m | as_function)() }}', {})) === '1'; }
      catch (e) { return /as_function|no filter named/i.test(String((e && e.message) || '')) ? false : null; }
    },
    _sbxVal(cls) {
      const d = this._$.drawer, sel = d.querySelector(`.${cls}-sel`), inp = d.querySelector(`input.${cls}`);
      return sel && sel.value !== SBX_OTHER ? sel.value : inp ? inp.value.trim() : '';
    },
    // the data an event can carry: what the function's own event triggers for that type look for
    _sbxEvData() {
      const g = this._sbx;
      if (!g) return;
      const type = this._sbxVal('sbev'), out = [], seen = new Set();
      g.eng.items.forEach((it) => {
        if (it.kind !== 'automation') return;
        g.eng._trigs(it).forEach((t) => {
          if (g.eng._plat(t) !== 'event' || !toList(t.event_type).includes(type) || !t.event_data || typeof t.event_data !== 'object') return;
          const v = JSON.stringify(t.event_data);
          if (seen.has(v)) return;
          seen.add(v);
          out.push({ v, l: T('sbx_data_as', { name: this._boxName(it.id), data: shorten(Object.entries(t.event_data).map(([a, b]) => `${a}: ${typeof b === 'object' ? JSON.stringify(b) : b}`).join(', '), 60) }), pick: true });
        });
      });
      out.push({ v: '', l: T('sbx_data_none') });
      this._sbxOpts('sbevd', out, 'pick');
    },
    // the payloads the function's MQTT triggers on that topic wait for
    _sbxPayloads() {
      const g = this._sbx;
      if (!g || !this._$.drawer.querySelector('.sbpay-sel')) return;
      const topic = this._sbxVal('sbtop'), out = [], seen = new Set();
      g.eng.items.forEach((it) => {
        if (it.kind !== 'automation') return;
        g.eng._trigs(it).forEach((t) => {
          if (g.eng._plat(t) !== 'mqtt' || t.payload == null || !(t.topic === topic || sbxTopic(String(t.topic || ''), topic))) return;
          const v = sbxPayloadFor(t);
          if (seen.has(v)) return;
          seen.add(v);
          out.push({ v, l: T('sbx_payload_as', { name: this._boxName(it.id), payload: shorten(v, 50) }), pick: true });
        });
      });
      // what well-known integrations send on their topics (Frigate's events, counts and motion)
      sbxKnownPayloads(topic).forEach((x) => { if (!seen.has(x.v)) { seen.add(x.v); out.push({ v: x.v, l: T('sbx_payload_known', { what: x.what }) }); } });
      out.push({ v: '', l: T('sbx_payload_none') });
      this._sbxOpts('sbpay', out, 'pick');
    },
    // the triggers of the automation picked under Run: run it as if one of them fired
    _sbxTrigs() {
      const d = this._$.drawer, run = d.querySelector('.sbrun'), sel = d.querySelector('.sbtrig'), g = this._sbx;
      if (!run || !sel || !g) return;
      const it = g.eng.items.get(run.value), ts = it && it.kind === 'automation' ? g.eng._trigs(it) : [];
      const what = (t) => {
        const p = g.eng._plat(t), spec = g.eng._espec(p);
        const ents = p === 'state' || p === 'numeric_state' ? toList(t.entity_id) : spec ? g.eng._etargets(t, spec) : [];
        const x = ents.length ? ents.map((e) => this._boxName(e)).join(', ') : p === 'event' ? toList(t.event_type).join(', ') : p === 'mqtt' ? t.topic : p === 'time' ? toList(t.at).join(', ') : '';
        return `${p}${x ? ': ' + x : ''}${t.id != null ? ` (id ${t.id})` : ''}`;
      };
      sel.innerHTML = ts.map((t, i) => `<option value="${i}">${esc(T('sbx_as_trigger', { n: i + 1, what: shorten(what(t), 50) }))}</option>`).join('') + `<option value="">${esc(T('sbx_no_trigger'))}</option>`;
      sel.hidden = !ts.length;
      // a script's fields: its defaults or examples to start from, none, or your own
      const vw = d.querySelector('.sbvarsw'), fields = it && it.kind === 'script' && it.cfg.fields && typeof it.cfg.fields === 'object' ? it.cfg.fields : null;
      if (vw) vw.hidden = !fields;
      if (fields) {
        const ex = {};
        Object.entries(fields).forEach(([k, f]) => { const v = f && (f.default !== undefined ? f.default : f.example); if (v !== undefined) ex[k] = v; });
        const opts = Object.keys(ex).length ? [{ v: JSON.stringify(ex), l: T('sbx_vars_ex', { v: shorten(Object.entries(ex).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', '), 60) }), pick: true }] : [];
        opts.push({ v: '', l: T('sbx_vars_none') });
        this._sbxOpts('sbvars', opts, 'pick');
      }
    },
    // the sandbox drawer's own fields
    _sbxChange(t) {
      if (!t.classList) return false;
      if (t.classList.contains('sbverb')) { this._sbxVerb(t.value); return true; }
      if (t.classList.contains('sbhow')) { this._sbxHow(); return true; }
      if (t.classList.contains('sbent')) { this._sbxPick(t.value); return true; }
      if (t.classList.contains('sbattr')) { this._sbxVals(); return true; }
      if (t.classList.contains('sbrun')) { this._sbxTrigs(); return true; }
      if (t.classList.contains('sbhook')) { this._sbxHookM(); return true; }
      if (t.classList.contains('sbpress')) { this._sbxPressFields(); return true; }
      if (t.classList.contains('sbzw')) { this._sbxZwVals(); return true; }
      // (0.37.0rc3: it starts again, as it must, with another set of automations; what was done is done again on it)
      if (t.classList.contains('sbwhole')) { if (t.checked) this._data.ui.sbxWhole = true; else delete this._data.ui.sbxWhole; this._save(); this._ha.soft(this._sbxReset({ again: true }), 'starting the sandbox again (whole home)', null); return true; }
      if (t.classList.contains('sbstep')) { this._sbx.eng.stepping = t.checked; if (!t.checked) { this._sbx.eng.resumeAll(); this._sbxAfterResume(); } return true; }
      if (t.classList.contains('sbspeed')) { this._sbxSpeed(+t.value); return true; }
      if (t.classList.contains('sbstf')) { this._sbx.stf = t.value; this._sbxStates(); return true; }
      if (t.classList.contains('sbcovmine')) { this._sbx.covMine = t.checked; this._renderSbx(); return true; }
      if (t.classList.contains('sbsel')) {
        this._sbxOther(t, true);
        if (t.dataset.f === 'sbev') this._sbxEvData();
        if (t.dataset.f === 'sbtop') this._sbxPayloads();
        // an example sentence with a {slot} in it: to be filled in, in the box
        if (t.dataset.f === 'sbsay' && /\{/.test(t.value)) { const inp = t.parentNode.querySelector('input'); const v = t.value; t.value = SBX_OTHER; this._sbxOther(t, true); if (inp) inp.value = v; }
        return true;
      }
      return false;
    },
    async _sbxDo(fn, keepHist) {
      const g = this._sbx;
      if (!g || g.busy) return;
      if (!keepHist) g.hist = null;
      g.busy = true;
      this._renderSbx();
      const from = g.eng.seq, step0 = g.rec.steps.length;
      try { await fn(g.eng); } finally { g.busy = false; }
      if (this._sbx !== g) return;
      // everything one thing you did set off is one flow, played on the board step by step; it knows which of your
      // steps it was (for going back to before it) and says in a sentence what came of it (0.11.2)
      const act = { a: from + 1, b: g.eng.seq, step0 };
      // a clock move added to the one before it: going back to before this is going back to before that one
      if (g.rec.steps.length === step0 && step0 > 0 && g.lastAdv === g.rec.steps[step0 - 1]) act.step0 = step0 - 1;
      act.sum = this._sbxSum(act);
      if (act.b >= act.a) { (g.acts = g.acts || []).push(act); g.view = 'see'; }
      this._renderSbx();
      this._refreshStates();
      if (act.b >= act.a) this._sbxLight(act.a, true);
    },
    // the box bar's sandbox buttons fill in the drawer's controls; the rest are the drawer's own
    _sbxBox(act, el) {
      const d = this._$.drawer, k = this._sel;
      if (act === 'sbx-setbox' && k) { this._sbxVerb('set', false, true); this._sbxPick(k); const v = d.querySelector('.sbval-sel'); if (v) v.focus(); return; }
      if (act === 'sbx-runbox' && k) { const r = d.querySelector('.sbrun'); if (r) r.value = k; this._sbxAction('sbx-run', el); return; }
      if (act === 'sbx-break' && k) { const br = this._sbx.eng.breaks; if (br.has(k)) br.delete(k); else br.add(k); this._renderNodebar(); this._renderSbxCtl(); this._toast(br.has(k) ? T('sbx_break_set', { name: this._boxName(k) }) : T('sbx_break_gone', { name: this._boxName(k) })); return; }
      if (act === 'sbx-setv') {
        const id = el.dataset.k, v = el.dataset.v;
        this._sbxPick(id);
        const step = v.startsWith(SBX_PRESS) ? { op: 'set', id, state: this._sbx.eng.iso(), attrs: sbxPressAttrs(v), press: true } : { op: 'set', id, state: v };
        this._sbxStep(step).then(() => this._renderNodebar());
        return;
      }
      if (act === 'sbx-firebox' && k) {
        const sel = d.querySelector('.sbev-sel'), inp = d.querySelector('input.sbev'), type = k.slice(6);
        this._sbxVerb('event', false, true);
        if (sel) { if ([...sel.options].some((o) => o.value === type)) sel.value = type; else { sel.value = SBX_OTHER; if (inp) inp.value = type; } this._sbxOther(sel); this._sbxEvData(); const n = d.querySelector('.sbevd-sel'); if (n) n.focus(); }
        return;
      }
      this._sbxAction(act, el);
    },
    // the clock at speed (0.11.2): every real second it moves on speed seconds, as if you'd advanced it
    _sbxSpeed(x) {
      const g = this._sbx;
      if (!g) return;
      g.speed = x;
      this._clock.cancel('sbxplay');
      if (!x) return;
      this._clock.every('sbxplay', 1000, () => {
        if (this._sbx !== g || !g.speed) { this._clock.cancel('sbxplay'); return; }
        if (g.busy || g.eng.paused.size || g.asks.length) return;
        this._sbxStep({ op: 'advance', ms: 1000 * g.speed });
      });
    },
    // a paused run let go: what it does next shows, and if it pauses again, that does
    async _sbxAfterResume() {
      const g = this._sbx;
      if (!g) return;
      const from = g.eng.seq;
      await g.eng.settle();
      if (this._sbx !== g) return;
      if (g.eng.seq >= from + 1) { const act = { a: from + 1, b: g.eng.seq, step0: g.rec.steps.length }; act.sum = this._sbxSum(act); (g.acts = g.acts || []).push(act); }
      this._renderSbx();
      this._refreshStates();
    },
    // one thing you do, recorded for a check and done on the sandbox
    _sbxStep(step) { return this._sbxDo((e) => { this._sbxRec(step); return sbxDoStep(e, step); }); },
    _sbxAction(act, el) {
      const d = this._$.drawer, q = (s) => d.querySelector(s);
      switch (act) {
        case 'sbx-set': {
          const id = q('.sbent').value, v = this._sbxVal('sbval'), at = q('.sbattr'), attr = at && !at.hidden ? at.value : '';
          if (!id || !v) { this._toast(T('sbx_pick_state')); return; }
          if (q('input.sbval')) q('input.sbval').value = '';
          // a press: its state becomes the time (an event entity's with its event type); an attribute: as a number,
          // true or false when it reads as one
          const asVal = (x) => (/^-?\d+(\.\d+)?$/.test(x) ? parseFloat(x) : x === 'true' ? true : x === 'false' ? false : x === 'null' ? null : x);
          const step = v.startsWith(SBX_PRESS) ? { op: 'set', id, state: this._sbx.eng.iso(), attrs: sbxPressAttrs(v), press: true }
            : attr ? { op: 'set', id, state: null, attrs: { [attr]: asVal(v) } } : { op: 'set', id, state: v };
          this._sbxDo((e) => { this._sbxRec(step); return sbxDoStep(e, step); }).then(() => this._sbxPick(id, true));
          break;
        }
        case 'sbx-press': {
          let key = q('.sbpress').value;
          if (!key) break;
          // with the choices picked (0.13.0): the press is the trigger with them set
          const fs = [...d.querySelectorAll('.sbpressx:not([hidden]) .sbpf')];
          if (fs.length) { const o = JSON.parse(key); fs.forEach((f) => { o[f.dataset.f] = sbxNum(f.value); }); key = sbxPressKey(o); }
          this._sbxStep({ op: 'press', key });
          break;
        }
        case 'sbx-ha': this._sbxStep({ op: 'ha', event: q('.sbha').value }); break;
        case 'sbx-zw': {
          const k = q('.sbzw').value, i = k.indexOf('|'), raw = this._sbxVal('sbzwv');
          if (!k || raw === '') { this._toast(T('sbx_pick_state')); return; }
          // what's picked is JSON (a number, true, text); what's typed is read as Home Assistant reads a value
          let value;
          try { value = JSON.parse(raw); } catch (e) { value = sbxZwCoerce(raw); }
          this._sbxStep({ op: 'zwave', dev: k.slice(0, i), id: k.slice(i + 1), value }).then(() => this._sbxZwVals());
          break;
        }
        case 'sbx-hook': {
          const raw = this._sbxVal('sbhookd');
          let data = {};
          if (raw) { try { data = JSON.parse(raw); } catch (e) { const p = this._sbxLoose(raw); if (p && typeof p === 'object') data = p; else return; } }
          this._sbxStep({ op: 'webhook', id: q('.sbhook').value, method: q('.sbhookm').value, data });
          break;
        }
        case 'sbx-tag': { const tag = this._sbxVal('sbtag'); if (!tag) { this._toast(T('sbx_pick_tag')); return; } this._sbxStep({ op: 'tag', tag }); break; }
        case 'sbx-cal': this._sbxStep({ op: 'calendar', id: q('.sbcal').value, event: q('.sbcalev').value, summary: this._sbxVal('sbcals') || T('sbx_cal_summary') }); break;
        case 'sbx-say': { const text = this._sbxVal('sbsay'); if (!text || /\{/.test(text)) { this._toast(T('sbx_fill_slots')); return; } this._sbxStep({ op: 'say', text }); break; }
        case 'sbx-tab': { this._sbx.tab = el.dataset.tab; this._renderSbx(); break; }
        case 'sbx-stepone': { this._sbx.eng.resume(+el.dataset.id); this._sbxAfterResume(); break; }
        case 'sbx-continue': { const e = this._sbx.eng; e.stepping = false; e.resumeAll(); const cb = q('.sbstep'); if (cb) cb.checked = false; this._sbxAfterResume(); break; }
        case 'sbx-again': {
          const st = this._sbx.rec.steps[+el.dataset.i];
          if (!st) break;
          // a press again is a new press: its time is now on the sandbox clock
          this._sbxStep(Object.assign({}, st, st.op === 'set' && st.press ? { state: this._sbx.eng.iso() } : {}));
          break;
        }
        case 'sbx-undo': this._sbxRewind(this._sbx.acts && this._sbx.acts.length ? this._sbx.acts[this._sbx.acts.length - 1].step0 : this._sbx.rec.steps.length - 1); break;
        case 'sbx-whatif': this._sbxWhatIf(q('.sbwhat').value); break;
        case 'sbx-behave': {
          const id = q('.sbdev').value, how = q('.sbhow').value, raw = this._sbxVal('sbms'), ms = /^\d+$/.test(raw) ? +raw : (() => { const at = this._sbxParseWhen(/^\+/.test(raw) ? raw : '+' + raw); return at == null ? 0 : at - this._sbx.eng.now; })();
          if (!id) break;
          this._sbxRec({ op: 'behave', id, how, ms });
          this._sbx.eng.setBehave(id, how, ms);
          this._toast(how === 'ok' ? T('sbx_how_set_ok', { name: this._boxName(id) }) : T('sbx_how_set', { name: this._boxName(id), how: q('.sbhow').selectedOptions[0].textContent }));
          break;
        }
        case 'sbx-st-set': { this._sbx.tab = 'tl'; this._renderSbx(); this._sbxVerb('set', false, true); this._sbxPick(el.dataset.k); const v = q('.sbval-sel'); if (v) v.focus(); break; }
        case 'sbx-st-reset': {
          const k = el.dataset.k, real = this._sbx.eng.real[k];
          if (real) this._sbxStep({ op: 'set', id: k, state: real.state, attrs: Object.assign({}, real.attributes || {}) });
          break;
        }
        case 'sbx-explore': this._sbxExplore(); break;
        case 'sbx-nact': { const id = q('.sbnact') && q('.sbnact').value; if (!id) return; const [type, key] = this._sbxNotifyEvent(); this._sbxStep({ op: 'event', type, data: { [key]: id } }); break; }
        case 'sbx-ex-stop': this._sbx.exStop = true; break;
        case 'sbx-ex-show': this._ha.quiet(this._sbxExShow(el.dataset.k), 'the sandbox says what it couldn\'t do', null); break;
        case 'sbx-ex-more': this._sbxExplore({ more: true }); break;
        case 'sbx-shake': this._sbxShake(); break;
        case 'sbx-ex-keep': this._sbxExKeep(el.dataset.k); break;
        case 'sbx-ex-rule': this._sbxExRule(el.dataset.i); break;
        case 'sbx-ex-meant': this._ha.quiet(this._sbxExSay(el.dataset.k, true), 'it says so if it can\'t', null); break;
        case 'sbx-ex-back': this._ha.quiet(this._sbxExSay(el.dataset.k, false), 'it says so if it can\'t', null); break;
        case 'sbx-ex-from': this._sbx.exFrom = el.dataset.v; this._sbxExPane(); break;
        case 'sbx-ex-one': this._sbxExplore({ only: el.dataset.k }); break;
        case 'sbx-cov-run': this._sbxCovRun(); break;
        case 'sbx-vars-close': this._sbx.selYou = false; this._renderSbx(); break;
        case 'sbx-advby': {
          const raw = this._sbxVal('sbadv'), ms = /^\d+$/.test(raw) ? +raw : (() => { const at = this._sbxParseWhen(/^\+/.test(raw) ? raw : '+' + raw); return at == null ? null : at - this._sbx.eng.now; })();
          if (!ms || ms <= 0) { this._toast(T('sbx_bad_time')); return; }
          this._sbxStep({ op: 'advance', ms });
          break;
        }
        case 'sbx-jump': {
          const raw = this._sbxVal('sbjump'), at = /^\d{10,}$/.test(raw) ? +raw : this._sbxParseWhen(raw), ms = at == null ? null : at - this._sbx.eng.now;
          if (ms == null || ms <= 0) { this._toast(T('sbx_bad_time')); return; }
          this._sbxStep({ op: 'advance', ms });
          break;
        }
        case 'sbx-to': { const ms = +el.dataset.at - this._sbx.eng.now; if (ms > 0) this._sbxStep({ op: 'advance', ms }); break; }
        case 'sbx-fire': {
          const type = this._sbxVal('sbev'), raw = this._sbxVal('sbevd');
          if (!type) { this._toast(T('sbx_pick_event')); return; }
          let data = {};
          if (raw) { try { data = JSON.parse(raw); } catch (e) { const p = this._sbxLoose(raw); if (p && typeof p === 'object') data = p; else return; } }
          this._sbxDo((e) => { this._sbxRec({ op: 'event', type, data }); return e.userEvent(type, data); });
          break;
        }
        case 'sbx-run': {
          const id = q('.sbrun').value, tv = q('.sbtrig') && !q('.sbtrig').hidden ? q('.sbtrig').value : '';
          const conds = q('.sbconds').checked, ti = tv === '' ? null : +tv, vw = q('.sbvarsw');
          let vars;
          if (vw && !vw.hidden) { const raw = this._sbxVal('sbvars'); if (raw) { try { vars = JSON.parse(raw); } catch (e) { const p = this._sbxLoose(raw); if (p && typeof p === 'object') vars = p; else return; } } }
          if (id) this._sbxStep(Object.assign({ op: 'run', id, conds, ti }, vars ? { vars } : {}));
          break;
        }
        case 'sbx-mqtt': {
          const topic = this._sbxVal('sbtop');
          if (!topic) { this._toast(T('sbx_pick_topic')); return; }
          const payload = this._sbxVal('sbpay');
          this._sbxDo((e) => { this._sbxRec({ op: 'mqtt', topic, payload }); return e.userMqtt(topic, payload); });
          break;
        }
        case 'sbx-next': this._sbxDo((e) => { this._sbxRec({ op: 'next' }); return e.toNext(); }); break;
        case 'sbx-reset': this._sbxReset(); break;
        case 'sbx-ans': { const a = this._sbx && this._sbx.asks[+el.dataset.i]; if (!a) return; if (a.q.value) { const inp = d.querySelector(`.sbav[data-i="${el.dataset.i}"]`); const v = this._sbxLoose(inp ? inp.value : '', true); if (v === undefined) return; a.res(v); } else a.res(el.dataset.v === '1'); break; }
        case 'sbx-pick': this._sbxLight(+el.dataset.id); break;
        default: break;
      }
    },
};
