// The board's components (docs/design.md, 0.21.0): one markup for each kind of control, so every view looks and
// behaves alike. Pure functions returning HTML; their styles are the "components" block in styles.js.
//
// A button's `text` is plain text, escaped here (0.36.11: it was HTML, and five callers put a name in it unescaped);
// markup for a button goes in `html`. The other text arguments (title, lead, reason, body, a row's parts…) are still
// HTML: write them with html`…` below, which escapes every value it's given. Attribute values (act, icon, tooltips,
// data-*) are escaped here.
import { T, docUrl } from './i18n.js';
import { esc } from './constants.js';

// html`<b>${name}</b>`: a template's values are escaped unless they say they're markup already (raw(…), what another
// html`…` gave, or a list of those). So a name can't become markup by being forgotten: leaving it alone is the safe way.
export class Markup extends String {}
export const raw = (s) => new Markup(s == null ? '' : s);
const put = (v) => (v == null || v === false || v === true ? '' : v instanceof Markup ? String(v) : Array.isArray(v) ? v.map(put).join('') : esc(v));
export function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += put(vals[i]) + strings[i + 1];
  return new Markup(out);
}

const KINDS = new Set(['primary', 'secondary', 'text', 'danger', 'icon']);
const dataAttrs = (data) => Object.entries(data || {}).filter(([, v]) => v != null).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');

// (0.39.0b12) a screen that breaks one of these rules: an error in the browser's log, which every test of the board fails on, and the
// screen is there all the same. It threw, and one row with a button too many took the whole of Home health with it
const against = (what) => console.error(`Functions Board: ${what}`);

// A button. kind: primary (filled; one per dialog at most), secondary (outlined), text, danger (outlined red; filled
// on its confirm step with `confirm: true`) or icon (its name in `label`, shown as a tooltip and spoken).
// `reason` says why a disabled button is off: it's shown beside it by dialogFoot, and spoken with the button.
export function btn({ text = '', html: markup, act, icon, kind = 'secondary', disabled = false, title, label, data, cls = '', id, describedby, confirm = false, pressed } = {}) {
  if (!KINDS.has(kind)) { against(`btn: no kind ${kind}`); kind = 'text'; }
  const name = kind === 'icon' ? (label || title) : label;
  if (kind === 'icon' && !name) against('btn: an icon button needs a label');
  const tip = title || (kind === 'icon' ? name : '');
  return `<button type="button" class="fbb fbb-${kind}${confirm ? ' fbb-confirm' : ''}${cls ? ' ' + cls : ''}"`
    + (act ? ` data-act="${esc(act)}"` : '') + dataAttrs(data) + (id ? ` id="${esc(id)}"` : '')
    + (tip ? ` title="${esc(tip)}"` : '') + (name ? ` aria-label="${esc(name)}"` : '')
    + (describedby ? ` aria-describedby="${esc(describedby)}"` : '') + (pressed == null ? '' : ` aria-pressed="${!!pressed}"`) + (disabled ? ' disabled' : '') + '>'
    + (icon ? `<ha-icon icon="${esc(icon)}"></ha-icon>` : '') + (kind !== 'icon' && (markup != null || text) ? `<span>${markup != null ? markup : esc(text)}</span>` : '') + '</button>';
}

// Help (0.33.0): an icon link, beside a dialog's or the drawer's ✕, to the documentation's page for what's open
// (`where`: 'page' or 'page#anchor', a page of docs/ for the version installed; tests/static.test.js checks each one).
// `what` names it for the tooltip and a screen reader. It opens in a new tab: the board stays as it is.
export function helpBtn(where, what) {
  const name = T('help_on', { what });
  return `<a class="fbb fbb-icon dhelp" href="${esc(docUrl(where))}" target="_blank" rel="noopener" title="${esc(name)}" aria-label="${esc(name)}"><ha-icon icon="mdi:help-circle-outline"></ha-icon></a>`;
}

