// The component gallery (docs/design.md, 0.21.0): every component of lib/kit.js in every state, drawn inside the
// board (its styles and theme), looked at by axe in dark and light mode; and the dialogs moved onto the shared
// pattern, each opened and held to the dialog checker (tests/board/dialogcheck.js), on a wide screen and a phone.
const fs = require('fs');
const { test } = require('./fixtures');
const { board, fbq, until, suite, session, importAll, openFn } = require('./helpers');
const { checkDialog } = require('./dialogcheck');
const { check, done } = suite('board-gallery');

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js', { paths: [process.cwd(), __dirname] }), 'utf8');
const el = (page, fn, arg) => board(page).evaluate(fn, arg);

// draws the gallery over the board: every kind of button (and off), a segmented control, tabs, fields, rows, tags,
// a section and a dialog with its footer
async function gallery(page) {
  await board(page).evaluate(async (b) => {
    const k = await import('/fb/lib/kit.js'), root = b.shadowRoot.querySelector('.board');
    const kinds = ['primary', 'secondary', 'text', 'danger'];
    const html = `<div class="fbgal" style="position:absolute;inset:0;z-index:50;overflow:auto;padding:24px;background:var(--primary-background-color);display:flex;flex-direction:column;gap:16px">`
      + `<div>${kinds.map((kd) => k.btn({ kind: kd, text: kd[0].toUpperCase() + kd.slice(1), act: 'g-' + kd })).join(' ')} ${k.btn({ kind: 'danger', confirm: true, text: 'Delete', act: 'g-conf' })} ${k.btn({ kind: 'icon', icon: 'mdi:close', label: 'Close', act: 'g-x' })}</div>`
      + `<div>${kinds.map((kd) => k.btn({ kind: kd, text: kd + ' off', act: 'g-off-' + kd, disabled: true })).join(' ')}</div>`
      + `<div>${k.btn({ kind: 'secondary', icon: 'mdi:magnify', text: 'With an icon', act: 'g-ico' })}</div>`
      + k.seg({ act: 'g-seg', value: 'b', label: 'Scope', options: [['a', 'This function'], ['b', 'Whole home'], ['c', 'Elsewhere', 'A tooltip']] })
      + k.tabs({ act: 'g-tab', value: 'one', label: 'Views', items: [['one', 'Changes', 3], ['two', 'Runs', 12], ['three', 'All']] })
      + k.field({ label: 'Name', control: '<input name="g1" placeholder="Garage door">', hint: 'What it\'s called in Home Assistant.' })
      + k.field({ label: 'Kind', control: '<select name="g2"><option>One</option><option>Two</option></select>' })
      + k.field({ label: 'Notes', control: '<textarea name="g3" rows="2"></textarea>' })
      + k.section({ title: 'A section', body: k.row({ key: 'r1', lead: '<input type="checkbox" aria-label="Pick">', title: 'automation.garage_left_open', sub: 'Garage left open', meta: k.tag('Missing', 'red'), actions: [k.btn({ kind: 'text', text: 'Show', act: 'g-show' })] })
        + k.row({ key: 'r2', lead: '<ha-icon icon="mdi:robot"></ha-icon>', title: 'A second row', sub: 'With a line under it', meta: k.tag('Automation') }) })
      + `<div>${['neutral', 'red', 'amber', 'blue', 'green'].map((t) => k.tag(t[0].toUpperCase() + t.slice(1), t)).join(' ')}</div>`
      + `<div>${k.toggle({ on: true, label: 'Switch this step off', act: 'g-sw1' })} ${k.toggle({ on: false, label: 'Switch this step on', act: 'g-sw2' })} ${k.toggle({ on: true, label: 'Can\'t be changed', disabled: true })}</div>`
      + `<div style="position:relative;height:420px">${k.dialog({ icon: 'mdi:flask-outline', title: 'A dialog', lead: 'What it changes in your home, or that it changes nothing.', body: '<p>Its body.</p>', foot: k.dialogFoot({ left: [k.btn({ kind: 'text', icon: 'mdi:content-copy', text: 'Copy', act: 'g-copy' })], primary: { act: 'g-go', text: 'Do it', disabled: true }, reason: 'Pick both to see what changes' }) }).replace('role="dialog" aria-modal="true" aria-labelledby="fbdlgtitle" aria-describedby="fbdlglead"', 'role="group" aria-label="A dialog"').replace('id="fbdlgtitle"', '').replace('id="fbdlglead"', '')}</div>`
      + '</div>';
    root.insertAdjacentHTML('beforeend', html);
  });
}

