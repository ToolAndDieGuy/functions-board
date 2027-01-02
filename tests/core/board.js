// The board as a person uses it (the test system's trial): what a test may do and see. **Only this file knows how the board
// is built**: its selectors, its two-step buttons, what "done" means. A test says board.pause() and board.button(), and
// goes on being right when the board inside is built another way.
//
// Everything done ends settled: nothing asked and unanswered, nothing in hand in Home Assistant, the page drawn. So a test
// reads what is there, and never waits for a time or for one thing to turn up.
class Board {
  constructor(home, page) { this.home = home; this.page = page; }
  $(sel) { return this.page.locator('functions-board').locator(sel); }
  async _done(p) { await p; await this.home.settled(); }
  async _click(sel, opt) { await this._done(this.$(sel).first().click(opt)); }
  async _text(sel) { const x = this.$(sel).first(); return (await x.count()) && (await x.isVisible()) ? (await x.innerText()).replace(/\s+/g, ' ').trim() : null; }

  // ---- getting about
  async open(fn) { await this._click(`.fns .fn[data-fn="${this.home.labelOf[fn]}"]`); }
  async functions() { return (await this.$('.fns .fn[data-fn] .fnn').allInnerTexts()).map((x) => x.trim()); }
  // the message at the bottom, if one shows, and a button on it
  said() { return this._text('.toast'); }
  // what this page says while something is done elsewhere, once what is said matches; else the last of it. (0.39.0b13: a message is gone after
  // 4.5 seconds. Read when all had settled, on a slow machine, it had been said and was over)
  async hears(does, re) {
    let on = true, hit = null, last = null;
    const ear = (async () => { while (on && !hit) { const x = await this.said(); if (x) { last = x; if (re.test(x)) hit = x; } await this.page.waitForTimeout(100); } })();
    await does();
    const end = Date.now() + 10000;
    while (!hit && Date.now() < end) await this.page.waitForTimeout(100);
    on = false; await ear; await this.home.settled();
    return hit || last;
  }
  // the name over what is open: a function's, a page's
  title() { return this._text('.title .ttl'); }
  // the first screen, to start from: there, and nothing over it
  async firstScreen() { return this.$('.empty.wel [data-act="import"]').click({ trial: true, timeout: 1500 }).then(() => true, () => false); }
  async press(name) { await this._done(this.$('.toast button', {}).filter({ hasText: name }).click()); }
  async undo() { await this._step('undo', 'Control+z'); }
  async redo() { await this._step('redo', 'Control+y'); }
  // (the toolbar's button, or the keys where there is no toolbar: a page, or no function left)
  async _step(act, keys) { const b = this.$(`.tools [data-act="${act}"], .bar [data-act="${act}"]`).first(); if ((await b.count()) && (await b.isVisible())) await this._done(b.click()); else await this._done(this.page.keyboard.press(keys)); }
  // the steps Undo and Redo would take, by what they say
  async steps() { const t = async (a) => { const b = this.$(`[data-act="${a}"]`).first(); return (await b.isEnabled()) ? b.getAttribute('title') : null; }; return { undo: await t('undo'), redo: await t('redo') }; }
  // a template helper's template written over in Template Studio, and the studio's button
  async studio(id, text) {
    await this.pick(id); await this._click('.drawer [role="tab"]:has-text("Edit")'); await this._click('.drawer [data-act="tw-from-box"]');
    await this._done(this.$('.twdlg textarea[name="tw_cstate"]').fill(text));
    await this._click('.twdlg [data-act="tw-see"]');
  }
  // what it would do has been looked at: Save, there
  async keepStudio() { await this._click('.drawer [data-act="tune-keep"]'); }
  // the line over the board: what isn't deployed yet (null: nothing)
  notDeployed() { return this._text('.dftbar .dfw'); }
  canUndo() { return this.$('[data-act="undo"]').first().isEnabled(); }

