"""(0.38.0rc13) A version keeps an automation or script made from a blueprint as its blueprint and its inputs, whatever
Home Assistant says it runs (the blueprint filled in). Before, it kept the filled-in steps, and made active it wrote a
plain automation, no longer the blueprint's. And what becomes of the versions saved so."""

from __future__ import annotations

import copy
from pathlib import Path

from homeassistant.exceptions import HomeAssistantError
import pytest

from custom_components.functions_board import version_check
from custom_components.functions_board.prints import ver_print

from test_blueprints import settle
from test_entities import _call, _home, _look
from test_switching import _add_auto

BP = """blueprint:
  name: Echo
  domain: automation
  input:
    tick:
      name: Event name
      selector:
        text: {}
    say:
      name: What it says
      default: hello
      selector:
        text: {}
triggers:
  - trigger: event
    event_type: !input tick
actions:
  - event: echoed
    event_data:
      say: !input say
"""
USE = {"path": "review/echo.yaml", "input": {"tick": "one"}}
CFG = {"id": "echo", "alias": "Echo", "use_blueprint": USE}


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(version_check, "SETTLE_SECONDS", 0.01)


async def _echo(hass, tmp_path):
    h = await _home(hass, tmp_path)
    folder = Path(hass.config.path("blueprints", "automation", "review"))
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "echo.yaml").write_text(BP)
    h.echo = await _add_auto(h, "echo", CFG)
    await settle(hass)
    return h


async def _apply(h, vid, **extra):
    return await _call(h.hass, "functions_board", "make_version_active", {"function": h.label, "version": vid, **extra}, response=True)


def _old(h, vid: str) -> None:
    """Make a version what one saved before rc13 is: the blueprint filled in, and nothing to say how it is kept."""
    snap = h.board.versions._blobs[h.label][vid]
    ent = h.reader._running("automation", h.echo)
    was = copy.deepcopy(snap["items"][h.echo]["cfg"])
    snap["items"][h.echo]["cfg"] = copy.deepcopy(dict(ent.raw_config))
    del snap["inputs"]
    assert "use_blueprint" in was and "use_blueprint" not in snap["items"][h.echo]["cfg"]
    row = h.board.versions._meta(h.label, vid)
    row["print"] = ver_print(snap, 2)
    if (h.board.versions.active.get(h.label) or {}).get("id") == vid:
        h.board.versions.active[h.label]["print"] = row["print"]


async def _refill(h) -> int:
    reads = h.reader.reads()

    async def inputs_of(*a):
        return await h.reader.with_inputs(reads, *a)

    return await h.board.versions.refill(h.label, inputs_of)


async def test_made_active_it_is_still_the_blueprints(hass, tmp_path):
    h = await _echo(hass, tmp_path)
    v = await h.switch.save(h.label, "One")
    kept = (await h.board.versions.async_get(h.label, v["id"]))["snapshot"]["items"][h.echo]
    assert kept["cfg"]["use_blueprint"] == USE and "triggers" not in kept["cfg"] and kept["bp"]
    await h.gw.config_save("automation", "echo", {**CFG, "use_blueprint": {**USE, "input": {"tick": "two", "say": "bye"}}})
    await settle(hass)
    assert h.echo in (await h.switch.plan(h.label, v["id"]))["write"]
    r = await _apply(h, v["id"])
    assert r["made_active"] is True
    stored = await h.gw.config_stored("automation", "echo")
    assert stored["use_blueprint"] == USE and "triggers" not in stored
    heard = []
    hass.bus.async_listen("echoed", lambda ev: heard.append(ev.data["say"]))
    hass.bus.async_fire("one")
    await settle(hass)
    assert heard == ["hello"]
    # and the function is that version now, with nothing changed since
    assert (await h.switch.state(h.label))["changed"] is False


async def test_the_file_says_what_it_is_made_from(hass, tmp_path, monkeypatch):
    """Home Assistant keeps an automation running when its new config comes to the same steps, and goes on saying what
    the old one was made from: another blueprint with the same steps, no inputs, or steps of its own."""
    h = await _echo(hass, tmp_path)
    folder = Path(hass.config.path("blueprints", "automation", "review"))
    (folder / "bare.yaml").write_text(BP.replace("name: Event name\n", "name: Event name\n      default: one\n"))
    bare = {"id": "echo", "alias": "Echo", "use_blueprint": {"path": "review/bare.yaml"}}
    own = h.reader.running_config("automation", h.echo)
    for cfg, want in ((bare, {"path": "review/bare.yaml", "input": {}}), (own, None), (CFG, USE)):
        await h.gw.config_save("automation", "echo", cfg)
        waits = []
        real = version_check.asyncio.sleep
        with monkeypatch.context() as m:
            m.setattr(version_check.asyncio, "sleep", lambda s: waits.append(s) or real(0))
            await h.switch.landed({h.echo: cfg}, {h.echo: {"dom": "automation", "id": "echo"}})
        assert waits == []  # (the same steps are what runs already: nothing to wait for)
        await settle(hass)
        assert (await h.reader.config_now("automation", h.echo)).get("use_blueprint") == want
        assert (await h.switch.now(h.label))["items"][h.echo]["cfg"].get("use_blueprint") == want


