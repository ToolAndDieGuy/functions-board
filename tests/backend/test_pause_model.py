"""(0.38.0rc11) Pause held to a model, by random sequences.

Reviews kept finding one more order of steps in which an automation came on during a pause, or came back on after a
version said off. This tries the orders instead: two functions that share an automation, every kind of step (the
actions, the Pause switch, the board's choices with Undo and Redo, versions both ways from both sides, an automation
switched by hand, renamed, unavailable, put in or taken out of a function, a restart; (rc14) one deleted and made
again from its copy, one's config put back from a snapshot, one of the other function's that Home Assistant refuses to
switch, a function hidden from the board and shown again; (rc15) one deleted and
made again from a snapshot by its config alone, or by a version of either function, and a copy whose own config is
refused once and made again by trying again; (rc16) one a version or a snapshot makes again only in part, left so while
the rest goes on; (rc17) one a version makes again and can't put in its function; (rc18)
one not finished deleted and made again from the copy of that; (0.38.2) Home Assistant started again, each automation
coming up on or off by chance), and after each step one rule:

    an automation is on exactly when it is wanted on and no function it belongs to is paused
    (one turned on by hand during a pause stays on until the pause ends; after a start, one is wanted as the board left
    it, or where someone switched it since, or it is in no function any more, as it came up)

The model below is that rule and what each step means, on its own: it never asks the engine. Also held, at every step:
nothing comes on for a moment that shouldn't be on; what a dry run said just before is what then happened; what the board is told (pause_state) is what is so; nothing ran
that should have been off; nothing is kept that is settled.

FB_PAUSE_N: how many sequences (300; the weekly run 5,000); FB_PAUSE_SEED: the first; FB_PAUSE_LEN: steps in each.
A failure names its seed and its steps. A new idea for a sequence is a new kind of step here.
"""

from __future__ import annotations

import contextlib
import json
import os
import random

from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import Context, CoreState, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import label_registry as lr
from homeassistant.helpers.entity_component import DATA_INSTANCES
import pytest
from pytest_homeassistant.common import flush_store

from custom_components.functions_board import putback
from custom_components.functions_board.gateway import Refused

from fb_home import edit_auto, soon
from test_blueprints import settle
from test_entities import _call, _home, _look
from test_putback import _snap, _ticks
from test_switching import _add_auto

N, SEED, LEN = (int(os.environ.get(k, d)) for k, d in (("FB_PAUSE_N", "300"), ("FB_PAUSE_SEED", "0"), ("FB_PAUSE_LEN", "8")))
A, B, C = "a1", "a2", "a3"  # A is in both functions, B in Porch, C in Exterior
ALIAS_OF = {A: "Porch on", B: "Porch off", C: "Lamp"}
TICK = {"trigger": "event", "event_type": "model_tick"}
PLAIN, QUEUED, LOADS = {"mode": "single"}, {"mode": "queued"}, {"mode": "single", "initial_state": True}


