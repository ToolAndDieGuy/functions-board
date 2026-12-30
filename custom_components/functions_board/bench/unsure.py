"""What nobody here can know, as Home Assistant is handed it (0.39.0b16): whoever reads it is noted, however it is read.

A scenario goes by things some of which aren't known: what a device made of a call, an attribute that was too long to keep, since when a lamp has been
on. Home Assistant reads them in more ways than anyone thinks of: one key of an entity's attributes, their names, how many there are, all of
them as text; a time held against another, taken from one, as a number of seconds. So this isn't a list of the ways known to be used. What is
handed out here answers for every way its kind has (tests/backend/test_unsure.py asks Python which those are), and none is let through unseen.

    Watched   a mapping of which some keys, or all of it, aren't known
    Since     a time something was so by at the latest: it may have been long before. Held against another it is as sure as that allows: on for a
              minute that anyone saw is on for thirty seconds, whatever was before it. (Gap, Amount: what is worked out from one, by the same rule)
    Unsure    an entity's state, with both in it

What was read is told by its name: an attribute's, '' the state, '@last_changed' a time (TIMES), or None for all there is."""

from __future__ import annotations

from collections.abc import Callable, Mapping
import datetime as dt
import operator
from typing import Any

from homeassistant.core import State
from homeassistant.helpers.template.context import template_cv
from homeassistant.util.read_only_dict import ReadOnlyDict

type Look = Callable[[str | None], None]
# the times an entity has, by names that no attribute of one has: since when its state is so, and when anything of it last was another
TIMES = CHANGED, UPDATED, REPORTED = "@last_changed", "@last_updated", "@last_reported"


class Watched(ReadOnlyDict):  # type: ignore[misc]
    """A mapping, and whoever reads it is noted: one key by its name, and all else as all of it."""

    __slots__ = ("_look",)

    def __init__(self, values: Mapping[str, Any], look: Look) -> None:
        super().__init__(values)
        self._look = look

    def __getitem__(self, key: Any) -> Any:
        self._look(key if isinstance(key, str) else None)
        return super().__getitem__(key)

    def get(self, key: Any, default: Any = None) -> Any:
        self._look(key if isinstance(key, str) else None)
        return super().get(key, default)

    def __contains__(self, key: Any) -> bool:
        self._look(key if isinstance(key, str) else None)
        return super().__contains__(key)

    # (the same one is the same one, whatever is in it: Home Assistant's trace asks that of each variable at every step)
    def __eq__(self, other: object) -> bool:
        if other is self:
            return True
        self._look(None)
        return bool(super().__eq__(other))

    def __ne__(self, other: object) -> bool:
        return not self == other

    __hash__ = None  # type: ignore[assignment]

    def __reduce_ex__(self, _: Any) -> Any:
        return (ReadOnlyDict, (dict(self),))

    def __reduce__(self) -> Any:
        return self.__reduce_ex__(2)

    def __copy__(self) -> Any:
        return ReadOnlyDict(dict(self))


def _whole(name: str) -> Any:
    plain = getattr(dict, name)

    def read(self: Watched, *args: Any, **kwargs: Any) -> Any:
        self._look(None)
        return plain(self, *args, **kwargs)

    read.__name__ = name
    return read


def _aloud() -> bool:
    """Is a template being worked out? One can go by a thing written out as text; Home Assistant itself does that only to name its own jobs and in its
    log, which nothing goes by."""
    return template_cv.get() is not None


def _written(self: Watched) -> str:
    if _aloud():
        self._look(None)
    return dict.__repr__(self)


Watched.__repr__ = _written  # type: ignore[method-assign]
for _name in ("__iter__", "__len__", "__reversed__", "__or__", "__ror__", "keys", "items", "values", "copy"):
    setattr(Watched, _name, _whole(_name))


