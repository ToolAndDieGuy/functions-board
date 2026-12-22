"""An outside review of 0.38.0rc4 (A1 to A6), as cases: its probes where the fix is what it asked for, and the
maintainer's decision where it asked for something else (said at each). Fixed in 0.38.0rc5."""

import asyncio
from pathlib import Path

import pytest
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import entity_registry as er, label_registry as lr

from custom_components.functions_board import services, switching
from custom_components.functions_board.entities import option_names
from fb_home import auto_cfg, edit_auto, make_home, soon
from test_entities import _call, _home, _look
from test_switching import _add_auto

A = "automation.porch_on"
B = "automation.porch_off"
P = "switch.porch_pause"
S = "sensor.porch_status"
V = "select.porch_version"
BACK = "button.porch_go_back"


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(switching, "SETTLE_SECONDS", 0.01)


async def two_porches(hass, h):
    """The function renamed Driveway (its label's id stays `porch`), and a new function named porch."""
    labels = lr.async_get(hass)
    labels.async_update(h.label, name="Driveway")
    other = labels.async_create("porch")
    assert other.label_id != h.label
    h.board.data = {**h.board.data, "functions": [h.label, other.label_id]}
    return other


def same_name(h, vid, name):
    """A version kept under a name another has, as could be saved before rc5."""
    h.versions.by_label[h.label] = [{**v, "name": name} if v["id"] == vid else v for v in h.versions.by_label[h.label]]


# ---------- A1: a function and a version are found by id or by name, and never guessed between the two


async def test_text_that_could_be_two_functions_is_refused(hass, tmp_path):
    """(rc8, R7-01: was refused in rc5) a label's id is that function, whatever another is named: the label picker
    gives ids. Text that is no label's id is a name, and two functions named alike are refused."""
    h = await _home(hass, tmp_path)
    other = await two_porches(hass, h)
    for asked in ("porch", " porch "):  # the renamed one's id (and the new one's name): the id is the one meant
        assert services.function_of(hass, h.board, asked) == h.label
    # (an id is never written with capitals, so "Porch" is only a name)
    assert services.function_of(hass, h.board, other.label_id) == other.label_id == services.function_of(hass, h.board, "Porch")
    assert services.function_of(hass, h.board, "Driveway ") == h.label
    # (rc9, R8-03: text written as an id is is only ever an id; the function named so is said with its id)
    with pytest.raises(ServiceValidationError, match="has the id porch"):
        services.function_of(hass, h.board, "driveway")
    with pytest.raises(ServiceValidationError, match="(?i)no function"):
        services.function_of(hass, h.board, "garage")
    with pytest.raises(ServiceValidationError, match="no function"):
        services.function_of(hass, h.board, "The Garage")
    # (two labels can't be named alike: Home Assistant refuses it, so a name is one function's)


async def test_an_action_for_one_function_never_changes_the_other(hass, tmp_path):
    h = await _home(hass, tmp_path)
    other = await two_porches(hass, h)
    await h.switch.save(h.label, "Winter")
    await h.switch.save(other.label_id, "Winter")
    # by its id, or by its name, it is the one meant, and the answer says which by id and by name
    for asked, meant, name in (("porch", h.label, "Driveway"), ("Driveway", h.label, "Driveway"), ("Porch", other.label_id, "porch")):
        res = await _call(hass, "functions_board", "make_version_active", {"function": asked, "version": "winter", "dry_run": True}, response=True)
        assert (res["function"], res["function_name"], res["version"]) == (meant, name, "Winter") and res["version_id"] == h.versions.list(meant)[0]["id"]


async def test_a_version_is_found_by_id_or_name_and_must_be_one(hass, tmp_path):
    h = await _home(hass, tmp_path)
    a = await h.switch.save(h.label, "Winter")
    b = await h.switch.save(h.label, "Summer")
    assert services.version_of(h.board, h.label, a["id"])["id"] == a["id"] and services.version_of(h.board, h.label, " summer")["id"] == b["id"]
    same_name(h, b["id"], a["id"])  # (rc8: a name that is another version's id: the id is that version, as a label's)
    assert services.version_of(h.board, h.label, a["id"])["id"] == a["id"]
    same_name(h, b["id"], "Winter")  # (two kept under one name from before rc5: refused by the name)
    with pytest.raises(ServiceValidationError, match="Two versions"):
        services.version_of(h.board, h.label, "winter")