async function axe(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addScriptTag({ content: AXE }).catch(() => {});
  return board(page).evaluate(async (b) => {
    const res = await window.axe.run(b.shadowRoot.querySelector('.fbgal'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
    return res.violations.map((x) => `${x.id} (${x.nodes.length}): ${x.nodes.slice(0, 3).map((n) => n.target.join(' > ').slice(-60) + ' ' + ((n.any[0] || {}).message || '').slice(0, 100)).join(' | ')}`);
  });
}

test('the components, in dark and light mode', async ({ browser }) => {
  for (const light of [false, true]) {
    const { ctx, page } = await session(browser, 'owner', { light });
    await fbq(page, '.empty.wel').waitFor({ timeout: 15000 });
    const themed = await until(() => el(page, (b, l) => b._$.board.classList.contains('light') === l || null, light), 5000).catch(() => false);
    check(`gallery (${light ? 'light' : 'dark'}): the board is in ${light ? 'light' : 'dark'} mode`, !!themed, await el(page, (b) => b._$.board.className));
    await gallery(page);
    const v = await axe(page);
    check(`gallery (${light ? 'light' : 'dark'}): no WCAG 2.2 AA violations`, v.length === 0, v);
    const look = await el(page, (b) => {
      const g = b.shadowRoot.querySelector('.fbgal'), cs = (s) => getComputedStyle(g.querySelector(s));
      return {
        pill: cs('.fbb-primary').borderTopLeftRadius, h: g.querySelector('.fbb-primary').getBoundingClientRect().height,
        offText: cs('.fbb-primary[disabled] span').opacity, off: cs('.fbb-primary[disabled]').opacity,
        segOn: g.querySelector('.fbseg [aria-checked="true"]').textContent, tabOn: g.querySelector('.fbtabs [aria-selected="true"]').textContent,
      };
    });
    check(`gallery (${light ? 'light' : 'dark'}): buttons are pills 40 px tall, as Home Assistant's; one that's off isn't faded`, parseFloat(look.pill) >= 20 && Math.round(look.h) === 40 && look.off === '1' && look.offText === '1', look);
    check(`gallery (${light ? 'light' : 'dark'}): the chosen segment and tab are marked for screen readers`, look.segOn === 'Whole home' && /^Changes/.test(look.tabOn), look);
    if (!light) {
      // the arrow keys move along a segmented control and tabs, wrapping round
      await fbq(page, '.fbgal .fbseg [data-v="b"]').focus();
      await page.keyboard.press('ArrowRight');
      const s1 = await el(page, (b) => b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.v);
      await page.keyboard.press('ArrowRight');
      const s2 = await el(page, (b) => b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.v);
      await fbq(page, '.fbgal .fbtabs [data-v="one"]').focus();
      await page.keyboard.press('ArrowLeft');
      const t1 = await el(page, (b) => b.shadowRoot.activeElement && b.shadowRoot.activeElement.dataset.v);
      check('gallery: the arrow keys move along a segmented control and tabs', s1 === 'c' && s2 === 'a' && t1 === 'three', { s1, s2, t1 });
    }
    check(`gallery (${light ? 'light' : 'dark'}): no errors`, page.logs.length === 0, page.logs);
    await ctx.close();
  }
});

test('the dialogs on the shared pattern pass the dialog checker, wide and on a phone', async ({ browser, fake }) => {
  const { ctx, page } = await session(browser);
  await importAll(page);
  const lid = await openFn(page, /garage/i);
  await fake.notifyStore({ what: 'mode', mode: 'full', client: '' });
  await until(() => el(page, (b) => b._full() || null), 5000);
  // each opened as its button would, by the method the button calls
  const open = {
    'new function': ['_fnModal', null],
    'edit function': ['_fnModal', lid],
    'delete function': ['_deleteFnDialog', lid, false],
    'delete function and items': ['_deleteFnDialog', lid, true],
    'Organize only': ['_modeModal'],
    'save a version': ['_verNewDlg'],
    'move a piece out of YAML': ['_yamlMove', 'automation.garage_left_open', lid],
    'import a check': ['_checkImportDlg'],
    'Explain a template': ['_txOpen', {}],
    'Sandbox': ['_sbxIntro'],
    'a test button pressed': ['_confirmTest', { kind: 'state', target: 'cover.garage_door', state: 'open' }],
    'Recipes': ['_rcpGallery'],
    'New notification': ['_bldNew'],
    'Left open recipe': ['_arNew', 'auto_left_open'],
    'Motion light recipe': ['_arNew', 'auto_motion_light'],
    'About': ['_aboutModal'],
    'Diagnostics': ['_diagModal', null],
    'a result in part': ['_resultOpen', { title: 'Put back, in part', lead: 'From the snapshot of today.', help: 'snapshots#when-not-all-of-it-is-put-back', check: null, rows: [{ key: 'a', name: 'Garage: left open', state: 'not', why: 'Message malformed' }, { key: 'b', name: 'Garage: close at night', state: 'unknown', why: 'no answer came' }, { key: 'c', name: 'Close garage', state: 'done', why: '' }] }],
  };
  for (const w of [1400, 412]) {
    await page.setViewportSize({ width: w, height: w > 500 ? 860 : 844 });
    for (const [name, fn] of Object.entries(open)) {
      await el(page, (b) => b._closeModal());
      await el(page, async (b, [m, ...args]) => {
        b[m](...args);
      }, fn);
      await page.waitForTimeout(600);
      const bad = await checkDialog(page);
      check(`0.21.0 dialog checker (${w} px): ${name}`, bad.length === 0, bad);
    }
    // (0.37.3) Replace's Choose places, over its page: as a scan leaves the plan
    await el(page, (b) => b._closeModal());
    await el(page, (b) => {
      const hit = (p, kind) => ({ at: JSON.stringify(p), path: p, kind });
      b._rep = Object.assign(b._repState({}), { fromEnt: 'cover.garage_door', toEnt: 'cover.garage_door_new', plan: { items: [{ kind: 'automation', id: 'automation.garage_left_open', name: 'Garage left open',
        before: { triggers: [{ trigger: 'state', entity_id: 'cover.garage_door', to: 'open' }], actions: [{ action: 'notify.notify', data: { message: 'cover.garage_door is open' } }] },
        hits: [hit(['triggers', 0, 'entity_id'], 'entity'), hit(['actions', 0, 'data', 'message'], 'entity')], fns: [] }], manual: [], layouts: [], checks: [], labels: [], outside: [], maps: { em: {}, dm: {}, opts: {} }, only: new Map() } });
      b._repPlacesOpen();
    });
    await page.waitForTimeout(600);
    const badPl = await checkDialog(page);
    check(`0.37.3 dialog checker (${w} px): Choose places`, badPl.length === 0, badPl);
    await el(page, (b) => { b._closeModal(); b._rep = null; });
    // the ✕ closes it
    await el(page, (b) => b._closeModal());
    await el(page, (b) => b._verNewDlg());
    await fbq(page, '.modal .dhd [data-act="modal-cancel"]').click();
    check(`0.21.0 dialog (${w} px): the ✕ closes it`, await el(page, (b) => b._$.modal.hidden));
  }
  check('0.21.0 dialog checker: no errors', page.logs.length === 0, page.logs);
  await ctx.close();
});

test.afterAll(() => done());
