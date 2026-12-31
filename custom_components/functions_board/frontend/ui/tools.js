import { btn, clock, clockShort, dialog, dialogFoot, dialogOpen, errText, esc, helpBtn, NO_MONITOR, OUTCOME, P, parseLoose, scalar, shorten, T, TEST_WARN, toList, TPL_RE, whyStopped, XW, NOTIFY_EVENTS, toLoose, uid } from '../lib/index.js';

// (0.39.0b10) the button that does what this one did, as it is drawn now: what a dialog was opened from may be drawn again under it
const sameAct = (el, roots) => {
  const of = (x) => JSON.stringify(Object.entries(x.dataset).sort()), act = el && el.dataset && el.dataset.act;
  return (act && roots.flatMap((r) => [...r.querySelectorAll('[data-act]')]).find((x) => x.dataset.act === act && x.offsetParent && !x.disabled && of(x) === of(el))) || null;
};

export const toolsPart = {
    /* ======================================================================================================
       part: tools: the developer tools on the board: test steps, monitors, watched triggers, the messages drawer Owns
       _pendingTest, _tw, _monSubs, _monData, _monCount, _monKind, _testLog, _msgs, _impactTok (PARTS): only its own
       methods use them; the other parts ask its methods.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._tw = new Map(); this._monSubs = new Map(); this._monData = new Map(); this._monCount = new Map(); this._testLog = []; },
        // the developer tools (Phase 9)
        actions: {
          'impact': () => { if (this._sel) this._openImpact(this._sel); },
          'impact-ha': (el) => { this._impactOpenHA(el.dataset.key); },
          'impact-dash': (el) => { this._goTo('/' + el.dataset.path); },
          'messages': () => { if (this._sel) this._openMessages(this._sel); },
          'msg-run': (el) => { const x = (this._msgs || [])[+el.dataset.i]; if (x) this._showRun({ kind: 'run', key: x.from, t: x.t, run: x.run }, null); },
          'test': () => { if (this._sel) this._testDialog(this._sel); },
          'test-pick': (el) => { if (this._tst) { this._tst.pick = el.dataset.id; this._tst.bad = null; this._renderTestDlg(); } },
          'test-run': () => this._testRunDlg(false),
          'test-run-sbx': () => this._testRunDlg(false, true),
          'test-save': () => this._testRunDlg(true),
          'test-confirm': () => { const t = this._pendingTest; this._pendingTest = null; this._closeModal(); if (t) this._doTest(t); },
          'test-sbx': () => { const t = this._pendingTest; this._pendingTest = null; this._closeModal(); if (t) return this._testTry(t); },
          'tool-run': (el) => this._toolRun(el.dataset.tid),
          'tool-edit': (el) => { const t = this._toolById(el.dataset.tid); if (t && t.type === 'inject') this._testDialog(t.test.target, t.id); },
          'tool-del': (el) => { this._delTool(el.dataset.tid); },
          'mon-clear': (el) => { this._monData.delete(el.dataset.tid); this._monCount.delete(el.dataset.tid); this._renderMon(el.dataset.tid); },
          'watch': () => { if (this._sel) this._toggleWatch(this._sel); },
          'keep': () => { if (this._sel) this._toggleKeep(this._sel); },
          'monitor': () => { if (this._sel) this._monitorFor(this._sel); },
          'mon-kind': (el) => {
            this._monKind = el.dataset.k === 'mqtt' ? 'mqtt' : 'event';
            this._$.modal.querySelectorAll('[data-act="mon-kind"]').forEach((b) => b.classList.toggle('on', b === el));
            const l = this._$.modal.querySelector('.mlab'), i = this._$.modal.querySelector('input[name=topic]');
            if (l) l.textContent = this._monKind === 'mqtt' ? T('mqtt_topic_and_work') : T('event_type');
            if (i) { i.placeholder = this._monKind === 'mqtt' ? 'zigbee2mqtt/hall_button/action' : 'mobile_app_notification_action'; i.setAttribute('list', this._monKind === 'mqtt' ? '' : 'fbevtypes'); i.focus(); }
          },
          'mon-make': () => { this._monitorMake(); },
        },
        change: (t) => this._testChange(t),
        input: (t) => this._testChange(t),
      };
    },
    // keep a box in place: Auto-arrange (and an import's) leaves it where it is
    _toggleKeep(key) {
      const m = this._model, n = m && m.nodes.get(key);
      if (!n) return;
      const label = m.label, L = this._layout(label), before = this._snap(label), keep = new Set(L.keep || []);
      if (keep.has(key)) keep.delete(key);
      else { keep.add(key); L.nodes[key] = { x: n.x, y: n.y }; }
      if (keep.size) L.keep = [...keep]; else delete L.keep;
      this._save();
      this._layoutStep(label, before, keep.has(key) ? T('keep_name_in_place', { name: n.name }) : T('let_auto_arrange_move_name', { name: n.name }));
      this._render();
    },

    /* ---------- developer tools on the board (Phase 9): tests, monitors, the function debugger ---------- */

    // ---- tests (9.2): a helper changes through its own actions; anything else gets a simulated state (Home
    // Assistant's copy only); an event is fired; an automation or script runs; a notification is sent.
    // The first test of a session asks first, and every test is written to the logbook.
    _canTest(n) {
      if (!n || n.kind === 'tool') return false;
      const k = n.key;
      if (/^(event|nact):/.test(k) || k.startsWith('svc:notify.')) return true;
      if (k.startsWith('mqtt:')) return !!this._hass.services.mqtt;
      return !k.includes(':') && !!this._hass.states[k];
    },
    async _testSpecs(n) {
      if (!this._canTest(n)) return [];
      const k = n.key, d = n.domain, st = this._hass.states[k], A = (st && st.attributes) || {};
      const act = (id, text, service, fields) => ({ id, text, kind: 'action', service, fields: fields || [] });
      if (k.startsWith('event:')) return [{ id: 'fire', text: T('fire_the_event'), kind: 'event', fields: [{ name: 'event_data', type: 'object', label: T('event_data'), value: this._prefill(n, 'event') }] }];
      if (k.startsWith('nact:')) return [{ id: 'press', text: T('press_the_button'), kind: 'event', fields: [] }];
      if (k.startsWith('mqtt:')) return [{ id: 'pub', text: T('publish_a_message'), kind: 'mqtt', fields: [{ name: 'payload', type: 'text', label: T('payload'), value: this._prefill(n, 'mqtt') }] }];
      if (k.startsWith('svc:notify.') || d === 'notify') return [{ id: 'notify', text: T('send_a_test_notification'), kind: 'notify', fields: [{ name: 'data', type: 'object', label: T('what_to_send'), value: this._prefill(n, 'notify') }] }];
      if (d === 'automation') return [{ id: 'run', text: T('run_it'), kind: 'run', fields: [{ name: 'check', type: 'bool', label: T('check_its_conditions_first'), value: true }] }];
      if (d === 'script') return [{ id: 'run', text: T('run_it'), kind: 'run', fields: await this._scriptFields(k) }];
      if (d === 'scene') return [act('on', T('activate'), 'scene.turn_on')];
      if (d === 'input_boolean') return [act('on', T('turn_on'), 'input_boolean.turn_on'), act('off', T('turn_off'), 'input_boolean.turn_off'), act('toggle', T('toggle'), 'input_boolean.toggle')];
      if (d === 'input_button') return [act('press', T('press_2'), 'input_button.press')];
      if (d === 'input_number') return [act('set', T('set_the_value'), 'input_number.set_value', [{ name: 'value', type: 'number', label: T('value'), value: st.state, min: A.min, max: A.max, step: A.step }])];
      if (d === 'input_text') return [act('set', T('set_the_text'), 'input_text.set_value', [{ name: 'value', type: 'text', label: T('text'), value: st.state }])];
      if (d === 'input_select') return [act('set', T('pick_an_option'), 'input_select.select_option', [{ name: 'option', type: 'select', label: T('option'), options: A.options || [], value: st.state }])];
      if (d === 'input_datetime') {
        const s = String(st.state), [dt, tm] = A.has_date && A.has_time ? s.split(' ') : A.has_date ? [s, ''] : ['', s];
        return [act('set', T('set_it'), 'input_datetime.set_datetime', (A.has_date ? [{ name: 'date', type: 'date', label: T('date'), value: dt }] : [])
          .concat(A.has_time ? [{ name: 'time', type: 'time', label: T('time'), value: tm }] : []))];
      }
      if (d === 'counter') {
        return [act('inc', T('increment'), 'counter.increment'), act('dec', T('decrement'), 'counter.decrement'), act('reset', T('reset'), 'counter.reset'),
          act('set', T('set_the_value'), 'counter.set_value', [{ name: 'value', type: 'number', label: T('value'), value: st.state, min: A.minimum, max: A.maximum, step: A.step || 1 }])];
      }
      if (d === 'timer') {
        return [act('start', T('start'), 'timer.start', [{ name: 'duration', type: 'text', label: T('duration_such_as_00_00'), value: '' }]),
          act('finish', T('finish_now'), 'timer.finish'), act('cancel', T('cancel'), 'timer.cancel'), act('pause', T('pause'), 'timer.pause')];
      }
      return [{ id: 'state', text: T('simulate_a_state'), kind: 'state', fields: [{ name: 'state', type: 'text', label: T('state'), value: st.state, options: this._stateHints(n) }] }];
    },
    async _testDialog(key, toolId) {
      const n = this._model && this._model.nodes.get(key);
      if (!n) { this._toast(T('what_this_test_changes_isn')); return; }
      const specs = await this._testSpecs(n);
      if (!specs.length) { this._toast(T('there_s_no_test_for', { name: n.name })); return; }
      const tool = toolId ? this._toolById(toolId) : null, prev = tool && tool.type === 'inject' ? tool.test : null;
      const pick = (prev && specs.find((s) => s.kind === prev.kind && (s.kind !== 'action' || s.service === prev.service))) || specs[0];
      this._tst = { key, specs, pick: pick.id, vals: prev ? this._valsOf(pick, prev) : {}, toolId: toolId || null };
      this._renderTestDlg();
    },
    _renderTestDlg() {
      const t = this._tst, n = t && this._model && this._model.nodes.get(t.key);
      if (!n) { this._closeModal(); return; }
      const spec = t.specs.find((s) => s.id === t.pick) || t.specs[0];
      const m = this._$.modal;
      m.hidden = false;
      m.innerHTML = `${dialogOpen({ help: 'testing#tests', cls: 'tdlg', icon: 'mdi:test-tube', title: `${T('test_4', { name: esc(n.name) })}` })}${t.specs.length > 1 ? `<div class="tchoice">${t.specs.map((s) => `<button class="chip ${s.id === spec.id ? 'on' : ''}" data-act="test-pick" data-id="${esc(s.id)}">${esc(s.text)}</button>`).join('')}</div>` : `<div class="tone">${esc(spec.text)}</div>`}${spec.fields.length ? `<div class="tfields">${spec.fields.map((f, i) => this._fieldHTML(f, i, t.vals)).join('')}</div>` : ''}<div class="hint twhat"></div>${this._sbxOn() ? `<div class="okbox"><ha-icon icon="mdi:flask-outline"></ha-icon><span>${T('test_in_sbx')}</span></div>` : `<div class="warnbox"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${esc(TEST_WARN)}</span></div>`}${t.toolId ? '' : `<label class="chk"><input type="checkbox" name="keep">${T('keep_this_test_on_the')}</label>`}</div>${this._testFoot(!!t.toolId)}</div>`;
      this._mountFields(spec);
      this._testWhat();
    },
    // Home Assistant's own editors for event data, notification data and script fields, once they are loaded
    _mountFields(spec) {
      const m = this._$.modal, t = this._tst;
      const want = spec.fields.map((f, i) => [f, i]).filter(([f]) => f.type === 'object' || f.type === 'selector');
      if (!want.length) return;
      this._ensureSelector().then((ok) => {
        if (!ok || this._tst !== t || t.pick !== spec.id) return;
        want.forEach(([f, i]) => {
          const box = m.querySelector(`.selbox[data-f="${i}"]`);
          if (!box) return;
          const el = document.createElement('ha-selector');
          el.hass = this._hass; el.selector = f.type === 'object' ? { object: {} } : f.selector; el.label = f.label; el.required = !!f.required;
          const v = f.name in t.vals ? t.vals[f.name] : f.value;
          if (v !== undefined) el.value = v;
          if (f.hint) el.helper = f.hint;
          el.addEventListener('value-changed', (e) => {
            e.stopPropagation();
            if (e.detail && e.detail.isValid === false) { t.bad = f.label; return; }
            t.bad = null; t.vals[f.name] = e.detail.value; el.value = e.detail.value; this._testWhat(); this._linkPreview();
          });
          box.innerHTML = ''; box.appendChild(el); box.dataset.mounted = '1';
        });
      });
    },
    _readFields(spec) {
      const m = this._$.modal, t = this._tst, out = {};
      spec.fields.forEach((f, i) => {
        const box = m.querySelector(`.selbox[data-f="${i}"]`);
        if (box && box.dataset.mounted) { if (f.name in t.vals) out[f.name] = t.vals[f.name]; else if (f.value !== undefined) out[f.name] = f.value; return; }
        const el = m.querySelector(`[name="tf${i}"]`);
        if (!el) return;
        if (f.type === 'bool') out[f.name] = el.checked;
        else if (f.type === 'number') out[f.name] = el.value === '' ? '' : +el.value;
        else if (f.type === 'object') out[f.name] = parseLoose(el.value);
        else if (f.type === 'selector') out[f.name] = el.value === '' ? '' : scalar(el.value);
        else out[f.name] = el.value;
      });
      return out;
    },
    _buildTest(spec, vals) {
      const k = this._tst.key, n = this._model.nodes.get(k);
      const keep = (x) => x !== '' && x != null && !(typeof x === 'number' && isNaN(x));
      switch (spec.kind) {
        case 'action': {
          const data = {};
          spec.fields.forEach((f) => { if (keep(vals[f.name])) data[f.name] = vals[f.name]; });
          return { kind: 'action', target: k, service: spec.service, data };
        }
        case 'state': return { kind: 'state', target: k, state: String(vals.state == null ? '' : vals.state).trim() };
        case 'event': return k.startsWith('nact:') ? Object.assign({ kind: 'event', target: k }, this._buttonEvent(n))
          : { kind: 'event', target: k, event_type: k.slice(6), event_data: vals.event_data && typeof vals.event_data === 'object' ? vals.event_data : {} };
        case 'mqtt': return { kind: 'mqtt', target: k, topic: k.slice(5), payload: String(vals.payload == null ? '' : vals.payload) };
        case 'notify': return { kind: 'notify', target: k, service: k.startsWith('svc:') ? k.slice(4) : 'notify.send_message', data: vals.data && typeof vals.data === 'object' ? vals.data : {} };
        case 'run': {
          if (n.domain === 'automation') return { kind: 'run', target: k, skip_condition: !vals.check };
          const variables = {};
          spec.fields.forEach((f) => { if (keep(vals[f.name])) variables[f.name] = vals[f.name]; });
          return { kind: 'run', target: k, variables };
        }
        default: return null;
      }
    },
    _testProblem(test, spec) {
      if (!test) return T('nothing_to_run');
      if (this._tst && this._tst.bad) return T('fix_first', { bad: this._tst.bad });
      if (test.kind === 'state' && !test.state) return T('enter_the_state_to_simulate');
      if (test.kind === 'action') {
        const f = spec.fields.find((x) => (x.name === 'value' || x.name === 'option') && !(x.name in test.data));
        if (f) return T('fill_in', { label: f.label });
        if (test.service === 'input_datetime.set_datetime' && !test.data.date && !test.data.time) return T('fill_in_the_date_or');
      }
      if (test.kind === 'run' && test.variables) { const f = spec.fields.find((x) => x.required && !(x.name in test.variables)); if (f) return T('fill_in', { label: f.label }); }
      if (test.kind === 'notify' && !(test.data && test.data.message)) return T('a_notification_needs_a_message');
      return null;
    },
    _testWhat() {
      const t = this._tst, el = this._$.modal.querySelector('.twhat');
      if (!t || !el) return;
      const spec = t.specs.find((s) => s.id === t.pick) || t.specs[0];
      let test = null;
      try { test = this._buildTest(spec, this._readFields(spec)); } catch (e) { el.textContent = errText(e); return; }
      const auto = test && test.kind === 'run' && test.target.startsWith('automation.');
      const extra = {
        action: T('a_real_change_whatever_reacts'),
        state: T('only_home_assistant_s_copy'),
        event: T('every_automation_waiting_for_this'),
        mqtt: T('publishes_it_to_the_broker'),
        notify: T('sends_it_for_real_templates'),
        run: auto ? (test.skip_condition ? T('runs_its_actions_straight_away') : T('checks_its_conditions_then_runs')) : T('runs_it_with_these_fields'),
      };
      el.textContent = (test ? this._describeTest(test) + '. ' : '') + (extra[spec.kind] || '');
    },
    // (0.37.0) A test belongs to the sandbox. Under the Sandbox lens there is one way to run it: there. Anywhere else
    // the main button tries it in the sandbox (opening it), and Run at home is the other, said to change it.
    _testFoot(saved) {
      const save = saved ? [btn({ kind: 'text', act: 'test-save', text: T('save') })] : [];
      if (this._sbxOn()) return dialogFoot({ left: save, primary: { act: 'test-run', text: T('test_try') } });
      return dialogFoot({ left: save.concat([btn({ kind: 'danger', act: 'test-run', text: T('test_for_real') })]), primary: { act: 'test-run-sbx', text: T('test_try') } });
    },
    // in the sandbox, opened for it when it isn't (its opening dialog is skipped: the person just chose the sandbox)
    async _testTry(test) {
      if (!this._sbxOn()) await this._openSandbox();
      if (this._sbxOn() && this._sbx && !this._sbx.busy) return this._sbxTest(test);
      return false;
    },
    async _testRunDlg(saveOnly, sbx) {
      const t = this._tst;
      if (!t) return;
      const spec = t.specs.find((s) => s.id === t.pick) || t.specs[0];
      let test, vals;
      try { vals = this._readFields(spec); test = this._buildTest(spec, vals); } catch (e) { this._toast(T('check_the_fields', { e: errText(e) })); return; }
      const bad = this._testProblem(test, spec);
      if (bad) { this._toast(bad); return; }
      const keep = !!(this._$.modal.querySelector('input[name="keep"]') || {}).checked;
      if (t.toolId) this._saveTool(t.toolId, test);
      else if (keep) this._keepTest(test);
      this._tst = null;
      this._closeModal();
      if (saveOnly) return;
      if (sbx) await this._testTry(test); else await this._doTest(test);
    },
    async _execTest(t) {
      const id = t.target;
      const call = (svc, data, target) => { const i = svc.indexOf('.'); return this._w.service(svc.slice(0, i), svc.slice(i + 1), data || {}, target); };
      switch (t.kind) {
        case 'action': return call(t.service, t.data, { entity_id: id });
        case 'state': {
          // Home Assistant's copy only: the next update from the device or its integration puts the real state back
          const st = this._hass.states[id];
          const r = await this._w.setState(id, { state: t.state, attributes: st ? st.attributes : {} });
          if (r && r.context && r.context.id) { this._sim.set(id, r.context.id); this._simAt.set(id, Date.parse(r.last_updated) || Date.now()); }
          this._refreshStates();
          return r;
        }
        case 'event': return this._w.fireEvent(t.event_type, t.event_data);
        case 'mqtt': return call('mqtt.publish', { topic: t.topic, payload: t.payload });
        case 'notify': return call(t.service, await this._fillTemplates(t.data || {}), id.includes(':') ? undefined : { entity_id: id });
        case 'run': return id.startsWith('automation.') ? call('automation.trigger', { skip_condition: !!t.skip_condition }, { entity_id: id })
          : call('script.turn_on', { variables: t.variables || {} }, { entity_id: id });
        default: throw new Error(T('unknown_test'));
      }
    },
    async _doTest(test) {
      if (this._sbxOn()) return this._sbxTest(test);
      let err = null;
      try { await this._execTest(test); } catch (e) { err = errText(e); }
      this._logTest(test, err);
      const text = this._describeTest(test);
      if (err) this._toast(T('test_failed', { text, err }));
      else this._toast(T('test_sent_tests_can_t', { text }), this._dw.state && this._dw.state.mode === 'debug' ? [] : [{ text: T('lens_history'), fn: () => this._openDebug() }]);
      return !err;
    },
    // this session's own test steps since a time (the debugger lists them)
    // the test dialog's fields: what the step will do, said again as they change (changed or typed into)
    _testChange(t) { if (this._tst && t.closest && t.closest('.tdlg')) { this._testWhat(); return true; } return false; },
    _testsSince(t) { return this._testLog.filter((x) => x.t > t); },
    _logTest(test, err) {
      const text = this._describeTest(test);
      const entry = { kind: 'test', t: Date.now(), key: test.target, text: T('test_3', { text, extra: err ? ` ${T('failed_2', { err })}` : '' }) };
      this._testLog.push(entry);
      if (this._testLog.length > 100) this._testLog.shift();
      this._dbgNote(Object.assign({}, entry));
      if (err || !this._hass.services.logbook || !this._hass.services.logbook.log) return;
      const ent = !String(test.target).includes(':') && this._hass.states[test.target] ? test.target : null;
      this._w.service('logbook', 'log', Object.assign({ name: 'Functions Board', message: 'test: ' + text, domain: 'functions_board' }, ent ? { entity_id: ent } : {}), undefined, { fallback: null });
    },

    // ---- boxes that live in the layout, not in Home Assistant: kept tests (9.2) and monitors (9.3)
    _toolById(id) { const m = this._model, L = m && this._layout(m.label); return (L && (L.tools || []).find((t) => t.id === id)) || null; },
    _toolNodes(label, nodes, edges) {
      (this._layout(label).tools || []).forEach((t) => {
        const key = 'tool:' + t.id, inj = t.type === 'inject';
        nodes.set(key, { key, kind: 'tool', domain: inj ? 'inject' : 'monitor', tool: t, name: t.title || (inj ? T('test_2') : t.topic),
          icon: inj ? 'mdi:play-circle-outline' : 'mdi:monitor-eye', badges: new Set(), writers: 0, x: 0, y: 0, w: inj ? XW : 280, h: inj ? 48 : 176 });
        const tgt = inj ? t.test && t.test.target : t.target, mk = (from, to) => ({ id: from + '>' + to, from, to, role: 'tool', svcs: new Set(), tfs: [], anyTrig: false, via: null, loop: false });
        if (tgt && nodes.has(tgt)) edges.push(inj ? mk(key, tgt) : mk(tgt, key));
      });
    },
    _delTool(id) {
      const label = this._model.label, L = this._layout(label), before = this._snap(label);
      L.tools = (L.tools || []).filter((t) => t.id !== id);
      delete L.nodes['tool:' + id];
      this._stopMonitor(id); this._monData.delete(id);
      if (this._sel === 'tool:' + id) this._sel = null;
      this._save(); this._syncTools(); this._place(); this._render();
      this._layoutStep(label, before, T('remove_a_box'));
    },
    // (0.37.0) Under the Sandbox lens a test button acts on the sandbox, at once: nothing there changes the home, so it
    // needs no question. Anywhere else it asks first, every time: try it there, or run it for real.
    async _toolRun(id) {
      const t = this._toolById(id);
      if (!t || t.type !== 'inject') return;
      const k = t.test.target;
      if (!this._model.nodes.has(k) && !this._hass.states[k] && !/^(event|mqtt|nact|svc):/.test(k)) { this._toast(T('what_this_test_changes_is')); return; }
      const el = this._els.get('tool:' + id);
      if (el) { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
      if (this._sbxOn()) { await this._sbxTest(t.test); return; }
      this._confirmTest(t.test);
    },
    // a test button pressed outside the sandbox: what it would do, and the two ways to do it
    _confirmTest(test) {
      this._pendingTest = test;
      const m = this._$.modal;
      m.hidden = false;
      m.innerHTML = dialog({ help: 'testing#tests', icon: 'mdi:test-tube', title: T('test_how_title'), lead: esc(this._describeTest(test)),
        body: `<div class="okbox"><ha-icon icon="mdi:flask-outline"></ha-icon><span>${T('test_how_try')}</span></div>`
          + `<div class="warnbox"><ha-icon icon="mdi:alert-outline"></ha-icon><span>${esc(TEST_WARN)}</span></div>`,
        foot: dialogFoot({ left: [btn({ kind: 'danger', act: 'test-confirm', text: T('test_for_real') })], primary: { act: 'test-sbx', text: T('test_try') } }) });
    },
    _toolHTML(n) {
      const t = n.tool, pos = `left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px`;
      if (t.type === 'inject') {
        return `<div class="node tool t-inj" data-key="${esc(n.key)}" role="button" tabindex="-1" style="${pos}"><button class="tplay" data-act="tool-run" data-tid="${esc(t.id)}" title="${esc(T('run_this_test'))}"><ha-icon icon="mdi:play"></ha-icon></button>`
          + `<div class="txt"><div class="name">${esc(n.name)}</div><div class="sub"></div></div></div>`;
      }
      return `<div class="node tool t-mon" data-key="${esc(n.key)}" role="button" tabindex="-1" style="${pos}"><div class="mhead"><ha-icon icon="mdi:monitor-eye"></ha-icon><span class="name">${esc(n.name)}</span><span class="mcnt"></span></div>`
        + `<div class="mlist" data-tid="${esc(t.id)}"></div></div>`;
    },

    // ---- monitors (9.3): a box that lists the last 10 events of one type, or MQTT messages, while its function is open
    _monitorFor(key) {
      const n = this._model && this._model.nodes.get(key);
      if (!n) return;
      let spec;
      if (key.startsWith('mqtt:')) {
        if (!(this._hass.config.components || []).includes('mqtt')) { this._toast(T('mqtt_isn_t_set_up')); return; }
        spec = { what: 'mqtt', topic: key.slice(5), title: T('mqtt_3', { key: key.slice(5) }) };
      } else if (key.startsWith('nact:')) {
        const b = this._buttonEvent(n);
        spec = { what: 'event', topic: b.event_type, title: T('button_presses', { event_type: b.event_type }) };
      } else spec = { what: 'event', topic: key.slice(6), title: T('events_2', { key: key.slice(6) }) };
      if (spec.what === 'event' && NO_MONITOR.has(spec.topic)) { this._toast(T('fires_too_often_for_a', { topic: spec.topic })); return; }
      this._addMonitor(Object.assign(spec, { target: key }));
    },
    async _monitorDlg() {
      if (!this._model) return;
      const m = this._$.modal, mq = (this._hass.config.components || []).includes('mqtt');
      this._monKind = 'event';
      m.hidden = false;
      m.innerHTML = `${dialogOpen({ help: 'debugging#monitor-boxes', cls: 'mdlg', icon: 'mdi:monitor-eye', title: `${T('monitor_box')}` })}<div class="hint">${T('a_box_on_the_board', { extra: mq ? T('or_the_last_10_messages') : '' })}</div>${mq ? `<div class="tchoice"><button class="chip on" data-act="mon-kind" data-k="event">${T('event_type')}</button><button class="chip" data-act="mon-kind" data-k="mqtt">${T('mqtt_topic')}</button></div>` : ''}<label><span class="mlab">${T('event_type')}</span><input name="topic" list="fbevtypes" placeholder="mobile_app_notification_action"><datalist id="fbevtypes"></datalist></label></div><footer class="dft"><div class="dftr"><button type="button" class="fbb fbb-text" data-act="modal-cancel"><span>${T('cancel')}</span></button><button type="button" class="fbb fbb-primary" data-act="mon-make"><span>${T('add')}</span></button></div></footer></div>`;
      this._clock.after('focus', 50, () => { const i = m.querySelector('input[name=topic]'); if (i) i.focus(); });
      const types = await this._api('GET', 'events', undefined, { fallback: [] });
      const dl = m.querySelector('#fbevtypes');
      if (dl) dl.innerHTML = (types || []).map((x) => x && x.event).filter((x) => x && !NO_MONITOR.has(x)).sort().map((x) => `<option value="${esc(x)}">`).join('');
    },
    _monitorMake() {
      const m = this._$.modal, i = m.querySelector('input[name=topic]'), topic = ((i && i.value) || '').trim();
      if (!topic) { if (i) i.focus(); return; }
      if (this._monKind === 'event' && !/^[A-Za-z0-9_.:-]+$/.test(topic)) { this._toast(T('an_event_type_has_no')); return; }
      if (this._monKind === 'event' && NO_MONITOR.has(topic)) { this._toast(T('fires_too_often_for_a', { topic })); return; }
      this._closeModal();
      this._addMonitor({ what: this._monKind, topic });
    },
    // listen for the open function's monitor boxes; stop the ones that are gone
    _startMonitors() {
      const m = this._model, want = new Map();
      if (m) m.nodes.forEach((n) => { if (n.kind === 'tool' && n.tool.type === 'monitor') want.set(n.tool.id, n.tool); });
      [...this._monSubs.keys()].forEach((id) => { const t = want.get(id); if (!t || this._monSubs.get(id).sig !== t.what + '|' + t.topic) this._stopMonitor(id); });
      want.forEach((t, id) => {
        if (this._monSubs.has(id)) return;
        const c = this._haConn, s = { sig: t.what + '|' + t.topic, p: null };
        this._monSubs.set(id, s);
        s.p = t.what === 'mqtt'
          ? c.subscribeMessage((msg) => this._monAdd(id, { t: Date.now(), text: String(msg && msg.payload), full: msg }), { type: 'mqtt/subscribe', topic: t.topic })
          : c.subscribeEvents((ev) => this._monAdd(id, { t: Date.parse(ev.time_fired) || Date.now(), text: JSON.stringify(ev.data || {}), full: ev.data }), t.topic);
        s.p.catch((e) => { if (this._monSubs.get(id) === s) this._monAdd(id, { t: Date.now(), err: (e && (e.message || e.code)) || 'error' }); });
      });
      this._renderMons();
    },
    _stopMonitor(id) { const s = this._monSubs.get(id); this._monSubs.delete(id); if (s && s.p) this._ha.drop(s.p); },
    _stopMonitors() { [...this._monSubs.keys()].forEach((id) => this._stopMonitor(id)); },
    _monAdd(id, item) {
      const list = this._monData.get(id) || [];
      list.unshift(item);
      this._monData.set(id, list.slice(0, 10));
      if (!item.err) this._monCount.set(id, (this._monCount.get(id) || 0) + 1);
      this._clock.once('mon:' + id, 250, () => this._renderMon(id));
      const el = this._els.get('tool:' + id);
      if (el && !item.err) { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
    },
    _renderMons() { if (this._model) this._model.nodes.forEach((n) => { if (n.kind === 'tool' && n.tool.type === 'monitor') this._renderMon(n.tool.id); }); },
    _renderMon(id) {
      const box = this._$.nodes.querySelector(`.mlist[data-tid="${CSS.escape(id)}"]`);
      if (!box) return;
      const list = this._monData.get(id) || [], n = this._monCount.get(id) || 0;
      box.innerHTML = list.length ? list.map((x) => `<div class="mrow${x.err ? ' err' : ''}" title="${esc(shorten(x.err || JSON.stringify(x.full, null, 1) || '', 1200))}"><span class="mt">${esc(clockShort(x.t))}</span><span class="mv">${esc(x.err ? T('can_t_listen', { err: x.err }) : x.text)}</span></div>`).join('')
        : `<div class="mrow muted">${this._monSubs.has(id) ? T('listening_nothing_yet') : T('not_listening')}</div>`;
      const c = box.parentElement && box.parentElement.querySelector('.mcnt');
      if (c) c.textContent = n ? String(n) : '';
    },

    // ---- watch triggers (9.3): arm an automation's triggers without running it; its trigger arrows pulse when one
    // would fire, even while it is off. Pause plus Watch is a dry run.
    async _toggleWatch(key) {
      const n = this._model && this._model.nodes.get(key);
      if (!n) return;
      if (this._tw.has(key)) { this._stopWatch(key); this._toast(T('stopped_watching', { name: n.name })); this._refreshStates(); this._renderNodebar(); return; }
      const cfg = await this._fetchConfig(key), trig = cfg && (cfg.triggers != null ? cfg.triggers : cfg.trigger);
      if (!trig || !toList(trig).length) { this._toast(T('has_no_triggers_to_watch', { name: n.name })); return; }
      const w = { label: this._model.label, hits: 0, unsub: null };
      this._tw.set(key, w);
      try {
        w.unsub = await this._haConn.subscribeMessage((msg) => this._onWatch(key, msg), { type: 'subscribe_trigger', trigger: trig, variables: {} });
      } catch (e) {
        if (this._tw.get(key) === w) this._tw.delete(key);
        this._toast(T('could_not_watch_its_triggers', { e: errText(e) }));
        this._refreshStates(); this._renderNodebar();
        return;
      }
      if (this._tw.get(key) !== w) { try { w.unsub(); } catch (e) { /* gone */ } return; }
      const st = this._hass.states[key];
      this._toast(T('watching_its_trigger_arrows_pulse', { name: n.name, extra: st && st.state === 'on' ? T('pause_the_function_too_for') : '' }));
      this._refreshStates(); this._renderNodebar();
    },
    _onWatch(key, msg) {
      const w = this._tw.get(key), m = this._model;
      if (!w) return;
      w.hits++;
      const tr = (msg && msg.variables && msg.variables.trigger) || {}, idx = tr.idx != null ? +tr.idx : -1;
      if (m && m.label === w.label) {
        m.edges.filter((e) => e.to === key && e.role !== 'tool' && (e.trigs || []).some((t) => t.i === idx)).forEach((e) => this._liveE.set(e.id, Date.now() + 2500));
        const el = this._els.get(key);
        if (el) { el.classList.remove('wpulse'); void el.offsetWidth; el.classList.add('wpulse'); }
        this._drawEdges();
        this._clock.after('live', 2600, () => this._drawEdges());
        this._refreshStates();
      }
      const n = m && m.nodes.get(key);
      this._dbgNote({ kind: 'watch', t: Date.now(), key, text: T('trigger_would_fire', { name: n ? n.name : key, n: idx + 1, extra: tr.description ? ' (' + tr.description + ')' : '' }), by: { kind: 'watch', text: T('watch_triggers') } }, true);
    },
    // a trigger watch on this box, if any ({ hits, label … })
    _watching(key) { return this._tw.get(key) || null; },
    _stopWatch(key) { const w = this._tw.get(key); this._tw.delete(key); if (w && w.unsub) { try { w.unsub(); } catch (e) { /* gone */ } } },
    _stopWatches(keepLabel) { [...this._tw.entries()].forEach(([k, w]) => { if (!keepLabel || w.label !== keepLabel) this._stopWatch(k); }); },

    // ---- live checks (9.3): each check arrow shows whether its condition passes right now
    _testCondsSoon(ms) { this._clock.after('conds', ms == null ? 400 : ms, () => this._testConds()); },
    async _testConds() {
      const m = this._model;
      if (!m || this._data.ui.condres === false || this._sbxOn()) { if (this._cond.size) { this._cond = new Map(); this._drawEdges(); } this._condKeys = null; return; }
      const E = m.edges.filter((e) => e.conds && e.conds.length);
      this._condKeys = new Set(E.map((e) => e.from).filter((k) => !k.includes(':')));
      if (!E.length) { if (this._cond.size) { this._cond = new Map(); this._drawEdges(); } return; }
      const memo = new Map(), bad = this._condBad || (this._condBad = new Map());
      const test = (c) => {
        if (c && typeof c === 'object' && c.enabled === false) return Promise.resolve({ off: true });
        const j = JSON.stringify(c);
        // one Home Assistant couldn't read is not asked again this session (it logs each refused message)
        if (bad.has(j)) return Promise.resolve({ err: bad.get(j) });
        // (0.39.0b4, found by the reference home) one that goes by what only a run has (what set it off, where a loop is, what
        // a wait came to) can't be told now, and isn't asked: Home Assistant refuses it, and writes an error in its log each time
        if (/\b(trigger|repeat|wait)\.[a-z_]/.test(j)) return Promise.resolve({ err: 'run', run: true });
        if (!memo.has(j)) {
          // (0.38.1) one that names something deleted is refused, and shown as that: no failure of the board's
          memo.set(j, this._ws({ type: 'test_condition', condition: c }, { optional: 'a condition Home Assistant can\'t test is shown as one, with why' }).then((r) => ({ ok: !!(r && r.result) }), (e) => {
            const err = (e && (e.message || e.code)) || 'error';
            // (... and one whose template names something that isn't there, a run's variable among them, is refused the same way every time)
            if (e && (e.code === 'invalid_format' || e.code === 'unknown_error' || /UndefinedError/.test(err))) bad.set(j, err);
            return { err };
          }));
        }
        return memo.get(j);
      };
      const out = new Map();
      await Promise.all(E.map(async (e) => {
        const res = await Promise.all(e.conds.map((x) => test(x.c)));
        const items = e.conds.map((x, i) => Object.assign({ i: x.i }, res[i])), live = items.filter((x) => !x.off);
        const ok = live.some((x) => x.ok === false) ? false : live.length && live.every((x) => x.ok === true) ? true : null;
        out.set(e.id, { ok, items });
      }));
      if (m !== this._model) return;
      const sig = (mp) => JSON.stringify([...mp].map(([k, v]) => [k, v.ok, v.items.map((x) => (x.off ? 'off' : x.err ? 'err' : x.ok))]));
      const changed = sig(out) !== sig(this._cond);
      this._cond = out;
      if (changed) this._drawEdges();
    },
    _condTitle(e, c) {
      const a = this._model.nodes.get(e.from), b = this._model.nodes.get(e.to);
      return T('checks_2', { name: b.name, name2: a.name }) + c.items.map((x) => {
        const where = x.i >= 0 ? T('condition', { n: x.i + 1 }) : T('a_check_among_its_actions');
        if (x.off) return T('turned_off', { where });
        if (x.err) return T('can_t_be_checked_now', { where, err: x.run || /trigger|this\b|UndefinedError/.test(x.err) ? T('it_uses_the_data_of') : x.err });
        return T('right_now', { where, extra: x.ok ? 'passes' : 'fails' });
      }).join('\n');
    },
    // "why did or didn't it run?": the selected automation's recent attempts, from its traces
    async _renderWhy() {
      const d = this._$.drawer, box = d && d.querySelector('.dwhy');
      if (!box || !this._dw.state || this._dw.state.mode !== 'debug') return;
      const k = this._sel, n = k && this._model && this._model.nodes.get(k);
      const id = n && n.domain === 'automation' && n.kind !== 'tool' ? this._itemId(n) : null;
      if (!id) { box.hidden = true; return; }
      box.hidden = false;
      const tok = this._whyTok = (this._whyTok || 0) + 1;
      this._put(box, `<div class="wh"><b>${esc(n.name)}</b>${T('why_did_or_didn_t')}</div><div class="muted small">${T('reading_its_traces')}</div>`);
      const list = await this._ws({ type: 'trace/list', domain: 'automation', item_id: id }, { optional: 'an automation without an id keeps no traces', fallback: [] });
      if (tok !== this._whyTok) return;
      const recent = (list || []).slice().sort((a, b) => Date.parse(b.timestamp.start) - Date.parse(a.timestamp.start)).slice(0, 5);
      const rows = await Promise.all(recent.map(async (r) => {
        if (!(r.not_triggered || r.script_execution === 'failed_conditions' || r.error || r.script_execution === 'error')) return { r, why: '' };
        const tr = await this._ws({ type: 'trace/get', domain: 'automation', item_id: id, run_id: r.run_id }, { optional: 'a trace can be gone: Home Assistant keeps only the last few runs', fallback: null });
        return { r, why: tr ? whyStopped(tr, ...this._condWords()) : '' };
      }));
      if (tok !== this._whyTok) return;
      const st = this._hass.states[k];
      this._put(box, `<div class="wh"><b>${esc(n.name)}</b>${T('why_did_or_didn_t')}</div>${st && st.state === 'off' ? `<div class="wwarn">${T('it_is_turned_off_nothing')}</div>` : ''}${this._tw.has(k) ? `<div class="muted small">${T('watching_its_triggers_so_far', { hits: P('n_would_be_runs', this._tw.get(k).hits) })}</div>` : ''}${rows.length ? rows.map(({ r, why }) => {
          const o = r.not_triggered ? { text: T('didn_t_fire'), cls: 'muted' } : OUTCOME(r);
          return `<button class="wrow ${o.cls}" data-act="why-run" data-rid="${esc(r.run_id)}" data-item="${esc(id)}" data-key="${esc(k)}"><span class="rt">${esc(clock(r.timestamp && r.timestamp.start))}</span>`
            + `<span class="dm"><b>${esc(o.text)}</b><span>${esc((r.trigger ? T('triggered_by', { trigger: r.trigger }) : '') + (why ? ' · ' + why : ''))}</span></span></button>`;
        }).join('') : `<div class="muted small">${T('no_attempts_stored_home_assistant')}</div>`}`);
    },

    // ---- notifications (9.5): what a notify box sent lately, from the traces of what sends it
    async _openMessages(key) {
      const m = this._model, n = m && m.nodes.get(key);
      if (!n) return;
      this._capture = null;
      this._dw.open('msgs', { key });
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead"><span class="dtitle">${T('last_messages', { name: esc(n.name) })}</span>${helpBtn('debugging#messages', T('messages'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div><div class="runs msgs"><div class="muted pad">${T('reading_traces')}</div></div>`);
      this._fitLitbar();
      const callers = [...new Set(m.edges.filter((e) => e.to === key && e.role === 'action' && /^(automation|script)\./.test(e.from)).map((e) => e.from))];
      const mine = (p) => (key.startsWith('svc:') ? p.domain + '.' + p.service === key.slice(4)
        : p.domain === 'notify' && toList((p.target || {}).entity_id).concat(toList((p.service_data || {}).entity_id)).includes(key));
      const out = [];
      await Promise.all(callers.map(async (c) => {
        const cn = m.nodes.get(c), id = cn && this._itemId(cn);
        if (!id) return;
        const list = await this._ws({ type: 'trace/list', domain: cn.domain, item_id: id }, { optional: 'an automation without an id keeps no traces', fallback: [] });
        const recent = (list || []).filter((r) => r.state === 'stopped').sort((a, b) => Date.parse(b.timestamp.start) - Date.parse(a.timestamp.start)).slice(0, 8);
        await Promise.all(recent.map(async (r) => {
          const tr = await this._ws({ type: 'trace/get', domain: cn.domain, item_id: id, run_id: r.run_id }, { optional: 'a trace can be gone: Home Assistant keeps only the last few runs', fallback: null });
          Object.values((tr && tr.trace) || {}).forEach((els) => (els || []).forEach((el) => {
            const p = el && el.result && el.result.params;
            if (p && mine(p)) out.push({ t: Date.parse(el.timestamp) || Date.parse(r.timestamp.start) || 0, from: c, data: p.service_data || {}, run: { domain: cn.domain, item_id: id, run_id: r.run_id } });
          }));
        }));
      }));
      if (!this._dw.state || this._dw.state.mode !== 'msgs' || this._dw.state.key !== key) return;
      out.sort((a, b) => b.t - a.t);
      this._msgs = out;
      const box = d.querySelector('.msgs');
      if (!box) return;
      this._put(box, out.length ? `<div class="muted pad small">${T('what_this_sent_lately_newest')}</div>${out.slice(0, 40).map((x, i) => {
          const dd = x.data || {}, btns = dd.data && Array.isArray(dd.data.actions) ? dd.data.actions.map((a) => a && a.title).filter(Boolean) : [];
          return `<button class="run msg" data-act="msg-run" data-i="${i}" data-key="${esc(x.from)}"><span class="rt">${esc(clock(new Date(x.t).toISOString()))}</span>`
            + `<span class="rn"><b>${esc(dd.title || T('no_title'))}</b><span>${esc(shorten(dd.message == null ? '' : typeof dd.message === 'object' ? JSON.stringify(dd.message) : dd.message, 300))}</span>${btns.length ? `<span class="mb">${T('buttons', { btns: esc(btns.join(', ')) })}</span>` : ''}</span>`
            + `<span class="ro">${esc(this._boxName(x.from))}</span></button>`;
        }).join('')}`
        : `<div class="muted pad">${T('nothing_found_home_assistant_keeps')}</div>`);
    },
    // ---- Impact / "Where is this used?" read-only cross-function dependency report (0.16.0) ----
    async _openImpact(key) {
      const m = this._model, n = m && m.nodes.get(key);
      if (!n) return;
      this._capture = null;
      this._dw.open('impact', { key });
      this._inspAt(key, 'uses');
      const d = this._$.drawer;
      d.hidden = false;
      const tok = this._impactTok = (this._impactTok || 0) + 1;
      const title = T('imp_title', { name: esc(n.name) });
      this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtitle">${title}</span>${helpBtn('where-used', T('imp_btn'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>${this._inspBarHtml(key, 'uses')}<div class="impact"><div class="muted pad">${T('imp_reading')}</div></div>`);
      this._fitLitbar && this._fitLitbar();

      const isDev = key.startsWith('device:');
      const devId = isDev ? key.slice(7) : null;
      const targets = new Set([key]);
      if (isDev) this._ents.filter((e) => e.device_id === devId).forEach((e) => targets.add(e.entity_id));
      const fset = new Set(this._data.functions);
      const fnsOf = (k) => {
        if (k.startsWith('device:')) { const dv = this._devMap.get(k.slice(7)); return ((dv && dv.labels) || []).filter((l) => fset.has(l)); }
        const e = this._entMap.get(k);
        return ((e && e.labels) || []).filter((l) => fset.has(l));
      };
      // 1. Functions holding this item
      const ownFns = [...new Set([...targets].flatMap(fnsOf))];
      // 2–6. what uses it anywhere in Home Assistant, from the uses engine (0.25.0, lib/uses.js): automations and scripts
      // (by name, or through an area, floor, label or its device), derived helpers reading it, the groups and scenes
      // holding it, Node-RED flows and dashboards
      const live = () => tok === this._impactTok && this._dw.state && this._dw.state.mode === 'impact' && this._dw.state.key === key;
      const read = await this._usesRead({ dash: true, live, cfg: this._ver ? (e) => this._store.asOfNow('cfg:' + e, 60000) : null });
      if (!read || !live()) return;
      const all = read.uses.ofAny([...targets]);
      const of = (kind) => all.filter((x) => x.kind === kind);
      const logicHits = of('logic').map((x) => ({ id: x.who, name: this._nameOf(x.who), roles: x.roles, via: x.via, fns: fnsOf(x.who) }));
      const groupHits = of('group').map((x) => ({ id: x.who, name: this._nameOf(x.who), fns: fnsOf(x.who) }));
      const helperHits = of('helper').map((x) => ({ id: x.who, name: this._nameOf(x.who), how: x.how, fns: fnsOf(x.who) }));
      const nrHits = of('nodered').map((x) => ({ name: x.name, tab: x.tab, roles: x.roles }));
      const dashHits = of('dashboard').map((x) => ({ id: x.who.slice(5), title: x.title, path: (read.dashboards.find((d) => 'dash:' + d.id === x.who) || {}).path }));

      const roleLbl = (r) => ({
        trigger: T('imp_role_trigger'), condition: T('imp_role_condition'),
        action: T('imp_role_action'), call: T('imp_role_call'), template: T('imp_role_template'),
      })[r] || r;
      const fnChips = (id, fns) => (fns.length
        ? fns.map((l) => `<button class="chip" data-act="go" data-label="${esc(l)}" data-key="${esc(id)}">${this._fnIconHtml(l)}${esc(this._fnName(l))}</button>`).join('')
        : `<span class="muted small">${T('imp_no_fn')}</span><button class="chip" data-act="impact-ha" data-key="${esc(id)}"><ha-icon icon="mdi:open-in-new"></ha-icon>${T('imp_open_ha')}</button>`);

      const summaryParts = [];
      if (ownFns.length) summaryParts.push(P('n_functions', ownFns.length));
      if (logicHits.length) summaryParts.push(P('n_automations_and_scripts', logicHits.length));
      if (groupHits.length + helperHits.length) summaryParts.push(P('n_helpers', groupHits.length + helperHits.length));
      if (nrHits.length) summaryParts.push(P('imp_n_nr', nrHits.length));
      if (dashHits.length) summaryParts.push(P('imp_n_dash', dashHits.length));
      // (0.37.2, N51) what couldn't be read is said: nothing found then isn't "nothing uses it", and more may use it
      const unread = read.looked && !read.looked.complete ? this._lookedMissed(read.looked) || T('hh_missed_some') : '';
      const sumText = summaryParts.length ? T('imp_summary', { parts: summaryParts.join(' · ') }) : unread ? T('imp_none_unread', { what: unread }) : T('imp_safe');
      const unreadNote = unread && summaryParts.length ? `<div class="dwarn imp-unread" role="status"><ha-icon icon="mdi:alert-outline"></ha-icon><div><p>${esc(T('imp_more_unread', { what: unread }))}</p></div></div>` : '';

      const secFns = ownFns.length
        ? `<div class="imp-sec"><h4>${T('imp_sec_fns')} (${ownFns.length})</h4><div class="imp-acts">${ownFns.map((l) => `<button class="chip" data-act="go" data-label="${esc(l)}" data-key="${esc(key)}">${this._fnIconHtml(l)}${esc(this._fnName(l))}</button>`).join('')}</div></div>` : '';
      const secLogic = logicHits.length
        ? `<div class="imp-sec"><h4>${T('imp_sec_logic')} (${logicHits.length})</h4>${logicHits.map((x) => `<div class="imp-row"><div class="imp-top"><span class="tag">${esc(this._tagOf(x.id))}</span><b>${esc(x.name)}</b><small>${esc(x.id)}</small></div><div class="imp-roles">${x.roles.map((r) => `<span class="imp-role">${esc(roleLbl(r))}</span>`).join('')}${x.via.length ? `<span class="imp-via">${esc(T('imp_via', { what: x.via.map((v) => this._impactVia(v)).join(', ') }))}</span>` : ''}</div><div class="imp-acts">${fnChips(x.id, x.fns)}</div></div>`).join('')}</div>` : '';
      const secGroups = groupHits.length
        ? `<div class="imp-sec"><h4>${T('imp_sec_groups')} (${groupHits.length})</h4>${groupHits.map((x) => `<div class="imp-row"><div class="imp-top"><span class="tag">${esc(this._tagOf(x.id))}</span><b>${esc(x.name)}</b><small>${esc(x.id)}</small></div><div class="imp-acts">${fnChips(x.id, x.fns)}</div></div>`).join('')}</div>` : '';
      const secHelpers = helperHits.length
        ? `<div class="imp-sec"><h4>${T('imp_sec_helpers')} (${helperHits.length})</h4>${helperHits.map((x) => `<div class="imp-row"><div class="imp-top"><span class="tag">${esc(this._tagOf(x.id))}</span><b>${esc(x.name)}</b><small>${esc(x.id)}</small></div><div class="imp-acts">${fnChips(x.id, x.fns)}</div></div>`).join('')}</div>` : '';
      const secNr = nrHits.length
        ? `<div class="imp-sec"><h4>${T('imp_sec_nr')} (${nrHits.length})</h4>${nrHits.map((x) => `<div class="imp-row"><div class="imp-top"><span class="tag">${T('node_red')}</span><b>${esc(x.name)}</b>${x.tab ? `<small>${esc(x.tab)}</small>` : ''}</div><div class="imp-roles">${x.roles.map((r) => `<span class="imp-role">${esc(roleLbl(r))}</span>`).join('')}</div></div>`).join('')}</div>` : '';

      const secDash = dashHits.length
        ? `<div class="imp-sec"><h4>${T('imp_sec_dash')} (${dashHits.length})</h4>${dashHits.map((x) => `<div class="imp-row"><div class="imp-top"><span class="tag">${T('imp_dash_tag')}</span><b>${esc(x.title)}</b></div><div class="imp-acts"><button class="chip" data-act="impact-dash" data-path="${esc(x.path || 'lovelace')}"><ha-icon icon="mdi:open-in-new"></ha-icon>${T('imp_dash_open')}</button></div></div>`).join('')}</div>` : '';

      this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtitle">${title}</span>${helpBtn('where-used', T('imp_btn'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + this._inspBarHtml(key, 'uses')
        + `<div class="impact"><div class="imp-sum"><span>${esc(sumText)}</span>${this._ver ? '' : `<button class="chip" data-act="imp-replace" data-ref="${esc(key)}"><ha-icon icon="mdi:swap-horizontal-bold"></ha-icon>${T('rep_btn')}</button>`}</div>${unreadNote}${secFns}${secLogic}${secHelpers}${secGroups}${secNr}${secDash}</div>`);
    },
    // what an automation reaches the item through: "the Garage area", "the Downstairs floor", "the Night label", "its device"
    _impactVia(ref) {
      const i = ref.indexOf(':'), kind = ref.slice(0, i), id = ref.slice(i + 1);
      if (kind === 'area') { const a = this._areaMap && this._areaMap.get(id); return T('imp_via_area', { name: (a && a.name) || id }); }
      if (kind === 'floor') { const f = this._floorMap && this._floorMap.get(id); return T('imp_via_floor', { name: (f && f.name) || id }); }
      if (kind === 'label') { const l = this._labelMap.get(id); return T('imp_via_label', { name: (l && l.name) || id }); }
      const d = this._devMap.get(id);
      return T('imp_via_device', { name: (d && (d.name_by_user || d.name)) || id });
    },
    _impactOpenHA(key) {
      const n = (this._model && this._model.nodes.get(key)) || this._mkNode(key, 'outside');
      this._openItem(n);
    },
    // the drawer: a labelled region beside the board; focus moves into it when it opens, back when it closes
    _watchDrawer() {
      const d = this._$.drawer;
      d.setAttribute('role', 'complementary');
      new MutationObserver(() => {
        const open = !d.hidden && !!d.firstElementChild, t = d.querySelector('.dtitle');
        if (t && d.getAttribute('aria-label') !== t.textContent) d.setAttribute('aria-label', t.textContent);
        if (open && !this._drawerOpen) {
          this._drawerOpen = true;
          const a = this.shadowRoot.activeElement;
          this._drawerFocusBack = a && !d.contains(a) ? a : null;
          // (0.37.0) opened by the selection, the panel leaves the focus where it is: on the boxes
          if (this._drawerNoFocus) { this._drawerNoFocus = false; this._drawerFocusBack = null; return; }
          this._clock.after('drawer-focus', 0, () => {
            if (d.hidden || !this._$.modal.hidden || d.contains(this.shadowRoot.activeElement)) return;
            const h = d.querySelector('.dtitle');
            if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
          });
        } else if (!open && this._drawerOpen) {
          this._drawerOpen = false;
          const back = this._drawerFocusBack && this._drawerFocusBack.isConnected ? this._drawerFocusBack : null, box = this._roveKey && this._els && this._els.get(this._roveKey);
          this._drawerFocusBack = null;
          const a = this.shadowRoot.activeElement;
          if (!a || a === d || d.contains(a) || a === this.shadowRoot.host) { if (back) back.focus({ preventScroll: true }); else if (box) box.focus({ preventScroll: true }); }
        }
      }).observe(d, { attributes: true, attributeFilter: ['hidden'], childList: true });
    },
    // dialogs: named, focus moves in and stays in, and goes back where it was when they close
    _watchModal() {
      const md = this._$.modal;
      new MutationObserver(() => {
        const open = !md.hidden && !!md.firstElementChild;
        const dlg = md.querySelector('.dlg');
        if (dlg && !dlg.hasAttribute('role')) {
          dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true');
          const h = dlg.querySelector('h3');
          if (h) { h.id = 'fbdlgtitle'; dlg.setAttribute('aria-labelledby', 'fbdlgtitle'); }
        }
        if (open && !this._modalOpen) {
          this._modalOpen = true;
          this._modalBack = this.shadowRoot.activeElement;
          this._clock.after('modal-focus', 60, () => { if (md.hidden) return; const f = md.querySelector('input:not([type=hidden]):not([disabled]), textarea, select, button.primary:not([disabled]), button.fbb-primary:not([disabled])') || md.querySelector('button'); if (f && !md.contains(this.shadowRoot.activeElement)) f.focus({ preventScroll: true }); });
        } else if (!open && this._modalOpen) {
          this._modalOpen = false;
          const was = this._modalBack, a = this.shadowRoot.activeElement, box = this._roveKey && this._els.get(this._roveKey);
          this._modalBack = null;
          // (0.39.0b10) whoever closed it may have put the focus where it belongs already: on what it just said, with its Undo
          if (a && !md.contains(a)) return;
          const back = was && was.isConnected ? was : sameAct(was, [this._$.drawer, this._$.page]);
          if (back) back.focus(); else if (box) box.focus();
        }
      }).observe(md, { attributes: true, attributeFilter: ['hidden'], childList: true });
      md.addEventListener('keydown', (e) => {
        if (e.key !== 'Tab' || md.hidden) return;
        const list = [...md.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea, select, [tabindex="0"], ha-selector')].filter((x) => x.offsetParent !== null);
        if (!list.length) return;
        const cur = this.shadowRoot.activeElement, i = list.indexOf(cur);
        if (e.shiftKey && (i <= 0)) { e.preventDefault(); list[list.length - 1].focus(); }
        else if (!e.shiftKey && (i === list.length - 1 || i < 0)) { e.preventDefault(); list[0].focus(); }
      });
    },

    // ---- making a test button or a monitor, and what a test can send
    // Add: something new in this function, something already in Home Assistant, a template, a recipe
    _addMenu(btn) {
      this._menu(btn, [
        { act: 'new-automation', icon: 'mdi:robot-outline', text: T('automation'), title: T('new_automation_in_this_function') },
        { act: 'new-script', icon: 'mdi:script-text-outline', text: T('script'), title: T('new_script_in_this_function') },
        { act: 'new-helper', icon: 'mdi:tune-variant', text: T('helper') + '…', title: T('new_helper_in_this_function') },
        { act: 'tw-open', icon: 'mdi:code-braces-box', text: T('add_tpl_helper'), title: T('tw_menu_t') },
        { sep: true },
        { act: 'add-existing', icon: 'mdi:link-variant-plus', text: T('add_existing'), title: T('bring_automations_scripts_helpers_or') },
        { act: 'recipes', icon: 'mdi:chef-hat', text: T('add_recipe'), title: T('rcp_t') },
      ], T('add_menu_h'));
    },
    // states worth offering for a simulated change: what the function's triggers wait for first
    _stateHints(n) {
      const st = this._hass.states[n.key], A = (st && st.attributes) || {}, out = new Set();
      (this._model ? this._model.edges : []).forEach((e) => { if (e.from === n.key) e.tfs.forEach((f) => (f.to || []).forEach((s) => out.add(s))); });
      const by = { binary_sensor: ['on', 'off'], cover: ['open', 'closed', 'opening', 'closing'], lock: ['locked', 'unlocked', 'jammed'], valve: ['open', 'closed'],
        light: ['on', 'off'], switch: ['on', 'off'], fan: ['on', 'off'], siren: ['on', 'off'], schedule: ['on', 'off'], person: ['home', 'not_home'],
        device_tracker: ['home', 'not_home'], media_player: ['playing', 'paused', 'idle', 'off'], vacuum: ['cleaning', 'docked', 'returning', 'idle'],
        alarm_control_panel: ['disarmed', 'armed_home', 'armed_away', 'armed_night', 'triggered'] };
      (by[n.domain] || []).forEach((s) => out.add(s));
      if (n.domain === 'climate') toList(A.hvac_modes).forEach((s) => out.add(s));
      if (n.domain === 'select' || n.domain === 'input_select') toList(A.options).forEach((s) => out.add(s));
      if (n.domain === 'input_boolean') ['on', 'off'].forEach((s) => out.add(s));
      if (n.domain === 'timer') ['idle', 'active', 'paused'].forEach((s) => out.add(s));
      if (n.domain === 'sun') ['above_horizon', 'below_horizon'].forEach((s) => out.add(s));
      if (n.domain === 'input_number' || n.domain === 'number') [A.min, A.max].forEach((s) => { if (s != null) out.add(String(s)); });
      if (st) out.add(st.state);
      return [...out].filter((s) => s != null && s !== '').map(String).slice(0, 30);
    },
    // what a test starts from: the data the function's own triggers and actions use
    _prefill(n, what) {
      const m = this._model, k = n.key;
      if (what === 'event' || what === 'mqtt') {
        for (const e of (m ? m.edges : [])) {
          if (e.from !== k || !e.trigs) continue;
          for (const t of e.trigs) {
            const node = t.t || {};
            if (what === 'event' && node.event_data && typeof node.event_data === 'object') return JSON.parse(JSON.stringify(node.event_data));
            if (what === 'mqtt' && node.payload != null) return String(node.payload);
          }
        }
        return what === 'mqtt' ? '' : {};
      }
      for (const e of (m ? m.edges : [])) {
        if (e.to !== k || !e.acts) continue;
        const a = e.acts.find((x) => x && x.data && typeof x.data === 'object');
        if (a) { const d = JSON.parse(JSON.stringify(a.data)); delete d.entity_id; return d; }
      }
      return { message: T('test_from_the_functions_board') };
    },
    // a notification button: the event a phone fires when it is pressed, as the function's own trigger waits for it
    _buttonEvent(n) {
      const id = n.key.slice(5);
      for (const e of (this._model ? this._model.edges : [])) {
        if (e.from !== n.key || !e.trigs) continue;
        for (const t of e.trigs) { const et = t.t && t.t.event_type; if (typeof et === 'string' && NOTIFY_EVENTS[et]) return { event_type: et, event_data: { [NOTIFY_EVENTS[et]]: id } }; }
      }
      return { event_type: 'mobile_app_notification_action', event_data: { action: id } };
    },
    async _scriptFields(k) {
      const cfg = await this._fetchConfig(k);
      const f = cfg && cfg.fields && typeof cfg.fields === 'object' ? cfg.fields : {};
      return Object.entries(f).map(([name, x]) => ({ name, type: 'selector', label: (x && x.name) || name, selector: (x && x.selector) || { text: {} },
        value: x && x.default !== undefined ? x.default : undefined, required: !!(x && x.required),
        hint: (x && (x.description || (x.example != null ? T('for_example', { stringify: typeof x.example === 'object' ? JSON.stringify(x.example) : x.example }) : ''))) || '' }));
    },
    // a kept test back into the fields it was made with
    _valsOf(spec, t) {
      if (t.kind === 'action') return Object.assign({}, t.data || {});
      if (t.kind === 'state') return { state: t.state };
      if (t.kind === 'event') return { event_data: t.event_data || {} };
      if (t.kind === 'mqtt') return { payload: t.payload };
      if (t.kind === 'notify') return { data: t.data || {} };
      if (t.kind === 'run') return t.target.startsWith('automation.') ? { check: !t.skip_condition } : Object.assign({}, t.variables || {});
      return {};
    },
    _fieldHTML(f, i, vals) {
      const v = vals && f.name in vals ? vals[f.name] : f.value, id = 'tf' + i;
      const lab = (inner) => `<label>${esc(f.label)}${inner}${f.hint ? `<span class="fh">${esc(f.hint)}</span>` : ''}</label>`;
      if (f.type === 'bool') return `<label class="chk"><input type="checkbox" name="${id}" ${v ? 'checked' : ''}>${esc(f.label)}</label>`;
      if (f.type === 'select') return lab(`<select name="${id}">${toList(f.options).map((o) => `<option ${String(o) === String(v) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`);
      if (f.type === 'number') {
        const at = (k, x) => (x != null && x !== '' ? ` ${k}="${esc(x)}"` : '');
        return lab(`<input type="number" name="${id}" value="${esc(v == null ? '' : v)}"${at('min', f.min)}${at('max', f.max)}${f.step != null ? at('step', f.step) : ' step="any"'}>`);
      }
      if (f.type === 'date' || f.type === 'time') return lab(`<input type="${f.type}" name="${id}" value="${esc(v || '')}"${f.type === 'time' ? ' step="1"' : ''}>`);
      if (f.type === 'object') return `<div class="selbox" data-f="${i}">${lab(`<textarea name="${id}" rows="4" spellcheck="false">${esc(toLoose(v))}</textarea>`)}</div>`;
      if (f.type === 'selector') return `<div class="selbox" data-f="${i}">${lab(`<input name="${id}" value="${esc(v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v)}">`)}</div>`;
      const opts = f.options && f.options.length ? `<datalist id="dl${i}">${f.options.map((o) => `<option value="${esc(o)}">`).join('')}</datalist>` : '';
      return lab(`<input name="${id}" value="${esc(v == null ? '' : v)}"${opts ? ` list="dl${i}"` : ''}>${opts}`);
    },
    // a test in a few words, for its button, its toast and the logbook
    _describeTest(t) {
      const who = this._boxName(t.target);
      switch (t.kind) {
        case 'action': {
          const s = t.service.split('.')[1], v = t.data || {};
          const verb = { turn_on: T('turn_on'), turn_off: T('turn_off'), toggle: T('toggle'), press: T('press_2'), increment: T('increment'), decrement: T('decrement'), reset: T('reset'),
            set_value: T('set'), select_option: T('set'), set_datetime: T('set'), start: T('start'), finish: T('finish'), cancel: T('cancel'), pause: T('pause') }[s] || t.service;
          const val = v.value != null ? ' to ' + v.value : v.option != null ? ' to ' + v.option : v.duration ? ' for ' + v.duration : (v.date || v.time) ? ' to ' + [v.date, v.time].filter(Boolean).join(' ') : '';
          return verb + ' ' + who + val;
        }
        case 'state': return T('simulated', { who, state: t.state });
        case 'event': return t.target.startsWith('nact:') ? T('press', { who }) : T('fire', { event_type: t.event_type });
        case 'mqtt': return T('publish_to', { topic: t.topic });
        case 'notify': return T('send_a_test_notification_with', { who });
        case 'run': return T('run', { who, extra: t.skip_condition ? T('without_its_conditions') : '' });
        default: return T('test_2');
      }
    },
    // a notification's templates, filled in by Home Assistant, as sending it from an automation would
    async _fillTemplates(v) {
      if (typeof v === 'string') { if (!TPL_RE.test(v)) return v; const r = await this._renderOnce(v); return r == null ? v : typeof r === 'string' ? r : JSON.stringify(r); }
      if (Array.isArray(v)) return Promise.all(v.map((x) => this._fillTemplates(x)));
      if (v && typeof v === 'object') { const out = {}; for (const [k, x] of Object.entries(v)) out[k] = await this._fillTemplates(x); return out; }
      return v;
    },
    _renderOnce(template) {
      return new Promise((resolve) => {
        let done = false, unsub = null;
        const fin = (v) => { if (done) return; done = true; this._clock.cancel(to); resolve(v); this._ha.drop(unsub); };
        unsub = this._haConn.subscribeMessage((msg) => fin(msg && !msg.error ? msg.result : null), { type: 'render_template', template, strict: false, report_errors: true, timeout: 3 }, { fallback: null }).then((u) => { if (!u) fin(null); return u; });
        const to = this._clock.deadline(4000, () => fin(null));
      });
    },
    // the open function's tool boxes, again from its layout (after adding, removing or undoing one)
    _syncTools() {
      const m = this._model;
      if (!m) return;
      [...m.nodes.keys()].filter((k) => k.startsWith('tool:')).forEach((k) => m.nodes.delete(k));
      m.edges = m.edges.filter((e) => e.role !== 'tool');
      this._toolNodes(m.label, m.nodes, m.edges);
    },
    _freeSpot(x, y, w, h) {
      const boxes = this._model ? [...this._model.nodes.values()] : [];
      const hit = (px, py) => boxes.some((o) => px < o.x + o.w + 16 && px + w + 16 > o.x && py < o.y + o.h + 12 && py + h + 12 > o.y);
      let px = Math.round(x), py = Math.round(y);
      for (let i = 0; i < 40 && hit(px, py); i++) py += h + 12;
      return { x: px, y: py };
    },
    _addTool(tool, near, w, h, text) {
      const label = this._model.label, L = this._layout(label), before = this._snap(label), c = this._center();
      L.tools = (L.tools || []).concat([tool]);
      const n = near && this._model.nodes.get(near);
      L.nodes['tool:' + tool.id] = tool.type === 'inject'
        ? this._freeSpot(n ? n.x - w - 70 : c.x - w / 2, n ? n.y : c.y, w, h)
        : this._freeSpot(n ? n.x : c.x - w / 2, n ? n.y + n.h + 30 : c.y - h / 2, w, h);
      this._save(); this._syncTools(); this._place(); this._render(); this._startMonitors();
      this._layoutStep(label, before, text);
      this._showBox('tool:' + tool.id);
    },
    _keepTest(test) { this._addTool({ id: uid(), type: 'inject', title: this._describeTest(test), test }, test.target, XW, 48, T('keep_a_test_on_the')); },
    _saveTool(id, test) {
      const label = this._model.label, L = this._layout(label), before = this._snap(label);
      L.tools = (L.tools || []).map((t) => (t.id === id ? Object.assign({}, t, { test, title: this._describeTest(test) }) : t));
      this._save(); this._syncTools(); this._place(); this._render();
      this._layoutStep(label, before, T('change_a_test_button'));
    },
    _addMonitor(spec) {
      this._addTool({ id: uid(), type: 'monitor', what: spec.what, topic: spec.topic, target: spec.target || null,
        title: spec.title || (spec.what === 'mqtt' ? T('mqtt_2') : T('events')) + spec.topic }, spec.target, 280, 176, T('add_a_monitor'));
    },
};
