# Map

How your functions depend on each other. Open **Map** in the left column (it is there once you have two functions).

- [What an arrow means](#what-an-arrow-means)
- [What feels a change](#what-feels-a-change)
- [What it reads](#what-it-reads)

## What an arrow means

An arrow from one function to another means that something the first does is something the second goes by. For example, *Leaving
home* turns on *Away*, and *Heating* starts from *Away*. An arrow is there when an automation or script of the first:

- changes an entity that an automation of the second starts from or asks about, by itself, through an area, or through a group;
- changes something a template sensor or other helper is worked out from, and the second goes by that;
- fires an event the second listens for;
- runs, turns on or turns off an automation or script of the second.

A solid arrow starts something there. A dashed one is only asked about: a condition reads it.

Pick an arrow, in the picture or the list, to see exactly what makes it: which automation sets what, and which goes by it. Pick a
function to see what it goes by and what it does for others. Each automation's name opens it in its function.

Two functions that only read the same sensor don't depend on each other, so there is no arrow. Two that both set the same thing,
with neither going by it, are listed under **Set by two functions**.

## What feels a change

**What feels a change to** takes an entity and shows every function that would notice if it changed, failed or was removed: those
that go by it, those that go by what those do, and so on, each with the way there. Under it is everything that names the entity.

## What it reads

Your automations and scripts as they are now, and what your helpers read. A value worked out by a template while an automation runs
can't be known, so a connection made only that way isn't shown. If something couldn't be read, the page says what. It changes
nothing.
