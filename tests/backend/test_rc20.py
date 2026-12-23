"""0.38.0rc20: a bug hunt of rc19 and an outside audit of the code around the engine. Each case failed before."""

from __future__ import annotations

from datetime import timedelta

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import async_fire_time_changed

from custom_components.functions_board import snapshots as snapmod, versions as vmod
from custom_components.functions_board.diagnostics import Anonymiser
from custom_components.functions_board.soon import Soon


def _home(n: int) -> dict:
    return {"automation:a": {"cfg": {"alias": f"state {n}"}}}


def _snap(alias: str) -> dict:
    return {"members": ["automation.a"], "items": {"automation.a": {"dom": "automation", "id": "1", "cfg": {"alias": alias}, "on": True}}}


async def test_a_snapshot_found_the_same_again_is_not_the_first_let_go(hass: HomeAssistant) -> None:
    """A home back in a state it was in before (a version switched back to): the snapshot handed out as how things
    were before this change is the old one. It was still the oldest by its place, so the next snapshot pushed it
    out, with older states kept."""
    snaps = snapmod.Snapshots(hass)
    await snaps.set_policy(keep_write=3)
    ids = [(await snaps.take("u", "write", "", "", "edit", _home(n)))[0]["id"] for n in range(3)]
    cover, stored, why = await snaps.take("u", "write", "", "", "switch", _home(0))
    assert why is None and not stored and cover["id"] == ids[0]
    await snaps.take("u", "write", "", "", "edit", _home(9))
    kept = [m["id"] for m in await snaps.metas()]
    assert ids[0] in kept and ids[1] not in kept and len(kept) == 3, "the one just found the same is kept; the least lately used goes"
    assert (await snaps.get(ids[0]))["items"] == _home(0)


async def test_saved_versions_and_automatic_saves_have_a_limit_each(hass: HomeAssistant, monkeypatch) -> None:
    """A person's save is never refused for the automatic saves, nor an automatic one for a person's; saving over an
    automatic save makes it a person's only while there is room among those."""
    monkeypatch.setattr(vmod, "MAX_VERSIONS", 2)
    monkeypatch.setattr(vmod, "MAX_AUTO_VERSIONS", 2)
    vs = vmod.Versions(hass)
    autos = [(await vs.add("f", f"auto {i}", "", "u", _snap(f"a{i}"), auto=True))[0] for i in range(2)]
    for i in range(2):
        v, why = await vs.add("f", f"mine {i}", "", "u", _snap(f"m{i}"))
        assert why is None, "two automatic saves take no room from a person's"
    assert (await vs.add("f", "mine 2", "", "u", _snap("m2")))[1] == "too_many"
    v, why = await vs.add("f", "auto 2", "", "u", _snap("a2"), auto=True)
    names = [x["name"] for x in vs.list("f")]
    assert why is None and names == ["auto 1", "mine 0", "mine 1", "auto 2"], "the oldest automatic one gives way, no other"
    assert (await vs.overwrite("f", autos[1]["id"], "u", _snap("x"), "p"))[1] == "too_many"
    assert vs.auto_room("f") and not vs.auto_room("f", {x["id"] for x in vs.list("f")})


async def test_a_label_that_is_a_plain_word_is_a_stand_in_in_the_pause_facts_too(hass: HomeAssistant) -> None:
    """A function labelled home (or tv) can't be known by its text, so it is stood in for by its place: under
    pause_facts' functions it stood as itself, and as its stand-in everywhere else."""
    out = Anonymiser(hass).anonymise({"board": {"layouts": {"home": {}, "tv": {}}}, "pause_facts": {"functions": {"home": {"holds": []}, "tv": {"holds": []}}}})
    assert set(out["pause_facts"]["functions"]) == set(out["board"]["layouts"]) and not {"home", "tv"} & set(out["pause_facts"]["functions"])


async def test_a_look_put_off_comes_within_its_limit(hass: HomeAssistant) -> None:
    """Asked again every few seconds for good, a look still comes, at most `most` after the first ask."""
    looks: list[int] = []
    soon = Soon(hass, 10, 30, lambda: looks.append(1))
    now = dt_util.utcnow()
    for i in range(12):
        soon.ask()
        now += timedelta(seconds=5)
        async_fire_time_changed(hass, now)
        await hass.async_block_till_done()
    assert looks, "put off at every ask, it never came"
    soon.cancel()
    assert not soon.waiting


# ---- 0.38.0rc21: an outside bug hunt of the whole repository


