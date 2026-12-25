// part: wizard (ui/wizard.js, which joins its files): the person's answers: a click, a choice, something typed, taken into the spec.
import { OFFSET_MAX, SUN_OFFSET_MAX, T, norm, tplCleanSpec, tplCompile, tplFields, tplGoalOf, tplReadOffset } from '../../lib/index.js';
import { WEEK, COMMON_STATES, isNum, toCrow } from './words.js';

// the service an action most likely calls, by what the entity offers
const SVC_GUESS = {
  turn_on: ['turn_on', 'open_cover', 'lock'], turn_off: ['turn_off', 'close_cover', 'unlock'],
  lock: ['lock', 'turn_on'], unlock: ['unlock', 'turn_off'],
  open_cover: ['open_cover', 'turn_on'], close_cover: ['close_cover', 'turn_off'], stop_cover: ['stop_cover'],
  set_value: ['set_value'], set_level: ['turn_on'], set_cover_position: ['set_cover_position'],
  select_option: ['select_option'], press: ['press', 'turn_on'],
  disarm: ['alarm_disarm', 'turn_off', 'turn_on'], arm_away: ['alarm_arm_away', 'turn_on'],
  arm_home: ['alarm_arm_home', 'turn_on'], arm_night: ['alarm_arm_night', 'turn_on'],
  arm_vacation: ['alarm_arm_vacation', 'turn_on'], arm_custom_bypass: ['alarm_arm_custom_bypass', 'turn_on'],
  trigger: ['alarm_trigger', 'turn_on'],
  start: ['start', 'turn_on'], stop: ['stop', 'turn_off'], pause: ['pause'],
  return_to_base: ['return_to_base', 'turn_off'], clean_spot: ['clean_spot', 'turn_on'],
  locate: ['locate', 'turn_on'], set_fan_speed: ['set_fan_speed'],
};
const fromCrow = (c) => {
  if (!c) return null;
  if (c.kind === 'group') return { kind: 'group', op: c.op === 'or' ? 'or' : 'and', items: (c.items || []).map(fromCrow).filter(Boolean) };
  if (c.kind === 'state') {
    const id = String(c.id || '').trim(), st = String(c.state || '').trim();
    if (!id || !st) return null;
    return c.not ? { kind: 'state', id, state: st, not: true } : [id, st];
  }
  return c;
};