// A dialog: an optional icon, its title and one lead line saying what it changes (or that it changes nothing), a ✕
// always (data-act="modal-cancel"), the body, then the footer from dialogFoot. `cls` names the dialog for its own
// styles; `wide` for one with lists or tables; `help` its page in the documentation ('page#anchor', see helpBtn).
export function dialog({ cls = '', icon, title, lead, body = '', foot = '', wide = false, help } = {}) {
  return dialogOpen({ cls, icon, title, lead, wide, help }) + `${body}</div>${foot}</div>`;
}
// What a view is and what it changes, in a sentence or two over its list. On a phone (0.39.0b7) it is one line, and a tap has the
// rest: it stood between the person and the list each time. `full`: with nothing in the list yet it is the view, and shown.
// (Made for a phone and then widened, it is shown: lib/styles.js.) A dialog's own lead says what it is about to change, and
// is never folded.
export function lead(html, { phone = false, full = false, cls = 'dlead', id = '' } = {}) {
  const p = `<p class="${cls}"${id ? ` id="${id}"` : ''}>${html}</p>`;
  return phone && !full ? `<details class="fblead"><summary>${p}<ha-icon icon="mdi:chevron-down" aria-hidden="true"></ha-icon></summary></details>` : p;
}
// (a page drawn whole each time rather than changed in place: its lead, opened, stays open)
export function leadKept(root, html) { return root.querySelector('.fblead[open]') ? html.replace('<details class="fblead">', '<details class="fblead" open>') : html; }
// A page (0.37.0): a whole-home tool in the board's main area, where a wide dialog was. Its title is in the board's
// bar; here are its lead line, the ? to its help page, the body (the same rules as a dialog's: sections, rows, fields)
// and, when it has a main action, a foot that stays in sight. `cls` keeps the tool's own class, so what looked for
// it in a dialog finds it in the page.
// A view under a page's first (a label under Labels) names itself in `title` (HTML) and has the way up in `back` (a button).
export function page({ cls = '', title, back = '', lead: words, phone = false, body = '', foot = '', help } = {}) {
  return `<div class="fbpage${cls ? ' ' + cls : ''}"${words ? ' aria-describedby="fbpglead"' : ''}>`
    + `<header class="phd"><div class="phl">${back}${title ? `<h2 class="pgh">${title}</h2>` : ''}${words ? lead(words, { phone, id: 'fbpglead' }) : ''}</div>${help ? helpBtn(help, T('help_this_page')) : ''}</header>`
    + `<div class="dbd">${body}</div>${foot}</div>`;
}

// The dialog's start, up to its body (which the caller closes with </div>, then the footer and </div>): for a
// dialog put together piece by piece. dialog() is this, the body, the footer.
export function dialogOpen({ cls = '', icon, title, lead, wide = false, help } = {}) {
  return `<div class="dlg fbdlg${wide ? ' wide' : ''}${cls ? ' ' + cls : ''}" role="dialog" aria-modal="true" aria-labelledby="fbdlgtitle"${lead ? ' aria-describedby="fbdlglead"' : ''}>`
    + `<header class="dhd">${icon ? `<ha-icon class="dico" icon="${esc(icon)}"></ha-icon>` : ''}<div class="dtt"><h3 id="fbdlgtitle">${title}</h3>`
    + `${lead ? `<p class="dlead" id="fbdlglead">${lead}</p>` : ''}</div>${help ? helpBtn(help, T('help_this_dialog')) : ''}${btn({ kind: 'icon', act: 'modal-cancel', icon: 'mdi:close', label: T('close'), cls: 'dx' })}</header>`
    + '<div class="dbd">';
}

// A dialog's footer: at most two secondary actions on the left (text buttons), then Cancel (or Close when nothing is
// pending: cancel 'close'; none: false) and at most one primary on the right. A primary that's off says why (`reason`).
// (0.39.2) beside: another way on, next to the one that is filled
export function dialogFoot({ left = [], cancel = 'cancel', primary, beside, reason } = {}) {
  if (left.length > 2) against('dialogFoot: two actions on the left at most');
  const why = reason ? `<span class="dreason" id="fbdlgwhy">${reason}</span>` : '';
  const p = primary ? btn(Object.assign({ kind: 'primary' }, primary, reason ? { describedby: 'fbdlgwhy' } : {})) : '';
  const c = cancel ? btn({ kind: primary ? 'text' : 'secondary', act: 'modal-cancel', text: cancel === 'close' ? T('close') : T('cancel') }) : '';
  return `<footer class="dft">${left.length ? `<div class="dftl">${left.join('')}</div>` : ''}<div class="dftr">${why}${c}${beside ? btn(beside) : ''}${p}</div></footer>`;
}