async def test_put_back_leaves_board_data_a_board_saved_meanwhile() -> None:
    """A board adds a function while Put back takes its snapshot first: the list as the review saw it was written
    over that, with a row saying done."""
    from contextlib import asynccontextmanager  # noqa: PLC0415
    from types import SimpleNamespace  # noqa: PLC0415
    from unittest.mock import AsyncMock, patch  # noqa: PLC0415

    from custom_components.functions_board import BoardData  # noqa: PLC0415
    from custom_components.functions_board.putback import PutBack, step_sig  # noqa: PLC0415

    b = BoardData(store=None, data={"functions": ["a"], "layouts": {}})

    @asynccontextmanager
    async def batch(cause):
        b.data = {**b.data, "functions": ["a", "garage"]}
        b.fn_rev += 1
        yield

    reader = SimpleNamespace(ents=lambda: [], stored=AsyncMock(), functions=lambda: list(b.data["functions"]))
    pb = PutBack(None, lambda: b, SimpleNamespace(batch=batch), reader)
    pb._target = AsyncMock(return_value={"board:data": {"functions": ["kitchen"], "layouts": {}}})
    pb._now = AsyncMock(side_effect=lambda: {"board:data": {"functions": list(b.data["functions"]), "layouts": {}}})
    steps = await pb.plan("s")
    with patch.object(BoardData, "notify"), patch.object(BoardData, "save"):
        res = await pb._apply_now("s", {s["key"]: step_sig(s) for s in steps})
    assert b.data["functions"] == ["a", "garage"], "what the other board saved is still there"
    row = next(r for r in res["rows"] if r["key"] == "board:data")
    assert row["state"] != "done" and row["code"] == "changed", row


def test_labels_made_again_in_a_chain_each_go_where_they_belong() -> None:
    """Label a comes back as b and b as c (renamed, then made again from their names): b's place is being left, so a
    is no clash. Decided one at a time, a's function stayed under an id no label has."""
    from custom_components.functions_board.engine import label_moves  # noqa: PLC0415

    assert label_moves(["a", "b"], {"a": "b", "b": "c"}) == ({"a": "b", "b": "c"}, [])
    assert label_moves(["a", "b"], {"a": "b", "b": "a"}) == ({"a": "b", "b": "a"}, []), "a swap"
    assert label_moves(["a", "x"], {"a": "x"}) == ({}, ["a"]), "held by one that stays: both kept where they are"
    assert label_moves(["a", "b", "x"], {"a": "b", "b": "x"}) == ({}, ["a", "b"]), "... and so is what waited for its place"
    assert label_moves(["a", "b"], {"a": "z", "b": "z"}) == ({"a": "z"}, ["b"]), "two for one place: the first"


def test_a_version_named_as_no_value_is_shown_apart() -> None:
    """A version named "unknown" or "unavailable" is not the select's bare state: that word is Home Assistant's own
    for no value at all."""
    from custom_components.functions_board.entities import option_names  # noqa: PLC0415

    vs = [{"id": "1234abcd", "name": "unknown"}, {"id": "5678abcd", "name": "Unavailable"}, {"id": "9999abcd", "name": "Winter"}]
    assert option_names(vs, None) == {"unknown (1234)": "1234abcd", "Unavailable (5678)": "5678abcd", "Winter": "9999abcd"}


def test_the_forms_first_choice_is_the_functions_own_setting() -> None:
    """(0.38.0rc22) The action's form always sends what to do with what the version doesn't have; its first choice,
    as_set, is the function's own setting, as when the field is left out."""
    from custom_components.functions_board.const import EXTRA_CHOICES  # noqa: PLC0415
    from custom_components.functions_board.services import MAKE_ACTIVE_SCHEMA  # noqa: PLC0415

    got = MAKE_ACTIVE_SCHEMA({"function": "porch", "version": "Winter", "not_in_version": "as_set"})
    assert got["not_in_version"] not in EXTRA_CHOICES, "anything that isn't a choice falls back to the function's setting"


def test_a_blueprint_inputs_are_read_where_an_older_home_assistant_keeps_them() -> None:
    """(rc24, found by the weekly run on the oldest Home Assistant supported) Before 2026.12 the entity keeps what its
    blueprint was filled in with under a name of its own: not read, a function with such a piece couldn't be saved."""
    from types import SimpleNamespace

    import pytest

    from custom_components.functions_board.reader import Reader, Unread

    old = SimpleNamespace(entity_id="automation.porch", referenced_blueprint="motion.yaml", _raw_blueprint_inputs={"use_blueprint": {"path": "motion.yaml", "input": {"light": "light.porch"}}})
    assert Reader._inputs(old) == old._raw_blueprint_inputs
    now = SimpleNamespace(entity_id="automation.porch", referenced_blueprint="motion.yaml", raw_blueprint_inputs={"use_blueprint": {"path": "motion.yaml"}})
    assert Reader._inputs(now) == now.raw_blueprint_inputs
    assert Reader._inputs(SimpleNamespace(entity_id="automation.plain")) is None
    with pytest.raises(Unread):
        Reader._inputs(SimpleNamespace(entity_id="automation.porch", referenced_blueprint="motion.yaml"))
