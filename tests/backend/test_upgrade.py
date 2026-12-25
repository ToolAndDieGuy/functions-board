"""Upgrading (0.37.1): the integration started on the files an older version wrote (tests/backend/fixtures).
Everything kept is read as it was; saved again by this version, it is still whole after a restart."""

from __future__ import annotations

import json
from pathlib import Path

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import async_fire_time_changed

from custom_components.functions_board import snapshots as snapmod, version_check, versions as vmod
from custom_components.functions_board.checks import Checks

OLD = json.loads((Path(__file__).parent / "fixtures" / "storage_0_36.json").read_text())
VA, VB = "a" * 32, "b" * 32


async def test_the_files_0_36_wrote_are_read_and_stay_whole(hass: HomeAssistant, hass_ws_client, hass_storage, freezer) -> None:
    hass_storage.update(json.loads(json.dumps(OLD)))
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    ws = await hass_ws_client(hass)

    async def call(**m):
        await ws.send_json_auto_id(m)
        res = await ws.receive_json()
        assert res["success"], res
        return res["result"]

    # read as it was
    got = await call(type="functions_board/get")
    assert got["data"]["functions"] == ["garage", "porch"] and got["revs"] == {"garage": 7, "porch": 1} and got["fn_rev"] == 0
    assert got["data"]["layouts"]["garage"]["nodes"] == {"automation.garage_left_open": {"x": 40, "y": 60}}
    checks = await call(type="functions_board/checks", label="garage")
    assert [c["name"] for c in checks["checks"]] == ["Left open tells me"] and checks["rev"] == 0
    listed = await call(type="functions_board/versions", label="garage")
    assert [v["name"] for v in listed["versions"]] == ["Winter", "Before restoring"] and listed["active"] == {"id": VA, "print": "pA"}
    assert all("p" not in v for v in listed["versions"])
    winter = await call(type="functions_board/version_get", label="garage", version_id=VA)
    assert winter["print"] == "pA" and winter["snapshot"]["items"]["automation.garage_left_open"]["cfg"]["triggers"][0]["for"] == {"seconds": 600}
    snaps = await call(type="functions_board/snapshots")
    assert [s["id"] for s in snaps["snapshots"]] == ["aaaaaaaaaaa1", "aaaaaaaaaaa2"]
    named = await call(type="functions_board/snapshot_get", snapshot_id="aaaaaaaaaaa2")
    assert named["items"]["automation:automation.garage_left_open"]["cfg"]["alias"] == "Garage left open (holidays)"

    # saved again by this version
    assert await call(type="functions_board/set_functions", functions=["garage"], rev=0) == {"rev": 1}
    assert await call(type="functions_board/set_layout", label="garage", layout={"nodes": {}}, rev=7) == {"rev": 8}
    assert await call(type="functions_board/set_checks", label="garage", checks=checks["checks"] + [{**checks["checks"][0], "id": "k2", "name": "Another"}], rev=0) == {"rev": 1}
    new = json.loads(json.dumps(winter["snapshot"]))
    new["items"]["automation.garage_left_open"]["cfg"]["alias"] = "Garage left open, saved over"
    new["items"]["automation.garage_left_open"]["on"] = True
    await call(type="functions_board/version_overwrite", label="garage", version_id=VA, snapshot=new, print="pA2")
    await call(type="functions_board/snapshot_delete", snapshot_id="aaaaaaaaaaa1")
    freezer.tick(5)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()

    # ... and after a restart
    board = hass_storage["functions_board"]["data"]
    assert board["functions"] == ["garage"] and board["fn_rev"] == 1 and board["revs"] == {"garage": 8, "porch": 1}
    again = Checks(hass)
    await again.async_load()
    assert [c["name"] for c in again.get("garage")] == ["Left open tells me", "Another"] and again.rev("garage") == 1
    vs = vmod.Versions(hass)
    await vs.async_load()
    over, before = await vs.async_get("garage", VA), await vs.async_get("garage", VB)
    assert (over["name"], over["print"], over["snapshot"]["items"]["automation.garage_left_open"]["cfg"]["alias"]) == ("Winter", "pA2", "Garage left open, saved over")
    assert before["print"] == "pB" and before["snapshot"]["items"]["automation.garage_left_open"]["cfg"]["triggers"][0]["for"] == {"seconds": 300}, "the one from before, untouched, still under its id"
    assert vs.active["garage"] == {"id": VA, "print": "pA2"}
    sn = snapmod.Snapshots(hass)
    assert [s["id"] for s in await sn.metas()] == ["aaaaaaaaaaa2"]
    got = await sn.get("aaaaaaaaaaa2")
    assert set(got["items"]) == {"automation:automation.garage_left_open", "label:garage"}
    _, blobs = await sn._load()
    assert set(blobs["items"]) == {"h2", "h3"}, "the deleted one's own item is gone, the shared one stays"


