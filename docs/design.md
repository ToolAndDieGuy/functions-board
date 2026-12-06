# Design language

How the board looks and reads. Every screen follows it; a change to the interface is checked against it before it's
merged. It was set in 0.21.0 after an audit of every view, and the views move onto it one at a time (the order is at
the end).

**The one rule above the rest: the board looks like part of Home Assistant.** It takes Home Assistant's theme
variables and matches its sizes and shapes. It uses Home Assistant's own elements only where they're stable public
building blocks (`ha-icon`, and `ha-selector` for picking entities, devices, areas and labels). Home Assistant's
internal buttons and fields change between releases, so the board keeps its own and makes them look like Home
Assistant's.

## The scale

CSS variables on `:host` in `lib/styles.js`. Styles use these, not numbers of their own.

| Token | Values |
|---|---|
| Type | `--fb-t-xs` 11 px (tags, badges, the phone toolbar's words) · `--fb-t-sm` 12 px (secondary text, hints) · `--fb-t-md` 13 px (body, controls) · `--fb-t-lg` 15 px (section titles) · `--fb-t-xl` 18 px (dialog titles). Code uses the same sizes in the theme's code font. |
| Weight | 400, and `--fb-w-strong` (500) for titles, labels and buttons. No 600 or 700. |
| Line height | `--fb-lh` 1.45 for text; 1.2 for one-line controls |
| Space | `--fb-s1` 4 · `--fb-s2` 8 · `--fb-s3` 12 · `--fb-s4` 16 · `--fb-s5` 24 px: Home Assistant's own `--ha-space-*` where its theme has them |
| Corners | `--fb-r1` 8 px (fields) · `--fb-r2` 12 px (cards, rows) · `--fb-r3` 24 px (dialogs, as Home Assistant's) · `--fb-r-pill` (buttons, segmented controls, tags): Home Assistant's `--ha-border-radius-*` where its theme has them |
| Control height | `--fb-h-dense` 32 px (in drawers and toolbars) · `--fb-h-form` 40 px (in dialogs and forms), as Home Assistant's buttons |
| Shadow | `--fb-e1` (menus, toasts) · `--fb-e2` (dialogs, drawers) |
| Color | Home Assistant's theme variables, plus `--fb-red`, `--fb-amber`, `--fb-blue`, `--fb-green` and the `-ink` variants for text. No other hex values. White text (`--fb-on-fill`) sits on a fill darkened with `color-mix(… 70%, var(--fb-shade))`. |

The board's own drawing (boxes, arrows, ports, hops) keeps its geometry: those numbers are rules the layout tests
hold, not style.

## Components

One of each, used everywhere. They're made by `lib/kit.js` (`btn`, `dialog`, `dialogFoot`, `seg`, `tabs`, `field`,
`row`, `tag`, `section`) and styled in the "components" block of `lib/styles.js`; a new view uses them rather than
markup of its own.

1. **Dialog.** Header: an optional icon, the title (`--fb-t-xl`, 500), one lead line (`--fb-t-sm`, secondary color)
   and a ✕ at the top right, always. Body: sections, each with a sentence-case title (`--fb-t-lg`, 500). Footer: on
   the left, at most two secondary *text* buttons (Explain, Try in sandbox); on the right, Cancel (or Close when
   nothing is pending) and at most **one** primary. On a phone the footer is one row that stays in sight; more
   actions go into a ⋯ menu.
2. **Drawer.** As it is: the title "What · Function", icon actions and a ✕, then the same body rules as a dialog.
3. **Buttons.** Pills, as Home Assistant's. Primary (filled), secondary (outlined), text (Cancel beside a primary),
   danger (outlined red; filled only on the confirm step, which a "Delete …?" dialog is) and icon buttons (always
   with a tooltip and a name for screen readers). One height per place. A disabled button
   is really disabled, with a one-line reason beside it ("Pick both to see what changes"); its text isn't faded
   with opacity.
4. **Segmented control**, for choosing one of 2–4 settings: joined buttons in one pill, the chosen one filled with
   the primary tint, `role="radiogroup"`; the arrow keys move along it. Entity/Device, This function/Whole home,
   Guided/Custom, 30/90 days.
5. **Tabs**, for switching between views of one thing: underlined, `role="tablist"`, a count in the tab's label
   where it helps. Import, the sandbox's lower panel, Debug's All/Changes/Runs.
6. **Filter chips**, only for filters that add up: Import's kinds.
7. **Field.** Label above, `--fb-h-form` tall, the theme's field colors. A native `<select>` for short fixed
   choices. **Every entity, device, area or label pick is Home Assistant's own picker (`ha-selector`)**, in every
   view. Placeholders show a real example, without "e.g.".
8. **Row.** A leading checkbox or icon; a title (13, 500) and a line under it (12, secondary); trailing meta (a count,
   a tag). At most two actions in sight, the rest in a ⋯ menu. Outlined, `--fb-r2` corners, `--fb-s2`/`--fb-s3`
   padding.
   Problems, Import picks, Replace items and its broken list, versions, timeline entries.
9. **Tag.** `--fb-t-xs` in the status color's ink on a light tint of it (10%, so the text keeps 4.5:1), sentence
   case: "Missing", not "MISSING".
10. **Empty state.** One sentence in the section's own place saying what will appear and how.
11. **Toolbar.** Every button keeps its word beside its icon: people learn the board by the words. When the board is
    short of room the mode chip and the separators go first, then Undo and Redo shorten to their icons (the pair
    everyone knows). On a phone the toolbar is a bar along the bottom with each word under its icon, as in a tab
    bar, and everything fits without scrolling; a button asking "are you sure?" covers the bar with its question.
12. **Toast, menu.** As they are, on the scale.

## Words

- **American English** everywhere, as Home Assistant's interface is: Organize, color, canceled, labeled,
  anonymized. That holds for the docs and the files the board names, too. Code identifiers and stored values written
  before 0.21.0 keep their spelling (the `organise` mode, `anonymise` in messages): renaming them would break
  stored data and older boards.
- **Plain English**, through `T()`. Counts through `P()`, never "(s)".
- **Sentence case everywhere**, section titles and tags included.
- **Buttons start with a verb**, 1–3 words: "Replace in 6 places", "Save helper", "Try in sandbox". An ellipsis
  only when the button opens something that asks more ("Replace…").
- **Every dialog's lead line says what it changes in the home**, or that it changes nothing.

## Accessibility

As in CLAUDE.md, and the a11y suite holds it: text in a status color uses its `-ink` variable; no text faded with
`opacity` (fade borders, icons and backgrounds instead); words only for screen readers in a `.srt` span; motion
through `lessMotion()` or the `prefers-reduced-motion` rule.

## Keeping to it

- **The scale's rule** (`tests/static.test.js`): the values written by hand in `lib/styles.js` (font sizes,
  weights, spaces, corners, shadows, colors outside the tokens) are counted against `tests/design-baseline.json`.
  The count may only go down: a new rule with numbers of its own fails, and a view moved onto the tokens lowers the
  baseline (the test prints the new numbers). When every view is on the scale the baseline is the board's geometry
  alone.
