"""The put-back engine (0.38.0): one way to make things as they were kept, in the integration.

It compares what was kept (`target`: a snapshot of the home, a version's pieces, what a delete kept) with what is
there now (`now`, read the same way by reader.py), plans the steps in an order a person can check, and carries out
the ones ticked, every change through the write gateway (gateway.py). It is the board's restore engine
(frontend/lib/restore.js, 0.22.0 to 0.37.2), moved here rule for rule so it runs with no browser open: Versions'
Make active (switching.py), Snapshots' Put back and a deleted item's Undo all use it, and the browser's copy is gone.

Items are keyed as snapshots key them: automation:<entity id>, script:…, scene:…, helper:<domain>:<id>,
entry:<config entry id>, entity:<entity id>, device:<id>, area:<id>, label:<id>, category:<scope>:<id>, board:data,
board:checks. What changed since and what's gone is ticked to start with; what was added since is not (deleting
needs someone's say). A helper set up through a form that's gone can't be made again here: it is listed to make in
Home Assistant.

The rules it carries (each found the hard way, 0.22.0 to 0.37.2):
- who a thing is, is its identity (a config's id; an entity's domain, platform and unique id), never its entity id;
- helpers before the configs that name them; a step whose prerequisite wasn't put back is held, not written;
- an entity id that is another thing's now is never taken back, and what names it is listed to look at;
- each write only over what the plan read (`still`), and one found gone is made again only while it is still gone;
- a label made again under a new id goes into the configs, registry entries and board data that named it;
- one step failing doesn't stop the others; no snapshot, or not allowed, stops the batch.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Iterable
import re
from typing import Any

from .gateway import Gateway, Refused
from .identity import domain_of, is_identity, names_id
from .prints import same

# the order things are put back in: what others name comes before what names it
KINDS = ("label", "category", "helper", "entry", "automation", "script", "scene", "entity", "device", "area", "board")
CONFIGS = frozenset({"automation", "script", "scene"})
# a write refused for one of these refuses every write after it: the batch stops
FATAL = frozenset({"no_snapshot", "not_allowed", "not_set_up", "not_started", "kept_full"})
# the registry fields a put-back writes (a device's and an area's labels only: what the board changes on them)
REG = {"entity": ("name", "icon", "area_id", "labels", "categories"), "device": ("labels",), "area": ("labels",)}


def kind_of(key: str) -> str:
    """What kind of item a key is."""
    return key.split(":", 1)[0]


def _rest(key: str) -> str:
    return key[key.index(":") + 1 :]


def restore_name(key: str, item: dict[str, Any] | None) -> str:
    """An item's name for people."""
    it = item or {}
    cfg = it.get("cfg") if isinstance(it.get("cfg"), dict) else {}
    return str(cfg.get("alias") or cfg.get("name") or it.get("name") or it.get("title") or it.get("entity_id") or _rest(key))


def pick(it: dict[str, Any] | None, fields: tuple[str, ...] | list[str]) -> dict[str, Any]:
    """An item's registry settings, each in one form."""
    out: dict[str, Any] = {}
    for f in fields:
        if f == "labels":
            out[f] = sorted((it or {}).get("labels") or [])
        elif f == "categories":
            out[f] = dict((it or {}).get("categories") or {})
        else:
            out[f] = (it or {}).get(f)
    return out


def _renamed_since(target: dict[str, Any], now: dict[str, Any]) -> dict[str, Any]:
    """(0.22.2) An automation, script or scene whose entity id changed since (the same config id), and its registry
    entry (the same domain, platform and unique id), is the same item, not one gone and one added: what's there now
    is filed under the kept key, so the step changes it where it is and it keeps the entity id it has now."""
    out = dict(now)

    def same_item(k: str, t: dict[str, Any], nk: str, n: dict[str, Any]) -> bool:
        kind = kind_of(k)
        if kind != kind_of(nk):
            return False
        if kind in CONFIGS:
            return t.get("id") is not None and str(t["id"]) == str(n.get("id"))
        if kind == "entity":
            return (
                bool(t.get("platform"))
                and t.get("unique_id") is not None
                and t["platform"] == n.get("platform")
                and str(t["unique_id"]) == str(n.get("unique_id"))
                and domain_of(_rest(k)) == domain_of(_rest(nk))
            )
        return False

    free = [k for k in now if k not in target]
    for k, t in target.items():
        if k in now or not (kind_of(k) in CONFIGS or kind_of(k) == "entity") or not isinstance(t, dict):
            continue
        nk = next((x for x in free if x in out and isinstance(now[x], dict) and same_item(k, t, x, now[x])), None)
        if nk:
            out[k] = now[nk]
            del out[nk]
    return out


def _ident_key(key: str, it: dict[str, Any] | None) -> str | None:
    """Who an item is, whatever its entity id; None when it has nothing to go by."""
    kind = kind_of(key)
    if not it:
        return None
    if kind in CONFIGS:
        return f"{kind}|{it['id']}" if it.get("id") is not None else None
    if kind == "entity":
        return "|".join(["entity", domain_of(key[7:]), str(it["platform"]), str(it["unique_id"])]) if it.get("platform") and it.get("unique_id") is not None else None
    return None


