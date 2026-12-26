// part: sandbox (ui/sandbox.js, which joins its files): the sandbox's tabs: the timeline, the states, Explore, coverage.
import { btn, condText, errText, esc, fmtDur, fmtDurLong, P, runCheck, Sandbox, sbxCoverage, sbxDoStep, sbxExplore, sbxSeek, sbxSeekOf, seekRule, seekSets, shorten, T, toList, tzParts, unhtml, tlFromSandbox } from '../../lib/index.js';

export const sandboxPartPanes = {
    _sbxText(e) {
      const nm = (k) => (k ? this._boxName(k) : ''), g = this._sbx, by = (x) => g && g.eng.log.find((y) => y.id === x);
      switch (e.kind) {
        case 'state': return { main: `${nm(e.key)} → ${this._fmtState(e.key, e.to)}`, sub: [e.from != null ? T('sbx_was', { s: this._fmtState(e.key, e.from) }) : '', e.by === 'you' ? T('sbx_by_you') : e.follows ? T('sbx_follows', { name: nm(e.follows) }) : (by(e.cause) && by(e.cause).kind === 'call' ? T('sbx_by', { name: nm(by(e.cause).key) }) : '')].filter(Boolean).join(' · ') };
        case 'did': return { main: e.text, sub: T('sbx_by_you') };
        case 'pause': return { main: e.text, sub: this._boxName(e.key) };
        case 'event': return { main: T('sbx_event_x', { type: e.text }), sub: e.by === 'you' ? T('sbx_by_you') : (by(e.cause) && by(e.cause).key ? T('sbx_by', { name: nm(by(e.cause).key) }) : '') };
        case 'trigger': return { main: T('sbx_triggered', { name: nm(e.key) }), sub: e.ent ? `${nm(e.ent)} → ${this._fmtState(e.ent, e.to)}` : e.text };
        case 'cond': return { main: `${e.text}: ${e.ok ? T('sbx_true') : T('sbx_false')}`, sub: e.why || '' };
        // (0.37.0rc3) in a person's words: what would be said, or the action by its name; its id stays in the small print
        case 'call': {
          const who = e.ents && e.ents.length ? e.ents.map(nm).join(', ') : '', d = e.data || {}, said = e.msg ? shorten(String(d.title || d.message || ''), 80) : '', sv = this._sbxSvc(e.svc);
          const main = e.msg && said ? T('sbx_would_say', { text: said }) : sv ? sv + (who ? ': ' + who : '') : `${e.svc}${who ? ' → ' + who : ''}`;
          return { main, sub: [e.msg || sv ? e.svc : '', e.msg ? T('sbx_msg') : e.unknown ? T('sbx_unknown') : nm(e.key)].filter(Boolean).join(' · ') };
        }
        case 'mqtt': return { main: `MQTT ${e.text}${e.payload ? ': ' + shorten(e.payload, 60) : ''}`, sub: e.by === 'you' ? T('sbx_by_you') : (by(e.cause) && by(e.cause).key ? T('sbx_by', { name: nm(by(e.cause).key) }) : '') };
        case 'run': return { main: `${nm(e.key)} · ${({ stopped: T('sbx_out_stopped'), cancelled: T('sbx_out_cancelled'), error: T('sbx_out_error') })[e.outcome] || T('sbx_out_finished')}`, sub: e.why || '' };
        case 'ask': return { main: e.text, sub: e.answer === undefined ? T('sbx_waiting_you') : T('sbx_you_said', { a: typeof e.answer === 'boolean' ? (e.answer ? T('sbx_true') : T('sbx_false')) : JSON.stringify(e.answer) }) };
        default: return { main: e.text || '', sub: '' };
      }
    },
    _renderSbx() {
      this._renderChecks(true);
      const g = this._sbx, d = this._$.drawer;
      if (!g || !this._sbxOn()) return;
      this._cmpStrip();
      const eng = g.eng, box = d.querySelector('.sbtl');
      // (0.37.0rc3) on a phone, one thing at a time is two views: what to do, and what came of it
      const sx = d.querySelector('.sbx'), split = !!this._compact && !this._sbxAllOn(), see = split && g.view === 'see';
      if (sx) { sx.classList.toggle('split', split); sx.classList.toggle('v-see', see); sx.classList.toggle('v-do', split && !see); }
      d.querySelectorAll('.sbviews [role="tab"]').forEach((b) => { const on = (b.dataset.v === 'see') === see; b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; });
      const ck = d.querySelector('.sbclock');
      // the sandbox clock: the day and the time to the second, how far it is from now, and the sun (0.11.1)
      if (ck) {
        const off = eng.now - g.rec.at, sun = eng.get('sun.sun');
        // (0.37.0rc3: and how far it has moved, in sight: it was only in the tip)
        const mins = Math.round(off / 6e4), far = mins < 1 ? `${Math.round(off / 1000)} s` : mins < 120 ? `${mins} min` : mins < 2880 ? `${Math.round(mins / 60)} h` : `${Math.round(mins / 1440)} d`;
        // (a phone's header has room for the time, not the day)
        const txt = this._sbxWhen(eng.now, !this._compact) + (off > 999 ? ' · ' + T('sbx_ahead', { d: far }) : '');
        if (ck.textContent !== txt) ck.textContent = txt;
        ck.title = T('sbx_clock_t', { d: off > 999 ? fmtDurLong(off) : '0 s', tz: eng.tz || '' }) + (sun ? ' · ' + (sun.state === 'above_horizon' ? T('sbx_sun_up') : T('sbx_sun_down')) : '');
      }
      const nx = d.querySelector('.sbnext'), due = eng.pending();
      if (nx) {
        nx.disabled = !due.length || g.busy;
        nx.textContent = due.length ? T('sbx_next', { label: due[0].label, d: fmtDur(due[0].at - eng.now) }) : T('sbx_nothing_due');
      }
      d.querySelectorAll('.sbctl button:not([data-act="sbx-sec"])').forEach((b) => { if (b !== nx) b.disabled = !!g.busy; });
      const dueBox = d.querySelector('.sbdue');
      // what's coming up, each a button that runs the clock to it
      if (dueBox) this._put(dueBox, due.length ? `<span class="muted">${T('sbx_due')}</span> ` + due.slice(0, 8).map((x) => `<button class="sbd" data-act="sbx-to" data-at="${x.at}" data-key="${x.at}|${esc(x.label)}" title="${esc(T('sbx_to_t', { t: this._sbxWhen(x.at) }))}">${esc(x.label)} · ${esc(fmtDur(x.at - eng.now))}</button>`).join('') : '');
      this._sbxJumps();
      const ask = d.querySelector('.sbask');
      // a run paused (step-through or a breakpoint): Step, or Continue
      const paused = [...eng.paused.keys()].map((lid) => eng.log.find((e) => e.id === lid)).filter(Boolean);
      if (ask) ask.innerHTML = paused.map((e) => `<div class="sbq sbpause"><ha-icon icon="mdi:pause-circle-outline"></ha-icon><span><b>${esc(this._boxName(e.key))}</b> · ${esc(e.text)}</span><button class="chip" data-act="sbx-stepone" data-id="${e.id}">${T('sbx_step')}</button><button class="chip" data-act="sbx-continue">${T('sbx_continue')}</button></div>`).join('')
        + g.asks.map((a, i) => `<div class="sbq"><ha-icon icon="mdi:account-question-outline"></ha-icon><span>${esc(a.q.text)}</span>${a.q.value
        ? `<input class="sbav" data-i="${i}" aria-label="${T('sbx_value')}"><button class="chip" data-act="sbx-ans" data-i="${i}">${T('sbx_use')}</button>`
        : `<button class="chip" data-act="sbx-ans" data-i="${i}" data-v="1">${T('sbx_true')}</button><button class="chip" data-act="sbx-ans" data-i="${i}" data-v="0">${T('sbx_false')}</button>`}</div>`).join('');
      // the last few things you did, to do again; and Undo (0.11.2)
      const rec = d.querySelector('.sbrec');
      if (rec) {
        const seen = new Set(), last = [];
        for (let i = g.rec.steps.length - 1; i >= 0 && last.length < 5; i--) { const st = g.rec.steps[i], t = unhtml(this._chkStepText(st)); if (st.op === 'behave' || seen.has(t)) continue; seen.add(t); last.push([i, t]); }
        this._put(rec, g.rec.steps.length ? `<span class="muted">${T('sbx_again')}</span>` + last.map(([i, t]) => `<button class="chip" data-act="sbx-again" data-i="${i}" data-key="again-${esc(t)}" title="${esc(T('sbx_again_t', { what: t }))}">${esc(shorten(t, 36))}</button>`).join('') + `<button class="chip" data-act="sbx-undo" title="${T('sbx_undo_t')}"><ha-icon icon="mdi:undo"></ha-icon>${T('sbx_undo')}</button>`
          // (0.37.0) what was just done can be kept as a check from here; the checks themselves are a tab of their own
          + (this._ver ? '' : `<button class="chip sbsave" data-act="chk-save" data-key="save" title="${T('chk_save_t')}"><ha-icon icon="mdi:content-save-check-outline"></ha-icon>${T('chk_save')}</button>`) : '');
        rec.querySelectorAll('button').forEach((b) => { b.disabled = !!g.busy; });
      }
      // how a replay from history compares, over the timeline
      const hp = d.querySelector('.sbhp');
      if (hp) { const h = this._sbxHistPane(); hp.hidden = !h || (g.tab || 'tl') !== 'tl'; this._put(hp, h); }
      // the tabs: the timeline, the states, the explorer, coverage
      d.querySelectorAll('.sbtabs [role="tab"]').forEach((b) => { const on = b.dataset.tab === (g.tab || 'tl'); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; });
      [['tl', '.sbtl'], ['st', '.sbst'], ['ex', '.sbex'], ['cov', '.sbcov'], ['chk', '.sbchk']].forEach(([k, q]) => { const p = d.querySelector(q); if (p) p.hidden = (g.tab || 'tl') !== k; });
      if (g.tab === 'st') this._sbxStates();
      if (g.tab === 'ex') this._sbxExPane();
      if (g.tab === 'cov') this._sbxCovPane();
      // (its checks say how each does on the configs as they are: asked once, kept until a config changes)
      if (g.tab === 'chk' && !this._ver) this._runChecks(g.label);
      this._sbxCovPaint();
      if (!box) return;
      const icon = { pause: 'mdi:pause-circle-outline', did: 'mdi:gesture-tap', mqtt: 'mdi:access-point', state: 'mdi:swap-horizontal', event: 'mdi:lightning-bolt-outline', trigger: 'mdi:play-circle-outline', cond: 'mdi:help-rhombus-outline', call: 'mdi:arrow-right-bold-outline', run: 'mdi:flag-checkered', wait: 'mdi:timer-sand', note: 'mdi:information-outline', ask: 'mdi:account-question-outline' };
      const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
      const fl = this._flow, fnum = new Map(fl ? fl.steps.map((s, i) => [s.e.id, i + 1]) : []);
      // a note about a problem the board knows (a trigger that starts both ways, 0.11.1) can be dismissed from here;
      // one dismissed, or ignored for good, isn't said again
      const off = this._ver ? new Set() : new Set((this._layout(this._data.ui.current).dismissed || []).map((x) => x.k));
      const log = eng.log.filter((e) => !(e.pk && off.has(e.pk)));
      // each thing you did starts with a sentence of what came of it
      const sums = new Map((g.acts || []).filter((a) => a.sum).map((a) => [a.a, a.sum]));
      const kept = this._sbxKeptNow();
      this._put(box, log.length ? log.map((e) => {
        const sum = sums.has(e.id) ? `<div class="sbsum" data-key="sum-${e.id}"><ha-icon icon="mdi:text-short"></ha-icon><span>${esc(sums.get(e.id))}</span></div>` : '';
        return sum + this._sbxRow(e, eng, g, fl, fnum, icon) + (g.sel === e.id && g.selYou && e.vars ? this._sbxVarsHtml(e) : '');
      }).join('') : `<div class="muted pad">${T('sbx_empty')}${kept ? `<p>${btn({ kind: 'secondary', act: 'sbx-redo', icon: 'mdi:replay', text: P('sbx_redo', kept.steps.length) })}</p>` : ''}</div>`);
      if (atEnd || !g.scrolled) { box.scrollTop = box.scrollHeight; g.scrolled = true; }
      this._paintFlow();
    },
    // one row of the timeline (0.37.0: a row of the board's one timeline, its kind and tone from lib/timeline.js; the
    // sandbox's own kind stays on it as a class where it says more: a press, a trigger, an MQTT message, a pause)
    _sbxRow(e, eng, g, fl, fnum, icon) {
      const t = this._sbxText(e), p = tzParts(e.t, eng.tz), tm = `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}:${String(p.s).padStart(2, '0')}`;
      const ic = e.kind === 'cond' ? (e.ok ? 'mdi:check-circle-outline' : 'mdi:close-circle-outline') : e.msg ? 'mdi:message-text-outline' : icon[e.kind] || 'mdi:circle-small';
      const partly = e.partly && e.partly.length ? `<span class="sbpart">${T('sbx_partly', { what: e.partly.map((x) => ({ states: T('sbx_reads_states'), closest: T('sbx_reads_places'), distance: T('sbx_reads_places'), state_translated: T('sbx_reads_translated') })[x] || T('sbx_reads_other')).join(', ') })}</span>` : '';
      const fn = fnum.get(e.id), inf = fl && e.id >= fl.act.a && e.id <= fl.act.b, row = tlFromSandbox(e), own = row.kind === e.kind ? '' : 'k-' + e.kind;
      // a note about a problem the board knows holds its own button, so it's a row that isn't pressed
      if (e.pk && !this._ver) return this._tlRowHtml(row, { plain: true, time: tm, icon: ic, main: t.main, cls: own, attrs: ` data-id="${e.id}"`,
        extra: `<span class="sbpk"><button data-act="sbx-pdis" data-k="${esc(e.pk)}" title="${T('sbx_pdis_t')}"><ha-icon icon="mdi:eye-off-outline"></ha-icon>${T('prob_dismiss')}</button></span>` });
      return this._tlRowHtml(row, { time: tm, lead: fn ? `<i class="fsn">${fn}</i>` : '', icon: ic, main: t.main, sub: t.sub, extra: partly, on: g.sel === e.id,
        cls: [own, inf ? 'fin' : ''].filter(Boolean).join(' '), attrs: ` data-act="sbx-pick" data-id="${e.id}"` });
    },
    // ---- the variables at the row you picked (0.11.2): the trigger, repeat, wait and response variables, as they were
    // (0.37.0rc3) under the row, so the list it was picked from stays; what started the run in words first, the
    // variables themselves folded under it when there are such words
    _sbxVarsHtml(e) {
      const tr = e.vars && e.vars.trigger, nm = (k) => this._boxName(k);
      const st = (x) => (x && typeof x === 'object' ? x.state : x);
      const words = !tr || typeof tr !== 'object' ? ''
        : tr.entity_id && (tr.to_state || tr.from_state) ? T('sbx_vars_state', { name: nm(tr.entity_id), from: st(tr.from_state) == null ? '—' : this._fmtState(tr.entity_id, st(tr.from_state)), to: st(tr.to_state) == null ? '—' : this._fmtState(tr.entity_id, st(tr.to_state)) })
          : tr.description ? T('sbx_vars_by', { what: tr.description }) : tr.platform ? T('sbx_vars_by', { what: tr.platform }) : '';
      const txt = JSON.stringify(e.vars, null, 2);
      return `<div class="sbvp" data-key="vars-${e.id}"><div class="sbvph"><b>${words ? esc(words) : T('sbx_vars_at')}</b><button class="chip" data-act="sbx-vars-close" title="${T('close')}" aria-label="${T('close')}"><ha-icon icon="mdi:close"></ha-icon></button></div>`
        + `<details class="sbvd"${words ? '' : ' open'}><summary>${T('sbx_vars_all')}</summary><pre class="sbvpre" tabindex="0" aria-label="${esc(T('sbx_vars_at'))}">${esc(txt)}</pre></details></div>`;
    },
    // ---- the states (0.11.2): every entity the sandbox holds that the function reads or shows, as it is here and in
    // your home; set one from here, or put it back
    _sbxStates() {
      const g = this._sbx, box = this._$.drawer.querySelector('.sbst');
      if (!g || !box) return;
      const eng = g.eng, m = this._model, nm = (k) => this._boxName(k), f = g.stf || 'all';
      const read = new Set(((g.ins && g.ins.ents) || []).map((x) => x.id));
      const ids = [...new Set([...read, ...[...m.nodes.keys()].filter((k) => !k.includes(':'))])].filter((k) => eng.get(k));
      const changed = (k) => eng.changed.has(k);
      const list = ids.filter((k) => (f === 'changed' ? changed(k) : f === 'read' ? read.has(k) : true)).sort((a, b) => (changed(b) - changed(a)) || nm(a).localeCompare(nm(b)));
      const attrs = (st) => Object.entries((st && st.attributes) || {}).filter(([a]) => !['friendly_name', 'icon', 'entity_picture'].includes(a));
      const val = (v) => (v != null && typeof v === 'object' ? JSON.stringify(v) : String(v));
      const rows = list.map((k) => {
        const here = eng.get(k), real = eng.real[k], ch = changed(k);
        const diff = attrs(here).filter(([a, v]) => !real || val((real.attributes || {})[a]) !== val(v));
        return `<details class="sbsr${ch ? ' ch' : ''}" data-key="${esc(k)}"><summary><span class="sbsn">${esc(nm(k))}</span><span class="sbsv">${esc(here.state)}</span>${ch ? `<span class="sbsw">${esc(real && String(real.state) === String(here.state) ? (diff.length ? P('sbx_st_attrs', diff.length) : '') : T('sbx_st_was', { s: real ? real.state : '—' }))}</span>` : ''}</summary>`
          + `<div class="sbsd"><code>${esc(k)}</code><button class="chip" data-act="sbx-st-set" data-k="${esc(k)}">${T('sbx_st_set')}</button>${ch ? `<button class="chip" data-act="sbx-st-reset" data-k="${esc(k)}">${T('sbx_st_reset')}</button>` : ''}</div>`
          + `<table class="sbsa"><tbody>${attrs(here).map(([a, v]) => `<tr${diff.some(([x]) => x === a) && ch ? ' class="ch"' : ''}><th>${esc(a)}</th><td>${esc(shorten(val(v), 120))}</td></tr>`).join('')}</tbody></table></details>`;
      });
      this._put(box, `<div class="sbsf"><label>${T('sbx_st_show')} <select class="sbstf" aria-label="${T('sbx_st_show')}"><option value="all"${f === 'all' ? ' selected' : ''}>${T('sbx_st_all')}</option><option value="changed"${f === 'changed' ? ' selected' : ''}>${T('sbx_st_changed')}</option><option value="read"${f === 'read' ? ' selected' : ''}>${T('sbx_g_read')}</option></select></label><span class="muted">${esc(P('sbx_st_n', list.length))}</span></div>` + (rows.join('') || `<div class="muted pad">${T('sbx_st_none')}</div>`));
    },
    // ---- the explorer (0.11.2): every thing you could do, each on its own from the start, and what looks wrong
    _sbxExPane() {
      const g = this._sbx, box = this._$.drawer.querySelector('.sbex');
      if (!g || !box) return;
      const x = g.ex, nm = (k) => this._boxName(k);
      if (!x) { this._put(box, `<div class="pad"><p class="muted">${T('sbx_ex_about')}</p><button class="chip primary" data-act="sbx-explore"><ha-icon icon="mdi:compass-outline"></ha-icon>${T('sbx_ex_go')}</button></div>`); return; }
      if (x.running) { this._put(box, `<div class="pad"><p>${esc(x.rule ? T('sbx_ex_seeking', { rule: x.rule, i: x.i || 0 }) : T('sbx_ex_running', { i: x.i || 0, n: x.n || '…' }))}</p><progress max="${x.n || 1}" value="${x.i || 0}" aria-label="${esc(T('sbx_ex_go'))}"></progress> <button class="chip" data-act="sbx-ex-stop">${T('sbx_ex_stop')}</button></div>`); return; }
      const flagText = (f) => {
        if (f.kind === 'never') return T('sbx_ex_never', { name: nm(f.id) });
        if (f.kind === 'cond_false') return T('sbx_ex_cond', { name: nm(f.id), c: f.cond.text || '' });
        if (f.kind === 'fight') return T('sbx_ex_fight', { name: nm(f.id), a: nm(f.a[0]), av: f.a[1], b: nm(f.b[0]), bv: f.b[1] });
        if (f.kind === 'rule') return T('sbx_ex_rule', { rule: this._ruleSays(f.x), how: this._ruleBroke(f.x, f.hit.r, { at: x.at, end: f.hit.until }) });
        if (f.kind === 'loop') return T('sbx_ex_loop', { what: x.runs[f.run].what });
        return T('sbx_ex_unknown', { svc: f.svc, name: nm(f.by) });
      };
      const flags = x.flags.map((f, i) => `<div class="sbxf k-${f.kind}" data-key="f${i}"><ha-icon icon="${f.kind === 'rule' ? 'mdi:ruler' : f.kind === 'fight' || f.kind === 'loop' ? 'mdi:alert-outline' : 'mdi:information-outline'}"></ha-icon><span>${esc(flagText(f))}${f.steps ? `<span class="sbxfs">${f.steps.filter((s, j, all) => s.op !== 'advance' || j < all.length - 1).map((s) => this._chkStepText(s)).join(' → ')}</span>` : ''}</span>${f.steps ? `<button class="chip" data-act="sbx-ex-steps" data-i="${i}">${T('sbx_ex_show')}</button>` : f.run != null ? `<button class="chip" data-act="sbx-ex-show" data-i="${f.run}">${T('sbx_ex_show')}</button>` : ''}</div>`).join('');
      const runs = x.runs.map((r, i) => `<tr data-key="r${i}"><td>${esc(r.what)}</td><td>${esc(r.started.map(nm).join(', ') || '—')}</td><td>${r.changes.length}</td><td><button class="chip" data-act="sbx-ex-show" data-i="${i}">${T('sbx_ex_show')}</button></td></tr>`).join('');
      this._put(box, `<div class="pad"><p><b>${esc(P('sbx_ex_done', x.runs.length))}</b> ${x.stopped ? esc(T('sbx_ex_stopped')) : ''}</p>${flags ? `<h4 class="sbexh">${esc(P('sbx_ex_flags', x.flags.length))}</h4>` + flags : `<p class="muted">${T('sbx_ex_clean')}</p>`}${x.held ? `<p class="sbxheld">${x.held.n ? P('sbx_ex_held', x.held.n, { tried: x.held.tried }) : ''}</p>` : x.rules ? '' : `<p class="muted">${T('sbx_ex_norules')} ${btn({ kind: 'text', act: 'rules-edit', icon: 'mdi:ruler', data: { add: '1' }, text: T('chk_rule_add') })}</p>`}<details class="sbexr"><summary>${esc(P('sbx_ex_tries', x.runs.length))}</summary><table class="sbsa"><thead><tr><th>${T('sbx_ex_did')}</th><th>${T('sbx_ex_started')}</th><th>${T('sbx_ex_changed')}</th><th></th></tr></thead><tbody>${runs}</tbody></table></details><button class="chip" data-act="sbx-explore"><ha-icon icon="mdi:refresh"></ha-icon>${T('sbx_ex_again')}</button></div>`);
    },
    async _sbxExplore() {
      const g = this._sbx;
      if (!g || (g.ex && g.ex.running)) return;
      g.ex = { running: true, i: 0, n: 0 };
      g.exStop = false;
      this._renderSbx();
      // each try: a new engine from the same start; nothing is asked (a question is answered no, and said)
      const mk = () => new Sandbox(Object.assign({}, g.opts, { onLog: null, onPause: null, ask: () => Promise.resolve(false) }));
      let out;
      try {
        out = await sbxExplore(mk, { max: 200, stopped: () => g.exStop || this._sbx !== g, onProgress: (i, n) => { g.ex.i = i; g.ex.n = n; if (this._sbx === g && g.tab === 'ex') this._sbxExPane(); } });
        await this._sbxSeekRules(g, mk, out);
      } catch (e) { this._toast(T('sbx_ex_failed', { e: errText(e) })); g.ex = null; this._renderSbx(); return; }
      if (this._sbx !== g) return;
      g.ex = Object.assign(out, { running: false, stopped: g.exStop });
      this._renderSbx();
    },
    // (0.39.0) and a way to break each of the function's rules (its saved checks hold them): several things done, one after
    // another, with waits between them (lib/sandbox/seek.js). What it found is a flag like the others; one it found no way to
    // break is counted, with how many scenarios it tried. (How many times something should happen is said of its own scenario:
    // any other has another right number)
    async _sbxSeekRules(g, mk, out) {
      const rules = this._ver ? [] : this._rulesOf(g.label).filter((x) => x.k !== 'times'), stopped = () => g.exStop || this._sbx !== g, held = { n: 0, tried: 0 };
      out.rules = rules.length; out.at = g.opts.now;
      if (!rules.length) return;
      const with1 = sbxSeekOf(g.opts.items.map((x) => x.cfg), g.opts.tz), found = [];
      for (const x of rules) {
        if (stopped()) return;
        Object.assign(g.ex, { rule: this._ruleSays(x), i: 0, n: 400 });
        const r = await sbxSeek(mk, seekRule(x), Object.assign({ max: 400, budget: Math.max(2000, 10000 / rules.length), sets: seekSets(x, g.opts.states), stopped, breathe: () => this._clock.sleep(0), onProgress: (i, n) => { g.ex.i = i; g.ex.n = n; if (this._sbx === g && g.tab === 'ex') this._sbxExPane(); } }, with1));
        if (r.found) found.push({ kind: 'rule', x, hit: r.found.hit, steps: r.found.steps }); else { held.n++; held.tried = Math.max(held.tried, r.tried); }
      }
      out.flags = found.concat(out.flags);
      if (held.n) out.held = held;
    },
    // what broke a rule, played: Save as a check then offers that rule
    async _sbxExSteps(i) {
      const g = this._sbx, f = g && g.ex && g.ex.flags && g.ex.flags[i];
      if (!f || !f.steps) return;
      await this._sbxRewind(0);
      await this._sbxDo(async (e) => { for (const s of f.steps) { this._sbxRec(s); await sbxDoStep(e, s); } });
      g.tab = 'tl';
      this._renderSbx();
    },
    // one of the explorer's tries, shown in the sandbox: back to the start, the same step, the clock on as it went
    async _sbxExShow(i) {
      const g = this._sbx, r = g && g.ex && g.ex.runs[i], e = g && g.ex && g.ex.engs[i];
      if (!r) return;
      await this._sbxRewind(0);
      // the same start, so the same step (a press keeps its time) and the clock run on as far as it went
      const ms = e ? e.now - g.eng.now : 0;
      await this._sbxStep(Object.assign({}, r.step));
      if (ms > 0 && r.step.op !== 'advance') await this._sbxStep({ op: 'advance', ms });
      g.tab = 'tl';
      this._renderSbx();
    },
    // ---- coverage (0.11.2): what the function's saved checks reach (and, ticked, what you've done here)
    async _sbxCovRun() {
      const g = this._sbx, label = this._data.ui.current;
      if (!g) return;
      g.cov = { running: true };
      this._renderSbx();
      const checks = this._checksOf(label);
      const items = g.opts.items, engs = [];
      for (const c of checks) {
        try { const r = await runCheck(c, Object.assign({}, g.opts, { items, onLog: null, onPause: null })); if (r.eng) engs.push(r.eng); } catch (e) { /* a check that can't run shows in Problems */ }
      }
      if (this._sbx !== g) return;
      g.cov = { running: false, n: engs.length, engs };
      this._renderSbx();
    },
    _sbxCovList() {
      const g = this._sbx;
      if (!g || !g.cov || g.cov.running) return null;
      const engs = g.cov.engs.concat(g.covMine ? [g.eng] : []);
      return sbxCoverage(engs, g.opts.items.filter((x) => !x.outside), (k, x) => (k === 'trigger' ? this._trigWords(x) : k === 'cond' ? condText(x, (y) => this._boxName(y)) : k === 'option' ? T('sbx_cov_option') : k === 'branch' ? '' : this._actText(x)));
    },
    _trigWords(t) {
      const p = t.trigger || t.platform || '';
      const who = toList(t.entity_id || (t.target && t.target.entity_id)).map((x) => this._boxName(String(x))).join(', ');
      return [p, who, t.to != null ? '→ ' + toList(t.to).join('/') : '', t.at != null ? toList(t.at).join(', ') : ''].filter(Boolean).join(' ');
    },
    _sbxCovPane() {
      const g = this._sbx, box = this._$.drawer.querySelector('.sbcov');
      if (!g || !box) return;
      const nChecks = this._checksOf(this._data.ui.current).length;
      const head = `<div class="sbsf"><button class="chip" data-act="sbx-cov-run"><ha-icon icon="mdi:refresh"></ha-icon>${T('sbx_cov_go')}</button><label class="sbcb"><input type="checkbox" class="sbcovmine"${g.covMine ? ' checked' : ''}>${T('sbx_cov_mine')}</label></div>`;
      if (!g.cov) { this._put(box, head + `<p class="muted pad">${esc(nChecks ? P('sbx_cov_about', nChecks) : T('sbx_cov_none'))}</p>`); return; }
      if (g.cov.running) { this._put(box, head + `<p class="muted pad">${T('sbx_cov_running')}</p>`); return; }
      const list = this._sbxCovList(), by = new Map();
      list.forEach((x) => { if (!by.has(x.id)) by.set(x.id, []); by.get(x.id).push(x); });
      const mark = (x) => (x.kind === 'cond' ? (x.t && x.f ? ['ok', T('sbx_cov_both')] : x.t ? ['part', T('sbx_cov_true')] : x.f ? ['part', T('sbx_cov_false')] : ['no', T('sbx_cov_never')]) : x.hit ? ['ok', T('sbx_cov_hit')] : ['no', T('sbx_cov_never')]);
      const kindW = { trigger: T('sbx_cov_k_trigger'), cond: T('sbx_cov_k_cond'), action: T('sbx_cov_k_action'), option: T('sbx_cov_k_option'), branch: T('sbx_cov_k_branch') };
      const all = list.length, done = list.filter((x) => mark(x)[0] === 'ok').length;
      const sec = [...by].map(([id, xs]) => {
        const n = xs.filter((x) => mark(x)[0] === 'ok').length;
        return `<details class="sbcv" data-key="${esc(id)}"${n < xs.length ? ' open' : ''}><summary><b>${esc(this._boxName(id))}</b> <span class="muted">${n}/${xs.length}</span></summary><ul>${xs.map((x) => { const [c, w] = mark(x); return `<li class="cv-${c}" data-key="${esc(x.path)}"><span class="cvk">${esc(kindW[x.kind] || x.kind)}${x.branch ? ' ' + esc(x.branch) : ''}</span> ${esc(x.text || '')} <span class="cvw">${esc(w)}</span></li>`; }).join('')}</ul></details>`;
      }).join('');
      this._put(box, head + `<p class="pad"><b>${esc(T('sbx_cov_sum', { done, all, n: g.cov.n }))}</b></p>` + sec);
    },
    // on the board, while Coverage is open: an automation or script nothing reached is marked
    _sbxCovPaint() {
      const g = this._sbx, on = g && g.tab === 'cov' && g.cov && !g.cov.running;
      const none = new Set();
      if (on) { const by = new Map(); this._sbxCovList().forEach((x) => { const v = by.get(x.id) || 0; by.set(x.id, v + (x.hit ? 1 : 0)); }); by.forEach((v, k) => { if (!v) none.add(k); }); }
      this._$.board.querySelectorAll('.node').forEach((n) => n.classList.toggle('uncov', none.has(n.dataset.key)));
    },
};
