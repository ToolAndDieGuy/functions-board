"""Saved versions on the disk (0.37.1): a version is its row in the list and its snapshot, in two files. Whenever a
save stops (a write that fails, at either file), what a fresh start reads is a whole version: the one from before, or
the new one, never one's name and fingerprint over the other's contents. Each test stops a save at one place and
reads the files again with a manager of its own, as a restart would."""

from __future__ import annotations

import asyncio

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.setup import async_setup_component
from homeassistant.util.file import WriteError
import pytest

from custom_components.functions_board import versions as vmod

LIST = "functions_board.versions"


def _snap(alias: str) -> dict:
    return {"members": ["automation.a"], "items": {"automation.a": {"dom": "automation", "id": "1", "cfg": {"alias": alias}, "on": True}}}


def _alias(version: dict | None) -> str | None:
    return version and version["snapshot"]["items"]["automation.a"]["cfg"]["alias"]


@pytest.fixture
def stop_at(monkeypatch):
    """stop_at("list") / stop_at("snapshots") makes writes of that file fail, as a full disk does; stop_at(None)
    lets them through again. `seen` is every file written, in order."""
    real, real_remove, state, seen = Store._async_write_data, Store.async_remove, {"at": None, "after": 0}, []

    async def write(self, data):
        # (a real disk takes a moment: the test's storage answers at once, and what only shows when two saves cross
        # would never show)
        await asyncio.sleep(0)
        which = "list" if self.key == LIST else "snapshots" if self.key.startswith(LIST + ".") else None
        if which and which in str(state["at"]).split("+"):
            # (after: that many writes of those files go through first)
            if state["after"] > 0:
                state["after"] -= 1
            else:
                raise WriteError("No space left on device")
        seen.append(which or self.key)
        return await real(self, data)

    async def remove(self):
        # (and removing a file can take longer than writing one: left to a task of its own, it lands after a write
        # that was asked for later)
        for _ in range(3):
            await asyncio.sleep(0)
        return await real_remove(self)

    monkeypatch.setattr(Store, "_async_write_data", write)
    monkeypatch.setattr(Store, "async_remove", remove)

    def set_(at, after=0):
        state["at"], state["after"] = at, after

    set_.seen = seen
    return set_


async def _fresh(hass: HomeAssistant) -> vmod.Versions:
    """What a restart would read."""
    v = vmod.Versions(hass)
    await v.async_load()
    return v


async def test_a_version_is_on_the_disk_when_it_is_said_to_be_kept(hass: HomeAssistant, hass_storage, stop_at) -> None:
    """(N25) Not a second later: both files are written before `add` answers, the snapshot before the list."""
    vs = vmod.Versions(hass)
    a, problem = await vs.add("f", "one", "", "u", _snap("A"), print_="pA")
    assert problem is None and stop_at.seen == ["snapshots", "list"], stop_at.seen
    row = hass_storage[LIST]["data"]["functions"]["f"][0]
    # (0.37.1, a third review: 05) a new version's snapshot is under its own id, where 0.37.0 looks for it
    assert row["id"] == a["id"] and row["print"] == "pA" and "p" not in row
    assert "p" not in a, "where a snapshot is kept is the store's own business"
    got = await (await _fresh(hass)).async_get("f", a["id"])
    assert got["print"] == "pA" and _alias(got) == "A" and "p" not in got


@pytest.mark.parametrize("at", ["snapshots", "list"])
async def test_saving_over_a_version_that_stops_leaves_the_old_one_whole(hass: HomeAssistant, hass_storage, stop_at, at) -> None:
    """(N25) Stopped before the snapshot is written, or between it and the list: the version is still the old one,
    name, fingerprint and contents together, here and after a restart. Before 0.37.1 the new snapshot took the old
    one's place under the version's id, so a list that wasn't written named A over B's contents."""
    vs = vmod.Versions(hass)
    a, _ = await vs.add("f", "one", "", "u", _snap("A"), print_="pA")
    stop_at(at)
    b, problem = await vs.overwrite("f", a["id"], "u", _snap("B"), "pB")
    assert b is None and problem == "write_failed"
    here = await vs.async_get("f", a["id"])
    assert (here["print"], _alias(here)) == ("pA", "A"), "nothing changed here either: no later write can publish it"
    stop_at(None)
    again = await _fresh(hass)
    got = await again.async_get("f", a["id"])
    assert (got["print"], _alias(got)) == ("pA", "A"), got
    # what the stopped save left (B's snapshot, with no row) is let go as the file is read, and A's is all there is
    assert len(again._blobs["f"]) == 1
    # ... and a save that then goes through is the new one whole
    b, problem = await again.overwrite("f", a["id"], "u", _snap("B"), "pB")
    assert problem is None
    got = await (await _fresh(hass)).async_get("f", a["id"])
    assert (got["print"], _alias(got), got["name"]) == ("pB", "B", "one")


