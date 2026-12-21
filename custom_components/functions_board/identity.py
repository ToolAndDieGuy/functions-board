"""Who a saved thing is now (0.38.0): the engine's own copy of the board's rule (frontend/lib/identity.js, 0.37.1).

One rule for everything that acts on something kept earlier (a version's items, a snapshot's, what was deleted and
kept): its domain, its platform and its unique id say who it is; its entity id only says where it was. An entity id
is gone by only when there is no identity to go by.

The board's copy and this one are held to the same answers by one file of cases, tests/shared/identity.json, which
tests/identity.test.js and tests/backend/test_identity.py both read. The board's goes when the engine's last user in
the browser does.

saved: {"key": the entity id it had, "dom", "id": its unique id (a config's id, a helper's id), "platform", "yaml"}
ents: the entity registry's entries, each {"entity_id", "platform", "unique_id"}; has(entity_id): is anything there
→ {"state", "id", "holder"} (and "ids" when ambiguous)
  same       it is where it was (id: its entity id)
  renamed    it has another entity id now (id); holder: its old entity id when something else has that now
  reused     it is gone, and its old entity id is another thing's now (holder)
  missing    it is gone, and nothing has its entity id
  ambiguous  more than one entity answers to its identity (ids): nothing is done to either
  byname     it has no identity to go by, and something has its entity id (id): the best that can be known
"""

from __future__ import annotations

from collections.abc import Callable, Iterable
import re
from typing import Any


def platform_of(dom: str) -> str:
    """The platform a domain's own things are registered under."""
    return "homeassistant" if dom == "scene" else dom


def domain_of(entity_id: Any) -> str:
    """An entity id's domain."""
    return str(entity_id or "").split(".", 1)[0]


def same_identity(ents: Iterable[dict[str, Any]], dom: str, platform: str, uid: Any) -> list[dict[str, Any]]:
    """The registry entries with one identity: the same domain, platform and unique id (two integrations, or a
    sensor and a binary sensor of one integration, may share a unique id)."""
    return [
        e
        for e in ents or ()
        if e
        and domain_of(e.get("entity_id")) == dom
        and e.get("platform") == platform
        and e.get("unique_id") is not None
        and str(e["unique_id"]) == str(uid)
    ]


def identify(saved: dict[str, Any], ents: Iterable[dict[str, Any]], has: Callable[[str], bool] | None) -> dict[str, Any]:
    """Who a saved thing is now."""
    ents = list(ents or ())
    key = saved.get("key")
    dom = saved.get("dom") or domain_of(key)
    raw = saved.get("id")
    uid = None if raw is None or raw == "" else str(raw)
    there = bool(has and has(key))
    if uid is None:
        return {"state": "byname", "id": key, "holder": None} if there else {"state": "missing", "id": None, "holder": None}
    mine = same_identity(ents, dom, saved.get("platform") or platform_of(dom), uid)
    if len(mine) > 1:
        return {"state": "ambiguous", "id": None, "holder": None, "ids": [e["entity_id"] for e in mine]}
    if len(mine) == 1:
        if mine[0]["entity_id"] == key:
            return {"state": "same", "id": key, "holder": None}
        return {"state": "renamed", "id": mine[0]["entity_id"], "holder": key if there else None}
    return {"state": "reused", "id": None, "holder": key} if there else {"state": "missing", "id": None, "holder": None}


def is_identity(entry: dict[str, Any], dom: str, platform: str, uid: Any) -> bool:
    """Is this registry entry the thing with that identity?"""
    return len(same_identity([entry], dom, platform, uid)) == 1


def live_id(saved: dict[str, Any], ents: Iterable[dict[str, Any]], has: Callable[[str], bool] | None) -> str | None:
    """The entity id it has now, when it is there and known to be the same thing (or there is only its name)."""
    r = identify(saved, ents, has)
    return r["id"] if r["state"] in ("same", "renamed", "byname") else None


def names_id(cfg: Any, entity_id: Any) -> bool:
    """Does a config name this entity id? As a whole id, wherever it is written: a target, a trigger, inside a
    template (`light.kitchen` is not named by `light.kitchen_2` or `xlight.kitchen`; `states.light.kitchen.state`
    names it), and in a template's subscript form, states.input_boolean['guest'] (either quote): a key or any
    string of the config."""
    if cfg is None or not entity_id:
        return False
    eid = str(entity_id)
    dot = eid.find(".")
    # (the word boundary as the board's: letters, digits and _ of ASCII)
    whole = re.compile(rf"(?:\A|[^A-Za-z0-9_.]|(?a:\b)states\.){re.escape(eid)}(?:\Z|[^A-Za-z0-9_])")
    sub = (
        re.compile(rf"(?:\A|[^A-Za-z0-9_.])states\.{re.escape(eid[:dot])}\[\s*(['\"]){re.escape(eid[dot + 1:])}\1\s*\]")
        if dot > 0
        else None
    )

    def hit(text: str) -> bool:
        return bool(whole.search(text) or (sub is not None and sub.search(text)))

    def walk(v: Any) -> bool:
        if isinstance(v, str):
            return hit(v)
        if isinstance(v, list):
            return any(walk(x) for x in v)
        if isinstance(v, dict):
            return any(hit(str(k)) or walk(x) for k, x in v.items())
        return False

    return walk(cfg)


_CHAIN = re.compile(r"(?a)[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+")
_SUBSCRIPT = re.compile(r"(?a)states\.([A-Za-z0-9_]+)\[\s*(['\"])([A-Za-z0-9_]+)\2\s*\]")


def ids_named(cfg: Any) -> set[str]:
    """(rc4) Every entity id a config may name, as text: one rule for what a version, a snapshot and a kept copy
    keep the identity of, and for what is looked at again before a config is written. The other side of `names_id`:
    whatever that would find for an entity id is among these. A whole id wherever it is written (a target, a
    trigger, a key, inside a template), each neighbouring pair of a dotted run (`states.light.gate.state` gives
    states.light, light.gate and gate.state: the caller keeps those that are entities), and a template's subscript
    form, states.light['gate']. What a template builds as it runs (`'light.' ~ name`) can't be known from its text."""
    out: set[str] = set()

    def text(v: str) -> None:
        for run in _CHAIN.findall(v):
            parts = run.split(".")
            for a, b in zip(parts, parts[1:]):
                out.add(f"{a}.{b}")
        for m in _SUBSCRIPT.finditer(v):
            out.add(f"{m.group(1)}.{m.group(3)}")

    def walk(v: Any) -> None:
        if isinstance(v, str):
            text(v)
        elif isinstance(v, list):
            for x in v:
                walk(x)
        elif isinstance(v, dict):
            for k, x in v.items():
                text(str(k))
                walk(x)

    walk(cfg)
    return out
