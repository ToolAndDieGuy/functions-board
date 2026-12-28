// The dialog checker (docs/design.md, 0.21.0): what every dialog on the shared pattern (lib/kit.js) must be.
// checkDialog(page) looks at the open dialog and returns what's wrong with it, [] when nothing is:
//  - a ✕ at the top, named, that closes it (data-act="modal-cancel")
//  - a title the dialog is named by, and its lead line read as its description when it has one
//  - on a phone, that line under the title with the dialog's whole width (0.39.0b11)
//  - at most one primary button; a primary that's off says why beside it
//  - the footer's buttons on one row (call it at 412 px too: a phone)
//  - no text faded with opacity
const { board } = require('../e2e/lib');

async function checkDialog(page) {
  return board(page).evaluate((b) => {
    const bad = [], d = b._$.modal.querySelector('.dlg');
    if (!d || b._$.modal.hidden) return ['no dialog open'];
    if (!d.classList.contains('fbdlg')) bad.push('not on the shared dialog (lib/kit.js dialog())');
    const x = d.querySelector(':scope > .dhd [data-act="modal-cancel"]');
    if (!x || !x.getAttribute('aria-label')) bad.push('no named ✕ in the header');
    const t = d.querySelector('#' + (d.getAttribute('aria-labelledby') || 'none'));
    if (!t || !t.textContent.trim()) bad.push('not named by its title');
    const lead = d.querySelector('.dlead');
    if (lead && d.getAttribute('aria-describedby') !== lead.id) bad.push('its lead line isn\'t its description');
    if (lead && b._$.board.classList.contains('compact')) {
      const head = d.querySelector('.dhd'), cs = getComputedStyle(head), room = head.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), l = lead.getBoundingClientRect();
      if (l.width < room - 2 || l.top < t.getBoundingClientRect().bottom - 1) bad.push(`its lead line has ${Math.round(l.width)} of ${Math.round(room)} px on a phone`);
    }
    const prim = [...d.querySelectorAll('.fbb-primary, button.primary')];
    if (prim.length > 1) bad.push(`${prim.length} primary buttons`);
    prim.filter((p) => p.disabled).forEach((p) => {
      const why = p.getAttribute('aria-describedby') && d.querySelector('#' + p.getAttribute('aria-describedby'));
      if (!why || !why.textContent.trim()) bad.push('a primary that\'s off doesn\'t say why');
    });
    const foot = [...d.querySelectorAll('.dft button')].filter((x) => x.offsetParent !== null);
    const tops = new Set(foot.map((x) => Math.round(x.getBoundingClientRect().top / 8)));
    if (tops.size > 1) bad.push(`the footer's buttons are on ${tops.size} rows`);
    if (!d.querySelector('.dft')) bad.push('no footer');
    const walk = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      // a disabled select's options are faded by the browser itself (its own style sheet), not by the board
      if (!n.textContent.trim() || (n.parentElement && n.parentElement.closest('select:disabled'))) continue;
      for (let e = n.parentElement; e && e !== d.parentElement; e = e.parentElement) {
        if (+getComputedStyle(e).opacity < 1) { bad.push(`text faded with opacity: "${n.textContent.trim().slice(0, 40)}"`); break; }
      }
    }
    return [...new Set(bad)];
  });
}

module.exports = { checkDialog };
