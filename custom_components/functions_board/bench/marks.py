"""A value's short mark, as the board writes it too (0.38.0; apart since 0.39.0b16, when the bench's process came to make them as well): this
file needs nothing but Python.

- canon(v): one text for a value, as JavaScript's JSON.stringify writes it with every object's keys in order
  (numbers as JavaScript prints them: 1.0 is 1; keys that are array indexes first, by number, as its objects keep them);
- short_hash(text): the board's short fingerprint of a text;
- mark_of(v): the two of them, None for nothing;
- may_be_more(v): written down, may it be something else than it looks?

Held to the board's answers by tests/shared/prints.json (tests/backend/test_prints.py)."""

from __future__ import annotations

from decimal import Decimal
from functools import lru_cache
import json
import math
import re
from typing import Any

_TIME = r"\d\d:\d\d(:\d\d(\.\d+)?)?"
_WHEN = re.compile(rf"\d{{4}}-\d\d-\d\d([T ]{_TIME}([+-]\d\d:?\d\d|Z)?)?|{_TIME}")


def may_be_more(value: Any) -> bool:
    """A time and a text that says one are written down alike, and so are a list of numbers and a color; to a template they aren't."""
    if isinstance(value, list):
        return bool(value) and all(type(x) in (int, float) for x in value)
    return isinstance(value, str) and _WHEN.fullmatch(value) is not None


def _u16(text: str) -> bytes:
    """A text as JavaScript holds it (UTF-16 code units), for its order and its length."""
    return text.encode("utf-16-be", "surrogatepass")


def _is_index(key: str) -> bool:
    """A key JavaScript keeps as an array index: a whole number below 2**32 - 1 written with no leading zero."""
    return key.isascii() and key.isdigit() and (key == "0" or key[0] != "0") and len(key) <= 10 and int(key) < 4294967295


def js_keys(keys: Any) -> list[str]:
    """Keys in the order canon writes them: indexes first by number, then the rest by their UTF-16 code units."""
    ks = [str(k) for k in keys]
    return sorted((k for k in ks if _is_index(k)), key=int) + sorted((k for k in ks if not _is_index(k)), key=_u16)


def js_sorted(texts: Any) -> list[str]:
    """Texts sorted as JavaScript's sort() does."""
    return sorted((str(t) for t in texts), key=_u16)


def js_number(n: float | int) -> str:
    """A number as JavaScript writes it in JSON."""
    if isinstance(n, bool):
        return "true" if n else "false"
    if isinstance(n, int) and abs(n) <= 2**53:
        return str(n)
    x = float(n)
    if math.isnan(x) or math.isinf(x):
        return "null"
    if x == 0:
        return "0"
    sign, digits, exp = Decimal(repr(x)).as_tuple()
    ds = "".join(str(d) for d in digits).rstrip("0") or "0"
    exp += len(digits) - len(ds)
    k, point = len(ds), len(ds) + exp  # the value is 0.ds × 10**point
    if k <= point <= 21:
        out = ds + "0" * (point - k)
    elif 0 < point <= 21:
        out = ds[:point] + "." + ds[point:]
    elif -6 < point <= 0:
        out = "0." + "0" * (-point) + ds
    else:
        e = point - 1
        out = ds[0] + ("." + ds[1:] if k > 1 else "") + "e" + ("+" if e >= 0 else "-") + str(abs(e))
    return ("-" if sign else "") + out


def canon(v: Any) -> str:
    """One text for a value: JSON with every object's keys in order, as the board writes it."""
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return js_number(v)
    if isinstance(v, str):
        return json.dumps(v, ensure_ascii=False)
    if isinstance(v, (list, tuple)):
        return "[" + ",".join(canon(x) for x in v) + "]"
    if isinstance(v, (set, frozenset)):
        return "[" + ",".join(canon(x) for x in js_sorted(v)) + "]"
    if isinstance(v, dict):
        by = {str(k): x for k, x in v.items()}
        return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + canon(by[k]) for k in js_keys(by)) + "}"
    return json.dumps(str(v), ensure_ascii=False)


@lru_cache(maxsize=2000)
def short_hash(text: str) -> str:
    """The board's short fingerprint of a text: two 32-bit running hashes and its length."""
    h1, h2 = 0x811C9DC5, 0x01000193
    raw = _u16(text)
    for i in range(0, len(raw), 2):
        c = (raw[i] << 8) | raw[i + 1]
        h1 = ((h1 ^ c) * 16777619) & 0xFFFFFFFF
        h2 = ((h2 ^ c) * 2246822519) & 0xFFFFFFFF
    return f"{h1:08x}{h2:08x}{len(raw) // 2:x}"


def mark_of(v: Any) -> str | None:
    return None if v is None else short_hash(canon(v))


# what of a run's variables is no part of where it had come: which entity it is, whose doing, and what set it off (told of by itself)
APART = ("context", "this", "trigger")


def mark_vars(variables: Any) -> str | None:
    """What became of a run's variables at a step, as Home Assistant's trace of it has them. Of what a wait came to: whether it was over, and by what."""
    out = {str(k): v for k, v in dict(variables or {}).items() if k not in APART}
    if isinstance(wait := out.get("wait"), dict):
        by = wait.get("trigger")
        out["wait"] = [wait.get("completed"), *([by.get("idx"), by.get("entity_id"), getattr(by.get("to_state"), "state", None)] if isinstance(by, dict) else [])]
    return mark_of(out) if out else None


def is_plain(value: Any) -> bool:
    """Is it all there is to it, written as JSON?"""
    if isinstance(value, dict):
        return all(isinstance(k, str) and is_plain(v) for k, v in value.items())
    return all(is_plain(v) for v in value) if isinstance(value, list) else value is None or isinstance(value, (str, bool, int)) or (isinstance(value, float) and math.isfinite(value))


# what one is set up with, by its device or its config, and no more than that
FIXED = {"friendly_name", "icon", "entity_picture", "device_class", "state_class", "unit_of_measurement", "supported_features", "supported_color_modes", "attribution",
         "options", "min", "max", "step", "min_temp", "max_temp", "min_humidity", "max_humidity", "target_temp_step", "percentage_step", "editable", "id", "assumed_state",
         "min_color_temp_kelvin", "max_color_temp_kelvin", "initial", "pattern", "restore", "has_date", "has_time", "code_format", "code_arm_required"}
LISTS = re.compile(r"(^|_)(modes|list|options|sources)$")
# ... and the rest of what one is set up with (the recorder leaves these out): Home Assistant's own word for it is its capabilities, and a test holds this to them
SET_UP = {"mode", "entity_id", "order", "device_trackers", "event_types", "group_entities", "available_tones", "supported_speeds", "open_tilt_position", "closed_tilt_positions", "tilt_start_angle",
          "tilt_end_angle", "target_humidity_step", "tracking_type", "precipitation_unit", "pressure_unit", "temperature_unit", "visibility_unit", "wind_speed_unit"}


def is_setup(attr: str) -> bool:
    """Is this what one is set up with (by its device, or its config), and nothing that becomes of it?"""
    return attr != "entity_picture" and (attr in FIXED or attr in SET_UP or bool(LISTS.search(attr)))
