"""Fingerprints the engine compares by (0.38.0): the board's own forms, written so both sides answer alike.

The board has always told "is the function this version?" by a short fingerprint of what the version holds
(frontend/lib/constants.js: canon, verPrint, verBehaves). Now that the integration reads a function itself, it makes
the same fingerprints, character for character: a version saved by a board from before still reads as unchanged.

- canon(v): one text for a value, as JavaScript's JSON.stringify writes it with every object's keys in order
  (numbers as JavaScript prints them: 1.0 is 1; keys that are array indexes first, by number, as its objects keep them);
- ver_print(snapshot, fmt): fmt 1 is the board's verPrint (who is in the function and each automation's, script's and
  UI helper's config); fmt 2 (0.38.0) is everything Make active would write: the same over every kind a version keeps
  now (scenes and form helpers too), each setting's value, and each piece's registry settings. Which automations are
  on is in neither, as before: turning one on or off never makes a function "changed";
- ver_behaves(cfg): what makes an automation or script behave, in one form.

Held to the board's answers by tests/shared/prints.json (tests/backend/test_prints.py).
"""

from __future__ import annotations

from decimal import Decimal
import hashlib
import json
import math
from typing import Any

from homeassistant.helpers.json import json_bytes

from .const import HELPER_COLLECTIONS

# the kinds of items a version held before 0.38.0 (fmt 1): what its fingerprint was made over
FMT1_DOMAINS = frozenset({"automation", "script", *HELPER_COLLECTIONS})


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


def plain(v: Any) -> Any:
    """What a browser would have been sent: plain data, a copy. (0.39.0b11) What none can be sent (a number longer than 64 bits, whose
    automation Home Assistant's own editor can't open either) is as Python writes it: one of those kept every function after its own
    from being looked at."""
    try:
        return json.loads(json_bytes(v))
    except (TypeError, ValueError):
        return json.loads(json.dumps(v, default=str))


def same(a: Any, b: Any) -> bool:
    """Two values alike, whatever the order of their keys."""
    return canon(a) == canon(b)


def short_hash(text: str) -> str:
    """The board's short fingerprint of a text: two 32-bit running hashes and its length."""
    h1, h2 = 0x811C9DC5, 0x01000193
    raw = _u16(text)
    for i in range(0, len(raw), 2):
        c = (raw[i] << 8) | raw[i + 1]
        h1 = ((h1 ^ c) * 16777619) & 0xFFFFFFFF
        h2 = ((h2 ^ c) * 2246822519) & 0xFFFFFFFF
    return f"{h1:08x}{h2:08x}{len(raw) // 2:x}"


def mark(row: Any) -> str:
    """(0.39.0b9) A short mark of what something of the board's own holds (a saved check, a layout): the same whatever order
    its keys are in, another when anything of it is. The integration alone works it out; a board hands it back as it got it."""
    return hashlib.sha1(json.dumps(row, sort_keys=True, ensure_ascii=False, separators=(",", ":"), default=str).encode(), usedforsecurity=False).hexdigest()[:16]


def ver_print(snapshot: dict[str, Any], fmt: int = 1) -> str:
    """A function's fingerprint as a version of the given format would have it."""
    snap = snapshot or {}
    items = snap.get("items") or {}
    members = js_sorted(snap.get("members") or [])
    if fmt < 2:
        keys = [k for k in items if ((items[k] or {}).get("dom") or str(k).split(".", 1)[0]) in FMT1_DOMAINS and (items[k] or {}).get("kind") != "entry"]
        # (members too as a version from before had them: every entity and device with the label)
        return short_hash(canon([members, [[k, (items[k] or {}).get("cfg") or None] for k in js_sorted(keys)]]))
    body = [
        members,
        [[k, (items[k] or {}).get("cfg") or None] for k in js_sorted(items)],
        [[k, (items[k] or {}).get("value")] for k in js_sorted(items) if "value" in (items[k] or {})],
        [[k, (items[k] or {}).get("reg")] for k in js_sorted(items) if (items[k] or {}).get("reg")],
    ]
    return "2" + short_hash(canon(body))


_BEHAVE = {
    "triggers": ("triggers", "trigger"),
    "conditions": ("conditions", "condition"),
    "actions": ("actions", "action"),
    "sequence": ("sequence",),
    "mode": ("mode",),
    "max": ("max",),
    "max_exceeded": ("max_exceeded",),
    "variables": ("variables",),
    "trigger_variables": ("trigger_variables",),
    "fields": ("fields",),
    "use_blueprint": ("use_blueprint",),
    # (rc11) whether it comes up on: a config that only lost its `initial_state` was taken for landed before Home
    # Assistant had loaded it, so what was switched just after was switched on the automation it replaced
    "initial_state": ("initial_state",),
}
_LISTS = frozenset({"triggers", "conditions", "actions", "sequence"})


def ver_behaves(cfg: Any) -> str:
    """What makes an automation or script behave, in one form: its triggers, conditions and steps (a singular key as
    the plural, one without a list as a list of one, none as an empty list), its mode (none: single), how many runs at
    once (none: 10), its variables, fields and blueprint. An alias, a description or an id are not in it."""
    c = cfg if isinstance(cfg, dict) else {}
    out: dict[str, Any] = {}
    for key, names in _BEHAVE.items():
        v = next((c[n] for n in names if c.get(n) is not None), None)
        if key in _LISTS:
            out[key] = [] if v is None else v if isinstance(v, list) else [v]
        elif key == "mode":
            out["mode"] = v or "single"
        elif key == "max":
            out["max"] = 10 if v is None else v
        elif v is not None and not (isinstance(v, dict) and not v):
            out[key] = v
    return canon(out)


def as_saved(now: Any, want: Any, dom: str) -> bool:
    """Is what's there now what was saved? Every field the saved one has must be so (its own id aside: the key it is
    kept under); a field Home Assistant keeps besides is no difference; and for an automation or script, what makes
    it behave is compared both ways (a trigger, condition or step added since is a difference)."""
    if not isinstance(now, dict):
        return False
    w = want if isinstance(want, dict) else {}
    # (rc13, an audit: M05) what makes it behave is compared in one form only (below): written the old way (`trigger`,
    # `action`), Home Assistant runs it with the names of now, and it was never seen to be there
    skip = {"id"} | ({n for names in _BEHAVE.values() for n in names} if dom in ("automation", "script") else set())
    if any(f not in skip and canon(now.get(f)) != canon(w[f]) for f in w):
        return False
    return dom not in ("automation", "script") or ver_behaves(now) == ver_behaves(w)


def swap_devices(v: Any, mapping: dict[str, str]) -> Any:
    """A config with replaced devices' ids swapped for the ones picked."""
    if not mapping:
        return v
    if isinstance(v, list):
        return [swap_devices(x, mapping) for x in v]
    if isinstance(v, dict):
        return {k: swap_devices(x, mapping) for k, x in v.items()}
    if isinstance(v, str) and mapping.get(v):
        return mapping[v]
    return v


def device_ids_in(v: Any, out: set[str] | None = None) -> set[str]:
    """Every device id a config names, at any depth."""
    out = set() if out is None else out
    if isinstance(v, list):
        for x in v:
            device_ids_in(x, out)
    elif isinstance(v, dict):
        for k, x in v.items():
            if k == "device_id":
                for d in x if isinstance(x, list) else [x]:
                    if isinstance(d, str) and len(d) == 32 and all(ch in "0123456789abcdef" for ch in d):
                        out.add(d)
            else:
                device_ids_in(x, out)
    return out
