"""Who uses what, and who changes what (0.38.0): the engine's own answer to "is it shared?" and "is it a setting?".

The engine decides things with nobody watching: whether something a version doesn't have may be parked or deleted
(not while anything outside the function uses it), and whether a helper's value is a setting a version keeps (only
when nothing in the home changes it). Both are answered here, **deliberately cautious: anything that names a piece
counts.** An automation or script counts as using an entity when its config names the entity anywhere (a target, a
trigger, a template, a comma list), when Home Assistant itself says it refers to it, or when it names an area,
floor, device or label the entity is in or has. A scene or group holding it, a helper reading it and a Node-RED
flow that triggers on, reads, changes or calls it count too.

The board has its own uses engine for what it *shows* (frontend/lib/uses.js: Where used, Why?, Home health), with
roles and words. This one only has to never say "nothing uses it" where that one names a user: one file of cases,
tests/shared/uses.json, holds it to that (tests/backend/test_uses.py reads the board's answers from it).

build_uses(data) is pure: everything comes in. read_uses(hass, board) gathers `data` from Home Assistant.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Iterable
import json
import re
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er
from homeassistant.helpers.entity import entity_sources
from homeassistant.helpers.entity_component import DATA_INSTANCES
from homeassistant.helpers.json import json_bytes
from homeassistant.loader import async_get_integration

from .sources import async_sources

# something that could be an entity id, wherever it is written (a known one counts)
_ID = re.compile(r"(?<![A-Za-z0-9_.])[a-z_][a-z0-9_]*\.[a-z0-9_]+(?![A-Za-z0-9_])")
# the subscript form in a template: states.input_boolean['guest']
_SUB = re.compile(r"states\.([a-z_][a-z0-9_]*)\[\s*(['\"])([a-z0-9_]+)\2\s*\]")
# ... and the plain one: states.input_boolean.guest.state (the id after a dot isn't one by itself, above)
_DOT = re.compile(r"\bstates\.([a-z_][a-z0-9_]*)\.([a-z0-9_]+)")
# entities of these that no config entry made are set up in YAML, and read others all the same (the board's HELPER_PLATFORMS)
_DERIVED = frozenset(
    "template group utility_meter derivative integration min_max threshold statistics trend filter random switch_as_x tod history_stats "
    "generic_thermostat generic_hygrostat mold_indicator combine".split()
)
_REACH = {"device_id": "device", "area_id": "area", "floor_id": "floor", "label_id": "label"}
# where an automation's or script's steps are, and where steps nest
_STEPS = ("actions", "action", "sequence")
_NEST = ("then", "else", "sequence", "default", "parallel")
NR_LISTS = ("trig", "read", "change", "calls")
NR_CHANGES = ("change", "calls")
KEEP_KINDS = ("logic", "helper", "group", "nodered")


def _is_template(v: Any) -> bool:
    return isinstance(v, str) and ("{{" in v or "{%" in v)


def _as_list(v: Any) -> list[Any]:
    if v is None:
        return []
    if isinstance(v, (list, tuple, set)):
        return list(v)
    if isinstance(v, str) and "," in v and not _is_template(v):
        return [x.strip() for x in v.split(",") if x.strip()]
    return [v]


class Uses:
    """The index: for each entity, who uses it and who may change it."""

    def __init__(self) -> None:
        """Nothing in it yet."""
        self._users: dict[str, dict[tuple[str, str], set[str]]] = {}
        self._changers: dict[str, set[tuple[str, str]]] = {}
        # who may change anything of a domain (a templated target): (kind, who, domain or None for any)
        self._wild: list[tuple[str, str, str | None]] = []
        # could everything be read? When not, "nothing uses it" isn't known
        self.complete = True
        self.unread: list[str] = []

    def _use(self, target: str, kind: str, who: str, via: str = "") -> None:
        if not target or target == who:
            return
        self._users.setdefault(target, {}).setdefault((kind, who), set()).add(via)

    def _change(self, target: str, kind: str, who: str) -> None:
        if target and target != who:
            self._changers.setdefault(target, set()).add((kind, who))

    def of(self, target: str, skip: Iterable[str] = ()) -> list[dict[str, Any]]:
        """Who uses it (automations and scripts first), those in `skip` aside."""
        skipped = set(skip)
        out = [
            {"who": who, "kind": kind, "via": sorted(v for v in vias if v)}
            for (kind, who), vias in self._users.get(target, {}).items()
            if who not in skipped
        ]
        return sorted(out, key=lambda u: (KEEP_KINDS.index(u["kind"]) if u["kind"] in KEEP_KINDS else 9, u["who"]))

    def changed_by(self, target: str) -> list[dict[str, str]]:
        """Who may change it: what acts on it by name or through where it is, a scene holding it, a flow changing
        it, and anything whose target is worked out as it runs for this kind of entity."""
        dom = target.split(".", 1)[0]
        found = set(self._changers.get(target, ()))
        found |= {(kind, who) for kind, who, d in self._wild if who != target and (d is None or d == dom)}
        return [{"who": who, "kind": kind} for kind, who in sorted(found)]


def build_uses(data: dict[str, Any]) -> Uses:
    """The index from plain data:
    logic     [{"id", "cfg" (None: not read), "refs": {"entities", "devices", "areas", "floors", "labels"} (what Home
              Assistant itself says it refers to, optional)}]
    holders   [{"id", "entities"}]: scenes and groups with what they hold
    sources   {helper entity id: {"entities": [...]}}: what each derived helper reads
    nodered   the flow groups last read: [{"id", "name", "trig", "read", "change", "calls"}]
    reg       {"entities": [{"entity_id", "id", "area_id", "device_id", "labels"}], "devices": [{"id", "area_id",
              "labels"}], "areas": [{"area_id", "floor_id", "labels"}]}
    known     every entity id there is (states and registry)
    """
    idx = Uses()
    reg = data.get("reg") or {}
    ents = [e for e in reg.get("entities") or [] if e and e.get("entity_id")]
    devs = {d["id"]: d for d in reg.get("devices") or [] if d and d.get("id")}
    areas = {a["area_id"]: a for a in reg.get("areas") or [] if a and a.get("area_id")}
    known = set(data.get("known") or ()) | {e["entity_id"] for e in ents}
    by_reg_id = {e["id"]: e["entity_id"] for e in ents if e.get("id")}

    def area_of(e: dict[str, Any]) -> str | None:
        return e.get("area_id") or (devs.get(e.get("device_id") or "", {}) or {}).get("area_id")

    def reached(kind: str, rid: str) -> list[str]:
        """The entities a reference to a device, an area, a floor or a label reaches."""
        if kind == "device":
            return [e["entity_id"] for e in ents if e.get("device_id") == rid]
        if kind == "area":
            return [e["entity_id"] for e in ents if area_of(e) == rid]
        if kind == "floor":
            return [e["entity_id"] for e in ents if (areas.get(area_of(e) or "") or {}).get("floor_id") == rid]
        if kind == "label":
            out = set()
            for e in ents:
                dev = devs.get(e.get("device_id") or "") or {}
                area = areas.get(area_of(e) or "") or {}
                if rid in (e.get("labels") or ()) or rid in (dev.get("labels") or ()) or rid in (area.get("labels") or ()):
                    out.add(e["entity_id"])
            return sorted(out)
        return []

    def named(text: str) -> set[str]:
        """The entities a text names."""
        if text in known:
            return {text}
        if text in by_reg_id:
            return {by_reg_id[text]}
        out = {m for m in _ID.findall(text) if m in known}
        out |= {f"{d}.{o}" for d, _, o in _SUB.findall(text) if f"{d}.{o}" in known}
        out |= {f"{d}.{o}" for d, o in _DOT.findall(text) if f"{d}.{o}" in known}
        if "," in text:
            # (a list written as one text: an entity's registry id is found only alone)
            out |= {by_reg_id[x.strip()] for x in text.split(",") if x.strip() in by_reg_id}
        return out

    def scan(v: Any, found: set[str], refs: set[tuple[str, str]]) -> None:
        """Everything a config names, anywhere in it."""
        if isinstance(v, str):
            found |= named(v)
        elif isinstance(v, list):
            for x in v:
                scan(x, found, refs)
        elif isinstance(v, dict):
            for k, x in v.items():
                key = str(k)
                found |= named(key)
                if key in _REACH:
                    for rid in _as_list(x):
                        if isinstance(rid, str) and not _is_template(rid):
                            refs.add((_REACH[key], rid))
                scan(x, found, refs)

    def targets(step: dict[str, Any]) -> tuple[set[str], bool]:
        """What a step's action acts on, and whether any of it is worked out as it runs."""
        out: set[str] = set()
        loose = False
        places = [step.get("target"), step, step.get("data"), step.get("data_template")]
        for place in places:
            if _is_template(place):
                loose = True
                continue
            if not isinstance(place, dict):
                continue
            for raw in _as_list(place.get("entity_id")):
                # (`all`: every entity of the action's kind)
                if _is_template(raw) or raw == "all":
                    loose = True
                elif isinstance(raw, str):
                    out |= named(raw)
            for key, kind in _REACH.items():
                for rid in _as_list(place.get(key)):
                    if _is_template(rid):
                        loose = True
                    elif isinstance(rid, str):
                        out.update(reached(kind, rid))
        return out, loose

    def steps(v: Any, who: str) -> None:
        """What an automation's or script's steps change."""
        if isinstance(v, list):
            for x in v:
                steps(x, who)
            return
        if not isinstance(v, dict):
            return
        act = next((v[k] for k in ("action", "service", "service_template") if v.get(k)), None)
        if isinstance(act, str):
            dom = None if _is_template(act) else act.split(".", 1)[0]
            hit, loose = targets(v)
            for t in hit:
                idx._change(t, "logic", who)
            if loose or dom is None:
                idx._wild.append(("logic", who, None if dom in (None, "homeassistant") else dom))
            # a scene applied or made on the spot sets what it lists
            data_ = next((v[k] for k in ("data", "data_template") if isinstance(v.get(k), dict)), {})
            ents_ = data_.get("entities")
            for t in (ents_ if isinstance(ents_, dict) else {}):
                for n in named(str(t)):
                    idx._change(n, "logic", who)
            if _is_template(ents_):
                idx._wild.append(("logic", who, None))
        elif v.get("device_id") and v.get("domain") and v.get("type") and "trigger" not in v and "condition" not in v and "platform" not in v:
            # a device's own action, on one of its entities
            for raw in _as_list(v.get("entity_id")):
                if isinstance(raw, str):
                    for n in named(raw):
                        idx._change(n, "logic", who)
        for key in _NEST:
            if key in v:
                steps(v[key], who)
        for branch in _as_list(v.get("choose")):
            if isinstance(branch, dict):
                steps(branch.get("sequence"), who)
        rep = v.get("repeat")
        if isinstance(rep, dict):
            steps(rep.get("sequence"), who)

    for item in data.get("logic") or []:
        who = item.get("id")
        if not who:
            continue
        cfg = item.get("cfg")
        if not isinstance(cfg, dict):
            idx.complete = False
            idx.unread.append(who)
        found: set[str] = set()
        refs: set[tuple[str, str]] = set()
        scan(cfg, found, refs)
        said = item.get("refs") or {}
        found |= {e for e in said.get("entities") or () if isinstance(e, str)}
        for kind, key in (("device", "devices"), ("area", "areas"), ("floor", "floors"), ("label", "labels")):
            refs |= {(kind, r) for r in said.get(key) or () if isinstance(r, str)}
        for t in found:
            idx._use(t, "logic", who)
        for kind, rid in refs:
            for t in reached(kind, rid):
                idx._use(t, "logic", who, f"{kind}:{rid}")
        if isinstance(cfg, dict):
            for key in _STEPS:
                if key in cfg:
                    steps(cfg[key], who)
    for holder in data.get("holders") or []:
        who = holder.get("id")
        for t in holder.get("entities") or []:
            if isinstance(t, str) and who:
                idx._use(t, "group", who)
                if str(who).startswith("scene."):
                    idx._change(t, "group", who)
    for who, src in (data.get("sources") or {}).items():
        for t in (src or {}).get("entities") or []:
            if isinstance(t, str):
                # (a group is listed as a group, not again as a helper reading it)
                if ("group", who) not in idx._users.get(t, {}):
                    idx._use(t, "helper", who)
    for g in data.get("nodered") or []:
        who = "nr:" + str(g.get("id") or g.get("name") or "")
        for f in NR_LISTS:
            for t in g.get(f) or []:
                if isinstance(t, str):
                    idx._use(t, "nodered", who)
                    if f in NR_CHANGES:
                        idx._change(t, "nodered", who)
    if data.get("unread"):
        idx.complete = False
        idx.unread.extend(str(x) for x in data["unread"])
    return idx


