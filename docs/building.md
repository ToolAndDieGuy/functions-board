# Building and editing

How to put things in a function, change them and take them out. The board never invents a format of its own: what
you make is an ordinary Home Assistant automation, script, helper or scene. [All the documentation](README.md).

- [Adding something new](#adding-something-new)
- [Adding what you already have](#adding-what-you-already-have)
- [Taking a piece out](#taking-a-piece-out)
- [Editing in Home Assistant's editor](#editing-in-home-assistants-editor)
- [Drawing an arrow](#drawing-an-arrow)
- [Removing an arrow](#removing-an-arrow)
- [Recipes](#recipes)
- [The notification builder](#the-notification-builder)
- [Pause and Resume](#pause-and-resume)
- [Turning one automation off](#turning-one-automation-off)
- [Deleting](#deleting)

## Adding something new

The toolbar's **Add** menu (**Add to this function**):

- **Automation**, **Script**: Home Assistant's own editor opens in the drawer beside the board, with **Saves into
  {function}** in its heading. Whatever you save there gets the function's label and appears on the board.
- **Helper…**: a menu of helper types (toggle, number, text, dropdown, date and time, button, counter, timer,
  schedule), **More helper types…** for the ones set up through a form (template, group, derivative, utility meter
  and the rest), and **Scene**. Home Assistant's own setup opens in the drawer in the same way.
- **Template helper (Template Studio)…**: a template built from plain questions ([Template Studio](template-studio.md)).
- **Existing automations, scripts, helpers…**: see [below](#adding-what-you-already-have).
- **From a recipe…**: something built from what you pick ([Recipes](#recipes)).

These work in either mode: Home Assistant's own editors do the saving, so even in Organize only you can make new
automations, scripts and helpers from the board. If the function was made with **Also file new automations, scripts
and helpers under a category**, they're filed under its category too.

## Adding what you already have

- **Add → Existing automations, scripts, helpers…** opens [Sort into functions](import.md#pick-items) at **Pick items**,
  aimed at this function: search, tick what belongs, and add it.
- **Find** in the function list: search for anything, then **Add to…** a function ([Finding
  anything](board.md#finding-anything)).
- On the board: an outside item or a related suggestion has **Add to function** in its **More** menu.
- **Import** a whole group the import found into the function you have open ([Import](import.md)).

Adding puts the function's label on it. Nothing else changes, and Undo takes it back.

## Taking a piece out

**More → Remove** on a box takes the function's label off it. It stays in Home Assistant, keeps its other labels and
keeps working; it just isn't part of this function any more. Undo puts the label back. (To remove it from Home
Assistant altogether, see [Deleting](#deleting).)

## Editing in Home Assistant's editor

**Edit** at the top of a selected box's [panel](board.md#the-panel), a double-click, or **Enter** opens what you selected in Home Assistant's own editor, in the
drawer beside the board:

- an automation, script or scene: its editor, as under **Settings → Automations & scenes**;
- a helper: its settings dialog;
- an entity: its own dialog;
- something a [recipe](#recipes) or [Template Studio](template-studio.md) made: that tool again, as long as nobody has
  edited it by hand since.

The editor works exactly as it does in Home Assistant: save there, and the board follows the change. The drawer's
heading has **Open in a new tab** for more room. In the Home Assistant app on a phone, the editor opens full screen,
and Back returns to the board.

**Undo for the editor.** When you open an automation, script or scene made in the UI from the board, the board keeps
how it was. In Full manager, everything you save in that editor session becomes **one step** in the board's Undo: undo
it and the item goes back to how it was when you opened it. Saves in the same session grow the step; saving it back to
exactly how it was drops the step. This works wherever the editor is (the drawer, a new tab, the phone app), and the
board tells its own saves apart from yours. Items in YAML aren't watched: they're changed in their files.

Opening the editor also starts a [snapshot](snapshots.md) in the background, if this session has none yet, without
making the editor wait.

## Drawing an arrow

In **Full manager**, you can add a trigger, a condition, an action or a script call by drawing it:

1. Select an automation or script. A handle appears on its right edge (bottom edge, top to bottom).
2. Drag from the handle onto another box. Or use **More → Connect** and then click the other box (**Esc** cancels).
   You can also drag from a box's dots: a right-hand dot draws an arrow out of the box, a left-hand one into it.
3. A dialog, **Connect {one} and {other}**, offers what Home Assistant allows between the two, read from its own
   lists of triggers, conditions and actions:
   - **It triggers it**: a trigger, such as "when the switch turns on", or "It changes state" with a From and To;
   - **It is checked by it**: a condition ("only if its state is…");
   - **It changes it**: an action on it, from the actions its domain has;
   - **It runs it**: a script call.
4. Fill in what it asks. The dialog shows the YAML it **adds to** the automation or script, and Home Assistant checks
   it before it's saved; if it doesn't accept it, the dialog says why.
5. **Add** saves it through Home Assistant's config API, as its editor does. Undo takes it back.

An arrow can only go from an entity into an automation (a trigger or a condition), or from an automation or script to
what it changes or runs; the dialog says so when two boxes can't be linked. Saving rewrites `automations.yaml` or
`scripts.yaml` as Home Assistant's own editor does, so YAML comments there are lost. Items in YAML files can't be
changed this way.

![Connecting Garage auto-close to Garage: left open: it triggers it, when the switch turns on, with the YAML that will be added](images/connect.png)

## Removing an arrow

Click an arrow, then **Remove…** on its bar (Full manager). The dialog lists what the config says about the other box
(**What {automation}'s config says about {entity}**): each trigger, condition, target or call that makes the arrow.
Tick what to remove; it shows the change, and saves it the way Home Assistant's editor would. Undo puts it back.

Drawing and removing an arrow save only over the config the dialog read when it opened. If the automation was changed
somewhere else meanwhile (Home Assistant's editor, another board), the dialog says so and saves nothing: close it and
open it again to work on the automation as it is now. The recipes and the Edit panel do the same.

If the arrow comes from something the board can't change this way (a helper's own settings, a template, a target
reached through an area), the dialog says so and offers to open the editor.

## Recipes

**Add → From a recipe…** builds an ordinary Home Assistant script, automation or helper from plain questions. The menu
has the most used ones; **Browse all recipes…** opens the gallery, by what each makes, with a search.

- **Notifications**: the [notification builder](#the-notification-builder).
- **Automations**:
  - **Left open or on**: a reminder when a door, window, lock, light or switch is left open or on too long, again every
    so often while it stays that way, and a last step once it's closed or off. You pick what to watch, the state that
    counts, for how many minutes, what to do (a notification script, say), how often to remind again (0 for just
    once), an optional "only while this is on", and an optional step for when it's closed or off again.
  - **Motion light**: lights on when someone moves, and off again once every sensor has seen no one for a while: only
    the ones it turned on, so a light someone had on stays on. You pick the motion sensors, the lights or switches,
    the minutes, a brightness (0 keeps the light's own), and optionally only between sunset and sunrise, only below a
    light level, or not while a manual-override switch is on.
- **Template helpers**: every goal in [Template Studio](template-studio.md).

Every recipe has **Try it in the sandbox before saving**, which runs what it would make in the function's
[sandbox](sandbox.md), unsaved. Saving needs Full manager: it's written through Home Assistant's own APIs, added to the
function, and is one Undo step.

A recipe's automation or script says in its description that a recipe made it. **Edit** on its box opens the recipe
again, with your answers, for as long as it's exactly what the recipe makes; once someone edits it by hand in Home
Assistant, it opens in Home Assistant's editor instead.

## The notification builder

**Add → From a recipe… → Notification** writes an ordinary Home Assistant script that sends a notification. You run it
from any automation or script; nothing of the board runs it.

- **Who gets it**:
  - **People**: their phones with the Home Assistant app, optionally only when they're away;
  - **Phones** themselves;
  - **Speakers**, through text-to-speech (only when someone's home, unless you say otherwise).
- **How urgent**: normal, time-sensitive (high priority on Android, the time-sensitive level on iOS) or critical
  (Android's alarm stream, an iOS critical alert). Each phone gets what its app understands.
- **Quiet hours**: phones get it without a sound and nothing is spoken; a critical one isn't held back.
- **Buttons**: up to three, each running a script or scene, or any actions in Home Assistant's own action editor.
  - Every run gets button ids of its own, so a button on an old notification doesn't answer a new one.
  - It waits for an answer as long as you say, does what you choose if nobody answers, and clears the notification
    from every phone once one is answered.
- **A tag** replaces the last notification with the same tag.
- **Try in sandbox** runs it in the sandbox before or after saving; its buttons can be pressed there, and nothing is
  sent.

Saving (Full manager) writes the script through Home Assistant's own config API and adds it to the function. Saving
again writes over the same script; Undo puts it back as it was, or deletes it if it was new. Its description ends by
saying the builder made it, and **Edit** on its box opens the builder again until it's edited by hand.

## Pause and Resume

**Pause** in the toolbar turns off every automation in the function that's on now, and stops their runs. **Resume**
turns only those back on, so one you had off on purpose stays off. It works in either mode, and Undo takes it back.

The button goes by where the function's automations stand against something defined:

| The automations are | The button |
|---|---|
| all on | **Pause** |
| off because Pause turned them off, and still off | **Resume**: turns back on what Pause turned off |
| on and off as the [version](versions.md) the function was last saved as or made from has them | **Pause** (the count beside the function's name says "as saved") |
| anything else: some off, in no arrangement you paused or saved | **Partly on** (or **All off**): opens the choices |

**Resume** only shows while it has something definite to mean. Once you turn one of the paused automations back on
yourself, or with some automations off and no version that says so, the function is **Partly on**, and the button opens
what you can do from there:

- **Turn on** the ones that are off;
- **As saved in** the version: turn on and off only what differs from it;
- **Turn back on** what Pause turned off and is still off;
- **Pause** the ones that are on (Resume then brings those back);
- **Save this as a version…**, which makes how they are now the defined arrangement: with one automation off for the
  season, save a version and the button is plain **Pause** again.

Each choice is one step for Undo.

They are carried out by the integration, inside Home Assistant, the same way as a function's
[Pause switch](home-assistant.md#pause) and the pause and resume actions: each automation is turned on or off by who it
is (one replaced by another under its entity ID is never switched), and Pause's list is written there. Undo asks the
integration to take it back, and it turns back only what is still as the choice left it (the same automation, still in
the function): an automation you turned on or off yourself since is left as it is now, and Undo says which. Redo does
again only what Undo did, so one you turned back on yourself stays on. An Undo Home Assistant refused, switching
nothing, stays in Undo to try again; Pause still holds what it held. Undo is kept until Home Assistant restarts.

An automation that is unavailable when you resume (or choose **Turn on** or **As saved in**) stays paused, to be
turned on by the next Resume once it's back, and the message says so. A pause can also be held by automations (a
[blueprint](blueprints.md#pause-functions-while-something-is-on) for a maintenance switch, say): **Resume** on the board
is you ending the pause, so it lets go of their holds too, and says whose. A pause can be held with nothing waiting
(a version made active from Home Assistant turned everything off): the button still says **Resume**, its tooltip says
who holds it, and Resume ends the pause without turning anything on.

Use it while you rework a system, or with [Watch triggers](debugging.md#watch-triggers) for a dry run: you see what
would fire, and nothing runs. While the sandbox is open, Pause is off (the sandbox never changes your real
automations, and Pause would).

## Turning one automation off

**More → Turn off** (or **Turn on**) on an automation's box switches that one, as Home Assistant's own toggle does.
Undo takes it back.

## Deleting

In **Full manager**:

- **More → Delete** on an automation, script, scene or helper deletes it from Home Assistant. The dialog lists what
  uses it first, grouped by function ("These use it, and will refer to something that's gone").
- **⋮ → Delete function…** deletes the function's label and layout. The items stay, without the label.
- **⋮ → Delete function and its items…** also deletes its automations, scripts and helpers, but never one that's
  shared: a piece that's also in another function, or used by something outside this one, stays and says why.

Each delete is an Undo step (except deleting a helper that an integration set up, which can only be made again in
Home Assistant), and the [snapshot](snapshots.md) taken before the session's first change has everything it removed.
The integration does the deleting, and keeps a copy of each item first: Undo makes it again from that copy (its
config or settings, name, icon, area, labels, categories, value, and whether an automation was on), and until then
the copy is in [Home health → Parked and kept](home-health.md#parked-and-kept), where it can be made again too. If Home
Assistant makes it again but refuses some of its settings, it is back, the message names what wasn't put back, and
its copy stays kept. Even a helper an integration set up keeps a copy of its settings, to set it up again by hand. Devices are never deleted, and items set up in YAML can't be deleted from the board (the dialog says what
will refer to them once you delete them in their file). Details: [Before you delete](where-used.md#before-you-delete).
