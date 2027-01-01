// **Yours to fill in, and the only file here that is.** How the judge uses your build: by clicking, typing and reading, as a
// person does. The judge's tests say what must be true; this says where it is in your interface.
//
//  - Act on the page as it is shown: click, type, press keys, read. Never call the board's own functions, change its data, or
//    ask Home Assistant for an answer.
//  - Answer with what the page says, never with what you know it should say. Wherever a `says` is asked for, it is the text
//    as shown: the judge looks for it on the page, and in it for the time, the names and your word for the outcome.
//  - `says` for a value of both versions has them in order, saved first, or each after its label (LABELS).
//  - With `this.keys` true (one case), use the keyboard only: no click, tap or mouse. The judge counts them.
//  - After anything you do, `await this.home.settled()`: it is over when nothing is asked, in hand or still to be drawn.
//    `this.board` (tests/core/board.js) has helpers that do both; add your own here.
//
// What is filled in below works on the base, and is yours to change.
const { Board } = require('../core/board');

// your words for each outcome, as your page shows them. No two alike
const WORDS = {
  'newly broken': 'Newly broken', 'already broken': 'Already broken', fixed: 'Fixed', unchanged: 'Still passes', "can't tell": 'Can\u2019t tell', untested: 'Not tested',
};

// your words for the two versions, where you label a value with one: a word or a list of them for each
const LABELS = { saved: 'As saved', edited: 'With your change' };
// websocket commands your build adds that only read: the judge flags every command it doesn't know. The other builder checks them
const NEW_READS = [];

// your rule as you keep it in a saved check's `expect`: "`light` must not be on while `whileOn` is on, for longer than
// `seconds`". The judge writes checks with it, so the cases don't depend on your rule's editor
const ruleAsStored = ({ light, whileOn, seconds }) => ({ k: 'apart', id: light, is: 'on', other: whileOn, otherIs: 'on', secs: seconds });

// what the page says, read into the judge's form
const { times, spans } = require('./say');
const pad = (n) => String(n).padStart(2, '0');
// (0.39.0b3) a rule that didn't come up in either version: unchanged in the judge's words (nothing is broken in either), said
// by the board in a finer one of its own
const FINER = { 'Didn\u2019t come up': 'unchanged' };
const OUTCOME = (t) => Object.keys(WORDS).find((k) => String(t).toLowerCase().startsWith(WORDS[k].toLowerCase())) || (Object.entries(FINER).find(([w]) => String(t).toLowerCase().startsWith(w.toLowerCase())) || [null, null])[1];

class Driver {
  constructor({ home, page, keys = false }) { this.home = home; this.page = page; this.board = new Board(home, page); this.keys = keys; }

  // ---- Edit, of one automation of the open function
  // (from its box, or its row where the function is a list, as on a phone)
  async openEdit(id) { if (this.keys) return this._keysToEdit(id); const row = this.board.$(`.olrow[data-key="${id}"]`).first(); if ((await row.count()) && (await row.isVisible())) { await row.click(); await this.home.settled(); } else await this.board.pick(id); await this.board._click('.drawer [role="tab"]:has-text("Edit")'); }
  // the time in its first trigger (nth 1: in its second), typed in ('05:00') and read back
  // (the comparison has the changed values with their controls too: the same field, wherever it is shown)
  async setTime(to, nth = 0) {
    const t = this.board.$('.drawer input[type="time"]').nth(nth);
    if (!this.keys) { await t.fill(to); await this.home.settled(); return; }
    await this._tabTo('.drawer input[type="time"]');
    const [h, m] = to.split(':').map(Number);
    await this.page.keyboard.type(pad(h % 12 || 12) + pad(m) + (h < 12 ? 'AM' : 'PM')); await this.home.settled();
  }
  async time(nth = 0) { const t = this.board.$('.drawer input[type="time"]').nth(nth); return (await t.count()) ? t.inputValue() : null; }
  // Edit's Save, and Deploy on the board after it; and Edit closed (Save has done so), the draft left as it is
  async save() { await this.board.deploy(); }
  async closeEdit() { if (await this.board.$('.drawer [data-act="close"]').first().isVisible()) await this.board._click('.drawer [data-act="close"]'); }