export const wizardPartAnswers = {

    // ---- the person's answers
    _twBy(by) {
      this._twSet((s) => {
        if (by === 'entities') {
          const keep = s.src.by === 'entity' && s.src.id ? [s.src.id] : [];
          s.src = { by: 'entities', ids: keep };
          if (s.combine === 'value') s.combine = 'average';
        } else s.src = { by, id: '', domain: by === 'domain' ? 'light' : undefined };
        delete s.only;
      });
    },
    _twSinceDefault(id) {
      const st = id && this._hass.states[id];
      const cur = st && !['unavailable', 'unknown', ''].includes(String(st.state)) ? String(st.state) : '';
      const def = cur || (COMMON_STATES[(id || '').split('.')[0]] || [])[0] || '';
      return def ? [def] : [];
    },
    _twEnt(id, one) {
      const tw = this._tsw;
      if (tw.goal === 'words' && one && tw.spec.src.id !== id) {
        tw.spec = tplCleanSpec(Object.assign({}, tw.spec, { src: { by: 'entity', id } }));
        this._twRowsFor(id);
        this._twRows();
        return;
      }
      this._twSet((s) => {
        if (one) {
          const picked = s.src.id === id ? '' : id;
          s.src = { by: 'entity', id: picked };
          if (tw.goal === 'since' && picked) s.state = this._twSinceDefault(picked);
        } else {
          const ids = new Set(s.src.ids || []);
          if (ids.has(id)) ids.delete(id); else ids.add(id);
          s.src = { by: 'entities', ids: [...ids] };
        }
      });
    },
    _twState(st) {
      this._twSet((s) => {
        const cur = new Set(s.state || []);
        if (cur.has(st) && cur.size > 1) cur.delete(st); else cur.add(st);
        s.state = [...cur];
      });
    },
    _twCombine(c) { this._twSet((s) => { s.combine = c; }); },
    _twMissing(mm) { this._twSet((s) => { s.missing = mm; }); },
    _twCmpOff() { this._twSet((s) => { delete s.cmp; }); },
    _twCrows() { const tw = this._tsw; this._twSet((s) => { s.src = { by: 'conds', conds: tw.crows.map(fromCrow).filter(Boolean) }; }); },
    _twSyncTrigs() { const tw = this._tsw; if (tw.mode === 'custom') this._twChanged(false); else this._twSet((s) => { s.triggers = tw.trigs.slice(); }); },
    _twSyncAttrs() { const tw = this._tsw; if (tw.mode === 'custom') this._twChanged(false); else this._twSet((s) => { s.extraAttrs = tw.attrs.filter((x) => x[0] && x[1]); }); },
    _twMrows() {
      const tw = this._tsw;
      this._twSet((s) => { s.src = { by: 'message', parts: tw.mrows.map((p) => (p.kind === 'text' ? (p.text ? { text: p.text } : null) : (p.id ? { id: p.id.trim(), attr: (p.attr || '').trim() || undefined } : null))).filter(Boolean) }; });
    },
    _twMode(v) {
      const tw = this._tsw;
      if (!tw) return;
      if (v === 'customize') {
        const made = this._twMade();
        if (made) {
          tw.customState = made.state || '';
          tw.customAvail = tw.availOverride || made.availability || '';
          tw.customIcon = tw.icon || '';
          tw.customType = made.type || 'text';
          tw.typeAuto = false;
          tw.customYaml = !!made.yaml;
          if (made.triggers) tw.trigs = made.triggers.map((x) => Object.assign({}, x));
          else if (made.trigger) tw.trigs = [Object.assign({}, made.trigger)];
        }
        tw.mode = 'custom';
      } else if (v !== 'custom' && tw.mode === 'custom' && (tw.customState || '').trim()) {
        // (0.37.0) back to the questions: with what was written, when it's a template they make; else it stays Jinja
        const cur = tw.spec ? tplCompile(tw.spec) : null;
        const same = cur && norm(cur.state) === norm(tw.customState) && norm((tw.availOverride || cur.availability) || '') === norm(tw.customAvail || '');
        // (the questions show at once; the answers follow when the template reads as one of theirs, unless one was
        // given meanwhile; the Jinja is kept under Custom Jinja either way)
        tw.mode = 'guided';
        if (same) { this._twChanged(true); return; }
        const was = tw.spec;
        this._twRead(tw.customState, tw.customAvail).then((spec) => {
          if (this._tsw !== tw || tw.mode !== 'guided' || tw.spec !== was) return;
          if (!spec) { this._toast(T('tw_cant_answers')); return; }
          Object.assign(tw, this._twSpecRows(spec), { spec, goal: tplGoalOf(spec), goalOpen: false, availOverride: '' });
          this._twChanged(true);
        });
        this._twChanged(true);
        return;
      } else {
        tw.mode = v === 'custom' ? 'custom' : 'guided';
      }
      this._twChanged(true);
    },
    // the rows a spec's answers are shown as (several things, a sentence's parts, words for states, bands for a number)
    _twSpecRows(spec) {
      return {
        wmode: spec && spec.bands ? 'bands' : spec && spec.combine === 'text' ? 'text' : 'words',
        crows: spec && spec.src.conds ? spec.src.conds.map(toCrow) : [{ kind: 'state', id: '', state: 'on', not: false }],
        mrows: spec && spec.src.parts ? spec.src.parts.map((p) => (p.text !== undefined ? { kind: 'text', text: p.text } : { kind: 'value', id: p.id, attr: p.attr || '' })) : [{ kind: 'text', text: '' }, { kind: 'value', id: '', attr: '' }],
        wrows: spec && spec.words ? spec.words.map((w) => [...w]) : [],
        brows: spec && spec.bands ? spec.bands.map((b) => [String(b[0]), b[1]]) : [],
      };
    },
    _twAct(a, el) {
      const tw = this._tsw;
      if (!tw) return;
      const v = el.dataset.v;
      if (a === 'showall') { tw.showAll = true; this._twDraw(); return; }
      if (a === 'ctype') {
        tw.typeAuto = false;
        if (v === 'action') { tw.kind = 'button'; tw.customType = 'action'; }
        else { if (tw.kind === 'button') tw.kind = null; tw.customType = v; }
        this._twChanged(true);
        return;
      }
      if (a === 'attr-add') { tw.attrs.push(['', '']); this._twSyncAttrs(); return; }
      if (a === 'attr-del') { tw.attrs.splice(+el.dataset.i, 1); this._twSyncAttrs(); return; }
      if (a === 'trig-add') { tw.trigs.push({ trigger: 'state', entity_id: '', to: '' }); this._twSyncTrigs(); return; }
      if (a === 'trig-del') { tw.trigs.splice(+el.dataset.i, 1); this._twSyncTrigs(); return; }
      if (!tw.spec) return;
      if (a === 'num') this._twSet((s) => { if (v) { s.num = { op: 'lt', value: 20 }; } else delete s.num; });
      else if (a === 'unit') this._twSet((s) => { s.unit = v; });
      else if (a === 'dir') this._twSet((s) => { s.dir = v; });
      else if (a === 'out') this._twSet((s) => { s.out = v; this._twOffKeep(s); });
      else if (a === 'since-any') this._twSet((s) => { s.state = []; });
      else if (a === 'since-state') this._twSet((s) => { const c = new Set(s.state || []); if (c.has(el.dataset.st)) c.delete(el.dataset.st); else c.add(el.dataset.st); s.state = [...c]; });
      else if (a === 'scale') this._twSet((s) => {
        const mul = +el.dataset.mul, add = +el.dataset.add;
        if (mul === 1 && add === 0) delete s.scale;
        else { s.scale = { mul, add }; if (s.round === undefined) s.round = 1; }
      });
      else if (a === 'day') this._twSet((s) => { const d = new Set(s.days && s.days.length ? s.days : WEEK); const n = +v; if (d.has(n) && d.size > 1) d.delete(n); else d.add(n); s.days = [...d]; });
      else if (a === 'month') this._twSet((s) => { const m = new Set(s.months || []); const n = +v; if (m.has(n)) m.delete(n); else m.add(n); s.months = [...m]; });
      else if (a === 'weekend') this._twSet((s) => { if (s.weekend) delete s.weekend; else s.weekend = { from: '23:00', to: '08:00' }; });
      else if (a === 'op') this._twSet((s) => { s.op = v; });
      else if (a === 'neg') this._twSet((s) => { s.neg = !s.neg; });
      else if (a === 'pick') this._twSet((s) => { if (v === 'all') delete s.pick; else s.pick = v; });
      else if (a === 'sort') this._twSet((s) => { if (v === 'name') delete s.sortBy; else s.sortBy = v; });
      else if (a === 'math') this._twSet((s) => { if (v === 'sub') delete s.mathOp; else s.mathOp = v; });
      else if (a === 'swap') this._twSet((s) => {
        if (s.src.by === 'entities' && s.src.ids.length === 2) {
          s.src.ids = [s.src.ids[1], s.src.ids[0]];
          if (Array.isArray(s.src.attrs) && s.src.attrs.length === 2) s.src.attrs = [s.src.attrs[1], s.src.attrs[0]];
        }
      });
      else if (a === 'ex-del') this._twSet((s) => { s.exclude = (s.exclude || []).filter((x) => x !== v); });
      else if (a === 'src-tog') this._twSet((s) => {
        if (s.src.by === 'domain') {
          const ds = (s.src.domains || [s.src.domain]).filter((x) => x !== v);
          if (ds.length > 1) s.src = { by: 'domain', domains: ds }; else s.src = { by: 'domain', domain: ds[0] || 'light' };
        } else {
          const ids = (s.src.ids || [s.src.id]).filter((x) => x !== v);
          if (ids.length > 1) s.src = { by: s.src.by, ids }; else s.src = { by: s.src.by, id: ids[0] || '' };
        }
      });
      else if (a === 'crow-add') {
        const row = { kind: 'state', id: '', state: 'on', not: false };
        if (el.dataset.g != null) { const g = tw.crows[+el.dataset.g]; if (g && g.kind === 'group') g.items.push(row); }
        else tw.crows.push(row);
        this._twCrows();
      } else if (a === 'grp-add') {
        tw.crows.push({ kind: 'group', op: tw.spec.op === 'or' ? 'and' : 'or', items: [{ kind: 'state', id: '', state: 'on', not: false }] });
        this._twCrows();
      } else if (a === 'crow-del') {
        if (el.dataset.g != null) { const g = tw.crows[+el.dataset.g]; if (g && g.kind === 'group') g.items.splice(+el.dataset.i, 1); }
        else { tw.crows.splice(+el.dataset.i, 1); if (!tw.crows.length) tw.crows.push({ kind: 'state', id: '', state: 'on', not: false }); }
        this._twCrows();
      }
      else if (a === 'mrow-add') { tw.mrows.push(v === 'text' ? { kind: 'text', text: '' } : { kind: 'value', id: '', attr: '' }); this._twMrows(); }
      else if (a === 'mrow-del') { tw.mrows.splice(+el.dataset.i, 1); this._twMrows(); }
    },
    _twAct2(a, el) {
      const tw = this._tsw;
      if (!tw) return;
      const v = el.dataset.v;
      if (a === 'kind') { tw.kind = v; this._twChanged(true); return; }
      if (a === 'act-clear') { delete tw.acts[v]; this._twChanged(false); return; }
      if (a === 'act-steps') {
        // what the entity and its action made so far, as steps to go on from
        const cur = tw.acts[v] || {}, built = cur.id ? this._twHelper() : null;
        const have = built && built.flow && Array.isArray(built.flow[v]) ? built.flow[v] : [];
        tw.acts[v] = { raw: JSON.parse(JSON.stringify(have)) };
        this._twChanged(false);
        return;
      }
      if (!tw.spec) return;
      if (a === 'sun') this._twSet((s) => { s.event = v; });
      else if (a === 'rem-to') this._twSet((s) => { s.to = v || undefined; });
      else if (a === 'rem-keep') { tw.remKeep = v; this._twSet((s) => { s.keep = v; this._twOffKeep(s); }); }
      else if (a === 'rm-mode') this._twSet((s) => { if (v === 'remember') delete s.mode; else s.mode = v; });
      else if (a === 'rm-kind') this._twSet((s) => { if (v === 'sensor') delete s.outKind; else s.outKind = v; });
    },
    // an action's entity typed: its service guessed from what that entity offers
    _twActSet(k, part, v) {
      const tw = this._tsw, a = Object.assign({}, tw.acts[k] || {});
      if (part === 'id') {
        a.id = v.trim();
        const svcs = Object.keys((this._hass.services || {})[a.id.split('.')[0]] || {});
        if (!a.service || !svcs.includes(a.service)) a.service = (SVC_GUESS[k] || []).find((x) => svcs.includes(x)) || '';
      } else a.service = v;
      tw.acts[k] = a;
      this._twChanged(false);
    },
    _twRowAdd() {
      const tw = this._tsw;
      if (tw.wmode === 'words') tw.wrows.push(['', '']);
      else { const last = tw.brows.length ? +tw.brows[tw.brows.length - 1][0] : 0; tw.brows.push([String((isNum(last) ? last : 0) + 10), '']); }
      this._twRows();
    },
    _twRowDel(i) {
      const tw = this._tsw;
      (tw.wmode === 'words' ? tw.wrows : tw.brows).splice(i, 1);
      this._twRows();
    },
    _twWmode(v) {
      const tw = this._tsw;
      tw.wmode = v;
      if (v === 'bands' && !tw.brows.length) { tw.brows = [['20', T('tw_b_low')], ['80', T('tw_b_ok')]]; tw.spec.top = tw.spec.top || T('tw_b_high'); }
      if (v === 'words' && !tw.wrows.length) tw.wrows = [['on', 'On'], ['off', 'Off']];
      this._twRows();
    },

    _twCondTarget(key) {
      const tw = this._tsw, gm = key.match(/^g(\d+)_(\d+)$/);
      if (gm) { const g = tw.crows[+gm[1]]; return g && g.items ? g.items[+gm[2]] : null; }
      return tw.crows[+key] || null;
    },
    _twChange(t) {
      const tw = this._tsw;
      if (!tw || !t || !t.name || !t.name.startsWith('tw_')) return false;
      const v = t.value;
      if (t.name === 'tw_pick_one') {
        const id = typeof v === 'string' ? v : '';
        if (tw.goal === 'words' && id && tw.spec.src.id !== id) { tw.spec = tplCleanSpec(Object.assign({}, tw.spec, { src: { by: 'entity', id } })); this._twRowsFor(id); this._twRows(); return true; }
        this._twSet((s) => { s.src = { by: 'entity', id }; if (tw.goal === 'since' && id) s.state = this._twSinceDefault(id); });
      }
      else if (t.name === 'tw_pick_many') this._twSet((s) => { s.src = { by: 'entities', ids: Array.isArray(v) ? v : [] }; });
      else if (t.name === 'tw_src_ids') this._twSet((s) => { const ids = Array.isArray(v) ? v : v ? [v] : []; s.src = ids.length > 1 ? { by: s.src.by, ids } : { by: s.src.by, id: ids[0] || '' }; delete s.only; });
      else if (t.name === 'tw_trigs') { tw.trigs = Array.isArray(v) ? v : []; tw.trigsRaw = true; this._twSyncTrigs(); }
      else if (/^tw_araw_[a-z_]+$/.test(t.name)) { tw.acts[t.name.slice(8)] = { raw: Array.isArray(v) ? v : v ? [v] : [] }; this._twChanged(false); }
      else if (t.name === 'tw_src_id') this._twSet((s) => { if (s.src.by === 'domain') { delete s.src.domains; s.src.domain = v; } else { delete s.src.ids; s.src.id = v; } delete s.only; });
      else if (t.name === 'tw_src_add') {
        if (v) this._twSet((s) => {
          if (s.src.by === 'domain') { const ds = [...new Set([...(s.src.domains || [s.src.domain]), v])]; s.src = { by: 'domain', domains: ds }; }
          else { const ids = [...new Set([...(s.src.ids || (s.src.id ? [s.src.id] : [])), v])]; s.src = { by: s.src.by, ids }; }
        });
        t.value = '';
      }
      else if (t.name === 'tw_dom') this._twSet((s) => { s.only = Object.assign({}, s.only, { domain: v || undefined }); });
      else if (t.name === 'tw_dc') this._twSet((s) => { s.only = Object.assign({}, s.only, { dc: v || undefined }); });
      else if (t.name === 'tw_set_attr') this._twSet((s) => { if (v) s.attr = v; else delete s.attr; });
      else if (t.name === 'tw_ex_add') { const x = v.trim(); t.value = ''; if (x) this._twSet((s) => { s.exclude = [...new Set([...(s.exclude || []), x])]; }); }
      else if (t.name === 'tw_round') this._twSet((s) => { if (v === '') delete s.round; else s.round = +v; });
      else if (t.name === 'tw_op') this._twSet((s) => { s.cmp = { op: v, value: s.cmp ? s.cmp.value : 0 }; });
      else if (t.name === 'tw_state_add') { const x = v.trim(); t.value = ''; if (x) this._twSet((s) => { s.state = [...new Set([...(s.state || []), x])]; }); }
      else if (t.name === 'tw_devcls') { tw.dc = v; this._twDraw(); }
      else if (t.name === 'tw_sc') { tw.sc = v; this._twDraw(); }
      else if (t.name === 'tw_fn') { tw.fn = v; this._twDraw(); }
      else if (t.name === 'tw_auto') {
        tw.auto = v; tw.autoCfg = null; tw.autoErr = ''; tw.place = -1; tw.placeOf = null; this._twDraw();
        if (v) this._twReadAutoCfg(v).then((r) => { if (this._tsw === tw && tw.auto === v) { tw.autoCfg = r.cfg || null; tw.autoErr = r.err || ''; this._twDraw(); } });
      } else if (t.name === 'tw_place') {
        tw.place = v === '' ? -1 : +v;
        // (0.36.5, D22) the template picked, by where it is and what it says: found again by that, never by its number
        const f = tw.place >= 0 && tw.autoCfg ? tplFields(tw.autoCfg)[tw.place] : null;
        tw.placeOf = f ? { path: f.path, template: f.template } : null;
        this._twDraw();
      }
      else if (t.name === 'tw_attr') this._twSet((s) => { s.src = Object.assign({}, s.src, { attr: v || undefined }); });
      else if (t.name === 'tw_json') this._twSet((s) => { s.src = Object.assign({}, s.src, { json: t.checked || undefined }); });
      else if (t.name === 'tw_time_only') this._twSet((s) => { if (t.checked) s.timeOnly = true; else delete s.timeOnly; });
      else if (t.name === 'tw_rm_reset') this._twSet((s) => { if (t.checked) s.reset = 'midnight'; else delete s.reset; });
      else if (t.name === 'tw_cyaml') { tw.customYaml = t.checked; this._twChanged(true); }
      else if (t.name === 'tw_use_yaml') { tw.useYaml = t.checked; this._twChanged(true); }
      else if (t.name === 'tw_ex_verify_ssl' || t.name === 'tw_ex_code_arm_required') { tw.extra = Object.assign({}, tw.extra, { [t.name.slice(6)]: t.checked }); this._twChanged(false); }
      else if (t.name === 'tw_ex_code_format' || t.name === 'tw_ex_temperature_unit') { tw.extra = Object.assign({}, tw.extra, { [t.name.slice(6)]: v }); this._twChanged(false); }
      else if (t.name === 'tw_snip') {
        if (v) { tw.customState = tw.customState ? tw.customState + '\n' + v : v; t.value = ''; this._twChanged(true); }
      }
      else if (t.name === 'tw_num_op') this._twSet((s) => { s.num = { op: v, value: s.num ? s.num.value : 20 }; });
      else if (/^tw_asvc_[a-z_]+$/.test(t.name)) this._twActSet(t.name.slice(8), 'service', v);
      else if (t.name === 'tw_off_dir') { tw.offDir = v; this._twSet((s) => { s.offset = Math.abs(s.offset || 0) * (v === 'before' ? -1 : 1); }); }
      else if (t.name === 'tw_from' || t.name === 'tw_to') this._twSet((s) => { s[t.name === 'tw_from' ? 'from' : 'to'] = v; });
      else if (t.name === 'tw_from_k' || t.name === 'tw_to_k') {
        const k = t.name === 'tw_from_k' ? 'from' : 'to';
        this._twSet((s) => { s[k] = v === 'fixed' ? (k === 'from' ? '22:00' : '06:00') : v === 'sun' ? { by: 'sun', event: k === 'from' ? 'next_setting' : 'next_rising' } : { by: 'entity', id: '' }; });
      }
      else if (t.name === 'tw_from_sun' || t.name === 'tw_to_sun') this._twSet((s) => { s[t.name === 'tw_from_sun' ? 'from' : 'to'] = { by: 'sun', event: v }; });
      else if (t.name === 'tw_we_from' || t.name === 'tw_we_to') this._twSet((s) => { s.weekend = Object.assign({ from: '23:00', to: '08:00' }, s.weekend, { [t.name === 'tw_we_from' ? 'from' : 'to']: v }); });
      else if (/^tw_cgop_\d+$/.test(t.name)) { const g = tw.crows[+t.name.slice(8)]; if (g) { g.op = v; this._twCrows(); } }
      else if (/^tw_ck_(g\d+_)?\d+$/.test(t.name)) {
        const r = this._twCondTarget(t.name.slice(6));
        if (r) {
          const fresh = v === 'num' ? { kind: 'num', id: r.id || '', op: 'gt', value: 0 }
            : v === 'attr' ? { kind: 'attr', id: r.id || '', attr: '', value: '', not: false }
            : v === 'cmp2' ? { kind: 'cmp2', a: r.id || '', op: 'gt', b: '' }
            : v === 'window' ? { kind: 'window', from: '22:00', to: '06:00' }
            : { kind: 'state', id: r.id || '', state: 'on', not: false };
          Object.keys(r).forEach((k) => delete r[k]);
          Object.assign(r, fresh);
          this._twCrows();
        }
      }
      else if (/^tw_cnot_(g\d+_)?\d+$/.test(t.name)) { const r = this._twCondTarget(t.name.slice(8)); if (r) { r.not = !!v; this._twCrows(); } }
      else if (/^tw_cop_(g\d+_)?\d+$/.test(t.name)) { const r = this._twCondTarget(t.name.slice(7)); if (r) { r.op = v; this._twCrows(); } }
      else if (/^tw_cf_(g\d+_)?\d+$/.test(t.name)) { const r = this._twCondTarget(t.name.slice(6)); if (r) { r.from = v; this._twCrows(); } }
      else if (/^tw_ct_(g\d+_)?\d+$/.test(t.name)) { const r = this._twCondTarget(t.name.slice(6)); if (r) { r.to = v; this._twCrows(); } }
      else if (/^tw_tr_k_\d+$/.test(t.name)) {
        const i = +t.name.slice(8);
        tw.trigs[i] = v === 'time' ? { trigger: 'time', at: '00:00:00' } : v === 'time_pattern' ? { trigger: 'time_pattern', minutes: '/5' } : v === 'event' ? { trigger: 'event', event_type: '' } : v === 'webhook' ? { trigger: 'webhook', webhook_id: '' } : v === 'numeric_state' ? { trigger: 'numeric_state', entity_id: '', above: 0 } : { trigger: 'state', entity_id: '', to: '' };
        this._twSyncTrigs();
      }
      else return this._twInput(t);
      return true;
    },
    _twInput(t) {
      const tw = this._tsw;
      if (!tw || !t || !t.name || !t.name.startsWith('tw_')) return false;
      const v = t.value;
      if (t.name === 'tw_eflt') { tw.filter = v; tw.showAll = false; this._twDraw(); }
      else if (t.name === 'tw_name') tw.name = v;
      else if (t.name === 'tw_var') { tw.varName = v; this._twDraw(); }
      else if (t.name === 'tw_cstate') { tw.customState = v || ''; this._twChanged(false); }
      else if (t.name === 'tw_cavail') { tw.customAvail = v || ''; this._twChanged(false); }
      else if (t.name === 'tw_cicon') { tw.customIcon = v; this._twChanged(false); }
      else if (t.name === 'tw_icon') { tw.icon = v; this._twChanged(false); }
      else if (t.name === 'tw_avail_ov') { tw.availOverride = v; this._twChanged(false); }
      else if (t.name === 'tw_delay_on') { tw.delayOn = v; this._twChanged(false); }
      else if (t.name === 'tw_delay_off') { tw.delayOff = v; this._twChanged(false); }
      else if (t.name === 'tw_auto_off') { tw.autoOff = v; this._twChanged(false); }
      else if (/^tw_ex_[a-z_]+$/.test(t.name)) { tw.extra = Object.assign({}, tw.extra, { [t.name.slice(6)]: v }); this._twChanged(false); }
      else if (t.name === 'tw_path') this._twSet((s) => { s.src = Object.assign({}, s.src, { path: v.trim() || undefined }); });
      else if (t.name === 'tw_fmt') this._twSet((s) => { s.fmt = v; });
      else if (t.name === 'tw_from_ent' || t.name === 'tw_to_ent') this._twSet((s) => { s[t.name === 'tw_from_ent' ? 'from' : 'to'] = { by: 'entity', id: v.trim() }; });
      else if (t.name === 'tw_rm_from') this._twSet((s) => { s.from = v.trim() || undefined; });
      else if (t.name === 'tw_rm_for') this._twSet((s) => { s.for = v.trim() || undefined; });
      else if (/^tw_aid_[a-z_]+$/.test(t.name)) this._twActSet(t.name.slice(7), 'id', v);
      else if (t.name === 'tw_nmin' || t.name === 'tw_nmax' || t.name === 'tw_nstep') { tw[t.name.slice(3)] = v; this._twChanged(false); }
      else if (t.name === 'tw_off') {
        // kept as typed; the spec moves only when it reads as a time (else the step says why)
        tw.offText = v;
        const sec = tplReadOffset(v, { max: tw.spec.combine === 'sun' ? SUN_OFFSET_MAX : OFFSET_MAX });
        if (sec === null) this._twDraw();
        else this._twSet((s) => { const before = (tw.offDir || ((s.offset || 0) < 0 ? 'before' : 'after')) === 'before'; s.offset = sec * (before ? -1 : 1); });
      }
      else if (t.name === 'tw_rem_of') this._twSet((s) => { s.of = v.trim(); s.keep = 'value'; });
      else if (t.name === 'tw_unit') { tw.unit = v; this._clock.after('tw-draw', 300, () => this._twDraw()); }
      else if (t.name === 'tw_empty') this._twSet((s) => { s.empty = v; });
      else if (t.name === 'tw_other') this._twSet((s) => { s.other = v; });
      else if (t.name === 'tw_num_val') { if (isNum(v)) this._twSet((s) => { s.num = { op: s.num ? s.num.op : 'lt', value: +v }; }); }
      else if (t.name === 'tw_mul' || t.name === 'tw_add') { if (isNum(v)) this._twSet((s) => { const sc = Object.assign({ mul: 1, add: 0 }, s.scale); sc[t.name === 'tw_mul' ? 'mul' : 'add'] = +v; s.scale = sc; }); }
      else if (/^tw_(cid|cst|cat|cval|ca|cb)_(g\d+_)?\d+$/.test(t.name)) {
        const [, k, grp, idx] = t.name.match(/^tw_(cid|cst|cat|cval|ca|cb)_(g\d+_)?(\d+)$/);
        const r = this._twCondTarget((grp || '') + idx);
        if (r) {
          const map = { cid: 'id', cst: 'state', cat: 'attr', cval: 'value', ca: 'a', cb: 'b' };
          r[map[k]] = k === 'cval' && r.kind === 'num' ? (isNum(v) ? +v : v) : v;
          this._twCrows();
        }
      }
      else if (/^tw_(eak|eav)_\d+$/.test(t.name)) {
        const [, k, i] = t.name.match(/^tw_(eak|eav)_(\d+)$/);
        if (tw.attrs[+i]) { tw.attrs[+i][k === 'eak' ? 0 : 1] = v; this._twSyncAttrs(); }
      }
      else if (/^tw_tr_(ent|to|abv|blw|at|min|ev|wh)_\d+$/.test(t.name)) {
        const [, k, i] = t.name.match(/^tw_tr_(ent|to|abv|blw|at|min|ev|wh)_(\d+)$/);
        const tr = tw.trigs[+i];
        if (tr) {
          const map = { ent: 'entity_id', to: 'to', abv: 'above', blw: 'below', at: 'at', min: 'minutes', ev: 'event_type', wh: 'webhook_id' };
          tr[map[k]] = k === 'abv' || k === 'blw' ? (isNum(v) ? +v : '') : v;
          this._twSyncTrigs();
        }
      }
      else if (/^tw_(mt|mid|mat)_\d+$/.test(t.name)) { const [, k, i] = t.name.match(/^tw_(mt|mid|mat)_(\d+)$/); const p = tw.mrows[+i]; if (p) { p[k === 'mt' ? 'text' : k === 'mid' ? 'id' : 'attr'] = v; this._twMrows(); } }
      else if (t.name === 'tw_top') this._twSet((s) => { s.top = v; });
      else if (/^tw_(ws|wt|bn|bt)_\d+$/.test(t.name)) {
        const [, kind, i] = t.name.match(/^tw_(ws|wt|bn|bt)_(\d+)$/);
        const rows = kind[0] === 'w' ? tw.wrows : tw.brows, row = rows[+i];
        if (!row) return true;
        row[kind[1] === 's' || kind[1] === 'n' ? 0 : 1] = v;
        this._twRows();
      }
      else if (t.name === 'tw_val') { if (isNum(v)) this._twSet((s) => { s.cmp = { op: s.cmp ? s.cmp.op : 'gt', value: +v }; }); }
      else return false;
      return true;
    },
};
