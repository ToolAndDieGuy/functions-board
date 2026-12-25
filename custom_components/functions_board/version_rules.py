"""What versions are compared by: the kind of a piece, a layout and a value (0.38.0)."""

from __future__ import annotations

from typing import Any

from .const import HELPER_COLLECTIONS, LAYOUT_ASIDE, PAUSE_KEYS
from .identity import domain_of
from .prints import canon
from .reader import CONFIG_DOMAINS


def item_kind(key: str, it: dict[str, Any]) -> str | None:
    """What kind of piece a version's item is: a config (automation, script, scene), a helper made in Home
    Assistant's pages, an entry (a helper set up through a form), or nothing the engine puts back."""
    dom = it.get("dom") or domain_of(key)
    if it.get("kind") == "entry":
        return "entry"
    if dom in CONFIG_DOMAINS:
        return "config"
    if dom in HELPER_COLLECTIONS:
        return "helper"
    return None


def layout_key(layout: Any, keys: set[str] | None = None) -> str:
    """A layout as versions compare it: everything but where it is scrolled to, its areas, which problems were
    dismissed, and what is empty. keys: the boxes on the board now, when a board says which they are: a place or a builder's spec
    left over from a box that is gone doesn't count then (with nobody to say, all of it counts: the worst that comes
    of that is one automatic save more)."""
    c = dict(layout) if isinstance(layout, dict) else {}
    for k in (*LAYOUT_ASIDE, "dismissed", "checks", *PAUSE_KEYS):
        c.pop(k, None)
    if keys is not None:
        c["nodes"] = {k: v for k, v in (c.get("nodes") or {}).items() if k in keys or k.startswith("tool:")} if isinstance(c.get("nodes"), dict) else c.get("nodes")
        c["builders"] = {k: v for k, v in (c.get("builders") or {}).items() if k in keys} if isinstance(c.get("builders"), dict) else c.get("builders")
    if not c.get("dir"):
        c["dir"] = "right"
    return canon({k: v for k, v in c.items() if v is not None and v != [] and v != {}})


def layout_moved(was: Any, now: Any) -> bool:
    """Has the board's layout changed since `was`: a box that was placed then is somewhere else, or anything else of
    it changed (a box the board placed meanwhile, new on the board, isn't a change)."""
    if not was or not now:
        return bool(was) != bool(now)

    def rest(lay: dict[str, Any]) -> str:
        # (rc9: Pause is live state, not the layout a person reviewed)
        return canon({**{k: v for k, v in lay.items() if k not in (*LAYOUT_ASIDE, *PAUSE_KEYS)}, "nodes": None})

    nodes_now = now.get("nodes") or {}
    return rest(was) != rest(now) or any(canon(nodes_now.get(k)) != canon(p) for k, p in (was.get("nodes") or {}).items())


def same_value(now: Any, want: Any) -> bool:
    """A helper's value as kept against what it is now: one number written two ways is one value."""
    if now == want:
        return True
    try:
        return float(now) == float(want)
    except (TypeError, ValueError):
        return False