  // ---- the comparison
  // started on the function's saved checks, and over; `start` only starts it, and doesn't wait for the answer (the judge
  // keeps Home Assistant's answers back meanwhile)
  // whether there is anything to compare: an edit that isn't saved
  async canCompare() { return (await this.board.$('.drawer .tfoot [data-act="cmp-open"]').count()) > 0; }
  async compare() { await this.start(); await this._over(); }
  // (one started somewhere else, over)
  over() { return this._over(); }
  async start() {
    if (!(await this.board.$('.drawer .cmp').count())) await this._do('.drawer .tfoot [data-act="cmp-open"]');
    else if (await this.board.$('.drawer .cmpsrc [data-v="history"][aria-checked="true"]').count()) await this._do('.drawer .cmpsrc [data-v="checks"]');
  }
  // on recorded history: a period in which the first automation's saved and edited times both come (05:00 to 05:30, New York)
  // (since yesterday: from midnight, so yesterday has both, whatever the time is now)
  async compareHistory() {
    if (!(await this.board.$('.drawer .cmp').count())) await this._do('.drawer .tfoot [data-act="cmp-open"]');
    if (!(await this.board.$('.drawer .cmpsrc [data-v="history"][aria-checked="true"]').count())) await this._do('.drawer .cmpsrc [data-v="history"]');
    await this._over();
  }
  // given up while it runs, or left once it is done
  async cancel() { if (await this.board.$('.drawer .cmp').count()) await this._do('.drawer .cmpf [data-act="cmp-back"]'); await this.home.settled(); }
  // what is shown as the answer now. null: nothing is, or what is there is marked as no longer current (here it is taken away
  // the moment something is changed). Read from the words of the page, with the ids its names have as their tooltips
  async result() {
    if (!(await this.board.$('.drawer .cmp').count())) return null;
    const seen = await this.board.$('.drawer .cmp').first().evaluate((d) => {
      // (checks nothing changed for are folded away when there are many: read as a person who opens the fold reads them)
      d.querySelectorAll('details').forEach((x) => { x.open = true; });
      const t = (e) => (e ? e.innerText.replace(/\s+/g, ' ').trim() : ''), q = (e, s) => e && e.querySelector(s), all = (s) => [...d.querySelectorAll(s)], tip = (e) => (e ? e.title : null);
      const f = q(d, '.cmpm[data-key="m-first"]');
      return { phase: d.dataset.phase, head: t(q(d, '.cmpv .cmpw')), v: t(q(d, '.cmpv')),
        rows: all('.cmpr').map((r) => ({ check: t(q(r.closest('.cmpone'), 'h5')), says: t(q(r, '.rsm')), word: t(q(r, '.fbtag')), end: /\bends\b/.test(t(q(r, '.cmpx'))), rule: /must not be/.test(t(q(r, '.cmpx'))), saved: t(q(r, '.cmpsv')), edited: t(q(r, '.cmped')) })),
        first: f && { says: t(f), at: t(q(f, '.cmpt')), automation: tip(q(f, '.cmpby')), entity: tip(q(f, '.cmpen')) },
        moved: all('.cmpval').map((x) => ({ says: t(q(x, '.cmpvn')), id: q(x, '[data-k]') && q(x, '[data-k]').dataset.k })),
        on: all('.cmpon').map((x) => ({ says: t(x), id: tip(q(x, 'b')) })), unknown: all('.cmpunk li').map((x) => ({ says: t(x), entity: tip(q(x, 'b')) })) };
    }, null, { timeout: 2000 }).catch(() => null);
    if (!seen || !['done', 'none'].includes(seen.phase)) return null;
    const at = (t) => (times(t)[0] || { v: null }).v, hm = (m) => `${Math.floor(m / 60)}:${pad(m % 60)}`;
    const on = seen.on.find((x) => x.id && x.id.startsWith('light.')), len = on ? spans(on.says).map((x) => x.v) : [];
    return { overall: OUTCOME(seen.head), says: seen.v,
      rows: seen.rows.map((r) => ({ check: r.check, what: r.rule ? 'rule' : r.end ? 'end' : 'other', outcome: OUTCOME(r.word), says: r.says, saved: at(r.saved), edited: at(r.edited) })),
      first: seen.first && { ...seen.first, at: at(seen.first.at) },
      moved: seen.moved.map((x) => { const l = times(x.says); return { automation: x.id, from: l[0] && l[0].v, to: l[1] && l[1].v, says: x.says }; }).filter((x) => x.to),
      on: len.length > 1 ? { saved: hm(len[0]), edited: hm(len[1]), says: on.says } : null,
      unknown: seen.unknown.map((x) => ({ entity: x.entity, says: x.says, until: at(x.says) })) };
  }
  // the first difference seen in the sandbox: { at: 'HH:MM' the sandbox's clock, says }; and back to Edit
  async showFirst() {
    await this._do('.drawer .cmpm[data-key="m-first"] [data-act="cmp-show"]');
    await this.board.$('.drawer .sbcmp .cmpt').first().waitFor({ state: 'visible', timeout: 15000 }); await this.home.settled();
    const t = async (s) => ((await this.board.$(s).first().innerText()) || '').replace(/\s+/g, ' ').trim();
    return { at: (times(await t('.drawer .sbclock'))[0] || {}).v || null, says: await t('.drawer .sbcmp .cmpst3') };
  }
  // (the way back over the sandbox goes back to the comparison, as it was; the comparison's to Edit)
  async backToEdit() { await this._do('.drawer .sbcmp [data-act="go-back"]'); await this.board.$('.drawer .cmp').first().waitFor({ state: 'visible', timeout: 15000 }); await this._do('.drawer .dhead [data-act="cmp-back"]'); await this.home.settled(); }

