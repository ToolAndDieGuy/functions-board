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
| Type | `--fb-t-xs` 11 px (tags, badges, the phone toolbar's words) · `--fb-t-sm` 12 px (secondary text, hints) · `--fb-t-md` 13 px (body, controls) · `--fb-t-lg` 15 px (section titles) · `--fb-t-xl` 18 px (dialog titles) · `--fb-t-2xl` 24 px (a page's title and a count on Home). Code uses the same sizes in the theme's code font. A cause, a limit, a time or what follows from something is body text (13 px or more); 11 and 12 px are for tags and details. Times under each other are in figures of one width (0.39.0b10). |
| Weight | 400; `--fb-w-strong` (500) for labels and buttons; `--fb-w-bold` (600, Home Assistant's bold where its theme has one) for the name of a thing and the title of a section (0.39.0b6: with one weight for everything, a heading read like a row). No 700. |
| Line height | `--fb-lh` 1.45 for text; 1.2 for one-line controls |
| Space | `--fb-s1` 4 · `--fb-s2` 8 · `--fb-s3` 12 · `--fb-s4` 16 · `--fb-s5` 24 px: Home Assistant's own `--ha-space-*` where its theme has them. **Four uses** (0.39.0b10), so space says what belongs together: 4 inside one thing (an icon and its word), 8 between things of one group (a row's buttons, a title and its line), 16 between groups, 24 between the parts of a page. |
| Corners | `--fb-r0` 4 px (small marks) · `--fb-r1` 8 px (fields) · `--fb-r2` 12 px (cards, rows) · `--fb-r3` 24 px (dialogs, as Home Assistant's) · `--fb-r-pill` (buttons, segmented controls, tags): Home Assistant's `--ha-border-radius-*` where its theme has them |
| Control height | `--fb-h-dense` 32 px (in drawers and toolbars) · `--fb-h-form` 40 px (in dialogs and forms), as Home Assistant's buttons · `--fb-h-touch` 44 px (what a thumb presses in a phone's lists: a card's line, its ⋮) |
| Shadow | `--fb-e1` (menus, toasts) · `--fb-e2` (dialogs, drawers) |
| Surface (0.39.0b6) | `--fb-paper` (a page, the list, the canvas) · `--fb-rail` (what stands beside it: the column, a panel's head, a card's foot) · `--fb-line` (a line between them) · `--fb-tint` (what is chosen or pointed at) · `--fb-chip` (the square an icon sits in, a wash of the icon's own color). All mixed from the theme's own colors, never a palette of the board's. |
| Marker (0.39.0b6) | A section's heading has a bar of its kind's color at its start, the same in the list and in Edit: what starts it (primary), what decides (amber), what it does (blue), what stands between or apart (secondary text). The color is never the only sign: the heading says it. |
| Color | Home Assistant's theme variables, plus `--fb-red`, `--fb-amber`, `--fb-blue`, `--fb-green` and the `-ink` variants for text. No other hex values. White text (`--fb-on-fill`) sits on a fill darkened with `color-mix(… 70%, var(--fb-shade))`; a dimmed backdrop is `--fb-scrim`. |

The board's own drawing (boxes, arrows, ports, hops) keeps its geometry: those numbers are rules the layout tests
hold, not style.

## Components

One of each, used everywhere. They're made by `lib/kit.js` (`btn`, `dialog`, `dialogFoot`, `seg`, `tabs`, `field`,
`row`, `tag`, `section`, `toggle`, and since 0.39.0b10 `result`, `evid`, `acts` and `sign`) and styled in the "components" block of `lib/styles.js`; a new view uses them rather than
markup of its own.

1. **Dialog.** Header: an optional icon, the title (`--fb-t-xl`, 500), one lead line (`--fb-t-sm`, secondary color; on
   a phone under the title, the dialog's whole width)
   and a ✕ at the top right, always. Body: sections, each with a sentence-case title (`--fb-t-lg`, 500). Footer: on
   the left, at most two secondary *text* buttons (Explain, Try in sandbox); on the right, Cancel (or Close when
   nothing is pending) and at most **one** primary, with at most one outlined button beside it for another way on (Template Studio's **See what changes** by **Save**). On a phone the footer is one row that stays in sight; more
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
   where it helps. Import, the sandbox's lower panel, History's All/Changes/Runs.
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
10. **Empty state.** One sentence in the section's own place saying what will appear and how. **An answer that can be
    "none" has three wordings** (0.39.0b8), and picks by how much was looked at: *there is nothing to look at* (no saved
    checks, nothing recorded, no logbook entry), *looked, and found none* (with how much was looked at), *couldn't look*
    (with what was missing). `looked({ of, found, failed })` (`lib/looked.js`) says which. How much was looked at is part of
    the answer, counted where the looking was done and handed on with it; a screen never works it out again from
    something else it has. "Exactly the same", "no run of it" and "nothing here tests it" are claims, and each was said
    once of something nobody had looked at.
11. **Toolbar.** Every button keeps its word beside its icon: people learn the board by the words. When the board is
    short of room the separators go first, then Undo and Redo shorten to their icons (the pair
    everyone knows). On a phone the toolbar is a bar along the bottom with each word under its icon, as in a tab
    bar, and everything fits without scrolling; Undo and Redo move up beside the function's name (0.24.0, as in a
    phone's editors: the same two buttons, `_placeUndo`), so the bar keeps room for the rest. A button asking "are
    you sure?" doesn't move: its question lies over the buttons beside it, ending where the button ends, so the answer is
    under the pointer (0.39.0b8); on a phone it covers the bar.
12. **Toast, menu.** As they are, on the scale.
13. **Switch** (0.24.0), for something on or off at once (a step in Edit had one until 0.37.0 moved it into the step's
    menu; no view uses one now, and the gallery keeps it): a button with `role="switch"` and
    `aria-checked`, always named (spoken and as its tooltip), filled with the primary color when on. In a menu, an
    on/off item is a `menuitemcheckbox` with a check (Layout → Show).

14. **Result** (0.39.0b10): what came of something, wherever it is said (Home health, Problems, Checks, Compare, Explore). A line of
    a flat list, never a box of its own: a line between two, and a tint on one that failed. In this order: its **sign**, what it
    is, what is said of it, what that rests on, its buttons. One that failed is open; one that passed is a line until it is
    pressed. One that only leads somewhere is pressed as a whole, with a › at its end.
    - **Sign**: a shape for each outcome, so it is told without its color, and never the only sign (the words say it): wrong,
      failed, can't tell, worth a look, passed, wrong before this too, didn't come up, not run.
    - **Evidence** (`evid`): one line, secondary text, of what the answer rests on: where it was read, how far back, what was not
      looked at. Amber only where that weakens it.
    - **Its buttons** (`acts`): the next step first, the one filled or outlined, the rest text. What **sets it aside** (Dismiss,
      That's intended) stands apart at the other end, never beside what looks into it.

## Where things live (0.24.0)

The board has grown capable; the hard part now is keeping it calm. Every action has one obvious home, chosen by what it
acts on and how often it's used.

- **The whole home** (the left column's pages, 0.37.0: Home, Home health, Labels, Snapshots, Replace, Template Studio;
  Help and diagnostics at its foot; Sort into functions from Home). Things that aren't about one function. What's wrong splits the same way: **Problems** is the
  open function's (its header chip, its drawer), **Home health** is the whole home's (a page in sections, read once
  when it opens); Problems links to Home health. A button in the column is marked (a dot, with its reason spoken and in its
  tooltip) only when something there wants doing now: Home health's when Home Assistant has changed version since
  every function was last checked.
- **Menus from a dialog** (a row's ⋮) open above the dialog (`.menu.overmodal`).
- **Impact Preview** (0.27.0): before something is deleted or changed, what it reaches, from the uses engine, in the
  place the decision is made (the delete dialog, Edit's Review), grouped by function, as an amber note
  (`_impactHtml`). It names what will be affected and never says something is safe.
- **Compare** (after 0.38.2): a view of Edit, not a tool beside it. Its button is beside Save, there only once something is
  changed, and Save never moves out of reach for it. The answer comes first and says what, when and in which check; words
  before the bars, which only show what the words say. (0.39.0b10) Then the moments, each with a way to see it: the first
  difference, and where a rule is broken from. On a phone it has the whole height by itself. The values changed are on it with their own controls, and an answer
  that isn't for what they are now is taken away at once, never left standing. Its colors are the outcomes': red newly broken,
  amber can't tell, green passes or fixed, gray already broken (not this change's doing). What is saved from it (the function's rules) is said
  in it, with what isn't saved yet, and not in a message over it.
- **Why?** (0.26.0) is the first item of a box's More (understand): "Why is it {state}?", or "What started it?" on an
  automation or script. It's a drawer (mode `cause`), as Where used is: a question about one box, answered beside it.
- **The function** (the toolbar): Add, Undo and Redo, Layout (what goes where, and **Show**: what the board shows),
  the lenses (Now, History, Sandbox, Versions: what the board shows of the function, one at a time), Edit (the
  function's pinned values), Pause. The toolbar keeps its words.
- **One box** (the panel, when it's selected; 0.37.0): nothing floats over the board. Selecting a box opens the panel
  beside the board on it (a sheet on a phone). At its top, the box's actions: **Edit** (Home Assistant's own editor or
  settings) first, then at most two more (**Test**, and **Turn off** apart at the end, as it changes the home now), then **⋯ More**. More holds the rest in groups
  (understand it, try it, change it, its place on the board, delete it) and only what applies to that box; a template
  action only where there's a template. Under the actions, the box's tabs, only those that fit it: **Overview**,
  **Edit**, **History**, **Uses**. A new box action goes in More; a new view of a box is a tab.
- **The function's own panel** (asked for: Edit in the toolbar, the problems chip): the function's name, and **Edit**,
  **Problems**, **Checks** as tabs, with counts. Under a lens the panel is the lens's, and a selected box has its
  actions in a small row at the lens's top.
- **One thing at a time beside the board** (the panel; underneath, the drawer of `lib/drawer.js`): opening one closes
  the last; a click on the board's empty space closes it, unless that would lose what the board can't keep (Home
  Assistant's editor, a sandbox, History following live, Edit with changes not saved). A box's panel follows the
  selection: it moves to the box picked and closes when the selection is let go; what's kept above is never moved.
- **Edit** (0.37.0; called Edit until then): an automation reads as what it does. **When**, **Only if** and **Then**, each step a
  sentence, with a control *in the sentence* where a number or a time is, its unit after it, and a pin after each
  control (a pressed button, `aria-pressed`). A step with nothing to change is a quieter line. What's used less often
  is in the step's ⋮ menu (switch it off, Explain, Replace, Make this a setting), never a second row of buttons. A
  value with no step (a blueprint's input, a helper's setting, the name) is a row: its label, its control, its pin.
  Edit offers numbers and times; anything else is added from one menu at the foot. A duration is one number and its
  unit. No folds, no Configure screen for a component; Edit doesn't repeat the panel's buttons. The function's Edit is
  never empty: what's pinned, then each other part's main values. One control per value anywhere in the panel.
  **A step opens as Home Assistant's own editor for it, in place** (its trigger, condition and action selectors, a
  list of one): the board writes no step editor of its own, so a step is edited here exactly as it is there. Closed,
  a step is the board's sentence; open, it is Home Assistant's row, with **Done** under it. Adding a step is Home
  Assistant's own Add button under the section. A pinned step is a module in the function's Edit, opened the same way.
- **Find or do anything** (0.39.0) reaches everything by typing; it is a second way to a button, never the only one.
- **What's in sight** (0.39.0). The column keeps Home, Map, Sort into functions and Home health, and folds the other tools, so it is
  mostly the functions. One button at a time is filled: with a panel open, whose own main action is, **Add** steps back to a tint. On a
  phone the bar has no Now (a panel closed is now).
- **The panel's edge** (0.39.0): where a thing is sized, the same grip says so: drag to size, click for all of it. A width is kept per
  kind of panel, for the person.
- **Compact rows** (0.39.0) is a choice, off as it comes, and only spacing: never less text, a smaller type or a smaller box.
- **The Key** only explains the board's marks. Switches don't go in it.
- **Bundles** (0.28.0): what the board works out for itself (a tray around boxes wired alike) is drawn quieter than
  what the person made: a tray is a light outline with a small heading, a frame a dashed one with its own name. A tray
  is never saved; **Keep as frame** turns one into the person's own. One arrow for many is thicker, with its count.
- **Sections** (0.30.0): a section is a frame the person made into one, with its own list of pieces; the board never
  adds to or takes from the list by itself (it asks, after a drag). What's shared (the list, the frame) is an Undo step;
  how one person looks at it (folded, open) is theirs and isn't. A folded section is a box like any other (focus,
  Enter, its panel, lit, problems); an open one is the board narrowed to it, with a bar back, never a dialog.
- **Discoverable, not loud:** a feature is found where its object is (a box's panel, the toolbar, the left column), with
  a tooltip and a lead line that says what it does and what it changes. Something that needs a step first (Node-RED
  letting the board in) says so when you switch it on, with the way to do it, rather than waiting to be found.
- **Interaction:** a button that starts a change is busy until it's done; a change asks first only when it can't be
  undone; what's unsaved is kept and said so, never dropped.

## Words

- **American English** everywhere, as Home Assistant's interface is: Organize, color, canceled, labeled,
  anonymized. That holds for the docs and the files the board names, too. Code identifiers and stored values written
  before 0.21.0 keep their spelling (the `organise` mode, `anonymise` in messages): renaming them would break
  stored data and older boards.
- **Plain English**, through `T()`. Counts through `P()`, never "(s)".
- **Sentence case everywhere**, section titles and tags included.
- **Buttons start with a verb**, 1–3 words: "Replace in 6 places", "Save helper", "Try in sandbox". An ellipsis
  only when the button opens something that asks more ("Replace…").
  One with a name in it ("Save rules for Garage") takes `cls: 'named'`: it stays one line, a long name is cut, and the
  whole of it is its tooltip.
- **Every dialog's lead line says what it changes in the home**, or that it changes nothing.

## Accessibility

As in CLAUDE.md, and the a11y suite holds it: text in a status color uses its `-ink` variable; no text faded with
`opacity` (fade borders, icons and backgrounds instead); words only for screen readers in a `.srt` span; motion
through `lessMotion()` or the `prefers-reduced-motion` rule.

## Keeping to it

- **The scale's rule** (`tests/static.test.js`, enforcing since 0.21.0): in `lib/styles.js`, a size, space, corner,
  weight, shadow or color written by hand fails, anywhere but a token's definition (a custom property) and the
  board's drawing (boxes, arrows, ports, hops, the minimap: geometry the layout tests hold). A hairline of 1 or 2 px,
  and em or rem (relative to the text), are allowed. A value the scale lacks is a new token on `:host`, not a number
  in a rule.
- **The component gallery** (`tests/board/gallery.test.js`): every component in every state drawn inside the board,
  looked at by axe in dark and light mode, with the arrow keys on a segmented control and tabs.
- **The dialog checker** (`tests/board/dialogcheck.js`): a dialog on the shared pattern has a named ✕, is named by
  its title and described by its lead line, has at most one primary (one that's off says why), its footer on one
  row at 412 px, and no text faded with opacity. Each dialog moved onto the pattern is added to the gallery suite's
  list, wide and on a phone; `lib/kit.js` has its own library suite (`tests/kit.test.js`).

## Moving the views onto it

Done in 0.21.0: the scale and its rule, American English, the toolbar's words; the shared components, the gallery
and the dialog checker; Replace, Template Studio, Explain, Import, the Problems rows, the sandbox's controls, the
builders and the recipe gallery (with Home Assistant's entity picker), every other dialog, the drawers; then every
remaining style value moved onto the scale (mechanically: spaces to the nearest 4 px step, sizes to the nearest step
of the type scale) and the rule made enforcing.

## Rules from the usability audit (0.39.0b8)

A walk through ten tasks as someone who has never seen the board, at a phone's width and a wide one. What it asked for, as rules:

- **One question, one rule.** Two screens that answer the same question ask the same function. "Does this function need a
  look?" is `homeNeeds`: Home's count, its filter, its order, a card's tag and the red of its figure all go by it.
- **One word for one thing.** A newer tool takes the board's words (triggers, checks, changes, runs), not its own. A saved
  sandbox run is a *check*; what an automation asks before it acts is a *condition*, under **Only if**.
- **What it is for, before how it works.** A tool's first line says why anyone would want it. How it goes about it is under
  a fold, and so is a list of what it keeps or can't do.
- **A tool nobody has used yet isn't counted against them.** No tile, figure or line says that a function has no saved
  checks; the figure is there on a function that has some.
- **One filled button, and it loses nothing.** Where one of two saves over something, the other is filled. Of several ways
  to try something, one leads.
- **What went wrong is said as what was needed, then what was**: "needs Vacation mode to be off; it was on".
- **On a phone, the content before the head**: one line of words, one row of tools. A picture whose names can't be read there
  opens as its list.
- **Every row that says something is worth a look can be finished with**: by fixing it, or by Dismiss.

## Rules from the review of the screens (0.39.0b10)

An outside designer's review of every screen, at both widths. What was taken from it, as rules:

- **A color says one thing.** Red: known to be wrong. Amber: worth a look, or can't be told. Green: run, and passed. A count of none,
  something half done and something that is just running are neutral, and in words: no red dot for a list that follows live, no
  green edge for a function that is on. A function's own color and the wires' key are drawing, not status.
- **One strong surface a screen.** What the screen answers stands out (one tint, one filled button); everything else is lines and
  alignment on the same paper. No box in a box.
- **The answer, then what it rests on, then the rest.** A list to choose from comes after the answer it was chosen for.
- **Say what is next to the button.** What a press writes, and to how many, is beside the button that does it.
- **What changes the home now stands apart** from what only opens or looks at something.
- **A line that names a thing leads to that thing**, open and in sight, with the focus on it; the way back says where it goes, and
  goes to what was pressed (`ui/go.js`; `docs/dev/structure.md`). The browser's own Back does the same.
- **Every part of a screen that can be empty has its one line**: what would be there, and the way to it. An empty chart or three dashes
  look like something still coming.
- **A message never covers what can be pressed**: it stands in the part of the board a panel leaves, over whatever is at the bottom.
- **Where a line hasn't room for all of it, what matters stays whole and the lesser gives way**: what is wrong with a function before
  when it ran. Look at it at 360 px too, with larger text (`--fb-t-*` a third up) and long names.
