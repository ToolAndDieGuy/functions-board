"""What nobody here can know, as Home Assistant is handed it (0.39.0b16): whoever reads it is noted, however it is read.

A scenario goes by things some of which aren't known: what a device made of a call, an attribute that was too long to keep, since when a lamp has been
on. Home Assistant reads them in more ways than anyone thinks of: one key of an entity's attributes, their names, how many there are, all of
them as text; a time held against another, taken from one, as a number of seconds. So this isn't a list of the ways known to be used. What is
handed out here answers for every way its kind has (tests/backend/test_unsure.py asks Python which those are), and none is let through unseen.

    Watched   a mapping of which some keys, or all of it, aren't known
    Since     a time something was so by at the latest: it may have been long before. Held against another it is as sure as that allows: on for a
              minute that anyone saw is on for thirty seconds, whatever was before it. (Gap, Amount: what is worked out from one, by the same rule)
    Other     a text of which one thing is known, that it isn't this one: what an entity was before it became what it is
    Someone   somebody's id (a person's, a run's) of which it is known that there is one, and not whose
    Whose     whose doing a state was (its context): a person's, a run's, nobody's, or not known
    Unsure    an entity's state, with all of these in it

What was read is told by its name: an attribute's, '' the state, '@last_changed' a time (TIMES), '@user' and the like whose doing it was (DOING), or None for
all there is. Every part of a state and of its context has one of these names (tests/backend/test_start.py asks Home Assistant which parts there are)."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from contextvars import ContextVar
import datetime as dt
import operator
from typing import Any

from homeassistant.core import Context, State
from homeassistant.helpers.template.context import template_cv
from homeassistant.util.read_only_dict import ReadOnlyDict

type Look = Callable[[str | None], None]
# the times an entity has, by names that no attribute of one has: since when its state is so, and when anything of it last was another
TIMES = CHANGED, UPDATED, REPORTED = "@last_changed", "@last_updated", "@last_reported"
# ... and whose doing it was: the person, what that came of, and which one it was
DOING = USER, PARENT, WHICH = "@user", "@parent", "@context"
# there may have been more to it: attributes nobody wrote down the names of
MORE = "?"
# a state is only held against others (a template's `is_state`)
HELD: ContextVar[bool] = ContextVar("bench_held", default=False)
# a person, or the run something came of, of whom nobody wrote down which it was
SOMEONE = "someone"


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
NEVER, EVER = float("-inf"), float("inf")


def _held(op: str, value: float, far: float, other: float, look: Look, what: str) -> bool:
    """value op other, of a value that is somewhere between this and `far`. Where it comes out the same wherever in between, it is known; else it is noted, and
    goes by what it was seen as."""
    low, high = (value, far) if value <= far else (far, value)
    by = getattr(operator, op)(value, other)
    if (low <= other <= high and low != high) if op in ("eq", "ne") else by != getattr(operator, op)(far, other):
        look(what)
    return bool(by)


class _Side:
    """What the three have in common: how far off from what it is seen as it may really be (`far`, as a number: seconds), and whom to tell."""

    far: float
    look: Look
    what: str

    def _with(self, value: Any, far: float) -> Any:
        """The same of something worked out from it."""
        cls = Amount if isinstance(value, (int, float)) else Gap if isinstance(value, dt.timedelta) else Since
        return cls.of(value, self.look, self.what, far)

    def _number(self) -> float:
        raise NotImplementedError

    def _against(self, op: str, other: Any) -> Any:
        n = other if isinstance(other, (int, float)) else other.total_seconds() if isinstance(other, dt.timedelta) else other.timestamp() if isinstance(other, dt.datetime) else None
        if other is self:
            return op in ("eq", "le", "ge")
        if n is None or type(n) is Amount:  # (two of which neither is known)
            self.look(self.what)
            return getattr(self._plain(), f"__{op}__")(other._plain() if isinstance(other, _Side) else other)
        return _held(op, self._number(), self.far, n, self.look, self.what)

    def _plain(self) -> Any:
        raise NotImplementedError


def _seen(cls: type, *known: str) -> None:
    """Every other way there is to read one of these: noted, and answered as what it was seen as."""
    base = cls.__mro__[2]
    for name in dir(base):
        if name in vars(cls) or name in known or name in dir(object) and name not in ("__str__", "__repr__", "__format__", "__hash__", "__reduce__", "__reduce_ex__") or name in ("fromtimestamp", "utcfromtimestamp", "now", "utcnow", "today", "combine", "strptime", "fromisoformat", "fromisocalendar", "fromordinal", "fromhex", "from_number", "min", "max", "resolution", "fromkeys", "maketrans"):
            continue
        attr = getattr(base, name)
        if callable(attr):
            def read(self: Any, *args: Any, _name: str = name, **kwargs: Any) -> Any:
                if _name not in ("__str__", "__repr__", "__format__") or _aloud():
                    self.look(self.what)
                return getattr(self._plain(), _name)(*args, **kwargs)

            setattr(cls, name, read)
        else:
            setattr(cls, name, property(lambda self, _name=name: (self.look(self.what), getattr(self._plain(), _name))[1]))


def _compares(cls: type) -> None:
    for op in ("lt", "le", "gt", "ge", "eq", "ne"):
        setattr(cls, f"__{op}__", lambda self, other, _op=op: self._against(_op, other) if isinstance(other, (int, float, dt.timedelta, dt.datetime)) else NotImplemented)


class Amount(_Side, float):
    """A number of seconds that is somewhere from this on, or up to it."""

    @classmethod
    def of(cls, value: float, look: Look, what: str, far: float) -> Amount:
        out = cls(value)
        out.far, out.look, out.what = far, look, what
        return out

    def _plain(self) -> float:
        return float.__add__(self, 0.0)

    _number = _plain

    def _by(self, name: str, other: Any, far: Callable[[Any], float]) -> Any:
        if type(other) not in (int, float):
            self.look(self.what)
            return getattr(self._plain(), name)(other._plain() if isinstance(other, _Side) else other)
        return self._with(getattr(self._plain(), name)(other), far(other))

    def __add__(self, x: Any) -> Any:
        return self._by("__add__", x, lambda x: self.far + x)

    def __radd__(self, x: Any) -> Any:
        return self._by("__radd__", x, lambda x: x + self.far)

    def __sub__(self, x: Any) -> Any:
        return self._by("__sub__", x, lambda x: self.far - x)

    def __rsub__(self, x: Any) -> Any:
        return self._by("__rsub__", x, lambda x: x - self.far)

    def __mul__(self, x: Any) -> Any:
        return self._by("__mul__", x, lambda x: _times(self.far, x))

    def __rmul__(self, x: Any) -> Any:
        return self._by("__rmul__", x, lambda x: _times(self.far, x))

    def __truediv__(self, x: Any) -> Any:
        return self._by("__truediv__", x, lambda x: self.far / x)

    def __floordiv__(self, x: Any) -> Any:
        return self._by("__floordiv__", x, lambda x: self.far // x if abs(self.far) != EVER else _times(self.far, x))

    def __neg__(self) -> Any:
        return self._with(-self._plain(), -self.far)

    def __pos__(self) -> Any:
        return self


def _times(far: float, x: float) -> float:
    return far * x if x else 0.0


class Gap(_Side, dt.timedelta):
    """A time between two that is somewhere from this long on, or up to it."""

    @classmethod
    def of(cls, value: dt.timedelta, look: Look, what: str, far: float) -> Gap:
        out = cls(value.days, value.seconds, value.microseconds)
        out.far, out.look, out.what = far, look, what
        return out

    def _plain(self) -> dt.timedelta:
        d = dt.timedelta
        return d(d.days.__get__(self), d.seconds.__get__(self), d.microseconds.__get__(self))

    def _number(self) -> float:
        return self._plain().total_seconds()

    def total_seconds(self) -> Any:
        return self._with(self._number(), self.far)

    def _by(self, name: str, other: Any, far: Callable[[Any], float]) -> Any:
        if isinstance(other, _Side) or not isinstance(other, (int, float, dt.timedelta, dt.datetime)):
            self.look(self.what)
            return getattr(self._plain(), name)(other._plain() if isinstance(other, _Side) else other)
        got = getattr(self._plain(), name)(other)
        return got if got is NotImplemented else self._with(got, far(other))

    def __add__(self, x: Any) -> Any:
        return _sum(self, x)

    __radd__ = __add__

    def __sub__(self, x: Any) -> Any:
        return self._by("__sub__", x, lambda x: self.far - _secs(x))

    def __rsub__(self, x: Any) -> Any:
        return self._with(x - self._plain(), _secs(x) - self.far) if type(x) in (dt.timedelta, dt.datetime) else self._by("__rsub__", x, lambda x: _secs(x) - self.far)

    def __mul__(self, x: Any) -> Any:
        return self._by("__mul__", x, lambda x: _times(self.far, x))

    __rmul__ = __mul__

    def __truediv__(self, x: Any) -> Any:
        return self._by("__truediv__", x, lambda x: self.far / _secs(x))


def _secs(x: Any) -> float:
    return x.total_seconds() if isinstance(x, dt.timedelta) else x.timestamp() if isinstance(x, dt.datetime) else float(x)


def _sum(one: Any, other: Any) -> Any:
    if isinstance(other, _Side) or not isinstance(other, (dt.timedelta, dt.datetime)):
        if not isinstance(other, _Side):
            return NotImplemented
        one.look(one.what)
        return one._plain() + other._plain()
    return one._with(one._plain() + other, one.far + _secs(other))


class Since(_Side, dt.datetime):
    """A time it was so by. As it is seen, the latest it can have been; and since when at the earliest, where that is known (`far`)."""

    @classmethod
    def of(cls, value: dt.datetime, look: Look, what: str, far: float = NEVER) -> Since:
        out = cls(value.year, value.month, value.day, value.hour, value.minute, value.second, value.microsecond, value.tzinfo, fold=value.fold)
        out.far, out.look, out.what = far, look, what
        return out

    def _plain(self) -> dt.datetime:
        d = dt.datetime
        return d(*(getattr(d, k).__get__(self) for k in ("year", "month", "day", "hour", "minute", "second", "microsecond", "tzinfo")), fold=d.fold.__get__(self))

    def _number(self) -> float:
        return self._plain().timestamp()

    def timestamp(self) -> Any:
        return self._with(self._number(), self.far)

    def astimezone(self, tz: Any = None) -> Any:
        return self._with(self._plain().astimezone(tz), self.far)

    @property
    def tzinfo(self) -> Any:  # type: ignore[override]
        return self._plain().tzinfo

    def utcoffset(self) -> Any:
        return self._plain().utcoffset()

    def __add__(self, x: Any) -> Any:
        return _sum(self, x)

    __radd__ = __add__

    def __sub__(self, x: Any) -> Any:
        if isinstance(x, _Side):
            self.look(self.what)
            return self._plain() - x._plain()
        return self._with(self._plain() - x, self.far - _secs(x)) if isinstance(x, (dt.timedelta, dt.datetime)) else NotImplemented

    def __rsub__(self, x: Any) -> Any:
        return self._with(x - self._plain(), _secs(x) - self.far) if type(x) is dt.datetime else NotImplemented


class _Text(_Side, str):
    """A text nobody here knows."""

    def _plain(self) -> str:
        return str.__str__(self)

    def _against(self, op: str, other: Any) -> Any:
        self.look(self.what)
        return getattr(self._plain(), f"__{op}__")(other)

    def __bool__(self) -> bool:
        return True

    def _as(self, make: Callable[[Any], Any]) -> Any:
        self.look(self.what)
        return make(self._plain())

    # (which a text hasn't, and is asked for all the same: what is made of it otherwise is made without a word)
    def __float__(self) -> float:
        return self._as(float)

    def __int__(self) -> int:
        return self._as(int)

    def __radd__(self, x: Any) -> str:
        return self._as(lambda plain: x + plain)


class Other(_Text):
    """It is known not to have been this one."""

    __slots__ = ("look", "not_", "what")

    @classmethod
    def of(cls, value: str, look: Look, what: str, not_: str) -> Other:
        out = cls(value)
        out.look, out.what, out.not_ = look, what, not_
        return out

    def _against(self, op: str, other: Any) -> Any:
        return op == "ne" if op in ("eq", "ne") and (other == self.not_ or not isinstance(other, str)) else super()._against(op, other)


class Someone(_Text):
    """It is known to be somebody's (a person's id, or what it came of), and whose isn't."""

    __slots__ = ("look", "what")

    @classmethod
    def of(cls, value: str, look: Look, what: str) -> Someone:
        out = cls(value)
        out.look, out.what = look, what
        return out

    def _against(self, op: str, other: Any) -> Any:
        return op == "ne" if op in ("eq", "ne") and not isinstance(other, str) else super()._against(op, other)


