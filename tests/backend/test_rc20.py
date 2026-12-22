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