def test_the_actions_function_field_is_home_assistants_label_picker():
    text = (Path(switching.__file__).parent / "services.yaml").read_text()
    assert text.count("    function:\n      required: true\n      example: porch\n      selector:\n        label:\n") == 4  # (every action that takes a function)
    # (0.38.0rc22) ... and make_version_active's, folded away under its Version entity's picker
    assert text.count("        function:\n          example: porch\n          selector:\n            label:\n") == 1


# ---------- A2: a name is one version's in its function


async def test_two_saves_at_once_under_one_name_keep_one(hass, tmp_path, monkeypatch):
    h = await _home(hass, tmp_path)
    real, both = h.switch.now, asyncio.Event()
    waiting = []

    async def now(label, *a, **k):  # (both read the function before either is kept, as two calls at once do)
        waiting.append(1)
        if len(waiting) == 2:
            both.set()
        await both.wait()
        return await real(label, *a, **k)

    monkeypatch.setattr(h.switch, "now", now)
    got = await asyncio.gather(h.switch.save(h.label, "Winter"), h.switch.save(h.label, "winter "), return_exceptions=True)
    refused = [x for x in got if isinstance(x, Exception)]
    assert len(refused) == 1 and getattr(refused[0], "code", "") == "name_taken" and [v["name"] for v in h.versions.list(h.label)] in (["Winter"], ["winter"]), got


async def test_a_version_isnt_saved_or_renamed_to_a_name_another_has(hass, tmp_path, hass_ws_client):
    h = await _home(hass, tmp_path)
    a = await h.switch.save(h.label, "Winter")
    b = await h.switch.save(h.label, "Summer")
    ws = await hass_ws_client(hass)

    async def ask(**m):
        await ws.send_json_auto_id(m)
        return await ws.receive_json()

    with pytest.raises(HomeAssistantError, match='named "WINTER" already') as no:
        await h.switch.save(h.label, " WINTER ")
    assert no.value.code == "name_taken"
    r = await ask(type="functions_board/version_edit", label=h.label, version_id=b["id"], name=" winter ")
    assert not r["success"] and r["error"]["code"] == "name_taken", r
    r = await ask(type="functions_board/version_edit", label=h.label, version_id=b["id"], name="   ")
    assert not r["success"] and r["error"]["code"] == "no_name", r
    # its own name in other capitals is its own; a note alone changes no name
    assert (await ask(type="functions_board/version_edit", label=h.label, version_id=a["id"], name="winter"))["success"]
    assert (await ask(type="functions_board/version_edit", label=h.label, version_id=b["id"], desc="for the heat"))["success"]
    assert [v["name"] for v in h.versions.list(h.label)] == ["winter", "Summer"]
    # an automatic save names itself, and is never refused for its name
    await edit_auto(h, "a1", mode="queued")
    assert (await h.switch.apply(h.label, a["id"], attended=False))["ok"]
    assert any(v.get("auto") for v in h.versions.list(h.label))


async def test_two_kept_under_one_name_are_each_shown_by_their_own_id_and_neither_by_the_name_alone(hass, tmp_path):
    h = await _home(hass, tmp_path)
    first = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    second = await h.switch.save(h.label, "Winter two")
    same_name(h, second["id"], "Winter")
    await _look(h)
    opts = h.hub.views[h.label].options
    assert opts == {f"Winter ({first['id'][:4]})": first["id"], f"Winter ({second['id'][:4]})": second["id"]}
    # the first deleted and the automation edited again: what an automation chose before means the same version or nothing
    await h.versions.remove(h.label, first["id"])
    await edit_auto(h, "a1", mode="restart")
    await _look(h)
    assert h.hub.views[h.label].options == {"Winter": second["id"]}
    writes = len(h.gw.log)
    for stale in (f"Winter ({first['id'][:4]})", f"Winter ({second['id'][:4]})"):
        with pytest.raises(HomeAssistantError):
            await _call(hass, "select", "select_option", {"entity_id": V, "option": stale})
    assert auto_cfg(hass, A).get("mode") == "restart" and len(h.gw.log) == writes
    # ... and the name alone is the one version named so
    await _call(hass, "select", "select_option", {"entity_id": V, "option": "Winter"})
    assert auto_cfg(hass, A).get("mode") == "queued"