for _cls in (Amount, Gap, Since):
    _compares(_cls)
    _seen(_cls)
for _cls in (_Text, Other, Someone):
    for _op in ("lt", "le", "gt", "ge", "eq", "ne"):
        setattr(_cls, f"__{_op}__", lambda self, other, _op=_op: self._against(_op, other))
_seen(_Text)
for _cls in (Other, Someone):  # (a class that says how two of it compare has no hash of its own)
    _cls.__hash__ = _Text.__hash__  # type: ignore[method-assign]


# ---- whose doing
def _doing(name: str, slot: Any) -> property:
    def read(self: Whose) -> Any:
        if name in self._not and _aloud():
            self._note(name)
        return slot.__get__(self)

    return property(read, slot.__set__)


class Whose(Context):
    """Whose doing something was, of which some isn't known. Home Assistant hands it on without looking; a template looks."""

    __slots__ = ("_not", "_note")

    @classmethod
    def of(cls, context: Context, note: Look, not_: frozenset[str]) -> Whose:
        out = cls.__new__(cls)
        out._not, out._note = not_, note
        out.id, out.user_id, out.parent_id, out.origin_event, out._cache = context.id, context.user_id, context.parent_id, context.origin_event, {}
        if context.user_id == SOMEONE:
            out.user_id = Someone.of(SOMEONE, note, USER)
        if context.parent_id == SOMEONE:
            out.parent_id = Someone.of(SOMEONE, note, PARENT)
        return out

    @property
    def _as_dict(self) -> Any:  # type: ignore[override]
        names = {"id": WHICH, "user_id": USER, "parent_id": PARENT}

        def look(key: str | None) -> None:
            for k in names if key is None else (key,):
                if names.get(k) in self._not:
                    self._note(names[k])

        return Watched({k: getattr(Context, k).__get__(self) for k in names}, look)

    _as_read_only_dict = _as_dict  # type: ignore[assignment]