  // ---- the toolbar's Pause, Resume and the choices between
  async button() { const b = this.$('.tools [data-act="pause"]'); if (!(await b.isVisible())) return { text: '', title: '', menu: false }; return { text: (await b.innerText()).trim(), title: await b.getAttribute('title'), menu: (await b.getAttribute('aria-haspopup')) === 'menu' }; }
  async _twice() { const b = this.$('.tools [data-act="pause"]'); await b.click(); await this.$('.tools [data-act="pause"][data-confirm]').waitFor(); const asks = (await b.innerText()).trim(); await this._done(b.click()); return asks; }
  pause() { return this._twice(); }
  resume() { return this._twice(); }
  async choices() { await this._click('.tools [data-act="pause"]'); return this._menu(); }
  async _menu() { return this.$('.menu .mi').allInnerTexts().then((l) => l.map((x) => x.trim())); }
  async choose(text) { await this._done(this.$('.menu .mi').filter({ hasText: text }).first().click()); }
  countBeside() { return this._text('.offchip'); }

  // ---- the function's own menu, in the left column
  async hide(fn) { const row = this.$('.fnrow').filter({ has: this.page.locator(`[data-fn="${this.home.labelOf[fn]}"]`) }); await row.hover(); await row.locator('.fnmore').click(); await this.choose('Hide from board'); }

  // ---- deleting: a box from its panel's menu, a function from its own (with its items, or the label alone). Each answers
  // with what the dialog says; yes() is its Delete
  // (off the screen, or behind the open panel: the whole function brought into sight first, as a person would)
  async pick(id) { const b = await this.$(`.nodes .node[data-key="${id}"]`).first().boundingBox(), v = await this.$('.vp').boundingBox(), d = this.$('.drawer').first(), w = (await d.isVisible()) ? (await d.boundingBox()).x : v.x + v.width; if (!b || b.x < v.x || b.y < v.y || b.x + b.width > w || b.y + b.height > v.y + v.height) { if (await this.$('.drawer [data-act="close"]').first().isVisible()) await this._click('.drawer [data-act="close"]'); await this._click('.zoom [data-act="fit"]'); } await this._click(`.nodes .node[data-key="${id}"]`, { position: { x: 40, y: 10 } }); }
  async more(id, text) { await this.pick(id); await this._click('.drawer [data-act="node-more"]'); await this.choose(text); }
  async deleteItem(id) { await this.more(id, /^Delete/); return this.dialog(); }
  async deleteFunction({ items = true } = {}) { await this._click('.title [data-act="fn-menu"]'); await this.choose(items ? 'Delete function and its items' : /^Delete function…$/); return this.dialog(); }
  async yes() { await this._click('.modal [data-act="del-go"]'); }
  // (0.39.2) a piece deleted waits with the function's other changes: Deploy, on the bar or at the foot of Edit while that is open, and yes to what it asks where something can't be undone
  async deploy() { const keep = this.$('.drawer [data-act="tune-keep"]'); if (await keep.count() && await keep.isVisible() && await keep.isEnabled()) await this._click('.drawer [data-act="tune-keep"]'); await this._click('.dftbar:not([hidden]) [data-act="tune-save"]:visible, .drawer .tfoot [data-act="tune-save"]:visible'); const ask = this.$('.modal [data-act="dft-go"]'); if (await ask.count() && await ask.isVisible()) await this._done(ask.click()); }
  async renameFunction(to) { await this._click('.title [data-act="fn-menu"]'); await this.choose(/^Edit/); await this.$('.modal input[name="name"]').fill(to); await this._click('.modal .fbb-primary'); }
  // the rows of a dialog that has a list to tick
  rows() { return this.$('.modal .drow').evaluateAll((l) => l.map((r) => ({ name: (r.querySelector('b') || r).textContent, says: r.textContent.replace(/\s+/g, ' ').trim(), on: r.querySelector('input').checked, off: r.querySelector('input').disabled }))); }
  async tick(...names) { for (const [i, r] of (await this.rows()).entries()) if (!r.off) await this.$('.modal .drow input').nth(i).setChecked(names.includes(r.name)); }

  async layoutMenu(text) { await this._click('.tools [data-act="layout-menu"]'); await this.choose(text); }

  // ---- the pages in the left column, by their names; and the page showing, in words
  // (0.39.0: the tools used now and then are under Tools)
  async goTo(name) { const at = this.$(`.lnav button:has-text("${name}")`); if (!(await at.count())) await this._click('.lnav [data-act="nav-more"]'); await this._click(`.lnav button:has-text("${name}")`); }
  words() { return this._text('.page'); }

