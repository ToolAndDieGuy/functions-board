import { attrName, cantSay, clockText, attrsOffered, attrValText, attrValues, CHECK_WAIT_MAX, EXACT_RE, FN_RULES_ID, fnRulesRecord, P, RULE_KINDS, T, cleanRule, canon, esc, fmtDiffDur, isRule, looked, ruleCounts, ruleMax, ruleStates, typedNumber, unhtml } from '../lib/index.js';

// how long, as a number and its unit: the largest one it is whole in (0: seconds)
const UNITS = [3600, 60, 1];
const unitOf = (secs) => UNITS.find((u) => secs > 0 && secs % u === 0) || 1;
// the kinds by name, under what a person wants of them (0.39.0b10)
const GROUPS = [
  [() => T('chk_rg_never'), [['apart', () => T('chk_rk_apart')], ['atmost', () => T('chk_rk_atmost')], ['hold', () => T('chk_rk_hold')]]],
  [() => T('chk_rg_time'), [['within', () => T('chk_rk_within')]]],
  [() => T('chk_rg_often'), [['times', () => T('chk_rk_times')]]],
];
const HOW = [['eq', () => T('chk_rh_eq')], ['most', () => T('chk_rh_most')], ['least', () => T('chk_rh_least')]];

export const rulesPart = {
    /* ======================================================================================================
       part: rules: a rule of a saved check in words, and its line in the check's editor: a sentence with a control where each
       part of it is. What a rule is and how a run is held to it is lib/sandbox/rules.js; the check it is part of, and the
       editor's dialog, are Problems' (they hand the check in; nothing is kept here). Owns nothing.
       ====================================================================================================== */

    // the rules of a function's saved checks, each once, however many checks hold it
    // (0.39.0) the function's own first; then any a check still holds (one made before rules were the function's)
    _rulesOf(label) {
      const seen = new Set();
      return this._fnRules(label).concat(this._checkRules(label)).filter((x) => { const k = canon(x); if (!x || seen.has(k)) return false; seen.add(k); return true; });
    },
    // the function's own rules, kept with its checks as one record (lib/sandbox/rules.js)
    _fnRulesRow(label) { return this._checksAll(label).find((c) => c.id === FN_RULES_ID) || null; },
    _fnRules(label) {
      const r = this._fnRulesRow(label);
      return r && Array.isArray(r.expect) ? r.expect.map(cleanRule).filter(Boolean) : [];
    },
    // (0.39.0b9) what of them this board couldn't take in (more than it keeps, or made by a later one): as a check's own `cut`, so
    // whatever is held to them can't be told. They were left out without a word, and what they forbid was said to hold
    _fnRulesCut(label) { const r = this._fnRulesRow(label); return ((r && r.cut) || []).map((k) => (k === 'unknown' ? k : 'rules')); },
    _fnRulesDraft(label) { return fnRulesRecord(JSON.parse(JSON.stringify(this._fnRules(label)))); },
    // the rules its saved checks hold themselves
    _checkRules(label) { return this._checksOf(label).flatMap((c) => c.expect.filter(isRule)).map(cleanRule).filter(Boolean); },
    // a check as it is run: held to the function's rules as well as its own (how many times something happens is said of one
    // scenario, so that kind is never the function's to add)
    _checkHeld(label, c) {
      const have = new Set(c.expect.map((x) => canon(x))), more = this._fnRules(label).filter((x) => x.k !== 'times' && !have.has(canon(x))), lost = this._fnRulesCut(label);
      return more.length || lost.length ? Object.assign({}, c, { expect: c.expect.concat(more) }, lost.length ? { cut: [...new Set((c.cut || []).concat(lost))] } : {}) : c;
    },
    // the rule, said. Each entity by its name, its id a tooltip away
    // (0.39.0b3) what a rule or an expectation names: an entity, or one attribute of it ("Zone fan mode"), and a state of it
    // or a value of that attribute, as Home Assistant words them
    _subjName(k, attr) { const n = this._checkName(k); return attr ? `${n} ${attrName(this._hass, this._hass.states[k], attr).toLowerCase()}` : n; },
    _subjVal(k, attr, v) { return attr ? attrValText(this._hass, this._hass.states[k], attr, v) : this._fmtState(k, v); },
    _ruleText(x) {
      const who = (k, a) => `<span class="ckwho" title="${esc(k)}">${esc(this._subjName(k, a))}</span>`, st = (k, s, a) => esc(String(this._subjVal(k, a, s)).toLowerCase());
      const name = who(x.id, x.attr), dur = fmtDiffDur(x.secs || 0), is = x.is == null ? '' : st(x.id, x.is, x.attr), other = x.other ? who(x.other, x.otherAttr) : '', otherIs = x.other ? st(x.other, x.otherIs, x.otherAttr) : '';
      if (x.k === 'apart') return x.secs ? T('chk_x_apart', { name, is, other, otherIs, dur }) : T('chk_x_apart_0', { name, is, other, otherIs });
      if (x.k === 'atmost') return x.secs ? T('chk_x_atmost', { name, is, dur }) : T('chk_x_atmost_0', { name, is });
      if (x.k === 'within') return x.secs ? T('chk_x_within', { name, is, other, otherIs, dur }) : T('chk_x_within_0', { name, is, other, otherIs });
      if (x.k === 'hold') return T('chk_x_hold', { name, other, otherIs });
      const what = ruleCounts(x.id), n = !x.n && x.how !== 'least' ? T('chk_rt_none') : x.how === 'most' ? P('chk_rt_most', x.n) : x.how === 'least' ? P('chk_rt_least', x.n) : P('chk_rt_eq', x.n);
      return (what === 'run' ? T('chk_x_run', { name }) : what === 'sent' ? T('chk_x_sent', { name }) : T('chk_x_become', { name, is })) + ' ' + n;
    },
    // how a run broke it, in plain words. r: what runRule gave; one: the scenario, for days (compare)
    _ruleBroke(x, r, one) {
      const t = this._cmpWhen(r.at, one), d = this._cmpFor(r.to - r.at);
      // (asked more than once: how many of those it missed, the first being the one said)
      // (0.39.0b4) ... and the times it was met, each with how long it took (the first three)
      const met = (r.each || []).filter((e) => e.ok).slice(0, 3).map((e) => (e.to > e.at ? T('rb_met', { t: this._cmpWhen(e.at, one), d: this._cmpFor(e.to - e.at) }) : T('rb_met_0', { t: this._cmpWhen(e.at, one) })));
      if (x.k === 'within') return (r.never ? T('rb_never', { t }) : T('rb_late', { t, d })) + (r.asked > 1 ? ' ' + P('rb_of', r.n, { of: r.asked }) : '') + met.map((w) => '; ' + w).join('');
      if (x.k === 'hold') return T('rb_changed', { state: this._subjVal(x.id, x.attr, r.became), t });
      if (x.k === 'times') return (!r.count ? T('rb_none') : r.few ? P('rb_times', r.count) : P('rb_times_at', r.count, { t })) + this._ruleRuns(r, true);
      return T('cmp_from', { t, d });
    },
    // (0.39.0b3) what an answer that isn't a break rests on, in words: it didn't come up, how often it did, what was counted.
    // '' where there is nothing to add (broken, or not known: those are said already)
    _ruleRests(x, r) {
      if (!r || r.at != null || (r.unsure && r.unsure.length)) return '';
      if (x.k === 'times') return (r.count ? P('rr_times', r.count) : T('rr_times_0')) + this._ruleRuns(r);
      return r.idle ? T('rr_idle') : r.asked ? P('rr_held', r.asked) : '';
    },
    // (0.39.0b11) why it couldn't be told
    _ruleCant(r) { return cantSay(r.unsure, { name: (k) => this._checkName(k), tz: this._hass.config && this._hass.config.time_zone }); },
    // of the runs counted: those stopped on their way, not over at the end, waiting their turn, and those that ended in an error
    _ruleRuns(r, inline) {
      const bits = [r.cancelled ? P('rr_cancelled', r.cancelled) : '', r.going ? P('rr_going', r.going) : '', r.waiting ? P('rr_waiting', r.waiting) : '', r.errors ? P('rr_errors', r.errors) : ''].filter(Boolean);
      return bits.length ? (inline ? '; ' + bits.join('; ').toLowerCase().replace(/\./g, '') : ' ' + bits.join(' ')) : '';
    },
    // a function's rule over all its saved checks: { of: how many there are, tried: how many have a result with this rule in
    // it, came: in how many it came up, cant: in how many of the others it couldn't be told, says: which of the four it is
    // (lib/looked.js) }; null with no checks.
    // (0.39.0b8) a rule made since a check last ran has no row in its result: not tried, never "didn't come up"
    // (0.39.0b9) it came up where it was put to the test, or was broken: one about something that was never known didn't
    _ruleCover(label, x) {
      const list = this._checksOf(label), res = this._checkResOf(label), k = canon(x);
      if (!list.length) return null;
      const rows = list.map((c) => { const r = res.get(c.id), i = r && r.res ? (r.exp || c.expect).findIndex((y) => canon(y) === k) : -1; return i >= 0 ? r.res[i] : null; }).filter(Boolean);
      const up = (r) => r.asked > 0 || r.at != null, came = rows.filter(up).length, cant = rows.filter((r) => !up(r) && r.unsure && r.unsure.length).length;
      return { came, cant, tried: rows.length, of: list.length, says: looked({ of: rows.length, found: came, failed: cant > 0 }) };
    },
    // ... and in words
    _ruleCoverSays(cv) {
      const cant = cv.cant ? P('rr_cov_cant', cv.cant) : '';
      return cv.says === 'found' ? [cv.of === 1 ? T('rr_cov_1') : P('rr_cov', cv.came, { of: cv.of }), cant].filter(Boolean).join(' ') : cv.says === 'cant' ? cant : cv.says === 'nothing' ? T('rr_cov_not') : P('rr_cov_none', cv.tried);
    },

    /* ---------- its line in the editor */
    // what a rule can be about: what the check starts from or sets (it knows those all through), then what else is on the
    // board, which it can't tell anything of until it is recorded again. runs: automations, scripts and messages too
    _ruleEnts(c, runs) {
      const by = (a, b) => this._checkName(a).localeCompare(this._checkName(b)), nodes = this._model ? [...this._model.nodes.keys()] : [];
      const ent = (k) => EXACT_RE.test(k) && !/^(automation|script|scene|button|input_button|event|notify)\./.test(k), run = (k) => runs && /^(automation|script|notify)\.[a-z0-9_]+$/.test(k);
      const mine = [...new Set(Object.keys(c.start).concat(c.steps.filter((s) => s.op === 'set').map((s) => s.id)).filter(ent).concat((c.items || []).filter(run), nodes.map((k) => k.replace(/^svc:/, '')).filter((k) => run(k) && k.startsWith('notify.'))))].sort(by);
      return { mine, other: [...new Set(nodes)].filter((k) => (ent(k) || run(k)) && !mine.includes(k)).sort(by) };
    },
    // the entity as a rule's editor knows it: what the check starts it from over what the home has (its lists of what it can be)
    _ruleSt(c, id) { const live = this._hass.states[id], st0 = c.start[id]; return { attributes: Object.assign({}, live && live.attributes, st0 && st0.attributes) }; },
    // the attributes of it a rule can be about (on: the one it is about now, there or not)
    _ruleAttrs(c, id, on) { const l = attrsOffered(this._ruleSt(c, id)); return on && !l.includes(on) ? l.concat([on]) : l; },
    // the values that attribute can take: { vals, fixed } (lib attrValues), with what the steps set it to and what the rule says now
    _ruleVals(c, id, attr, now) { return attrValues(this._ruleSt(c, id), attr, c.steps.filter((s) => s.op === 'set' && s.id === id && s.attrs && attr in s.attrs).map((s) => s.attrs[attr]).concat(now == null || now === '' ? [] : [now])); },
    _ruleStates(c, id, now) {
      const live = c.id === FN_RULES_ID && this._hass.states[id] ? this._hass.states[id].state : null;
      const list = ruleStates(id, [c.start[id] && c.start[id].state, ...c.steps.filter((s) => s.op === 'set' && s.id === id).map((s) => s.state), live]);
      return now && !list.includes(now) ? list.concat([now]) : list;
    },
    // a new rule of a kind for a check, or null when the check has too little to make one of. was: the rule it takes the place
    // of (what the two kinds share stays)
    _ruleNew(c, kind, was) {
      const { mine, other } = this._ruleEnts(c, kind === 'times'), all = mine.concat(other), kd = RULE_KINDS[kind], has = (p) => kd.parts.includes(p);
      // to start with: something it expects or changes, while something the steps set
      const sets = c.steps.filter((s) => s.op === 'set').map((s) => s.id), ends = c.expect.filter((x) => x.k === 'state').map((x) => x.id), ent = (k) => ruleCounts(k) === 'state';
      const id = was && all.includes(was.id) ? was.id : ends.find((k) => all.includes(k)) || all.find((k) => ent(k) && !sets.includes(k)) || all[0], o = was && was.other && was.other !== id ? was.other : sets.concat(all.filter(ent)).find((k) => all.includes(k) && k !== id);
      if (!id || (has('other') && !o)) return null;
      const x = { k: kind, id };
      kd.parts.forEach((p) => {
        if (p === 'is') { if (kind !== 'times' || ent(id)) x.is = was && was.id === id && was.is ? was.is : this._ruleStates(c, id)[0]; }
        else if (p === 'other') x.other = o;
        else if (p === 'otherIs') x.otherIs = was && was.other === o && was.otherIs ? was.otherIs : this._ruleStates(c, o)[0];
        else if (p === 'secs') x.secs = kd.secs; else if (p === 'how') x.how = 'eq'; else if (p === 'n') x.n = kd.n;
      });
      // (the attribute each half was about stays with it)
      if (was && was.id === id && was.attr && ent(id)) x.attr = was.attr;
      if (was && x.other && was.other === x.other && was.otherAttr) x.otherAttr = was.otherAttr;
      // (nothing picked yet stays so, whatever kind it is made)
      return was && was.id === '' ? this._ruleBlank(x) : x;
    },
    // (0.39.0b8) a rule not said yet: its sentence with nothing picked in it. Add a rule opened on one made up ("auto-close must
    // not stay on for longer than 1 h") with Save beside it, and a rule nobody meant was a click away
    _ruleBlank(x) { return Object.assign({}, x, { id: '' }, 'is' in x ? { is: '' } : {}, 'other' in x ? { other: '', otherIs: '' } : {}); },
    _ruleUnsaid(x) { return isRule(x) && (x.id === '' || x.other === ''); },
    // fn: the function's own (how many times is a check's to say, so it isn't offered)
    // bad: what is wrong with a number typed into it (_ruleRead), drawn as it was typed with the reason under the sentence
    _ruleHtml(c, x, i, only, fn, bad) {
      const { mine, other: rest } = this._ruleEnts(c, x.k === 'times'), opt = (v, l, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(l)}</option>`;
      // (0.39.0b3) two things of one name are told apart by their entity ids
      const count = new Map(); mine.concat(rest).forEach((k) => { const n = this._checkName(k); count.set(n, (count.get(n) || 0) + 1); });
      const named = (k) => { const n = this._checkName(k); return count.get(n) > 1 ? `${n} (${k})` : n; };
      const pick = (f, label, opts) => `<select data-ckr="${i}" data-f="${f}" aria-label="${esc(label)}">${opts}</select>`;
      const ents = (f, on) => {
        const list = (ks) => ks.map((k) => opt(k, named(k), k === on)).join(''), gone = on === '' ? `<option value="" selected disabled>${esc(T('chk_rule_pick'))}</option>` : mine.concat(rest).includes(on) ? '' : opt(on, this._checkName(on), true);
        return pick(f, f === 'id' ? T('chk_rule_what') : T('chk_rule_while'), !mine.length ? gone + list(rest) : `${gone}<optgroup label="${esc(T('chk_rule_in'))}">${list(mine)}</optgroup>${rest.length ? `<optgroup label="${esc(T('chk_rule_out'))}">${list(rest)}</optgroup>` : ''}`);
      };
      const sts = (f, id, on) => (id === '' ? `<select data-ckr="${i}" data-f="${f}" aria-label="${esc(T('chk_e_state'))}" disabled><option value="">…</option></select>` : '') || pick(f, `${T('chk_e_state')}: ${this._checkName(id)}`, this._ruleStates(c, id, on).map((s) => opt(s, this._fmtState(id, s).toLowerCase(), s === on)).join(''));
      // (0.39.0b3) beside each thing: its state, or one of its attributes; then a value of that: picked where the entity says
      // which there are (its fan modes), typed where it doesn't (a brightness)
      const atts = (f, id, on) => { const l = ruleCounts(id) === 'state' ? this._ruleAttrs(c, id, on) : []; return l.length ? pick(f, `${T('chk_rule_attr')}: ${this._checkName(id)}`, opt('', T('chk_rule_state'), !on) + l.map((a) => opt(a, attrName(this._hass, this._hass.states[id], a).toLowerCase(), a === on)).join('')) : ''; };
      const vals = (f, id, on, attr) => {
        if (!attr) return sts(f, id, on);
        const v = this._ruleVals(c, id, attr, on), label = `${this._subjName(id, attr)}`;
        return v.fixed ? pick(f, label, v.vals.map((s) => opt(s, String(this._subjVal(id, attr, s)).toLowerCase(), s === on)).join('')) : `<input class="ckval" data-ckr="${i}" data-f="${f}" value="${esc(on == null ? '' : on)}" aria-label="${esc(label)}">`;
      };
      const num = (f, v, label) => `<input type="number" min="0" step="any" inputmode="decimal" data-ckr="${i}" data-f="${f}" value="${esc(bad && bad[f] ? bad[f].raw : v)}" aria-label="${esc(label)}"${bad && bad[f] ? ' aria-invalid="true"' : ''}>`;
      const id = ents('id', x.id) + atts('attr', x.id, x.attr), is = x.is == null ? '' : vals('is', x.id, x.is, x.attr), other = x.other != null ? ents('other', x.other) + atts('otherAttr', x.other, x.otherAttr) : '', otherIs = x.other != null ? vals('otherIs', x.other, x.otherIs, x.otherAttr) : '', u = bad && bad.secs ? bad.secs.unit : unitOf(x.secs);
      let n = '', how = '';
      if (x.secs != null) n = `<span class="ckdur">${num('secs', x.secs / u, x.k === 'within' ? T('chk_rule_in_n') : T('chk_rule_secs'))}${pick('unit', T('chk_rule_unit'), [[1, T('tune_u_s')], [60, T('tune_u_min')], [3600, T('tune_u_h')]].map(([k, l]) => opt(String(k), l, k === u)).join(''))}</span>`;
      if (x.k === 'times') { how = pick('how', T('chk_rule_how'), HOW.map(([k, l]) => opt(k, l(), k === x.how)).join('')); n = num('n', x.n, T('chk_rule_n')); }
      const what = x.k === 'times' ? ruleCounts(x.id) : '';
      const says = { apart: () => T('chk_rule_edit', { id, is, other, otherIs, n }), atmost: () => T('chk_rule_edit_atmost', { id, is, n }), within: () => T('chk_rule_edit_within', { id, is, other, otherIs, n }), hold: () => T('chk_rule_edit_hold', { id, other, otherIs }),
        times: () => (what === 'run' ? T('chk_rule_edit_run', { id, how, n }) : what === 'sent' ? T('chk_rule_edit_sent', { id, how, n }) : T('chk_rule_edit_times', { id, is, how, n })) }[x.k]();
      return `<li class="ckeo ckrl" data-key="r${i}" data-rule="${i}"><ha-icon icon="mdi:ruler" aria-hidden="true"></ha-icon><div class="ckrb">${pick('k', T('chk_rule_kind'), GROUPS.map(([g, l]) => [g, l.filter(([k]) => !fn || k !== 'times' || x.k === 'times')]).filter(([, l]) => l.length).map(([g, l]) => `<optgroup label="${esc(g())}">${l.map(([k, w]) => opt(k, w(), k === x.k)).join('')}</optgroup>`).join(''))}<span class="cket">${says}</span><span class="ckedge">${bad ? '' : esc(this._ruleEdge(x))}</span><span class="ckbad" role="alert">${esc(this._ruleBadText(bad))}</span></div>`
        + `<button class="ib" data-act="chk-x-del" data-i="${i}" title="${esc(T('chk_rule_drop'))}"${only ? ' disabled' : ''}><ha-icon icon="mdi:close"></ha-icon></button></li>`;
    },
    // what its controls say, into the rule. el: the dialog. → null, or what is wrong with a number typed into it:
    // { secs | n: { raw, why, unit } }. (0.39.0b3) Such a number isn't taken and isn't swapped for the one before either:
    // the rule keeps its value, the form keeps what was typed and says why (0.4 s was saved as 0 s, another rule)
    _ruleRead(el, i, x) {
      const f = (n) => { const e = el.querySelector(`[data-ckr="${i}"][data-f="${n}"]`); return e ? e.value : null; };
      ['id', 'is', 'other', 'otherIs', 'how'].forEach((p) => { const v = f(p); if (v != null) x[p] = v; });
      // (its state: no attribute is kept)
      ['attr', 'otherAttr'].forEach((p) => { const v = f(p); if (v === '') delete x[p]; else if (v != null) x[p] = v; });
      const bad = {};
      const take = (p, unit) => {
        const raw = f(p), r = raw == null ? null : typedNumber(raw, { unit, max: ruleMax(p) });
        if (r && r.bad) bad[p] = { raw, why: r.bad, unit }; else if (r) x[p] = r.v;
      };
      take('secs', +f('unit') || 1); take('n', 1);
      return Object.keys(bad).length ? bad : null;
    },
    // why a number as typed can't be taken, in words. kind: 'secs' (a rule's time), 'n' (how many times), 'wait' (a
    // check's wait, in seconds to the thousandth)
    _numBadText(why, kind) {
      if (why === 'empty' || why === 'nan') return T('num_bad_empty');
      if (why === 'neg') return T('num_bad_neg');
      if (why === 'max') return kind === 'n' ? T('num_bad_max_n', { n: ruleMax('n').toLocaleString('en-US') }) : T('num_bad_max', { dur: fmtDiffDur(kind === 'wait' ? CHECK_WAIT_MAX / 1000 : ruleMax('secs')) });
      return kind === 'n' ? T('num_bad_part_n') : kind === 'wait' ? T('num_bad_part_wait') : T('num_bad_part');
    },
    // (0.39.0b11) under its sentence, an example with the things picked: from when to when, whether exactly its time is allowed
    // (0.39.0b10), and what is counted: a change of a state, a run or a message. '' until it is said whole
    _ruleEdge(x) {
      if (this._ruleUnsaid(x)) return '';
      const name = this._subjName(x.id, x.attr), is = x.is == null ? '' : this._ruleVal(x.id, x.attr, x.is), other = x.other ? this._subjName(x.other, x.otherAttr) : '', otherIs = x.other ? this._ruleVal(x.other, x.otherAttr, x.otherIs) : '';
      if (x.k === 'times') return { run: () => T('chk_eg_run', { name }), sent: () => T('chk_eg_sent'), state: () => T('chk_eg_state', { name, is }) }[ruleCounts(x.id)]();
      const s = x.secs || 0, p = (n) => String(n).padStart(2, '0'), at = (n) => clockText(`${p(12 + Math.floor(n / 3600))}:${p(Math.floor(n / 60) % 60)}${n % 60 ? ':' + p(n % 60) : ''}`), t0 = at(0), dur = fmtDiffDur(s), by = s < 43200 ? T('chk_eg_by', { t: at(s) }) : T('chk_eg_later', { dur });
      if (x.k === 'hold') return T('chk_eg_hold', { name, other, otherIs });
      if (x.k === 'atmost') return s ? T('chk_eg_atmost', { name, is, t0, by, dur }) : T('chk_eg_atmost_0', { name, is });
      if (x.k === 'within') return s ? T('chk_eg_within', { name, is, other, otherIs, t0, by, dur }) : T('chk_eg_within_0', { name, is, other, otherIs, t0 });
      return s ? T('chk_eg_apart', { name, is, other, otherIs, t0, by, dur }) : T('chk_eg_apart_0', { name, is, other, otherIs });
    },
    _ruleVal(k, attr, v) { return attr ? String(this._subjVal(k, attr, v)).toLowerCase() : this._stLow(k, v); },
    _ruleBadText(bad) { const p = bad && (bad.secs ? 'secs' : bad.n ? 'n' : null); return p ? this._numBadText(bad[p].why, p) : ''; },
    // one of its controls changed: what goes with it follows (another entity: its own states, the likeliest first; another
    // kind: that sentence). x: the rule as it was. → the rule, or null when nothing but that control changed
    _rulePicked(c, x, f, value) {
      if (f === 'k') return value === x.k ? null : this._ruleNew(c, value, x);
      // (0.39.0b3) another thing: its state again, no attribute; another attribute of it (or its state): the first value that has
      const half = { id: ['attr', 'is', 'id'], other: ['otherAttr', 'otherIs', 'other'], attr: ['attr', 'is', 'id'], otherAttr: ['otherAttr', 'otherIs', 'other'] }[f];
      if (!half) return null;
      const y = Object.assign({}, x), [a, st, ent] = half;
      if (f === ent) { y[f] = value; delete y[a]; } else if (value) y[a] = value; else delete y[a];
      if (y.k === 'times' && ruleCounts(y.id) !== 'state') { delete y.is; delete y.attr; }
      else y[st] = y[a] ? (this._ruleVals(c, y[ent], y[a]).vals[0] || '') : this._ruleStates(c, y[ent])[0];
      return y;
    },
    _ruleSays(x) { return unhtml(this._ruleText(x)); },
};