OLD37 = json.loads((Path(__file__).parent / "fixtures" / "storage_0_37.json").read_text())


async def test_what_0_37_kept_is_made_active_and_put_back_by_the_engine(hass: HomeAssistant, tmp_path, hass_storage, monkeypatch) -> None:
    """(0.38.0rc4) The engine on what the release before kept: its version (format 1) is given identities and made
    active, its snapshot put back, and what its Pause turned off is turned on again."""
    from custom_components.functions_board import putback as pbmod, version_check  # noqa: PLC0415
    from fb_home import auto_cfg, edit_auto, make_home  # noqa: PLC0415

    monkeypatch.setattr(version_check, "SETTLE_SECONDS", 0.01)
    hass_storage.update(json.loads(json.dumps(OLD37)))
    h = await make_home(hass, tmp_path)
    a, b = "automation.porch_on", "automation.porch_off"
    # as that release left the home: one automation off, in the layout's Pause list with nothing saying who it is
    h.board.data = {**h.board.data, "layouts": {h.label: {**h.board.data["layouts"][h.label], "paused": [b]}}}
    await h.gw.action("automation", "turn_off", {"entity_id": b})
    # (rc11) read at the next start: a person's hold, and what it turned off is wanted on
    assert h.board.pause.carry_over(h.board.data["layouts"]) and h.switch.holds(h.label) == ["@person"]
    await hass.async_block_till_done()
    [old] = h.versions.list(h.label)
    assert old["name"] == "As 0.37.2 saved it" and h.versions.active[h.label]["id"] == old["id"]
    [snap_meta] = [m for m in await h.board.snapshots.metas() if m["reason"] == "named"]
    assert snap_meta["name"] == "Before the holidays" and snap_meta["kinds"]["automation"] == 2

    # who each piece is was added once, when the integration started on a Home Assistant already running (otherwise
    # when it has started); the version is otherwise as it was kept
    assert await h.switch.stamp() == 0
    kept = (await h.versions.async_get(h.label, old["id"]))["snapshot"]
    assert kept["fmt"] == 1 and kept["idents"]["light.porch"] == {"platform": "demo", "id": "porch"} and kept["idents"][a] == {"platform": "automation", "id": "a1"}
    assert h.versions.list(h.label)[0]["print"] == "p037" and "scene.evening" not in kept["items"]

    # Resume turns on what that release's Pause turned off
    await h.switch.resume(h.label)
    await hass.async_block_till_done()
    assert hass.states.get(b).state == "on" and not h.switch.holds(h.label)

    # changed since; the old version made active: configs as it has them, on and off too, the scene (which a version
    # kept nothing of then) left alone and in the function
    await edit_auto(h, "a1", mode="queued")
    await h.gw.helper_update("input_number", h.minutes_id, {"name": "Minutes", "min": 0, "max": 90, "step": 1, "mode": "slider"})
    plan = await h.switch.plan(h.label, old["id"])
    res = await h.switch.apply(h.label, old["id"], sig=plan["sig"])
    await hass.async_block_till_done()
    assert res["ok"], res
    assert auto_cfg(hass, a).get("mode") is None and hass.states.get(a).state == "on" and hass.states.get(b).state == "off"
    assert hass.states.get("input_number.minutes").attributes["max"] == 60 and h.label in h.reg.async_get("scene.evening").labels
    assert h.versions.active[h.label]["id"] == old["id"]

    # ... and the old snapshot put back over a later edit
    await edit_auto(h, "a2", mode="restart")
    h.reg.async_update_entity("light.porch", labels=set())
    pb = h.board.putback
    steps = pbmod.public(await pb.plan(snap_meta["id"]))
    keys = {s["key"] for s in steps if s["tick"]}
    assert f"automation:{b}" in keys and "entity:light.porch" in keys, keys
    done = await pb.apply(snap_meta["id"], {s["key"]: s["sig"] for s in steps if s["tick"]})
    await hass.async_block_till_done()
    assert not [r for r in done["rows"] if r["state"] not in ("done", "same")], done["rows"]
    assert auto_cfg(hass, b).get("mode") is None and h.label in h.reg.async_get("light.porch").labels