  // time spent looking at the page, in seconds: what it does after a while is done
  async look(seconds) { await this.home.settled({ looks: seconds }); }

  // ---- Home health, one of its sections; its parked pieces and kept copies, and a button on one
  // (a section with nothing in it has no tab of its own: what is looked for in it then isn't there)
  async health(section) { await this.goTo('Home health'); const t = this.$(`.page [role="tab"]:has-text("${section}")`).first(); if (await t.count()) await this._done(t.click()); }
  pieces() { return this.$('.page .hhpanel:not([hidden]) .pkrow').evaluateAll((l) => l.map((r) => ({ name: r.querySelector('.fbrt').textContent, says: (r.querySelector('.fbrs') || {}).textContent || '', marked: r.classList.contains('flag') }))); }
  async piece(name, button) { await this._done(this.$('.page .hhpanel:not([hidden]) .pkrow').filter({ hasText: name }).locator(`button:has-text("${button}")`).first().click()); }

  // ---- Snapshots
  async snapshots() { await this.goTo('Snapshots'); return this.$('.snapdlg .fbrow').evaluateAll((l) => l.map((r) => ({ name: r.querySelector('.fbrt').textContent, says: (r.querySelector('.fbrs') || {}).textContent || '' }))); }
  async takeSnapshot(name) { await this.goTo('Snapshots'); await this.$('.snapname').fill(name); await this._click('.snapdlg [data-act="snap-take"]'); }
  // Put back's review: a row for each step, with its tick
  async reviewSnapshot(name) { await this.goTo('Snapshots'); await this._done(this.$('.snapdlg .fbrow').filter({ hasText: name }).first().locator('[data-act="snap-plan"]').click()); return this.putBackRows(); }
  putBackRows() { return this.$('.snapdlg .fbrow').evaluateAll((l) => l.map((r) => ({ name: r.querySelector('.fbrt').textContent, says: (r.querySelector('.fbrs') || {}).textContent || '', on: !!(r.querySelector('.snaptick') || {}).checked }))); }
  async tickStep(name, on = true) { await this._done(this.$('.snapdlg .fbrow').filter({ hasText: name }).first().locator('.snaptick').setChecked(on)); }
  async tickAll() { const l = this.$('.snapdlg .fbrow .snaptick'); for (let i = 0; i < await l.count(); i++) if (!(await l.nth(i).isChecked())) await this._done(l.nth(i).setChecked(true)); }
  note() { return this._text('.snapdlg .snapdep'); }
  async putItBack() { await this._click('.snapdlg [data-act="snap-go"]'); }
  // what a batch came to when not all of it was done: each part's rows, as text
  async result() { if (!(await this.$('.modal .resdlg').count())) return null; return this.$('.modal .resdlg').evaluate((d) => Object.fromEntries([...d.querySelectorAll('.fbsec')].map((s) => [s.dataset.key.slice(4), [...s.querySelectorAll('.fbrow')].map((r) => r.textContent.replace(/\s+/g, ' ').trim())]).concat([['said', (d.querySelector('.dval') || {}).textContent || '']]))); }
  async checkAgain() { await this._click('.modal [data-act="res-check"]'); return this.result(); }