for _key, _name in (("user_id", USER), ("parent_id", PARENT), ("id", WHICH)):
    setattr(Whose, _key, _doing(_name, getattr(Context, _key)))


# ---- an entity
class Unsure(State):
    """An entity's state as it is handed out, where something of it isn't known. What isn't is so of this one: what becomes known of the entity later is of
    a later state."""

    __slots__ = ("_at", "_look", "_note", "_since", "_state")

    @classmethod
    def of(cls, state: State, note: Look, unknown: Callable[[str], bool], since: Mapping[str, float] | None = None, other: str | None = None) -> Unsure:
        """note(what): this was gone by, and isn't known (None: all that isn't). unknown(what): isn't it? since: which of its times are only known to be this at
        the latest, and since when at the earliest. other: all there is to say of its state is that it wasn't this one. (Whose doing it was says so itself: Whose)"""

        def look(what: str | None) -> None:
            if what is None or unknown(what):
                note(what)

        out = cls.__new__(cls)
        out._note, out._look, out._since = note, look, since or {}
        out._state, out._at = state.state if other is None else Other.of(state.state, note, "", other), {name: getattr(state, name[1:]) for name in TIMES}
        # (all else one has, as this version of Home Assistant has it: what it is called, whose doing it was)
        for name in State.__slots__:
            if name not in vars(cls) and name not in ("_cache", "attributes"):
                setattr(out, name, getattr(state, name, None))
        out._cache, out.attributes = {}, Watched(state.attributes, look)
        return out

    @property
    def state(self) -> str:  # type: ignore[override]
        self._look("")
        # (what a template does with a text can be done where no text is asked: a pattern looked for in it, a time read from it. But for its `is_state`)
        if type(self._state) is Other and _aloud() and not HELD.get():
            self._note("")
        return self._state

    def __repr__(self) -> str:
        return super().__repr__() if _aloud() else f"<state {self.entity_id}={str.__str__(self._state)}>"

    def _time(self, name: str) -> Any:
        self._look(name)
        return Since.of(self._at[name], self._note, name, self._since[name]) if name in self._since else self._at[name]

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

        return Watched({"entity_id": self.entity_id, "state": self._state, "attributes": self.attributes, **{k: self._at[name].isoformat() for k, name in times.items()}, "context": self.context._as_read_only_dict}, look)  # noqa: SLF001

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
