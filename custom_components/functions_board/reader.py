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

import asyncio
from collections.abc import Callable, Iterable
import logging
from typing import Any

from homeassistant.const import STATE_OFF, STATE_UNAVAILABLE, STATE_UNKNOWN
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
from homeassistant.helpers.target import TargetSelection, async_extract_referenced_entity_ids
from homeassistant.loader import async_get_integration

from . import unfinished
from .const import HELPER_COLLECTIONS, ITEMS, LAYOUT_ASIDE, PAUSE_KEYS
from .devices import all_devices
from .gateway import VALUE_ACTIONS, Gateway, Refused
from .identity import ids_named, names_id
from .prints import canon, device_ids_in, plain, short_hash
from .sources import rule_of
from .uses import Uses, read_uses

CONFIG_DOMAINS = ("automation", "script", "scene")
# an entity's settings a version keeps and puts back
# how long a reading waits for one Home Assistant is loading again just now (it does so a moment after each save)
RELOAD_SECONDS, RELOAD_STEP = 2.0, 0.05
REG_FIELDS = ("name", "icon", "area_id", "categories", "labels", "hidden_by", "disabled_by", "aliases")

_LOGGER = logging.getLogger(__name__)


class Unread(HomeAssistantError):
    """Something couldn't be read. Never taken for "not there"."""

    code = "unreadable"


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


def _whole_inputs(cfg: Any) -> Any:
    """A config as it was written, one made from a blueprint with no inputs given an empty list of them, as Home
    Assistant itself reads it (so the same config is one text, however it was read)."""
    bp = cfg.get("use_blueprint") if isinstance(cfg, dict) else None
    return {**cfg, "use_blueprint": {"input": {}, **bp}} if isinstance(bp, dict) else cfg


class Reads:
    """(rc4, F1) One pass of reading, whether one function or every function: each of Home Assistant's own files
    read once (its config view reads and parses the whole file for every config asked of it), the helpers set up
    through a form listed once, and the index of who uses what built once."""

    def __init__(self, reader: Reader) -> None:
        self.reader = reader
        self._files: dict[str, dict[str, Any]] = {}
        self._entries: dict[str, Any] | None = None
        self._uses: Uses | None = None

    async def stored(self, dom: str, key: Any) -> dict[str, Any] | None:
        """A config as Home Assistant's own file holds it (None: not there), from this pass's one read of the file."""
        if key is None or key == "":
            return None
        if dom not in self._files:
            reg = er.async_get(self.reader.hass)
            plat = "homeassistant" if dom == "scene" else dom
            keys = sorted({str(e.unique_id) for e in reg.entities.values() if e.domain == dom and e.platform == plat and e.unique_id})
            try:
                self._files[dom] = await self.reader.gateway.config_stored_many(dom, keys)
            except Refused as err:
                raise Unread(f"The {dom} configs couldn't be read: {err}") from err
        if str(key) in self._files[dom]:
            return self._files[dom][str(key)]
        # (not a registry entry's id: asked for alone, and remembered)
        got = self._files[dom][str(key)] = await self.reader.stored(dom, str(key))
        return got

    async def entries(self) -> dict[str, Any]:
        if self._entries is None:
            self._entries = await self.reader.helper_entries()
        return self._entries

    async def uses(self) -> Uses:
        if self._uses is None:
            self._uses = await self.reader.uses()
        return self._uses


