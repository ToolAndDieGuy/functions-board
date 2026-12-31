"""The blueprints (0.38.0rc6, blueprints/automation/functions_board): each one loaded by Home Assistant's own
blueprint code, made into an automation through Home Assistant's own config page, and run."""

import shutil
from pathlib import Path

import pytest
import yaml
from homeassistant.components.automation.config import AUTOMATION_BLUEPRINT_SCHEMA
from homeassistant.components.blueprint import models
from homeassistant.core import callback
from homeassistant.helpers import label_registry as lr
from homeassistant.setup import async_setup_component
from homeassistant.util.yaml import load_yaml

from custom_components.functions_board import switching, version_check
from custom_components.functions_board.gateway import Refused
from fb_home import auto_cfg, edit_auto, waiting
from test_entities import _call, _home, _look
from test_switching import _add_auto

HERE = Path(__file__).parent.parent.parent / "blueprints" / "automation" / "functions_board"
NAMES = sorted(p.name for p in HERE.glob("*.yaml"))
A, B = "automation.porch_on", "automation.porch_off"
SERVICES = yaml.safe_load((Path(switching.__file__).parent / "services.yaml").read_text())


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(version_check, "SETTLE_SECONDS", 0.01)


def test_there_are_five_and_each_is_a_blueprint_home_assistant_reads():
    assert NAMES == ["home_away.yaml", "nightly_snapshot.yaml", "pause_while_on.yaml", "tell_me.yaml", "version_while_on.yaml"]
    for name in NAMES:
        bp = models.Blueprint(load_yaml(HERE / name), expected_domain="automation", path=f"functions_board/{name}", schema=AUTOMATION_BLUEPRINT_SCHEMA)
        meta = bp.metadata
        assert meta["name"].startswith("Functions Board: ") and meta["description"], name
        assert meta["source_url"] == f"https://github.com/ToolAndDieGuy/functions-board/blob/main/blueprints/automation/functions_board/{name}", name
        # every action of ours it calls is one the integration has, with fields it takes
        text = (HERE / name).read_text()
        for svc, spec in SERVICES.items():
            if f"functions_board.{svc}" in text:
                # (0.38.0rc25: the form asks for the function as the target; the blueprints give it as `function`)
                assert spec.get("target") or svc == "take_snapshot", svc
        for called in {x.split("functions_board.", 1)[1].split()[0].strip("'\"") for x in text.split() if x.startswith(("functions_board.", "'functions_board.", '"functions_board.'))}:
            assert called in SERVICES, (name, called)


async def with_blueprint(h, key, name, inputs, alias="From a blueprint"):
    """The blueprint where Home Assistant looks for it, and an automation made from it through its own config page."""
    dest = Path(h.hass.config.path("blueprints", "automation", "functions_board"))
    dest.mkdir(parents=True, exist_ok=True)
    shutil.copy(HERE / name, dest / name)
    eid = await _add_auto(h, key, {"id": key, "alias": alias, "use_blueprint": {"path": f"functions_board/{name}", "input": inputs}}, label=False)
    await h.hass.async_block_till_done()
    assert h.hass.states.get(eid).state == "on", eid
    return eid


def heard(hass, kind):
    got = []

    @callback
    def hear(ev):
        got.append(ev.data)

    hass.bus.async_listen(kind, hear)
    return got


async def settle(hass):
    for _ in range(4):
        await hass.async_block_till_done()


async def test_a_version_while_something_is_on(hass, tmp_path):
    h = await _home(hass, tmp_path)
    winter = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Summer")
    hass.states.async_set("binary_sensor.summer", "off")
    await with_blueprint(h, "bp1", "version_while_on.yaml", {"function": h.label, "entity": "binary_sensor.summer", "version_on": "Summer", "version_off": winter["id"]})
    hass.states.async_set("binary_sensor.summer", "on")
    await settle(hass)
    assert auto_cfg(hass, A).get("mode") == "queued"
    await edit_auto(h, "a1", mode="restart")
    hass.states.async_set("binary_sensor.summer", "off")
    await settle(hass)
    assert auto_cfg(hass, A).get("mode") is None and h.versions.active[h.label]["id"] == winter["id"]


async def test_pause_functions_while_something_is_on(hass, tmp_path):
    h = await _home(hass, tmp_path)
    lr.async_get(hass).async_create("Yard")
    yard = await _add_auto(h, "y1", {"id": "y1", "alias": "Yard light", "triggers": [{"trigger": "event", "event_type": "y"}], "actions": []}, label=False)
    h.reg.async_update_entity(yard, labels={"yard"})
    await h.gw.action("automation", "turn_off", {"entity_id": yard})  # (nothing on to pause there: no reason to stop)
    h.board.data = {**h.board.data, "functions": [h.label, "yard"]}
    hass.states.async_set("input_boolean.maintenance", "off")
    # (0.38.0rc25: and one deleted since, first in the list: refused, and no reason to stop the rest)
    await with_blueprint(h, "bp2", "pause_while_on.yaml", {"functions": ["deleted_since", "yard", h.label], "entity": "input_boolean.maintenance"})
    hass.states.async_set("input_boolean.maintenance", "on")
    await settle(hass)
    assert h.reader.is_on(A) is False and h.reader.is_on(B) is False and sorted(waiting(h)) == sorted([A, B])
    hass.states.async_set("input_boolean.maintenance", "off")
    await settle(hass)
    assert h.reader.is_on(A) and h.reader.is_on(B) and h.reader.is_on(yard) is False


