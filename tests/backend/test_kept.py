"""What the engine deletes, it keeps (0.38.0, kept.py): written to the disk before the delete it covers, never
pruned by itself, a delete refused when there is no room, and only a count in the diagnostics."""

from __future__ import annotations

import pytest

from homeassistant.core import HomeAssistant

from custom_components.functions_board import kept as keptmod
from custom_components.functions_board.gateway import Refused
from custom_components.functions_board.kept import KeptItems
from custom_components.functions_board.storage import WriteFailed

REC = {"kind": "automation", "key": "automation:automation.night", "name": "Night", "entity_id": "automation.night", "label": "garage", "cause": "version", "by": "someone",
       "item": {"dom": "automation", "id": "100", "cfg": {"alias": "Night"}}, "entity": {"icon": "mdi:x"}, "state": {"state": "on", "attributes": {}}, "on": True}


async def test_a_copy_is_on_the_disk_before_it_is_said_to_be_kept(hass: HomeAssistant, hass_storage) -> None:
    kept = KeptItems(hass)
    await kept.async_load()
    kid = await kept.add(REC)
    stored = hass_storage["functions_board.kept"]["data"]["items"]
    assert [r["id"] for r in stored] == [kid] and stored[0]["item"]["cfg"]["alias"] == "Night" and stored[0]["on"] is True
    assert kept.list() == [{"id": kid, "at": stored[0]["at"], "by": "someone", "cause": "version", "label": "garage", "kind": "automation", "key": REC["key"], "name": "Night", "size": stored[0]["size"], "entity_id": "automation.night", "part": False}]
    assert kept.list("attic") == [] and kept.get(kid)["entity"] == {"icon": "mdi:x"} and kept.get("nope") is None
    # read again by a fresh one (a restart): it is there
    again = KeptItems(hass)
    await again.async_load()
    assert again.get(kid)["state"]["state"] == "on" and again.counts()["count"] == 1
    assert await again.drop(kid) is True and await again.drop(kid) is False
    assert hass_storage["functions_board.kept"]["data"]["items"] == []


async def test_what_is_not_a_whole_copy_or_has_no_room_refuses_the_delete(hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch) -> None:
    kept = KeptItems(hass)
    await kept.async_load()
    for bad in ({**REC, "kind": "light"}, {**REC, "item": None}, {k: v for k, v in REC.items() if k != "key"}):
        with pytest.raises(Refused) as err:
            await kept.add(bad)
        assert err.value.code == "not_kept"
    monkeypatch.setattr(keptmod, "MAX_KEPT", 2)
    a = await kept.add(REC)
    await kept.add(REC)
    with pytest.raises(Refused) as err:
        await kept.add(REC)
    # nothing is let go to make room: the oldest is still there
    assert err.value.code == "kept_full" and kept.get(a) is not None and kept.room()["count"] == 2
    monkeypatch.setattr(keptmod, "MAX_KEPT", 500)
    monkeypatch.setattr(keptmod, "MAX_KEPT_BYTES", kept.room()["bytes"] + 10)
    with pytest.raises(Refused) as err:
        await kept.add(REC)
    assert err.value.code == "kept_full"
    with pytest.raises(Refused) as err:
        await kept.add({**REC, "item": {"cfg": "x" * (keptmod.MAX_KEPT_ITEM_BYTES + 1)}})
    assert err.value.code == "not_kept"


async def test_a_copy_that_could_not_be_written_is_not_kept(hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch) -> None:
    kept = KeptItems(hass)
    await kept.async_load()

    async def fails(data) -> None:
        raise WriteFailed("the disk is full")

    monkeypatch.setattr(kept.store, "save_now", fails)
    with pytest.raises(Refused) as err:
        await kept.add(REC)
    assert err.value.code == "not_kept" and kept.list() == []


async def test_only_a_count_in_the_diagnostics(hass: HomeAssistant) -> None:
    """A copy holds a config and a last value, with their names: none of it is in a diagnostics file, anonymised or not."""
    from homeassistant.setup import async_setup_component  # noqa: PLC0415

    from custom_components.functions_board import DATA_KEY  # noqa: PLC0415
    from custom_components.functions_board.diagnostics import async_build  # noqa: PLC0415

    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.data[DATA_KEY].kept.add({**REC, "name": "Marigold night", "item": {"dom": "automation", "id": "100", "cfg": {"alias": "Marigold night"}}})
    for anonymise in (True, False):
        out = await async_build(hass, anonymise=anonymise)
        assert out["kept"]["count"] == 1 and out["kept"]["bytes"] > 0 and "Marigold" not in str(out)