async def test_a_version_from_before_gets_its_inputs_back(hass, tmp_path):
    h = await _echo(hass, tmp_path)
    v = await h.switch.save(h.label, "One")
    _old(h, v["id"])
    assert (await h.switch.state(h.label))["changed"] is True  # (what would be said for ever, unrepaired)
    # renamed since: its name is the version's own, and no reason to think its inputs were others
    await h.gw.config_save("automation", "echo", {**CFG, "alias": "Echo again"})
    await settle(hass)
    await h.switch.stamp()
    snap = (await h.board.versions.async_get(h.label, v["id"]))["snapshot"]
    assert h.board.versions._meta(h.label, v["id"])["print"] == ver_print(snap, 2)
    assert snap["items"][h.echo]["cfg"]["use_blueprint"] == USE and snap["items"][h.echo]["cfg"]["alias"] == "Echo" and "filled" not in snap
    await h.gw.config_save("automation", "echo", CFG)
    await settle(hass)
    st = await h.switch.state(h.label)
    assert st["changed"] is False and st["active"]["id"] == v["id"]
    # on the disk too, and looked through once
    assert (await h.board.versions._blob_store(h.label).load(lambda raw: raw))["snapshots"][v["id"]]["inputs"] == 1
    assert await _refill(h) == 0


async def test_one_whose_inputs_cant_be_told_is_said_and_refused_from_home_assistant(hass, tmp_path):
    h = await _echo(hass, tmp_path)
    v = await h.switch.save(h.label, "One")
    _old(h, v["id"])
    await h.gw.config_save("automation", "echo", {**CFG, "use_blueprint": {**USE, "input": {"tick": "two"}}})
    await settle(hass)
    plan = await h.switch.plan(h.label, v["id"])
    assert plan["unblueprint"] == [h.echo]
    assert "without its blueprint" in (await _apply(h, v["id"], dry_run=True))["refused"]
    with pytest.raises(HomeAssistantError, match="without its blueprint"):
        await _apply(h, v["id"])
    assert (await h.gw.config_stored("automation", "echo"))["use_blueprint"]["input"] == {"tick": "two"}
    # back on the inputs it had: the version is as it is now, and nothing is refused
    await h.gw.config_save("automation", "echo", CFG)
    await settle(hass)
    plan = await h.switch.plan(h.label, v["id"])
    assert plan["unblueprint"] == [] and h.echo in plan["same"] and not plan["refuse"]


async def test_one_not_loaded_yet_is_looked_at_the_next_time(hass, tmp_path):
    h = await _echo(hass, tmp_path)
    v = await h.switch.save(h.label, "One")
    _old(h, v["id"])
    real, h.reader._running = h.reader._running, lambda dom, eid: None
    assert await _refill(h) == 0
    h.reader._running = real
    assert await _refill(h) == 1
    assert "use_blueprint" in (await h.board.versions.async_get(h.label, v["id"]))["snapshot"]["items"][h.echo]["cfg"]


async def test_a_copy_kept_of_one_in_yaml_keeps_its_blueprint(hass, tmp_path, monkeypatch):
    """Moving a piece out of YAML goes through a kept copy: made again from it, it is the blueprint's still."""
    h = await _echo(hass, tmp_path)

    async def not_there(dom, cid):
        return None

    monkeypatch.setattr(h.reader, "stored", not_there)
    got = await h.switch.yaml_copy(h.label, h.echo)
    assert (h.switch.kept.get(got["kept"]) or {})["item"]["cfg"]["use_blueprint"] == USE


async def test_a_script_made_from_a_blueprint_too(hass, tmp_path):
    h = await _echo(hass, tmp_path)
    folder = Path(hass.config.path("blueprints", "script", "review"))
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "say.yaml").write_text("blueprint:\n  name: Say\n  domain: script\n  input:\n    say:\n      name: What\n      selector:\n        text: {}\nsequence:\n  - event: said\n    event_data:\n      say: !input say\n")
    cfg = lambda say: {"alias": "Say", "use_blueprint": {"path": "review/say.yaml", "input": {"say": say}}}  # noqa: E731
    await h.gw.config_save("script", "say", cfg("one"))
    await settle(hass)
    h.reg.async_update_entity("script.say", labels={h.label})
    await _look(h)
    v = await h.switch.save(h.label, "One")
    await h.gw.config_save("script", "say", cfg("two"))
    await settle(hass)
    assert (await _apply(h, v["id"]))["made_active"] is True
    assert (await h.gw.config_stored("script", "say"))["use_blueprint"]["input"] == {"say": "one"}
    assert (await h.switch.state(h.label))["changed"] is False