def _registry_item(e: dict[str, Any]) -> dict[str, Any]:
    """An entity's registry entry as a snapshot keeps it."""
    return {
        "entity_id": e.get("entity_id"),
        "platform": e.get("platform"),
        "unique_id": e.get("unique_id"),
        "config_entry_id": e.get("config_entry_id"),
        "name": e.get("name"),
        "icon": e.get("icon"),
        "area_id": e.get("area_id"),
        "labels": sorted(e.get("labels") or []),
        "categories": dict(e.get("categories") or {}),
        "disabled_by": e.get("disabled_by"),
        "hidden_by": e.get("hidden_by"),
    }


def _reused(kind: str, t: dict[str, Any] | None, n: dict[str, Any] | None) -> bool:
    """(0.36.3) The same key, but not the same thing: an entity id used since by another entity, or by another
    config. Its old settings aren't put on what has the id now."""
    if not t or not n:
        return False
    if kind == "entity":
        return bool(t.get("platform") and n.get("platform") and t.get("unique_id") is not None and n.get("unique_id") is not None) and (
            t["platform"] != n["platform"] or str(t["unique_id"]) != str(n["unique_id"])
        )
    if kind in CONFIGS:
        return t.get("id") is not None and n.get("id") is not None and str(t["id"]) != str(n["id"])
    return False


def label_moves(keys: Any, labels: dict[str, str]) -> tuple[dict[str, str], list[str]]:
    """(rc21) Which of the board's keys (functions, layouts, checks, each under a label's id) move to their label's
    new id, worked out for all of them at once: {old: new}, and the ones that stay because the new id is held by a
    key that itself stays (both are kept where they are). A key whose place is being left by another mover is free:
    labels renamed in a chain (a made again as b, b as c) or swapped each go where they belong. Decided one key at a
    time, the first was taken for a clash and its function was left under an id no label has."""
    keys = list(dict.fromkeys(keys))
    moving = {k for k in keys if labels.get(k) and labels[k] != k}
    clash: set[str] = set()
    while True:
        stay = (set(keys) - moving) | clash
        more = {k for k in moving - clash if labels[k] in stay}
        seen: set[str] = set()
        for k in (k for k in keys if k in moving and k not in clash and k not in more):
            if labels[k] in seen:
                more.add(k)
            seen.add(labels[k])
        if not more:
            break
        clash |= more
    return {k: labels[k] for k in keys if k in moving and k not in clash}, [k for k in keys if k in clash]


