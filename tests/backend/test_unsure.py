"""What nobody can know in a scenario, however it is read (0.39.0b16, bench/unsure.py). Not by a list of the ways someone thought of: Python is asked which ways
there are of reading a mapping, a number, a length of time and a time, and Home Assistant's own templates which ways it has of asking for one thing."""

from __future__ import annotations

from inside import inside

# what tells nothing of what is in it: how it is made, what kind of thing it is, and what a mapping nobody may change refuses
KINDS = """
import copy, datetime as dt
from homeassistant.helpers.template.context import template_cv
template_cv.set(("a template", "rendering"))  # (what is written out as text is gone by there; Home Assistant's own log is nobody's to go by)
from functions_bench.unsure import EVER, NEVER, Amount, Gap, Other, Since, Someone, Watched, _Side
noted = []
look = noted.append
utc = dt.UTC
NOW = dt.datetime(2026, 1, 12, 17, tzinfo=utc)
things = {
    "Watched": ({"a": 1, "b": 2}, lambda v: Watched(v, look)), "Amount": (60.5, lambda v: Amount.of(v, look, "@", EVER)),
    "Gap": (dt.timedelta(days=1, seconds=60), lambda v: Gap.of(v, look, "@", EVER)), "Since": (NOW, lambda v: Since.of(v, look, "@", NEVER)),
    "Other": ("abc", lambda v: Other.of(v, look, "@", "on")), "Someone": ("abc", lambda v: Someone.of(v, look, "@")),
}
NOTHING = {"__class__", "__class_getitem__", "__delattr__", "__dir__", "__doc__", "__getattribute__", "__getstate__", "__init__", "__init_subclass__", "__new__", "__setattr__", "__sizeof__", "__subclasshook__",
           "__getnewargs__", "__getformat__", "fromkeys", "from_number", "fromhex", "min", "max", "resolution", "now", "utcnow", "today", "combine", "strptime", "fromtimestamp", "utcfromtimestamp", "fromisoformat",
           "fromisocalendar", "fromordinal", "tzinfo", "tzname", "utcoffset", "dst", "timetz", "fold", "maketrans", "__bool__"}
ARGS = [(), ("a",), ("a", 0), ("a", "b"), (["a"],), (3,), (3, 1), ({"a": 1},), (dt.timedelta(seconds=5),), (NOW,), (NOW - dt.timedelta(days=9),), (utc,), ("%H",), ("",), (None, 3), (2,)]
let = {}
def ask(one, way, args):
    try:
        got = getattr(one, way)
        return got(*args) if callable(got) else got
    except Exception as err:
        return err
for name, (plain, make) in things.items():
    for way in dir(plain):
        if way in NOTHING:
            continue
        tried = 0
        for args in ARGS if callable(getattr(plain, way)) else [()]:
            n, got, as_itself = len(noted), ask(make(plain), way, args), ask(copy.copy(plain), way, args)
            # (nobody may change it; or nothing is read that way)
            if isinstance(got, Exception):
                tried += "modify" in str(got) or isinstance(as_itself, type(got))
                continue
            if getattr(plain, way) is None:
                continue
            if got is NotImplemented:
                continue
            tried += 1
            # noted, or what came of it is one of these itself; or it is held against something so far off that it is sure
            if len(noted) == n and not isinstance(got, _Side) and not (type(got) is bool and way in ("__lt__", "__le__", "__gt__", "__ge__", "__eq__", "__ne__")):
                let.setdefault(name, []).append([way, repr(args), repr(got)[:60]])
        if not tried and getattr(plain, way) is not None:
            let.setdefault(name, []).append([way, "not tried", ""])
tell(let)
"""


def test_every_way_python_has() -> None:
    """Of every kind that is handed out: each way of reading it is noted, or gives what goes on being watched."""
    (let,) = inside(KINDS)
    assert let == {}


def test_a_time_is_as_sure_as_it_can_be() -> None:
    """Something was so by then at the latest, or between two moments: what is said without a note is so whichever it was, and what could be told that way isn't
    noted."""
    wrong, sure, unsure = inside("""
import operator
from functions_bench.unsure import EVER, NEVER, _held
wrong, n = [], [0, 0]
for op in ("lt", "le", "gt", "ge", "eq", "ne"):
    for far in (EVER, NEVER, *range(-5, 6)):
        for value in range(-3, 4):
            for other in range(-3, 4):
                noted = []
                answer = _held(op, value, far, other, noted.append, "@")
                could = {getattr(operator, op)(x, other) for x in range(max(-12, min(value, far)), min(12, max(value, far)) + 1)}
                n[bool(noted)] += 1
                if bool(noted) != (len(could) > 1) or (not noted and could != {answer}):
                    wrong.append([op, far, value, other, answer, sorted(could), bool(noted)])
tell(wrong); tell(n[0]); tell(n[1])
""")
    assert wrong == [] and sure > 1000 and unsure > 1000


