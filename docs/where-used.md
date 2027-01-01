# Where used, and before you delete

Before you change, replace or delete something, find out what uses it. [All the documentation](README.md).

- [Where used](#where-used)
- [What it looks through](#what-it-looks-through)
- [Before you delete](#before-you-delete)
- [When Edit and Versions ask](#when-edit-and-versions-ask)

## Where used

The **Uses** tab of a selected box's [panel](board.md#the-panel) lists everything in your Home Assistant that uses that entity, helper, automation,
script, scene or device, in the drawer:

- **the functions it's in**;
- **every automation and script** that triggers on it, checks it, changes it, calls it or reads it in a template, **by
  name or through its area, floor, label or device** (it says through which: "through the area Kitchen"). A device
  counts for its entities too;
- **groups and scenes** that hold it;
- **helpers that follow it** (template, min/max, threshold and the like);
- **Node-RED flows** that use it, when Node-RED is shown;
- **dashboards** that show it: any card naming it, its templates too. A dashboard Home Assistant makes by itself has no
  cards of its own to look through.

Each line jumps to that function, opens the automation in Home Assistant, or opens the dashboard.

It only reads, and **it never says something is safe to remove**, because it can't see everything: another integration
may use it, or you may use it by hand. It says what it looked through. When something couldn't be read (an automation,
a dashboard, what a helper reads, Node-RED's flows), it says which: more may use it there, and nothing found then
doesn't mean nothing uses it.

## What it looks through

Every automation's and script's config (made in the UI or in YAML), with targets resolved by Home Assistant itself;
what template and other derived helpers read; groups and scenes; the Node-RED groups last read (while you show Node-RED
flows); and every dashboard's config. It doesn't see AppDaemon, pyscript, custom integrations' own settings, or
anything outside Home Assistant.

## Before you delete

Deleting shows what it reaches first, from the same look through your home:

**Deleting an item** (**More → Delete**) lists what uses it, grouped by the function each is in: "These use it, and will
refer to something that's gone". You decide; the dialog doesn't stop you. An item set up in YAML can't be deleted from
the board, and the dialog says what will refer to something that's gone once you delete it in its file. A part of a function is deleted
when you press **Deploy**, and can be kept after all until then ([Deleting a part](edit.md#deleting-a-part)).

**Deleting a function with its items** (**⋮ → Delete function and its items…**) lists everything it would delete, and
**never deletes what's shared**:

- a piece also in another function stays (it only loses this function's label), and says why;
- a piece an automation, script, helper, group, scene or Node-RED flow outside the function uses stays, and says which;
- a piece only a dashboard shows is listed **unticked**, saying which dashboard: tick it to delete it anyway.

**Deleting a function** (**⋮ → Delete function…**) deletes only the label and the layout; every item stays.

**What you tick is what goes, as you saw it.** When you press Delete, what uses each piece is looked at again against
what you ticked: a piece that something you left unticked uses (an automation of the function you're keeping, say)
stays, and the list is shown again saying so. Each item is then read again just before it is deleted, and found by
what it is, not by its entity ID: one edited, moved or given other settings since you opened the dialog is left, and
the message says to open Delete again to see it as it is now. Automations and scripts go before the helpers they use,
and a helper whose user couldn't be deleted stays.

Every delete is an Undo step, and before the session's first change the board keeps a [snapshot](snapshots.md) that has
everything it removes. Devices are never deleted. If Undo makes an item again but Home Assistant refuses its labels,
categories, name or area, Undo says what is missing and stays; **Undo** again puts back only those. If the automation
was changed in between, **Undo** asks first, a name, icon or area someone set meanwhile is kept, and a later **Redo**
asks before deleting what was changed. **Redo** of a delete compares with what Undo sent to bring the item back, so a
change someone made while Undo was still running is not deleted without asking either.

## When Edit and Versions ask

The same look through your home is used elsewhere:

- [Edit](edit.md#review)'s **Review** names what else uses a value you changed ("Garage open timer is also used by Porch
  light at night").
- [Making a version active](versions.md#making-a-version-active) warns when what it writes back is shared with something
  outside the function, so it changes there too.
