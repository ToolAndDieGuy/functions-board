import { CHECK_WAIT_MAX, EXACT_RE, FN_RULES_ID, fnRulesRecord, P, RULE_KINDS, T, cleanRule, canon, esc, fmtDiffDur, isRule, ruleCounts, ruleMax, ruleStates, typedNumber, unhtml } from '../lib/index.js';

// how long, as a number and its unit: the largest one it is whole in (0: seconds)
const UNITS = [3600, 60, 1];
const unitOf = (secs) => UNITS.find((u) => secs > 0 && secs % u === 0) || 1;
// the kinds, in the order they are offered, by name
const NAMES = [['apart', () => T('chk_rk_apart')], ['atmost', () => T('chk_rk_atmost')], ['within', () => T('chk_rk_within')], ['times', () => T('chk_rk_times')], ['hold', () => T('chk_rk_hold')]];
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
    _fnRules(label) {
      const r = this._checksAll(label).find((c) => c.id === FN_RULES_ID);
      return r && Array.isArray(r.expect) ? r.expect.map(cleanRule).filter(Boolean) : [];
    },
    _fnRulesDraft(label) { return fnRulesRecord(JSON.parse(JSON.stringify(this._fnRules(label)))); },
    _setFnRules(label, rules) {
      const rest = this._checksOf(label);
      this._setChecks(label, rules.length ? rest.concat([fnRulesRecord(rules, Date.now())]) : rest, true);
    },
    // the rules its saved checks hold themselves
    _checkRules(label) { return this._checksOf(label).flatMap((c) => c.expect.filter(isRule)).map(cleanRule).filter(Boolean); },
    // a check as it is run: held to the function's rules as well as its own (how many times something happens is said of one
    // scenario, so that kind is never the function's to add)
    _checkHeld(label, c) {
      const have = new Set(c.expect.map((x) => canon(x))), more = this._fnRules(label).filter((x) => x.k !== 'times' && !have.has(canon(x)));
      return more.length ? Object.assign({}, c, { expect: c.expect.concat(more) }) : c;
    },
    // the rule, said. Each entity by its name, its id a tooltip away
    _ruleText(x) {
      const who = (k) => `<span class="ckwho" title="${esc(k)}">${esc(this._checkName(k))}</span>`, st = (k, s) => esc(this._fmtState(k, s).toLowerCase());
      const name = who(x.id), dur = fmtDiffDur(x.secs || 0), is = x.is == null ? '' : st(x.id, x.is), other = x.other ? who(x.other) : '', otherIs = x.other ? st(x.other, x.otherIs) : '';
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
      if (x.k === 'within') return (r.never ? T('rb_never', { t }) : T('rb_late', { t, d })) + (r.asked > 1 ? ' ' + P('rb_of', r.n, { of: r.asked }) : '');
      if (x.k === 'hold') return T('rb_changed', { state: this._fmtState(x.id, r.became), t });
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
    // of the runs counted: those not over at the end, and those that ended in an error
    _ruleRuns(r, inline) {
      const bits = [r.going ? P('rr_going', r.going) : '', r.errors ? P('rr_errors', r.errors) : ''].filter(Boolean);
      return bits.length ? (inline ? '; ' + bits.join('; ').toLowerCase().replace(/\./g, '') : ' ' + bits.join(' ')) : '';
    },
    // a function's rule over all its saved checks: in how many it came up. res: each check's result; null until every one has run
    _ruleCover(label, x) {
      const list = this._checksOf(label), res = this._checkResOf(label), k = canon(x);
      if (!list.length || !list.every((c) => res.has(c.id))) return null;
      let came = 0;
      list.forEach((c) => { const r = res.get(c.id), i = (r.exp || c.expect).findIndex((y) => canon(y) === k), rr = i >= 0 && r.res ? r.res[i] : null; if (rr && !rr.idle) came++; });
      return { came, of: list.length };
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
      return x;
    },
    // fn: the function's own (how many times is a check's to say, so it isn't offered)
    // bad: what is wrong with a number typed into it (_ruleRead), drawn as it was typed with the reason under the sentence
    _ruleHtml(c, x, i, only, fn, bad) {
      const { mine, other: rest } = this._ruleEnts(c, x.k === 'times'), opt = (v, l, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(l)}</option>`;
      // (0.39.0b3) two things of one name are told apart by their entity ids
      const count = new Map(); mine.concat(rest).forEach((k) => { const n = this._checkName(k); count.set(n, (count.get(n) || 0) + 1); });
      const named = (k) => { const n = this._checkName(k); return count.get(n) > 1 ? `${n} (${k})` : n; };
      const pick = (f, label, opts) => `<select data-ckr="${i}" data-f="${f}" aria-label="${esc(label)}">${opts}</select>`;
      const ents = (f, on) => {
        const list = (ks) => ks.map((k) => opt(k, named(k), k === on)).join(''), gone = mine.concat(rest).includes(on) ? '' : opt(on, this._checkName(on), true);
        return pick(f, f === 'id' ? T('chk_rule_what') : T('chk_rule_while'), !mine.length ? gone + list(rest) : `${gone}<optgroup label="${esc(T('chk_rule_in'))}">${list(mine)}</optgroup>${rest.length ? `<optgroup label="${esc(T('chk_rule_out'))}">${list(rest)}</optgroup>` : ''}`);
      };
      const sts = (f, id, on) => pick(f, `${T('chk_e_state')}: ${this._checkName(id)}`, this._ruleStates(c, id, on).map((s) => opt(s, this._fmtState(id, s).toLowerCase(), s === on)).join(''));
      const num = (f, v, label) => `<input type="number" min="0" step="any" inputmode="decimal" data-ckr="${i}" data-f="${f}" value="${esc(bad && bad[f] ? bad[f].raw : v)}" aria-label="${esc(label)}"${bad && bad[f] ? ' aria-invalid="true"' : ''}>`;
      const id = ents('id', x.id), is = x.is == null ? '' : sts('is', x.id, x.is), other = x.other ? ents('other', x.other) : '', otherIs = x.other ? sts('otherIs', x.other, x.otherIs) : '', u = bad && bad.secs ? bad.secs.unit : unitOf(x.secs);
      let n = '', how = '';
      if (x.secs != null) n = `<span class="ckdur">${num('secs', x.secs / u, x.k === 'within' ? T('chk_rule_in_n') : T('chk_rule_secs'))}${pick('unit', T('chk_rule_unit'), [[1, T('tune_u_s')], [60, T('tune_u_min')], [3600, T('tune_u_h')]].map(([k, l]) => opt(String(k), l, k === u)).join(''))}</span>`;
      if (x.k === 'times') { how = pick('how', T('chk_rule_how'), HOW.map(([k, l]) => opt(k, l(), k === x.how)).join('')); n = num('n', x.n, T('chk_rule_n')); }
      const what = x.k === 'times' ? ruleCounts(x.id) : '';
      const says = { apart: () => T('chk_rule_edit', { id, is, other, otherIs, n }), atmost: () => T('chk_rule_edit_atmost', { id, is, n }), within: () => T('chk_rule_edit_within', { id, is, other, otherIs, n }), hold: () => T('chk_rule_edit_hold', { id, other, otherIs }),
        times: () => (what === 'run' ? T('chk_rule_edit_run', { id, how, n }) : what === 'sent' ? T('chk_rule_edit_sent', { id, how, n }) : T('chk_rule_edit_times', { id, is, how, n })) }[x.k]();
      return `<li class="ckeo ckrl" data-key="r${i}" data-rule="${i}"><ha-icon icon="mdi:ruler" aria-hidden="true"></ha-icon><div class="ckrb">${pick('k', T('chk_rule_kind'), NAMES.filter(([k]) => !fn || k !== 'times' || x.k === 'times').map(([k, l]) => opt(k, l(), k === x.k)).join(''))}<span class="cket">${says}</span><span class="ckbad" role="alert">${esc(this._ruleBadText(bad))}</span></div>`
        + `<button class="ib" data-act="chk-x-del" data-i="${i}" title="${esc(T('chk_rule_drop'))}"${only ? ' disabled' : ''}><ha-icon icon="mdi:close"></ha-icon></button></li>`;
    },
    // what its controls say, into the rule. el: the dialog. → null, or what is wrong with a number typed into it:
    // { secs | n: { raw, why, unit } }. (0.39.0b3) Such a number isn't taken and isn't swapped for the one before either:
    // the rule keeps its value, the form keeps what was typed and says why (0.4 s was saved as 0 s, another rule)
    _ruleRead(el, i, x) {
      const f = (n) => { const e = el.querySelector(`[data-ckr="${i}"][data-f="${n}"]`); return e ? e.value : null; };
      ['id', 'is', 'other', 'otherIs', 'how'].forEach((p) => { const v = f(p); if (v != null) x[p] = v; });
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
    _ruleBadText(bad) { const p = bad && (bad.secs ? 'secs' : bad.n ? 'n' : null); return p ? this._numBadText(bad[p].why, p) : ''; },
    // one of its controls changed: what goes with it follows (another entity: its own states, the likeliest first; another
    // kind: that sentence). x: the rule as it was. → the rule, or null when nothing but that control changed
    _rulePicked(c, x, f, value) {
      if (f === 'k') return value === x.k ? null : this._ruleNew(c, value, x);
      if (f !== 'id' && f !== 'other') return null;
      const y = Object.assign({}, x, { [f]: value }), st = f === 'id' ? 'is' : 'otherIs';
      if (y.k === 'times' && ruleCounts(value) !== 'state') delete y.is; else y[st] = this._ruleStates(c, value)[0];
      return y;
    },
    _ruleSays(x) { return unhtml(this._ruleText(x)); },
};