- **The component gallery** (`tests/board/gallery.test.js`): every component in every state drawn inside the board,
  looked at by axe in dark and light mode, with the arrow keys on a segmented control and tabs.
- **The dialog checker** (`tests/board/dialogcheck.js`): a dialog on the shared pattern has a named ✕, is named by
  its title and described by its lead line, has at most one primary (one that's off says why), its footer on one
  row at 412 px, and no text faded with opacity. Each dialog moved onto the pattern is added to the gallery suite's
  list, wide and on a phone; `lib/kit.js` has its own library suite (`tests/kit.test.js`).

## Moving the views onto it, in order

1. The scale and its rule, American English, the toolbar's words (0.21.0).
2. The shared components, the gallery and the dialog checker; the first dialogs moved onto them: new and edit
   function, delete a function or an item, Organize only, the version dialogs, the saved-check dialogs (0.21.0).
3. The views, worst first: Replace (0.21.0); Template Studio (0.21.0); Explain (0.21.0); Import (0.21.0); the Problems rows (0.21.0); the sandbox's controls (0.21.0);
   the notification builder and recipes (their frames: 0.21.0; Home Assistant's picker next); About, Diagnostics, Keep check, version compare,
   test and monitor dialogs (0.21.0); the drawers (0.21.0).
4. Then nothing but the geometry is left in the baseline.

Each step is a pull request with before and after pictures from the test Home Assistant.
