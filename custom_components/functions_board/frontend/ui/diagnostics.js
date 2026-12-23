import { btn, dialogOpen, docUrl, errText, esc, fold, helperFromState, REPO_URL, snapshotYaml, T, VERSION } from '../lib/index.js';

export const diagnosticsPart = {
    /* ======================================================================================================
       part: diagnostics: the About dialog and the Diagnostics file Owns nothing of its own (PARTS): only its own
       methods use them; the other parts ask its methods.
       ====================================================================================================== */
    /* ---------- diagnostics: a file for an issue or a forum post, made here and handed to the person ----------
       Nothing is sent anywhere. The person chooses anonymised or real names every time (neither is ticked to
       start with, and nothing can be made until one is), and may add a snapshot of the open function as it is
       now and any of its saved versions; or, instead, have the open function as Home Assistant YAML (0.16.2: what
       0.16.0's Share as YAML package was for, with the same anonymiser as the rest of the file). */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        change: (t) => this._diagChange(t),
      };
    },
    // diagnostics: anonymised or real names, one of the two, never both and never neither
    _diagChange(t) {
      if (t.name === 'dyaml') {
        // YAML is the function as it is now, and only that
        const m = this._$.modal;
        m.querySelectorAll('.dincl').forEach((x) => { x.hidden = t.checked; });
        m.querySelector('.dyamlnote').hidden = !t.checked;
        return true;
      }
      if (t.name !== 'danon' && t.name !== 'dreal') return false;
      const m = this._$.modal, other = m.querySelector(`input[name="${t.name === 'danon' ? 'dreal' : 'danon'}"]`);
      if (t.checked && other) other.checked = false;
      const pick = m.querySelector('input[name="danon"]:checked, input[name="dreal"]:checked');
      m.querySelectorAll('[data-act="diag-go"], [data-act="diag-copy"]').forEach((b) => { b.disabled = !pick; });
      const why = m.querySelector('#fbdlgwhy');
      if (why) why.textContent = pick ? '' : T('diag_why');
      const w = m.querySelector('.dwarn');
      if (w) w.hidden = !(pick && pick.name === 'dreal');
      return true;
    },
    async _diagModal(verId) {
      const m = this._$.modal, label = this._data && this._data.ui && this._data.ui.current;
      m.hidden = false;
      let vs = [];
      if (label) { try { vs = await this._verList(label); } catch (e) { vs = []; } }
      const fnName = label ? esc(this._fnName(label)) : '';
      const vrow = (v) => `<label class="chk"><input type="checkbox" name="dver" value="${esc(v.id)}"${v.id === verId ? ' checked' : ''}>${esc(v.name)} <span class="muted">· ${esc(this._verWhen(v.at))}</span></label>`;
      m.innerHTML = `${dialogOpen({ help: 'troubleshooting#the-diagnostics-file', cls: 'diag', icon: 'mdi:file-download-outline', title: `${T('diag_h')}` })}<p class="dtext">${T('diag_lead')}</p>`
        + `<h4>${T('diag_names_h')}</h4><label class="chk"><input type="radio" name="danon">${T('diag_anon')}</label><label class="chk"><input type="radio" name="dreal">${T('diag_real')}</label>`
        + `<div class="hint dwarn" hidden>${T('diag_real_warn')}</div>`
        + `<h4>${T('diag_incl_h')}</h4><p class="muted dincl">${T('diag_always')}</p>`
        + (label ? `<label class="chk dincl"><input type="checkbox" name="dsnap">${T('diag_snap', { fnName })}</label>` : '')
        + (vs.length ? `<div class="dvers dincl"><div class="muted">${T('diag_vers', { fnName })}</div>${vs.slice().reverse().map(vrow).join('')}</div>` : '')
        + (label ? `<label class="chk"><input type="checkbox" name="dyaml">${T('diag_yaml', { fnName })}</label><p class="hint dyamlnote" hidden>${T('diag_yaml_note', { fnName })}</p>` : '')
        + `<div class="dval"></div></div><footer class="dft"><div class="dftl"><button type="button" class="fbb fbb-text" data-act="diag-copy" disabled><span>${T('diag_copy')}</span></button></div><div class="dftr"><span class="dreason" id="fbdlgwhy">${T('diag_why')}</span><button type="button" class="fbb fbb-text" data-act="modal-cancel"><span>${T('cancel')}</span></button><button type="button" class="fbb fbb-primary" data-act="diag-go" aria-describedby="fbdlgwhy" disabled><span>${T('diag_download')}</span></button></div></footer></div>`;
    },
    async _diagGo(copy) {
      const m = this._$.modal, val = m.querySelector('.dval'), label = this._data && this._data.ui && this._data.ui.current;
      const pick = m.querySelector('input[name="danon"]:checked, input[name="dreal"]:checked');
      if (!pick) { val.textContent = T('diag_choose'); return; }
      const anonymise = pick.name === 'danon', yaml = !!label && !!(m.querySelector('input[name="dyaml"]') || {}).checked;
      const snap = yaml || !!(m.querySelector('input[name="dsnap"]') || {}).checked;
      const vids = yaml ? [] : [...m.querySelectorAll('input[name="dver"]:checked')].map((x) => x.value);
      const btns = m.querySelectorAll('[data-act="diag-go"], [data-act="diag-copy"]');
      btns.forEach((b) => { b.disabled = true; });
      val.textContent = T('diag_making');
      try {
        const msg = { type: 'functions_board/diagnostics', anonymise };
        if (label && (snap || vids.length)) msg.label = label;
        if (label && snap) msg.snapshot = (await this._verNow(label)).snapshot;
        // for YAML, a helper set up in YAML is read back from its state (the snapshot's own has no settings for one)
        if (yaml) Object.entries(msg.snapshot.items).forEach(([k, it]) => { if (it.yaml && !it.cfg && it.dom !== 'automation' && it.dom !== 'script') { const cfg = helperFromState(it.dom, this._hass.states[k]); if (cfg) it.cfg = cfg; } });
        if (vids.length) msg.version_ids = vids;
        const res = await this._ws(msg);
        // with what failed on this board since it opened (anonymised: only the kind of call and the error code)
        const text = yaml ? snapshotYaml(res.snapshot_now, { name: this._fnName(label), anonymised: anonymise })
          : JSON.stringify(Object.assign(res, { board_errors: this._ha.exportErrors(anonymise) }), null, 2);
        if (copy) {
          await navigator.clipboard.writeText(text);
          this._toast(T('diag_copied'));
        } else {
          // saved on this device by the browser: a link to the file made here, clicked, then let go
          const day = new Date().toISOString().slice(0, 10), a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([text], { type: yaml ? 'text/yaml' : 'application/json' }));
          a.download = yaml ? `functions_board_function_${day}${anonymise ? '_anonymized' : ''}.yaml` : `functions_board_diagnostics_${day}${anonymise ? '_anonymized' : ''}.json`;
          document.body.appendChild(a); a.click(); a.remove();
          this._clock.deadline(5000, () => URL.revokeObjectURL(a.href));
          this._toast(T('diag_saved'));
        }
        this._closeModal();
      } catch (e) {
        val.textContent = T('diag_failed', { e: errText(e) });
        btns.forEach((b) => { b.disabled = false; });
      }
    },
    _aboutModal() {
      const m = this._$.modal;
      m.hidden = false;
      const what = this._promise(), store = this._storeMode === 'shared' ? T('shared_between_administrators_functions_board') : T('stored_for_your_user_only');
      m.innerHTML = `${dialogOpen({ help: 'what-it-changes', cls: 'about', icon: 'mdi:information-outline', title: `${T('functions_board')} <span class="muted">${T('v_short', { version: VERSION })}</span>` })}<h4>${T('what_it_changes')}</h4>${what.all.map((x) => `<p>${esc(x)}</p>`).join('')}${what.groups.map((g) => fold({ key: g.key, title: esc(g.title), body: `<ul>${g.li.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` })).join('')}<h4>${T('where_things_are_kept')}</h4><p>${T('frames_notes_and_positions_are', { store })}</p><h4>${T('how_the_arrows_are_drawn')}</h4><p>${T('from_each_automation_and_script')}</p><h4>${T('diag_about_h')}</h4><p>${T('diag_about_p')}</p><h4>${T('help_docs_h')}</h4><p>${T('help_docs_p')}</p><ul class="aboutdocs"><li><a class="lnk" href="${esc(docUrl('README'))}" target="_blank" rel="noopener">${T('help_docs_all')}</a></li><li><a class="lnk" href="${esc(docUrl('getting-started'))}" target="_blank" rel="noopener">${T('help_docs_start')}</a></li><li><a class="lnk" href="${esc(docUrl('concepts'))}" target="_blank" rel="noopener">${T('help_docs_concepts')}</a></li><li><a class="lnk" href="${esc(docUrl('troubleshooting'))}" target="_blank" rel="noopener">${T('help_docs_trouble')}</a></li></ul><p class="aboutlink">${REPO_URL ? `<a class="lnk" href="${REPO_URL}" target="_blank" rel="noopener">${T('project_page_and_issues')}</a>` : ''}</p></div><footer class="dft"><div class="dftl"><button type="button" class="fbb fbb-text" data-act="diag"><ha-icon icon="mdi:file-download-outline"></ha-icon><span>${T('diag_btn')}</span></button></div><div class="dftr"><button type="button" class="fbb fbb-secondary" data-act="modal-cancel"><span>${T('close')}</span></button></div></footer></div>`;
    },
};