# ---- a time something was so by, and what is worked out from one
def _held(op: str, value: float, side: int, other: float, look: Look, what: str) -> bool:
    """value op other, of a value that is this at least (side 1) or at most (-1). Where that settles it, it is known; else it is noted, and goes by what it was seen as."""
    by = getattr(operator, op)(value, other)
    above = side > 0 and (value > other or (value == other and op in ("ge", "lt")))
    below = side < 0 and (value < other or (value == other and op in ("le", "gt")))
    if not (above or below):
        look(what)
    return bool(by)


class _Side:
    """What the three have in common: which way what isn't known goes, and whom to tell."""

    side: int
    look: Look
    what: str

    def _with(self, value: Any, side: int) -> Any:
        """The same of something worked out from it."""
        cls = Amount if isinstance(value, (int, float)) else Gap if isinstance(value, dt.timedelta) else Since
        return cls.of(value, self.look, self.what, side)

    def _number(self) -> float:
        raise NotImplementedError

    def _against(self, op: str, other: Any) -> Any:
        n = other if isinstance(other, (int, float)) else other.total_seconds() if isinstance(other, dt.timedelta) else other.timestamp() if isinstance(other, dt.datetime) else None
        if other is self:
            return op in ("eq", "le", "ge")
        if n is None or type(n) is Amount:  # (two of which neither is known)
            self.look(self.what)
            return getattr(self._plain(), f"__{op}__")(other._plain() if isinstance(other, _Side) else other)
        return _held(op, self._number(), self.side, n, self.look, self.what)

    def _plain(self) -> Any:
        raise NotImplementedError


def _seen(cls: type, *known: str) -> None:
    """Every other way there is to read one of these: noted, and answered as what it was seen as."""
    base = cls.__mro__[2]
    for name in dir(base):
        if name in vars(cls) or name in known or name in dir(object) and name not in ("__str__", "__repr__", "__format__", "__hash__", "__reduce__", "__reduce_ex__") or name in ("fromtimestamp", "utcfromtimestamp", "now", "utcnow", "today", "combine", "strptime", "fromisoformat", "fromisocalendar", "fromordinal", "fromhex", "from_number", "min", "max", "resolution", "__getformat__"):
            continue
        attr = getattr(base, name)
        if callable(attr):
            def read(self: Any, *args: Any, _name: str = name, **kwargs: Any) -> Any:
                self.look(self.what)
                return getattr(self._plain(), _name)(*args, **kwargs)

            setattr(cls, name, read)
        else:
            setattr(cls, name, property(lambda self, _name=name: (self.look(self.what), getattr(self._plain(), _name))[1]))


def _compares(cls: type) -> None:
    for op in ("lt", "le", "gt", "ge", "eq", "ne"):
        setattr(cls, f"__{op}__", lambda self, other, _op=op: self._against(_op, other) if isinstance(other, (int, float, dt.timedelta, dt.datetime)) else NotImplemented)


class Amount(_Side, float):
    """A number of seconds that is this at least, or at most."""

    @classmethod
    def of(cls, value: float, look: Look, what: str, side: int) -> Amount:
        out = cls(value)
        out.side, out.look, out.what = side, look, what
        return out

    def _plain(self) -> float:
        return float.__add__(self, 0.0)

    _number = _plain

    def _by(self, name: str, other: Any, side: int) -> Any:
        if type(other) not in (int, float):
            self.look(self.what)
            return getattr(self._plain(), name)(other._plain() if isinstance(other, _Side) else other)
        return self._with(getattr(self._plain(), name)(other), side)

    def __add__(self, x: Any) -> Any:
        return self._by("__add__", x, self.side)

    def __radd__(self, x: Any) -> Any:
        return self._by("__radd__", x, self.side)

    def __sub__(self, x: Any) -> Any:
        return self._by("__sub__", x, self.side)

    def __rsub__(self, x: Any) -> Any:
        return self._by("__rsub__", x, -self.side)

    def _scaled(self, name: str, x: Any) -> Any:
        return self._by(name, x, self.side if type(x) in (int, float) and x > 0 else -self.side)

    def __mul__(self, x: Any) -> Any:
        return self._scaled("__mul__", x)

    def __rmul__(self, x: Any) -> Any:
        return self._scaled("__rmul__", x)

    def __truediv__(self, x: Any) -> Any:
        return self._scaled("__truediv__", x)

    def __floordiv__(self, x: Any) -> Any:
        return self._scaled("__floordiv__", x)

    def __neg__(self) -> Any:
        return self._with(-self._plain(), -self.side)

    def __pos__(self) -> Any:
        return self