def plan(target: dict[str, Any], now: dict[str, Any], ents: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    """The steps from now to what was kept: [{key, kind, change: changed | gone | added | label, how, name, tick,
    target, now, …}] in the order they're carried out.
      how: save (a config), make (made again), update, delete, options (a form helper's settings), registry, board,
      relabel, manual (with why)
    ents: Home Assistant's whole entity registry as it is now, to tell what was renamed since from what is gone."""
    steps: list[dict[str, Any]] = []
    raw = now
    now = _renamed_since(target, now)
    keys = [k for k in dict.fromkeys([*target, *now]) if kind_of(k) in KINDS]
    # (rc2, R01, R16) what is at an entity id now, from the whole registry: one with no label isn't in what's read
    # of now, but it is there (the same thing, to put its settings back on; or another thing, never written over)
    by_eid = {e["entity_id"]: e for e in ents or () if isinstance(e, dict) and e.get("entity_id")}
    for key in keys:
        kind, t, n = kind_of(key), target.get(key), now.get(key)
        if kind == "entity" and t and n is None and (occ := by_eid.get(_rest(key))) is not None:
            n = now[key] = _registry_item(occ)

        def step(change: str, how: str, **extra: Any) -> None:
            steps.append({"key": key, "kind": kind, "change": change, "how": how, "name": restore_name(key, t or n), "tick": change != "added" and how != "manual", "target": t, "now": n, **extra})

        if _reused(kind, t, n):
            step("changed", "manual", why="reused_id")
            continue
        if kind in ("entity", "device", "area"):
            f = REG[kind]
            a, b = pick(t, f), pick(n, f)
            tags = ("labels", "categories")
            # a device or area with no label now isn't in what's read of now: it's there, with none
            if t and not n and kind != "entity":
                if t.get("labels"):
                    step("changed", "registry")
                continue
            if t and n:
                if not same(a, b):
                    step("changed", "registry")
            elif t:
                step("gone", "registry")  # its settings, once what it's made from is there again
            elif kind != "area" and not same(pick(n, tags), pick(None, tags)):
                step("added", "registry")  # labelled or filed since
            elif kind == "area" and (n or {}).get("labels"):
                step("added", "registry")
            continue
        if t and n and same(t, n):
            continue
        if kind == "board":
            # (rc2, R16) kept empty is kept: no saved checks then is a step back to none
            if key in target and not same(t or {}, n or {}):
                step("changed" if n is not None else "gone", "board")
            continue
        if kind in CONFIGS:
            if t:
                step("changed" if n else "gone", "save")
            else:
                step("added", "delete")
        elif kind == "helper":
            if t:
                step("changed" if n else "gone", "update" if n else "make")
            else:
                step("added", "delete")
        elif kind == "entry":
            if t and n:
                if not same(t.get("options"), n.get("options")):
                    step("changed", "options")
            elif t:
                step("gone", "manual", why="entry_gone")
            else:
                step("added", "delete")
        elif kind in ("label", "category"):
            if t:
                step("changed" if n else "gone", "update" if n else "make")
            else:
                step("added", "delete")
    _depend(steps, target, now, raw, ents)
    # something added since that is one of the kept items itself (the same identity) under another entity id is
    # never offered to delete as an extra: it is listed to look at
    own = {i for i in (_ident_key(k, t) for k, t in target.items() if isinstance(t, dict)) if i}
    for st in steps:
        if st["change"] == "added" and (st["kind"] in CONFIGS or st["kind"] == "entity") and _ident_key(st["key"], st["now"]) in own:
            st.update(how="manual", why="renamed_since", tick=False)

    def rank(s: dict[str, Any]) -> int:
        if s["change"] == "added" and s["how"] == "delete":
            return 20 + (1 if s["kind"] in ("label", "category") else 0)
        return KINDS.index(s["kind"])

    return sorted(steps, key=lambda s: (rank(s), s["key"]))


def labels_named(cfg: Any) -> list[str]:
    """The labels a config names where Home Assistant types one (label_id, one or a list)."""
    out: dict[str, None] = {}

    def walk(v: Any) -> None:
        if isinstance(v, list):
            for x in v:
                walk(x)
        elif isinstance(v, dict):
            for k, x in v.items():
                if k == "label_id":
                    for lab in x if isinstance(x, list) else [x]:
                        if isinstance(lab, str):
                            out[lab] = None
                else:
                    walk(x)

    walk(cfg)
    return list(out)


def _helper_entity(key: str, t: dict[str, Any] | None, target: dict[str, Any]) -> str | None:
    """The entity id a kept helper had: kept with it, or on its registry entry (its platform and unique id)."""
    if t and t.get("entity_id"):
        return t["entity_id"]
    m = re.match(r"^helper:([^:]+):(.*)$", key)
    if not m:
        return None
    dom, hid = m.group(1), m.group(2)
    for x, it in target.items():
        if x.startswith(f"entity:{dom}.") and isinstance(it, dict) and it.get("platform") == dom and str(it.get("unique_id")) == str(hid):
            return x[7:]
    return None


def _depend(steps: list[dict[str, Any]], target: dict[str, Any], now: dict[str, Any], raw: dict[str, Any], ents: list[dict[str, Any]] | None) -> None:
    """What a step needs done before it, known when the plan is made, so a review shows it:
    - a config to be saved that names a helper being made again or updated, or a label being made again, `needs`
      that step: should that one fail, the config isn't saved pointing at nothing (or at what has the id now);
    - a helper being made again whose old entity id is another thing's now can't have it back (`idTaken`), and an
      entity kept under an entity id that is another thing's now, or that has another entity id now: a config
      naming that id would point at the other thing, or at nothing. It is listed to look at (`needs_id`);
    - a config not otherwise changed that names a label being made again is a step of its own (`relabel`);
    - an entity's, device's or area's labels need the labels made again among them (`labelNeeds`);
    - the board's own data keyed by a label being made again needs that label, or moves to its new id."""
    label_make = [s for s in steps if s["kind"] == "label" and s["how"] == "make"]
    helper_make = [s for s in steps if s["kind"] == "helper" and s["how"] == "make"]
    helper_put = [s for s in steps if s["kind"] == "helper" and s["how"] in ("make", "update")]
    for s in helper_put:
        s["entity"] = _helper_entity(s["key"], s["target"], target)
        # (what has its entity id now isn't it: it is gone)
        if s["how"] == "make" and s["entity"] and now.get("entity:" + s["entity"]):
            s["idTaken"] = s["entity"]
    moved: dict[str, None] = {}
    # who each entity was: kept with its registry settings, or (rc4, D04) only as one a config names ("named:all":
    # an entity with no label has no item of its own in a snapshot, and a config can name it all the same)
    kept_ids: dict[str, dict[str, Any]] = {}
    for key, t in target.items():
        if kind_of(key) == "entity" and isinstance(t, dict) and t.get("platform") and t.get("unique_id") is not None:
            kept_ids[key[7:]] = t
    named = target.get("named:all")
    for eid, v in (named.items() if isinstance(named, dict) else ()):
        if eid not in kept_ids and isinstance(v, dict) and v.get("platform") and v.get("id") is not None:
            kept_ids[eid] = {"platform": v["platform"], "unique_id": v["id"]}
    # (the registry looked up by entity id and by identity once: a home has thousands of entities)
    at = {e.get("entity_id"): e for e in ents} if ents is not None else {}
    by_ident: dict[tuple[str, Any, str], list[dict[str, Any]]] = {}
    for e in ents or ():
        if e.get("unique_id") is not None:
            by_ident.setdefault((domain_of(e.get("entity_id")), e.get("platform"), str(e["unique_id"])), []).append(e)
    for eid, t in kept_ids.items():
        key, n = "entity:" + eid, raw.get("entity:" + eid)
        dom = domain_of(eid)

        def it(x: Any, t: dict[str, Any] = t) -> bool:
            return bool(x) and x.get("platform") == t["platform"] and x.get("unique_id") is not None and str(x["unique_id"]) == str(t["unique_id"])

        if n and it(n) and (not n.get("entity_id") or n["entity_id"] == eid):
            continue
        # (rc2, R01) what holds its entity id now, from the whole registry (one with no label isn't read as now)
        if n is None and ents is not None and (occ := at.get(eid)) is not None and not it(occ):
            moved[eid] = None
            continue
        if ents is not None:
            elsewhere = [e for e in by_ident.get((dom, t["platform"], str(t["unique_id"])), ()) if e["entity_id"] != eid]
        else:
            elsewhere = [k for k in raw if kind_of(k) == "entity" and k != key and domain_of(k[7:]) == dom and it(raw[k])]
        # another thing has its entity id now, or it has another entity id now
        if (n and not it(n)) or elsewhere:
            moved[eid] = None
    lids = {s["key"][6:]: s["key"] for s in label_make}
    for s in steps:
        if s["kind"] not in CONFIGS or s["how"] != "save":
            continue
        cfg = (s["target"] or {}).get("cfg")
        own = _rest(s["key"])
        needs = [lids[lab] for lab in labels_named(cfg) if lab in lids] + [h["key"] for h in helper_put if h.get("entity") and names_id(cfg, h["entity"])]
        if needs:
            s["needs"] = needs
        taken = list(dict.fromkeys([h["idTaken"] for h in helper_make if h.get("idTaken") and names_id(cfg, h["idTaken"])] + [m for m in moved if m != own and names_id(cfg, m)]))
        if taken:
            s.update(how="manual", why="needs_id", tick=False, ids=taken)
    for s in steps:
        if s["kind"] in ("entity", "device", "area") and s.get("target"):
            ln = [lids[lab] for lab in s["target"].get("labels") or [] if lab in lids]
            if ln:
                s["labelNeeds"] = ln
    if not label_make:
        return
    for key in ("board:data", "board:checks"):
        t = target.get(key)
        if not t:
            continue
        cur = now.get(key) or t

        def keys_of(d: dict[str, Any], key: str = key) -> list[str]:
            return [*(d.get("functions") or []), *(d.get("layouts") or {})] if key == "board:data" else list(d or {})

        named = [lab for lab in dict.fromkeys([*keys_of(t), *keys_of(cur or {})]) if lab in lids]
        if not named:
            continue
        s = next((x for x in steps if x["key"] == key), None)
        if s is not None:
            s["needs"] = list(dict.fromkeys([*(s.get("needs") or []), *[lids[lab] for lab in named]]))
        else:
            steps.append({"key": key, "kind": "board", "change": "label", "how": "relabel", "name": restore_name(key, t), "tick": True, "target": t, "now": now.get(key), "needs": [lids[lab] for lab in named], "labelIds": named})
    planned = {s["key"] for s in steps}
    for key in [k for k in now if kind_of(k) in CONFIGS and k not in planned]:
        named = [lab for lab in labels_named((now[key] or {}).get("cfg")) if lab in lids]
        if named:
            steps.append({"key": key, "kind": kind_of(key), "change": "label", "how": "relabel", "name": restore_name(key, now[key]), "tick": True, "target": target.get(key), "now": now[key], "needs": [lids[lab] for lab in named], "labelIds": named})


def entry_answers(schema: list[dict[str, Any]] | None, options: Any) -> dict[str, Any]:
    """(0.36.8) A form helper's stored settings as answers to its settings form: only the fields the form has (a
    folded section's under the section's name, or at the top for an older entry), and no empty one."""
    opts = options if isinstance(options, dict) else {}
    out: dict[str, Any] = {}
    for f in schema or []:
        if not f or not f.get("name"):
            continue
        name = f["name"]
        if f.get("type") == "expandable" and isinstance(f.get("schema"), list):
            sec = opts.get(name) if isinstance(opts.get(name), dict) else {}
            inner = {}
            for x in f["schema"]:
                if not x or not x.get("name"):
                    continue
                v = sec.get(x["name"]) if sec.get(x["name"]) is not None else opts.get(x["name"])
                if v is not None:
                    inner[x["name"]] = v
            if inner:
                out[name] = inner
        elif opts.get(name) is not None:
            out[name] = opts[name]
    return out


def relabel_config(cfg: Any, labels: dict[str, str]) -> tuple[Any, list[str]]:
    """(0.36.3) A config with the labels made again under new ids put in where Home Assistant types a label
    (label_id); templates are left as written, and the old ids they quote are listed."""
    old = [k for k, v in (labels or {}).items() if v and v != k]
    if not old or not cfg:
        return cfg, []
    tpl: dict[str, None] = {}

    def walk(v: Any) -> Any:
        if isinstance(v, list):
            return [walk(x) for x in v]
        if isinstance(v, str):
            if "{{" in v or "{%" in v:
                for o in old:
                    if re.search(rf"(['\"]){re.escape(o)}\1", v):
                        tpl[o] = None
            return v
        if not isinstance(v, dict):
            return v
        out = {}
        for k, x in v.items():
            if k == "label_id":
                out[k] = [labels.get(y) or y if isinstance(y, str) else y for y in x] if isinstance(x, list) else (labels.get(x) or x if isinstance(x, str) else x)
            else:
                out[k] = walk(x)
        return out

    return walk(cfg), list(tpl)


class Context:
    """What carrying a plan out needs besides the gateway. Every member may be left None."""

    def __init__(
        self,
        *,
        still: Callable[[dict[str, Any]], Awaitable[bool]] | None = None,
        record: Callable[[dict[str, Any]], Awaitable[dict[str, Any]] | dict[str, Any]] | None = None,
        read_config: Callable[[str, str], Awaitable[dict[str, Any] | None]] | None = None,
        set_board: Callable[[dict[str, Any]], Awaitable[None]] | None = None,
        set_checks: Callable[[dict[str, Any]], Awaitable[None]] | None = None,
        relabel_board: Callable[[dict[str, str], str], Awaitable[dict[str, Any] | None]] | None = None,
        joins: list[str] | None = None,
        off: Iterable[str] = (),
        of: str | None = None,
        later: bool = False,
    ) -> None:
        """still(step): is what this goes over still what the plan read (and one found gone, gone still)?
        record(step): what is about to be deleted, whole, for the gateway to keep.
        read_config(kind, id): a config as it is now, for a relabel step.
        set_board / set_checks / relabel_board: the board's own data.
        joins (rc14): labels everything carried out is given afterwards (a version's function).
        off (rc14): the keys of automations that are to be off once they are there.
        of (rc16): the kept copy this is made from.
        later (rc18): whoever asks finishes what was made off itself (`res["open"]`), once it has done the rest."""
        self.of = of
        self.later = later
        self.joins = joins or []
        self.off = set(off)
        self.still = still
        self.record = record
        self.read_config = read_config
        self.set_board = set_board
        # (rc21) is the board's data (or its checks) still what the review saw? asked just before it is written
        self.board_same: Callable[[str, Any], bool] | None = None
        self.set_checks = set_checks
        self.relabel_board = relabel_board


async def apply(steps: list[dict[str, Any]], gw: Gateway, ctx: Context | None = None) -> dict[str, Any]:  # noqa: C901, PLR0912, PLR0915
    """Carry out the ticked steps. → {done: [key], failed: [{key, name, error, code}], skipped: [key] (an entity's
    settings with nothing to put them on), made: {'<domain>:<old id>': new id} (helpers made again), notes, held:
    [{key, name, needs}], wrote: {key: config as saved}, kept: {key: id of the copy a delete kept}, open: {key: what
    config_finish is to be given, of the automations made off and not finished}}."""
    ctx = ctx or Context()
    done: list[str] = []
    failed: list[dict[str, Any]] = []
    skipped: list[str] = []
    notes: list[dict[str, Any]] = []
    held: list[dict[str, Any]] = []
    labels: dict[str, str] = {}
    cats: dict[str, str] = {}
    made: dict[str, str] = {}
    wrote: dict[str, Any] = {}
    kept: dict[str, str] = {}
    bad: set[str] = set()
    dead: set[str] = set()
    taken: set[str] = set()
    moved: dict[str, str] = {}
    open_: dict[str, dict[str, Any]] = {}

    def map_labels(names: Any) -> list[str]:
        # a label that couldn't be made again isn't put on anything
        return [labels.get(lab) or lab for lab in names or [] if lab not in dead]

    # (rc14) the labels an automation is about to have, for the gateway: what it is saved into may be paused
    settings = {s["key"]: s.get("target") or {} for s in steps if s.get("tick") and s["kind"] == "entity"}

    def own_of(key: str) -> str:
        # an automation's own settings among the steps (of a kept copy, the only ones there are: renamed since or not)
        return next(iter(settings), "") if ctx.of else f"entity:{_rest(key)}"

    def joins(s: dict[str, Any]) -> list[str] | None:
        # (rc17) None: its settings aren't part of this, so nothing is said of its labels (none at all is something said)
        own = settings.get(own_of(s["key"]))
        return None if own is None and not ctx.joins else [*ctx.joins, *map_labels((own or {}).get("labels"))]

    def map_cats(c: Any) -> dict[str, str]:
        return {scope: cats.get(f"{scope}:{cid}") or cid for scope, cid in (c or {}).items()}

    names_of = {s["key"]: s["name"] for s in steps}

    async def record_of(s: dict[str, Any]) -> dict[str, Any] | None:
        if ctx.record is None:
            return None
        rec = ctx.record(s)
        return await rec if hasattr(rec, "__await__") else rec  # type: ignore[misc]

    for s in [x for x in steps if x.get("tick")]:
        t, n = s.get("target") or {}, s.get("now") or {}
        key, kind, how = s["key"], s["kind"], s["how"]
        item_id = _rest(key)
        try:
            if how == "manual":
                continue
            # what it needs wasn't put back (it failed, came back under another entity id, or wasn't asked for):
            # this one is left as it is and said, rather than saved naming what isn't there
            miss = [k for k in s.get("needs") or [] if k in bad or k not in done]
            if miss:
                held.append({"key": key, "name": s["name"], "needs": miss})
                continue
            if how == "relabel":
                # only where the label came back under another id, only that field, on what is there now
                if not any(labels.get(lab) and labels[lab] != lab for lab in s["labelIds"]):
                    done.append(key)
                    continue
                if kind == "board":
                    remap = {lab: labels[lab] for lab in s["labelIds"] if labels.get(lab) and labels[lab] != lab}
                    r = await ctx.relabel_board(remap, item_id) if ctx.relabel_board else None
                    if r and r.get("collisions"):
                        notes.append({"key": key, "name": s["name"], "why": "board_taken", "id": ", ".join(r["collisions"])})
                    done.append(key)
                    continue
                cur = await ctx.read_config(kind, str(n.get("id"))) if ctx.read_config else n.get("cfg")
                cfg, tpl = relabel_config(cur, labels)
                if tpl:
                    notes.append({"key": key, "name": s["name"], "why": "label_template", "labels": tpl})
                if not same(cfg, cur):
                    await gw.config_save(kind, str(n["id"]), cfg)
                done.append(key)
                continue
            # is what this goes over still what the plan read? And one the plan found gone is made again only where
            # it is gone still: made again since by someone else, it is left, and what needs it is held
            over = (kind in CONFIGS or kind == "helper") if s.get("now") else (kind in CONFIGS and how != "delete")
            if ctx.still is not None and over and not await ctx.still(s):
                if s.get("now"):
                    raise Refused("stale", "changed since it was reviewed")
                raise Refused("taken", "made again by someone else since it was reviewed, so it was left")
            if kind == "label":
                fields = {"name": t.get("name"), "icon": t.get("icon") or None, "color": t.get("color") or None, "description": t.get("description") or None}
                if how == "make":
                    labels[item_id] = await gw.label_create(fields)
                elif how == "update":
                    await gw.label_update(item_id, fields)
                else:
                    kept[key] = await gw.label_delete(item_id, await record_of(s))
            elif kind == "category":
                scope, cid = item_id[: item_id.index(":")], item_id[item_id.index(":") + 1 :]
                if how == "make":
                    cats[item_id] = await gw.category_create(scope, {"name": t.get("name"), "icon": t.get("icon") or None})
                elif how == "update":
                    await gw.category_update(scope, cid, {"name": t.get("name"), "icon": t.get("icon") or None})
                else:
                    kept[key] = await gw.category_delete(scope, cid, await record_of(s))
            elif kind in CONFIGS:
                it = n if how == "delete" else t
                if it.get("id") is None:
                    raise Refused("invalid", "it has no id to be kept under")
                if how == "delete":
                    kept[key] = await gw.config_delete(kind, str(it["id"]), await record_of(s))
                else:
                    # a label made again under a new id: the config's targets and conditions naming it get the new
                    # id; a template naming the old id is said, not rewritten
                    cfg, tpl = relabel_config(it.get("cfg"), labels)
                    if tpl:
                        notes.append({"key": key, "name": s["name"], "why": "label_template", "labels": tpl})
                    if first := await gw.config_save(kind, str(it["id"]), cfg, joins=joins(s), off=key in ctx.off, of=ctx.of):
                        open_[key] = {"dom": kind, "key": str(it["id"]), "cfg": cfg, "first": first, "joins": joins(s), "off": key in ctx.off}
                    wrote[key] = cfg
            elif kind == "helper":
                dom, hid = item_id[: item_id.index(":")], item_id[item_id.index(":") + 1 :]
                if how == "update":
                    await gw.helper_update(dom, hid, dict(t.get("cfg") or {}))
                elif how == "make":
                    r = await gw.helper_create(dom, dict(t.get("cfg") or {}))
                    if r and r.get("id") is not None:
                        made[f"{dom}:{hid}"] = str(r["id"])
                    # its old entity id back at once, before anything that names it is saved. Taken by another thing
                    # since: it keeps the id it was given, and what names the old one is left as it is
                    if s.get("entity"):
                        uid = made.get(f"{dom}:{hid}") or hid
                        e = await gw.find(lambda x, dom=dom, uid=uid: x.domain == dom and x.platform == dom and str(x.unique_id) == str(uid), 6)
                        if e is not None and e.entity_id != s["entity"]:
                            try:
                                await gw.entity_update(e.entity_id, {"new_entity_id": s["entity"]}, who=(dom, uid))
                                moved[e.entity_id] = s["entity"]
                            except Refused as err:
                                if err.code in FATAL:
                                    raise
                                bad.add(key)
                                taken.add(s["entity"])
                                notes.append({"key": key, "name": s["name"], "why": "id_taken", "id": s["entity"], "now": e.entity_id})
                        elif e is None:
                            # made, but its entity wasn't there in time: what names it waits (held), and the row says why
                            bad.add(key)
                            notes.append({"key": key, "name": s["name"], "why": "entity_late", "id": s["entity"]})
                else:
                    kept[key] = await gw.helper_delete(dom, hid, await record_of(s))
            elif kind == "entry":
                if how == "options":
                    await gw.entry_options(item_id, lambda schema, t=t: entry_answers(schema, t.get("options")))
                else:
                    kept[key] = await gw.entry_delete(item_id, await record_of(s))
            elif kind == "entity":
                # the entity now: by its id, or (made again) by what it's made from, which may have a new entity id
                eid = (s["now"].get("entity_id") or item_id) if s.get("now") else None
                # gone: its settings go back on only when this run made it again (what it's made from was put back)
                edom = item_id[: item_id.index(".")]
                cfg_owner = edom in CONFIGS and (t.get("platform") == edom or (edom == "scene" and t.get("platform") == "homeassistant"))
                owner = f"{edom}:{item_id}" if cfg_owner else f"helper:{t.get('platform')}:{t.get('unique_id')}"
                if s["change"] == "gone" and owner not in done:
                    skipped.append(key)
                    continue
                if not eid and t.get("platform"):
                    uid = made.get(f"{t['platform']}:{t.get('unique_id')}") or t.get("unique_id")
                    e = await gw.find(lambda x, edom=edom, t=t, uid=uid: is_identity({"entity_id": x.entity_id, "platform": x.platform, "unique_id": x.unique_id}, edom, t["platform"], uid), 6)
                    # (given its old entity id back already, when what it's made from was made again)
                    eid = (moved.get(e.entity_id) or e.entity_id) if e is not None else None
                if not eid:
                    skipped.append(key)
                    continue
                # a label among them not made again (not ticked, or refused): its labels are left
                lheld = [k for k in s.get("labelNeeds") or [] if k not in done]
                if lheld:
                    notes.append({"key": key, "name": s["name"], "why": "labels_held", "id": ", ".join(k[6:] for k in lheld)})
                # labelled or filed since (not in what was kept): only its labels and categories go
                fields = [f for f in (REG["entity"] if s.get("target") else ("labels", "categories")) if not (lheld and f == "labels")]
                want, cur = pick(t if s.get("target") else None, fields), pick(s.get("now"), fields)
                if "labels" in want:
                    want["labels"] = sorted(map_labels(want["labels"]))
                if "categories" in want:
                    # Home Assistant keeps the scopes an update doesn't name: one to take off is named with None
                    c: dict[str, Any] = map_cats(want["categories"])
                    for scope in cur.get("categories") or {}:
                        if scope not in c:
                            c[scope] = None
                    want["categories"] = c
                msg = {f: want[f] for f in fields if not s.get("now") or not same(want[f], cur[f])}
                # (rc4) who these settings are meant for: the kept entity (made again, under the id it was made with),
                # or what was labelled since. Another thing given the entity id meanwhile gets none of them
                src = t if s.get("target") else (s.get("now") or {})
                who = (src.get("platform"), made.get(f"{src.get('platform')}:{src.get('unique_id')}") or src.get("unique_id")) if src.get("unique_id") is not None else None
                # made again with another id: it gets the kept one back (one renamed since keeps the id it has now)
                if not s.get("now") and eid != item_id and s.get("target") and item_id not in taken:
                    try:
                        eid = await gw.entity_update(eid, {**msg, "new_entity_id": item_id}, who=who)
                        msg = {}
                    except Refused as err:
                        if err.code in FATAL:
                            raise
                        # (an entity id taken since by another: its settings go back on under the id it has now)
                if msg:
                    await gw.entity_update(eid, msg, who=who)
            elif kind in ("device", "area"):
                lheld = [k for k in s.get("labelNeeds") or [] if k not in done]
                if lheld:
                    notes.append({"key": key, "name": s["name"], "why": "labels_held", "id": ", ".join(k[6:] for k in lheld)})
                    skipped.append(key)
                    continue
                want_labels = map_labels(pick(t, REG[kind])["labels"]) if s.get("target") else []
                await gw.registry_labels(kind, item_id, set(want_labels))
            elif kind == "board":
                # a key moved to a label's new id where the data already has one under that id: both are left where
                # they are (nothing is lost), and said
                # (rc21) ... and written only over what the review saw: a board saving meanwhile (a function added, a
                # box moved, a check saved, while the snapshot before this was taken or an earlier step was written)
                # was written over with no word, and the snapshot taken first could be from before that save too
                if ctx.board_same is not None and not ctx.board_same(item_id, s.get("now")):
                    raise Refused("changed", "It was changed on a board while this was being put back, so it is left as it is now. Look at Put back again for what still differs")
                src = t or {}
                keys = [*(src.get("functions") or []), *(src.get("layouts") or {})] if item_id == "data" else list(src)
                moves, clash = label_moves(keys, labels)

                def move_keys(obj: Any) -> dict[str, Any]:
                    return {moves.get(lab, lab): v for lab, v in (obj or {}).items()}

                if item_id == "data":
                    layouts = move_keys(t.get("layouts"))
                    fns = list(dict.fromkeys(moves.get(lab, lab) for lab in t.get("functions") or []))
                    if ctx.set_board:
                        await ctx.set_board({"functions": fns, "layouts": layouts})
                elif ctx.set_checks:
                    await ctx.set_checks(move_keys(t))
                if clash:
                    notes.append({"key": key, "name": s["name"], "why": "board_taken", "id": ", ".join(dict.fromkeys(clash))})
            done.append(key)
        except Refused as err:
            # no snapshot, not allowed, no room to keep a copy: the rest would fail the same way; nothing more is changed
            if err.code in FATAL:
                raise
            failed.append({"key": key, "name": s["name"], "error": str(err), "unsure": False, "code": err.code})
            bad.add(key)
            if kind == "label" and how == "make":
                dead.add(key[6:])
        except Exception as err:  # noqa: BLE001 - one step failing doesn't stop the others; it is said
            failed.append({"key": key, "name": s["name"], "error": str(err) or type(err).__name__, "unsure": False, "code": None})
            bad.add(key)
            if kind == "label" and how == "make":
                dead.add(key[6:])
    # (rc18) what was made off gets its own config last, once it has its settings, where those are part of this
    for key, o in ({} if ctx.later else open_).items():
        own = own_of(key)
        try:
            if own in settings and (own not in done or any(n["key"] == own and n["why"] == "labels_held" for n in notes)):
                raise Refused("unfinished", "It was made, turned off, and stays off until it is finished: its settings weren't put back yet")
            await gw.config_finish(o["dom"], o["key"], o["cfg"], o["first"], joins=o["joins"], off=o["off"])
        except Refused as err:
            if err.code in FATAL:
                raise
            done.remove(key)
            wrote.pop(key, None)
            failed.append({"key": key, "name": names_of[key], "error": str(err), "unsure": False, "code": err.code})
    return {"open": open_, "done": done, "failed": failed, "skipped": skipped, "made": made, "notes": notes, "held": held, "wrote": wrote, "kept": kept}


def result(steps: list[dict[str, Any]], res: dict[str, Any]) -> list[dict[str, Any]]:
    """(0.37.1) What a put-back came to, a row for each thing it was asked to do: done; not (with why); unknown (no
    answer came, so it may have been made); held (what it needs wasn't put back); skipped (nothing there to put its
    settings on)."""
    failed = {f["key"]: f for f in res.get("failed") or []}
    done, skipped = set(res.get("done") or []), set(res.get("skipped") or [])
    notes = {n["key"]: n for n in res.get("notes") or []}
    held = {h["key"]: h for h in res.get("held") or []}
    names = {s["key"]: s["name"] for s in steps}
    rows = []
    for s in steps:
        if not s.get("tick") or s["how"] == "manual":
            continue
        key = s["key"]
        f, h, n = failed.get(key), held.get(key), notes.get(key)
        state = ("unknown" if f.get("unsure") else "not") if f else "held" if h else "skipped" if key in skipped else "done" if key in done else "not"
        rows.append({"key": key, "name": s["name"], "kind": s["kind"], "state": state, "why": f["error"] if f else "", "code": f.get("code") if f else None, "note": n["why"] if n else "", "needs": [names.get(k) or k for k in h["needs"]] if h else [], "id": n.get("id") if n else None, "now": n.get("now") if n else None})
    return rows


def recheck(rows: list[dict[str, Any]], steps_now: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """... looked at again, by reading only: `steps_now` is the same target planned against what is there now, so a
    row whose key it no longer lists is as it should be (done, checked), and one it lists is not. Rows already done
    are left as they are; one held or skipped stays so while it still differs."""
    still = {s["key"] for s in steps_now}
    out = []
    for r in rows:
        if r["state"] == "done":
            out.append(r)
        else:
            out.append({**r, "state": (r["state"] if r["state"] in ("skipped", "held") else "not") if r["key"] in still else "done", "checked": True})
    return out


def stale(steps: list[dict[str, Any]], now: dict[str, Any]) -> list[str]:
    """(0.36.3) What a reviewed plan's ticked steps expected to find, against what's there now (read just before
    carrying it out): the keys changed since the review. The plan isn't carried out while any are."""
    fresh = _renamed_since({s["key"]: s["target"] for s in steps if s.get("target")}, now)
    return [s["key"] for s in steps if s.get("tick") and not same(s.get("now"), fresh.get(s["key"]))]
