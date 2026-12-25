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
  'newly broken': '', 'already broken': '', fixed: '', unchanged: '', "can't tell": '', untested: '',
};

// your words for the two versions, where you label a value with one: a word or a list of them for each
const LABELS = { saved: 'Saved', edited: 'Edited' };
// websocket commands your build adds that only read: the judge flags every command it doesn't know. The other builder checks them
const NEW_READS = [];

// your rule as you keep it in a saved check's `expect`: "`light` must not be on while `whileOn` is on, for longer than
// `seconds`". The judge writes checks with it, so the cases don't depend on your rule's editor
const ruleAsStored = ({ light, whileOn, seconds }) => { throw new Error('driver.js: ruleAsStored is not filled in'); }; // eslint-disable-line no-unused-vars

const todo = (what) => { throw new Error(`driver.js: ${what} is not filled in`); };

class Driver {
  constructor({ home, page, keys = false }) { this.home = home; this.page = page; this.board = new Board(home, page); this.keys = keys; }

  // ---- Edit, of one automation of the open function
  // (from its box, or its row where the function is a list, as on a phone)
  async openEdit(id) { const row = this.board.$(`.olrow[data-key="${id}"]`).first(); if ((await row.count()) && (await row.isVisible())) { await row.click(); await this.home.settled(); } else await this.board.pick(id); await this.board._click('.drawer [role="tab"]:has-text("Edit")'); }
  // the time in its first trigger (nth 1: in its second), typed in ('05:00') and read back
  async setTime(to, nth = 0) { const t = this.board.$('.drawer input[type="time"]').nth(nth); await t.fill(to); await this.home.settled(); }
  async time(nth = 0) { const t = this.board.$('.drawer input[type="time"]').nth(nth); return (await t.count()) ? t.inputValue() : null; }
  // Edit's Save; and Edit closed, the draft left as it is
  async save() { await this.board._click('.drawer [data-act="tune-save"]'); }
  async closeEdit() { await this.board._click('.drawer [data-act="close"]'); }

  // ---- the comparison
  // started on the function's saved checks, and over; `start` only starts it, and doesn't wait for the answer (the judge
  // keeps Home Assistant's answers back meanwhile)
  async compare() { return todo('compare'); }
  async start() { return todo('start'); }
  // on recorded history: a period in which the first automation's saved and edited times both come (05:00 to 05:30, New York)
  async compareHistory() { return todo('compareHistory'); }
  // given up while it runs, or left once it is done
  async cancel() { return todo('cancel'); }
  // what is shown as the answer now. null: nothing is, or what is there is marked as no longer current. Each part is what the
  // page shows, or left out (null, []) when it shows none:
  //   overall  one of WORDS' keys, for all of it, with `says`. Needed when nothing could be tested
  //   rows     one for each thing checked: { check: the saved check's name (needed when there are several), what: 'end' (the
  //              check's final state) | 'rule' | 'other', outcome, says, saved, edited: 'HH:MM' it was first broken in that
  //              version, or null }
  //   first    the first difference that matters: { at: 'HH:MM', automation, entity (entity ids), says }
  //   moved    values changed whatever came of it: [{ automation, from: '05:30', to: '05:00', says }]
  //   on       how long the light was on: { saved: 'h:mm', edited: 'h:mm', says }
  //   unknown  what couldn't be known, and of what: [{ entity, says, until: 'HH:MM' history first has it, where it does }]
  async result() { return todo('result'); }
  // the first difference seen in the sandbox: { at: 'HH:MM' the sandbox's clock, says }; and back to Edit
  async showFirst() { return todo('showFirst'); }
  async backToEdit() { return todo('backToEdit'); }

  // ---- rules and checks, in the interface, saved
  // a rule added to a saved check, by the check's name. light, whileOn: entity ids. Its seconds are left as your editor has them
  async addRule(check, { light, whileOn }) { return todo('addRule'); } // eslint-disable-line no-unused-vars
  // the seconds of a check's one rule changed
  async editRule(check, { seconds }) { return todo('editRule'); } // eslint-disable-line no-unused-vars
  // a check's rules as shown: [{ light, whileOn (entity ids), seconds, says }]
  async rules(check) { return todo('rules'); } // eslint-disable-line no-unused-vars
  async renameCheck(check, to) { return todo('renameCheck'); } // eslint-disable-line no-unused-vars
}

// what load.js waits for: a piece of the open function drawn, Edit open, the list of what a scan of the home found
const LOOKS = { piece: '.nodes .node', edit: '.drawer input[type="time"]', scanned: '[data-act="mgr-rescan"]:not([disabled])' };

module.exports = { LOOKS, WORDS, LABELS, NEW_READS, ruleAsStored, Driver };