def plain(v: Any) -> Any:
    """A config as the board would be sent it: plain data, a copy."""
    return json.loads(json_bytes(v))


def _devices(hass: HomeAssistant) -> list[Any]:
    """Every device (Home Assistant hands its device registry out as entries from 2026.12, as ids before)."""
    reg = dr.async_get(hass)
    found = [reg.async_get(d) if isinstance(d, str) else d for d in reg.devices]
    return [d for d in found if d is not None]


def registry_data(hass: HomeAssistant) -> dict[str, Any]:
    """The registries as build_uses reads them."""
    return {
        "entities": [
            {"entity_id": e.entity_id, "id": e.id, "area_id": e.area_id, "device_id": e.device_id, "labels": sorted(e.labels)}
            for e in er.async_get(hass).entities.values()
        ],
        "devices": [{"id": d.id, "area_id": d.area_id, "labels": sorted(d.labels)} for d in _devices(hass)],
        "areas": [{"area_id": a.id, "floor_id": a.floor_id, "labels": sorted(a.labels)} for a in ar.async_get(hass).async_list_areas()],
    }


# what Home Assistant itself says an automation or script refers to, by kind
_REFERENCED = (
    ("entity", "referenced_entities"), ("device", "referenced_devices"), ("area", "referenced_areas"),
    ("floor", "referenced_floors"), ("label", "referenced_labels"),
)