async def test_saved_over_it_is_the_new_one_and_the_old_snapshot_goes(hass: HomeAssistant, hass_storage, stop_at) -> None:
    """After the list is written the version is the new one; the old snapshot is room given back, never read."""
    vs = vmod.Versions(hass)
    a, _ = await vs.add("f", "one", "", "u", _snap("A"), print_="pA")
    b, problem = await vs.overwrite("f", a["id"], "u", _snap("B"), "pB")
    assert problem is None and b["id"] == a["id"] and _alias(b) == "B"
    # (0.37.1, a third review: 05) settled: under the version's id again, the list with no key of its own
    assert "p" not in hass_storage[LIST]["data"]["functions"]["f"][0] and list(vs._blobs["f"]) == [a["id"]]
    got = await (await _fresh(hass)).async_get("f", a["id"])
    assert (got["print"], _alias(got)) == ("pB", "B")


async def test_a_new_version_that_stops_takes_nothing_with_it(hass: HomeAssistant, hass_storage, stop_at, monkeypatch) -> None:
    """Full, an automatic version makes room by pushing the oldest automatic one out. If its own save stops, the
    one it would have pushed out is still there, with its snapshot, and so is which version is the active one."""
    monkeypatch.setattr(vmod, "MAX_AUTO_VERSIONS", 1)
    vs = vmod.Versions(hass)
    old, _ = await vs.add("f", "Before restoring", "", "u", _snap("old"), auto=True, print_="p0")
    await vs.set_active("f", old["id"], "p0")
    await vs.add("f", "kept", "", "u", _snap("kept"), print_="p1")
    for at in ("snapshots", "list"):
        stop_at(at)
        v, problem = await vs.add("f", "Before restoring", "", "u", _snap("new"), auto=True, print_="p2")
        assert v is None and problem == "write_failed"
        assert [x["name"] for x in vs.list("f")] == ["Before restoring", "kept"] and vs.active["f"]["id"] == old["id"]
        stop_at(None)
        again = await _fresh(hass)
        assert _alias(await again.async_get("f", old["id"])) == "old" and again.active["f"] == {"id": old["id"], "print": "p0"}
    v, problem = await vs.add("f", "Before restoring", "", "u", _snap("new"), auto=True, print_="p2")
    assert problem is None
    again = await _fresh(hass)
    assert [x["name"] for x in again.list("f")] == ["kept", "Before restoring"] and "f" not in again.active
    assert await again.async_get("f", old["id"]) is None and _alias(await again.async_get("f", v["id"])) == "new"


async def test_deleting_stops_with_nothing_gone_and_the_last_one_makes_way_for_a_new(hass: HomeAssistant, hass_storage, stop_at) -> None:
    """A delete writes the list first: stopped, the version is still there with its snapshot. Deleting a function's
    last version removes its file under the lock, so a version saved right after isn't taken with it."""
    vs = vmod.Versions(hass)
    a, _ = await vs.add("f", "one", "", "u", _snap("A"), print_="pA")
    stop_at("list")
    assert await vs.remove("f", a["id"]) is None
    stop_at(None)
    assert _alias(await (await _fresh(hass)).async_get("f", a["id"])) == "A"
    gone, (b, problem) = await asyncio.gather(vs.remove("f", a["id"]), vs.add("f", "two", "", "u", _snap("B"), print_="pB"))
    assert gone is True and problem is None
    again = await _fresh(hass)
    assert [x["name"] for x in again.list("f")] == ["two"] and _alias(await again.async_get("f", b["id"])) == "B"
    assert await vs.remove("f", "0" * 32) is False and await vs.remove("nobody") is False


