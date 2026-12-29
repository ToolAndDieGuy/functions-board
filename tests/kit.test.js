// The board's components (0.21.0, lib/kit.js; docs/design.md). Run: node --test tests/kit.test.js
// What each makes, and the rules it refuses to break: kinds of button, a named icon button, two actions at most on
// a footer's left or a row, one primary, a reason spoken with a primary that's off, attributes escaped.
const { btn, dialog, dialogFoot, seg, tabs, field, row, tag, section, fold, toggle, html, raw, page } = require('./lib/board-lib');
const { check } = require('./lib/check');
// (0.39.0b12) a rule broken is said in the log, and what was asked for is made all the same: never a screen that isn't there
const refuses = (fn) => { const was = console.error, said = []; console.error = (m) => said.push(String(m)); try { const x = fn(); return said.length === 1 && /^Functions Board: /.test(said[0]) && typeof x === 'string' && x.length > 0; } catch (e) { return false; } finally { console.error = was; } };

{
  const b = btn({ kind: 'primary', text: 'Save', act: 'x-save', data: { id: 'a"b' } });
  check('btn: a primary is a button of its kind, with its action and data escaped', /^<button type="button" class="fbb fbb-primary" data-act="x-save" data-id="a&quot;b"><span>Save<\/span><\/button>$/.test(b), b);
  // 0.36.11 (J01): a button's text is plain text; a name with markup in it is shown, not made into elements
  check('btn: its text is plain text, escaped by the button; markup goes in html', /<span>Edit a&lt;b&gt; &amp; &quot;c&quot;<\/span>/.test(btn({ text: 'Edit a<b> & "c"' }))
    && /<span><b>x<\/b><\/span>/.test(btn({ html: '<b>x</b>' })) && /<span>Go<\/span>/.test(dialogFoot({ primary: { act: 'go', text: 'Go' } })) && /&lt;i&gt;/.test(dialogFoot({ primary: { act: 'go', text: '<i>' } })));
  {
    const n = 'a<b> & "c" \'d\'';
    const out = String(html`<p title="${n}">${n}</p>${raw('<u>k</u>')}${html`<i>${n}</i>`}${[html`<s>1</s>`, n]}${null}${false}${0}`);
    check('html`…`: every value is escaped unless it is markup already (raw, another html`…`, a list of them); nothing for null or false',
      out === '<p title="a&lt;b&gt; &amp; &quot;c&quot; &#39;d&#39;">a&lt;b&gt; &amp; &quot;c&quot; &#39;d&#39;</p><u>k</u><i>a&lt;b&gt; &amp; &quot;c&quot; &#39;d&#39;</i><s>1</s>a&lt;b&gt; &amp; &quot;c&quot; &#39;d&#39;0', out);
    check('html`…`: what it gives goes into a component as it is', /<span class="fbrt"><b>a&lt;b&gt;/.test(row({ title: html`<b>${n}</b>` })), row({ title: html`<b>${n}</b>` }));
  }
  check('btn: no kind it doesn\'t know', refuses(() => btn({ kind: 'big', text: 'x' })));
  check('btn: an icon button needs a name, which is its tooltip and spoken', refuses(() => btn({ kind: 'icon', icon: 'mdi:close' }))
    && /title="Close" aria-label="Close"/.test(btn({ kind: 'icon', icon: 'mdi:close', label: 'Close' })) && !/<span>/.test(btn({ kind: 'icon', icon: 'mdi:close', label: 'Close', text: 'x' })));
  check('btn: off is really off', / disabled>/.test(btn({ text: 'Go', disabled: true })));
  check('btn: a danger button is filled on its confirm step only', /fbb-danger fbb-confirm/.test(btn({ kind: 'danger', text: 'Delete', confirm: true })) && !/fbb-confirm/.test(btn({ kind: 'danger', text: 'Delete' })));
}
{
  const d = dialog({ title: 'Delete "x"?', lead: 'Only the version is deleted.', body: '<p>b</p>', foot: dialogFoot({ primary: { act: 'go', text: 'Delete' } }) });
  check('dialog: a modal dialog named by its title and described by its lead line', /role="dialog" aria-modal="true" aria-labelledby="fbdlgtitle" aria-describedby="fbdlglead"/.test(d) && /<h3 id="fbdlgtitle">Delete "x"\?<\/h3>/.test(d) && /<p class="dlead" id="fbdlglead">/.test(d), d);
  check('dialog: always a ✕ that closes it', /class="fbb fbb-icon dx" data-act="modal-cancel"[^>]*aria-label="Close"/.test(d), d);
  check('dialog: without a lead line, nothing claims to describe it', !/aria-describedby/.test(dialog({ title: 't' })));
}
{
  const f = dialogFoot({ primary: { act: 'go', text: 'Go', disabled: true }, reason: 'Pick both first' });
  check('dialogFoot: Cancel then one primary, on the right; Cancel is a text button beside a primary', /<div class="dftr">.*fbb-text" data-act="modal-cancel"><span>Cancel<\/span>.*fbb-primary/.test(f), f);
  check('dialogFoot: a primary that\'s off says why, spoken with it', /<span class="dreason" id="fbdlgwhy">Pick both first<\/span>/.test(f) && /aria-describedby="fbdlgwhy" disabled/.test(f), f);
  check('dialogFoot: Close when nothing is pending, none at all when asked', /<span>Close<\/span>/.test(dialogFoot({ cancel: 'close' })) && !/modal-cancel/.test(dialogFoot({ cancel: false })));
  check('dialogFoot: two actions on the left at most', refuses(() => dialogFoot({ left: ['a', 'b', 'c'] })) && /<div class="dftl">ab<\/div>/.test(dialogFoot({ left: ['a', 'b'] })));
}
{
  const s = seg({ act: 'scope', value: 'home', label: 'Look in', options: [['fn', 'This function'], ['home', 'Whole home', 'Every automation']] });
  check('seg: a radio group, the chosen one checked, each with its value', /role="radiogroup" aria-label="Look in"/.test(s) && /role="radio" aria-checked="false" class="" data-act="scope" data-v="fn"/.test(s) && /aria-checked="true" class="on" data-act="scope" data-v="home" title="Every automation"/.test(s), s);
  const t = tabs({ act: 'tab', value: 'runs', label: 'Show', items: [['all', 'All'], ['runs', 'Runs', 4]] });
  check('tabs: a tab list, the chosen one selected, a count in its label', /role="tablist" aria-label="Show"/.test(t) && /role="tab" aria-selected="true" class="on" data-act="tab" data-v="runs">Runs<span class="fbn">4<\/span>/.test(t), t);
}
{
  check('field: the label above its control, a hint under it', field({ label: 'Name', control: '<input>', hint: 'h' }) === '<label class="fbfld"><span class="fbl">Name</span><input><span class="fbh">h</span></label>');
  const r = row({ key: 'k"1', title: 'T', sub: 'S', meta: tag('Missing', 'red'), actions: ['a'] });
  check('row: matched by its key, a title and a line under it, trailing meta and actions', /^<div class="fbrow" data-key="k&quot;1"><span class="fbrm"><span class="fbrt">T<\/span><span class="fbrs">S<\/span><\/span><span class="fbrx"><span class="fbtag fbtag-red">Missing<\/span><\/span><span class="fbra">a<\/span><\/div>$/.test(r), r);
  check('row: two actions at most (the rest in a menu)', refuses(() => row({ title: 't', actions: ['a', 'b', 'c'] })));
  check('section: a sentence-case title over what\'s in it', section({ title: 'Steps', body: 'b' }) === '<section class="fbsec"><h4>Steps</h4>b</section>');
}
{
  const r = row({ title: 't', actions: ['a', 'b'], more: 'm' });
  check('row: two actions in sight, then its ⋯ (the rest in a menu)', /<span class="fbra">abm<\/span>/.test(r), r);
  check('row: a row to pick has no ⋯ either', refuses(() => row({ title: 't', act: 'x', more: 'm' })));
}
{
  const s = toggle({ on: false, act: 'tune-on', label: 'Switch "x" on', data: { p: '["a",0]' } });
  check('toggle: a switch with its state and its name, spoken and as its tooltip', /^<button type="button" role="switch" class="fbsw" aria-checked="false" aria-label="Switch &quot;x&quot; on" title="Switch &quot;x&quot; on" data-act="tune-on" data-p="\[&quot;a&quot;,0\]">/.test(s), s);
  check('toggle: on, and off when it can\'t be changed', /aria-checked="true"/.test(toggle({ on: 1, label: 'x' })) && / disabled>/.test(toggle({ on: true, label: 'x', disabled: true })));
  check('toggle: a switch needs a name', refuses(() => toggle({ on: true })));
  const fo = fold({ title: 'How', body: '<p>b</p>', key: 'k"1', cls: 'x' });
  check('fold: its title opens it, closed until it is asked for, its key escaped', fo === '<details class="fbfold x" data-key="k&quot;1"><summary>How</summary><p>b</p></details>' && fold({ title: 'T', body: '' }) === '<details class="fbfold"><summary>T</summary></details>', fo);
  // (0.37.0) a page's frame: the tool's own class kept, a lead its description, help beside it; a view under the
  // first names itself and has the way up before its name
  const pg = page({ cls: 'lmdlg', lead: 'About it', body: '<p>b</p>', help: 'labels' });
  check('page: the tool keeps its class, the lead describes the page, the body and a help link are in it, and no heading or foot unless given',
    /^<div class="fbpage lmdlg" aria-describedby="fbpglead">/.test(pg) && /<p class="dlead" id="fbpglead">About it<\/p>/.test(pg) && /<div class="dbd"><p>b<\/p><\/div><\/div>$/.test(pg) && /docs\/labels\.md/.test(pg) && !/pgh|dft/.test(pg), pg);
  const sub = page({ title: 'A label', back: btn({ kind: 'text', act: 'lm-back', text: 'Every label' }), lead: 'l', body: '', foot: dialogFoot({ cancel: false, primary: { act: 'go', text: 'Go' } }) });
  check('page: a view under it has the way up first, then its name as a heading, then the lead; its foot after the body',
    sub.indexOf('data-act="lm-back"') > 0 && sub.indexOf('data-act="lm-back"') < sub.indexOf('<h2 class="pgh">A label</h2>') && sub.indexOf('<h2 class="pgh">') < sub.indexOf('id="fbpglead"') && /<\/div><footer class="dft">.*data-act="go".*<\/footer><\/div>$/.test(sub) && !/modal-cancel/.test(sub), sub);
}

// 0.39.0b7: a lead on a phone is one line, the rest behind a tap; with nothing in the list yet, and on a wide board, all of it
{
  const { lead, page } = require('./lib/board-lib');
  check('0.39.0b7 lead: wide, a line of text as ever; on a phone it folds, and says all of it where it is all there is', lead('About <b>it</b>', { id: 'x' }) === '<p class="dlead" id="x">About <b>it</b></p>' && /^<details class="fblead"><summary><p class="vnote">About<\/p>/.test(lead('About', { phone: true, cls: 'vnote' })) && lead('About', { phone: true, full: true }) === '<p class="dlead">About</p>');
  check('0.39.0b7 lead: a page folds its own on a phone, and is still described by it', /aria-describedby="fbpglead"/.test(page({ lead: 'L', phone: true })) && /<details class="fblead"><summary><p class="dlead" id="fbpglead">L</.test(page({ lead: 'L', phone: true })) && !/details/.test(page({ lead: 'L' })));
}

// 0.39.0b10: what came of something, one way everywhere: a sign with a shape of its own, a line of a flat list, and its buttons
{
  const { SIGNS, sign, result, evid, acts } = require('./lib/board-lib');
  check('0.39.0b10 sign: every outcome has a shape of its own, so it is told without its color; it is not read out (the words say it)', new Set(Object.values(SIGNS)).size === Object.keys(SIGNS).length && Object.keys(SIGNS).every((k) => sign(k) === `<ha-icon class="sg sg-${k}" icon="${SIGNS[k]}" aria-hidden="true"></ha-icon>`), SIGNS);
  const open = result({ key: 'k"1', how: 'bad', title: 'T', say: 'why', body: '<i>b</i>', actions: ['A', null], apart: ['Z'], more: 'M', act: 'x', data: { id: '1' } });
  check('0.39.0b10 result: open, its title closes it, and it has what is said, what that rests on, and its buttons, the one that sets it aside apart',
    open === `<div class="rsr rs-bad open" data-key="k&quot;1">${sign('bad')}<div class="rsm"><button type="button" class="rst" data-act="x" data-id="1" aria-expanded="true">T</button><div class="rss">why</div><i>b</i><div class="racts">A<span class="rap">Z</span></div></div><span class="rsx">M</span></div>`, open);
  const shut = result({ how: 'ok', title: 'T', say: 'why', body: '<i>b</i>', actions: ['A'], act: 'x', open: false });
  check('0.39.0b10 ... closed, the body and the buttons aren\'t there, and what is said is', /aria-expanded="false"/.test(shut) && /why/.test(shut) && !/<i>|racts/.test(shut), shut);
  const go = result({ title: 'T', act: 'go', go: true, body: 'b', actions: ['A'] });
  check('0.39.0b10 ... one that leads somewhere is a way there, not something to open', !/aria-expanded|racts/.test(go) && /mdi:chevron-right/.test(go), go);
  check('0.39.0b10 ... one with nothing to press is words', /<span class="rst">T<\/span>/.test(result({ title: 'T' })) && !/<button/.test(result({ title: 'T' })));
  check('0.39.0b10 acts: no buttons, no line; one to set it aside alone is still at its end', acts([null, false]) === '' && acts(null, ['Z']) === '<div class="racts"><span class="rap">Z</span></div>' && acts(['A']) === '<div class="racts">A</div>');
  check('0.39.0b10 evid: what it rests on, marked where that is weak', evid('from the logbook') === '<p class="evid"><span>from the logbook</span></p>' && /class="evid t-amber"/.test(evid('x', { tone: 'amber' })));
}
