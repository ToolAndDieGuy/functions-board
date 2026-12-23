import { BLUEPRINTS, REPO_URL, T, VERSION, btn, html, page, raw, section } from '../lib/index.js';

export const blueprintsPart = {
    /* ======================================================================================================
       part: blueprints: the project's blueprints, as a page (0.38.0rc9, /-/blueprints), so people find them: each
       with its name and what it does (the blueprint's own description), its YAML to read, a download, and Home
       Assistant's own import of it. The blueprints are lib/blueprints.js, written from the files under
       blueprints/automation/functions_board/ by scripts/gen_blueprints.py.
       Owns _bp (PARTS): { open: the files whose YAML shows }.
       ====================================================================================================== */
    // what this part plugs into the board (core's _plugs() says what each piece is for)
    plug() {
      return {
        state: () => { this._bp = null; },
        actions: {
          'bp-open': () => { this._showPage({ page: 'blueprints', parts: [] }); },
          'bp-yaml': (el) => { this._bpYaml(el.dataset.f); },
          'bp-more': (el) => { this._bpMore(el.dataset.f); },
          'bp-save': (el) => { this._bpSave(el.dataset.f); },
          'bp-import': (el) => { this._bpImport(el.dataset.f); },
        },
        pages: { blueprints: { draw: () => this._bpPage(), title: () => ({ icon: 'mdi:file-document-multiple-outline', text: T('bp_title') }), left: () => { this._bp = null; } } },
      };
    },
    _bpPage() {
      if (!this._bp) this._bp = { open: [], more: [] };
      const cards = BLUEPRINTS.map((b) => {
        const open = this._bp.open.includes(b.file), more = this._bp.more.includes(b.file);
        // (rc10) what it is for, in its first sentence; the rest of its description under More about it, so a phone
        // shows every blueprint's purpose and its buttons without scrolling past a long one
        const cut = b.description.search(/\.\s+(?=[A-Z])/), lead = cut > 0 ? b.description.slice(0, cut + 1) : b.description, rest = cut > 0 ? b.description.slice(cut + 1).trim() : '';
        const say = html`<p>${lead}</p>` + (rest && more ? rest.split('\n').filter(Boolean).map((p) => html`<p>${p}</p>`).join('') : '');
        const acts = [
          btn({ kind: 'secondary', act: 'bp-import', text: T('bp_import'), icon: 'mdi:import', data: { f: b.file }, title: T('bp_import_t') }),
          btn({ kind: 'text', act: 'bp-save', text: T('bp_save'), icon: 'mdi:file-download-outline', data: { f: b.file } }),
          btn({ kind: 'text', act: 'bp-yaml', text: open ? T('bp_yaml_hide') : T('bp_yaml_show'), icon: open ? 'mdi:chevron-up' : 'mdi:code-tags', data: { f: b.file } }),
        ].join('');
        const moreBtn = rest ? btn({ kind: 'text', act: 'bp-more', text: more ? T('bp_less') : T('bp_more'), icon: more ? 'mdi:chevron-up' : 'mdi:chevron-down', data: { f: b.file } }).replace('<button ', `<button aria-expanded="${more ? 'true' : 'false'}" `) : '';
        return section({ key: b.file, title: html`${b.name}`, body: html`<div class="bpsay">${raw(say)}${raw(moreBtn)}</div><div class="bpacts">${raw(acts)}</div>`
          + (open ? html`<pre class="yprev" tabindex="0" role="region" aria-label="${T('bp_yaml_of', { name: b.name })}">${b.text}</pre>` : '') });
      }).join('');
      this._put(this._$.page, page({ cls: 'bplist', title: T('bp_title'), lead: T('bp_lead'), help: 'blueprints', body: cards }));
    },
    _bpMore(file) {
      if (!this._bp || !this._bpOf(file)) return;
      const o = this._bp.more;
      this._bp.more = o.includes(file) ? o.filter((f) => f !== file) : o.concat([file]);
      this._bpPage();
    },
    _bpOf(file) { return BLUEPRINTS.find((b) => b.file === file) || null; },
    _bpYaml(file) {
      if (!this._bp || !this._bpOf(file)) return;
      const o = this._bp.open;
      this._bp.open = o.includes(file) ? o.filter((f) => f !== file) : o.concat([file]);
      this._bpPage();
    },
    // saved on this device by the browser, as it is in the project (nothing is sent anywhere)
    _bpSave(file) {
      const b = this._bpOf(file);
      if (!b) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([b.text], { type: 'text/yaml' }));
      a.download = `functions_board_${b.file}`;
      document.body.appendChild(a); a.click(); a.remove();
      this._clock.deadline(5000, () => URL.revokeObjectURL(a.href));
      this._toast(T('bp_saved', { name: b.name }));
    },
    // Home Assistant's own import, in a new tab, of the file as it is at the version installed (the page my.home-
    // assistant.io's "blueprint_import" goes to): the board fetches nothing; Home Assistant reads the file when the
    // person imports it
    _bpImport(file) {
      const b = this._bpOf(file);
      if (!b) return;
      window.open('/config/blueprint/dashboard/import?blueprint_url=' + encodeURIComponent(`${REPO_URL}/blob/v${VERSION}/blueprints/automation/functions_board/${b.file}`), '_blank', 'noopener');
    },
};