  // ---- Versions
  async versions() { if (!(await this.$('.drawer .vlist').count())) await this._click('.tools [data-act="lens"][data-v="versions"]'); return this.listed(); }
  // (the list as it is behind a dialog)
  async listed() {
    return this.$('.drawer .vlist').evaluate((l) => [...l.querySelectorAll('.vrow')].map((r) => ({ name: r.querySelector('.vh b').textContent, active: r.classList.contains('on'), note: r.querySelector('.vm') ? r.querySelector('.vm').textContent.trim() : '',
      can: [...r.querySelectorAll('.vb button:not([disabled])')].map((b) => b.textContent.trim()).filter(Boolean),
      off: [...r.querySelectorAll('.vb button[disabled]')].map((b) => b.textContent.trim()).filter(Boolean) })));
  }
  _row(name) { return this.$('.drawer .vlist .vrow').filter({ has: this.page.locator('.vh b').getByText(name, { exact: true }) }).first(); }
  // saved under a name: null, or why not (the dialog stays open)
  async saveAs(name) { await this.versions(); if (!(await this.$('.modal input[name="vname"]').count())) await this._click('.drawer [data-act="ver-new"]'); return this._named(name, 'ver-save'); }
  async _named(name, act) { await this.$('.modal input[name="vname"]').fill(name); await this._click(`.modal [data-act="${act}"]`); return (await this.dialog()) ? (await this._text('.modal .aval')) || '' : null; }
  async askSaveAs() { await this.versions(); await this._click('.drawer [data-act="ver-new"]'); }
  // Save, over the active version: asks, then yes
  async askSave() { await this.versions(); await this._click('.drawer .vrow.top [data-act="ver-over"]'); return this.dialog(); }
  async yesSave() { await this._click('.modal [data-act="ver-over-go"]'); }
  async save() { const asks = await this.askSave(); await this.yesSave(); return asks; }
  async rename(name, to) { await this.versions(); await this._done(this._row(name).locator('[data-act="ver-more"]').click()); await this.choose('Rename'); return this._named(to, 'ver-edit-save'); }
  // "As this version has them", offered when which automations are on differs from the active version
  async asVersionHas() { await this.versions(); await this._click('.drawer [data-act="ver-onoff-back"]'); }
  // deleting one: what it says, what more it offers to delete; `also` ticks those
  async askDeleteVersion(name) { await this.versions(); await this._done(this._row(name).locator('[data-act="ver-more"]').click()); await this.choose('Delete'); return this.rows(); }
  async yesVersion() { await this._click('.modal [data-act="ver-del-go"]'); }
  async deleteVersion(name, also = []) { const offers = await this.askDeleteVersion(name); if (also.length) await this.tick(...also); await this.yesVersion(); return offers; }
  // why a button of the active version is off; what is under a version's menu; what is said of on and off
  whyOff(text) { return this.$('.drawer .vrow.top .vb button[disabled]').filter({ hasText: text }).first().getAttribute('title'); }
  async menuOf(name) { await this._done(this._row(name).locator('[data-act="ver-more"]').click()); const l = await this._menu(); await this._done(this.page.keyboard.press('Escape')); return l; }
  onOffNote() { return this._text('.drawer .vonoff'); }
  async showOnBoard(name) { await this.versions(); await this._done(this._row(name).locator('[data-act="ver-open"]').click()); }
  // on a version's tab: what its banner says and offers; the tabs, by name; a view of the toolbar's, by its name
  async banner() { const b = this.$('.vban'); if (!(await b.count())) return null; return b.evaluate((e) => ({ says: e.querySelector('span').textContent, can: [...e.querySelectorAll('button:not([disabled])')].map((x) => x.textContent.trim()), off: [...e.querySelectorAll('button[disabled]')].map((x) => x.textContent.trim()) })); }
  async tab(name) { await this._done(this.$('.vtabs .vtab').filter({ hasText: name }).first().click()); }
  async lens(name) { await this._click(`.tools .lens:has-text("${name}")`); }
  // the Now lens: the drawer closed
  async now() { await this._click('.tools [data-act="lens"][data-v="now"]'); }
  // what is done with a piece a version doesn't have: the function's setting, and the choice for one piece in a review
  // (under the fold "What Home Assistant does with nobody there")
  async extraIs(text) { await this.versions(); if (!(await this.$('.drawer .vset details[open]').count())) await this._click('.drawer .vset details summary'); await this._done(this.$('.drawer select[name="vextra-fn"]').selectOption({ label: text })); }
  extraChoice(name) { return this.$('.modal .vaddrow').filter({ hasText: name }).locator('select').evaluate((s) => s.selectedOptions[0].textContent); }
  extraChoices(name) { return this.$('.modal .vaddrow').filter({ hasText: name }).locator('select option').allTextContents(); }
  async pickExtra(name, text) { const l = await this.extraChoices(name); await this._done(this.$('.modal .vaddrow').filter({ hasText: name }).locator('select').selectOption({ index: l.findIndex((x) => text.test(x)) })); }
  // a piece set up in YAML: the three steps out of it, offered in a review
  async moveOutOfYaml() { await this._click('.modal [data-act="yaml-move"]'); }
  async keepCopy() { await this._click('.modal [data-act="yaml-copy"]'); }
  canMakeFromCopy() { return this.$('.modal [data-act="yaml-make"]').isEnabled(); }
  async makeFromCopy() { await this._click('.modal [data-act="yaml-make"]'); }
  // how tall a list to choose from is, in a dialog long enough to scroll
  // the window, as large as this
  async window(width, height) { await this._done(this.page.setViewportSize({ width, height })); }
  // a panel is open beside the board (or over it)
  panelOpen() { return this.page.locator('functions-board').evaluate((b) => !!b._dw.state); }
  async listHeight() { const x = this.$('.modal .vaddlist'); return (await x.count()) ? (await x.boundingBox()).height : -1; }
  // the review of making one active: what it says; then go()
  async review(name) { await this.versions(); await this._done(this._row(name).locator('[data-act="ver-restore"]').click()); return this.dialog(); }
  async go() { await this._click('.modal [data-act="ver-restore-go"]'); }
  async makeActive(name) { await this.review(name); await this.go(); }