class Model:
    """What should be so. Automations by their unique id, functions "P" and "E"."""

    def __init__(self) -> None:
        self.members = {"P": {A, B}, "E": {A, C}}
        self.want = {A: True, B: True, C: True}
        self.holds: dict[str, dict[str, int]] = {"P": {}, "E": {}}
        self.by_hand: set[str] = set()
        self.cfg = {A: "plain", B: "plain", C: "plain"}
        self.takes = 0
        self.ops: list[dict] = []
        # (rc18) made again in part, and the functions each was made for: off, and nothing is wanted of it, till all of it
        # is done, or a person turns it on (free: until it is off again, or a pause of a function it is in is asked for)
        self.part: dict[str, set[str]] = {}
        self.free: set[str] = set()
        self.unknown: set[str] = set()  # unavailable, and nothing is wanted of it: what it is can't be told

    def masked(self, m: str) -> list[str]:
        return [f for f in ("P", "E") if self.holds[f] and m in self.members[f]]

    def off_till_done(self, m: str) -> bool:
        return m in self.part and m not in self.free

    def whole(self, m: str) -> None:
        self.part.pop(m, None)
        self.free.discard(m)

    def on(self, m: str) -> bool:
        return self.want[m] and not self.off_till_done(m) and (not self.masked(m) or m in self.by_hand)

    def settle(self) -> None:
        self.by_hand = {m for m in {*self.by_hand, *self.free} if self.masked(m)}
        self.free &= set(self.part)
        for m in self.part:
            if m not in self.free:
                self.want[m] = False

    def take(self, f: str, hold: str) -> int:
        self.takes += 1
        return self.holds[f].setdefault(hold, self.takes)

    def pause(self, f: str, hold: str) -> None:
        self.take(f, hold)
        self.by_hand -= self.members[f]
        self.free -= self.members[f]

    def decide(self, m: str, on: bool) -> None:
        self.want[m] = on
        self.unknown.discard(m)
        if not on:
            self.by_hand.discard(m)
            self.free.discard(m)

    def board(self, f: str, what: str, ons: dict[str, bool]) -> None:
        """One of the board's choices, kept for its Undo."""
        took, released, decided = [], [], []
        if what == "pause":
            if "@person" not in self.holds[f]:
                took = [("@person", self.take(f, "@person"))]
            self.pause(f, "@person")
        else:
            released = list(self.holds[f].items())
            self.holds[f] = {}
            for m, on in ons.items():
                before = None if m in self.unknown else self.want[m]
                if on and self.off_till_done(m):
                    if self.masked(m):
                        continue  # (another function's pause holds it: nothing is decided of it)
                    self.free.add(m)
                self.decide(m, on)
                if before != on:
                    decided.append((m, before, on))
        self.ops.append({"f": f, "took": took, "released": released, "decided": decided, "undone": False})

    def back(self, op: dict) -> None:
        f = op["f"]
        stands = [(m, before, after) for m, before, after in op["decided"] if before is not None and m in self.members[f] and m not in self.unknown and self.want[m] == after]
        let_go = [(h, n) for h, n in op["took"] if self.holds[f].get(h) == n]
        for h, _n in let_go:
            del self.holds[f][h]
        # (0.38.1: a hold is put back as it was, so a choice made before still finds it as it left it)
        taken = [(h, n) for h, n in op["released"] if h not in self.holds[f]]
        self.holds[f].update(taken)
        # one rule: what is still as the choice left it is taken back
        done = [(m, after, before) for m, before, after in stands]
        for m, before, _after in stands:
            self.decide(m, before)
        op.update(took=taken, released=let_go, decided=done, undone=not op["undone"])


async def _setup(hass, tmp_path):
    h = await _home(hass, tmp_path)
    P = h.label
    E = lr.async_get(hass).async_create("Exterior").label_id
    for key in (A, B):
        await edit_auto(h, key, triggers=[TICK], conditions=[], actions=[{"event": "model_ran", "event_data": {"who": key}}], **PLAIN)
    await _add_auto(h, C, {"alias": "Lamp", "triggers": [TICK], "conditions": [], "actions": [{"event": "model_ran", "event_data": {"who": C}}], **PLAIN}, label=False)
    h.board.data = {**h.board.data, "functions": [P, E]}
    h.fns = {"P": P, "E": E}
    h.eid = lambda m: h.reg.async_get_entity_id("automation", "automation", m)
    h.reg.async_update_entity(h.eid(A), labels={P, E})
    h.reg.async_update_entity(h.eid(C), labels={E})
    await _look(h)

    async def ons(states: dict[str, bool]) -> None:
        for m, on in states.items():
            await h.gw.action("automation", "turn_on" if on else "turn_off", {"entity_id": h.eid(m)})
        await settle(hass)

    async def config(m: str, which: dict) -> None:
        cfg = {k: v for k, v in (await h.gw.config_stored("automation", m)).items() if k not in ("mode", "initial_state")}
        await h.gw.config_save("automation", m, {**cfg, **which})
        await settle(hass)

    # the versions: what each automation of the function is on or off as, and which config
    h.vers = {}
    for f, other in (("P", B), ("E", C)):
        for name, a, o, cfg in (("Day", True, True, None), ("Night", False, False, None), ("Mixed", True, False, None), ("Queued", False, True, (other, "queued", QUEUED)), ("Loads", True, True, (other, "loads", LOADS))):
            if cfg:
                await config(cfg[0], cfg[2])
            await ons({A: a, other: o})
            v = await h.switch.save(h.fns[f], name)
            h.vers[f, name] = {"id": v["id"], "ons": {A: a, other: o}, "cfg": {A: "plain", other: cfg[1] if cfg else "plain"}}
            if cfg:
                await config(cfg[0], PLAIN)
    await ons({A: True, B: True, C: True})
    # (rc14) snapshots with each one's config as it is, and saying to come on
    h.snaps = {"plain": await _snap(h)}
    for x in (B, C):
        await config(x, LOADS)
    h.snaps["loads"] = await _snap(h)
    for x in (B, C):
        await config(x, PLAIN)
    await ons({A: True, B: True, C: True})
    # one Home Assistant refuses to switch (a step sets it)
    h.stuck = set()
    real = h.gw.action

    async def action(dom, svc, data, *a, **k):
        if h.stuck & set(data["entity_id"] if isinstance(data["entity_id"], list) else [data["entity_id"]]):
            raise Refused("failed", "Home Assistant wouldn't")
        return await real(dom, svc, data, *a, **k)

    h.gw.action = action
    return h


