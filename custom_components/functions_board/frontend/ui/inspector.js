import { acts, ago, btn, canon, clock, errText, esc, evid, firstBad, helpBtn, howStands, inspActions, inspKind, inspRemember, inspTab, inspTabs, isRule, OUTCOME, P, result, section, sign, stepIsOn, stepLines, T, tabs, tag, toList, unhtml, ended } from '../lib/index.js';

// how many triggers or checks Overview says in words before "and N more", and how many lines of what it does (an if-then has two)
const OV_FEW = 4, OV_STEPS = 6;
// what of a box's More may be a button beside Edit at the panel's head, most wanted first; the rest stay in its More
const INSP_MORE = ['toggle', 'test'];

export const inspectorPart = {
    /* ======================================================================================================
       part: inspector: the panel beside the board as one thing about one box (0.37.0, the rebuild's fourth phase;
       its rules are lib/inspector.js). A box's views are tabs of that box: Overview (here), Tune (ui/tune.js), History
       (ui/debug.js, narrowed to it) and Uses (Where used, ui/tools.js). Each view draws the same thing under its head
       (_inspBarHtml: the box's actions, where its floating bar was, then the row of tabs) and says which box and tab
       it is (_inspAt); a tab picked opens its view for that box (_inspGo). The panel follows the selection
       (_inspFollow). Owns _insp (PARTS): { key (the box the panel is about), last (the tab last used, by kind of box),
       seq, ov (Overview: { key, cfg (undefined while it's read, null when there is none), err }) }.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        actions: {
          'insp-tab': (el) => { if (el.closest('.ifn')) this._inspFnGo(el.dataset.v); else this._inspGo(el.dataset.v); },
          'chk-more': (el) => { this._chkMoreMenu(el); },
          'chk-fold': (el) => { this._chkFold(el.dataset.id); },
          'chk-first': (el) => { const id = el.dataset.id; this._chkFold(id, true); const r = [...this._$.drawer.querySelectorAll('.ckr')].find((x) => x.dataset.key === 'ck-' + id); if (r) this._goMark(r); },
          'sheet-size': () => { this._sheetToggle(); },
        },
        places: { checks: { mode: 'checks', open: (at) => { if (at.item) { const S = this._inspState(); (S.chk || (S.chk = new Map())).set(at.item, true); } return this._openChecks(); }, find: (id) => [...this._$.drawer.querySelectorAll('.fchk .ckr')].find((x) => x.dataset.key === 'ck-' + id) || null,
          note: (el) => { const r = el.closest('.ckr'); return { word: r ? T('go_back_checks') : T('go_back_checks_n'), at: { item: r ? r.dataset.key.slice(3) : '' } }; } } },
      };
    },
    _inspState() { return this._insp || (this._insp = { key: null, last: {}, seq: 0, ov: null, asked: false }); },
    _inspTabsOf(n) { return inspTabs(n, { tune: this._canTune(n), state: !this._ver && !!this._hass.states[n.key] }); }, // (a version did nothing: no History)
    // A box's actions for the panel's head: its buttons (Edit first, then the one or two used most of what it has)
    // and its More, with what's left. A test button's, a monitor's and the sandbox's are all buttons.
    _inspActs(n) {
      const head = this._nodeActs(n).map(([act, icon, text, off, attrs]) => ({ act, icon, text, off: off || null, attrs: attrs || '' }));
      if (n.kind === 'tool' || this._sbxOn()) return { main: head, more: [] };
      // Where used is the Uses tab
      const items = this._nodeMoreItems(n).filter((x) => x.act !== 'impact');
      const all = head.concat(items.filter((x) => !x.sep && x.act).map((x) => ({ act: x.act, icon: x.icon, text: x.text, off: x.disabled ? x.title || ' ' : null, attrs: '', item: x })));
      // Edit (or what the box has in its place) first, then the one or two used most of what its More has
      const main = inspActions(all, (head[0] ? [head[0].act] : []).concat(INSP_MORE), 2).main, taken = new Set(main.map((m) => m.item).filter(Boolean));
      // the menu keeps its groups; a group emptied leaves no line
      const more = items.filter((x) => !taken.has(x)).filter((x, i, l) => !x.sep || (i > 0 && i < l.length - 1 && !l[i - 1].sep));
      return { main, more };
    },
    // the row of actions: only for the box that's selected (what they act on)
    _inspActsHtml(n) {
      if (!n || n.key !== this._sel) return '';
      const a = this._inspActs(n), sbx = this._sbxOn();
      if (!a.main.length && !a.more.length) return '';
      // (0.37.0) with the board's own Edit a tab away, Home Assistant's editor is one more action, not the main one
      const tab = this._inspTabsOf(n).includes('tune'), ha = (x) => tab && (x.act === 'open' || x.act === 'edit') && n.domain !== 'device' && n.kind !== 'nodered';
      const b = (x, i) => `<button type="button" class="fbb ${i === 0 && !sbx && n.kind !== 'tool' && !ha(x) ? 'fbb-primary' : 'fbb-secondary'}${ha(x) ? ' fbb-ha' : ''}"${ha(x) && !x.off ? ` title="${esc(T('open_in_ha'))}" aria-label="${esc(T('open_in_ha'))}"` : ''} data-act="${esc(x.act)}" ${x.attrs}${x.off ? ` disabled${x.off.trim() ? ` title="${esc(x.off)}"` : ''}` : ''}><ha-icon icon="${esc(x.icon)}"></ha-icon><span>${esc(x.text)}</span></button>`;
      // (0.39.0b10) Turn off (or on) changes the home at once: it stands apart from what opens something
      const now = a.main.filter((x) => x.act === 'toggle'), opens = a.main.filter((x) => x.act !== 'toggle');
      return `<div class="iacts" role="group" aria-label="${esc(T('insp_acts_a', { name: n.name }))}">${opens.map(b).join('')}`
        + (a.more.length ? `<button type="button" class="fbb fbb-icon" data-act="node-more" aria-haspopup="menu" aria-label="${esc(T('more_btn'))}" title="${esc(T('more_btn'))}"><ha-icon icon="mdi:dots-horizontal"></ha-icon></button>` : '')
        + (sbx ? `<span class="nbsbx">${T('sbx_bar_note')}</span>` : '') + (now.length ? `<span class="iapart">${now.map((x) => b(x, 1)).join('')}</span>` : '') + '</div>';
    },
    // the row of tabs for the box a view is about, with `tab` the one showing; '' for what has the one view
    _inspTabsHtml(key, tab) {
      const n = key && this._model && this._model.nodes.get(key);
      if (!n) return '';
      const list = this._inspTabsOf(n);
      if (list.length < 2 || !list.includes(tab)) return '';
      const W = { overview: T('insp_overview'), tune: T('tune_btn'), history: T('lens_history'), uses: T('insp_uses') };
      return `<div class="itabs" data-tid="itabs">${tabs({ act: 'insp-tab', value: tab, label: T('insp_tabs_a', { name: n.name }), items: list.map((t) => [t, W[t]]) })}</div>`;
    },
    // ---- the function's own panel (nothing selected): Tune, Problems and Checks as its tabs
    // the tabs it has now: a version shown on the board has no saved checks of its own
    _inspFnTabs() { return inspTabs(null).filter((t) => t !== 'checks' || !this._ver); },
    // the row of tabs every view of the function's panel has under its head, `tab` the one showing
    _inspFnBarInner(tab) {
      const label = this._data.ui.current, list = this._inspFnTabs();
      if (!label || !this._model || !list.includes(tab)) return '';
      const np = (this._model.problems || []).length + (this._ver ? 0 : this._earlyList(label).length), nc = this._ver ? 0 : this._checksOf(label).length;
      const W = { tune: [T('tune_btn')], problems: [T('prob_chip_h'), np || null], checks: [T('insp_checks'), nc || null] };
      return `<div class="itabs" data-tid="itabs">${tabs({ act: 'insp-tab', value: tab, label: T('insp_tabs_a', { name: this._fnName(label) }), items: list.map((t) => [t].concat(W[t])) })}</div>`;
    },
    _inspFnBarHtml(tab) { return `<div class="ibar ifn" data-tid="ibar" data-tab="${esc(tab)}">${this._inspFnBarInner(tab)}</div>`; },
    // a tab of the function's picked
    _inspFnGo(tab) {
      if (!this._inspFnTabs().includes(tab)) return;
      const S = this._inspState();
      S.key = null;
      S.last = inspRemember(S.last, null, tab);
      if (tab === 'tune') this._openFnTune();
      else if (tab === 'problems') this._openProblems();
      else this._openChecks();
    },
    // the drawer is showing the function's own panel
    _inspFn() { const st = this._dw.state, mode = st && st.mode; return mode === 'problems' || mode === 'checks' || (mode === 'tune' && !!st.fn); },
    // the counts on its tabs follow (a problem dismissed, a check saved or deleted)
    _inspFnRefresh() {
      const d = this._$ && this._$.drawer, bar = d && this._dw.state && d.querySelector('.ibar.ifn');
      if (bar) this._put(bar, this._inspFnBarInner(bar.dataset.tab));
    },

    // ---- Checks: the function's saved checks, each with how it did on the configs as they are now
    _openChecks() {
      const label = this._data.ui.current;
      if (!label || !this._model || this._ver) return;
      this._closeMenu();
      this._capture = null;
      this._dw.open('checks', { fn: label });
      const d = this._$.drawer;
      d.hidden = false;
      this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtitle">${esc(this._fnName(label))}</span>${helpBtn('testing#saved-checks', T('insp_checks'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + this._inspFnBarHtml('checks') + '<div class="fchk"></div>');
      this._checksDraw();
      // how each does now (kept for the configs as they are; asked again only when they've changed)
      this._runChecks(label);
      this._fitLitbar();
    },
    _checksDraw() {
      const d = this._$.drawer, box = this._dw.is('checks') && d.querySelector('.fchk'), label = this._data.ui.current;
      if (!box) return;
      this._put(box, this._checksHtml(label));
      this._inspFnRefresh();
    },
    // (0.39.0b10) A function's saved checks: first what they came to, in a line that leads to the first that failed; then the checks, in
    // their own order, each a line, with what is wrong and what to do under one that failed or can't tell (a tap opens any other);
    // then the function's rules; and how to get more of them. It opened on the rules, two introductions and four buttons, and the
    // check that failed was below the screen. o.sandbox: listed in the sandbox's own Checks tab, where one is saved (o.can: something
    // was done there to save)
    _checksHtml(label, o = {}) {
      const list = this._checksOf(label);
      this._chkMore = new Map();
      // (0.39.0b9) not read: said, with a way to try again, never as none
      if (this._sync.unread) return `<p class="pad ckunread" role="alert">${T('chk_unread')} ${btn({ kind: 'text', act: 'chk-read', icon: 'mdi:refresh', text: T('try_again') })}</p>`;
      const kept = this._sync.hidden(label), save = o.sandbox ? btn({ kind: 'secondary', act: 'chk-save', icon: 'mdi:content-save-check-outline', text: T('chk_save'), disabled: !o.can, title: o.can ? T('chk_save_t') : T('chk_save_none') }) : '';
      const record = o.sandbox ? '' : btn({ kind: 'text', act: 'lens', icon: 'mdi:record-circle-outline', text: T('insp_checks_rec'), data: { v: 'sandbox' }, title: T('insp_checks_rec_t') });
      const find = (kind) => (this._ver ? '' : btn({ kind, act: 'chk-explore', icon: 'mdi:compass-outline', text: T('chk_explore'), title: T('chk_explore_t') })), imp = btn({ kind: 'text', act: 'chk-import', icon: 'mdi:import', text: T('chk_import_b'), title: T('chk_import_t') });
      const rules = this._ver ? '' : this._chkRulesHtml(label);
      // (rc21) stored checks this board can't read at all (a newer board's, say): kept as they are, and said
      const more = kept ? evid(P('chk_kept_unread', kept), { cls: 'ckkept' }) : '';
      if (!list.length) return `<div class="ckempty"><p>${o.sandbox ? T('sbx_checks_none') : T('insp_checks_none')}</p>${acts([save, find('secondary'), record, imp])}</div>${more}${rules}`;
      return (save ? acts([save]) : '') + this._chkSumHtml(label, list) + `<div class="cklist">${list.map((c) => this._chkRowHtml(label, c)).join('')}</div>${more}${rules}<div class="ckmore">${acts([find('text'), record, imp])}</div>`;
    },
    // what they came to, all together, and when; pressed, the first that failed (or can't tell) is opened, in sight
    _chkSumHtml(label, list) {
      const st = this._checkStand(label), n = list.length, bad = this._checkFirstBad(label), ran = n - st.old;
      const [how, words] = st.failed ? ['bad', P('cks_failed', n, { k: st.failed })] : st.unsure ? ['unsure', P('cks_unsure', n, { k: st.unsure })] : !ran ? ['none', st.again ? T('chk_no_again') : st.left ? P('cks_left', st.left) : P('cks_none', n)] : ['ok', st.old ? P('cks_some', n, { k: st.ok }) : P('cks_ok', n)];
      const sub = [ran ? T('cks_when', { t: ago(new Date(st.at).toISOString()) }) : '', ran && st.again ? T('chk_no_again') : '', ran && st.left ? P('cks_left', st.left) : '', ran && st.old > st.again + st.left ? P('cks_old', st.old - st.again - st.left) : ''].filter(Boolean).join(' ');
      return `<div class="cksum rs-${how}" role="status">${sign(how)}<div class="rsm">${bad ? `<button type="button" class="cksumb" data-act="chk-first" data-id="${esc(bad)}" title="${T('cks_go_t')}">${words}</button>` : `<b>${words}</b>`}${sub ? `<div class="rss">${sub}</div>` : ''}</div>`
        + btn({ kind: 'text', act: 'chk-run', icon: 'mdi:play-box-multiple-outline', text: n > 1 ? T('chk_run_all') : T('chk_run_again'), title: T('chk_run_all_t') }) + '</div>';
    },
    // one check. Open: one that failed or can't tell, until it is closed; one that passes once it is asked for
    _chkOpen(id, how) { const m = this._inspState().chk; return m && m.has(id) ? m.get(id) : how === 'bad' || how === 'unsure'; },
    _chkFold(id, to) {
      const S = this._inspState(), d = this._$.drawer, r = [...d.querySelectorAll('.ckr')].find((x) => x.dataset.key === 'ck-' + id);
      (S.chk || (S.chk = new Map())).set(id, to == null ? !(r && r.classList.contains('open')) : to);
      this._renderChecks();
    },
    _chkRowHtml(label, c) {
      const r = this._checkResOf(label).get(c.id), no = r ? null : this._checkNo(label, c), how = !r ? 'none' : { ok: 'ok', failed: 'bad', unsure: 'unsure' }[howStands(r)], open = this._chkOpen(c.id, no === 'left' ? 'unsure' : how);
      const WORD = { none: no === 'left' ? T('chk_no_left', { how: this._checkNoWas(label, c, { ok: T('chk_passes'), failed: T('chk_fails'), unsure: T('chk_unsure_w') }).toLowerCase() }) : no ? T('chk_no_again') : T('chk_not_run'), unsure: T('chk_unsure_w'), ok: T('chk_passes'), bad: T('chk_fails') }, i = how === 'bad' && r.res ? firstBad(r.res) : -1;
      const why = how === 'unsure' ? esc(r.unsure) : i >= 0 ? this._expText((r.exp || c.expect)[i], r.res[i].got, r.res[i]) : how === 'bad' && r.why ? esc(r.why) : '';
      this._chkMore.set(c.id, [
        { act: 'chk-edit', icon: 'mdi:pencil-outline', text: T('edit_2'), data: { id: c.id } },
        { act: 'chk-rule', icon: 'mdi:ruler', text: T('chk_rule_add'), data: { id: c.id } },
        { act: 'chk-explore-from', icon: 'mdi:compass-outline', text: T('chk_explore_from'), data: { id: c.id } },
        { act: 'chk-vary', icon: 'mdi:vector-difference', text: T('chk_vary'), data: { id: c.id } },
        { act: 'chk-export', icon: 'mdi:export-variant', text: T('chk_share'), data: { id: c.id } },
        { sep: true },
        { act: 'chk-del', icon: 'mdi:delete-outline', text: T('delete_3'), data: { id: c.id } },
      ]);
      // (a rule it is held to, said: the outcomes are what a run came to, a rule is the person's own)
      // (0.39.0b3) ... with what its answer rests on in the last run: it didn't come up, how often it did, what was counted
      const of = (x, i) => (r && r.res && canon((r.exp || c.expect)[i]) === canon(x) ? r.res[i] : null), held = c.expect.map((x, i) => (isRule(x) ? { x, rr: of(x, i) } : null)).filter(Boolean);
      // (0.39.0b11: in a check that fails, a rule that couldn't be told says so beside it; one that can't tell as a whole has said why)
      const rests = ({ x, rr }) => { const w = !rr ? '' : how === 'bad' && rr.says === 'cant' ? T('rr_cant', { why: this._ruleCant(rr) }) : this._ruleRests(x, rr); return w ? ` <span class="ckrest${rr.idle ? ' idle' : ''}">${esc(w)}</span>` : ''; };
      const ruleLines = held.map((h) => evid(this._expText(h.x) + rests(h), { icon: 'mdi:ruler', cls: 'ckrule' })).join(''), idle = held.filter((h) => h.rr && h.rr.idle).length;
      // (0.39.0b4) a run that wasn't over as the check ended: what the check says is of the time before that
      const going = r && how !== 'unsure' && r.going && r.going.length ? r.going.map((k) => this._checkName(k)).join(', ') : '';
      // (closed, what weakens a pass is still said: a word, and the rest on a tap)
      const weak = how === 'ok' && !open ? [idle ? P('chk_idle_n', idle) : '', going ? T('chk_going_w') : ''].filter(Boolean).join(', ') : '';
      const whole = ended(why), say = `<span class="ckhow">${why ? (how === 'bad' ? `<span class="srt">${esc(WORD.bad)}: </span>${whole}` : `${esc(WORD[how])}: ${whole}`) : esc(WORD[how])}</span>${weak ? `<span class="ckweak">${esc(weak)}</span>` : ''}`;
      const first = this._checkFirstBad(label) === c.id, again = how === 'unsure' && r.uncap ? btn({ kind: first ? 'primary' : 'secondary', act: 'chk-again', icon: 'mdi:record-circle-outline', text: T('chk_again'), data: { id: c.id }, title: T('chk_again_t'), label: T('chk_again_a', { name: c.name }) }) : '';
      return result({
        key: 'ck-' + c.id, how, cls: `ckr ck-${how}`, act: 'chk-fold', data: { id: c.id }, open, title: `<span class="ckn">${esc(c.name)}</span>`, say,
        body: evid(esc(this._checkFromSays(c, r && r.from)), { cls: 'ckfrom1' }) + evid(esc(c.steps.map((x) => unhtml(this._chkStepText(x))).join(' → ')), { cls: 'cksteps1' }) + (going ? evid(esc(T('chk_going_note', { what: going })), { icon: 'mdi:timer-sand', cls: 'ckgo' }) : '') + ruleLines,
        // (the next step for one that failed is to see it happen)
        actions: [again, btn({ kind: how === 'bad' && first ? 'primary' : again ? 'text' : 'secondary', act: 'chk-replay', icon: 'mdi:movie-open-play-outline', text: T('replay'), data: { id: c.id }, title: T('chk_replay_t'), label: T('chk_replay_a', { name: c.name }) }),
          btn({ kind: 'text', act: 'chk-run', icon: 'mdi:play-circle-outline', text: no === 'left' ? T('try_again') : r ? T('chk_run_again') : T('run_2'), data: { id: c.id }, title: T('chk_run_t'), label: r ? T('chk_run_again_a', { name: c.name }) : T('chk_run_a', { name: c.name }) })],
        more: btn({ kind: 'icon', act: 'chk-more', icon: 'mdi:dots-vertical', data: { id: c.id }, label: T('chk_more_a', { name: c.name }) }),
      });
    },
    // the function's own rules (0.39.0), under the checks they are held on: with none yet, one line
    _chkRulesHtml(label) {
      const fr = this._fnRules(label), own = this._checkRules(label).filter((x) => x.k !== 'times').length, add = btn({ kind: 'text', act: 'rules-edit', icon: 'mdi:plus', data: { add: '1' }, text: T('chk_rule_add') });
      const line = (x) => { const cv = x.k === 'times' ? null : this._ruleCover(label, x); return `<li class="ckrule"><ha-icon icon="mdi:ruler" aria-hidden="true"></ha-icon><span>${this._expText(x)}${cv ? ` <span class="ckrest${cv.came ? '' : ' idle'}">${esc(this._ruleCoverSays(cv))}</span>` : ''}</span></li>`; };
      return `<section class="fnrules" data-key="fnrules" aria-labelledby="fbckrules"><div class="frhead"><h4 id="fbckrules">${T('chk_rules_h')}${fr.length ? '' : ` <span class="muted">${T('rules_tab_none')}</span>`}</h4>${fr.length ? btn({ kind: 'text', act: 'rules-edit', icon: 'mdi:pencil-outline', text: T('rules_edit') }) : ''}${add}</div>`
        + (fr.length ? `<ul class="fnrl">${fr.map(line).join('')}</ul>` : '') + (own ? evid(P('rules_in_checks', own)) : '') + '</section>';
    },
    _chkMoreMenu(el) {
      const items = (this._chkMore && this._chkMore.get(el.dataset.id)) || [];
      if (items.length) this._menu(el, items);
    },

    // what every view of a box has under its head: the box's actions, then its tabs
    _inspBarInner(key, tab) { return this._inspActsHtml(key && this._model && this._model.nodes.get(key)) + this._inspTabsHtml(key, tab); },
    _inspBarHtml(key, tab) { return `<div class="ibar" data-tid="ibar" data-tab="${esc(tab)}">${this._inspBarInner(key, tab)}</div>`; },
    // the selection or a state changed: the actions shown follow (Turn off becomes Turn on; under the Sandbox lens,
    // the box selected has the sandbox's own actions at the top of the sandbox)
    _inspBarRefresh() {
      const st = this._dw && this._dw.state, d = this._$ && this._$.drawer;
      if (!st || !d) return;
      // under a lens the panel is the lens's: the box selected has its actions in a row at the top of it (History
      // narrowed to one box is that box's tab, with the whole bar)
      const h = d.querySelector('.ibarh'), lens = this._lensOf() !== 'now';
      if (h) {
        const n = lens && this._sel && this._model && this._model.nodes.get(this._sel);
        this._put(h, n ? `<span class="nbname">${esc(n.name)}</span>${this._inspActsHtml(n)}` : '');
      }
      if (lens) return;
      const bar = d.querySelector('.ibar');
      // (0.38.0rc25) the function's own panel has its own tabs: a box looked at before it is no part of them
      if (bar && bar.classList.contains('ifn')) { this._inspFnRefresh(); return; }
      if (bar) this._put(bar, this._inspBarInner(this._inspState().key, bar.dataset.tab));
    },
    // Tab from the selected box or row goes to the box's actions in the panel (its first button, else its tab)
    _inspFocus() {
      const d = this._$.drawer, S = this._inspState();
      if (d.hidden || !this._dw.state || S.key !== this._sel) return false;
      const b = d.querySelector('.iacts button:not([disabled]), .itabs [role="tab"][aria-selected="true"]');
      if (!b) return false;
      b.focus();
      return true;
    },
    // The panel follows the selection (a click on a box or a row, the keyboard): a box selected opens its panel, on
    // the tab last used on its kind; the selection let go closes a box's panel. A lens that's on keeps the panel, and
    // so does what would be lost (Home Assistant's editor, Tune with changes not saved).
    // asked: the person selected it themselves (a click, a key); otherwise the selection changed some other way
    // was: what was selected before. Whether the panel open then was that selection's own is noted now (from the
    // first change of a burst), not when the wait is over: a panel opened meanwhile is not the one that was let go
    _inspFollow(asked, was) {
      const S = this._inspState();
      S.asked = S.asked || !!asked;
      if (!('own' in S) && was !== undefined) S.own = this._inspBox() && S.key === was;
      this._clock.after('insp', 120, () => { const a = S.asked, o = S.own; S.asked = false; delete S.own; this._inspShow(a, o); });
    },
    // the drawer is showing a box's panel now
    _inspBox() {
      const st = this._dw.state, mode = st && st.mode;
      return mode === 'overview' || mode === 'impact' || (mode === 'tune' && !!st.key) || (mode === 'debug' && !!this._dbgOnly());
    },
    // whose panel it is (null: not a box's)
    _inspKey() { return this._inspBox() ? this._inspState().key || null : null; },
    // ... and it is the selected box's
    _inspOn() { return this._inspBox() && this._inspState().key === this._sel; },
    // a box's panel is narrower than a lens or Home Assistant's editor: it opens on every box picked, and the board
    // keeps most of its room
    _inspWidth() {
      const d = this._$ && this._$.drawer;
      if (!d) return;
      const open = !!this._dw.state, box = open && this._inspBox(), S = this._inspState();
      d.classList.toggle('ipanel', box);
      // (step 7) on a narrow board a box's panel and the function's are a sheet over the list or the board, two
      // thirds high, so what was tapped stays in sight; a lens and Home Assistant's editor keep the whole screen
      // (0.37.0rc3) the sandbox too: the board it plays on, and the bar of its steps, stay in sight above it
      const sbx = open && this._dw.state.mode === 'sandbox';
      d.classList.toggle('sbxd', sbx);
      // (0.39.0b3) the map's drawer too: the picture stays in sight above what is said of what was picked on it
      const sheet = !!this._compact && (box || sbx || (open && this._dw.state.mode === 'map') || (open && this._inspFn()));
      // (0.39.0) beside the board its edge is the grip: dragged it sizes the panel, clicked it takes the whole width and gives it back.
      // The width is kept for each kind of panel, for the person
      const side = open && !this._compact, kept = side && (this._data.ui.pw || {})[this._sideKind()];
      if (!sheet && !side) S.full = false;
      if (!this._cmpOn()) S.low = false;
      const all = (sheet || side) && this._inspFull(), w = !side ? '' : all ? '100%' : kept ? `clamp(320px,${Math.round(kept)}px,calc(100% - 200px))` : '', st = this._$.stage.style;
      if (st.getPropertyValue('--fb-dw') !== w) { if (w) st.setProperty('--fb-dw', w); else st.removeProperty('--fb-dw'); }
      const was = d.classList.contains('sheet');
      d.classList.toggle('sheet', sheet);
      d.classList.toggle('full', all);
      if (!sheet) d.style.height = '';
      const g = this._$.shgrip;
      g.hidden = !sheet && !side;
      g.classList.toggle('side', side);
      g.classList.toggle('full', all);
      g.setAttribute('aria-expanded', String(all));
      const word = side ? (all ? T('side_small') : T('side_full_t')) : all ? T('sheet_small') : T('sheet_full');
      if (g.getAttribute('aria-label') !== word) { g.setAttribute('aria-label', word); g.title = word; }
      if (sheet !== was) { this._olFit(); if (sheet) this._sheetSee(); }
      this._clock.frame('view-room', () => { this._viewRoom(); this._toastPlace(); });
    },
    // the row (or box) picked stays in sight above the sheet
    _sheetSee() {
      this._clock.frame('sheet-see', () => {
        const d = this._$.drawer;
        if (!d.classList.contains('sheet') || !this._sel) return;
        if (!this._olOn()) { this._showBox(this._sel); return; }
        const body = this._$.outline.querySelector('.olbody'), picked = body && body.querySelector('.olrow.sel');
        if (!picked) return;
        const br = body.getBoundingClientRect(), rr = picked.getBoundingClientRect(), top = d.getBoundingClientRect().top;
        if (rr.top < br.top || rr.bottom > top) body.scrollTop += rr.top - br.top - 8;
      });
    },
    // the grip: a tap (or Enter) switches between two thirds and the whole screen
    _sheetToggle() {
      const S = this._inspState();
      if (S.dragged) return;
      this._inspFullSet(!this._inspFull());
      this._inspWidth();
      this._fitLitbar();
      if (!this._inspFull()) this._sheetSee();
    },
    _gripOn(e) { if (e.type === 'pointerdown') this._sheetDown(e); else this._sideKey(e); },
    // as high (or as wide) as it goes: by hand; and, on a phone, by itself for a comparison (0.39.0b10): its answer, both moments and the
    // bars are read together. Made smaller there it stays so while that comparison is open, and what is opened next is as it was
    _inspFull() { const S = this._inspState(); return this._compact && this._cmpOn() ? !S.low : !!S.full; },
    _inspFullSet(on) { const S = this._inspState(); if (this._compact && this._cmpOn()) S.low = !on; else S.full = on; },
    // which width the panel goes by: a box's, the sandbox's, or a lens's and the function's
    _sideKind() { return this._inspBox() ? 'box' : this._dw.state && this._dw.state.mode === 'sandbox' ? 'sandbox' : 'wide'; },
    // a width kept for this kind of panel (px; null: as it comes)
    _sideSet(px) {
      const u = this._data.ui, k = this._sideKind(), to = Object.assign({}, u.pw);
      if (px == null) delete to[k]; else to[k] = Math.round(px);
      u.pw = to;
      this._inspState().full = false;
      this._save();
      this._inspWidth();
      this._fitLitbar();
    },
    _sideKey(e) {
      const by = { ArrowLeft: 32, ArrowRight: -32 }[e.key], d = this._$.drawer;
      if (!by || !this._$.shgrip.classList.contains('side')) return;
      e.preventDefault(); e.stopPropagation();
      const W = this._$.stage.clientWidth;
      this._sideSet(Math.max(320, Math.min(W - 200, Math.min(d.offsetWidth, W - 200) + by)));
    },
    _sideDown(e) {
      const g = this._$.shgrip, S = this._inspState(), R = this._$.stage.getBoundingClientRect(), x0 = e.clientX, w0 = this._$.drawer.offsetWidth;
      let moved = false, w = 0;
      const move = (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) < 5) return;
        if (!moved) { moved = true; g.classList.add('dragging'); this._$.drawer.classList.add('dragging'); }
        w = Math.max(320, Math.min(R.width, w0 + x0 - ev.clientX));
        this._$.stage.style.setProperty('--fb-dw', w + 'px');
      };
      const up = () => {
        g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
        g.classList.remove('dragging'); this._$.drawer.classList.remove('dragging');
        if (!moved) return;
        // the click that follows a drag is not one on the grip
        S.dragged = true;
        this._clock.after('sheet-drag', 0, () => { S.dragged = false; });
        // dragged (nearly) all the way across: the whole width, and the width it had is kept
        if (w > R.width - 120) { S.full = true; this._inspWidth(); this._fitLitbar(); return; }
        // ... let go near the size it comes with: that one, which goes with the window
        this._$.stage.style.removeProperty('--fb-dw');
        this._sideSet(Math.abs(this._$.drawer.offsetWidth - w) < 16 ? null : Math.min(w, R.width - 200));
      };
      try { g.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that's gone: the drag just doesn't follow */ }
      g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    },
    // ... dragged, the sheet follows the finger: let go high it takes the whole screen, low it closes, else two thirds
    _sheetDown(e) {
      const d = this._$.drawer, g = this._$.shgrip, S = this._inspState();
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (g.classList.contains('side')) { this._sideDown(e); return; }
      if (!d.classList.contains('sheet')) return;
      const box = d.parentElement.getBoundingClientRect(), y0 = e.clientY, h0 = d.getBoundingClientRect().height;
      let moved = false;
      const at = (ev) => Math.max(0, Math.min(box.height, h0 + (y0 - ev.clientY)));
      const move = (ev) => {
        if (!moved && Math.abs(ev.clientY - y0) < 6) return;
        moved = true;
        d.classList.add('dragging'); g.classList.add('dragging');
        d.style.height = at(ev) + 'px';
        g.style.bottom = at(ev) + 'px';
      };
      const up = (ev) => {
        g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
        d.classList.remove('dragging'); g.classList.remove('dragging');
        d.style.height = ''; g.style.bottom = '';
        if (!moved) return;
        // the click that follows a drag is not a tap on the grip
        S.dragged = true;
        this._clock.after('sheet-drag', 0, () => { S.dragged = false; });
        const part = ev.type === 'pointercancel' ? h0 / box.height : at(ev) / box.height;
        if (part < 0.4) { this._closeDrawer(); return; }
        this._inspFullSet(part > 0.82);
        this._inspWidth();
        this._fitLitbar();
        if (!this._inspFull()) this._sheetSee();
      };
      try { g.setPointerCapture(e.pointerId); } catch (err) { /* a pointer that's gone: the drag just doesn't follow */ }
      g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    },
    // asked (the default: a test or a caller that stands for the person's click): it opens for the selection, also
    // in place of what else is open. Not asked: only a box's panel that is open follows.
    _inspShow(asked = true, own) {
      this._clock.cancel('insp');
      if (!this._model || this._page || this._linking) return;
      const S = this._inspState(), st = this._dw.state, mode = st && st.mode;
      S.asked = false;
      delete S.own;
      // (Home Assistant's editor is held; a trace or another of its pages isn't an edit to lose, wherever it was opened from)
      if ((this._lensOf() !== 'now' && mode !== 'frame') || (mode === 'frame' && !!st.edKey) || (mode === 'tune' && (asked ? this._tuneHolds() : this._tuneUnsaved()))) { this._inspBarRefresh(); return; }
      const box = this._inspBox();
      const n = this._sel && this._model.nodes.get(this._sel);
      // only the selection's own panel is closed or moved by the selection changing (own: it was, when it changed):
      // one opened for another box some other way (back from the sandbox to a box's Tune, say), or opened since, is
      // not the panel that was let go
      if (!n) { if (box && own !== false) this._closeDrawer(); else this._inspBarRefresh(); return; }
      if (box && S.key === n.key) { this._inspBarRefresh(); return; }
      if (!asked && (!box || own === false)) { this._inspBarRefresh(); return; }
      // it opens beside the board without taking the focus from it (the keyboard is still on the boxes)
      if (!st) this._drawerNoFocus = true;
      S.key = n.key;
      this._inspGo(inspTab(this._inspTabsOf(n), null, S.last[inspKind(n)]));
      this._clock.after('insp-nf', 0, () => { this._drawerNoFocus = false; });
      // the box picked stays in sight beside its panel
      // (0.39.0b10: with what it is joined to, a moment later: _viewRoom)
      if (!this._olOn() && this._compact) this._clock.frame('insp-see', () => { if (this._sel === n.key) this._showBox(n.key); });
    },
    // a view saying which box and tab it is: the tabs' buttons act on that box, and the tab is the one last used on
    // its kind
    _inspAt(key, tab) {
      const S = this._inspState(), n = key && this._model && this._model.nodes.get(key);
      S.key = n ? key : null;
      if (n) S.last = inspRemember(S.last, n, tab);
    },
    // a tab picked: that view, for the same box
    _inspGo(tab) {
      const S = this._inspState(), n = S.key && this._model && this._model.nodes.get(S.key);
      if (!n || !this._inspTabsOf(n).includes(tab)) return;
      if (tab === 'overview') this._openOverview(n.key);
      else if (tab === 'tune') this._openTune(n);
      else if (tab === 'history') this._openDebug({ key: n.key, tab: inspKind(n) === 'logic' ? 'run' : 'all' });
      else if (tab === 'uses') this._openImpact(n.key);
    },

    // ---- Overview: what a box is and does, in words; read only
    async _openOverview(key) {
      const m = this._model, n = m && m.nodes.get(key);
      if (!n) return;
      this._closeMenu();
      this._capture = null;
      const st = this._dw.open('overview', { key });
      this._inspAt(key, 'overview');
      this._$.drawer.hidden = false;
      const S = this._inspState(), seq = ++S.seq, o = S.ov = { key, cfg: undefined, err: '' };
      this._ovDraw();
      this._fitLitbar();
      if (inspKind(n) !== 'logic') { o.cfg = null; return; }
      await this._svcWords();
      if (!this._dw.current(st) || seq !== S.seq) return;
      try { o.cfg = (await this._fetchConfig(key)) || null; } catch (e) { o.cfg = null; o.err = errText(e); }
      if (!this._dw.current(st) || seq !== S.seq) return;
      this._ovDraw();
    },
    // a config's triggers, checks and steps, each as a few sentences. One that is switched off does nothing: it is counted, not said
    _ovLogic(cfg) {
      const nm = this._says(), say = (sec) => (node) => this._tuneSentence({ sec, node });
      const few = (xs, most, as) => {
        const all = toList(xs).filter(Boolean), on = all.filter(stepIsOn), lines = on.flatMap(as).filter(Boolean);
        return { n: on.length, off: all.length - on.length, lines: lines.slice(0, most), more: Math.max(0, lines.length - most) };
      };
      return {
        trig: few(cfg.triggers || cfg.trigger, OV_FEW, say('trigger')),
        cond: few(cfg.conditions || cfg.condition, OV_FEW, say('condition')),
        act: few(cfg.actions || cfg.action || cfg.sequence, OV_STEPS, (a) => stepLines(a, nm, say('action'))),
      };
    },
    _ovDraw() {
      const S = this._inspState(), o = S.ov, d = this._$.drawer;
      if (!o || !this._dw.is('overview') || this._dw.state.key !== o.key) return;
      const n = this._model && this._model.nodes.get(o.key);
      if (!n) return;
      const key = n.key, kind = inspKind(n), s = this._status(n), label = this._model.label;
      const rows = [], kv = (k, v) => rows.push(`<dt>${esc(k)}</dt><dd>${v}</dd>`);
      const note = (t) => `<span class="ovl muted">${esc(t)}</span>`;
      const lines = (x) => x.lines.map((l) => `<span class="ovl">${esc(l)}</span>`).join('') + (x.more ? note(P('ov_more', x.more)) : '') + (x.off ? note(P('ov_off', x.off)) : '');
      kv(T('ov_state'), `${esc(s.text)}${n.kind === 'outside' ? ' ' + tag(T('ol_outside')) : ''}`);
      // (0.39.0b4) what this function uses without having it, or what uses its pieces from elsewhere: whose it is
      if (n.kind === 'outside' || n.kind === 'suggest') {
        const homes = this._homeOf(key, label);
        if (homes.length) kv(T('ov_home'), homes.map((l) => `<span class="ovhome">${esc(this._fnName(l))} ${btn({ kind: 'text', act: 'go', icon: 'mdi:arrow-right', text: T('ov_home_go'), label: T('ov_home_go_a', { fn: this._fnName(l) }), data: { label: l, key } })}</span>`).join(''));
        else if (n.kind === 'outside' && (n.domain === 'automation' || n.domain === 'script' || n.domain === 'scene')) kv(T('ov_home'), `<span class="muted">${T('ov_home_none')}</span>`);
      }
      if (kind === 'logic') {
        if (o.cfg === undefined) kv(T('ov_does'), `<span class="muted" role="status">${T('reading_configs')}</span>`);
        else if (!o.cfg) kv(T('ov_does'), `<span class="muted">${esc(o.err || T('ov_no_config'))}</span>`);
        else if (o.cfg.use_blueprint) kv(T('ov_does'), esc(T('ov_blueprint', { path: (o.cfg.use_blueprint && o.cfg.use_blueprint.path) || '' })));
        else {
          const L = this._ovLogic(o.cfg);
          if (n.domain === 'automation') kv(T('ov_starts'), L.trig.n ? lines(L.trig) : note(L.trig.off ? P('ov_trig_off', L.trig.off) : T('ov_no_trig')));
          if (L.cond.n || L.cond.off) kv(T('ov_checks'), lines(L.cond));
          kv(T('ov_then'), L.act.n ? lines(L.act) : note(L.act.off ? P('ov_act_off', L.act.off) : T('ov_no_act')));
        }
        // its newest stored run, with its trace a click away
        const r = (this._runs || []).find((x) => x.key === key);
        if (r) kv(T('ov_last_run'), `${esc(OUTCOME(r).text)} · ${esc(clock(r.timestamp && r.timestamp.start))} ${btn({ kind: 'text', act: 'cause-trace', icon: 'mdi:timeline-clock-outline', text: T('cz_trace'), data: { key, rid: r.run_id } })}`);
      }
      const wired = this._conn && this._conn.get(key);
      if (wired) kv(T('ov_wired'), esc(wired) + '.');
      const pins = this._tunePins(label).filter((p) => p.k === key).length;
      if (pins && this._canTune(n)) kv(T('ov_pinned'), `${esc(P('ov_pins', pins))} ${btn({ kind: 'text', act: 'insp-tab', text: T('tune_btn'), data: { v: 'tune' } })}`);
      const probs = n.prob ? this._probTitle(key).split('\n').filter(Boolean) : [];
      const probBox = probs.length ? section({ key: 'ovprob', title: P('ov_probs', probs.length), body: `<ul class="ovprobs p-${esc(n.prob)}">${probs.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>${btn({ kind: 'text', act: 'problems', icon: 'mdi:alert-outline', text: T('ov_probs_open') })}` }) : '';
      this._put(d, `<div class="dhead">${this._goBackBtn()}<span class="dtitle">${esc(n.name)}</span>${helpBtn('board#the-panel', T('insp_help'))}${btn({ kind: 'icon', act: 'close', icon: 'mdi:close', label: T('close') })}</div>`
        + this._inspBarHtml(key, 'overview')
        + `<div class="ovw"><dl class="ovkv">${rows.join('')}</dl>${probBox}</div>`);
    },
};