  // ---- rules and checks, in the interface, saved
  // a rule added to a saved check, by the check's name. light, whileOn: entity ids. Its seconds are left as your editor has them
  async addRule(check, { light, whileOn }) {
    await this._more(check, 'chk-rule');
    const pick = async (f, v) => { await this.board.$(`.modal select[data-f="${f}"]`).last().selectOption(v); await this.home.settled(); };
    await pick('id', light); await pick('other', whileOn);
    await this._do('.modal [data-act="chk-edit-go"]'); await this.home.settled();
  }
  // the seconds of a check's one rule changed
  async editRule(check, { seconds }) { await this._more(check, 'chk-edit'); const u = this.board.$('.modal select[data-f="unit"]').first(); await u.selectOption('1'); await this.board.$('.modal input[data-f="secs"]').first().fill(String(seconds)); await this._do('.modal [data-act="chk-edit-go"]'); await this.home.settled(); }
  // a check's rules as shown: [{ light, whileOn (entity ids), seconds, says }]
  // (as its row in Checks says them: "… must not be on while … is on, for longer than 5 s")
  async rules(check) {
    await this._checks();
    const l = await this._row(check).locator('.ckrule').evaluateAll((es) => es.map((e) => ({ says: e.innerText.replace(/\s+/g, ' ').trim(), ids: [...e.querySelectorAll('.ckwho')].map((x) => x.title) })));
    const secs = (t) => { const x = /for longer than (.*)$/.exec(t); return x ? [...x[1].matchAll(/(\d+)\s*(h|min|s)\b/g)].reduce((n, m) => n + m[1] * { h: 3600, min: 60, s: 1 }[m[2]], 0) : 0; };
    return l.map((x) => ({ light: x.ids[0], whileOn: x.ids[1], seconds: secs(x.says), says: x.says }));
  }
  async renameCheck(check, to) { await this._more(check, 'chk-edit'); await this.board.$('.modal input[name="ckname"]').fill(to); await this._do('.modal [data-act="chk-edit-go"]'); await this.home.settled(); }

  // ---- the steps above
  // a comparison is over when its page says so
  async _over() { await this.page.waitForFunction(() => { const c = document.querySelector('functions-board').shadowRoot.querySelector('.drawer .cmp'); return !!c && c.dataset.phase !== 'run'; }, null, { timeout: 30000, polling: 20 }); await this.home.settled(); }
  // the function's Checks: its Edit in the toolbar, then the tab
  async _checks() {
    if (await this.board.$('.drawer .fchk .ckr').count()) return;
    await this._do('.tools [data-act="fn-tune"]'); await this.home.settled();
    await this.board.$('.drawer .ifn [role="tab"]').filter({ hasText: 'Checks' }).click(); await this.home.settled();
  }
  _row(check) { return this.board.$('.drawer .fchk .ckr').filter({ has: this.page.locator('.ckn', { hasText: new RegExp('^' + check + '$') }) }); }
  async _more(check, act) { await this._checks(); await this._row(check).locator('[data-act="chk-more"]').click(); await this.board.$(`.menu [data-act="${act}"]`).click(); await this.home.settled(); }
  async _do(sel) { if (this.keys) await this._press(sel); else { await this.board.$(sel).first().click(); } }
  // by keyboard: Tab until it has the focus, then Enter
  async _press(sel) { await this._tabTo(sel); await this.page.keyboard.press('Enter'); await this.home.settled(); }
  async _tabTo(sel) {
    const on = () => this.page.evaluate((s) => { let e = document.activeElement; while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement; return !!e && !!e.matches && e.matches(s); }, sel);
    for (let i = 0; i < 250; i++) { if (await on()) return; await this.page.keyboard.press('Tab'); }
    throw new Error('not reached with Tab: ' + sel);
  }
  // (getting to Edit isn't what the keyboard's case is about: the judge counts from there)
  async _keysToEdit(id) { this.keys = false; try { await this.openEdit(id); } finally { this.keys = true; } }
}

// what load.js waits for: a piece of the open function drawn, Edit open, the list of what a scan of the home found
const LOOKS = { piece: '.nodes .node', edit: '.drawer input[type="time"]', scanned: '[data-act="mgr-rescan"]:not([disabled])' };

module.exports = { LOOKS, WORDS, FINER, LABELS, NEW_READS, ruleAsStored, Driver };