# the forecast was too long to keep, and since when the door has been open nobody wrote down
FORECAST = "state_attr('sensor.t', 'forecast')", "states.sensor.t.attributes.forecast"
GOES_BY = [
    "{{ state_attr('sensor.t', 'forecast') }}", "{{ states.sensor.t.attributes.forecast }}", "{{ states.sensor.t.attributes['forecast'] }}", "{{ states['sensor.t'].attributes.get('forecast', 5) }}",
    "{{ is_state_attr('sensor.t', 'forecast', 5) }}", "{{ 'forecast' in states.sensor.t.attributes }}", "{{ 'forecast' in states.sensor.t.attributes.keys() }}", "{{ states.sensor.t.attributes.keys() | list }}",
    "{{ states.sensor.t.attributes.items() | list | length }}", "{{ states.sensor.t.attributes.values() | list | count }}", "{{ states.sensor.t.attributes | length }}", "{{ states.sensor.t.attributes | list }}",
    "{% for k in states.sensor.t.attributes %}{{ k }}{% endfor %}", "{% for k, v in states.sensor.t.attributes.items() %}{{ k }}{% endfor %}", "{{ states.sensor.t.attributes | dictsort }}", "{{ dict(states.sensor.t.attributes) }}",
    "{{ states.sensor.t.attributes | to_json }}", "{{ states.sensor.t.attributes | string }}", "{{ states.sensor.t.attributes ~ '' }}", "{{ states.sensor.t.attributes == {} }}", "{{ states.sensor.t.attributes | items | list }}",
    "{{ states.sensor | selectattr('attributes.forecast', 'defined') | list | count }}", "{{ states.sensor | map(attribute='attributes.forecast') | list }}", "{{ expand('sensor.t') | map(attribute='attributes') | map(attribute='forecast') | list }}",
    "{{ states.sensor.t.as_dict() | string }}", "{{ states.sensor.t.as_dict().attributes.forecast }}", "{{ dict(states.sensor.t.attributes, x=1) | count }}", "{{ states.sensor.t.attributes.forecast is defined }}", "{{ has_value('sensor.t') and state_attr('sensor.t', 'forecast') != none }}",
    "{{ states.binary_sensor.d.last_changed }}", "{{ now() - states.binary_sensor.d.last_changed > timedelta(minutes=5) }}", "{{ (now() - states.binary_sensor.d.last_changed).total_seconds() > 300 }}",
    "{{ as_timestamp(now()) - as_timestamp(states.binary_sensor.d.last_changed) > 300 }}", "{{ states.binary_sensor.d.last_changed < now() - timedelta(minutes=5) }}", "{{ (now() - states.binary_sensor.d.last_changed).seconds // 60 }}",
    "{{ states.binary_sensor.d.last_changed.timestamp() | int }}", "{{ relative_time(states.binary_sensor.d.last_changed) }}", "{{ time_since(states.binary_sensor.d.last_changed) }}", "{{ states.binary_sensor.d.last_updated.isoformat() }}",
    "{{ states.binary_sensor.d.last_changed.strftime('%H:%M') }}", "{{ states.binary_sensor.d.last_changed | as_local }}", "{{ states.binary_sensor.d.last_changed.hour }}", "{{ states.binary_sensor | sort(attribute='last_changed') | map(attribute='entity_id') | list }}",
    "{{ states.binary_sensor.d.last_changed_timestamp | round }}", "{{ states.binary_sensor.d.as_dict().last_changed }}", "{{ [now(), states.binary_sensor.d.last_changed] | min }}", "{{ states.binary_sensor.d.last_changed.date() == now().date() }}",
]
DOESNT = [
    "{{ states('sensor.t') }}", "{{ states.sensor.t.attributes.short }}", "{{ state_attr('sensor.t', 'short') }}", "{{ 'short' in states.sensor.t.attributes }}", "{{ states.sensor.t.name }}", "{{ states.sensor | map(attribute='entity_id') | list }}",
    "{{ states.sensor | selectattr('attributes.short', 'defined') | list | count }}", "{{ states.sensor.t.last_changed }}", "{{ states.binary_sensor.d.state }}", "{{ is_state('binary_sensor.d', 'on') }}", "{{ states.sensor.t.as_dict().state }}", "{{ expand('sensor.t') | count }}",
    # (it has been so since the scenario began at the latest, and that is all these ask for)
    "{{ states.binary_sensor.d.last_changed <= now() }}", "{{ now() - states.binary_sensor.d.last_changed >= timedelta(0) }}", "{{ (now() - states.binary_sensor.d.last_changed).total_seconds() > -1 }}",
]


def test_one_question_in_every_spelling() -> None:
    """Asked of Home Assistant's own templates: whichever way one goes by what isn't known, it is noted, and one that goes by what is known isn't."""
    goes, doesnt = inside(f"goes, doesnt = {GOES_BY!r}, {DOESNT!r}" + """
b = child.Bench()
states = {"sensor.t": {"state": "3", "attributes": {"short": 1}, "left": ["forecast"], "last_changed": "2026-01-01T00:00:00+00:00", "last_updated": "2026-01-01T00:00:00+00:00"}, "binary_sensor.d": {"state": "on", "attributes": {}, "late": True},
          "binary_sensor.e": {"state": "on", "attributes": {}, "last_changed": "2026-01-01T00:00:00+00:00", "last_updated": "2026-01-01T00:00:00+00:00"}}
b.home({"key": "h", "spec": {"config": {"time_zone": "UTC"}, "states": {}, "reg": {}, "services": {}}})
b.set({"key": "s", "home": "h", "play": {"items": [], "now": 1770000000000, "states": states}})
for all_ in (goes, doesnt):
    got = b.play({"set": "s", "steps": [], "render": [{"t": t} for t in all_]})["rendered"]
    tell([[t, r] for t, r in zip(all_, got) if "r" not in r or bool(r.get("unsure")) != (all_ is goes)])
""")
    assert goes == [] and doesnt == []