def refs_of(ent: Any) -> tuple[dict[str, list[str]], bool]:
    """What Home Assistant says an automation or script (its entity) refers to, by kind, and whether all of it could be
    read. The one place this is read (0.39.0b7): Home Assistant may hand back what is no id. A target that *lists* templates
    comes back with the Template objects among the ids: what one will name isn't known until it runs, so it is left out,
    as Home Assistant leaves out one that is the whole target. A kind that can't be read is empty, and said."""
    refs: dict[str, list[str]] = {}
    whole = True
    for kind, attr in _REFERENCED:
        try:
            refs[kind] = sorted({x for x in (getattr(ent, attr, None) or ()) if isinstance(x, str)})
        except Exception:  # noqa: BLE001 - one that can't say what it refers to must not stop the look at the others
            refs[kind], whole = [], False
    return refs, whole


async def read_uses(hass: HomeAssistant, nodered: Callable[[], Any] | None = None, stored: Callable[[str, list[str]], Awaitable[dict[str, Any]]] | None = None) -> Uses:
    """The index of the whole home, read now. nodered(): the Node-RED flow summary the integration keeps, or None.
    stored(domain, ids): configs as Home Assistant's own files hold them, for what it doesn't load."""
    logic: list[dict[str, Any]] = []
    unread: list[str] = []
    comps = hass.data.get(DATA_INSTANCES, {})
    for dom in ("automation", "script"):
        comp = comps.get(dom)
        for ent in list(comp.entities) if comp is not None else []:
            # (one that can't say what it refers to is read from its config alone)
            got, _whole = refs_of(ent)
            refs = {"entities": got["entity"], "devices": got["device"], "areas": got["area"], "floors": got["floor"], "labels": got["label"]}
            try:
                raw = ent.raw_config
                cfg = plain(raw) if isinstance(raw, dict) else None
            except Exception:  # noqa: BLE001 - not read: said, and nothing is then called unused
                cfg = None
            logic.append({"id": ent.entity_id, "cfg": cfg, "refs": refs})
    reg = er.async_get(hass)
    # (rc13, an audit: A04) one turned off in the registry isn't loaded, and uses what it names all the same: a helper
    # only it uses was parked or deleted as nobody's. One that can't be read (set up in YAML) is said
    seen = {x["id"] for x in logic}
    for dom in ("automation", "script"):
        off = {str(e.unique_id): e.entity_id for e in reg.entities.values() if e.domain == dom and e.platform == dom and e.disabled_by and e.unique_id and e.entity_id not in seen}
        if not off:
            continue
        try:
            got = await stored(dom, sorted(off)) if stored is not None else {}
        except Exception:  # noqa: BLE001 - not read: said
            got = {}
        logic.extend({"id": eid, "cfg": got.get(uid)} for uid, eid in off.items())
    holders = []
    for st in hass.states.async_all():
        members = st.attributes.get("entity_id")
        entry = reg.async_get(st.entity_id)
        if isinstance(members, (list, tuple)) and (st.domain in ("scene", "group") or (entry is not None and entry.platform == "group")):
            holders.append({"id": st.entity_id, "entities": [m for m in members if isinstance(m, str)]})
    helper_entries: set[str] = set()
    for entry in hass.config_entries.async_entries():
        try:
            if (await async_get_integration(hass, entry.domain)).integration_type == "helper":
                helper_entries.add(entry.entry_id)
        except Exception:  # noqa: BLE001 - an integration that can't be loaded is no helper to look into
            continue
    derived = [e.entity_id for e in reg.entities.values() if e.config_entry_id in helper_entries or e.platform in _DERIVED]
    # (rc13) and one set up in YAML with no unique id: it is in no registry, only among what runs
    listed = set(derived)
    derived += [eid for eid, info in entity_sources(hass).items() if info["domain"] in _DERIVED and eid not in listed and reg.async_get(eid) is None]
    missed: set[str] = set()
    try:
        sources = await async_sources(hass, derived, unread=missed)
    except Exception:  # noqa: BLE001 - not read: said
        sources = {}
        unread.append("helpers")
    unread.extend(sorted(missed))
    kept = nodered() if nodered is not None else None
    groups = (kept or {}).get("groups") if isinstance(kept, dict) else None
    if groups is None and "nodered" in hass.config.components:
        # Node-RED's companion is set up and its flows were never read: what they use isn't known
        unread.append("nodered")
    return build_uses(
        {
            "logic": logic,
            "holders": holders,
            "sources": sources if isinstance(sources, dict) else {},
            "nodered": groups or [],
            "reg": registry_data(hass),
            "known": [s.entity_id for s in hass.states.async_all()],
            "unread": unread,
        }
    )
