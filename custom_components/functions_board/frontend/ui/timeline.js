import { btn, esc, T } from '../lib/index.js';

/* The timeline's rows.

       part: timeline: how a row of any timeline is drawn (0.37.0, the rebuild's third phase): the stored runs first,
       then the debugger's rows, the sandbox's log and a Why? chain as they move onto it. The model is lib/timeline.js;
       each list writes its own words and hands them over. The step bar over a list (the sandbox's, on every timeline)
       is here too: first, back, forward, last and where you are; each list says what a step is. It owns no state. */
const TONE = { err: 'red', warn: 'amber', run: 'blue', muted: 'muted' };
export const timelinePart = {
    // r: a timeline row (lib/timeline.js). o: { time, icon, main, sub, on, cls, attrs } - the words and the time as the
    // list writes them, whether it's the one picked, and what the list needs on the button (its action, its ids).
    // A list with more to say: lead (markup before the time: a step's number), extra (markup under the words: a
    // caveat, a button of the row's own), plain (a row that isn't pressed: a div, so it can hold a button).
    _tlRowHtml(r, o) {
      const tag = o.plain ? 'div' : 'button';
      return `<${tag} class="dbrow k-${esc(r.kind)}${TONE[r.tone] ? ' ' + TONE[r.tone] : ''}${o.cls ? ' ' + o.cls : ''}${o.on ? ' on' : ''}"${o.attrs || ''}>`
        + `<span class="rt">${o.lead || ''}${esc(o.time)}</span><ha-icon icon="${esc(o.icon)}"></ha-icon><span class="dm"><b>${esc(o.main)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}${o.extra || ''}</span></${tag}>`;
    },
    // which: whose list it steps (_tlGo hands the step to it). at: { n, of } as tlStep gives it, in time order: back is
    // towards what came first. A button at its end is off. what: the step picked in words, spoken with its number.
    _tlBarHtml(which, at, what) {
      // (0.39.0b8) one step is nothing to step through: four buttons, all off, said nothing
      if (at.of <= 1) return '';
      const data = { tl: which }, lo = at.n <= 1, hi = at.n >= at.of;
      return `<div class="tlbar" role="group" aria-label="${esc(T('tl_steps'))}" data-key="tlbar">`
        + btn({ kind: 'icon', act: 'tl-first', icon: 'mdi:page-first', label: T('tl_first'), disabled: lo, data })
        + btn({ kind: 'icon', act: 'tl-back', icon: 'mdi:chevron-left', label: T('tl_back'), disabled: lo, data })
        + `<span class="tlpos" role="status">${esc(T('tl_n', { n: at.n, total: at.of }))}${what ? `<span class="srt">: ${esc(what)}</span>` : ''}</span>`
        + btn({ kind: 'icon', act: 'tl-fwd', icon: 'mdi:chevron-right', label: T('tl_fwd'), disabled: hi, data })
        + btn({ kind: 'icon', act: 'tl-last', icon: 'mdi:page-last', label: T('tl_last'), disabled: hi, data }) + '</div>';
    },
    // a step asked of the bar: dir is first | back | forward | last. The focus stays on the bar: when the button
    // pressed is off now (an end was reached), it goes to the one that leads away from that end.
    _tlGo(which, dir) {
      if (which === 'cause') this._causeGo(dir);
      else if (which === 'flow') this._flowStep(dir);
      else if (which === 'dbg') this._dbgStep(dir);
      const own = this.shadowRoot.querySelector(`.tlbar [data-tl="${which}"]`), bar = own && own.closest('.tlbar');
      if (!bar) return;
      const act = { first: 'tl-first', back: 'tl-back', forward: 'tl-fwd', last: 'tl-last' }, away = { first: 'forward', back: 'forward', forward: 'back', last: 'back' };
      const b = bar.querySelector(`[data-act="${act[dir]}"]`), to = b && b.disabled ? bar.querySelector(`[data-act="${act[away[dir]]}"]`) : b;
      if (to && !to.disabled) to.focus();
    },
};