async def test_saves_at_once_all_land(hass: HomeAssistant, hass_storage, stop_at) -> None:
    """One lock for the list: versions saved at once, of one function and of others, are all kept, each with its own
    snapshot (the list is one file for every function)."""
    vs = vmod.Versions(hass)
    made = await asyncio.gather(*[vs.add("f" if i % 2 else "g", f"v{i}", "", "u", _snap(f"S{i}"), print_=f"p{i}") for i in range(6)])
    assert all(problem is None for _, problem in made)
    again = await _fresh(hass)
    assert sorted(x["name"] for lab in ("f", "g") for x in again.list(lab)) == [f"v{i}" for i in range(6)]
    for i, (v, _) in enumerate(made):
        assert _alias(await again.async_get("f" if i % 2 else "g", v["id"])) == f"S{i}"
    # a rename or a note of the active one made while a save is in hand isn't lost to it
    v0 = made[1][0]
    over, named, noted = await asyncio.gather(vs.overwrite("f", v0["id"], "u", _snap("B"), "pB"), vs.edit("f", v0["id"], "Renamed", None), vs.set_active("f", v0["id"], "pB"))
    assert over[1] is None and named["name"] == "Renamed" and noted is True
    await asyncio.sleep(0)
    got = vs.get("f", v0["id"])
    assert (got["name"], got["print"], _alias(got)) == ("Renamed", "pB", "B") and vs.active["f"]["id"] == v0["id"]


async def test_versions_from_before_are_read_and_saved_over(hass: HomeAssistant, hass_storage, stop_at) -> None:
    """A version kept before 0.37.1 has no key of its own: its snapshot is under its id. It reads as ever, and
    saved over it gets a key (stopped, it is still the old one)."""
    vid = "a" * 32
    hass_storage[LIST] = {"version": 1, "minor_version": 1, "key": LIST, "data": {
        "functions": {"f": [{"id": vid, "name": "old", "desc": "", "at": 1, "by": "u", "size": 10, "auto": False, "print": "pA"}]}, "active": {"f": {"id": vid, "print": "pA"}}}}
    blob = f"{LIST}.{vmod._blob_key('f')}"
    hass_storage[blob] = {"version": 1, "minor_version": 1, "key": blob, "data": {"snapshots": {vid: _snap("A"), "stray": _snap("nobody's")}}}
    vs = await _fresh(hass)
    got = await vs.async_get("f", vid)
    assert (got["print"], _alias(got)) == ("pA", "A") and vs.active["f"]["id"] == vid
    assert list(vs._blobs["f"]) == [vid], "a snapshot no version names is let go"
    stop_at("list")
    assert (await vs.overwrite("f", vid, "u", _snap("B"), "pB"))[1] == "write_failed"
    stop_at(None)
    assert _alias(await (await _fresh(hass)).async_get("f", vid)) == "A"
    assert (await vs.overwrite("f", vid, "u", _snap("B"), "pB"))[1] is None
    got = await (await _fresh(hass)).async_get("f", vid)
    assert (got["print"], _alias(got)) == ("pB", "B")


async def test_what_a_version_may_hold(hass: HomeAssistant, hass_ws_client) -> None:
    """(N26) A version is checked as it comes in: each field of an item is what the board writes there, or absent (a
    version from before says nothing of which automations were on). A refused save over a version leaves it as it
    was."""
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)

    async def call(msg):
        await ws.send_json_auto_id(msg)
        return await ws.receive_json()

    item = {"dom": "automation", "id": "1", "cfg": {"alias": "A"}}
    good = await call({"type": "functions_board/version_save", "label": "f", "name": "from before", "snapshot": {"members": ["automation.a"], "items": {"automation.a": item}}, "print": "pA"})
    assert good["success"], good
    vid = good["result"]["id"]
    # (0.37.1, a review) an item with neither a config nor the YAML mark is refused too
    for bad in ({**item, "on": "false"}, {**item, "cfg": "alias: A"}, {**item, "id": 7}, {**item, "yaml": "yes"}, {"dom": "automation", "id": "1"}, {"dom": "automation", "id": "1", "cfg": None, "yaml": False}):
        res = await call({"type": "functions_board/version_save", "label": "f", "name": "n", "snapshot": {"items": {"automation.a": bad}}})
        assert not res["success"] and res["error"]["code"] == "invalid_format", (bad, res)
        res = await call({"type": "functions_board/version_overwrite", "label": "f", "version_id": vid, "snapshot": {"items": {"automation.a": bad}}, "print": "pX"})
        assert not res["success"] and res["error"]["code"] == "invalid_format", (bad, res)
    res = await call({"type": "functions_board/version_save", "label": "f", "name": "n", "snapshot": {"members": "automation.a", "items": {}}})
    assert not res["success"] and res["error"]["code"] == "invalid_format"
    got = (await call({"type": "functions_board/version_get", "label": "f", "version_id": vid}))["result"]
    assert got["print"] == "pA" and got["snapshot"]["items"]["automation.a"] == item
    ok = await call({"type": "functions_board/version_save", "label": "f", "name": "now", "snapshot": {"items": {"automation.a": {**item, "on": False, "yaml": False}, "input_boolean.x": {"dom": "input_boolean", "id": None, "yaml": True}}}})
    assert ok["success"], ok


