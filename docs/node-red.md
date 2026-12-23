# Node-RED

At a glance the board looks like Node-RED: boxes joined by arrows. It does a different job, and the two get along: the
board can show your Node-RED flows beside the rest of a function. [All the documentation](README.md).

- [How the board differs from Node-RED](#how-the-board-differs-from-node-red)
- [Showing your flows](#showing-your-flows)
- [What a flow's box shows](#what-a-flows-box-shows)
- [When the flows can't be read](#when-the-flows-cant-be-read)
- [What it reads, and what it keeps](#what-it-reads-and-what-it-keeps)

## How the board differs from Node-RED

**Node-RED is an automation engine with its own editor.** Your logic lives in its flows and runs inside Node-RED, built
largely from Node-RED's own nodes. The wires are the logic: a message travels along them from node to node.

**The board is a management layer for what's already native to Home Assistant**: automations, scripts, helpers, scenes
and devices. It holds no logic of its own and runs nothing. The arrows aren't wires that carry anything: they're the
dependencies the board reads from your configs.

| | Node-RED | Functions Board |
|---|---|---|
| Where the logic lives | in Node-RED's flows | in Home Assistant's own automations and scripts, as before |
| What an arrow means | a wire: messages travel along it | a dependency read from a config: triggers, checks, changes, script calls |
| What runs your automations | Node-RED | Home Assistant, as before; the board runs nothing on its own |
| Editing | Node-RED's editor | Home Assistant's own editors, opened from the board, plus drawing a trigger, check or call as an arrow |
| What it adds | another way to build automations | one view per job, with tracing, debugging, problems, a sandbox, saved checks and versions |
| Taking it out | the flows stop | your automations keep running: everything stays where it always was |

## Showing your flows

**Layout → Show → Show Node-RED flows** (off until you switch it on). It needs the Node-RED app (add-on) running in
your Home Assistant, with its page in Home Assistant (ingress).

Once on, each wired group in your flows is a box (with the tab it's in), with arrows to the entities its nodes trigger
on, read and change, and the scripts they run, so a job that's half automations and half flows is still on one board.
[Import](import.md) groups Node-RED flows with what they use, too.

A flow can't carry a Home Assistant label, so it isn't added to a function: it shows on the board of any function whose
pieces it uses.

## What a flow's box shows

- the tab it's in and how many nodes the group has;
- **off**, when its tab or its nodes are disabled in Node-RED;
- arrows like any other box: what it triggers on (orange into it), reads (dashed into it), changes (blue out of it) and
  runs (aqua out of it).

The board only reads flows. What a flow would do isn't simulated in the [sandbox](sandbox.md): a chain through a flow
stops at its box.

## When the flows can't be read

The board reads the flows in your browser, through the Node-RED page Home Assistant opens for you. That page lets the
board in once you've opened Node-RED from the sidebar in this browser (or with the board's **Open Node-RED** button).
Until then, the board shows the flows last read on any device, marked "Node-RED flows as of {when}. Open Node-RED to read
them again."

The **Show** menu says why it can't read them:

- **Open Node-RED once, so the board can read its flows**, with **Open Node-RED**;
- the Node-RED app isn't running;
- the Node-RED app has no page in Home Assistant (ingress);
- no Node-RED app is installed, or this Home Assistant has no apps (add-ons) at all.

## A flow that follows a function's version

Making a version active switches only the Home Assistant side of a function: its automations, scripts, helpers and
scenes. A function with flows working on its pieces is named "(Node-RED hybrid)" in Home Assistant for that reason
(see [Node-RED and blueprints](versions.md#node-red-and-blueprints)). Its flows can follow the switch themselves, by
reading which version the function is on:

1. **An events: state node** on the function's Version entity (`select.porch_version`). Its payload is the version's
   name each time one is made active, from the board or from Home Assistant. Untick **Output on connect** if the flow
   shouldn't run when Node-RED starts.
2. **A switch node** on `msg.payload`, one output per version name (`Winter`, `Summer`), each wired to that version's
   part of the flow: a change node setting the flow's own values, or a gate turned open or shut.
3. Where a part of the flow should only run in one version, **a current state node** on the same entity before it,
   with its **If state** set to the version's name, stops it in the others.

For a flow that should stop while the function is paused, the same with the function's **Pause** switch
(`switch.porch_pause`): on while Pause holds anything.

A version can also be made active from a flow: an action node calling `functions_board.make_version_active` with the
function and the version. It is whole or refused, as any switch from Home Assistant, and refused while the flow is
reacting to that same function's last switch (see [Loops](home-assistant.md#loops)).

## What it reads, and what it keeps

- It reads your Node-RED app's flows in your browser, only while the switch is on. The board never signs itself in to
  the app.
- The integration keeps a summary (group and tab names and the entity IDs they use, no flow code) in
  `.storage/functions_board.nodered`, so every board shows the flows until the next read.
- Not followed: AppDaemon, pyscript and other code outside Home Assistant's own automations and scripts, and outside
  Node-RED.
- **Versions don't keep or change flows.** A [version](versions.md#node-red-and-blueprints) of a function that leans
  on Node-RED keeps and changes only its Home Assistant side: its automations, scripts, helpers and their values. The
  Versions drawer and the Make active dialog name the flows and say when they have changed since a version was saved
  (the integration keeps a fingerprint of the summary with each version, never the flows). A version that sets the
  helpers a flow reads still changes what the flow does.
- **In Home Assistant** (0.38.0), such a function's device is named "*Function* (Node-RED hybrid)", and making a version
  active from there switches the Home Assistant side only, as the board does: the Changes event's
  `version_made_active` and the `make_version_active` action's answer name the flows that weren't switched
  ([In Home Assistant](home-assistant.md)).
