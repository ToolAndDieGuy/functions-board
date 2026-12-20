"""Strict reads of Home Assistant for the engine (0.38.0): a function as a version, the home as a snapshot, one item.

Until 0.38.0 a browser read all of this through Home Assistant's own commands (ui/versions.js `_verSnapshot`,
lib/homesnap.js `_gather`). The integration reads it itself now, in place, so a version can be saved, compared and
made active with no browser open, and one reader answers for every tool.

**A read says which it is: there, not there, or not read.** One that failed is never "not there" (`Unread`): a
version saved on such a read would be missing a piece, and a plan made on one would take an edited config for
unchanged. Configs are handed out as plain data (what a browser would have been sent), never Home Assistant's own
objects.

What a version keeps (fmt 2), per piece of the function, keyed by its entity id:
  dom, id (what it is kept under: an automation's id, a script's key, a scene's id, a helper's id), name,
  cfg (its config or settings) or yaml: true (set up in YAML by hand: compared, never written),
  on (an automation: is it on), kind: "entry" with entry: {id, domain, title} (a helper set up through a form: cfg is
  its settings), value (a setting's value: a number, text, dropdown, toggle or date helper that nothing in the home
  changes), reg (its registry settings: name, icon, area, categories, labels of its own, hidden, disabled, voice
  names), bp (its blueprint's fingerprint).
And for the function: members, devices (those its steps use), layout, checks (its saved checks), prints (its
Node-RED flows' fingerprint: compared, to say "changed since").

Not kept, on purpose: what the function is doing (a counter's count, a running timer, a flag its own automations
or flows change), a blueprint's own file, Node-RED flows, hand-written YAML.
"""

from __future__ import annotations

from collections.abc import Callable
import json
import re
from typing import Any

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import (
    area_registry as ar,
    category_registry as cr,
    device_registry as dr,
    entity_registry as er,
    label_registry as lr,
)
from homeassistant.helpers.entity_component import DATA_INSTANCES
from homeassistant.helpers.json import json_bytes
from homeassistant.loader import async_get_integration

from .const import HELPER_COLLECTIONS
from .gateway import VALUE_ACTIONS, Gateway, Refused
from .prints import canon, device_ids_in, short_hash
from .uses import Uses, read_uses

CONFIG_DOMAINS = ("automation", "script", "scene")
# an entity's settings a version keeps and puts back
REG_FIELDS = ("name", "icon", "area_id", "categories", "labels", "hidden_by", "disabled_by", "aliases")


class Unread(HomeAssistantError):
    """Something couldn't be read. Never taken for "not there"."""

    code = "unreadable"


def plain(v: Any) -> Any:
    """What a browser would have been sent: plain data, a copy."""
    return json.loads(json_bytes(v))


def entry_dict(e: er.RegistryEntry) -> dict[str, Any]:
    """A registry entry as the engine reads it."""
    return {
        "entity_id": e.entity_id,
        "id": e.id,
        "platform": e.platform,
        "unique_id": e.unique_id,
        "config_entry_id": e.config_entry_id,
        "device_id": e.device_id,
        "name": e.name,
        "original_name": e.original_name,
        "icon": e.icon,
        "area_id": e.area_id,
        "labels": sorted(e.labels),
        "categories": dict(e.categories),
        "hidden_by": e.hidden_by.value if e.hidden_by else None,
        "disabled_by": e.disabled_by.value if e.disabled_by else None,
        "aliases": sorted(a for a in e.aliases if isinstance(a, str)),
    }


def all_devices(hass: HomeAssistant) -> list[dr.DeviceEntry]:
    """Every device (Home Assistant hands its device registry out as entries from 2026.12, as ids before)."""
    reg = dr.async_get(hass)
    found = [reg.async_get(d) if isinstance(d, str) else d for d in reg.devices]
    return [d for d in found if d is not None]


# an entity id as configs write it
_ENTITY_ID = re.compile(r"\b([a-z0-9_]+\.[a-z0-9_]+)\b")


