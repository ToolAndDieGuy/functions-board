"""Who is told first (0.39.0b16, found by cutting random histories: tests/backend/test_cut.py).

Home Assistant tells everybody who listens to a thing of it one after the other, and each does at once what it does: a helper worked out from a door is on
before an automation that starts on that door asks for it, or isn't yet. Whoever began to listen first is told first. That is known of most: helpers are set
up before the automations are, and of two automations the one that has been on for longer is first. But Home Assistant listens anew for a template each time
it turns out to go by other things than before ("the door is open and somebody is home" goes by the door alone while that is shut), and then it is the last
in line: at home, which of them is first hangs on what has happened since Home Assistant started.

So where a run asks for something in the very moment that it changes, both told of the same thing, and which comes first can't be told, that is said, and what
comes after isn't known."""

from __future__ import annotations

from typing import Any

from homeassistant.core import valid_entity_id
from homeassistant.helpers import event
from homeassistant.helpers.entity_component import DATA_INSTANCES
from homeassistant.helpers.template import Template
from jinja2 import TemplateError, nodes

from .unsure import CHANGED, NEVER, UPDATED


def goes_by(template: Template) -> tuple[set[str], set[str]]:
    """The entities a template names: those it reads each time, and those it reads only as others are."""
    always: set[str] = set()
    at_times: set[str] = set()

    def walk(node: Any, sometimes: bool) -> None:
        said = node.value if isinstance(node, nodes.Const) else _dotted(node) if isinstance(node, nodes.Getattr) else None
        if isinstance(said, str) and valid_entity_id(said):
            (at_times if sometimes else always).add(said)
            return
        first = {nodes.And: ("left",), nodes.Or: ("left",), nodes.CondExpr: ("test",), nodes.If: ("test",), nodes.For: ("iter",), nodes.Macro: ()}.get(type(node))
        for name, value in node.iter_fields():
            for x in value if isinstance(value, list) else [value]:
                if isinstance(x, nodes.Node):
                    walk(x, sometimes or (first is not None and name not in first))

    try:
        walk(template._env.parse(template.template), False)  # noqa: SLF001
    except TemplateError:  # (it says so where it is worked out)
        pass
    return always, at_times - always


def _dotted(node: Any) -> str | None:
    """states.sensor.hall is sensor.hall."""
    of = node.node
    return f"{of.attr}.{node.attr}" if isinstance(of, nodes.Getattr) and isinstance(of.node, nodes.Name) and of.node.name == "states" else None


class Telling:
    """One thing that everybody is being told of."""

    __slots__ = ("asked", "by")

    def __init__(self) -> None:
        self.by: dict[str, str] = {}  # what has changed meanwhile → whose doing that is: a helper's own, or an automation's
        self.asked: dict[str, set[str]] = {}  # what was asked for → by whose runs


class Turns:
    """Of a stage: who is told before whom, as far as that is known."""

    def __init__(self, stage: Any) -> None:
        self.stage = stage
        self.now: Telling | None = None
        self.own: dict[str, list[Any]] = {}  # an automation → what listens for its templates
        self.there: dict[int, Any] = {}  # those there were as the scenario began
        self.times: dict[str, Any] = {}  # ... and which of an entity's times weren't known then
        self.said: set[tuple[str, str]] = set()
        self.named: dict[int, tuple[set[str], set[str]]] = {}

    def _listeners(self, who: str) -> list[Any]:
        if who.startswith("automation."):
            return [one for one in self.own.get(who, ()) if one._track_state_changes is not None]  # noqa: SLF001
        comp = self.stage.hass.data[DATA_INSTANCES].get(who.partition(".")[0])
        one = getattr(comp.get_entity(who), "_template_result_info", None) if comp else None
        return [] if one is None or one._track_state_changes is None else [one]  # noqa: SLF001

    def begins(self) -> None:
        """The scenario does: whoever listens now has done so for longer than whoever does from here on."""
        self.times = {e: dict(t) for e, t in self.stage.rec.times.items()}
        for who in (*self.own, *self.stage.feeds.rules):
            for one in self._listeners(who):
                self.there[id(one)] = one
                one._track_state_changes.anew = ()  # noqa: SLF001

    def _anywhere(self, who: str, other: str) -> bool:
        """May it have come to be the last in line since that other one began to listen? (Set up anew here, it is.)"""
        rec, began = self.stage.rec, self.stage.began
        st = self.stage.hass.states.bare(other)
        since = NEVER if st is None or CHANGED in rec.times.get(other, {}) else st.last_changed.timestamp()
        for one in self._listeners(who):
            # (it may be that it goes by others from this very moment on)
            if id(one) not in self.there or any(told is not self.now for told in one._track_state_changes.anew):  # noqa: SLF001
                continue
            for told in one._track_templates:  # noqa: SLF001
                always, at_times = self.named.get(id(told)) or self.named.setdefault(id(told), goes_by(told.template))
                if at_times and any((x := began.get(e)) is None or UPDATED in self.times.get(e, {}) or x.last_updated.timestamp() >= since for e in always | at_times):
                    return True
        return False

    def _known(self, by: str, who: str) -> bool:
        return not self._anywhere(by, who) and not (by.startswith("automation.") and self._anywhere(who, by))

    # ---- while everybody is told of one thing
    def changed(self, eid: str) -> None:
        if (now := self.now) is None:
            return
        by = eid if eid in self.stage.feeds.rules else self._run()
        if by is None:
            return
        now.by[eid] = by
        for who in now.asked.get(eid, ()):
            if who != by and not self._known(by, who):
                self._either(who, eid)

    def asked(self, eid: str) -> None:
        if (now := self.now) is None or (who := self._run()) is None:
            return
        now.asked.setdefault(eid, set()).add(who)
        if (by := now.by.get(eid)) is not None and by != who and not self._known(by, who):
            self._either(who, eid)

    def _run(self) -> str | None:
        """Whose run this is, if it began by what is being told. (One that waited goes on once everybody was told.)"""
        run = self.stage.rec.run_now()
        return run.key if run is not None and run.told is self.now else None

    def _either(self, who: str, eid: str) -> None:
        rec = self.stage.rec
        if (who, eid) not in self.said:
            self.said.add((who, eid))
            rec.add("note", who, code="order", what=eid, gap="order", warn=True)
        rec.doubt()


def install() -> None:
    """Hang on to Home Assistant listening anew for a template. Once, in the bench's process."""
    listens = event._TrackStateChangeFiltered._setup_entities_listener  # noqa: SLF001

    def listen(self: Any, *args: Any) -> None:
        listens(self, *args)
        stage = self.hass.data.get("bench")
        self.anew = (*getattr(self, "anew", ()), stage.turns.now if stage is not None else None)

    event._TrackStateChangeFiltered._setup_entities_listener = listen  # type: ignore[method-assign]  # noqa: SLF001
