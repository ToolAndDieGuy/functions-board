import { isIdentity, AUTO_RECIPE_KINDS, P, T, autoDesc, autoSame, autoSameV015, btn, cleanAutoRecipe, cleanNotify, dialog, dialogFoot, errText, esc, generateAutoRecipe, leftOpenStates, nbDesc, nbSame, notifyPhones, notifyScript, notifyTargets, seg, slugify, toList, applyChanges } from '../lib/index.js';

const galleryItems = () => [
  { cat: 'notify', act: 'nb-new', kind: 'notify', icon: 'mdi:bell-ring-outline', title: T('nb_button'), desc: T('rcp_d_notify'), badge: 'script' },
  { cat: 'template', act: 'tw-open', kind: 'count', icon: 'mdi:counter', title: T('tw_goal_count'), desc: T('tw_goal_count_d'), badge: 'sensor' },
  { cat: 'template', act: 'tw-open', kind: 'yesno', icon: 'mdi:check-decagram-outline', title: T('tw_goal_yesno'), desc: T('tw_goal_yesno_d'), badge: 'binary_sensor' },
  { cat: 'template', act: 'tw-open', kind: 'names', icon: 'mdi:format-list-bulleted', title: T('tw_goal_names'), desc: T('tw_goal_names_d'), badge: 'sensor' },
  { cat: 'template', act: 'tw-open', kind: 'number', icon: 'mdi:sigma', title: T('tw_goal_number'), desc: T('tw_goal_number_d'), badge: 'sensor' },
  { cat: 'template', act: 'tw-open', kind: 'value', icon: 'mdi:numeric', title: T('tw_goal_value'), desc: T('tw_goal_value_d'), badge: 'sensor' },
  { cat: 'template', act: 'tw-open', kind: 'above', icon: 'mdi:arrow-collapse-up', title: T('tw_goal_above'), desc: T('tw_goal_above_d'), badge: 'binary_sensor' },
  { cat: 'template', act: 'tw-open', kind: 'words', icon: 'mdi:message-text-outline', title: T('tw_goal_words'), desc: T('tw_goal_words_d'), badge: 'sensor' },
  { cat: 'template', act: 'tw-open', kind: 'since', icon: 'mdi:timer-sand', title: T('tw_goal_since'), desc: T('tw_goal_since_d'), badge: 'sensor' },
  { cat: 'template', act: 'tw-open', kind: 'until', icon: 'mdi:calendar-clock', title: T('tw_goal_until'), desc: T('tw_goal_until_d'), badge: 'sensor' },
  { cat: 'template', act: 'tw-open', kind: 'window', icon: 'mdi:clock-time-four-outline', title: T('tw_goal_window'), desc: T('tw_goal_window_d'), badge: 'binary_sensor' },
  { cat: 'template', act: 'tw-open', kind: 'logic', icon: 'mdi:set-center', title: T('tw_goal_logic'), desc: T('tw_goal_logic_d'), badge: 'binary_sensor' },
  { cat: 'template', act: 'tw-open', kind: 'message', icon: 'mdi:text-box-edit-outline', title: T('tw_goal_message'), desc: T('tw_goal_message_d'), badge: 'sensor' },
  { cat: 'template', act: 'tw-open', kind: 'sun', icon: 'mdi:weather-sunset', title: T('tw_goal_sun'), desc: T('tw_goal_sun_d'), badge: 'sensor' },
  { cat: 'template', act: 'tw-open', kind: 'remember', icon: 'mdi:history', title: T('tw_goal_remember'), desc: T('tw_goal_remember_d'), badge: 'sensor' },
  { cat: 'automation', act: 'ar-new', kind: 'auto_left_open', icon: 'mdi:door-open', title: T('ar_left_open'), desc: T('ar_left_open_d'), badge: 'automation' },
  { cat: 'automation', act: 'ar-new', kind: 'auto_motion_light', icon: 'mdi:motion-sensor', title: T('ar_motion_light'), desc: T('ar_motion_light_d'), badge: 'automation' },
];