class Reader:
    """What is there now, read in place."""

    def __init__(self, hass: HomeAssistant, board: Callable[[], Any], gateway: Gateway) -> None:
        """board(): what the integration holds (its functions, layouts, checks, the Node-RED summary, parking labels)."""
        self.hass = hass
        self._board = board
        self.gateway = gateway
        # (0.39.0b11) the fingerprint of each configuration as it runs, by the very object Home Assistant holds (given_now)
        self._given: dict[str, tuple[Any, str | None]] = {}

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

    def name_of_label(self, label: str) -> str:
        """A function's name for people: its label's."""
        lab = lr.async_get(self.hass).async_get_label(label)
        return lab.name if lab is not None else label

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

    def functions_kept(self) -> set[str]:
        """(rc14) Every label that is a function's, on the board or hidden from it (its layout, its versions or its
        pause is kept): what such a one has is its own still, whatever another function's version says."""
        board = self._board()
        lays = (board.data or {}).get("layouts")
        versions, pause = getattr(board, "versions", None), getattr(board, "pause", None)
        return {*self.functions(), *(lays if isinstance(lays, dict) else ()), *(versions.labels() if versions is not None else ()), *(pause.data["holds"] if pause is not None else ())}

    def own_labels(self, labels: Any, label: str | None = None) -> list[str]:
        """An entity's labels of its own: not a function's (who is in a function is kept as that; `label`, the one
        being read, whether or not anything is kept of it yet), not a parking label."""
        skip = self.functions_kept() | set(self.parking()) | {label}
        return sorted(lab for lab in labels or () if lab not in skip)

    def reg_settings(self, e: dict[str, Any], label: str | None = None) -> dict[str, Any]:
        """An entity's registry settings as a version keeps them."""
        return {
            "name": e.get("name"),
            "icon": e.get("icon"),
            "area_id": e.get("area_id"),
            "categories": dict(e.get("categories") or {}),
            "labels": self.own_labels(e.get("labels"), label),
            "hidden_by": e.get("hidden_by"),
            "disabled_by": e.get("disabled_by"),
            "aliases": sorted(e.get("aliases") or ()),
        }

    # ---- one piece

    def live_config(self, dom: str, entity_id: str) -> dict[str, Any] | None:
        """An automation's or script's config as the one Home Assistant runs was written (None: there is no such
        automation or script). One made from a blueprint is its blueprint and its inputs, not the steps they fill in
        to (0.38.0rc13: Home Assistant's `raw_config` is the filled-in one, so a version kept that, and made active it
        wrote a plain automation, no longer the blueprint's)."""
        ent = self._running(dom, entity_id)
        if ent is None:
            return None
        try:
            raw = self._inputs(ent) or ent.raw_config
        except Exception as err:
            raise Unread(f"{entity_id} couldn't be read: {err}") from err
        if not isinstance(raw, dict):
            # (an answer with no config in it isn't "no config": it wasn't read)
            raise Unread(f"{entity_id} couldn't be read: Home Assistant holds no config for it")
        return plain(raw)

    def running_config(self, dom: str, entity_id: str) -> dict[str, Any] | None:
        """The steps Home Assistant runs for an automation or script (a blueprint's filled in), as it tells apart one
        reloaded with another config from one it keeps running. None: it isn't loaded, or can't be read."""
        ent = self._running(dom, entity_id)
        try:
            raw = ent.raw_config if ent is not None else None
        except Exception:  # noqa: BLE001 - not there to be compared yet
            return None
        return plain(raw) if isinstance(raw, dict) else None

    def _running(self, dom: str, entity_id: str) -> Any:
        comp = self.hass.data.get(DATA_INSTANCES, {}).get(dom)
        return comp.get_entity(entity_id) if comp is not None else None

    @staticmethod
    def _inputs(ent: Any) -> dict[str, Any] | None:
        """What a running automation or script made from a blueprint was made from (None: it isn't)."""
        got = getattr(ent, "raw_blueprint_inputs", None)
        if got is None:
            # (rc24, found by the weekly run on the oldest Home Assistant supported) before 2026.12 the entity keeps
            # them under a name of its own: read nowhere, every function with a blueprint's piece couldn't be saved
            # as a version there
            got = getattr(ent, "_raw_blueprint_inputs", None) or getattr(ent, "_blueprint_inputs", None)
        if got is None and getattr(ent, "referenced_blueprint", None):
            raise Unread(f"{ent.entity_id} is made from a blueprint, and Home Assistant didn't say with what inputs")
        return got if isinstance(got, dict) else None

    async def with_inputs(self, reads: Reads, dom: str, unique_id: str, cfg: dict[str, Any]) -> tuple[str, dict[str, Any] | None]:
        """A config kept before 0.38.0rc13, which may be what a blueprint filled in to: ("plain", None) for one that
        isn't a blueprint's now; ("same", its blueprint and inputs) when what runs now fills in to it (its name and
        description aside, which are kept as they were); ("filled", None) when it was filled in from other inputs, or
        by another blueprint; ("unknown", None) while the automation or script isn't loaded."""
        eid = er.async_get(self.hass).async_get_entity_id(dom, dom, unique_id)
        if eid is None:
            return "plain", None
        try:
            made = await self.config_now(dom, eid, reads)
        except Unread:
            return "unknown", None
        if made is None:
            return "unknown", None
        if not isinstance(made, dict) or "use_blueprint" not in made:
            return "plain", None
        # (rc14) one switched off in the registry isn't running: filled in as it would be
        if (raw := self.running_config(dom, eid) or await self.filled(made, dom)) is None:
            return "unknown", None
        words = ("alias", "description")

        def steps(c: Any) -> str:
            return canon({k: v for k, v in c.items() if k not in words}) if isinstance(c, dict) else ""

        if steps(raw) != steps(cfg):
            return "filled", None
        return "same", {**{k: v for k, v in made.items() if k not in words}, **{k: cfg[k] for k in words if k in cfg}}

    async def config_now(self, dom: str, entity_id: str, reads: Reads | None = None) -> dict[str, Any] | None:
        """(rc2, R15) An automation's or script's config now: as Home Assistant runs it, or, for one switched off in
        the registry (Home Assistant doesn't load it), as its own file holds it. None: there's none.
        reads: the pass this is part of (each file read once).
        (rc13) Made from a blueprint or not, and with which inputs, is what the file says, for one that is in Home
        Assistant's own: it keeps one running as it was when another config of it comes to the same steps, and what
        that one was made from is then the old one's."""
        cfg = self.live_config(dom, entity_id)
        e = er.async_get(self.hass).async_get(entity_id)
        if cfg is not None:
            key = cfg.get("id") if dom == "automation" else (e.unique_id if e is not None else entity_id.split(".", 1)[1])
            own = await (reads or self).stored(dom, str(key)) if key not in (None, "") else None
            if own is not None and "use_blueprint" in own:
                return _whole_inputs(own)
            if own is not None and "use_blueprint" in cfg:
                return self.running_config(dom, entity_id)
            return cfg
        if e is not None and e.disabled_by is not None and e.platform == dom and e.unique_id:
            return _whole_inputs(await (reads or self).stored(dom, str(e.unique_id)))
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

    def remembered(self, dom: str, key: Any) -> tuple[set[str], bool] | None:
        """(rc15) What Home Assistant gives an automation or script it is about to make under this id: it keeps the
        registry entry of one deleted a while (its labels, whether it was disabled) and puts it back on by itself.
        → (labels, disabled); (none, False) for one it doesn't remember; None when that can't be read here."""
        try:
            for e in er.async_get(self.hass).deleted_entities.values():
                if e.platform == dom and str(e.unique_id) == str(key) and e.entity_id.startswith(f"{dom}."):
                    return set(e.labels), isinstance(e.disabled_by, er.RegistryEntryDisabler)
        except (AttributeError, TypeError):
            return None
        return set(), False

    def note(self, entity_id: str) -> dict[str, Any] | None:
        """(rc18) What a loaded automation says of itself while it isn't finished (unfinished.read; None: it is)."""
        try:
            return unfinished.read(getattr(self._running("automation", entity_id), "raw_config", None))
        except Exception:  # noqa: BLE001 - not there to be read yet
            return None

    def notes(self) -> dict[str, dict[str, Any]]:
        """Every loaded automation that isn't finished: {entity id: what its note says}."""
        comp = self.hass.data.get(DATA_INSTANCES, {}).get("automation")
        return {e.entity_id: n for e in list(comp.entities if comp is not None else ()) if (n := self.note(e.entity_id)) is not None}

    async def filled(self, cfg: Any, dom: str = "automation") -> Any:
        """An automation's or script's config as Home Assistant runs it: one made from a blueprint filled in, by Home Assistant's
        own blueprints (None: it can't be, so nothing can be told from it). Any other as it is."""
        if not isinstance(cfg, dict) or "use_blueprint" not in cfg:
            return cfg
        store = self.hass.data.get(f"{dom}_blueprints")
        if store is None:
            return None
        try:
            inputs = await store.async_inputs_from_config(plain(cfg))
            return dict(inputs.async_substitute())
        except Exception:  # noqa: BLE001 - a blueprint that is gone or can't be filled in says nothing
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
        return await read_uses(self.hass, self.nodered, self.gateway.config_stored_many)

    # ---- a function, as a version

    def reads(self) -> Reads:
        """A pass of reading, to hand to each `function` read in it."""
        return Reads(self)

    def who(self, entity_id: str) -> tuple[Any, Any] | None:
        """Who is at an entity id now, as the gateway is told who a change is meant for: its platform and unique id
        (None: nothing there with an identity). Only for what was read with nothing awaited since."""
        e = er.async_get(self.hass).async_get(entity_id)
        return (e.platform, str(e.unique_id)) if e is not None and e.unique_id is not None else None

    def identities(self, ids: Any) -> dict[str, dict[str, Any]]:
        """Who each of these entity ids is now: {entity id: {platform, id}}, for those with an identity."""
        reg = er.async_get(self.hass)
        out = {}
        for eid in sorted(set(ids)):
            if (e := reg.async_get(eid)) is not None and e.unique_id is not None:
                out[eid] = {"platform": e.platform, "id": str(e.unique_id)}
        return out

    def names(self, cfg: Any) -> dict[str, dict[str, Any]]:
        """(rc4) The entities a config names, with who each is now: kept with a version, a snapshot and a kept copy,
        so a config is never written back naming an entity id that is another thing's by then."""
        return self.identities(ids_named(cfg))

    def moved(self, names: dict[str, Any] | None, cfg: Any = None) -> list[str]:
        """Of the entities kept with their identities (`names`), those a config would now point wrongly at: another
        thing has that entity id, or the thing itself has another one (renamed). One gone altogether isn't among
        them (a config naming it points at nothing, as it did the moment it went). With `cfg`, only those the
        config names."""
        reg = er.async_get(self.hass)
        out = []
        for eid, v in (names or {}).items():
            if not isinstance(v, dict) or v.get("id") is None:
                continue
            now = self.who(eid)
            if now is not None and str(now[1]) == str(v["id"]) and (v.get("platform") is None or now[0] == v["platform"]):
                continue
            elsewhere = reg.async_get_entity_id(eid.split(".", 1)[0], v["platform"], str(v["id"])) if v.get("platform") else None
            if not self.has(eid) and not elsewhere:
                continue
            if cfg is None or names_id(cfg, eid):
                out.append(eid)
        return out

    async def function(self, label: str, uses: Uses | None = None, reads: Reads | None = None) -> dict[str, Any]:
        """The function as it is now, as a version keeps it (fmt 2). Nothing is changed. Unread when any of it
        couldn't be read. reads: the pass this read is part of (else one of its own)."""
        self.ready()
        reg = er.async_get(self.hass)
        members = self.members(label)
        member_set = set(members)
        reads = reads or self.reads()
        entries = await reads.entries()
        if uses is None:
            uses = await reads.uses()
        items: dict[str, Any] = {}
        waited = 0.0
        for k in members:
            if k.startswith("device:"):
                continue
            dom = k.split(".", 1)[0]
            raw = reg.async_get(k)
            e = entry_dict(raw) if raw is not None else None
            name = self.name_of(k)
            item: dict[str, Any] | None = None
            if dom in ("automation", "script"):
                cfg = await self.config_now(dom, k, reads)
                while cfg is None and waited < RELOAD_SECONDS and (now := reg.async_get(k)) is not None and now.disabled_by is None:
                    await asyncio.sleep(RELOAD_STEP)
                    waited += RELOAD_STEP
                    cfg = await self.config_now(dom, k, reads)
                if cfg is None:
                    # (rc2, R15) one in the function that is on in the registry and isn't loaded wasn't read: no
                    # version is kept without it. One switched off and set up in YAML is kept as that (never written)
                    if raw is not None and raw.disabled_by is None:
                        raise Unread(f"{k} isn't loaded in Home Assistant just now, so it couldn't be read")
                    if raw is not None:
                        item = {"dom": dom, "id": str(raw.unique_id) if raw.unique_id else None, "name": name, "yaml": True}
                        item["reg"] = self.reg_settings(entry_dict(raw), label)
                        items[k] = item
                    continue
                if dom == "automation":
                    cid = cfg.get("id") or None
                else:
                    cid = (e["unique_id"] if e and e.get("unique_id") else None) or k[7:]
                cid = str(cid) if cid is not None else None
                # only what's in Home Assistant's own file can be written back: its editors say the same
                own = cid is not None and (await reads.stored(dom, cid)) is not None
                item = {"dom": dom, "id": cid, "name": name, "cfg": cfg, "yaml": not own}
                if dom == "automation" and (on := self.is_on(k)) is not None:
                    item["on"] = on
                bp = cfg.get("use_blueprint")
                if isinstance(bp, dict) and (bprint := await self.blueprint_print(dom, bp.get("path"))) is not None:
                    item["bp"] = bprint
            elif dom == "scene":
                cid = str(e["unique_id"]) if e and e.get("platform") == "homeassistant" and e.get("unique_id") else None
                cfg = await reads.stored("scene", cid)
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
                item["reg"] = self.reg_settings(e, label)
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
        # (rc4, D05) by the one rule for what a config names (identity.ids_named), whichever way a template writes it
        idents = self.identities({k for k in members if not k.startswith("device:")} | ids_named([it.get("cfg") for it in items.values()]))
        devs = dr.async_get(self.hass)
        devices = {}
        for did in sorted(ids):
            if (d := devs.async_get(did)) is not None:
                devices[did] = {"name": d.name_by_user or d.name or "", "model": d.model or "", "manufacturer": d.manufacturer or ""}
        board = self._board()
        layouts = (board.data or {}).get("layouts")
        layout = plain(layouts[label]) if isinstance(layouts, dict) and isinstance(layouts.get(label), dict) else None
        if layout is not None:
            for k in (*LAYOUT_ASIDE, *PAUSE_KEYS):
                layout.pop(k, None)
        checks = plain(board.checks.get(label)) if getattr(board, "checks", None) is not None else []
        flows = self.nodered_of({k for k in member_set if not k.startswith("device:")})
        return {
            "fmt": 2,
            # (rc13) a blueprint's automation or script is kept as its blueprint and inputs (see Switch.stamp)
            "inputs": 1,
            "members": members,
            "items": items,
            "idents": idents,
            "devices": devices,
            "layout": layout,
            "checks": checks,
            "prints": {"nodered": short_hash(canon(flows)) if flows else None, "flows": [g["name"] or g["id"] for g in flows]},
        }

    # ---- the home, as a snapshot keeps it

    def pieces(self, label: str) -> set[str]:
        """A function's automations and scripts, by its label."""
        return {e.entity_id for e in er.async_entries_for_label(er.async_get(self.hass), label) if e.domain in ("automation", "script")}

    async def given_now(self, names: Iterable[str]) -> dict[str, str | None] | None:
        """(0.39.0b11) The fingerprint of each thing a check's run is given, as Home Assistant has it now, made as the board makes it
        of what it handed its sandbox (canon, short_hash): the steps an automation or script runs, what a scene of the editor sets,
        the rule a helper is worked out by ("rule:<entity>"), and what an area, a floor, a label or a device holds
        ("target:area:<id>"); and (0.39.0b12) whether an automation is on ("on:<entity>": it starts nothing while it is off), which entity
        an id of the registry stands for ("reg:<id>": what a device trigger or action names) and the home's time zone ("zone"); and
        (0.39.0b13) to how many places a sensor's number is shown ("dp:<entity>": a template may ask for it as shown). None for
        one that isn't there; left out, one that can't be told: scenes that couldn't be read, a helper
        Home Assistant knows and hasn't set up (MQTT's right after a start). None altogether while Home Assistant starts."""
        if self.hass.state is not CoreState.running:
            return None
        out: dict[str, str | None] = {}
        scenes: dict[str, str] = {}
        for name in set(names):
            dom = name.split(".", 1)[0]
            if name.startswith("rule:"):
                if (rule := rule_of(self.hass, name[5:])) is not None or not self._awaited(name[5:]):
                    out[name] = self._mark_of(rule)
            elif name == "zone":
                out[name] = self._mark_of(self.hass.config.time_zone)
            elif name.startswith("on:"):
                st = self.hass.states.get(name[3:])
                out[name] = self._mark_of(st is None or st.state != STATE_OFF)
            elif name.startswith("reg:"):
                entry = er.async_get(self.hass).entities.get_entry(name[4:])
                out[name] = self._mark_of(entry.entity_id if entry is not None else None)
            elif name.startswith("dp:"):
                entry = er.async_get(self.hass).async_get(name[3:])
                shown = (entry.options.get("sensor") or {}) if entry is not None else {}
                places = shown.get("display_precision")
                out[name] = self._mark_of(places if places is not None else shown.get("suggested_display_precision"))
            elif name.startswith("target:"):
                out[name] = self._mark_of(self._held_by(*name.split(":", 2)[1:]))
            elif dom in ("automation", "script"):
                ent = self._running(dom, name)
                raw = getattr(ent, "raw_config", None) if ent is not None else None
                held = self._given.get(name)
                if held is None or held[0] is not raw:  # (a config is another object once it was reloaded)
                    held = self._given[name] = (raw, self._mark_of(plain(raw)) if isinstance(raw, dict) else None)
                out[name] = held[1]
            elif name != ITEMS:
                sid = getattr(self.hass.states.get(name), "attributes", {}).get("id") if dom == "scene" else None
                out[name] = None
                if sid is not None:
                    scenes[name] = str(sid)
        if scenes:
            try:
                found = await self.gateway.config_stored_many("scene", list(scenes.values()))
                out.update({name: self._mark_of(found.get(sid)) for name, sid in scenes.items()})
            except Refused as err:  # (not read: not known, which isn't "none")
                _LOGGER.debug("Scenes weren't read: %s", err)
                for name in scenes:
                    out.pop(name)
        return out

    def _awaited(self, entity_id: str) -> bool:
        """Whether Home Assistant knows this entity and hasn't set it up: what it goes by can't be told."""
        entry, comp = er.async_get(self.hass).async_get(entity_id), self.hass.data.get(DATA_INSTANCES, {}).get(entity_id.split(".", 1)[0])
        return entry is not None and entry.disabled_by is None and (comp is None or comp.get_entity(entity_id) is None)

    def _held_by(self, kind: str, ref: str = "") -> list[str] | None:
        """The entities an area, a floor, a label or a device stands for in a target, as Home Assistant tells the board."""
        if kind == "device":
            return sorted(e.entity_id for e in er.async_entries_for_device(er.async_get(self.hass), ref, include_disabled_entities=True))
        if kind not in ("area", "floor", "label"):
            return None
        found = async_extract_referenced_entity_ids(self.hass, TargetSelection({f"{kind}_id": [ref]}), expand_group=False)
        return sorted(found.referenced | found.indirectly_referenced)

    @staticmethod
    def _mark_of(value: Any) -> str | None:
        return None if value is None else short_hash(canon(value))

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
            # (one switched off in the registry has no state, and neither has one that didn't load: its config is in the
            # file all the same, and one that isn't there is found not to be)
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
        # (rc4, D04) who each entity is that a config names, labelled or not (one with no label has no item of its
        # own here): Put back never writes a config back naming an entity id that is another thing's by then
        items["named:all"] = self.names([it.get("cfg") for k, it in items.items() if k.split(":", 1)[0] in CONFIG_DOMAINS])
        board = self._board()
        data = board.data or {}
        items["board:data"] = plain({"functions": self.functions(), "layouts": dict(lays) if isinstance(lays := data.get("layouts"), dict) else {}})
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
            # (rc14: what it is but for a pause that has it off; made again from the copy, it waits for the Resume like the rest)
            "on": (p.wanted(entity_id) if (p := getattr(self._board(), "pause", None)) is not None else self.is_on(entity_id)) if entity_id and entity_id.startswith("automation.") else None,
            "label": label,
            "cause": cause,
            "by": by,
            "holders": holders,
            # (rc4, D03) who each entity its config names is, and who each entity holding a label or category is:
            # made again, it isn't pointed at, or put on, another thing given one of those entity ids since
            "names": self.names(item.get("cfg")) if kind in CONFIG_DOMAINS else None,
            "holders_who": self.identities(h for h in holders if ":" not in h) if holders else None,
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