class Reader:
    """What is there now, read in place."""

    def __init__(self, hass: HomeAssistant, board: Callable[[], Any], gateway: Gateway) -> None:
        """board(): what the integration holds (its functions, layouts, checks, the Node-RED summary, parking labels)."""
        self.hass = hass
        self._board = board
        self.gateway = gateway

    # ---- the registries

    def ready(self) -> None:
        """Nothing is read as "the home" before Home Assistant has started: not everything is there yet."""
        if self.hass.state is not CoreState.running:
            raise Unread("Home Assistant hasn't started yet")

    def ents(self) -> list[dict[str, Any]]:
        """Every registry entry, as the engine reads them."""
        return [entry_dict(e) for e in er.async_get(self.hass).entities.values()]

    def ent(self, entity_id: str) -> dict[str, Any] | None:
        """One registry entry, or None."""
        e = er.async_get(self.hass).async_get(entity_id)
        return entry_dict(e) if e is not None else None

    def has(self, entity_id: str) -> bool:
        """Is anything at this entity id (a state, or a registry entry)?"""
        return bool(entity_id) and (self.hass.states.get(entity_id) is not None or er.async_get(self.hass).async_get(entity_id) is not None)

    def name_of(self, entity_id: str) -> str:
        """An entity's name for people."""
        st = self.hass.states.get(entity_id)
        if st is not None and st.attributes.get("friendly_name"):
            return str(st.attributes["friendly_name"])
        e = er.async_get(self.hass).async_get(entity_id)
        return str((e.name or e.original_name) if e is not None and (e.name or e.original_name) else entity_id)

    def members(self, label: str) -> list[str]:
        """Who is in a function: every entity with its label, then every device with it (as device:<id>)."""
        ents = [e.entity_id for e in er.async_get(self.hass).entities.values() if label in e.labels]
        devs = ["device:" + d.id for d in all_devices(self.hass) if label in d.labels]
        return ents + devs

    def functions(self) -> list[str]:
        """The labels that are functions."""
        fns = (self._board().data or {}).get("functions")
        return [f for f in fns if isinstance(f, str)] if isinstance(fns, list) else []

    def parking(self) -> dict[str, str]:
        """Every parking label, with the function it is for: {parking label id: function label}."""
        versions = getattr(self._board(), "versions", None)
        return dict(versions.parking()) if versions is not None else {}

    def own_labels(self, labels: Any) -> list[str]:
        """An entity's labels of its own: not a function's (who is in a function is kept as that), not a parking label."""
        skip = set(self.functions()) | set(self.parking())
        return sorted(lab for lab in labels or () if lab not in skip)

    def reg_settings(self, e: dict[str, Any]) -> dict[str, Any]:
        """An entity's registry settings as a version keeps them."""
        return {
            "name": e.get("name"),
            "icon": e.get("icon"),
            "area_id": e.get("area_id"),
            "categories": dict(e.get("categories") or {}),
            "labels": self.own_labels(e.get("labels")),
            "hidden_by": e.get("hidden_by"),
            "disabled_by": e.get("disabled_by"),
            "aliases": sorted(e.get("aliases") or ()),
        }

    # ---- one piece

    def live_config(self, dom: str, entity_id: str) -> dict[str, Any] | None:
        """An automation's or script's config as Home Assistant runs it (None: there is no such automation or script).
        A blueprint one is its inputs, as Home Assistant keeps it."""
        comp = self.hass.data.get(DATA_INSTANCES, {}).get(dom)
        ent = comp.get_entity(entity_id) if comp is not None else None
        if ent is None:
            return None
        try:
            raw = ent.raw_config
        except Exception as err:
            raise Unread(f"{entity_id} couldn't be read: {err}") from err
        if not isinstance(raw, dict):
            # (an answer with no config in it isn't "no config": it wasn't read)
            raise Unread(f"{entity_id} couldn't be read: Home Assistant holds no config for it")
        return plain(raw)

    async def config_now(self, dom: str, entity_id: str) -> dict[str, Any] | None:
        """(rc2, R15) An automation's or script's config now: as Home Assistant runs it, or, for one switched off in
        the registry (Home Assistant doesn't load it), as its own file holds it. None: there's none."""
        cfg = self.live_config(dom, entity_id)
        if cfg is not None:
            return cfg
        e = er.async_get(self.hass).async_get(entity_id)
        if e is not None and e.disabled_by is not None and e.platform == dom and e.unique_id:
            return await self.stored(dom, str(e.unique_id))
        return None

    async def stored(self, dom: str, key: str | None) -> dict[str, Any] | None:
        """A config as Home Assistant's own file holds it (None: not there: set up in YAML by hand, or not at all)."""
        if key is None or key == "":
            return None
        try:
            return await self.gateway.config_stored(dom, str(key))
        except Refused as err:
            raise Unread(f"The {dom} {key} couldn't be read: {err}") from err

    def helpers(self, dom: str) -> list[dict[str, Any]]:
        """A helper domain's own list ([]: the domain isn't set up)."""
        if dom not in self.hass.config.components:
            return []
        try:
            return [plain(x) for x in self.gateway.helper_list(dom)]
        except Refused as err:
            raise Unread(f"The {dom} helpers couldn't be read: {err}") from err

    def helper(self, dom: str, item_id: Any) -> dict[str, Any] | None:
        """One UI helper's settings without its id (None: not there)."""
        for it in self.helpers(dom):
            if str(it.get("id")) == str(item_id):
                return {k: v for k, v in it.items() if k != "id"}
        return None

    async def helper_entries(self) -> dict[str, Any]:
        """Every helper set up through a form: {config entry id: entry}."""
        out = {}
        for entry in self.hass.config_entries.async_entries():
            try:
                integration = await async_get_integration(self.hass, entry.domain)
            except Exception:  # noqa: BLE001 - an integration that can't be loaded is no helper to keep
                continue
            if integration.integration_type == "helper":
                out[entry.entry_id] = entry
        return out

    def value(self, entity_id: str) -> str | None:
        """A helper's value now, when it has one to keep (None: unavailable, or not a kind whose value is a setting)."""
        if entity_id.split(".", 1)[0] not in VALUE_ACTIONS:
            return None
        st = self.hass.states.get(entity_id)
        if st is None or st.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            return None
        return st.state

    def is_on(self, entity_id: str) -> bool | None:
        """An automation: on, off, or neither (unavailable, or not there)."""
        st = self.hass.states.get(entity_id)
        return st.state == "on" if st is not None and st.state in ("on", "off") else None

    async def blueprint_print(self, dom: str, path: Any) -> str | None:
        """A blueprint's fingerprint (None: it couldn't be read; nothing is said of it then)."""
        store = self.hass.data.get(f"{dom}_blueprints")
        if store is None or not isinstance(path, str):
            return None
        try:
            bp = await store.async_get_blueprint(path)
            return short_hash(bp.yaml())
        except Exception:  # noqa: BLE001 - a blueprint that can't be read says nothing of whether it changed
            return None

    def nodered(self) -> dict[str, Any] | None:
        """The Node-RED flow summary the integration keeps (None: never read)."""
        kept = getattr(getattr(self._board(), "nodered", None), "kept", None)
        return kept if isinstance(kept, dict) else None

    def nodered_of(self, ids: set[str]) -> list[dict[str, Any]]:
        """The flow groups that trigger on, read, change or call any of these entities."""
        groups = (self.nodered() or {}).get("groups") or []
        out = []
        for g in groups:
            if g.get("off"):
                continue
            if any(x in ids for f in ("trig", "read", "change", "calls") for x in g.get(f) or ()):
                out.append({"id": g.get("id"), "name": g.get("name"), **{f: sorted(g.get(f) or ()) for f in ("trig", "read", "change", "calls")}})
        return sorted(out, key=lambda g: (str(g["id"]), str(g["name"])))

    async def uses(self) -> Uses:
        """Who uses and who changes what, read now."""
        return await read_uses(self.hass, self.nodered)

    # ---- a function, as a version

    async def function(self, label: str, uses: Uses | None = None) -> dict[str, Any]:
        """The function as it is now, as a version keeps it (fmt 2). Nothing is changed. Unread when any of it
        couldn't be read."""
        self.ready()
        reg = er.async_get(self.hass)
        members = self.members(label)
        member_set = set(members)
        entries = await self.helper_entries()
        if uses is None:
            uses = await self.uses()
        items: dict[str, Any] = {}
        for k in members:
            if k.startswith("device:"):
                continue
            dom = k.split(".", 1)[0]
            raw = reg.async_get(k)
            e = entry_dict(raw) if raw is not None else None
            name = self.name_of(k)
            item: dict[str, Any] | None = None
            if dom in ("automation", "script"):
                cfg = await self.config_now(dom, k)
                if cfg is None:
                    # (rc2, R15) one in the function that is on in the registry and isn't loaded wasn't read: no
                    # version is kept without it. One switched off and set up in YAML is kept as that (never written)
                    if raw is not None and raw.disabled_by is None:
                        raise Unread(f"{k} isn't loaded in Home Assistant just now, so it couldn't be read")
                    if raw is not None:
                        item = {"dom": dom, "id": str(raw.unique_id) if raw.unique_id else None, "name": name, "yaml": True}
                        item["reg"] = self.reg_settings(entry_dict(raw))
                        items[k] = item
                    continue
                if dom == "automation":
                    cid = cfg.get("id") or None
                else:
                    cid = (e["unique_id"] if e and e.get("unique_id") else None) or k[7:]
                cid = str(cid) if cid is not None else None
                # only what's in Home Assistant's own file can be written back: its editors say the same
                own = cid is not None and (await self.stored(dom, cid)) is not None
                item = {"dom": dom, "id": cid, "name": name, "cfg": cfg, "yaml": not own}
                if dom == "automation" and (on := self.is_on(k)) is not None:
                    item["on"] = on
                bp = cfg.get("use_blueprint")
                if isinstance(bp, dict) and (bprint := await self.blueprint_print(dom, bp.get("path"))) is not None:
                    item["bp"] = bprint
            elif dom == "scene":
                cid = str(e["unique_id"]) if e and e.get("platform") == "homeassistant" and e.get("unique_id") else None
                cfg = await self.stored("scene", cid)
                item = {"dom": dom, "id": cid, "name": name, "cfg": cfg, "yaml": False} if cfg is not None else {"dom": dom, "id": cid, "name": name, "yaml": True}
            elif dom in HELPER_COLLECTIONS and (e is None or e.get("platform") == dom):
                cfg = self.helper(dom, e["unique_id"]) if e and e.get("unique_id") is not None else None
                item = {"dom": dom, "id": str(e["unique_id"]), "name": name, "cfg": cfg} if cfg is not None else {"dom": dom, "id": None, "name": name, "yaml": True}
            elif e is not None and e.get("config_entry_id") in entries:
                entry = entries[e["config_entry_id"]]
                item = {
                    "dom": dom,
                    "id": str(e["unique_id"]) if e.get("unique_id") is not None else None,
                    "name": name,
                    "kind": "entry",
                    "platform": e.get("platform"),
                    "entry": {"id": entry.entry_id, "domain": entry.domain, "title": entry.title},
                    "cfg": plain(dict(entry.options)),
                }
            if item is None:
                continue
            if e is not None:
                item["reg"] = self.reg_settings(e)
            # a setting's value: only when nothing in the home changes it (and that could be told)
            if dom in VALUE_ACTIONS and item.get("kind") != "entry" and (val := self.value(k)) is not None and uses.complete and not uses.changed_by(k):
                item["value"] = val
            items[k] = item
        ids = {k[7:] for k in members if k.startswith("device:")}
        for it in items.values():
            if it.get("cfg"):
                device_ids_in(it["cfg"], ids)
        # (rc2, R01) who each entity is that the function has or its pieces name: a plain member (a light) is kept
        # by its entity id, and an entity id can be another thing's by the time a version is made active
        named = set(_ENTITY_ID.findall(json.dumps([it.get("cfg") for it in items.values()], default=str)))
        idents = {}
        for eid in sorted({k for k in members if not k.startswith("device:")} | named):
            if (e := reg.async_get(eid)) is not None and e.unique_id is not None:
                idents[eid] = {"platform": e.platform, "id": str(e.unique_id)}
        devs = dr.async_get(self.hass)
        devices = {}
        for did in sorted(ids):
            if (d := devs.async_get(did)) is not None:
                devices[did] = {"name": d.name_by_user or d.name or "", "model": d.model or "", "manufacturer": d.manufacturer or ""}
        board = self._board()
        layouts = (board.data or {}).get("layouts")
        layout = plain(layouts[label]) if isinstance(layouts, dict) and isinstance(layouts.get(label), dict) else None
        if layout is not None:
            layout.pop("view", None)
        checks = plain(board.checks.get(label)) if getattr(board, "checks", None) is not None else []
        flows = self.nodered_of({k for k in member_set if not k.startswith("device:")})
        return {
            "fmt": 2,
            "members": members,
            "items": items,
            "idents": idents,
            "devices": devices,
            "layout": layout,
            "checks": checks,
            "prints": {"nodered": short_hash(canon(flows)) if flows else None, "flows": [g["name"] or g["id"] for g in flows]},
        }

    # ---- the home, as a snapshot keeps it

    async def home(self) -> tuple[dict[str, Any], list[str]]:
        """Everything the board can change, read now, keyed as snapshots key it; and what couldn't be read (a
        snapshot missing any of it is not one of the whole home)."""
        self.ready()
        reg = er.async_get(self.hass)
        items: dict[str, Any] = {}
        missed: list[str] = []
        covered: set[str] = set()
        asked: dict[str, list[er.RegistryEntry]] = {}
        for e in list(reg.entities.values()):
            dom = e.domain
            # (one switched off in the registry has no state, and its config is in the file all the same: read too)
            if self.hass.states.get(e.entity_id) is None and not e.disabled_by:
                continue
            want = (dom in ("automation", "script") and e.platform == dom) or (dom == "scene" and e.platform == "homeassistant")
            if want and e.unique_id:
                asked.setdefault(dom, []).append(e)
        # each domain's file read once (Home Assistant's own view reads the whole file for every config asked of it)
        for dom, ents in asked.items():
            try:
                found = await self.gateway.config_stored_many(dom, [str(e.unique_id) for e in ents])
            except Refused:
                missed.extend(e.entity_id for e in ents)
                continue
            for e in ents:
                cfg = found.get(str(e.unique_id))
                if cfg is not None:
                    items[f"{dom}:{e.entity_id}"] = {"dom": dom, "entity_id": e.entity_id, "id": str(e.unique_id), "cfg": cfg}
                    covered.add(e.entity_id)
        for dom in sorted(HELPER_COLLECTIONS):
            try:
                for it in self.helpers(dom):
                    if it.get("id") is None:
                        raise Unread(f"A {dom} helper has no id")
                    items[f"helper:{dom}:{it['id']}"] = {"dom": dom, "id": str(it["id"]), "cfg": {k: v for k, v in it.items() if k != "id"}}
            except Unread:
                missed.append(f"{dom} helpers")
        entries = await self.helper_entries()
        for entry in entries.values():
            items[f"entry:{entry.entry_id}"] = {
                "domain": entry.domain,
                "title": entry.title,
                "data": plain(dict(entry.data)),
                "options": plain(dict(entry.options)),
                "entities": sorted(x.entity_id for x in er.async_entries_for_config_entry(reg, entry.entry_id)),
            }
        for e in reg.entities.values():
            mine = e.entity_id in covered or e.platform in HELPER_COLLECTIONS or e.config_entry_id in entries or e.domain in CONFIG_DOMAINS
            if not mine and not e.labels and not e.categories:
                continue
            items[f"entity:{e.entity_id}"] = {
                "entity_id": e.entity_id,
                "platform": e.platform,
                "unique_id": e.unique_id,
                "config_entry_id": e.config_entry_id,
                "name": e.name,
                "icon": e.icon,
                "area_id": e.area_id,
                "labels": sorted(e.labels),
                "categories": dict(e.categories),
                "disabled_by": e.disabled_by.value if e.disabled_by else None,
                "hidden_by": e.hidden_by.value if e.hidden_by else None,
            }
        for d in all_devices(self.hass):
            if d.labels:
                items[f"device:{d.id}"] = {"labels": sorted(d.labels), "name_by_user": d.name_by_user, "area_id": d.area_id}
        for a in ar.async_get(self.hass).async_list_areas():
            if a.labels:
                items[f"area:{a.id}"] = {"labels": sorted(a.labels)}
        for lab in lr.async_get(self.hass).async_list_labels():
            items[f"label:{lab.label_id}"] = {"name": lab.name, "icon": lab.icon, "color": lab.color, "description": lab.description}
        for scope, by_id in cr.async_get(self.hass).categories.items():
            for cid, c in by_id.items():
                items[f"category:{scope}:{cid}"] = {"name": c.name, "icon": c.icon}
        board = self._board()
        data = board.data or {}
        items["board:data"] = plain({"functions": list(data.get("functions", [])), "layouts": dict(data.get("layouts", {}))})
        checks = getattr(board, "checks", None)
        items["board:checks"] = plain(dict(checks.by_label)) if checks is not None and hasattr(checks, "by_label") else {}
        return {k: items[k] for k in sorted(items)}, missed

    # ---- what a delete keeps

    def record(self, kind: str, key: str, item: dict[str, Any], *, entity_id: str | None = None, cause: str = "", by: str = "", label: str | None = None, name: str | None = None, holders: list[str] | None = None) -> dict[str, Any]:
        """What is about to be deleted, whole, for the gateway to keep first (kept.py): the item as a snapshot keeps
        it, its registry entry's settings, its last state, and whether it was on."""
        e = self.ent(entity_id) if entity_id else None
        st = self.hass.states.get(entity_id) if entity_id else None
        return {
            "kind": kind,
            "key": key,
            "name": name or (self.name_of(entity_id) if entity_id else str(item.get("name") or item.get("title") or key)),
            "entity_id": entity_id,
            "item": plain(item),
            "entity": e,
            "state": {"state": st.state, "attributes": plain(dict(st.attributes))} if st is not None else None,
            "on": self.is_on(entity_id) if entity_id and entity_id.startswith("automation.") else None,
            "label": label,
            "cause": cause,
            "by": by,
            "holders": holders,
        }

    def holders(self, kind: str, item_id: str) -> list[str]:
        """What has a label (entities, devices as device:<id>, areas as area:<id>), or is filed under a category
        (given as <scope>:<id>)."""
        reg = er.async_get(self.hass)
        if kind == "label":
            out = [e.entity_id for e in reg.entities.values() if item_id in e.labels]
            out += ["device:" + d.id for d in all_devices(self.hass) if item_id in d.labels]
            out += ["area:" + a.id for a in ar.async_get(self.hass).async_list_areas() if item_id in a.labels]
            return out
        scope, _, cid = item_id.partition(":")
        return [e.entity_id for e in reg.entities.values() if e.categories.get(scope) == cid]

    def step_record(self, step: dict[str, Any], cause: str, by: str) -> dict[str, Any]:
        """The copy for one of the engine's delete steps (what was added since something kept, and is deleted)."""
        key, n = step["key"], step.get("now") or {}
        kind = key.split(":", 1)[0]
        rest = key[key.index(":") + 1 :]
        entity_id = None
        holders = None
        if kind in CONFIG_DOMAINS:
            entity_id = n.get("entity_id") or rest
        elif kind == "helper":
            dom, _, hid = rest.partition(":")
            entity_id = next((e.entity_id for e in er.async_get(self.hass).entities.values() if e.domain == dom and e.platform == dom and str(e.unique_id) == hid), None)
        elif kind == "entry":
            entity_id = next(iter(n.get("entities") or []), None)
        elif kind in ("label", "category"):
            holders = self.holders(kind, rest)
        return self.record(kind, key, n, entity_id=entity_id, cause=cause, by=by, name=step.get("name"), holders=holders)