  async dismiss() { await this._done(this.page.keyboard.press('Escape')); }
  // ---- a dialog: its words, or null when none is open
  async dialog() { return this._text('.modal .dlg, .modal .vrdlg'); }
  async close() { await this._click('.modal .dft [data-act="modal-cancel"]'); }
  async cancel() { await this._click('.modal [data-act="modal-cancel"]'); }

  // ---- Problems: what is parked
  async problems() { if (await this.$('.pchip').count()) await this._click('.pchip'); else { await this._click('.tools [data-act="fn-tune"]'); await this._click('.drawer .ibar.ifn button:has-text("Problems")'); } }
  // (null: no such section)
  async parked() { if (!(await this.$('.drawer .ppark').count())) return null; return this.$('.drawer').evaluate((d) => [...d.querySelectorAll('.ppark .pkrow')].map((r) => ({ name: r.querySelector('.fbrt').textContent, says: (r.querySelector('.fbrs') || {}).textContent || '', marked: r.classList.contains('flag') }))); }
  _parkedRow(name) { return this.$('.drawer .ppark .pkrow').filter({ hasText: name }); }
  async putBack(name) { await this._done(this._parkedRow(name).locator('[data-act="park-back"]').click()); }
  // Delete asks in the row; then yes
  async askDelete(name) { await this._done(this._parkedRow(name).locator('[data-act="park-del"]').click()); return this._parkedRow(name).innerText(); }
  async yesDelete(name) { await this._done(this._parkedRow(name).locator('[data-act="park-del-go"]').click()); }

  // ---- the sandbox: opened, with what it says of itself
  // (on a version's tab, from its banner)
  async sandbox() { const v = await this.$('.vban').count(); await this._click(v ? '.vban [data-act="ver-sbx-cur"]' : '.tools [data-act="lens"][data-v="sandbox"]'); if (await this.$('.modal [data-act="sbx-start"]').count()) await this._click('.modal [data-act="sbx-start"]'); return this._text('.drawer'); }

  // ---- Sort into functions: rows ticked by name, and two functions merged in its dialog
  async tickFunctions(...names) { await this.goTo('Sort into functions'); for (const n of names) await this._done(this.$('.page .cand').filter({ has: this.page.locator(`input.cname[value="${n}"], .cname.static:text-is("${n}")`) }).first().locator('input[data-csel]').check()); }
  // → what the dialog says of the merge: which stays, what moves and comes, why it can't be, and whether its button can be pressed
  async askMerge(...names) { await this.tickFunctions(...names); await this._click('.page [data-act="mgr-merge-sel"]'); return this.mergeSays(); }
  async mergeSays() {
    if (!(await this.$('.modal .mgmdlg').count())) return null;
    return this.$('.modal .mgmdlg').evaluate((d) => { const t = (x) => x.textContent.replace(/\s+/g, ' ').trim(), go = d.querySelector('.dft .fbb-primary'); return { stays: t(d.querySelector('[data-mstay]:checked').closest('label').querySelector('.fbrt')), list: [...d.querySelectorAll('.mgmlist li')].map(t), why: [...d.querySelectorAll('.mgmwhy .dwarn')].map(t), can: !go.disabled }; });
  }
  async letStay(name) { await this._done(this.$('.modal .mgmstay').filter({ hasText: name }).first().locator('input').check()); return this.mergeSays(); }
  async merge() { await this._click('.modal .mgmdlg .fbb-primary'); }