async def test_a_version_that_cant_be_written_is_said_so(hass: HomeAssistant, hass_ws_client, stop_at) -> None:
    """Over the websocket: a save, a save over and a delete that can't be written answer `write_failed`."""
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)

    async def call(msg):
        await ws.send_json_auto_id(msg)
        return await ws.receive_json()

    a = (await call({"type": "functions_board/version_save", "label": "f", "name": "one", "snapshot": _snap("A"), "print": "pA"}))["result"]
    stop_at("list")
    for msg in (
        {"type": "functions_board/version_save", "label": "f", "name": "two", "snapshot": _snap("B"), "print": "pB"},
        {"type": "functions_board/version_overwrite", "label": "f", "version_id": a["id"], "snapshot": _snap("B"), "print": "pB"},
        {"type": "functions_board/version_delete", "label": "f", "version_id": a["id"]},
    ):
        res = await call(msg)
        assert not res["success"] and res["error"]["code"] == "write_failed" and "disk" in res["error"]["message"], res
    stop_at(None)
    listed = (await call({"type": "functions_board/versions", "label": "f"}))["result"]
    assert [v["name"] for v in listed["versions"]] == ["one"] and listed["active"] == {"id": a["id"], "print": "pA"}
    got = (await call({"type": "functions_board/version_get", "label": "f", "version_id": a["id"]}))["result"]
    assert got["print"] == "pA" and _alias(got) == "A"


async def test_every_label_with_a_saved_version(hass, hass_ws_client) -> None:
    """0.37.1, a third review: 15. With no label, every label with a saved version, so "only in this version" looks
    through all of them, not only the functions the board lists."""
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)

    async def call(msg):
        await ws.send_json_auto_id(msg)
        return await ws.receive_json()

    for label in ("b", "a"):
        assert (await call({"type": "functions_board/version_save", "label": label, "name": "one", "snapshot": _snap("A"), "print": "pA"}))["success"]
    got = (await call({"type": "functions_board/versions"}))["result"]
    assert got == {"labels": ["a", "b"]}, got
    # one with none left isn't listed
    await call({"type": "functions_board/version_delete", "label": "b"})
    assert (await call({"type": "functions_board/versions"}))["result"] == {"labels": ["a"]}


async def _as_0370(hass: HomeAssistant, hass_storage, rename: str | None = None) -> None:
    """What 0.37.0 makes of the list: it reads each row's fields and nothing else (no key of its own), and a rename
    writes the list back so."""
    rows = hass_storage[LIST]["data"]["functions"]
    hass_storage[LIST]["data"]["functions"] = {lab: [{k: v.get(k) for k in vmod.META} | ({"name": rename} if rename else {}) for v in vs] for lab, vs in rows.items()}


async def test_a_version_0370_rewrote_still_opens(hass: HomeAssistant, hass_storage, stop_at) -> None:
    """(0.37.1, a third review: 05) Saved here, read and renamed by 0.37.0 (which keeps no key of its own for a
    snapshot), then read here again and tidied: every version still opens with its own snapshot. A new version and one
    saved over are both under their id. Stopped between the steps of settling a save over, it is still whole."""
    vs = vmod.Versions(hass)
    a, _ = await vs.add("f", "one", "", "u", _snap("A"), print_="pA")
    b, _ = await vs.add("f", "two", "", "u", _snap("B"), print_="pB")
    assert (await vs.overwrite("f", b["id"], "u", _snap("B2"), "pB2"))[1] is None
    await _as_0370(hass, hass_storage, rename="renamed in 0.37.0")
    again = await _fresh(hass)
    for v, alias in ((a, "A"), (b, "B2")):
        got = await again.async_get("f", v["id"])
        assert got is not None and _alias(got) == alias and got["name"] == "renamed in 0.37.0", (v["id"], got)
    # (what is left in the function's file is each version's snapshot under its id; the save over's own key let go)
    assert set(again._blobs["f"]) == {a["id"], b["id"]}
    # a save over stopped after its list was written, before it was settled: whole, and settled at the next start
    stop_at(None)
    real = vs._settle

    async def stopped(label, vid):
        return True

    vs._settle = stopped
    assert (await vs.overwrite("f", a["id"], "u", _snap("A2"), "pA2"))[1] is None
    vs._settle = real
    row = next(x for x in hass_storage[LIST]["data"]["functions"]["f"] if x["id"] == a["id"])
    assert row.get("p") and row["p"] != a["id"]
    got = await (await _fresh(hass)).async_get("f", a["id"])
    assert _alias(got) == "A2" and "p" not in next(x for x in hass_storage[LIST]["data"]["functions"]["f"] if x["id"] == a["id"])
    await _as_0370(hass, hass_storage)
    assert _alias(await (await _fresh(hass)).async_get("f", a["id"])) == "A2"


