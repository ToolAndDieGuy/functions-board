"""What making a version active would change, worked out and changing nothing (0.38.0).

`plan` reads who each saved piece is now and what is there for it, and says what is written, made again, put in the
function, turned on or off, left, held, and what the version doesn't have. `preflight` says whether it may be done at all,
and `public` is the plan as the board is shown it. Part of `Switch` (switching.py)."""

from __future__ import annotations

from typing import Any

from homeassistant.helpers import (
    area_registry as ar,
    category_registry as cr,
    device_registry as dr,
    entity_registry as er,
    label_registry as lr,
)

from . import unfinished
from .const import EXTRA_CHOICES, EXTRA_DELETE, EXTRA_LEAVE, EXTRA_PARK, HELPER_COLLECTIONS
from .gateway import VALUE_ACTIONS, Refused
from .identity import domain_of, identify, names_id
from .prints import canon, same, short_hash, swap_devices
from .reader import CONFIG_DOMAINS, Unread, plain
from .uses import Uses
from .version_rules import item_kind, same_value


class Planning:
    """What a version would change."""

    @staticmethod
    def _saved(key: str, it: dict[str, Any] | None, idents: dict[str, Any] | None = None) -> dict[str, Any]:
        """A version's piece as the identity rule takes it. A plain member (a light) is no item: who it was is in the
        version's `idents` (rc2, R01), when it was saved since."""
        got = (idents or {}).get(key) if not it else None
        if isinstance(got, dict) and got.get("id") is not None:
            return {"key": key, "dom": domain_of(key), "id": str(got["id"]), "platform": got.get("platform"), "yaml": False}
        it = it or {}
        return {"key": key, "dom": it.get("dom"), "id": it.get("id"), "platform": it.get("platform") if it.get("kind") == "entry" else None, "yaml": bool(it.get("yaml"))}

    async def _read_piece(self, key: str, it: dict[str, Any], live: str, by_id: dict[str, dict[str, Any]], entries: dict[str, Any], reads: Any = None) -> dict[str, Any] | None:
        """What is there now for a version's piece, as the version keeps it (None: nothing is)."""
        kind, dom = item_kind(key, it), it.get("dom") or domain_of(key)
        e = by_id.get(live) or {}
        if kind == "config":
            if dom == "scene":
                return await (reads or self.reader).stored("scene", e.get("unique_id") or it.get("id"))
            return await self.reader.config_now(dom, live, reads)
        if kind == "helper":
            uid = e.get("unique_id") if e.get("unique_id") is not None else it.get("id")
            return self.reader.helper(dom, uid) if uid is not None else None
        if kind == "entry":
            entry = entries.get(e.get("config_entry_id") or "")
            return plain(dict(entry.options)) if entry is not None else None
        return None

    def _shared(self, key: str, label: str, mine: set[str], uses: Uses, by_id: dict[str, dict[str, Any]], *, plain_only: bool = False) -> dict[str, Any] | None:
        """Why a piece only leaves the function (it is never parked, turned off or deleted): it is also in another
        function, something outside this one uses it, or what uses it couldn't all be read. None: it may go."""
        others = [lab for lab in (by_id.get(key) or {}).get("labels") or [] if lab != label and lab in self.reader.functions_kept()]
        if others:
            return {"code": "also_in", "fns": [self._fn_name(lab) for lab in others], "labels": others}
        users = uses.of(key, skip=mine)
        if users:
            flows = {"nr:" + str(g.get("id") or g.get("name") or ""): str(g.get("name") or g.get("id") or "") for g in (self.reader.nodered() or {}).get("groups") or []}
            names = [flows.get(str(u["who"]), str(u["who"])) if u["kind"] == "nodered" else self.reader.name_of(u["who"]) for u in users]
            return {"code": "used_by", "users": [u["who"] for u in users], "names": names}
        if not uses.complete and not plain_only:
            return {"code": "unread"}
        return None

    async def _extra(self, key: str, e: dict[str, Any] | None = None, *, asked: bool = False) -> dict[str, Any]:
        """What something added since is, as a review saw it: who it is, its labels, and its config."""
        if not asked:
            e = self.reader.ent(key)
        out: dict[str, Any] = {"who": [e["platform"], None if e.get("unique_id") is None else str(e["unique_id"])] if e else None, "labels": sorted(e["labels"]) if e else []}
        dom = domain_of(key)
        if dom in ("automation", "script"):
            out["cfg"] = canon(self.reader.live_config(dom, key))
        elif dom == "scene" and e and e.get("unique_id"):
            out["cfg"] = canon(await self.reader.stored("scene", e["unique_id"]))
        elif dom in HELPER_COLLECTIONS and e and e.get("unique_id") is not None:
            out["cfg"] = canon(self.reader.helper(dom, e["unique_id"]))
        return out

    async def _extra_still(self, key: str, want: dict[str, Any] | None, cfg_too: bool = True) -> tuple[str | None, dict[str, Any] | None]:
        """... and whether it still is, read now, just before something is done to it: why it is left (another thing
        under its entity id, in another function or taken out of this one since, edited since), or None."""
        e = self.reader.ent(key)
        if not want:
            return None, e
        if want.get("who") and not (e and e["platform"] == want["who"][0] and str(e.get("unique_id")) == str(want["who"][1])):
            return "added_moved", e
        if (sorted(e["labels"]) if e else []) != list(want.get("labels") or []):
            return "added_relabelled", e
        if cfg_too and "cfg" in want and (await self._extra(key, e, asked=True)).get("cfg") != want["cfg"]:
            return "added_edited", e
        return None, e

    def _reg_fields(self, want: dict[str, Any], e: dict[str, Any]) -> dict[str, Any]:
        """The registry settings to write so a piece is as the version has it: only what differs, and only what
        can be put back now (an area, a category or a label that is gone is left out; who hid or disabled it other
        than a person isn't a person's to change)."""
        cur = self.reader.reg_settings(e)
        out: dict[str, Any] = {}
        for f in ("name", "icon"):
            if want.get(f) != cur.get(f):
                out[f] = want.get(f)
        area = want.get("area_id")
        if area != cur.get("area_id") and (area is None or ar.async_get(self.hass).async_get_area(area) is not None):
            out["area_id"] = area
        for f in ("hidden_by", "disabled_by"):
            if want.get(f) != cur.get(f) and want.get(f) in (None, "user") and cur.get(f) in (None, "user"):
                out[f] = want.get(f)
        if sorted(want.get("aliases") or []) != sorted(cur.get("aliases") or []):
            out["aliases"] = sorted(want.get("aliases") or [])
        cats = cr.async_get(self.hass).categories
        want_cats = {s: c for s, c in (want.get("categories") or {}).items() if c in (cats.get(s) or {})}
        if want_cats != (cur.get("categories") or {}):
            out["categories"] = {**{s: None for s in cur.get("categories") or {} if s not in want_cats}, **want_cats}
        labels = lr.async_get(self.hass)
        want_labels = [lab for lab in self.reader.own_labels(want.get("labels")) if labels.async_get_label(lab) is not None]
        if want_labels != cur.get("labels"):
            # (its labels of its own; a function's label and a parking label stay as they are)
            out["labels"] = sorted((set(e.get("labels") or ()) - set(cur.get("labels") or ())) | set(want_labels))
        return out

    async def plan(self, label: str, vid: str, *, uses: Uses | None = None, keys: set[str] | None = None) -> dict[str, Any]:
        """What making a version active would do, from what is there now. Nothing is changed.
        keys: the boxes on the asking board (see layout_key)."""
        try:
            return await self._plan(label, vid, uses, keys)
        except Unread as err:
            raise Refused("unreadable", str(err)) from err

    async def _plan(self, label: str, vid: str, uses: Uses | None, keys: set[str] | None = None) -> dict[str, Any]:  # noqa: C901, PLR0912, PLR0915
        self.reader.ready()
        version = await self.versions.async_get(label, vid)
        if version is None:
            raise Refused("not_found", "No such version")
        if any(f not in (version.get("snapshot") or {}) for f in ("idents", "inputs")) or (version.get("snapshot") or {}).get("filled"):
            # (rc4, F6) one saved before identities were kept, not stamped yet: now, before it is planned (and, rc13,
            # before a blueprint's automation was kept as its inputs)
            await self.stamp(label)
            version = await self.versions.async_get(label, vid) or version
        snap = version.get("snapshot") or {}
        items = {k: it for k, it in (snap.get("items") or {}).items() if isinstance(it, dict) and item_kind(k, it)}
        ver_members = [k for k in snap.get("members") or [] if isinstance(k, str)]
        ents = self.reader.ents()
        by_id = {e["entity_id"]: e for e in ents}
        has = self.reader.has
        cur = self.reader.members(label)
        cur_set = set(cur)
        fn = self.versions.fn_of(label)
        park = await self.parking_label(label)
        entries = await self.reader.helper_entries()
        if uses is None:
            uses = await self.reader.uses()
        devs = dr.async_get(self.hass)
        who = {k: identify(self._saved(k, it), ents, has) for k, it in items.items()}

        # (rc2, R01) a plain member, and what the pieces name, by who it was when saved (a version from before has
        # its entity id only)
        idents = {k: v for k, v in (snap.get("idents") or {}).items() if isinstance(v, dict) and v.get("id") is not None}

        def plain_who(k: str) -> dict[str, Any]:
            return identify(self._saved(k, None, idents), ents, has)

        def live_of(k: str) -> str | None:
            w = who[k] if k in who else plain_who(k)
            return w["id"] if w["state"] in ("same", "renamed", "byname") else None

        # what is there now for each piece the version has, read strictly; and which differ
        read: dict[str, Any] = {}
        reads = self.reader.reads()
        differs: set[str] = set()
        for k, it in items.items():
            live = live_of(k)
            if live is None or it.get("cfg") is None:
                continue
            read[k] = await self._read_piece(k, it, live, by_id, entries, reads)
            if read[k] is not None and not same(read[k], it["cfg"]):
                differs.add(k)

        p: dict[str, list[str]] = {f: [] for f in ("write", "recreate", "same", "yaml", "rejoin", "added", "missing", "taken", "held", "lost", "on", "off", "values", "reg", "unpark", "entry_gone", "yaml_differs", "ambiguous", "value_left")}
        moved: dict[str, str] = {}
        holds: dict[str, list[str]] = {}
        for k, it in items.items():
            w, kind, dom = who[k], item_kind(k, it), it.get("dom") or domain_of(k)
            # (two entities answering to one identity can't be told apart: nothing is done to either)
            if w["state"] == "ambiguous":
                p["ambiguous"].append(k)
                continue
            if w["state"] == "renamed":
                moved[k] = w["id"]
            if it.get("yaml") or it.get("cfg") is None or (not it.get("id") and dom in ("automation", "script")):
                p["yaml"].append(k)
                # set up in YAML, and not there any more (another thing has its entity id, or nothing does): it
                # can't be made again here, and nothing of the version is done to it
                if w["state"] in ("reused", "missing"):
                    p["lost"].append(k)
                elif k in differs:
                    p["yaml_differs"].append(k)
                continue
            live = live_of(k)
            if kind == "entry":
                # a helper set up through a form can't be made again here
                if live is None or read.get(k) is None:
                    p["entry_gone"].append(k)
                elif k in differs:
                    p["write"].append(k)
                else:
                    p["same"].append(k)
                continue
            # gone, and its entity id is another thing's now: made again, it can't have that id back
            if w["state"] == "reused":
                p["taken"].append(k)
            if live is None:
                p["recreate"].append(k)
            elif live != k or k in differs:
                p["write"].append(k)
            else:
                p["same"].append(k)
        for k in ver_members:
            if k in p["recreate"]:
                continue
            if k.startswith("device:"):
                if k not in cur_set and devs.async_get(k[7:]) is not None:
                    p["rejoin"].append(k)
                continue
            live = live_of(k)
            if live and (live not in cur_set or live != k):
                p["rejoin"].append(k)
            if live and park and park in (by_id.get(live) or {}).get("labels", ()):
                p["unpark"].append(k)
        # the automations to turn on or off to be as the version has them (one made again comes back on; one whose
        # state isn't on or off now is asked to be as the version has it)
        for k, it in items.items():
            if (it.get("dom") or domain_of(k)) != "automation" or not isinstance(it.get("on"), bool) or k in p["ambiguous"]:
                continue
            live = live_of(k)
            if not live and (k in p["yaml"] or k not in p["recreate"]):
                continue
            is_on = True if not live else self.reader.is_on(live)
            if it["on"] != is_on:
                p["on" if it["on"] else "off"].append(k)
        # a setting's value, where the version kept one and it is still a setting (nothing in the home changes it)
        for k, it in items.items():
            if "value" not in it or k in p["ambiguous"] or (it.get("dom") or domain_of(k)) not in VALUE_ACTIONS:
                continue
            live = live_of(k)
            if not live:
                if k in p["recreate"]:
                    p["values"].append(k)
                continue
            if same_value(self.reader.value(live), it["value"]):
                continue
            if not uses.complete or uses.changed_by(live):
                p["value_left"].append(k)
            else:
                p["values"].append(k)
        # a piece's registry settings
        for k, it in items.items():
            if not isinstance(it.get("reg"), dict) or k in p["ambiguous"]:
                continue
            live = live_of(k)
            # (one made again: whatever of its settings isn't what a new entity starts with)
            if (not live and k in p["recreate"] and any(it["reg"].get(f) for f in it["reg"])) or (live and self._reg_fields(it["reg"], by_id[live])):
                p["reg"].append(k)
        # an entity id the version names that isn't the saved piece's any more (taken by another thing since, or the
        # piece has another one now), or a piece that can't come back: whatever of the version names it would, put
        # back, point at the other thing or at nothing. Those are held: left as they are now
        # (rc2, R01) and a plain member, or an entity a piece names, whose entity id is another thing's now; (rc3, C01)
        # or that has another entity id now: what names its old one would point at nothing, or at whatever took it.
        # Its old entity id held by another thing is a conflict like a reused one (from Home Assistant, refused)
        for k in idents:
            if k in items or k.startswith("device:"):
                continue
            w = plain_who(k)
            if w["state"] == "reused" or (w["state"] == "renamed" and w["holder"]):
                p["taken"].append(k)
            if w["state"] == "renamed":
                moved[k] = w["id"]
        gone = [*p["taken"], *moved, *p["lost"], *p["entry_gone"]]
        if gone:
            for k in dict.fromkeys([*p["write"], *p["recreate"], *p["rejoin"], *p["on"], *p["off"], *p["values"], *p["reg"]]):
                it = items.get(k)
                names = [t for t in gone if t != k and names_id(it["cfg"], t)] if it and it.get("cfg") else []
                if names:
                    holds[k] = names
        p["held"] = sorted(holds)
        for f in ("write", "recreate", "rejoin", "on", "off", "values", "reg", "unpark"):
            p[f] = [k for k in p[f] if k not in holds]
        # what is in the function now that the version doesn't have (what has a version piece's old entity id now,
        # but isn't it, is something added since like any other)
        matched = {live_of(k) for k in dict.fromkeys([*ver_members, *items]) if not k.startswith("device:")} - {None}
        other = {k for k in items if who[k]["state"] == "reused" or (who[k]["state"] == "renamed" and who[k]["holder"] == k)}
        ver_set = set(ver_members)
        added_all = [k for k in cur if k not in matched and (k not in ver_set or k in other)]

        def logic(k: str) -> bool:
            dom = domain_of(k)
            return dom in CONFIG_DOMAINS or dom in HELPER_COLLECTIONS or (by_id.get(k) or {}).get("config_entry_id") in entries

        shared: list[dict[str, Any]] = []
        kinds: dict[str, str] = {}
        allowed: dict[str, list[str]] = {}
        for k in added_all:
            if k.startswith("device:") or not logic(k):
                p["added"].append(k)
                kinds[k] = "other"
                continue
            why = self._shared(k, label, cur_set, uses, by_id)
            if why:
                shared.append({"k": k, "why": why})
                continue
            p["added"].append(k)
            kinds[k] = "logic"
            allowed[k] = [EXTRA_PARK, EXTRA_LEAVE, *([EXTRA_DELETE] if await self._deletable(k, by_id) else [])]
        # (rc2, R11) a device gone whose replacement was picked once, and is there, isn't asked for again
        moves = self.moves(label)
        p["missing"] = [d for d in (snap.get("devices") or {}) if devs.async_get(d) is None and d not in moves]
        extra = {k: await self._extra(k) for k in [*p["added"], *[x["k"] for x in shared]] if not k.startswith("device:")}
        write_shared = [{"k": k, "why": why} for k in p["write"] if (why := self._shared(live_of(k) or k, label, cur_set, uses, by_id, plain_only=True))]
        now = await self.now(label, uses)
        # what refuses a switch nobody reviews: it would not be whole
        refuse: list[dict[str, Any]] = []
        for code, f in (("ambiguous", "ambiguous"), ("yaml_differs", "yaml_differs"), ("yaml_gone", "lost"), ("entry_gone", "entry_gone"), ("id_taken", "taken"), ("held", "held")):
            if p[f]:
                refuse.append({"code": code, "items": list(p[f])})
        # (rc13) kept as what a blueprint filled in to, from inputs nobody can tell any more: written back, it would
        # be a plain automation. On the board that is said, and the person's to choose
        # (rc14: each piece by itself, and one it isn't known of yet counts as such: never taken for one that was plain)
        told = "inputs" in snap
        unblueprint = [k for k in p["write"] if isinstance(read.get(k), dict) and "use_blueprint" in read[k] and "use_blueprint" not in ((items.get(k) or {}).get("cfg") or {}) and (not told or k in (snap.get("filled") or []))]
        if unblueprint:
            refuse.append({"code": "blueprint_filled", "items": unblueprint})
        if p["missing"]:
            refuse.append({"code": "device_gone", "devices": [str(((snap.get("devices") or {}).get(d) or {}).get("name") or d) for d in p["missing"]]})
        res = await self.resolve(label, now, keys)
        active = res["active"]
        # (rc2, R04) the way back from a switch is the version it is now only when that version holds all of what a
        # switch changes (which automations are on, the saved checks): else what's there is saved first
        recovers = bool(active) and self._recovers(self._as_wanted(now), ((await self.versions.async_get(label, active["id"])) or {}).get("snapshot"))
        saved_as = active if active and recovers and active["id"] != vid else None
        flows = self.reader.nodered_of({k for k in [*cur, *items] if not k.startswith("device:")})
        was_flows = (snap.get("prints") or {}).get("nodered")
        blueprints = [k for k, it in items.items() if it.get("bp") and (now["items"].get(live_of(k) or k) or {}).get("bp") not in (None, it["bp"])]
        names = {k: str((items.get(k) or {}).get("name") or (self.reader.name_of(k) if not k.startswith("device:") else ((devs.async_get(k[7:]).name_by_user or devs.async_get(k[7:]).name) if devs.async_get(k[7:]) else k)))
                 for k in dict.fromkeys([*items, *ver_members, *cur])}
        checks_differ = "checks" in snap and not same(snap.get("checks") or [], now.get("checks") or [])
        only = [k for k in ver_members if k not in cur_set and (k.startswith("device:") or live_of(k) not in cur_set)]
        live_layout = now.get("layout")
        out: dict[str, Any] = {
            "version": {k: version.get(k) for k in ("id", "name", "at", "fmt", "auto", "n", "before")},
            **p,
            "moved": moved,
            "holds": holds,
            "shared": shared,
            "writeShared": write_shared,
            "unblueprint": unblueprint,
            "unread": not uses.complete,
            "kinds": kinds,
            "allowed": allowed,
            "extra_default": fn.get("extra", EXTRA_PARK),
            "addedWho": {k: (extra[k]["who"] if k in extra else None) for k in p["added"]},
            "extra": extra,
            "checks": checks_differ,
            "layout": bool(snap.get("layout")),
            "refuse": refuse,
            # for a version shown on the board: its pieces that aren't in the function now, and those that aren't as
            # the version has them (another config, or another entity id)
            "only": only,
            "changed": sorted(differs | set(moved)),
            "saved_as": {k: saved_as.get(k) for k in ("id", "name", "auto", "n", "before")} if saved_as else None,
            "is_active": bool(active and active["id"] == vid),
            "recovers": recovers,
            "auto_n": None if (saved_as or (active and recovers and active["id"] == vid)) else int(fn.get("auto_n") or 0) + 1,
            "warn": {"nodered": {"flows": [g["name"] or g["id"] for g in flows], "changed": bool(was_flows) and was_flows != (now.get("prints") or {}).get("nodered")} if flows else None, "blueprints": blueprints},
            "names": names,
            "now": now,
            "liveLayout": live_layout,
        }
        # what the plan was made on, exactly. Planned again when it is carried out, anything here that differs means
        # the review is shown again and nothing is written
        out["sig"] = short_hash(canon({
            "ver": canon(snap), "at": version.get("at"), "live": self.prints(now), "on": {k: it.get("on") for k, it in now["items"].items() if "on" in it}, "read": read,
            "who": {k: [w["state"], w["id"], w["holder"]] for k, w in sorted(who.items())},
            "lists": {f: sorted(v) for f, v in p.items()}, "moved": moved, "holds": holds, "liveLayout": live_layout, "shared": [[x["k"], x["why"]] for x in shared],
            "extra": extra, "writeShared": [[x["k"], x["why"]] for x in write_shared], "saved_as": saved_as["id"] if saved_as else None, "allowed": allowed, "checks": checks_differ, "park": park,
            # (rc2, R05) the saved checks as they were reviewed, not only whether they differ
            "checksNow": canon(now.get("checks") or []), "recovers": recovers,
        }))
        out["_read"] = read
        out["_who"] = who
        out["_idents"] = idents
        # (rc3, C04) how many times the saved checks were saved, as the review saw them: a check saved while the
        # switch runs is never written over
        board = self._board()
        out["_checks_rev"] = board.checks.rev(label) if getattr(board, "checks", None) is not None else None
        return out

    def _deletes(self, plan: dict[str, Any], extra: str | None, choices: dict[str, str] | None) -> list[str]:
        """What a switch would delete of what the version doesn't have: each choice asked, else the function's own,
        and only where Delete is offered (else it is parked)."""
        fallback = extra if extra in EXTRA_CHOICES else plan["extra_default"]
        return [k for k in plan["added"] if not k.startswith("device:") and plan["kinds"].get(k) == "logic"
                and ((choices or {}).get(k) if (choices or {}).get(k) in EXTRA_CHOICES else fallback) == EXTRA_DELETE
                and EXTRA_DELETE in (plan["allowed"].get(k) or ())]

    @staticmethod
    def _mapped(plan: dict[str, Any], items: dict[str, Any], devmap: dict[str, str]) -> list[str]:
        """(rc2, R11) The pieces the same as the version that name a device replaced: written with the new one."""
        return [k for k in plan["same"] if devmap and items[k].get("cfg") is not None and swap_devices(items[k]["cfg"], devmap) != items[k]["cfg"]]

    @staticmethod
    def _says(items: dict[str, Any], plan: dict[str, Any]) -> list[tuple[str, bool]]:
        """Each automation a version says is on or off: what a whole switch decides, and its dry run."""
        return [(k, it["on"]) for k, it in items.items() if isinstance(it, dict) and (it.get("dom") or domain_of(k)) == "automation" and isinstance(it.get("on"), bool) and k not in plan["ambiguous"]]

    async def would_decide(self, label: str, plan: dict[str, Any]) -> tuple[dict[str, bool], list[dict[str, Any]], list[str]]:
        """(rc11) For a dry run: {entity id as it is now: on} for every automation the version says, and those it
        would make again (nothing is there to look at yet): (rc15) {entity_id: the one it had, name, on, held_by: the
        functions whose pause will hold it}; (rc18) and those not finished that this finishes: it has their own config."""
        version = await self.versions.async_get(label, plan["version"]["id"])
        items = ((version or {}).get("snapshot") or {}).get("items") or {}
        called = self.callings(plan["names"], plan.get("moved"))
        moved, reg = plan.get("moved") or {}, er.async_get(self.hass)
        ons = {moved.get(k) or k: on for k, on in self._says(items, plan) if k not in plan["recreate"]}
        return {eid: on for eid, on in ons.items() if (e := reg.async_get(eid)) is not None and e.disabled_by is None}, [
            {"entity_id": k, "name": called[k], "on": on, "held_by": self.pauses.holders(str(items[k].get("id")), [label])}
            for k, on in self._says(items, plan) if k in plan["recreate"]
        ], [moved.get(k) or k for k, _on in self._says(items, plan) if unfinished.read(items[k].get("cfg")) is None]

    def callings(self, names: dict[str, Any], moved: dict[str, str] | None = None) -> dict[str, str]:
        """(rc15) What to call each piece of a switch: its name, with its entity id where another of them has the same
        one. (rc16) There now or made again, all counted together: each by the entity id it has now, its name as saved
        and as it is now. → {piece, and the entity id it has now: what to call it}"""
        at = {k: (moved or {}).get(k) or k for k in names}
        said = {k: {str(names[k] or k)} | ({self.reader.name_of(e)} if not e.startswith("device:") and self.reader.has(e) else set()) for k, e in at.items()}
        who: dict[str, set[str]] = {}
        for k, ns in said.items():
            for n in ns:
                who.setdefault(n, set()).add(at[k])

        def text(name: str, k: str) -> str:
            return f"{name} ({at[k]})" if any(len(who[n]) > 1 for n in said[k]) else name

        out = {k: text(str(names[k] or k), k) for k in names}
        for k, e in at.items():
            if not e.startswith("device:") and self.reader.has(e):
                out[e] = text(self.reader.name_of(e), k)
        return out

    async def load_risks(self, label: str, plan: dict[str, Any], attended: bool, devmap: dict[str, str] | None = None) -> dict[str, list[Any]]:
        """(rc11; R9-02, R10-01, R10-02) What a whole switch would have Home Assistant load turned on while a pause
        (this function's, or another's that has the automation) holds it off: pause.load_risks, asked with each
        automation where it is now (the plan's `moved`) and the config that would be written."""
        version = await self.versions.async_get(label, plan["version"]["id"])
        items = ((version or {}).get("snapshot") or {}).get("items") or {}
        reg = er.async_get(self.hass)
        moved = plan.get("moved") or {}
        saves: list[dict[str, Any]] = []
        enabled: list[dict[str, Any]] = []
        called = self.callings(plan["names"], moved)
        devmap = {**self.moves(label), **(devmap or {})}
        writes = {*plan["write"], *self._mapped(plan, items, devmap)}
        for k, it in items.items():
            if not isinstance(it, dict) or (it.get("dom") or domain_of(k)) != "automation":
                continue
            live = moved.get(k) or k
            e = reg.async_get(live)
            if k in plan["recreate"] or k in writes:
                # (under the id it is saved under: the live one's, as the switch does)
                key = it.get("id") if k in plan["recreate"] or e is None else e.unique_id
                cfg = swap_devices(it["cfg"], devmap) if it.get("cfg") is not None else None
                saves.append({"key": str(key), "name": called[k], "cfg": await self.reader.filled(cfg), "off": it.get("on") is False})
            if k in plan["reg"] and e is not None and e.disabled_by is not None and isinstance(it.get("reg"), dict) and it["reg"].get("disabled_by") is None:
                # (rc16: with the config it will have, the version's where that is written)
                cfg = saves[-1]["cfg"] if k in writes else await self.reader.filled(await self.reader.config_now("automation", live))
                enabled.append({"entity_id": live, "name": called[k], "cfg": cfg, "off": it.get("on") is False})
        return self.pauses.load_risks(label, attended=attended, saves=saves, enabled=enabled)

    async def reviewed(self, label: str, plan: dict[str, Any]) -> dict[str, Any]:
        """A plan as a person on the board looks it over: (rc16) with what the version has off and Home Assistant has on
        for a moment first (warn.brief: what each is called)."""
        plan["warn"]["brief"] = (await self.load_risks(label, plan, True))["brief"]
        return self.public(plan)

    async def preflight(self, label: str, plan: dict[str, Any], *, extra: str | None = None, choices: dict[str, str] | None = None, by: str = "", attended: bool = True, devmap: dict[str, str] | None = None) -> Refused | None:
        """(rc3, C05, C08) What would refuse a whole switch made from this plan, read only: whether anything may be written, room for the
        automatic save before it, and room to keep a copy of each piece it would delete, by the copies' sizes (each
        built as it would be, nothing deleted). The dry run asks it; the switch asks it again just before writing."""
        try:
            self.gw.ready()
        except Refused as err:
            return err
        if risky := (await self.load_risks(label, plan, attended, devmap))["risks"]:
            names = ", ".join(dict.fromkeys(r["name"] for r in risky))
            by_fn = ", ".join(dict.fromkeys(self.reader.name_of_label(f) for r in risky for f in r["held_by"]))
            return Refused("held_load", f"{names} would come on as Home Assistant loads it while {by_fn} is paused, so nothing was changed: resume {by_fn} first")
        vid = plan["version"]["id"]
        if plan["saved_as"] is None and not (plan["is_active"] and plan["recovers"]) and not self.versions.auto_room(label, keep={vid}):
            return Refused("too_many", "What's there now can't be saved first: this function keeps 50 automatic saves and none can make room. Delete one, then try again")
        sizes = []
        for k in self._deletes(plan, extra, choices):
            try:
                _, _, record = await self._piece_copy(k, self.reader.ent(k) or {}, label, "version", by)
            except Refused:
                continue
            sizes.append(self.kept.size_of(record))
        if sizes and not self.kept.fits(sizes):
            return Refused("kept_full", "No room to keep a copy of what would be deleted, so nothing was changed: throw some kept copies away first")
        return None

    def _as_wanted(self, snap: dict[str, Any]) -> dict[str, Any]:
        """(rc11) The function read as a version, each automation on or off as it is wanted but for a pause. For the
        way back from a switch (the automatic save, and whether a saved version stands for what's there): made while
        paused, Go back would else bring back the pause's "off" as if someone had chosen it. A version a person
        saves keeps what is on at that moment (decision 384)."""
        items = {k: ({**it, "on": w} if isinstance(it, dict) and "on" in it and (w := self.pauses.wanted(k)) is not None else it) for k, it in (snap.get("items") or {}).items()}
        return {**snap, "items": items}

    @staticmethod
    def _recovers(now: dict[str, Any], saved: dict[str, Any] | None) -> bool:
        """(rc2, R04, R05) Can a saved version stand for what's there now, as the way back from a switch? Its
        fingerprint leaves out which automations are on (so turning one off is not "changed since"), and a switch
        sets those and the saved checks too: so only when each automation is on or off as it has it, and its checks
        are the same. A version from before (fmt 1) keeps neither, so it can't say."""
        if not saved or (saved.get("fmt") or 1) < 2:
            return False
        kept = saved.get("items") or {}
        for k, it in (now.get("items") or {}).items():
            if isinstance(it, dict) and "on" in it and (kept.get(k) or {}).get("on") != it["on"]:
                return False
        return same(now.get("checks") or [], saved.get("checks") or [])

    async def _deletable(self, key: str, by_id: dict[str, dict[str, Any]]) -> bool:
        """Can this piece be deleted here and come back whole from its copy? One set up in YAML or through a form
        can't: it is parked instead."""
        dom, e = domain_of(key), by_id.get(key) or {}
        if dom in ("automation", "script"):
            cfg = self.reader.live_config(dom, key) or {}
            cid = cfg.get("id") if dom == "automation" else (e.get("unique_id") or key[7:])
            return cid is not None and (await self.reader.stored(dom, str(cid))) is not None
        if dom == "scene":
            return bool(e.get("platform") == "homeassistant" and e.get("unique_id") and (await self.reader.stored("scene", str(e["unique_id"]))) is not None)
        if dom in HELPER_COLLECTIONS:
            return e.get("platform") == dom and e.get("unique_id") is not None and self.reader.helper(dom, e["unique_id"]) is not None
        return False

    @staticmethod
    def public(plan: dict[str, Any]) -> dict[str, Any]:
        """A plan as it is handed out (what it was made on stays here)."""
        return {k: v for k, v in plan.items() if not k.startswith("_")}
