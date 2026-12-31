# Map

How your functions depend on each other. Open **Map** in the left column (it is there once you have two functions).

The map is the page, as a function's board is: the picture under one bar, on a phone too. What is said in words is in the
drawer beside it (a sheet under it on a phone). Pick a function, an arrow or a shared setting and the drawer opens on it;
**List** in the bar opens every connection in words, what two functions both set, and what the arrows mean. Close the
drawer (✕ or Escape) and what was picked is let go. On a phone the Map opens on its List; the picture is behind it.

- [What an arrow means](#what-an-arrow-means)
- [A big home](#a-big-home)
- [What a change reaches](#what-a-change-reaches)
- [What it reads](#what-it-reads)

## What an arrow means

An arrow from one function to another means that something the first does is something the second is triggered by, checks or
is run by: the same words as on a function's board. For example, *Leaving home* turns on *Away*, and *Away* triggers
*Heating*. An arrow is there when an automation or script of the first:

- changes an entity that triggers an automation of the second or that one checks, by itself, through an area, or through a group;
- changes something a template sensor or other helper is worked out from, and the second reads that;
- fires an event the second listens for;
- runs, turns on or turns off an automation or script of the second.

The arrows are drawn as [on a function's board](board.md#how-the-arrows-are-worked-out), and mean the same:

- **Orange**, with a dot where it leaves: it starts something there.
- **Green**: it runs an automation or script there, or turns one on or off.
- **Gray and dashed**: it is only checked; a condition reads it.

There is one arrow for each of these between two functions. One that stands for several things is thicker, with their number at its end.
Crossings hop, a dot is where one line splits, and a run going back carries its arrowhead along the way. **Curved arrows** and what
lights up around a function you pick (how far, and which way) follow your [Arrows menu](board.md#the-arrows-menu).

Pick an arrow, in the picture or in **List**, to see exactly what makes it: which automation changes what, and which reads it. Pick a
function to see what it reads of others and what it does for them. Each automation's name opens it in its function.

Two functions that only read the same sensor don't depend on each other, so there is no arrow. Two that both set the same thing,
with neither reading it, are listed under **Changed by two functions** in **List**.

What a function's box says is counted from the arrows drawn at it: how many come in and go out, and how many shared
settings it reads ("Reads 1 shared setting").

## A big home

**−**, **+** and the percentage between them bring the picture nearer or further; the percentage puts it back to what fits. Drag the
picture to move it; Ctrl and the wheel bring it nearer where the pointer is.

Something two or more functions set and several read (a mode like *Away* that more than one function turns on) is drawn
once, as a node of its own with a dashed edge: an arrow from each function that sets it, and one to each that reads it.
Pick it to see every function a change to it would reach.
With more than a dozen connected functions the whole map is many lines, so picking a function shows **This and what it
touches**: that function, its arrows, and the functions at their other ends. **The whole map** is beside it. What is picked stays in sight in the room the drawer leaves.

## A setting several functions read

A helper you set yourself (a number, a date or time, a switch, a choice, a text) that automations of **two or more
functions** read, and that no automation sets, is a **shared setting**: one value that tunes several functions at once.
It is on the map as a node of its own with a dotted edge, "A setting · 3 read it", with an arrow to each function that
reads it. A function that nothing else joins to the others is on the picture for that reason alone. **Shared settings** in
**List** has them in words, whether or not any function depends on another.

Pick it. A number or a date and time has a control there, under how many functions it is for (**Live setting · 3 functions**), with
the helper's own limits and unit: it is set right away, for every function that reads it, as one step you can undo. A switch, a choice or a text says what it is now and
where it is changed: in Home Assistant, or from a dashboard. One that is unavailable, or isn't there any more, says so, and has
no control until it is back. Under it is **What uses it**, function by function, with what each automation does with it: *Heat down
checks it*.

To turn a fixed value into such a setting, use [Make this a setting](edit.md#make-this-a-setting) in Edit on each value
that should follow it.

## What a change reaches

**See what a change reaches**, at the top of **List**, takes an entity and shows every function that would notice if it changed, failed or
was removed. **What uses it** is what names it, by function, with a word for each: *is triggered by it*, *checks it*, *changes it*.
**Reached through something else** is apart: the functions that go by what those change, and so on, each with the way there. That is what
a change could lead to, as your automations are written. It is not what has happened; [History](debugging.md#history) is.

## What it reads

Your automations and scripts as they are now, and what your helpers read. A value worked out by a template while an automation runs
can't be known, so a connection made only that way isn't shown. If something couldn't be read, the page says what, over the
picture and over the **List**, and never that there is no connection: there is none in what could be read. It changes
nothing, with one exception you ask for: the value of a shared setting, set where you change it.