def _on_disk(hass_storage, label: str, vid: str) -> tuple[str | None, str | None]:
    """What 0.37.0 reads of a version: its row's fingerprint, and the snapshot under its id."""
    row = next((x for x in hass_storage[LIST]["data"]["functions"].get(label, []) if x["id"] == vid), None)
    blobs = next((v["data"]["snapshots"] for k, v in hass_storage.items() if k.startswith(LIST + ".")), {})
    snap = blobs.get(vid)
    return row and row["print"], snap and snap["items"]["automation.a"]["cfg"]["alias"]


async def test_saving_over_whose_copy_under_its_id_fails_is_not_saved(hass: HomeAssistant, hass_storage, stop_at) -> None:
    """(0.37.1, a fourth review: 05) The list and the new snapshot written, then the copy under the version's id
    refused: the save is said not to be made, and the list is put back, so what any version of the integration reads
    is the version as it was (0.37.0 read the new fingerprint over the earlier snapshot, and after a rename there it
    kept the earlier snapshot for good)."""
    vs = vmod.Versions(hass)
    a, _ = await vs.add("f", "one", "", "u", _snap("A"), print_="pA")
    # the first write of the function's file (the new snapshot beside the old) goes through; the copy is refused
    stop_at("snapshots", after=1)
    b, problem = await vs.overwrite("f", a["id"], "u", _snap("B"), "pB")
    stop_at(None)
    assert b is None and problem == "write_failed", (b, problem)
    assert _on_disk(hass_storage, "f", a["id"]) == ("pA", "A"), "as 0.37.0 reads it: the version as it was, whole"
    here = await vs.async_get("f", a["id"])
    assert (here["print"], _alias(here)) == ("pA", "A")
    got = await (await _fresh(hass)).async_get("f", a["id"])
    assert (got["print"], _alias(got)) == ("pA", "A")


async def test_saving_over_whose_copy_and_undoing_both_fail_is_pending_and_kept(hass: HomeAssistant, hass_storage, stop_at) -> None:
    """(0.37.1, a fourth review: 05) The copy refused and the list refused too: the new version stands, said as
    pending; read and renamed by 0.37.0 (which keeps no key of its own), then read here again, the version opens with
    the snapshot its fingerprint describes (the newer one was let go as unused, and the older one kept)."""
    vs = vmod.Versions(hass)
    a, _ = await vs.add("f", "one", "", "u", _snap("A"), print_="pA")
    stop_at("snapshots+list", after=2)
    b, problem = await vs.overwrite("f", a["id"], "u", _snap("B"), "pB")
    stop_at(None)
    assert problem is None and b.get("pending") is True and _alias(b) == "B", (b, problem)
    await _as_0370(hass, hass_storage, rename="renamed in 0.37.0")
    again = await _fresh(hass)
    got = await again.async_get("f", a["id"])
    assert (got["print"], _alias(got), got["name"]) == ("pB", "B", "renamed in 0.37.0"), got
    # once only, and put under its id: read again, it is the same, and its own key is gone
    again2 = await _fresh(hass)
    got = await again2.async_get("f", a["id"])
    assert _alias(got) == "B" and set(again2._blobs["f"]) == {a["id"]}, again2._blobs["f"].keys()
    # a key a later save over (0.37.0's) left behind is not taken for the version's: that save's time is the row's
    vs3 = await _fresh(hass)
    stop_at("snapshots+list", after=2)
    c, problem = await vs3.overwrite("f", a["id"], "u", _snap("C"), "pC")
    stop_at(None)
    assert c.get("pending") is True
    rows = hass_storage[LIST]["data"]["functions"]["f"]
    hass_storage[LIST]["data"]["functions"]["f"] = [{k: x.get(k) for k in vmod.META} | ({"print": "pD", "at": x["at"] + 5} if x["id"] == a["id"] else {}) for x in rows]
    blobs = next(k for k in hass_storage if k.startswith(LIST + "."))
    hass_storage[blobs]["data"]["snapshots"][a["id"]] = _snap("D")
    got = await (await _fresh(hass)).async_get("f", a["id"])
    assert (got["print"], _alias(got)) == ("pD", "D"), got


