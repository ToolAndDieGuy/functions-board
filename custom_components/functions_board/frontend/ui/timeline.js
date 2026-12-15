import { esc } from '../lib/index.js';

/* The timeline's rows.

       part: timeline: how a row of any timeline is drawn (0.37.0, the rebuild's third phase): the stored runs first,
       then the debugger's rows, the sandbox's log and a Why? chain as they move onto it. The model is lib/timeline.js;
       each list writes its own words and hands them over. It owns no state. */
const TONE = { err: 'red', warn: 'amber', run: 'blue', muted: 'muted' };
export const timelinePart = {
    // r: a timeline row (lib/timeline.js). o: { time, icon, main, sub, on, cls, attrs } - the words and the time as the
    // list writes them, whether it's the one picked, and what the list needs on the button (its action, its ids)
    _tlRowHtml(r, o) {
      return `<button class="dbrow k-${esc(r.kind)}${TONE[r.tone] ? ' ' + TONE[r.tone] : ''}${o.cls ? ' ' + o.cls : ''}${o.on ? ' on' : ''}"${o.attrs || ''}>`
        + `<span class="rt">${esc(o.time)}</span><ha-icon icon="${esc(o.icon)}"></ha-icon><span class="dm"><b>${esc(o.main)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</span></button>`;
    },
};