class Gap(_Side, dt.timedelta):
    """A time between two that is this long at least, or at most."""

    @classmethod
    def of(cls, value: dt.timedelta, look: Look, what: str, side: int) -> Gap:
        out = cls(value.days, value.seconds, value.microseconds)
        out.side, out.look, out.what = side, look, what
        return out

    def _plain(self) -> dt.timedelta:
        d = dt.timedelta
        return d(d.days.__get__(self), d.seconds.__get__(self), d.microseconds.__get__(self))

    def _number(self) -> float:
        return self._plain().total_seconds()

    def total_seconds(self) -> Any:
        return self._with(self._number(), self.side)

    def _by(self, name: str, other: Any, side: int) -> Any:
        if isinstance(other, _Side) or not isinstance(other, (int, float, dt.timedelta, dt.datetime)):
            self.look(self.what)
            return getattr(self._plain(), name)(other._plain() if isinstance(other, _Side) else other)
        got = getattr(self._plain(), name)(other)
        return got if got is NotImplemented else self._with(got, side)

    def __add__(self, x: Any) -> Any:
        return _sum(self, x, self.side)

    __radd__ = __add__

    def __sub__(self, x: Any) -> Any:
        return self._by("__sub__", x, self.side)

    def __rsub__(self, x: Any) -> Any:
        return self._with(x - self._plain(), -self.side) if type(x) in (dt.timedelta, dt.datetime) else self._by("__rsub__", x, -self.side)

    def __mul__(self, x: Any) -> Any:
        return self._by("__mul__", x, self.side if type(x) in (int, float) and x > 0 else -self.side)

    __rmul__ = __mul__

    def __truediv__(self, x: Any) -> Any:
        known = (isinstance(x, dt.timedelta) and x > dt.timedelta(0)) if not isinstance(x, _Side) and isinstance(x, dt.timedelta) else type(x) in (int, float) and x > 0
        return self._by("__truediv__", x, self.side if known else -self.side)


def _sum(one: Any, other: Any, side: int) -> Any:
    if isinstance(other, _Side) or not isinstance(other, (dt.timedelta, dt.datetime)):
        if not isinstance(other, _Side):
            return NotImplemented
        one.look(one.what)
        return one._plain() + other._plain()
    return one._with(one._plain() + other, side)


class Since(_Side, dt.datetime):
    """A time it was so by, at the latest."""

    @classmethod
    def of(cls, value: dt.datetime, look: Look, what: str, side: int = -1) -> Since:
        out = cls(value.year, value.month, value.day, value.hour, value.minute, value.second, value.microsecond, value.tzinfo, fold=value.fold)
        out.side, out.look, out.what = side, look, what
        return out

    def _plain(self) -> dt.datetime:
        d = dt.datetime
        return d(*(getattr(d, k).__get__(self) for k in ("year", "month", "day", "hour", "minute", "second", "microsecond", "tzinfo")), fold=d.fold.__get__(self))

    def _number(self) -> float:
        return self._plain().timestamp()

    def timestamp(self) -> Any:
        return self._with(self._number(), self.side)

    def astimezone(self, tz: Any = None) -> Any:
        return self._with(self._plain().astimezone(tz), self.side)

    @property
    def tzinfo(self) -> Any:  # type: ignore[override]
        return self._plain().tzinfo

    def utcoffset(self) -> Any:
        return self._plain().utcoffset()

    def __add__(self, x: Any) -> Any:
        return _sum(self, x, self.side)

    __radd__ = __add__

    def __sub__(self, x: Any) -> Any:
        if isinstance(x, _Side):
            self.look(self.what)
            return self._plain() - x._plain()
        return self._with(self._plain() - x, self.side) if isinstance(x, (dt.timedelta, dt.datetime)) else NotImplemented

    def __rsub__(self, x: Any) -> Any:
        return self._with(x - self._plain(), -self.side) if type(x) is dt.datetime else NotImplemented