// Choosing one of 2–4 settings: a segmented control (joined buttons in one pill; role radiogroup). options:
// [[value, text, tooltip?]]. Each button carries data-act and data-v; arrow keys move between them (board-core).
export function seg({ act, value, options, label, data, cls = '' }) {
  return `<div class="fbseg${cls ? ' ' + cls : ''}" role="radiogroup" aria-label="${esc(label)}">`
    + options.map(([v, text, tip]) => `<button type="button" role="radio" aria-checked="${v === value}" class="${v === value ? 'on' : ''}" data-act="${esc(act)}" data-v="${esc(v)}"${dataAttrs(data)}${tip ? ` title="${esc(tip)}"` : ''}>${text}</button>`).join('')
    + '</div>';
}

// Switching between views of one thing: tabs (underlined; role tablist). items: [[key, text, count?]].
export function tabs({ act, value, items, label, cls = '' }) {
  return `<div class="fbtabs${cls ? ' ' + cls : ''}" role="tablist" aria-label="${esc(label)}">`
    + items.map(([k, text, n]) => `<button type="button" role="tab" aria-selected="${k === value}" class="${k === value ? 'on' : ''}" data-act="${esc(act)}" data-v="${esc(k)}">${text}${n != null ? `<span class="fbn">${esc(n)}</span>` : ''}</button>`).join('')
    + '</div>';
}

// A field: its label above, the control (HTML: an input, a select, Home Assistant's ha-selector), a hint under it.
export function field({ label, control, hint, cls = '' }) {
  return `<label class="fbfld${cls ? ' ' + cls : ''}"><span class="fbl">${label}</span>${control}${hint ? `<span class="fbh">${hint}</span>` : ''}</label>`;
}

// A row in a list: something leading (a checkbox or an icon), a title and a line under it, trailing meta (a count, a
// tag) and at most two actions. `key` keeps the row matched by what it is when the list is drawn again (morph).
// `more` is its ⋯ button, for the rest of its actions in a menu.
// A row to pick (`act`): the whole row is a button, `pressed` when it's the one picked (no actions inside it then).
// A row with a checkbox leading (`label: true`) is its label, so a click anywhere on it ticks it.
export function row({ key, lead = '', title, sub, meta = '', actions = [], more = '', cls = '', act, data, pressed, label = false }) {
  if (actions.length > 2) against('row: two actions at most (the rest go in a menu)');
  if (act && (actions.length || more)) against('row: a row to pick has no actions inside it');
  const tag = act ? 'button' : label ? 'label' : 'div';
  return `<${tag}${act ? ' type="button"' : ''} class="fbrow${act ? ' fbpick' : ''}${pressed ? ' on' : ''}${cls ? ' ' + cls : ''}"${key != null ? ` data-key="${esc(key)}"` : ''}`
    + (act ? ` data-act="${esc(act)}" aria-pressed="${!!pressed}"` : '') + dataAttrs(data) + '>'
    + `${lead ? `<span class="fbrl">${lead}</span>` : ''}<span class="fbrm"><span class="fbrt">${title}</span>${sub ? `<span class="fbrs">${sub}</span>` : ''}</span>`
    + `${meta ? `<span class="fbrx">${meta}</span>` : ''}${actions.length || more ? `<span class="fbra">${actions.join('')}${more}</span>` : ''}</${tag}>`;
}

// A switch, for something on or off at once (0.24.0: a step of an automation switched off in the Tune panel): a button
// with role switch, its state in aria-checked, its name spoken and shown as its tooltip.
export function toggle({ on, act, label, data, disabled = false, cls = '' }) {
  if (!label) against('toggle: a switch needs a name');
  return `<button type="button" role="switch" class="fbsw${cls ? ' ' + cls : ''}" aria-checked="${!!on}" aria-label="${esc(label)}" title="${esc(label)}"`
    + (act ? ` data-act="${esc(act)}"` : '') + dataAttrs(data) + (disabled ? ' disabled' : '') + '><span class="fbswk"></span></button>';
}

