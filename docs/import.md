# Import

The import finds the systems you've already built, and turns each one into a function. Importing only puts labels (and,
if you tick it, categories) on your items: nothing else changes. [All the documentation](README.md).

![The import listing the systems it found in a test home, each with its pieces, ready to rename, merge or import](images/import.png)

- [Opening it](#opening-it)
- [Detected functions](#detected-functions)
- [Why pieces are grouped](#why-pieces-are-grouped)
- [Shaping a group](#shaping-a-group)
- [Merging](#merging)
- [Importing](#importing)
- [Labels](#labels)
- [Pick items](#pick-items)
- [Into the function that's open](#into-the-function-thats-open)

## Opening it

- **Sort into functions** on the first-run welcome;
- **Sort into functions** in the left column, always there;
- **Sort them into functions** under [Not in any function yet](home.md#not-in-any-function-yet) on Home;
- **Add → Existing automations, scripts, helpers…** in a function's toolbar (opens at [Pick items](#pick-items)).

It is a page, **Sort into functions**, with three tabs (**Import from**): **Detected functions**, **Labels** and
**Pick items**. Each tab has an address (`/-/sort`, `/-/sort/labels`, `/-/sort/pick`), and what you've ticked, merged
and renamed is kept if you leave the page and come back.

## Detected functions

The import traces every automation and script ("Tracing every automation and script…"), and your Node-RED flows while
the board reads them, then lists the groups it found. At the top it says how much of your setup is already in a group
or a function ("8 of 9 automations and 3 of 4 scripts are in a group or a function"). **How the groups are made**, under
it, opens to say what makes a group.

Each group shows its name, what it holds ("3 automations · 1 script · 2 helpers") and where it came from (**from the
wiring**, **from a category**, **category + wiring**, **wiring + Node-RED**, or **Already a function**). Open it to see
its pieces, each with a tick.

The rows come under two headings, by what a row is: **Your functions** (the ones you have, those with pieces still to
add first; a function with all its pieces says **Nothing to add**) and **New groups** (what isn't a function yet).

**Rescan**, at the head of the list, traces everything again.

## Why pieces are grouped

A group is a set of automations, scripts and helpers that belong together on any reading:

- they **trigger, change or call each other** (one automation starts a timer, another runs when it finishes);
- a helper, script or scene **links** them (both check the same toggle);
- an automation **only switches others** on and off;
- they **start from the same device**, actuator, or the buttons of one switch;
- they're **named as one system** ("Garage: …");
- they're **filed under the same category** you already use;
- **Node-RED groups** in one tab, or tabs named alike.

Helpers that many unrelated automations use (mode flags, shared notification scripts) don't pull groups together, so a
house-wide "Away mode" doesn't swallow everything.

Where two groups may be one system, the import **offers to merge** them, and says why: "Both start from the garage
door", "Night check turns Porch light on and off", "Filed under Security".

## Shaping a group

- **Rename it**: click its name. That becomes the function's name and label.
- **Untick pieces** that don't belong. A piece that can't carry a label (a Node-RED flow, an automation with no unique
  ID) says why it isn't added ("No unique ID: add id: to its YAML").
- **Merge with** the group it suggests, or tick any rows and **Merge** them yourself: see [Merging](#merging).
- **Separate** a merged group back into the groups it was made from (**Made from** lists them).
- **Hide** a group you don't want.

Your names, ticks and merges are kept while you work, even when you rescan.

## Merging

The import groups by wiring: what triggers, changes or calls what. It can't know that a leak alarm, a smoke
alarm's siren and a freezer's door reminder are all *safety*, because nothing connects them but what they are for. So
any rows can be made one: tick two or more, of either kind, and press **Merge**.

- **New groups only** become one group. Nothing is changed in Home Assistant yet: name it and **Import** it like any
  other. **Separate** takes it apart again.
- **A function and groups**: the groups' pieces join the function at once, as **Add missing** does. One Undo takes them
  out again. You stay in the list, to go on sorting.
- **Two functions or more** (with or without groups): a dialog asks **which one stays**, the one with most in it
  chosen first, and lists what happens. Every piece of the others gets the label of the one that stays in place of
  its own, and the others are deleted as functions. The pieces themselves aren't changed.
  - **What comes with them**: saved checks (one named like a check that is there says whose it was), the function's
    own rules, pinned values (under a group named for the function they came from), what you dismissed in Problems, and
    what a recipe's automation was made from.
  - **What can't**: saved versions (a version knows only the pieces of the function it was saved in), and the frames,
    notes, presets and box positions of the other board. The pieces that come over are laid out as any newly added
    piece is.
  - **Said before you confirm**: an automation or dashboard that uses the entities Home Assistant has for a function
    that goes away (its Status, its Version).
  - **What stands in the way** is said by name, and then nothing can be merged that way round: a function that is
    **paused**, one with **parked pieces**, and one whose label an automation or script acts on (*turn off everything
    labeled Porch* would act on nothing). Each of those can still be the one that stays.
  - **More than one function can hold** (50 saved checks, 100 rules, 200 pinned values) is said in numbers, and nothing
    is merged.

The integration works this list out from what it keeps, and does the merge itself, all of it or nothing: stopped in the
middle (Home Assistant refuses one step, say), it puts back what it had done and says why. If anything it was worked out from
changed between the list and your **Merge**, nothing is merged, and the dialog shows how it is now. If the list couldn't be
read, it says so, never that there is nothing to bring.

When it is done, the message says how many saved checks run on all of it now, with **See its checks**: what came together can pull
two ways, and they are the quickest way to know.

One **Undo** puts all of it back: both functions, their pieces, checks and layouts, and the versions with them. What you
made since stays where it is: a check you added to the merged function is still there after Undo. If something that came with
the merge was changed since, Undo asks first. Home Assistant restarted in between forgets how to undo a merge, and Undo says
that. Another device with one of the functions open is taken to the one that stays, and says so. A change being made there
in Edit is kept.

## Importing

- **Import** on a group imports that one.
- Tick several (or **Select all**) and **Import selected** ("Import 3 functions").
- Beside the button is what it will write, as it is ticked now: *11 pieces into 2 functions: each gets its function's label, and its
  category if it has none.*

Leave **File imported pieces under a category named after their function** ticked to give each piece without a category
one with the function's name; pieces that already have a category keep it.

Each function is a new label on its pieces; devices get it on the device. Every item stays where it is, keeps its other
labels and works exactly as before. The new functions are laid out automatically. One **Undo** takes the import back.
You stay here to go on sorting, and **Go there** in the message opens the function. Only the very first import opens what it made
by itself.

## Labels

Labels you already use. **Add as functions** makes them functions: everything carrying that label shows up on its
board. Labels that describe a kind of thing (battery powered, needs review) rather than a job are better left as they
are. A [hidden function](board.md#the-function-list) comes back from here.

## Pick items

Every automation, script, helper, entity and device, with a search (by name, entity ID, area, device or integration;
several words narrow it down) and filters by kind (**Automations**, **Scripts**, **Helpers**, **Entities**, **Devices**).
Tick what you want, then **Add to** an existing function or **a new function**.

Three more filters narrow the list by what a thing is rather than what it is called: **Area** (or **No area**),
**Device class** (door, motion, battery…) and **Integration**. Each lists only what this home has, and they work
together and with the search: "every door sensor", "everything in the garage", "all of Z-Wave". A device is found by
any of its entities. **Select all shown** then ticks exactly what the filters left, and **Clear filters** shows
everything again with your ticks kept. This is how to make a function by context where the wiring has no group to
offer.

A row says which function a piece is in already. **Adding moves it** from there, and the foot says how many will move
before you press Add. Tick **Keep a piece in the function it is in, too** to add it and leave it in the other as
well. The same tick, under Detected functions, decides what an import does with a detected group's pieces that
another function has: unticked, they are listed without a tick ("in Garage: tick it to move it here") and left where
they are.

## Into the function that's open

With a function open, each detected group has a button to **add these pieces to the function that's open** instead of
making a new one, and Pick items adds to it by default. One Undo takes them back out.