async def test_tell_me_when_a_switch_fails(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    told = heard(hass, "fb_told")
    await with_blueprint(h, "bp3", "tell_me.yaml", {"changes": ["event.porch_changes"], "tell": [{"event": "fb_told", "event_data": {"title": "{{ title }}", "message": "{{ message }}"}}]})
    # a switch that is refused, asked by a script: told, with why
    real = h.switch.preflight

    async def refused(*a, **k):
        return Refused("too_many", "a pretend refusal")

    h.switch.preflight = refused
    with pytest.raises(Exception):  # noqa: B017 - the refusal itself is the action's
        await _call(hass, "functions_board", "make_version_active", {"function": "Porch", "version": "Winter"})
    await settle(hass)
    assert len(told) == 1 and told[0]["title"] == "Porch: a switch failed" and 'Making "Winter" active was refused' in told[0]["message"], told
    # a version saved is no failure: nothing said
    h.switch.preflight = real
    await h.switch.save(h.label, "Spring")
    await settle(hass)
    assert len(told) == 1


async def test_the_documentations_example_hears_every_failure(hass, tmp_path):
    """0.38.0rc26: docs/home-assistant.md, Changes: two failures one after the other are two (it heard the first), and a
    function's device renamed, or the entity back after a restart, is none."""
    text = (Path(__file__).resolve().parents[2] / "docs" / "home-assistant.md").read_text()
    cfg = yaml.safe_load(text.split("## Changes")[1].split("```yaml\n")[1].split("```")[0])
    heard = []
    hass.bus.async_listen("fb_told", heard.append)
    assert await async_setup_component(hass, "automation", {"automation": [{**cfg, "id": "doc", "alias": "Doc", "actions": [{"event": "fb_told"}]}]})
    said = lambda at, kind, **more: hass.states.async_set("event.porch_changes", at, {"event_type": kind, **more})  # noqa: E731
    for args in (("unknown", None), ("t1", "switch_failed"), ("t2", "switch_failed")):
        said(*args)
        await settle(hass)
    assert len(heard) == 2
    said("t2", "switch_failed", friendly_name="Renamed")
    hass.states.async_set("event.porch_changes", "unavailable")
    said("t2", "switch_failed")
    said("t3", "paused")
    await settle(hass)
    assert len(heard) == 2


async def test_tell_me_when_something_goes_missing(hass, tmp_path, freezer):
    h = await _home(hass, tmp_path)
    told = heard(hass, "fb_told")
    await with_blueprint(h, "bp4", "tell_me.yaml", {"changes": ["event.porch_changes"], "missing": ["binary_sensor.porch_problem"], "tell": [{"event": "fb_told", "event_data": {"title": "{{ title }}", "message": "{{ message }}"}}]})
    # off for a while, then on: said once, by what uses what
    hass.states.async_set("binary_sensor.porch_problem", "off", {"device_class": "problem"})
    await settle(hass)
    freezer.tick(600)
    hass.states.async_set("binary_sensor.porch_problem", "on", {"missing": [{"in": "Porch on", "kind": "entity", "what": "light.gone"}], "count": 1, "device_class": "problem"})
    await settle(hass)
    assert told == [{"title": "Porch: something is missing", "message": "Porch on uses light.gone, which Home Assistant no longer has."}], told


async def test_a_snapshot_every_night(hass, tmp_path):
    h = await _home(hass, tmp_path)
    eid = await with_blueprint(h, "bp5", "nightly_snapshot.yaml", {"at": "03:00:00"})
    before = len(await h.board.snapshots.metas())
    await _call(hass, "automation", "trigger", {"entity_id": eid})
    await settle(hass)
    metas = await h.board.snapshots.metas()
    assert len(metas) in (before, before + 1)  # (none kept when the newest automatic one is the same)
    await edit_auto(h, "a1", mode="queued")
    await _call(hass, "automation", "trigger", {"entity_id": eid})
    await settle(hass)
    newest = max(await h.board.snapshots.metas(), key=lambda m: m["at"])
    assert newest["reason"] == "write" and newest["desc"] == "Taken every night" and len(await h.board.snapshots.metas()) > before
    await _call(hass, "automation", "turn_off", {"entity_id": eid})  # (its 3:00 timer let go)


async def test_home_and_away_across_functions(hass, tmp_path):
    h = await _home(hass, tmp_path)
    labels = lr.async_get(hass)
    labels.async_create("Yard")
    yard = await _add_auto(h, "y1", {"id": "y1", "alias": "Yard light", "triggers": [{"trigger": "event", "event_type": "y"}], "actions": []}, label=False)
    h.reg.async_update_entity(yard, labels={"yard"})
    h.board.data = {**h.board.data, "functions": [h.label, "yard"]}
    await settle(hass)
    # each function's home and away versions: on the porch a1 queued while away; in the yard its light off while away
    porch_home = await h.switch.save(h.label, "Home")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Away")
    await edit_auto(h, "a1", mode="single")
    await h.switch.save("yard", "Home")
    await h.gw.action("automation", "turn_off", {"entity_id": yard})
    await h.switch.save("yard", "Away")
    await h.gw.action("automation", "turn_on", {"entity_id": yard})
    hass.states.async_set("binary_sensor.someone_home", "on")
    inputs = {
        "presence": "binary_sensor.someone_home",
        "away_versions": [{"function": h.label, "version": "Away"}, {"function": "garage", "version": "Away"}, {"function": "yard", "version": "away"}],
        "home_versions": [{"function": h.label, "version": porch_home["id"]}, {"function": "yard", "version": "Home"}],
        "pause_away": [],
        "away_after": {"seconds": 0},
    }
    eid = await with_blueprint(h, "bp6", "home_away.yaml", inputs)
    hass.states.async_set("binary_sensor.someone_home", "off")
    await settle(hass)
    # (garage is no function: refused, and the rest still done)
    assert auto_cfg(hass, A).get("mode") == "queued" and h.reader.is_on(yard) is False
    hass.states.async_set("binary_sensor.someone_home", "on")
    await settle(hass)
    assert auto_cfg(hass, A).get("mode") in (None, "single") and h.reader.is_on(yard) is True
    assert h.versions.active[h.label]["id"] == porch_home["id"]
    # run by hand while away: the away set
    hass.states.async_set("binary_sensor.someone_home", "off")
    await settle(hass)
    await edit_auto(h, "a1", mode="restart")
    await _call(hass, "automation", "trigger", {"entity_id": eid, "skip_condition": False})
    await settle(hass)
    assert auto_cfg(hass, A).get("mode") == "queued"


async def test_home_and_away_pauses_while_away_and_resumes(hass, tmp_path):
    h = await _home(hass, tmp_path)
    hass.states.async_set("zone.home", "1")
    await with_blueprint(h, "bp7", "home_away.yaml", {"presence": "zone.home", "pause_away": [h.label], "away_after": {"seconds": 0}})
    hass.states.async_set("zone.home", "0")
    await settle(hass)
    assert h.reader.is_on(A) is False and h.reader.is_on(B) is False
    hass.states.async_set("zone.home", "2")
    await settle(hass)
    assert h.reader.is_on(A) and h.reader.is_on(B) and not h.switch.holds(h.label)


async def test_home_and_away_by_several_people_with_scenes_and_actions(hass, tmp_path):
    """(0.38.0rc23) Presence as a list: away only when every one is gone (one unknown is not gone), home as soon as
    one is. Each set turns on its scenes and runs its own actions, last."""
    h = await _home(hass, tmp_path)
    did = heard(hass, "fb_did")
    scenes = []
    hass.services.async_register("scene", "turn_on", lambda call: scenes.append(sorted(call.data["entity_id"])))
    for p in ("person.a", "person.b"):
        hass.states.async_set(p, "home")
    await with_blueprint(h, "bp9", "home_away.yaml", {
        "presence": ["person.a", "person.b"], "pause_away": [h.label], "away_after": {"seconds": 0},
        "away_scenes": ["scene.away"], "away_actions": [{"event": "fb_did", "event_data": {"which": "away"}}],
        "home_scenes": ["scene.home"], "home_actions": [{"event": "fb_did", "event_data": {"which": "home"}}],
    })
    hass.states.async_set("person.a", "not_home")
    await settle(hass)
    assert h.reader.is_on(A) and not scenes, "one of two gone: still home"
    hass.states.async_set("person.b", "unavailable")
    await settle(hass)
    assert h.reader.is_on(A) and not scenes, "one gone and one not known: not away"
    hass.states.async_set("person.b", "not_home")
    await settle(hass)
    assert h.reader.is_on(A) is False and scenes == [["scene.away"]] and [e["which"] for e in did] == ["away"]
    hass.states.async_set("person.a", "home")
    await settle(hass)
    assert h.reader.is_on(A) and scenes[-1] == ["scene.home"] and [e["which"] for e in did] == ["away", "home"]


async def test_tell_me_when_something_goes_missing_but_not_at_the_first_look(hass, tmp_path):
    h = await _home(hass, tmp_path)
    told = heard(hass, "fb_told")
    await with_blueprint(h, "bp8", "tell_me.yaml", {"changes": ["event.porch_changes"], "missing": ["binary_sensor.porch_problem"], "tell": [{"event": "fb_told", "event_data": {"title": "{{ title }}", "message": "{{ message }}"}}]})
    # (just started: off a moment ago, then on at the first look)
    hass.states.async_set("binary_sensor.porch_problem", "off", {"device_class": "problem"})
    hass.states.async_set("binary_sensor.porch_problem", "on", {"missing": [{"in": "Porch on", "kind": "entity", "what": "light.gone"}], "count": 1, "device_class": "problem"})
    await settle(hass)
    assert told == []
