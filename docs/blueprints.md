# Blueprints

Five blueprints put the functions' entities and actions to work without writing an automation. Each makes an
automation from a few choices in Home Assistant's own editor.

**On the board, Blueprints** in the left column lists them, each with what it does. **Import into Home Assistant**
opens Home Assistant's own import with the blueprint as it is for the version of the board you have (then **Create
automation** on it); **Download** saves the file; **Show the YAML** shows it. Each shows what it is for first, the
rest under **More about it**. The import links below do the same from
this page.

- [A version while something is on](#a-version-while-something-is-on)
- [Pause functions while something is on](#pause-functions-while-something-is-on)
- [Home and away](#home-and-away)
- [Tell me when a switch fails or something goes missing](#tell-me-when-a-switch-fails-or-something-goes-missing)
- [A snapshot every night](#a-snapshot-every-night)

## Importing one

Each section below has an **Import** link. It opens your Home Assistant's blueprint import with the blueprint's
address filled in (it asks which Home Assistant if you have several). Or, in Home Assistant: **Settings → Automations
& scenes → Blueprints → Import blueprint**, and paste the address shown. Then **Create automation** from it.

A blueprint imported once keeps working when the integration is updated. To take a newer one, re-import it from
its address (Home Assistant's blueprint list offers this under the blueprint's menu). **Re-import any you took before
0.38.0rc8**: the newer ones keep their own hold on a pause (below) and do nothing when run by hand with their entity
neither on nor off.

A blueprint asks for a function as a label: pick the function's label (a label that isn't a function on the board,
such as one hidden from it, is refused and nothing changes). It asks for a version by its name, typed as you saved it
(capitals don't matter), or its ID: Home Assistant has no picker for versions. A name is the version named so now:
two versions of a function can't share a name, but a deleted version's name can be given to a new one, which the
blueprint then makes active. To always mean one version, give its ID (the function's Version entity lists them in its
`version_ids` attribute).

Run by hand (**Run actions** in Home Assistant), each does what fits now: the entity's state, or who is home. With
the entity unavailable, or nobody known to be home or away, it does nothing.

An entity that was unavailable for a while (Home Assistant restarted, a device dropped off) and is back counts as having
just turned on or off, so the blueprint does again what fits. That is on purpose: whatever happened while nobody was
listening is caught up with, and where nothing did, there is nothing to change.

## A version while something is on

Makes one saved version of a function active while an entity is on, and another while it is off. The entity can be:

- a **schedule** helper (summer and winter, weekdays and weekends);
- a workday sensor;
- a guest-mode toggle;
- anything else that is on or off.

**Only turn automations on and off** switches only which automations are on, and changes nothing else.

[Import](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2FToolAndDieGuy%2Ffunctions-board%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Ffunctions_board%2Fversion_while_on.yaml) · `https://github.com/ToolAndDieGuy/functions-board/blob/main/blueprints/automation/functions_board/version_while_on.yaml`

## Pause functions while something is on

Pauses functions while an entity is on, and resumes them when it is off: a maintenance toggle, a guest mode, a
vacation switch. It is the board's own [Pause](home-assistant.md#pause): what was on is turned off and
remembered, and only that is turned back on. It works in Organize only.

It holds the pause as itself: turned off, it lets go of its own hold only, so a function a person paused, or another
automation still holds, stays paused until they let go too. Two of these on one function (maintenance and vacation,
say) resume it only when both are off, in either order. Resume on the board or the function's Pause switch ends
every hold. It pauses a function whose automations are all off too: whatever is made active meanwhile waits.

[Import](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2FToolAndDieGuy%2Ffunctions-board%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Ffunctions_board%2Fpause_while_on.yaml) · `https://github.com/ToolAndDieGuy/functions-board/blob/main/blueprints/automation/functions_board/pause_while_on.yaml`

## Home and away

Puts your functions into their away versions when everyone has left, and into their home versions when someone is
home. For each, list the functions and the version each takes: together, they are a set of versions across
functions, applied at once. Functions can also be paused while away and resumed on return, and each set can turn on
scenes and run actions of your own.

- **Presence**, one thing or several:
  - `zone.home`: away when nobody is in it;
  - a person, a device tracker or a group of people: away when not home (at work counts as away);
  - a toggle or binary sensor: away when off.

  With several (each person of the house, say), it is away only when **every one** of them is gone, and home as soon
  as any one is. One that is unknown or unavailable isn't counted as gone, so a phone that drops off doesn't empty
  the house.
- **Scenes when away**, **Scenes when home**: scenes turned on after the versions (and the pause).
- **Then do, when away**, **Then do, when home**: any actions, run last: a script, a notification, a lock. Arriving
  while the away actions still run stops them there.
- **Away after** (10 minutes to start) and **Home after** keep a quick trip to the mailbox from switching
  everything.
- Each version is made active as from the function's Version entity: whole or refused, with what was there saved
  first. One that fails doesn't stop the rest; its function's Changes entity says why, and
  [Tell me](#tell-me-when-a-switch-fails-or-something-goes-missing) can send it to your phone.
- A function both switched and paused while away is switched, then paused. Coming home, it is resumed, then switched.
  Its pause is held as this automation's own: coming home never ends a pause a person, or a maintenance switch,
  still holds.
- Arriving while the away set is still being applied stops it there and applies the home set (a switch already under
  way finishes first).
- Run the automation by hand to apply whichever set fits now.
- **Only turn automations on and off** keeps every switch to which automations are on. Then Organize only is enough,
  and no auto-saves are made.

To make the sets: set each function up as you want it while away and save it as a version (say **Away**), the same
for **Home**, then list them in the blueprint.

[Import](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2FToolAndDieGuy%2Ffunctions-board%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Ffunctions_board%2Fhome_away.yaml) · `https://github.com/ToolAndDieGuy/functions-board/blob/main/blueprints/automation/functions_board/home_away.yaml`

## Tell me when a switch fails or something goes missing

Tells you when making a version active fails, whoever asked (the board, a dashboard, a voice command, an
automation). It can also tell you when a function's automations or scripts start using something that is gone. Pick
the functions' **Changes** entities, and their **Missing references** entities if you want those too.

By default it makes a persistent notification. Change **What to do** to send one to your phone; it can use
`{{ title }}` and `{{ message }}`. A Missing references entity turned on in the first minutes after a restart
isn't said (it is the first look, not something new).

[Import](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2FToolAndDieGuy%2Ffunctions-board%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Ffunctions_board%2Ftell_me.yaml) · `https://github.com/ToolAndDieGuy/functions-board/blob/main/blueprints/automation/functions_board/tell_me.yaml`

## A snapshot every night

Takes a [snapshot](snapshots.md) of the whole home every night (03:00 to start). The board takes one before each
change it makes itself; this one also catches what was changed in Home Assistant's own editors. It is kept with the
snapshots taken before a change, and a night with nothing changed keeps none.

[Import](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2FToolAndDieGuy%2Ffunctions-board%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Ffunctions_board%2Fnightly_snapshot.yaml) · `https://github.com/ToolAndDieGuy/functions-board/blob/main/blueprints/automation/functions_board/nightly_snapshot.yaml`