export const buildersPart = {
    /* ======================================================================================================
       part: builders: the Recipes menu and gallery (0.11.3, 0.15.0): the notification builder, the automation
       recipes (left open or on, motion light), and Template Studio's goals, which the gallery opens in the studio
       (ui/wizard.js). Owns _bld (PARTS): only its own methods use it; the other parts ask its methods.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._bld = null; },
        // the builders & 12-Recipes Gallery (0.11.3 / 0.15.0)
        actions: {
          'recipes': (el, { need }) => { if (need()) { const at = this._menuAt(el, 'add-menu'); if (this._menuEl && this._menuAnchor === at && at === el) this._closeMenu(); else this._bldMenu(at); } },
          'rcp-gallery': (el, { need }) => { if (need() && !this._ver) this._rcpGallery(); },
          'rcp-cat': (el) => { if (this._bld && this._bld.mode === 'gallery') { this._bld.cat = el.dataset.v; this._rcpGalleryShow(); } },
          'nb-new': (el, { need }) => { if (need() && !this._ver) this._bldNew(); },
          'nb-add-btn': () => { this._bldButton(true); },
          'nb-del-btn': (el) => { this._bldButton(false, +el.dataset.i); },
          'nb-save': () => this._bldSave(),
          'nb-try': () => { this._bldTry(); },
          'nb-ha': () => { this._bldHA(); },
          'ar-new': (el, { need }) => { if (need() && !this._ver) this._arNew(el.dataset.kind); },
          'ar-save': () => this._arSave(),
          'ar-try': () => { this._arTry(); },
          'ar-ha': () => { this._arHA(); },
        },
        change: (t) => this._bldChange(t),
        input: (t) => this._bldInput(t),
      };
    },
    // the builder record ({ kind, spec }) for a script, automation, or template helper in the open function
    _bldEntry(key) {
      const label = this._data && this._data.ui.current, L = label && this._data.layouts[label];
      const b = L && L.builders && L.builders[key];
      return b && b.kind && b.spec ? b : null;
    },
    _bldSpec(key) {
      const b = this._bldEntry(key);
      return b && b.kind === 'notify' ? b.spec : null;
    },
    _bldHas(key) { return !this._ver && !!this._bldEntry(key); },
    // Edit on a recipe-made item: reopens in its recipe while still unchanged; edited by hand, opens in HA's editor
    async _bldEdit(n) {
      const entry = this._bldEntry(n.key);
      if (!entry) { this._openItem(n, true); return; }
      if (entry.kind === 'blocks') { if (!(await this._twFromHelper(n))) { this._toast(T('nb_by_hand')); this._openItem(n, true); } return; }
      if (AUTO_RECIPE_KINDS.has(entry.kind)) {
        const cfg = await this._fetchConfig(n.key);
        // 0.15's recipes had bugs (0.16.2): what they made still reopens here, and saving it again writes the fixed version
        const old = !autoSame(cfg, entry.kind, entry.spec) && autoSameV015(cfg, entry.kind, entry.spec);
        if (!old && !autoSame(cfg, entry.kind, entry.spec)) { this._toast(T('nb_by_hand')); this._openItem(n, true); return; }
        // (0.36.11) what's stored now: saving writes only over this (lib/change.js)
        const base = await this._readStoredConfig('automation', this._itemId(n));
        if (!base) { this._openItem(n, true); return; }
        this._arOpen({ kind: entry.kind, key: n.key, oid: this._itemId(n), base, spec: JSON.parse(JSON.stringify(entry.spec)), name: cfg.alias || n.name, desc: autoDesc(cfg.description), old });
        return;
      }
      const spec = entry.kind === 'notify' ? entry.spec : null, cfg = spec ? await this._fetchConfig(n.key) : null;
      if (!spec || !nbSame(cfg, spec)) { if (spec) this._toast(T('nb_by_hand')); this._openItem(n, true); return; }
      const base = await this._readStoredConfig('script', this._itemId(n));
      if (!base) { this._openItem(n, true); return; }
      this._bldOpen({ key: n.key, oid: this._itemId(n), base, spec: JSON.parse(JSON.stringify(spec)), name: cfg.alias || n.name, icon: cfg.icon || null, desc: nbDesc(cfg.description) });
    },
    // the Recipes menu: what it can build, then the gallery of every recipe
    _bldMenu(btn) {
      const fullHint = this._full() ? '' : ' ' + T('full_manager_only_switch_it');
      this._menu(btn, [
        { act: 'nb-new', icon: 'mdi:bell-plus-outline', text: T('nb_button'), title: T('nb_new_t') + fullHint },
        { act: 'ar-new', data: { kind: 'auto_left_open' }, icon: 'mdi:door-open', text: T('ar_left_open'), title: T('ar_left_open_d') + fullHint },
        { act: 'ar-new', data: { kind: 'auto_motion_light' }, icon: 'mdi:motion-sensor', text: T('ar_motion_light'), title: T('ar_motion_light_d') + fullHint },
        { sep: true },
        { act: 'rcp-gallery', icon: 'mdi:book-open-variant', text: T('rcp_gallery_btn'), title: T('rcp_gallery_t') },
      ], T('rcp_h'));
    },
    // the gallery: every recipe, by what it makes, with a search
    _rcpGallery(cat, q) {
      this._closeMenu();
      this._bld = { mode: 'gallery', cat: cat || 'all', q: q || '' };
      this._rcpGalleryShow();
    },
    _rcpGalleryShow() {
      const b = this._bld, m = this._$.modal;
      if (!b || b.mode !== 'gallery') return;
      const q = (b.q || '').trim().toLowerCase();
      const cats = [
        ['all', T('all')],
        ['template', T('rcp_cat_template')],
        ['notify', T('rcp_cat_notify')],
        ['automation', T('rcp_cat_auto')],
      ];
      const badgeLabel = (k) => (k === 'sensor' ? T('ts_dom_sensor') : k === 'binary_sensor' ? T('ts_dom_binary') : k === 'script' ? T('script') : T('automation'));
      const items = galleryItems().filter((r) => (b.cat === 'all' || r.cat === b.cat) && (!q || r.title.toLowerCase().includes(q) || r.desc.toLowerCase().includes(q)));
      m.hidden = false;
      m.innerHTML = dialog({ help: 'building#recipes',
        cls: 'rcpdlg', wide: true, icon: 'mdi:book-open-variant', title: T('rcp_gallery_h'), lead: T('rcp_gallery_lead'),
        body: `<div class="rcpbar">${seg({ act: 'rcp-cat', value: b.cat, label: T('rcp_cats_a'), options: cats })}
          <input name="rcpq" value="${esc(b.q)}" placeholder="${esc(T('rcp_search_ph'))}" aria-label="${esc(T('rcp_search_ph'))}"></div>
        <div class="rcpgrid">${items.map((r) => `<button class="rcpcard" data-act="${r.act}" data-kind="${r.kind}"><div class="rcpctop"><ha-icon icon="${r.icon}"></ha-icon><b>${esc(r.title)}</b><span class="tsbadge">${esc(badgeLabel(r.badge))}</span></div><span>${esc(r.desc)}</span></button>`).join('') || `<div class="muted">${T('rcp_none')}</div>`}</div>`,
        foot: dialogFoot({ left: [btn({ kind: 'text', act: 'tw-open', icon: 'mdi:code-braces-box', text: T('tw_menu_btn') })], cancel: 'close' }),
      });
    },
    // a new notification for the open function
    _bldNew() {
      const tg = this._bldTargets();
      this._bldOpen({ key: null, oid: null, name: '', icon: null, desc: '',
        spec: { title: '', message: '', phones: [], people: [], speakers: [], tts: tg.tts.length ? tg.tts[0].id : null, say: '', speakAlways: false, level: 'normal', tag: '', buttons: [], wait: 30, timeout: [], clear: true, quiet: null } });
    },
    _bldOpen(b) {
      this._closeMenu();
      this._bld = Object.assign({ mode: 'notify', label: this._data.ui.current, sel: {}, kept: {}, qf: '22:00', qt: '07:00' }, b);
      this._bldShow();
    },
    _bldTargets() {
      return notifyTargets({ states: this._hass.states, entities: this._ents, devices: this._devs, services: (this._hass.services || {}).notify });
    },
    // the dialog, from what's picked so far (_bldRead keeps the form in _bld before it's drawn again)
    _bldShow() {
      const b = this._bld;
      if (!b || b.mode !== 'notify' || !this._data || this._data.ui.current !== b.label) return;
      const s = b.spec, tg = this._bldTargets(), m = this._$.modal, full = this._full();
      b.targets = tg; b.sel = {}; b.kept = {};
      const ck = (name, value, on, text, more) => `<label class="chk"><input type="checkbox" name="${name}" value="${esc(value)}"${on ? ' checked' : ''}${more || ''}>${text}</label>`;
      const os = (p) => (p.os === 'ios' ? 'iOS' : 'Android');
      const ppl = new Map(s.people.map((p) => [p.id, p])), ph = new Set(s.phones.map((p) => p.svc)), sp = new Set(s.speakers);
      const people = tg.people.map((p) => {
        const on = ppl.get(p.id), has = p.phones.length > 0;
        return `<div class="nbrow">${ck('nbp', p.id, !!on && has, `${esc(p.name)} <span class="muted">${has ? esc(p.phones.map((x) => `${x.name} (${os(x)})`).join(', ')) : T('nb_no_phone')}</span>`, has ? '' : ' disabled')}${has ? ck('nbaway', p.id, !!(on && on.away), T('nb_only_away')) : ''}</div>`;
      }).join('');
      const phones = tg.phones.map((p) => ck('nbph', p.svc, ph.has(p.svc), `${esc(p.name)} <span class="muted">${os(p)}</span>`)).join('');
      const opt = (v, l, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(l)}</option>`;
      const speak = tg.tts.length ? `<label>${T('nb_tts')}<select name="nbtts">${opt('', T('nb_no_speaking'), !s.tts)}${tg.tts.map((x) => opt(x.id, x.name, s.tts === x.id)).join('')}</select></label>`
        + `<div class="nblist" role="group" aria-label="${esc(T('nb_speakers'))}">${tg.speakers.map((x) => ck('nbsp', x.id, sp.has(x.id), esc(x.name))).join('') || `<span class="muted">${T('nb_no_speakers')}</span>`}</div>`
        + `<label>${T('nb_say')}<input name="nbsay" value="${esc(s.say)}" placeholder="${esc(T('nb_say_ph'))}"></label>${ck('nbalways', '1', s.speakAlways, T('nb_always'))}`
        : `<span class="muted">${T('nb_no_tts')}</span>`;
      const lv = [['normal', T('nb_l_normal')], ['time', T('nb_l_time')], ['critical', T('nb_l_critical')]];
      const btns = s.buttons.map((x, i) => `<div class="nbbtn"><div class="nbrow"><label class="nbgrow">${T('nb_button_n', { n: i + 1 })}<input name="nbbt" value="${esc(x.title)}" maxlength="64" placeholder="${esc(T('nb_button_ph'))}"></label><button class="chip" data-act="nb-del-btn" data-i="${i}" title="${esc(T('nb_del_btn_t'))}">${T('remove')}</button></div><div class="selbox" data-nbsel="b${i}">${this._bldActSel('b' + i, x.then, T('nb_then'))}</div></div>`).join('');
      m.hidden = false;
      m.innerHTML = dialog({ help: 'building#the-notification-builder',
        cls: 'nbdlg', icon: 'mdi:message-badge-outline', title: b.oid ? T('nb_h_edit', { name: esc(b.name) }) : T('nb_h'), lead: T('nb_lead'),
        body: `<div class="nbbody">
        <label>${T('name')}<input name="nbname" value="${esc(b.name)}" placeholder="${esc(T('nb_name_ph'))}"></label>
        <label>${T('description')}<input name="nbdesc" value="${esc(b.desc)}"></label>
        <fieldset><legend>${T('nb_what')}</legend><label>${T('nb_title')}<input name="nbtitle" value="${esc(s.title)}" maxlength="200"></label><label>${T('nb_message')}<textarea name="nbmsg" rows="3" maxlength="4000">${esc(s.message)}</textarea></label><div class="hint">${T('nb_tpl_hint')}</div></fieldset>
        <fieldset><legend>${T('nb_to')}</legend>${people ? `<div class="nbsub">${T('nb_people')}</div>${people}` : ''}${phones ? `<div class="nbsub">${T('nb_phones')}</div><div class="nbrow">${phones}</div>` : ''}${people || phones ? '' : `<span class="muted">${T('nb_no_phones')}</span>`}</fieldset>
        <fieldset><legend>${T('nb_speak')}</legend>${speak}</fieldset>
        <fieldset><legend>${T('nb_how')}</legend><label>${T('nb_level')}<select name="nblevel">${lv.map(([v, l]) => opt(v, l, s.level === v)).join('')}</select></label>
          <label>${T('nb_tag')}<input name="nbtag" value="${esc(s.tag)}" maxlength="64" placeholder="${esc(T('nb_tag_ph'))}"></label>
          ${ck('nbq', '1', !!s.quiet, T('nb_quiet'))}<div class="nbrow nbqh"${s.quiet ? '' : ' hidden'}><label>${T('nb_from')}<input type="time" name="nbqf" value="${esc(s.quiet ? s.quiet.from : b.qf)}"></label><label>${T('nb_until')}<input type="time" name="nbqt" value="${esc(s.quiet ? s.quiet.to : b.qt)}"></label></div><div class="hint">${T('nb_quiet_hint')}</div></fieldset>
        <fieldset><legend>${T('nb_buttons')}</legend><div class="hint">${T('nb_buttons_hint')}</div>${btns}${s.buttons.length < 3 ? `<div><button class="chip" data-act="nb-add-btn"><ha-icon icon="mdi:plus"></ha-icon>${T('nb_add_btn')}</button></div>` : ''}
          <div class="nbans"${s.buttons.length ? '' : ' hidden'}><label>${T('nb_wait')}<input type="number" name="nbwait" min="1" max="1440" value="${esc(s.wait)}"></label><div class="selbox" data-nbsel="timeout">${this._bldActSel('timeout', s.timeout, T('nb_timeout'))}</div>${ck('nbclear', '1', s.clear, T('nb_clear'))}</div></fieldset>
        <div class="aval" role="alert"></div></div>`,
        foot: dialogFoot({
          left: (b.oid ? [btn({ kind: 'text', act: 'nb-ha', icon: 'mdi:open-in-new', text: T('nb_ha') })] : []).concat([btn({ kind: 'text', act: 'nb-try', icon: 'mdi:flask-outline', text: T('ver_try'), title: T('nb_try_t') })]),
          primary: { act: 'nb-save', text: T('save'), disabled: !full }, reason: full ? '' : T('full_manager_only_switch_it'),
        }),
      });
      this._bldMount();
      this._clock.after('focus', 50, () => { const i = m.querySelector('input[name="nbname"]'); if (i && !m.contains(this.shadowRoot.activeElement)) i.focus(); });
    },
    _bldActSel(k, acts, text) {
      const b = this._bld, cur = this._bldActKey(acts), opts = [['', T('nb_nothing')]].concat(this._bldRunnable());
      if (cur === 'keep') { b.kept[k] = acts; opts.push(['keep', P('nb_as_set_up', acts.length)]); }
      return `<label>${text}<select data-nbact="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    },
    _bldActKey(acts) {
      const a = toList(acts);
      if (!a.length) return '';
      if (a.length === 1 && Object.keys(a[0]).length === 1 && /^script\.[a-z0-9_]+$/.test(a[0].action || '')) return 'run:' + a[0].action;
      if (a.length === 1 && a[0].action === 'scene.turn_on' && a[0].target && typeof a[0].target.entity_id === 'string' && Object.keys(a[0]).length === 2) return 'scene:' + a[0].target.entity_id;
      return 'keep';
    },
    _bldRunnable() {
      const b = this._bld, mine = new Set(this._model ? this._model.nodes.keys() : []), self = b.oid && b.mode === 'notify' ? 'script.' + b.oid : null;
      const ids = Object.keys(this._hass.states).filter((k) => /^(script|scene)\./.test(k) && k !== self);
      ids.sort((x, y) => (mine.has(y) - mine.has(x)) || this._boxName(x).localeCompare(this._boxName(y)));
      return ids.map((k) => [(k.startsWith('scene.') ? 'scene:' : 'run:') + k, (k.startsWith('scene.') ? T('nb_scene_x', { name: this._boxName(k) }) : T('nb_run_x', { name: this._boxName(k) }))]);
    },
    _bldMount() {
      const b = this._bld, m = this._$.modal;
      this._ensureSelector().then((ok) => {
        if (!ok || this._bld !== b || !m.querySelector('.nbdlg, .ardlg')) return;
        m.querySelectorAll('.selbox[data-nbsel]').forEach((box) => {
          const k = box.dataset.nbsel;
          const acts = b.mode === 'auto' ? (k === 'cleared' ? b.spec.cleared : b.spec.then)
            : (k === 'timeout' ? b.spec.timeout : (b.spec.buttons[+k.slice(1)] || {}).then);
          const el = document.createElement('ha-selector');
          el.hass = this._hass; el.selector = { action: {} };
          el.label = b.mode === 'auto' ? (k === 'cleared' ? T('ar_cleared_act') : T('ar_then_act')) : (k === 'timeout' ? T('nb_timeout') : T('nb_then'));
          el.value = toList(acts);
          b.sel[k] = toList(acts);
          el.addEventListener('value-changed', (e) => { e.stopPropagation(); b.sel[k] = toList(e.detail.value); el.value = e.detail.value; });
          box.innerHTML = ''; box.appendChild(el);
        });
      });
    },
    _bldActs(k) {
      const b = this._bld;
      if (b.sel[k] !== undefined) return b.sel[k];
      const e = this._$.modal.querySelector(`select[data-nbact="${k}"]`), v = e ? e.value : '';
      if (v === 'keep') return b.kept[k] || [];
      if (v.startsWith('run:')) return [{ action: v.slice(4) }];
      if (v.startsWith('scene:')) return [{ action: 'scene.turn_on', target: { entity_id: v.slice(6) } }];
      return [];
    },
    _bldRead() {
      const b = this._bld, s = b.spec, tg = b.targets, m = this._$.modal, q = (x) => m.querySelector(x);
      if (!q('.nbdlg')) return;
      const val = (n) => { const e = q(`[name="${n}"]`); return e ? e.value : ''; };
      const on = (n, v) => !!q(`input[name="${n}"][value="${CSS.escape(v)}"]:checked`);
      b.name = val('nbname').trim(); b.desc = val('nbdesc').trim();
      s.title = val('nbtitle'); s.message = val('nbmsg');
      s.people = tg.people.filter((p) => on('nbp', p.id)).map((p) => ({ id: p.id, away: on('nbaway', p.id), phones: p.phones }));
      s.phones = tg.phones.filter((p) => on('nbph', p.svc));
      if (q('[name="nbtts"]')) { s.tts = val('nbtts') || null; s.speakers = tg.speakers.filter((x) => on('nbsp', x.id)).map((x) => x.id); s.say = val('nbsay'); s.speakAlways = on('nbalways', '1'); }
      s.level = val('nblevel') || 'normal'; s.tag = val('nbtag').trim();
      b.qf = val('nbqf') || b.qf; b.qt = val('nbqt') || b.qt;
      s.quiet = on('nbq', '1') ? { from: b.qf, to: b.qt } : null;
      s.buttons = [...m.querySelectorAll('input[name="nbbt"]')].map((e, i) => ({ title: e.value, then: this._bldActs('b' + i) }));
      if (q('[name="nbwait"]')) s.wait = +val('nbwait') || 30;
      s.timeout = this._bldActs('timeout'); s.clear = on('nbclear', '1');
    },
    _bldChange(t) {
      if (!this._bld || !t.closest || !t.closest('.nbdlg, .ardlg')) return false;
      const m = this._$.modal;
      if (t.name === 'nbq') { const r = m.querySelector('.nbqh'); if (r) r.hidden = !t.checked; }
      // a left-open alert's entity picked: the states offered are its kind's, starting from what "left" means for it
      if (t.name === 'ar_ent' && this._bld.mode === 'auto') {
        this._arRead();
        const sts = leftOpenStates(t.value, this._hass.states[t.value]);
        if (!sts.some(([v]) => v === this._bld.spec.state)) this._bld.spec.state = sts[0][0];
        this._arShow();
        const e = this._$.modal.querySelector('select[name="ar_ent"]');
        if (e) e.focus();
        return true;
      }
      if (t.name === 'nbaway' && t.checked) { const p = m.querySelector(`input[name="nbp"][value="${CSS.escape(t.value)}"]`); if (p && !p.disabled) p.checked = true; }
      return true;
    },
    _bldInput(t) {
      if (!this._bld || this._bld.mode !== 'gallery' || t.name !== 'rcpq') return false;
      this._bld.q = t.value;
      const pos = t.selectionStart;
      this._rcpGalleryShow();
      const ni = this._$.modal.querySelector('input[name="rcpq"]');
      if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (e) { /* non-selectable */ } }
      return true;
    },
    _bldButton(add, i) {
      this._bldRead();
      const s = this._bld.spec;
      if (add && s.buttons.length < 3) s.buttons.push({ title: '', then: [] });
      if (!add) s.buttons.splice(i, 1);
      this._bldShow();
      const ins = this._$.modal.querySelectorAll('input[name="nbbt"]');
      if (add && ins.length) ins[ins.length - 1].focus();
    },
    _bldWhy(spec, name, raw) {
      if (!name) return T('nb_need_name');
      if (!spec.message.trim()) return T('nb_need_message');
      if (raw && Array.isArray(raw.buttons) && raw.buttons.some((b) => !String((b && b.title) || '').trim())) return T('nb_need_btn_title');
      if (!notifyPhones(spec).length && !(spec.tts && spec.speakers.length)) return T('nb_need_to');
      if (spec.buttons.length && !notifyPhones(spec).length) return T('nb_need_phone');
      return null;
    },
    _bldNewId(name) {
      // (0.36.11, J02) a script's config is kept under its first id, which stays when its entity id is renamed: an id is
      // free only when no script's entity and no script's config has it
      const base = slugify(name) || 'notification', keys = new Set(this._ents.filter((e) => e.platform === 'script' && e.unique_id != null).map((e) => String(e.unique_id)));
      let id = base, n = 2;
      while (this._hass.states['script.' + id] || this._entMap.has('script.' + id) || keys.has(id)) id = base + '_' + n++;
      return id;
    },
    async _bldSave() {
      if (!this._full()) return;
      this._bldRead();
      const b = this._bld, m = this._$.modal, val = m.querySelector('.aval'), goBtn = m.querySelector('[data-act="nb-save"]');
      const spec = cleanNotify(b.spec), why = this._bldWhy(spec, b.name, b.spec);
      if (why) { val.textContent = why; return; }
      const label = b.label, oid = b.oid || this._bldNewId(b.name), key = 'script.' + oid;
      const cfg = notifyScript(spec, { alias: b.name, icon: b.icon, description: b.desc });
      const before = b.oid ? b.base : null, L = this._layout(label), had = L.builders && L.builders[key] ? L.builders[key].spec : null;
      goBtn.disabled = true;
      // (0.22.0: the script's write recorded by the gateway, for Undo; the spec kept in the layout beside it)
      const rec = this._rec();
      const setSpec = (sp) => {
        const LL = this._layout(label);
        LL.builders = Object.assign({}, LL.builders || {});
        if (sp) LL.builders[key] = { kind: 'notify', spec: sp }; else delete LL.builders[key];
        this._save();
      };
      // only over what the builder opened on; a new one only under an id nothing has (lib/change.js)
      let r;
      try { r = await applyChanges(rec, [{ dom: 'script', id: oid, on: before, to: cfg, name: b.name }]); } catch (e) { val.textContent = T('nb_not_saved', { e: errText(e) }); goBtn.disabled = false; return; }
      const refused = this._applyWhy(r);
      // (0.37.1, N29) refused with something possibly written (no answer came): that is an undo step all the same
      if (refused) { this._keep(rec, { label, text: b.oid ? T('nb_step_edit', { name: b.name }) : T('nb_step_new', { name: b.name }), onUndo: () => { this._store.changed('cfg:'); } }); val.textContent = refused; goBtn.disabled = r.stale.length > 0; return; }
      setSpec(spec);
      let labelled = null;
      // (0.37.1b6) labelled in the same change set: Undo takes the label off with the script, Redo puts it on the script
      // made again (found by who it is: the script's own id)
      if (!b.oid) labelled = await this._bldLabel(rec.entity((x) => x.platform === 'script' && String(x.unique_id) === oid, key), label, rec);
      this._closeModal();
      this._bld = null;
      this._keep(rec, {
        label, text: b.oid ? T('nb_step_edit', { name: b.name }) : T('nb_step_new', { name: b.name }),
        onUndo: () => { this._store.changed('cfg:'); setSpec(had); },
        onRedo: () => { this._store.changed('cfg:'); setSpec(spec); },
      });
      this._toast(b.oid ? T('nb_saved', { name: b.name }) : labelled === false ? T('nb_made_unlabelled', { name: b.name }) : T('nb_made', { name: b.name, fnName: this._fnName(label) }), [{ text: T('undo'), fn: () => this._undo() }]);
    },
    // (0.22.0: once Home Assistant has its registry entry, through the write gateway's find)
    // (0.37.1, a third review: 18) only once the registry entry there is the one just made (mine: its owner, a config
    // entry or the script's own id), never whatever has that entity id
    // (0.37.1b6, one undo path) in the change set rec: t is a target (rec.entity(), rec.made()), the one entity just made
    // found by who it is, each time it is labelled (Redo makes it again, maybe under another id), or an entity id found
    // already. False when it never appeared
    async _bldLabel(t, label, rec) {
      for (let i = 0; i < 3; i++) {
        try { await this._label(t, label, true, true, rec); return true; } catch (e) {
          if (e && (e.code === 'gone' || e.code === 'no_snapshot')) return false;
          await this._clock.pause(300);
        }
      }
      return false;
    },
    async _bldTry() {
      this._bldRead();
      const b = this._bld, spec = cleanNotify(b.spec), why = this._bldWhy(spec, b.name || T('nb_default_name'), b.spec);
      if (why) { this._$.modal.querySelector('.aval').textContent = why; return; }
      const key = 'script.' + (b.oid || this._bldNewId(b.name || T('nb_default_name')));
      const cfg = notifyScript(spec, { alias: b.name || T('nb_default_name'), icon: b.icon, description: b.desc });
      this._closeModal();
      await this._openSandbox({ extra: { id: key, cfg } });
      if (!this._sbxOn()) return;
      this._toast(T('nb_tried', { name: b.name || T('nb_default_name') }), [{ text: T('nb_back'), fn: () => this._bldShow() }]);
      await this._sbxStep({ op: 'run', id: key, conds: true });
    },
    _bldHA() {
      const b = this._bld, n = this._model && this._model.nodes.get('script.' + b.oid);
      this._closeModal(); this._bld = null;
      if (n) this._openItem(n, true);
    },

    // ---- the automation recipes: left open or on, and motion light ----
    _arNew(kind) {
      const k = AUTO_RECIPE_KINDS.has(kind) ? kind : 'auto_left_open';
      this._arOpen({ kind: k, key: null, oid: null, name: '', desc: '', spec: cleanAutoRecipe(k, {}) });
    },
    _arOpen(b) {
      this._closeMenu();
      this._bld = Object.assign({ mode: 'auto', label: this._data.ui.current, sel: {}, kept: {} }, b);
      this._arShow();
    },
    _arShow() {
      const b = this._bld;
      if (!b || b.mode !== 'auto' || !this._data || this._data.ui.current !== b.label) return;
      const s = b.spec, m = this._$.modal, full = this._full();
      b.sel = {}; b.kept = {};
      const mine = new Set(this._model ? this._model.nodes.keys() : []);
      const dc = (k) => { const st = this._hass.states[k]; return (st && st.attributes && st.attributes.device_class) || ''; };
      // the entities that fit a question, the function's own first; a picked one always stays in the list
      const listOf = (re, fits, picked) => Object.keys(this._hass.states).filter((k) => (!re || re.test(k)) && (!fits || fits(k) || toList(picked).includes(k)))
        .sort((a, c) => (mine.has(c) - mine.has(a)) || this._boxName(a).localeCompare(this._boxName(c)));
      const opt = (v, l, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(l)}</option>`;
      const ck = (name, value, on, text) => `<label class="chk"><input type="checkbox" name="${name}" value="${esc(value)}"${on ? ' checked' : ''}>${text}</label>`;
      // an entity question is Home Assistant's own picker, offering the entities that fit it (0.21.0); until the picker
      // is loaded, and where it can't be, the board's own select or ticks stand in
      b.offer = {};
      const pickBox = (name, label, offered, multi, fallback) => { b.offer[name] = offered; return `<div class="selbox arpick" data-pick="${name}" data-multi="${multi ? 1 : 0}" data-lbl="${esc(label)}">${fallback}</div>`; };
      let body = '';
      if (b.kind === 'auto_left_open') {
        const ents = listOf(/^(cover|binary_sensor|lock|light|switch|fan|input_boolean)\./);
        const conds = listOf(/^(input_boolean|binary_sensor|switch)\./);
        const sts = leftOpenStates(s.entity, this._hass.states[s.entity]);
        if (s.state && !sts.some(([v]) => v === s.state)) sts.push([s.state, s.state]);
        body = `${pickBox('ar_ent', T('ar_watch_ent'), ents, false, `<label>${T('ar_watch_ent')}<select name="ar_ent">${opt('', T('ts_pick_entity'), !s.entity)}${ents.map((k) => opt(k, `${this._boxName(k)} (${k})`, s.entity === k)).join('')}</select></label>`)}
          <div class="tsrow2"><label>${T('ar_watch_state')}<select name="ar_state"${s.entity ? '' : ' disabled'}>${sts.map(([v, w]) => opt(v, w, s.state === v)).join('')}</select></label><label>${T('ar_for_min')}<input type="number" name="ar_min" min="1" max="1440" value="${esc(s.minutes)}"></label></div>
          <div class="selbox" data-nbsel="then">${this._bldActSel('then', s.then, T('ar_then_act'))}</div>
          <div class="tsrow2"><label>${T('ar_repeat_min')}<input type="number" name="ar_rep" min="0" max="1440" value="${esc(s.repeat)}"></label>
          ${pickBox('ar_cond', T('ar_only_if'), conds, false, `<label>${T('ar_only_if')}<select name="ar_cond">${opt('', T('ar_always'), !s.conditionEntity)}${conds.map((k) => opt(k, this._boxName(k), s.conditionEntity === k)).join('')}</select></label>`)}</div>
          <div class="selbox" data-nbsel="cleared">${this._bldActSel('cleared', s.cleared, T('ar_cleared_act'))}</div>`;
      } else {
        // motion sensors are the binary sensors that say they detect motion, occupancy or presence; a home with none of
        // those gets them all, and is told why (0.16.2: a leak sensor, a lock's jam sensor and a mailbox were offered)
        const MOVES = new Set(['motion', 'occupancy', 'presence']);
        let sens = listOf(/^binary_sensor\./, (k) => MOVES.has(dc(k)), s.sensors), anySens = false;
        if (!sens.some((k) => MOVES.has(dc(k)))) { sens = listOf(/^binary_sensor\./); anySens = true; }
        const lights = listOf(/^(light|switch)\./);
        // light sensors: illuminance by device class, unit or name (a Z-Wave multisensor often reports it in % with no class)
        const luxy = (k) => { const a = this._hass.states[k].attributes || {}; return dc(k) === 'illuminance' || /^l(u)?x$/i.test(String(a.unit_of_measurement || '')) || /illuminan|\blux\b|light.?level/i.test(k + ' ' + (a.friendly_name || '')); };
        const lux = listOf(/^sensor\./, luxy, s.luxEntity);
        const ovr = listOf(/^input_boolean\./);
        const sSet = new Set(s.sensors), lSet = new Set(s.lights);
        body = `<fieldset><legend>${T('ar_motion_sens')}</legend>${anySens ? `<div class="hint">${T('ar_no_motion_dc')}</div>` : ''}${pickBox('ar_sens', T('ar_motion_sens'), sens, true, `<div class="nblist">${sens.map((k) => ck('ar_sens', k, sSet.has(k), esc(this._boxName(k)))).join('') || `<span class="muted">${T('ts_ents_none')}</span>`}</div>`)}</fieldset>
          <fieldset><legend>${T('ar_target_lights')}</legend>${pickBox('ar_lights', T('ar_target_lights'), lights, true, `<div class="nblist">${lights.map((k) => ck('ar_lights', k, lSet.has(k), esc(this._boxName(k)))).join('') || `<span class="muted">${T('ts_ents_none')}</span>`}</div>`)}</fieldset>
          <div class="tsrow2"><label>${T('ar_off_after')}<input type="number" name="ar_to" min="1" max="240" value="${esc(s.timeout)}"></label><label>${T('ar_brightness')}<input type="number" name="ar_bri" min="0" max="100" value="${esc(s.brightness)}"></label></div>
          ${ck('ar_dark', '1', s.onlyDark, T('ar_only_dark'))}
          <div class="tsrow2">${pickBox('ar_lux', T('ar_lux_ent'), lux, false, `<label>${T('ar_lux_ent')}<select name="ar_lux">${opt('', T('ts_none'), !s.luxEntity)}${lux.map((k) => opt(k, this._boxName(k), s.luxEntity === k)).join('')}</select></label>`)}<label>${T('ar_lux_below')}<input type="number" name="ar_luxv" min="0" max="100000" value="${esc(s.luxBelow)}"></label></div>
          ${pickBox('ar_ovr', T('ar_override'), ovr, false, `<label>${T('ar_override')}<select name="ar_ovr">${opt('', T('ts_none'), !s.overrideEntity)}${ovr.map((k) => opt(k, this._boxName(k), s.overrideEntity === k)).join('')}</select></label>`)}`;
      }
      const title = b.kind === 'auto_left_open' ? T('ar_left_open') : T('ar_motion_light');
      const desc = b.kind === 'auto_left_open' ? T('ar_left_open_d') : T('ar_motion_light_d');
      m.hidden = false;
      m.innerHTML = dialog({ help: 'building#recipes',
        cls: 'nbdlg ardlg', icon: 'mdi:robot-outline', title: b.oid ? T('nb_h_edit', { name: esc(b.name) }) : title, lead: desc,
        body: `<div class="nbbody">${b.old ? `<div class="hint warn" role="note">${T('ar_v015')}</div>` : ''}
        <label>${T('name')}<input name="arname" value="${esc(b.name)}" placeholder="${esc(title)}"></label>
        <label>${T('description')}<input name="ardesc" value="${esc(b.desc)}"></label>
        ${body}
        <div class="aval" role="alert"></div></div>`,
        foot: dialogFoot({
          left: (b.oid ? [btn({ kind: 'text', act: 'ar-ha', icon: 'mdi:open-in-new', text: T('ar_open_ha') })] : []).concat([btn({ kind: 'text', act: 'ar-try', icon: 'mdi:flask-outline', text: T('ver_try'), title: T('ar_try_t') })]),
          primary: { act: 'ar-save', text: T('save'), disabled: !full }, reason: full ? '' : T('full_manager_only_switch_it'),
        }),
      });
      if (b.kind === 'auto_left_open') this._bldMount();
      this._arMountPickers();
      this._clock.after('focus', 50, () => { const i = m.querySelector('input[name="arname"]'); if (i && !m.contains(this.shadowRoot.activeElement)) i.focus(); });
    },
    // the recipe's entity questions become Home Assistant's picker (ha-selector), each offering what its question
    // offered (include_entities), several at once where it took ticks
    _arMountPickers() {
      const b = this._bld, m = this._$.modal;
      if (!b || !m.querySelector('.ardlg .arpick')) return;
      const SPEC = { ar_ent: 'entity', ar_cond: 'conditionEntity', ar_sens: 'sensors', ar_lights: 'lights', ar_lux: 'luxEntity', ar_ovr: 'overrideEntity' };
      const mount = () => {
        if (this._bld !== b || !m.querySelector('.ardlg')) return;
        this._arRead();
        m.querySelectorAll('.ardlg .arpick[data-pick]').forEach((box) => {
          const name = box.dataset.pick, multi = box.dataset.multi === '1', key = SPEC[name], offered = (b.offer && b.offer[name]) || [];
          if (!key || !offered.length) return;
          const sel = document.createElement('ha-selector');
          sel.hass = this._hass;
          sel.selector = { entity: { include_entities: offered, multiple: multi } };
          sel.setAttribute('aria-label', box.dataset.lbl || '');
          sel.required = false;
          const cur = b.spec[key];
          sel.value = multi ? toList(cur) : (cur || undefined);
          sel.addEventListener('value-changed', (e) => {
            e.stopPropagation();
            const v = e.detail ? e.detail.value : undefined;
            b.spec[key] = multi ? toList(v) : (typeof v === 'string' ? v : '');
            sel.value = multi ? b.spec[key] : (b.spec[key] || undefined);
            // a left-open alert's entity picked: the states offered are its kind's
            if (name === 'ar_ent') {
              this._arRead();
              const sts = leftOpenStates(b.spec.entity, this._hass.states[b.spec.entity]);
              if (!sts.some(([x]) => x === b.spec.state)) b.spec.state = sts[0][0];
              this._arShow();
            }
          });
          box.innerHTML = '';
          box.appendChild(sel);
        });
      };
      if (customElements.get('ha-selector')) { mount(); return; }
      this._ensureSelector().then((ok) => { if (ok) mount(); });
    },
    _arRead() {
      const b = this._bld, s = b.spec, m = this._$.modal, q = (x) => m.querySelector(x);
      if (!q('.ardlg')) return;
      const val = (n) => { const e = q(`[name="${n}"]`); return e ? e.value : ''; };
      // an entity question shown as Home Assistant's picker has written the spec as it changed: keep that
      const pv = (n, cur) => (q(`[name="${n}"]`) ? val(n) : cur);
      const pl = (n, cur) => (q(`input[name="${n}"]`) ? [...m.querySelectorAll(`input[name="${n}"]:checked`)].map((x) => x.value) : cur);
      b.name = val('arname').trim(); b.desc = val('ardesc').trim();
      if (b.kind === 'auto_left_open') {
        s.entity = pv('ar_ent', s.entity); s.state = val('ar_state') || s.state;
        s.minutes = +val('ar_min') || 10; s.repeat = +val('ar_rep') || 0;
        s.conditionEntity = pv('ar_cond', s.conditionEntity);
        s.then = this._bldActs('then'); s.cleared = this._bldActs('cleared');
      } else {
        s.sensors = pl('ar_sens', s.sensors);
        s.lights = pl('ar_lights', s.lights);
        s.timeout = +val('ar_to') || 5; s.brightness = +val('ar_bri') || 0;
        s.onlyDark = !!q('input[name="ar_dark"]:checked');
        s.luxEntity = pv('ar_lux', s.luxEntity); s.luxBelow = +val('ar_luxv') || 50;
        s.overrideEntity = pv('ar_ovr', s.overrideEntity);
      }
    },
    _arWhy(kind, spec, name) {
      if (!name) return T('nb_need_name');
      if (kind === 'auto_left_open') {
        if (!spec.entity) return T('ts_need_entity');
        if (!spec.then.length) return T('ar_need_then');
      } else {
        if (!spec.sensors.length) return T('ar_need_sensor');
        if (!spec.lights.length) return T('ar_need_light');
      }
      return null;
    },
    async _arSave() {
      if (!this._full()) return;
      this._arRead();
      const b = this._bld, m = this._$.modal, val = m.querySelector('.aval'), goBtn = m.querySelector('[data-act="ar-save"]');
      const spec = cleanAutoRecipe(b.kind, b.spec), why = this._arWhy(b.kind, spec, b.name);
      if (why) { val.textContent = why; return; }
      const label = b.label, oid = b.oid || String(Date.now());
      const cfg = generateAutoRecipe(b.kind, spec, { alias: b.name, description: b.desc });
      const before = b.oid ? b.base : null;
      const L = this._layout(label), had = b.key && L.builders && L.builders[b.key] ? L.builders[b.key] : null;
      goBtn.disabled = true;
      let key = b.key, labelled = null;
      const rec = this._rec();
      try {
        const r = await applyChanges(rec, [{ dom: 'automation', id: oid, on: before, to: Object.assign({ id: oid }, cfg), name: b.name }]);
        const refused = this._applyWhy(r);
        if (refused) { this._keep(rec, { label, text: b.oid ? T('nb_step_edit', { name: b.name }) : T('nb_step_new', { name: b.name }), onUndo: () => { this._store.changed('cfg:'); } }); val.textContent = refused; goBtn.disabled = r.stale.length > 0; return; }
        if (!key) {
          key = await this._arFind(oid);
          labelled = key ? await this._bldLabel(rec.entity((x) => isIdentity(x, 'automation', 'automation', oid), key), label, rec) : false;
        }
        if (key) {
          const LL = this._layout(label);
          LL.builders = Object.assign({}, LL.builders || {});
          LL.builders[key] = { kind: b.kind, spec };
          this._save();
        }
      } catch (e) { val.textContent = T('nb_not_saved', { e: errText(e) }); goBtn.disabled = false; return; }
      this._closeModal();
      this._bld = null;
      const finalKey = key;
      const setRecipe = (r) => {
        if (!finalKey) return;
        const LL = this._layout(label); LL.builders = Object.assign({}, LL.builders || {});
        if (r) LL.builders[finalKey] = r; else delete LL.builders[finalKey];
        this._save();
      };
      this._keep(rec, {
        label, text: b.oid ? T('nb_step_edit', { name: b.name }) : T('nb_step_new', { name: b.name }),
        onUndo: () => { this._store.changed('cfg:'); setRecipe(had); },
        onRedo: () => { this._store.changed('cfg:'); setRecipe({ kind: b.kind, spec }); },
      });
      this._toast(b.oid ? T('nb_saved', { name: b.name }) : labelled === false ? T('nb_made_unlabelled', { name: b.name }) : T('nb_made', { name: b.name, fnName: this._fnName(label) }), [{ text: T('undo'), fn: () => this._undo() }]);
    },
    // the automation a recipe just wrote, by its id: its state once Home Assistant has it, else its registry entry; never a
    // guess from its name, which can be another automation's (0.16.2: that one was labelled and taken for the recipe's)
    async _arFind(oid) {
      const e = await this._w.find((x) => isIdentity(x, 'automation', 'automation', oid), 6000);
      return e ? e.entity_id : null;
    },
    // an entity id no automation has, for a recipe tried before it's saved (0.16.2: tried under a name that was taken,
    // it stood in for that automation in the sandbox)
    _arNewKey(name) {
      const base = 'automation.' + (slugify(name) || 'recipe');
      let k = base, n = 2;
      while (this._hass.states[k] || this._entMap.has(k)) k = base + '_' + n++;
      return k;
    },
    async _arTry() {
      this._arRead();
      const b = this._bld, name = b.name || (b.kind === 'auto_left_open' ? T('ar_left_open') : T('ar_motion_light'));
      const spec = cleanAutoRecipe(b.kind, b.spec), why = this._arWhy(b.kind, spec, name);
      if (why) { this._$.modal.querySelector('.aval').textContent = why; return; }
      const key = b.key || this._arNewKey(name);
      const cfg = generateAutoRecipe(b.kind, spec, { alias: name, description: b.desc });
      this._closeModal();
      await this._openSandbox({ extra: { id: key, cfg } });
      if (!this._sbxOn()) return;
      this._toast(T('nb_tried', { name }), [{ text: T('nb_back'), fn: () => this._arShow() }]);
    },
    _arHA() {
      const b = this._bld, n = b && b.key && this._model && this._model.nodes.get(b.key);
      this._closeModal(); this._bld = null;
      if (n) this._openItem(n, true);
    },
};