for _cls in (Amount, Gap, Since):
    _compares(_cls)
    _seen(_cls)


# ---- an entity
class Unsure(State):
    """An entity's state as it is handed out, where something of it isn't known. What isn't is so of this one: what becomes known of the entity later is of
    a later state."""

    __slots__ = ("_at", "_look", "_note", "_since", "_state")

    @classmethod
    def of(cls, state: State, note: Look, unknown: Callable[[str], bool], since: frozenset[str] = frozenset()) -> Unsure:
        """note(what): this was gone by, and isn't known (None: all that isn't). unknown(what): isn't it? since: which of its times are only known to be this at the latest."""

        def look(what: str | None) -> None:
            if what is None or unknown(what):
                note(what)

        out = cls.__new__(cls)
        out._note, out._look, out._since = note, look, since
        out._state, out._at = state.state, {name: getattr(state, name[1:]) for name in TIMES}
        # (all else one has, as this version of Home Assistant has it: what it is called, whose doing it was)
        for name in State.__slots__:
            if name not in vars(cls) and name not in ("_cache", "attributes"):
                setattr(out, name, getattr(state, name, None))
        out._cache, out.attributes = {}, Watched(state.attributes, look)
        return out

    @property
    def state(self) -> str:  # type: ignore[override]
        self._look("")
        return self._state

    def __repr__(self) -> str:
        return super().__repr__() if _aloud() else f"<state {self.entity_id}={self._state}>"

    def _time(self, name: str) -> Any:
        self._look(name)
        return Since.of(self._at[name], self._note, name) if name in self._since else self._at[name]

    @property
    def _as_dict(self) -> Any:  # type: ignore[override]
        """As a mapping (an automation's `this`): what is in it is noted as it is read."""
        times = {name[1:]: name for name in TIMES}

        def look(key: str | None) -> None:
            what = times.get(key, "") if key else None
            if key is None or what in self._since:
                self._note(what)
            elif what or key == "state":
                self._look(what)

        return Watched({"entity_id": self.entity_id, "state": self._state, "attributes": self.attributes, **{k: self._at[name].isoformat() for k, name in times.items()}, "context": ReadOnlyDict(self.context._as_dict)}, look)  # noqa: SLF001

    _as_read_only_dict = _as_dict  # type: ignore[assignment]


for _name in TIMES:
    setattr(Unsure, _name[1:], property(lambda self, _name=_name: self._time(_name)))
    setattr(Unsure, f"{_name[1:]}_timestamp", property(lambda self, _name=_name: self._time(_name).timestamp()))


# ---- as JSON
def told_of(value: Any, depth: int = 0) -> None:
    """All of this is about to be read by something that asks nobody (orjson reads a mapping where it lies in memory)."""
    if isinstance(value, _Side):
        value.look(value.what)
    elif isinstance(value, Mapping):
        if isinstance(value, Watched):
            value._look(None)  # noqa: SLF001
        for v in dict.values(value) if isinstance(value, dict) else value.values():
            told_of(v, depth + 1)
    elif depth < 50 and isinstance(value, (list, tuple, set, frozenset)):
        for v in value:
            told_of(v, depth + 1)


def install() -> None:
    """A template's to_json can go by Python's own json, which reads a number where it lies. Once, in the bench's process."""
    from homeassistant.helpers.template.extensions import serialization  # noqa: PLC0415

    to_json = serialization.SerializationExtension.to_json

    def told(value: Any, *args: Any, **kwargs: Any) -> str:
        told_of(value)
        return to_json(value, *args, **kwargs)

    serialization.SerializationExtension.to_json = staticmethod(told)  # type: ignore[method-assign,assignment]
