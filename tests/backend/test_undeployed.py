"""0.39.2: what is edited on the board and not deployed yet (undeployed.py), kept for every device until it is deployed or discarded."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component

from custom_components.functions_board import DATA_KEY
from custom_components.functions_board.undeployed import MAX_ITEMS, Undeployed, sound


def _row(n: int = 1, **more: Any) -> dict[str, Any]:
    return {"kind": "logic", "dom": "automation", "id": "a", "name": "Night light", "label": "garage", "base": {"alias": "Night light", "n": 0}, "draft": {"alias": "Night light", "n": n}, **more}


async def _ready(hass: HomeAssistant) -> None:
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()


async def test_an_edit_is_kept_until_it_is_let_go_of(hass: HomeAssistant, hass_ws_client, hass_storage: dict[str, Any]) -> None:
    """Kept for every board, told to the others, never written over what another device changed since, and there after a restart."""
    await _ready(hass)
    ws = await hass_ws_client(hass)

    async def call(kind: str, **o: Any) -> Any:
        await ws.send_json_auto_id({"type": f"functions_board/{kind}", **o})
        while (msg := await ws.receive_json())["type"] != "result":
            heard.append(msg["event"])
        assert msg["success"], msg
        return msg["result"]

    heard: list[Any] = []
    key = "automation.night_light"
    await call("subscribe")
    assert await call("undeployed") == {"items": {}}
    first = await call("undeployed_set", entity_id=key, draft=_row(1), on=None, client="desk")
    assert first["done"] and {"what": "undeployed", "client": "desk"} in heard
    # a phone that read the first one changes it; the desk, which hasn't heard of that, gets what is there and changes nothing
    second = await call("undeployed_set", entity_id=key, draft=_row(2), on=first["n"], client="phone")
    lost = await call("undeployed_set", entity_id=key, draft=_row(3), on=first["n"], client="desk")
    assert second["done"] and second["n"] > first["n"]
    assert lost["done"] is False and lost["now"]["draft"]["n"] == 2 and lost["now"]["n"] == second["n"]
    assert (await call("undeployed"))["items"][key]["draft"]["n"] == 2
    # let go of by one that hasn't seen the last: refused too
    assert (await call("undeployed_set", entity_id=key, draft=None, on=first["n"], client="desk"))["done"] is False
    # it is there for the integration's next start
    board = hass.data[DATA_KEY]
    await board.undeployed.store.save_now({"count": board.undeployed.count, "items": board.undeployed.items})
    again = Undeployed(hass)
    await again.async_load()
    assert again.items == board.undeployed.items and again.count == second["n"]
    assert await call("undeployed_set", entity_id=key, draft=None, on=second["n"], client="desk") == {"done": True, "n": None}
    assert await call("undeployed") == {"items": {}}
    # one begun again isn't taken for the one before it
    assert (await call("undeployed_set", entity_id=key, draft=_row(4), on=None, client="desk"))["n"] > second["n"]
    # what isn't one is refused
    assert await call("undeployed_set", entity_id="light.other", draft={"kind": "other"}, on=None, client="desk") == {"done": False, "why": "bad"}


async def test_an_edit_follows_its_entity(hass: HomeAssistant) -> None:
    """Renamed, it is under the new name; removed, it is gone. Both are told."""
    await _ready(hass)
    reg, edits = er.async_get(hass), hass.data[DATA_KEY].undeployed
    told: list[int] = []
    edits.start()
    edits.told = lambda: told.append(1)
    old = reg.async_get_or_create("automation", "automation", "a", suggested_object_id="night_light").entity_id
    assert edits.put(old, _row(), None)["done"]
    reg.async_update_entity(old, new_entity_id="automation.dusk_light")
    await hass.async_block_till_done()
    assert list(edits.items) == ["automation.dusk_light"] and told == [1]
    reg.async_remove("automation.dusk_light")
    await hass.async_block_till_done()
    assert edits.items == {} and told == [1, 1]


async def test_there_is_room_for_so_many(hass: HomeAssistant) -> None:
    """Over the limit one isn't taken, and that is said; one that is there can still be changed."""
    edits = Undeployed(hass)
    for i in range(MAX_ITEMS):
        assert edits.put(f"automation.a{i}", _row(), None)["done"]
    assert edits.put("automation.late", _row(), None) == {"done": False, "why": "too_many"}
    assert edits.put("automation.a0", _row(5), edits.items["automation.a0"]["n"])["done"]


async def test_one_to_be_deleted_is_kept_as_that(hass: HomeAssistant, hass_ws_client) -> None:
    """A piece deleted in a function waits for Deploy like an edit, with what was edited of it; and what says so in another way isn't taken."""
    await _ready(hass)
    ws = await hass_ws_client(hass)
    for gone, good in ((True, True), (None, True), ("yes", False), (False, False)):
        assert sound(_row(1, gone=gone)) is good, gone
    await ws.send_json_auto_id({"type": "functions_board/undeployed_set", "entity_id": "automation.night_light", "draft": _row(1, gone=True), "on": None, "client": "desk"})
    assert (await ws.receive_json())["result"]["done"]
    await ws.send_json_auto_id({"type": "functions_board/undeployed"})
    kept = (await ws.receive_json())["result"]["items"]["automation.night_light"]
    assert kept["gone"] is True and kept["draft"]["n"] == 1
