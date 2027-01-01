# Troubleshooting

Answers to the questions people ask most, what the board's messages mean, and how to report a problem.
[All the documentation](README.md).

- [I can't find the Functions page](#i-cant-find-the-functions-page)
- [A button is greyed out](#a-button-is-greyed-out)
- [An arrow is missing or wrong](#an-arrow-is-missing-or-wrong)
- [An automation isn't on the board](#an-automation-isnt-on-the-board)
- [Runs or traces are missing](#runs-or-traces-are-missing)
- [The import grouped things wrongly](#the-import-grouped-things-wrongly)
- [A function disappeared](#a-function-disappeared)
- [The board is slow on a big home](#the-board-is-slow-on-a-big-home)
- [The sandbox did something my home wouldn't](#the-sandbox-did-something-my-home-wouldnt)
- [Undo says "changed since, somewhere else"](#undo-says-changed-since-somewhere-else)
- [A change waits for a snapshot, or is refused](#a-change-waits-for-a-snapshot-or-is-refused)
- ["Could not save the layout"](#could-not-save-the-layout)
- [Saving rewrote my automations.yaml](#saving-rewrote-my-automationsyaml)
- [After updating, the board looks wrong](#after-updating-the-board-looks-wrong)
- [Taking the integration out](#taking-the-integration-out)
- [The diagnostics file](#the-diagnostics-file)
- [Sharing a function](#sharing-a-function)
- [Reporting a problem](#reporting-a-problem)

## I can't find the Functions page

- The page appears only for **administrators**. Someone who isn't one doesn't see it, and a dashboard card shows them a
  line saying it's for administrators.
- Check the integration is set up: **Settings → Devices & services** should list **Functions Board**. If it's installed
  but not set up, **Add integration → Functions Board**.
- After installing or updating, restart Home Assistant, then reload the browser page.

## A button is greyed out

Point at it: the tooltip says why. Usually:

- **Pause is off while the sandbox is open**: close the sandbox first.
- **Save or Deploy is off**: something changed somewhere else since you opened it ([Edit](edit.md#deploy)), or nothing has
  changed.
- **A dialog's main button is off**: the dialog says what it still needs ("Give it a name first", "Tick at least one").
- **Read only**: the item is set up in YAML, or you're looking at a saved version's tab.

## An arrow is missing or wrong

- Check the **Arrows** menu (**Layout → Arrows…**): an arrow kind may be hidden for this function.
- With **lookup tables** or **connectors** on (**Layout → Show**), some arrows are drawn only when you select an end
  ([Big functions](big-functions.md)).
- A template that reads a whole domain or every state can't be drawn entity by entity.
- AppDaemon, pyscript and code outside Home Assistant's own automations and scripts aren't read.
- A target through an area, floor or label is resolved by Home Assistant: an entity not in that area doesn't get an
  arrow.

If it's still wrong, please [report it](#reporting-a-problem) with the automation's YAML: that's usually all it takes.

## An automation isn't on the board

- It isn't in the function: a function is a label, and the automation doesn't carry it. **Find** it in the list, then
  **Add to…** the function, or turn on **Layout → Show → Show related suggestions** to see automations that use the
  function's pieces.
- It's set up in YAML **without an id**: Home Assistant can't put a label on it. Add `id:` with any unique text to its
  YAML, reload automations, then add it.

## Runs or traces are missing

- Home Assistant keeps only the last few runs of each automation and script (five by default; `trace: stored_traces:`
  in its YAML keeps more).
- An automation in YAML without an `id` keeps no runs.
- History comes from the logbook: an entity the recorder leaves out has none. Press **Show older**
  for older events.

## The import grouped things wrongly

The import offers groups; you decide. Untick pieces that don't belong, merge or separate groups, rename them, or skip the
detected groups and **Pick items** by hand ([Import](import.md)). If it got your setup badly wrong, the [first
impressions form](https://github.com/ToolAndDieGuy/functions-board/issues/new?template=impressions.yml) helps make it
better.

## A function disappeared

- It was **hidden**: [Sort into functions](import.md) → **Labels** brings it back (from Home, or a function's **Add**
  menu).
- Its **label was deleted** in Home Assistant: a function is a label, so it leaves the list. Its layout and saved
  checks are kept for 30 days: make a label with the same name again (in Home Assistant, or by putting back a
  [snapshot](snapshots.md)) and the function comes back with them. After 30 days they go, with its saved versions.
  If Home Assistant ever starts with no labels at all (its file couldn't be read), the board changes nothing.
- Another administrator deleted it: Undo on their board, or a snapshot.

## The board is slow on a big home

- The first open of a function reads every automation's and script's config; after that they're kept a minute.
- **Show related suggestions** reads every automation to find the related ones: turn it off for a function that doesn't
  need it.
- Big functions read better with [bundles, lookup tables, connectors and sections](big-functions.md).
- **"Laying out a big function…"**: a function with over a hundred boxes and arrows is laid out beside the page, so the
  board keeps answering meanwhile. A very tangled one can take several seconds the first time; after that its layout is
  kept while the page stays open ([how](big-functions.md#a-big-function-stays-quick)). Bundles, connectors and folded
  sections make the layout smaller, and so quicker.
- The board is tested with 1,000 automations; if yours is much slower, please report it with a diagnostics file.

## The sandbox did something my home wouldn't

The sandbox runs Home Assistant's own engine, but it can't know everything ([What it can't
show you](sandbox.md#what-it-cant-show-you)): devices answer at once, values don't drift, integrations' own logic and
Node-RED flows don't run. If it's none of those, please report it: the steps you took and the automations' YAML are what
helps. Each difference found becomes a test of its own.

## Undo says "changed since, somewhere else"

What that step changed has been changed since, in Home Assistant's editor, on another board, or by another person.
**Undo anyway** writes the step's "before" over that change; leaving it keeps what's there now. Nothing is written until
you choose, and if another change has been made since the message came up, **Undo anyway** does nothing (it was for
that step only).

Undo goes by **how things are now**, not by who touched them meanwhile. If somebody changed an automation and changed it back, or
turned it off and on again, it is as your step left it, so Undo takes your step back without asking. If anything about it is
different, it asks.

The board reads each thing again right before it writes it, and after. It takes no lock, because Home Assistant's own editor
wouldn't know of one: so if two people save the same automation within the same second, the later save is the one that stays,
as it is in Home Assistant itself. The other one is in a [snapshot](snapshots.md) if the board made it.

## "… was changed somewhere else since this opened"

A dialog or the Edit panel read an automation, script or helper when it opened, and builds what it saves on that. If
the same thing was changed elsewhere before you pressed Save, saving would undo that change, so nothing is saved.
Close the dialog and open it again: it then works on what's there now. In the Edit panel, **Discard** and make the
change again.

## "… deleted, but the function itself could not be"

You deleted a function with its items, the items were deleted, and then Home Assistant refused or didn't answer when
the label was deleted. The function is still on the list. **Undo** puts the items back; or delete the function again.

## A change waits for a snapshot, or is refused

Before its first change in a session, the board takes a [snapshot](snapshots.md) of everything it can change. On a big
home that can take a few seconds ("Taking a snapshot of your home before the first change…"); the button stays busy until
it's done. If the snapshot can't be taken (storage full, an error), the change isn't made, and the board says so: try
again, or delete old snapshots on the **Snapshots** page. If Home Assistant couldn't write the snapshot to its storage
(the disk full or read-only), it says that instead: free some space first.

## "Could not save the layout"

The board couldn't save its own data (box positions, frames, the functions list, saved checks) to the integration:
the connection to Home Assistant dropped, it was restarting, or the data was too large to keep. Nothing is lost while
the page stays open. The board says so once, then tries again by itself, waiting a little longer each time (up to a
minute), and at once when the connection comes back. Changes other boards save meanwhile are still taken in, and what
you changed is put on top of them, not over them. If it keeps failing, the message says why; a layout over its size
limit needs fewer notes or frames.

## Saving rewrote my automations.yaml

Saving an automation or script through Home Assistant's config API (as the board's tools do, and as Home
Assistant's own editor does) rewrites `automations.yaml` or `scripts.yaml`, so YAML comments there are lost. Put
automations you want to keep comments in into your own YAML files or packages: the board reads those, and won't write
them.

## After updating, the board looks wrong

- Reload the browser page (an old copy of the board may still be open in a tab). From 0.36.9 the board says so
  itself: "Functions Board 0.37.0 is installed, but this page is still running 0.36.9", with a **Reload** button.
- Restart Home Assistant if the update asked for it.
- If Home Assistant itself was updated, run **Home health → Check every function** to replay your saved checks.

## Taking the integration out

**Settings → Devices & services → Functions Board → Delete**, then remove it in the Marketplace. The page leaves the
sidebar, and your automations keep running as before. The labels and categories it made stay, as ordinary labels you
can delete under **Settings → Areas, labels & zones → Labels**. The board's own files in `.storage/functions_board*` can
be deleted by hand.

## The diagnostics file

**Help and diagnostics → Diagnostics…** (at the foot of the left column) makes a file to attach to an issue or a forum post. Nothing is sent
anywhere: it's made by your Home Assistant and saved on this device, and you decide where it goes.

You must choose, every time (nothing is ticked to start):

- **Anonymized**: names, IDs, addresses, keys and free text replaced with stand-ins, the same one wherever a thing
  appears (`light.kitchen` is `light.e3` everywhere), so the shape of the problem is still there.
- **With real names and IDs**, as they are in Home Assistant. Configs can hold addresses, phone names or keys typed into
  them: look through the file before you post it anywhere public.

It always has the board's settings, layouts, notes and tests, the list of saved versions, the Node-RED flow summary,
the errors the board met (only their kind and code), and the integration's own last 100 operations and each
function's last switch (what kind, done or refused and why, never what on or who asked). You can add **a snapshot of the open function** as it is now
(its automations' and scripts' configs, helpers and devices) and any of its **saved versions**. Home snapshots are never
in it.

Home Assistant's own **Download diagnostics** (on the integration's page in Settings) can't ask, so it's always
anonymized.

## Sharing a function

To show someone a function (a forum post asking for help, say), open it, then **Diagnostics…** and tick **As Home
Assistant YAML instead**. You get one YAML file of its automations, scripts and helpers, in Home Assistant's package
layout: helpers made in the UI as Home Assistant keeps them, helpers in YAML read back from what Home Assistant shows,
an automation made from a blueprint as the automation it makes. Anonymized or with real names, as you choose.

It's for reading: what the function uses is your home's. To share an automation for others to use in their own homes,
Home Assistant's [blueprints](https://www.home-assistant.io/docs/automation/using_blueprints/) are the way.

## Reporting a problem

- **Bugs, and wrong or missing arrows**: open an [issue](https://github.com/ToolAndDieGuy/functions-board/issues/new/choose).
  The form asks for your versions. A screenshot, the automation's YAML, and a diagnostics file (anonymized is fine) help
  a lot.
- **First impressions**: [a short form](https://github.com/ToolAndDieGuy/functions-board/issues/new?template=impressions.yml)
  that needs nothing from your setup: what Import got right or wrong, what the board showed you, what you tried in the
  sandbox.
- **Questions and ideas**: [Discussions](https://github.com/ToolAndDieGuy/functions-board/discussions).

## "The sandbox gave no answer"

The sandbox runs in a process of its own beside Home Assistant ([what that is](sandbox.md#what-it-is-and-what-it-isnt)). It couldn't be started, or didn't answer
in 45 seconds. What the message says after the colon is why.

- **It takes about 200 MB of memory** while it is used. On a machine that has none left it is ended by the system: close other things, or try again
  later.
- **The first time after an update** takes longest: Home Assistant is loaded once more. Try it again.
- If it keeps happening, please report it with a diagnostics file, which says how the sandbox's process ended. Nothing in your home depends on it: automations go on as
  always, and saved checks say **couldn't tell** meanwhile.