// What came of something (0.39.0b10): one sign for each outcome wherever one is shown (Home, Checks, Compare, Home health), a shape as
// well as a color, so it is told without the color too. broken: something is wrong; bad: it was run, and failed; unsure: it can't be
// told; look: worth a look; ok: run, and as it should be; was: wrong before this too; idle: it didn't come up; none: not run
export const SIGNS = { broken: 'mdi:alert-circle', was: 'mdi:alert-circle-outline', bad: 'mdi:close-circle', unsure: 'mdi:help-circle-outline', look: 'mdi:alert-outline', ok: 'mdi:check-circle', idle: 'mdi:minus-circle-outline', differs: 'mdi:swap-horizontal', none: 'mdi:circle-outline' };
export const sign = (how) => `<ha-icon class="sg sg-${esc(how)}" icon="${SIGNS[how]}" aria-hidden="true"></ha-icon>`;

// Something being worked on (0.39.3): it moves for as long as it takes, and says for how long already, so that a long wait never looks like one that
// stopped. since: when it began (ms). Whoever draws it by _put has its seconds kept up (board-core.js)
export const workedFor = (since, now = Date.now()) => { const s = Math.max(0, Math.round((now - since) / 1000)); return s < 2 ? '' : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
export const working = (say, since = 0) => `<span class="fbwk"><span class="fbspin" aria-hidden="true"></span>${say ? `<span>${say}</span>` : ''}${since ? `<span class="fbwks" data-since="${since}" aria-hidden="true">${workedFor(since)}</span>` : ''}</span>`;

// A result, as a line of a flat list (no box of its own: a line between them, and a tint on one that failed): its sign, what it is
// (`title`), what is said of it (`say`), what that rests on (`body`: evid() lines) and what can be done (`actions`, see acts; `apart`: what
// sets it aside), its menu (`more`). With `act` its title opens and closes it: `open` false leaves the body and the buttons out. `go`: it leads there instead,
// the whole line of it.
export function result({ key, how = 'none', title, say = '', body = '', actions = [], apart = [], more = '', act, data, open = true, go = false, cls = '' }) {
  if (go) { open = false; more = '<ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>'; }
  return `<div class="rsr rs-${esc(how)}${open ? ' open' : ''}${cls ? ' ' + cls : ''}"${key != null ? ` data-key="${esc(key)}"` : ''}>${sign(how)}<div class="rsm">`
    + (act ? `<button type="button" class="rst" data-act="${esc(act)}"${dataAttrs(data)}${go ? '' : ` aria-expanded="${!!open}"`}>${title}</button>` : `<span class="rst">${title}</span>`)
    + `${say ? `<div class="rss">${say}</div>` : ''}${open ? body + acts(actions, apart) : ''}</div>${more ? `<span class="rsx">${more}</span>` : ''}</div>`;
}
// what something rests on: where it was read, how far back, what it didn't look at. tone: amber for what weakens it
export function evid(text, { icon, tone = '', cls = '' } = {}) { return `<p class="evid${tone ? ' t-' + tone : ''}${cls ? ' ' + cls : ''}">${icon ? `<ha-icon icon="${esc(icon)}" aria-hidden="true"></ha-icon>` : ''}<span>${text}</span></p>`; }
// the buttons under a result, the next step first (the one filled or outlined, the rest text). apart: those that set it aside
// (Dismiss, That's intended), at the other end of the line from the ones that look into it
export function acts(list, apart) {
  const l = (list || []).filter(Boolean).join(''), a = (apart || []).filter(Boolean).join('');
  return l || a ? `<div class="racts">${l}${a ? `<span class="rap">${a}</span>` : ''}</div>` : '';
}

// A tag: a few words on a status tint, sentence case. tone: neutral, red, amber, blue, green.
export function tag(text, tone = 'neutral') {
  return `<span class="fbtag fbtag-${esc(tone)}">${text}</span>`;
}

// Words or rows that open when asked for (0.38.0rc25): the title says what is in it. Drawn again, it stays as it was
// left (morph keeps a <details> open).
export function fold({ title, body, key, cls = '', open = false }) {
  return `<details class="fbfold${cls ? ' ' + cls : ''}"${key != null ? ` data-key="${esc(key)}"` : ''}${open ? ' open' : ''}><summary>${title}</summary>${body}</details>`;
}

// A section in a dialog or drawer: its title (sentence case) and what's in it.
export function section({ title, body, key }) {
  return `<section class="fbsec"${key != null ? ` data-key="${esc(key)}"` : ''}><h4>${title}</h4>${body}</section>`;
}