STEPS = ("pause", "pause", "resume", "resume", "switch", "version", "version", "version", "board", "board", "undo", "undo", "hand", "hand", "rename", "away", "label", "park", "restart", "boot", "boot", "again", "again", "putback", "putback", "hide")


async def _run(hass, tmp_path, seed: int) -> None:  # noqa: C901, PLR0912, PLR0915
    rnd = random.Random(seed)
    h = await _setup(hass, tmp_path)
    m = Model()
    home_of = {f: await h.switch.parking_label(lab, create=True) for f, lab in h.fns.items()}
    # (each sequence tries a few kinds of step, mostly on one function: the orders that go wrong are short ones of the
    # same few kinds, which a pick from all of them each time seldom makes)
    few = {*rnd.sample(sorted(set(STEPS)), 4), rnd.choice(("pause", "board"))}
    kinds = STEPS if rnd.random() < 0.4 else tuple(k for k in STEPS if k in few)
    mostly = rnd.choice(("P", "E", "PE", "PE"))
    # (... and on the same automation, with the same few of the board's choices)
    one = rnd.choice((A, B, C, None, None))
    whats = ("pause", "resume", "all", "version", "apply") if kinds is STEPS else tuple(rnd.sample(("pause", "resume", "all", "version", "apply"), 2))

    def some(able) -> str | None:
        able = sorted(able)
        return one if one in able else rnd.choice(able) if able else None

    trail: list[str] = []
    away: set[str] = set()
    ran: list[str] = []
    came_on: list[str] = []
    hidden: set[str] = set()
    hass.bus.async_listen("model_ran", callback(lambda ev: ran.append(ev.data["who"])))

    @callback
    def tick(ev) -> None:
        # (the moment an automation is seen on, what would make it run happens)
        if ev.data["entity_id"].startswith("automation.") and (s := ev.data.get("new_state")) is not None and s.state == "on" and ((o := ev.data.get("old_state")) is None or o.state != "on"):
            if (e := h.reg.async_get(ev.data["entity_id"])) is not None:
                came_on.append(e.unique_id)
            hass.bus.async_fire("model_tick")

    hass.bus.async_listen("state_changed", tick)

    async def delete(x: str) -> dict:
        """One deleted, its copy kept: what it takes to bring it back."""
        m.by_hand.discard(x)
        gone = {"x": x, "part": m.part.get(x)}
        m.whole(x)
        kid = (await h.switch.delete_item(h.eid(x), cause="item", label=fn))["kept"]
        await settle(hass)
        return {**gone, "kid": kid}

    @contextlib.contextmanager
    def second_fails(x: str, yes: bool):
        """Home Assistant refuses the second save of one: its own config, after it was made off. → its saves"""
        real, saves = h.gw._config_save, []

        async def save(dom, key, cfg):
            if key == x:
                saves.append(cfg)
                if len(saves) == 2:
                    raise Refused("failed", "Home Assistant wouldn't")
            return await real(dom, key, cfg)

        if yes:
            h.gw._config_save = save
        try:
            yield saves
        finally:
            h.gw._config_save = real

    @contextlib.contextmanager
    def label_fails(x: str | None, label: str):
        """Home Assistant refuses to put one in a function."""
        real = h.gw.relabel

        async def relabel(kind, eid, *a, **k):
            if x and eid == h.eid(x) and label in k.get("add", ()):
                raise Refused("failed", "Not that label")
            return await real(kind, eid, *a, **k)

        h.gw.relabel = relabel
        try:
            yield
        finally:
            h.gw.relabel = real

    async def from_copy(gone: dict, twice: bool = False) -> None:
        """Made again from its copy; twice: Home Assistant refuses its own config the first time."""
        x, kid, held = gone["x"], gone["kid"], m.masked(gone["x"])
        try:
            with second_fails(x, twice) as saves:
                res = await h.switch.restore_kept(kid)
            assert not (held and m.cfg[x] == "loads"), f"seed {seed}: {trail}: made again though it would load on"
        except Refused as err:
            assert err.code == "held_load" and held and m.cfg[x] == "loads", f"seed {seed}: {trail}: {err}"
            await soon(h)
            assert h.kept.get(kid) is not None and h.eid(x) is None, trail
            for g in held:
                trail.append(f"resume {g} by a person")
                await _call(hass, "functions_board", "resume", {"function": h.fns[g]}, response=True)
                m.holds[g] = {}
            res = await h.switch.restore_kept(kid)
        if len(saves) == 2:
            trail.append("(its own config refused, and tried again)")
            assert not res["ok"] and h.kept.get(kid) is not None, f"seed {seed}: {trail}: {res}"
            res = await h.switch.restore_kept(kid)
        assert res["ok"] and h.kept.get(kid) is None, f"seed {seed}: {trail}: {res}"
        assert (await h.gw.config_stored("automation", x)).get("initial_state") == {"loads": True, "part": False}.get(m.cfg[x]), f"seed {seed}: {trail}"
        if gone["part"] is not None:
            m.part[x] = gone["part"]  # (a copy of one not finished: so is what is made from it)

    async def said_and_done(f: str, v: dict, only: bool, fails: bool = False) -> str:
        """A version made active by the action, its dry run first: "refused", or what waited."""
        ask = {"function": h.fns[f], "version": v["id"], "on_off_only": only}
        dry = await _call(hass, "functions_board", "make_version_active", {**ask, "dry_run": True}, response=True)
        was = {x: h.reader.is_on(h.eid(x)) if h.eid(x) else None for x in (A, B, C)}
        names = {**{n: x for x, n in ALIAS_OF.items()}, **{h.reader.name_of(h.eid(x)): x for x in (A, B, C) if h.eid(x)}}
        try:
            real = await _call(hass, "functions_board", "make_version_active", ask, response=True)
        except HomeAssistantError as err:
            assert dry["refused"] or away or m.part or fails, (trail, f"the dry run didn't say it would be refused: {err}")
            return "refused" if dry["refused"] else "partly"
        await settle(hass)
        assert not dry["refused"], (trail, f"the dry run said it would be refused: {dry['refused']}")
        now = {x: h.reader.is_on(h.eid(x)) for x in (A, B, C)}
        w = dry["would"]
        for way, on in (("turn_on", True), ("turn_off", False)):
            assert {names[x] for x in w[way]} == {x for x in now if now[x] is on and x in v["ons"] and (was[x] is (not on) or was[x] is None and v["ons"][x] is on)}, (trail, way, w, was, now)
        assert sorted(w.get("wait_for_resume_ids") or []) == sorted(real["waiting_for_resume"]), (trail, w, real)
        assert sorted(x["entity_id"] for x in w["held_elsewhere"]) == sorted(x["entity_id"] for x in real["held_elsewhere"]), (trail, w, real)
        for x in [*real["waiting_for_resume"], *(y["entity_id"] for y in real["held_elsewhere"])]:
            assert h.reader.is_on(x) is not True, (trail, f"{x} was said to wait, and is on")
        return "done"

    for n in range(LEN):
        h.switch._asked.clear()
        h.switch._ctx.clear()
        kind, f = rnd.choice(kinds), rnd.choice(mostly)
        fn, before = h.fns[f], {x: m.on(x) for x in (A, B, C)}
        ran.clear()
        came_on.clear()
        loaded: set[str] = set()
        h.stuck = set()
        if f in hidden and (kind in ("pause", "switch", "version", "board", "park") or kind == "resume" and not m.holds[f]):
            continue  # (nothing on the board or in Home Assistant is asked of one that is hidden, but its Resume)
        # (another function's that Home Assistant refuses to switch just now: nothing this step says is about it)
        other = {"P": C, "E": B}[f]
        if kind in ("pause", "resume", "version", "board") and other not in away and other not in m.members[f] and rnd.random() < 0.4:
            h.stuck = {h.eid(other)}
            trail.append(f"({other} can't be switched)")
        if kind == "hide":
            trail.append(f"{f} {'shown again' if f in hidden else 'hidden'}")
            hidden ^= {f}
            h.board.data = {**h.board.data, "functions": [lab for g, lab in h.fns.items() if g not in hidden]}
            h.hub.refresh()
        elif kind == "again":
            x = some({A, B, C} - away)
            if x is None or not any(x in m.members[g] for g in "PE"):
                continue
            if rnd.random() < 0.6:
                trail.append(f"{x} deleted, and made again from its copy")
                await from_copy(await delete(x), twice=rnd.random() < 0.4)
            else:
                which = rnd.choice(("plain", "loads"))
                trail.append(f"{x} deleted, and its config alone put back from a snapshot ({which})")
                on, held = m.on(x), m.masked(x)
                gone = await delete(x)
                steps = putback.public(await h.board.putback.plan(h.snaps[which]))
                [key] = [s["key"] for s in steps if s["kind"] == "automation" and s["name"] == ALIAS_OF[x]]
                with second_fails(x, rnd.random() < 0.4) as saves:
                    [row] = (await h.board.putback.apply(h.snaps[which], _ticks(steps, [key])))["rows"]
                has = "loads" if which == "loads" and x != A else "plain"  # (A's config never says to come on)
                risky = has == "loads" and bool(held)
                assert (row["state"] == "done") is not (risky or len(saves) == 2), f"seed {seed}: {trail}: {row}"
                if risky:
                    await from_copy(gone)
                elif len(saves) == 2:
                    trail.append("(only in part)")
                    m.part[x], m.cfg[x] = set(), "part"
                else:
                    m.cfg[x] = has
                    m.want[x] = bool(held) or on or has == "loads"
                    loaded = {x}
        elif kind == "putback":
            x = some({B, C} - away)
            if x is None:
                continue
            which = rnd.choice(("plain", "loads"))
            key = next((s["key"] for s in putback.public(await h.board.putback.plan(h.snaps[which])) if s["kind"] == "automation" and s["change"] == "changed" and s["key"].endswith(h.eid(x))), None)
            if key is None:
                continue
            trail.append(f"{x}'s config put back from a snapshot ({which})")
            steps = putback.public(await h.board.putback.plan(h.snaps[which]))
            res = await h.board.putback.apply(h.snaps[which], _ticks(steps, [key]))
            [row] = res["rows"]
            lacks = {g for g in m.part.get(x, ()) if x not in m.members[g]}
            risky = which == "loads" and x not in m.by_hand and x not in m.free and (bool(m.masked(x)) or any(m.holds[g] for g in lacks))
            assert (row["state"] == "done") is not (risky or bool(lacks)), f"seed {seed}: {trail}: {row}"
            assert not risky and not lacks or ("would come on" if risky else "it is made for") in row["why"], f"seed {seed}: {trail}: {row}"
            if lacks and not risky:
                trail.append("(its config alone, and it isn't in the function it was made for)")
            if not risky and not lacks:
                if x in m.part:
                    m.want[x] = True
                    if x in m.free and m.masked(x):
                        m.by_hand.add(x)
                    m.whole(x)
                m.cfg[x] = which
                if which == "loads":
                    if not m.want[x]:
                        m.want[x] = True
                    loaded = {x}
        elif kind in ("pause", "resume"):
            hold = rnd.choice(("m1", "m2", None))
            trail.append(f"{kind} {f} {hold or 'by a person'}")
            try:
                await _call(hass, "functions_board", kind, {"function": fn, **({"hold": hold} if hold else {})}, response=True)
            except HomeAssistantError as err:
                pytest.fail(f"seed {seed}: {trail}: {err}")
            if kind == "pause":
                m.pause(f, hold or "@person")
            elif hold:
                m.holds[f].pop(hold, None)
            else:
                m.holds[f] = {}
        elif kind == "switch":
            on = rnd.random() < 0.5
            eid = next(e.entity_id for e in h.reg.entities.values() if e.domain == "switch" and e.unique_id.endswith("pause") and fn in e.unique_id)
            trail.append(f"the Pause switch of {f} {'on' if on else 'off'}")
            await _call(hass, "switch", "turn_on" if on else "turn_off", {"entity_id": eid})
            if not m.members[f] and not m.holds[f]:
                pass  # (a function with no automation has no Pause switch to turn, unless something holds it)
            elif on:
                m.pause(f, "@person")
            else:
                m.holds[f] = {}
        elif kind in ("version", "board"):
            attended = kind == "board"
            only = bool(away) or rnd.random() < 0.5
            name = rnd.choice(("Day", "Night", "Mixed", "Queued", "Loads"))
            v = h.vers[f, name]
            what = rnd.choice(whats) if attended else "version"
            if attended and what != "apply":
                if away:
                    continue  # (what an unavailable one was before can't be known, so its Undo is its own case)
                trail.append(f"the board: {what} {f}{' ' + name if what == 'version' else ''}")
                res = await h.switch.board_onoff(fn, what, vid=v["id"] if what == "version" else None)
                ons = {x: True for x in m.members[f]} if what == "all" else {x: on for x, on in v["ons"].items() if x in m.members[f]} if what == "version" else {}
                m.board(f, what, ons)
                m.ops[-1]["op"] = res["op"]
            else:
                trail.append(f"{'the board' if attended else 'Home Assistant'}: {name} of {f} {'on and off only' if only else 'whole'}")
                whole = not only
                # (rc15) one of the version's deleted first, so the version makes it again: whose it was still counts
                gone, had = None, None
                if whole and "again" in kinds and rnd.random() < 0.4 and (x := some(set(v["ons"]))) is not None and any(x in m.members[g] for g in "PE"):
                    if x in m.members[f] and rnd.random() < 0.5:
                        # (moved to the other function before it was deleted there: the version makes it for this one)
                        g = {"P": "E", "E": "P"}[f]
                        trail.insert(-1, f"{x} moved from {f} to {g}")
                        h.reg.async_update_entity(h.eid(x), labels=(set(h.reg.async_get(h.eid(x)).labels) - {fn}) | {h.fns[g]})
                        m.members[f].discard(x)
                        m.members[g].add(x)
                        await settle(hass)
                        await soon(h)
                        m.settle()
                        before[x] = before[x] or m.on(x)
                    trail.insert(-1, f"{x} deleted")
                    gone, had = await delete(x), m.cfg[x]
                    m.cfg[x] = None
                # (a whole version puts what it has in the function, and parks what it hasn't)
                holding = {x: [g for g in ("P", "E") if m.holds[g] and (x in m.members[g] or g == f) and not (attended and g == f)] for x in v["ons"]}
                risky = whole and any(m.cfg[x] != c and c == "loads" and holding[x] and x not in m.by_hand for x, c in v["cfg"].items())
                risky = risky or (whole and any(m.cfg[x] != c and c == "loads" and holding[x] and [g for g in holding[x] if x not in m.members[g]] for x, c in v["cfg"].items()))
                fails = gone is not None and rnd.random() < 0.4
                # (or its label is refused: of one made off, or not finished from before, that isn't in the function)
                able = [x for x in v["ons"] if x not in m.members[f] and v["cfg"][x] != "loads" and (holding[x] or not v["ons"][x] if gone and gone["x"] == x else m.off_till_done(x))]
                out = rnd.choice(able) if whole and able and not fails and rnd.random() < 0.6 else None
                with second_fails(gone["x"] if gone else "", fails) as saves, label_fails(out, fn):
                    if attended:
                        try:
                            await h.switch.apply(fn, v["id"], attended=True, onoff_only=only)
                            got = "done"
                        except Refused:
                            got = "refused"
                        if only:
                            attended = False  # (on and off only is asked by Home Assistant alone: it ends no pause)
                    else:
                        got = await said_and_done(f, v, only, fails or out is not None)
                part = gone["x"] if len(saves) == 2 else None
                assert (got == "refused") == risky, f"seed {seed}: {trail}: {got}, and {'it' if risky else 'nothing'} would load on while paused"
                if gone is not None and got == "refused":
                    m.cfg[gone["x"]] = had
                    h.stuck = set()
                    await from_copy(gone)
                if got != "refused":
                    if attended:
                        m.holds[f] = {}
                    if whole:
                        loaded = {x for x, c in v["cfg"].items() if m.cfg[x] != c}
                        m.cfg.update({x: c for x, c in v["cfg"].items() if x != out})
                        for x in m.members[f] - set(v["ons"]):
                            m.members[f].discard(x)
                            if not any(x in m.members[g] for g in "PE"):
                                m.decide(x, False)
                        m.members[f] |= set(v["ons"]) - {out}
                        for x in set(v["ons"]) - {out}:
                            if x in m.free:
                                m.by_hand.add(x)  # (turned on by hand, and finished: still so if something holds it)
                            m.whole(x)
                        if x := out or part:
                            # (made off, and its label or its own config refused, or not finished from before)
                            trail.append(f"({x} only in part{', and not in the function' if out else ''})")
                            m.cfg[x] = "part"
                            if gone and gone["x"] == x:
                                m.part[x] = {f}
                    for x, on in v["ons"].items():
                        if x in m.members[f] and not (whole and x == (out or part)) and not (on and m.off_till_done(x)):
                            m.decide(x, on)
        elif kind == "undo":
            able = [op for op in m.ops if "op" in op]
            if not able or away or hidden:
                continue
            op = rnd.choice(able)
            way = "redo" if op["undone"] else "undo"
            trail.append(f"{way} of the board's choice {m.ops.index(op) + 1}")
            h.switch.board_onoff_check(op["op"], way)
            await h.switch.board_onoff_back(op["op"], way)
            m.back(op)
        elif kind == "hand":
            x = some({A, B, C} - away)
            if x is None:
                continue
            on = rnd.random() < 0.6
            trail.append(f"{x} turned {'on' if on else 'off'} by hand")
            if on != m.on(x):
                m.want[x] = on
                if on and x in m.part:
                    m.free.add(x)
                if on and m.masked(x):
                    m.by_hand.add(x)
                if not on:
                    m.by_hand.discard(x)
                    m.free.discard(x)
            await _call(hass, "automation", "turn_on" if on else "turn_off", {"entity_id": h.eid(x)})
        elif kind == "rename":
            x = some({A, B, C} - away)
            if x is None:
                continue
            trail.append(f"{x} renamed")
            h.reg.async_update_entity(h.eid(x), new_entity_id=f"automation.renamed_{n}_{x}")
        elif kind == "away":
            x = some({A, B, C})
            if x in away:
                trail.append(f"{x} back")
                away.discard(x)
                m.unknown.discard(x)
                loaded = {x}
                ent = hass.data[DATA_INSTANCES]["automation"].get_entity(h.eid(x))
                ent._attr_available = True
                ent.async_write_ha_state()
            else:
                trail.append(f"{x} unavailable")
                away.add(x)
                if not m.masked(x):
                    m.unknown.add(x)
                ent = hass.data[DATA_INSTANCES]["automation"].get_entity(h.eid(x))
                ent._attr_available = False
                ent.async_write_ha_state()
        elif kind == "label":
            x = some({A, B, C})
            e = h.reg.async_get(h.eid(x))
            inside = fn in e.labels
            if not inside and any(lab not in h.fns.values() for lab in e.labels):
                continue  # (parked: it is put back from Home health)
            trail.append(f"{x} {'taken out of' if inside else 'put in'} {f}")
            h.reg.async_update_entity(h.eid(x), labels=(set(e.labels) - {fn}) if inside else {*e.labels, fn})
            (m.members[f].discard if inside else m.members[f].add)(x)
        elif kind == "park":
            parked = [e.unique_id for e in h.reg.entities.values() if e.domain == "automation" and e.unique_id in (A, B, C) and f in home_of and home_of[f] in e.labels]
            only_here = [x for x in m.members[f] if not any(x in m.members[g] for g in "PE" if g != f) and x not in away]
            if parked and rnd.random() < 0.6:
                x = some(parked)
                trail.append(f"{x} put back in {f}")
                await h.switch.unpark(fn, h.eid(x))
                m.members[f].add(x)
            elif only_here:
                x = some(only_here)
                trail.append(f"{x} parked")
                await h.switch.park(fn, h.eid(x), who=h.reader.who(h.eid(x)))
                m.members[f].discard(x)
                m.decide(x, False)
            else:
                continue
        elif kind == "boot":
            if away:
                continue
            p, came = h.board.pause, {x: rnd.random() < 0.5 for x in (A, B, C)}
            trail.append(f"Home Assistant started: up come {', '.join(x for x in came if came[x]) or 'none'}")
            await flush_store(p.store.store)
            p.stop()
            hass.set_state(CoreState.starting)
            await p.async_load()
            p.start()
            left = {e.unique_id: on for rid, on in p.data["last"].items() if (e := p._entry(rid)) is not None and any(e.unique_id in m.members[g] for g in "PE") or e is not None and e.labels & set(home_of.values())}
            for x, on in came.items():
                ent = hass.data[DATA_INSTANCES]["automation"].get_entity(h.eid(x))
                ent.async_set_context(Context())  # (one loaded anew has none of what switched it before)
                ent._attr_available = False
                ent.async_write_ha_state()
                await (ent.async_turn_on() if on else ent.async_turn_off())
                ent._attr_available = True
                ent.async_write_ha_state()
                if not on and x in m.free and not m.masked(x):
                    m.free.discard(x)  # (not finished, and it came up off)
                if not m.masked(x) and not m.off_till_done(x):
                    m.want[x] = left.get(x, on)
            hass.set_state(CoreState.running)
            hass.bus.async_fire(EVENT_HOMEASSISTANT_STARTED)
            m.ops.clear()
        else:
            trail.append("a restart")
            p = h.board.pause
            # (rc17: from what is on the disk once its own writes are done, which must be what it had in memory)
            was = json.dumps(p.data, sort_keys=True)
            await flush_store(p.store.store)
            await p.async_load()
            assert json.dumps(p.data, sort_keys=True) == was, f"seed {seed}: {trail}: on the disk"
            m.ops.clear()
        h.stuck = set()
        await settle(hass)
        await soon(h)
        h.hub.refresh()  # (the entities look a moment later; the Pause switch must know the function it is of)
        m.settle()
        why = f"seed {seed}: " + " · ".join(trail)
        for x in (A, B, C):
            if x not in away:
                assert h.reader.is_on(h.eid(x)) is m.on(x), f"{why} → {x} is {'on' if h.reader.is_on(h.eid(x)) else 'off'} (wanted {m.want[x]}, held by {m.masked(x)}, by hand {x in m.by_hand})"
        # (0.38.2) how the board left one is how it still is, or it is forgotten
        for rid, on in h.board.pause.data["last"].items():
            if (e := h.board.pause._entry(rid)) is not None and (x := e.unique_id) not in away and not m.masked(x) and not m.off_till_done(x):
                assert h.reader.is_on(e.entity_id) is on, f"{why} → {x} was left {'on' if on else 'off'} by the board, isn't so, and that is still kept"
        for x in () if kind == "boot" else set(ran) - away:  # (one only made unavailable here still listens; as Home Assistant starts, what it loads on is on for a moment)
            assert before[x] or m.on(x) or m.cfg[x] == "loads" and not m.masked(x) or x in loaded and kind == "away", f"{why} → {x} ran while held off"
        for x in () if kind == "boot" else set(came_on) - away:
            # (one nothing holds whose own config says to come on does, as Home Assistant loads it, before it is turned off)
            assert before[x] or m.on(x) or m.cfg[x] == "loads" and not m.masked(x) or x in loaded and kind == "away", f"{why} → {x} came on for a moment while held off"
        state = h.board.pause.state()
        for g, lab in h.fns.items():
            if g in hidden and not m.holds[g]:
                assert lab not in state, why
                continue
            view = state.get(lab) or {"paused": False, "holds": [], "waiting": [], "members": []}
            assert view["holds"] == list(m.holds[g]) or sorted(view["holds"]) == sorted(m.holds[g]), f"{why} → {g} held by {view['holds']}"
            assert view["paused"] is bool(m.holds[g]), why
            waits = {h.eid(x) for x in m.members[g] if m.masked(x) and m.want[x] and x not in m.by_hand and x not in away}
            assert {x for x in view["waiting"] if h.reader.is_on(x) is not None} == waits, f"{why} → {g} waits for {view['waiting']}"
        kept_on = {h.reg.async_get(h.eid(x)).id for x in {*m.by_hand, *m.free}}
        assert set(h.board.pause.data["exempt"]) == kept_on, f"{why} → left on by hand: {h.board.pause.data['exempt']}, not {m.by_hand}"
        for rid in h.board.pause.data["wants"]:
            e = h.board.pause._entry(rid)
            assert e is not None and (m.masked(e.unique_id) or e.unique_id in away) and not m.off_till_done(e.unique_id), f"{why} → kept for {e and e.entity_id}, which nothing holds"


@pytest.mark.parametrize("seed", range(SEED, SEED + N))
async def test_a_pause_holds_whatever_the_order(hass, tmp_path, seed: int) -> None:
    await _run(hass, tmp_path, seed)