  // ---- the function's saved checks (Edit's panel, its Checks): each with how it stands; its menu; the rules above them
  async checks() { if (!(await this.$('.drawer .fchk').count())) { await this._click('.tools [data-act="fn-tune"]'); await this._click('.drawer .ibar.ifn button:has-text("Checks")'); } return this.checksShown(); }
  async checksShown() { return this.$('.drawer .fchk .ckr').evaluateAll((l) => l.map((r) => ({ name: r.querySelector('.ckn').textContent, how: { ok: 'passes', bad: 'fails', unsure: 'can\'t say', none: 'not run' }[(/\bck-(ok|bad|unsure|none)\b/.exec(r.className) || [])[1]], says: r.querySelector('.ckhow').textContent }))); }
  // (0.39.0b16) from here on this page hears of no change to a configuration, as when the event is lost on its way to it
  async deaf() { await this.page.locator('functions-board').evaluate((b) => { b._configChanged = () => {}; }); }
  // the first check's row once it shows this (what another board found comes when that board has told it), or null if it never does
  async checkShows(how) {
    const end = Date.now() + 20000;
    let r = null;
    while (Date.now() < end) { r = (await this.checksShown())[0]; if (r && r.how === how) break; r = null; await this.page.waitForTimeout(200); }
    await this.home.settled();
    return r;
  }
  async rules() { return (await this.$('.drawer .fnrules .fnrl li').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()); }
  // the function's rules in their dialog: one added to them; saved (null), or why not (the dialog stays)
  async addRule() { await this._click('.drawer .fnrules [data-act="rules-edit"][data-add="1"]'); const s = this.$('.modal .cked li').last().locator('select'); for (let i = 0; i < await s.count(); i++) if (!(await s.nth(i).inputValue()) && (await s.nth(i).locator('option').count()) > 1) await this._done(s.nth(i).selectOption({ index: 1 })); }
  async saveRules() { await this._click('.modal .dft .fbb-primary'); return (await this.dialog()) ? (await this.dialogSays()) || '' : null; }
  _check(name) { return this.$('.drawer .ckr').filter({ has: this.page.locator('.ckn').getByText(name, { exact: true }) }).first(); }
  async checkMenu(name, item) { await this._done(this._check(name).locator('[data-act="chk-more"]').click()); await this.choose(item); }
  async deleteCheck(name) { await this.checkMenu(name, /^Delete/); }
  // its editor: opened, its name typed, saved; what the dialog asks when somebody else was quicker, and the answer to it
  async editCheck(name) { await this.checkMenu(name, /^Edit/); }
  async nameCheck(to) { await this.$('.modal input[name="ckname"]').fill(to); }
  async saveCheck() { await this._click('.modal .dft .fbb-primary'); return this.asksNewer(); }
  async asksNewer() { return (await this.$('.modal .cknewer').count()) ? this._text('.modal .cknewer p') : null; }
  async answerNewer(text) { await this._done(this.$('.modal .cknewer button').filter({ hasText: text }).first().click()); }
  dialogSays() { return this._text('.modal .dval'); }
  // Record it again, from the check's row: its steps are played, and the dialog to save it is open
  async recordAgain(name) { await this._done(this._check(name).locator('[data-act="chk-again"]').click()); }
  // what the recording being saved says it starts from
  recordsFrom() { return this._text('.modal [data-key="ckfrom"]'); }
  offersRecordAgain(name) { return this._check(name).locator('[data-act="chk-again"]').count().then(Boolean); }

  // the boxes on the board, by entity id; one's name and the line under it
  nameOf(id) { return this._text(`.nodes .node[data-key="${id}"] .name`); }
  stateOf(id) { return this._text(`.nodes .node[data-key="${id}"] .sub`); }
  // (those whose delete waits for Deploy, as where Home Assistant refused it)
  goneBoxes() { return this.$('.nodes .node').evaluateAll((l) => l.filter((n) => n.querySelector('.dfttag[data-gone]')).map((n) => n.dataset.key)); }
  boxes() { return this.$('.nodes .node').evaluateAll((l) => l.map((n) => n.dataset.key)); }
  // what went wrong on the page, that no test asked for
  errors() { return this.page.logs; }
}
module.exports = { Board };