def test_the_options_of_versions_named_alike():
    v = lambda i, name, auto=False: {"id": i, "name": name, "auto": auto}  # noqa: E731
    assert option_names([v("aaaa1111", "Winter"), v("bbbb2222", "Summer")], None) == {"Winter": "aaaa1111", "Summer": "bbbb2222"}
    assert option_names([v("aaaa1111", "Winter"), v("bbbb2222", "winter "), v("cccc3333", "Winter (2)")], None) == {"Winter (aaaa)": "aaaa1111", "winter (bbbb)": "bbbb2222", "Winter (2)": "cccc3333"}
    # two whose ids start alike are told apart by more of them; an automatic save only while the function is on it
    assert option_names([v("aaaa1111", "W"), v("aaaa2222", "W"), v("dddd", "Auto-save 1", True)], None) == {"W (aaaa)": "aaaa1111", "W (aaaa22)": "aaaa2222"}
    assert list(option_names([v("aaaa1111", "W"), v("dddd", "Auto-save 1", True)], "dddd")) == ["W", "Auto-save 1"]


# ---------- A3: the Pause switch is on while Pause holds anything


async def test_pause_is_on_while_it_holds_anything_and_off_again_is_harmless(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await _call(hass, "switch", "turn_on", {"entity_id": P})
    await h.gw.action("automation", "turn_on", {"entity_id": A})  # (one turned back on by hand)
    await _look(h)
    p = hass.states.get(P)
    assert p.state == "on" and p.attributes["paused"] == [B] and p.attributes["paused_count"] == 1 and hass.states.get(S).state == "paused"
    await _call(hass, "switch", "turn_off", {"entity_id": P})
    assert h.reader.is_on(B) and hass.states.get(P).state == "off" and hass.states.get(P).attributes["paused_count"] == 0
    # off again, with nothing held: nothing is turned on (one turned off by hand since stays off)
    await h.gw.action("automation", "turn_off", {"entity_id": A})
    await _look(h)
    await _call(hass, "switch", "turn_off", {"entity_id": P})
    assert h.reader.is_on(A) is False and hass.states.get(P).state == "off"


async def test_pause_with_nothing_on_is_a_pause(hass, tmp_path):
    h = await _home(hass, tmp_path)
    await h.gw.action("automation", "turn_off", {"entity_id": [A, B]})
    await _look(h)
    # (rc11, choice 2) it takes: the switch stays on, nothing waits, and off turns nothing on
    await _call(hass, "switch", "turn_on", {"entity_id": P})
    assert hass.states.get(P).state == "on" and hass.states.get(P).attributes["paused_count"] == 0
    await _call(hass, "switch", "turn_off", {"entity_id": P})
    assert hass.states.get(P).state == "off" and not h.reader.is_on(A) and not h.reader.is_on(B)
    # paused already, Pause again is no error (it holds what it held)
    await h.gw.action("automation", "turn_on", {"entity_id": [A, B]})
    await _look(h)
    await _call(hass, "switch", "turn_on", {"entity_id": P})
    await _call(hass, "switch", "turn_on", {"entity_id": P})
    assert hass.states.get(P).state == "on" and hass.states.get(P).attributes["paused_count"] == 2


async def test_an_automation_added_while_paused_is_counted_and_paused_stays_the_boards_word(hass, tmp_path):
    """(rc11, choice 5) An automation added to a paused function is held off with the rest, and comes on with them."""
    h = await _home(hass, tmp_path)
    await _call(hass, "switch", "turn_on", {"entity_id": P})
    extra = await _add_auto(h)
    await soon(h)
    await _look(h)
    s = hass.states.get(S)
    assert not h.reader.is_on(extra) and s.state == "paused" and hass.states.get(P).state == "on"
    assert (s.attributes["automations"], s.attributes["on"], s.attributes["off"], s.attributes["unavailable"]) == (3, 0, 3, 0)
    await _call(hass, "switch", "turn_off", {"entity_id": P})
    assert h.reader.is_on(extra) and h.reader.is_on(A)


# ---------- A4: one unavailable is said


async def test_all_on_is_never_said_with_one_unavailable(hass, tmp_path):
    h = await _home(hass, tmp_path)
    hass.states.async_set(B, "unavailable")
    await _look(h)
    s = hass.states.get(S)
    assert s.state == "some_unavailable" and (s.attributes["automations"], s.attributes["on"], s.attributes["off"], s.attributes["unavailable"]) == (2, 1, 0, 1)
    assert "some_unavailable" in s.attributes["options"]
    hass.states.async_set(A, "unavailable")
    await _look(h)
    assert hass.states.get(S).state == "unknown"  # (none of them known)


# ---------- A5: what the mode can't do isn't offered


async def test_organize_only_offers_no_version_to_choose_and_no_going_back(hass, tmp_path):
    h = await _home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", mode="queued")
    await h.switch.save(h.label, "Summer")
    assert (await h.switch.apply(h.label, v["id"], attended=False))["ok"]
    await _look(h)
    assert hass.states.get(V).attributes["options"] == ["Winter", "Summer"] and hass.states.get(BACK).state != "unavailable"
    hass.config_entries.async_update_entry(h.entry, options={**h.entry.options, "mode": "organise"})
    await hass.async_block_till_done()
    await _look(h)
    sel = hass.states.get(V)
    assert h.board.mode == "organise" and sel.state == "Winter" and sel.attributes["options"] == ["Winter"] and hass.states.get(BACK).state == "unavailable"
    writes = len(h.gw.log)
    with pytest.raises(HomeAssistantError):
        await _call(hass, "select", "select_option", {"entity_id": V, "option": "Summer"})
    assert len(h.gw.log) == writes and auto_cfg(hass, A).get("mode") is None
    # Pause is Organize only's too
    await _call(hass, "switch", "turn_on", {"entity_id": P})
    assert hass.states.get(P).state == "on"
    hass.config_entries.async_update_entry(h.entry, options={**h.entry.options, "mode": "full"})
    await hass.async_block_till_done()
    await _look(h)
    assert hass.states.get(V).attributes["options"] == ["Winter", "Summer"] and hass.states.get(BACK).state != "unavailable"


async def test_turning_the_entities_off_and_on_keeps_what_a_person_set_on_them(hass, tmp_path):
    h = await _home(hass, tmp_path)
    old = h.reg.async_get(P)
    h.reg.async_update_entity(P, new_entity_id="switch.custom_hold", name="Vacation hold")
    h.reg.async_update_entity(S, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    for flag in (False, True):
        hass.config_entries.async_update_entry(h.entry, options={**h.entry.options, "entities": flag})
        await hass.async_block_till_done()
    got = h.reg.async_get("switch.custom_hold")
    assert got is not None and (got.name, got.device_id, h.reg.async_get(S).disabled_by) == ("Vacation hold", old.device_id, er.RegistryEntryDisabler.USER)


# ---------- A6: Put back's "done" is what Home Assistant runs


async def test_put_back_waits_for_what_it_wrote_to_be_what_runs(hass, tmp_path, monkeypatch):
    from test_putback import _snap, _ticks, pbmod

    h = await make_home(hass, tmp_path)
    sid = await _snap(h)
    await edit_auto(h, "a1", mode="queued")
    waited = []
    real = h.switch.landed

    async def landed(wrote, target):
        waited.append(sorted(wrote))
        await real(wrote, target)

    monkeypatch.setattr(h.switch, "landed", landed)
    pb = h.board.putback
    r = await pb.apply(sid, _ticks(pbmod.public(await pb.plan(sid))))
    assert waited == [[f"automation:{A}"]] and auto_cfg(hass, A).get("mode") is None, (waited, r["rows"])
