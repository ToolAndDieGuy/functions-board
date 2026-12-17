"""Upgrading (0.37.1): the integration started on the files an older version wrote (tests/backend/fixtures).
Everything kept is read as it was; saved again by this version, it is still whole after a restart."""

from __future__ import annotations

import json
from pathlib import Path

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import async_fire_time_changed

from custom_components.functions_board import snapshots as snapmod, versions as vmod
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