async def test_both_kinds_of_row_are_kept(hass: HomeAssistant, hass_storage) -> None:
    """(0.37.1, a third review: 30) A list with a row whose snapshot is in the function's file and one with its
    snapshot inside the list (as before 0.16): both open, twice over (moving it in was writing the file with the moved
    one alone)."""
    vs = vmod.Versions(hass)
    a, _ = await vs.add("f", "current", "", "u", _snap("A"), print_="pA")
    old = {"id": "b" * 32, "name": "legacy", "desc": "", "at": 1, "by": "u", "size": 10, "auto": False, "print": "pL", "snapshot": _snap("L")}
    hass_storage[LIST]["data"]["functions"]["f"].append(old)
    for _ in range(2):
        again = await _fresh(hass)
        assert _alias(await again.async_get("f", a["id"])) == "A" and _alias(await again.async_get("f", old["id"])) == "L"


async def test_a_list_or_snapshot_of_the_wrong_shape(hass: HomeAssistant, hass_storage, hass_ws_client) -> None:
    """(0.37.1, a third review: 31) The list's functions that aren't a mapping, a size that isn't a number: read as
    nothing and none, the integration starts and the good rows stay. A snapshot's members are checked whether or not
    it has items."""
    hass_storage[LIST] = {"version": 1, "minor_version": 1, "key": LIST, "data": {"functions": ["f"], "active": {}}}
    vs = await _fresh(hass)
    assert vs.by_label == {}
    hass_storage[LIST] = {"version": 1, "minor_version": 1, "key": LIST, "data": {"functions": {"f": [{"id": "c" * 32, "name": "n", "size": "big"}]}, "active": {}}}
    vs = await _fresh(hass)
    assert vs.list("f")[0]["size"] == 0 and vs.counts()["bytes"] == 0
    for snap in ({"members": "garage"}, {"members": "garage", "items": None}, {"members": [1], "items": {}}):
        assert vmod.snapshot_problem(snap), snap
    assert vmod.snapshot_problem({"members": ["automation.a"]}) is None


async def test_saving_over_is_at_the_version_seen_and_one_change(hass: HomeAssistant, hass_ws_client, hass_storage) -> None:
    """(0.37.1, a third review: 23, 24) Two people open one version; the second saves over it; the first's older save
    over is refused, and the second's stays (it was written over it). A save over writes its description and "the
    function is made from this" with it, all on the disk when it answers; a rename is on the disk when it answers."""
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)

    async def call(msg):
        await ws.send_json_auto_id(msg)
        return await ws.receive_json()

    v = (await call({"type": "functions_board/version_save", "label": "f", "name": "V", "snapshot": _snap("A"), "print": "pA"}))["result"]
    seen = v["at"]
    b = await call({"type": "functions_board/version_overwrite", "label": "f", "version_id": v["id"], "snapshot": _snap("B"), "print": "pB", "expect_at": seen, "desc": "by B"})
    assert b["success"], b
    a = await call({"type": "functions_board/version_overwrite", "label": "f", "version_id": v["id"], "snapshot": _snap("A2"), "print": "pA2", "expect_at": seen, "desc": "by A"})
    assert not a["success"] and a["error"]["code"] == "stale", a
    row = hass_storage[LIST]["data"]["functions"]["f"][0]
    assert (row["print"], row["desc"]) == ("pB", "by B") and hass_storage[LIST]["data"]["active"]["f"] == {"id": v["id"], "print": "pB"}
    got = (await call({"type": "functions_board/version_get", "label": "f", "version_id": v["id"]}))["result"]
    assert _alias(got) == "B"
    assert (await call({"type": "functions_board/version_edit", "label": "f", "version_id": v["id"], "name": "Renamed"}))["success"]
    assert hass_storage[LIST]["data"]["functions"]["f"][0]["name"] == "Renamed", "on the disk when it answers"
