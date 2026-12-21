"""An outside recheck of 0.38.0rc3 (D01 to D08), as cases: each says what should happen, fixed in 0.38.0rc4.
`test_undo_disabled`, `test_unrelated` and the `states('light.gate')` form are its controls: they passed before too.
(D01 is the board's: tests/board/regress.test.js, "0.38.0rc4 As saved …".)"""

import pytest
from homeassistant.helpers import entity_registry as er
from custom_components.functions_board.gateway import Refused
from fb_home import make_home, edit_auto, auto_cfg
from test_rc1_review import A, B
from test_switching import _add_auto


async def replace_light(h, key):
    h.reg.async_update_entity("light." + key, new_entity_id="light.original")
    h.hass.states.async_remove("light." + key)
    await h.hass.async_block_till_done()
    other = h.reg.async_get_or_create("light", "demo", "new", suggested_object_id=key)
    assert other.entity_id == "light." + key
    h.hass.states.async_set("light." + key, "off")


async def test_undo_dependent(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    kid = (await h.switch.delete_item(A, cause="item", label=h.label))["kept"]
    await hass.async_block_till_done()
    await replace_light(h, "porch")
    try:
        r = await h.switch.restore_kept(kid)
    except Refused:
        r = None
    await hass.async_block_till_done()
    cfg = await h.reader.stored("automation", "a1")
    assert h.kept.get(kid) and not cfg, (
        r and r["ok"],
        cfg and cfg.get("actions"),
        h.reader.is_on(A),
    )


@pytest.mark.parametrize(
    "expr",
    ["states.light.gate.state", "states.light['gate'].state", "states('light.gate')"],
)
async def test_outside_template(hass, tmp_path, expr):
    h = await make_home(hass, tmp_path)
    gate = h.reg.async_get_or_create(
        "light", "demo", "gate", suggested_object_id="gate"
    )
    assert not gate.labels
    hass.states.async_set("light.gate", "on")
    await edit_auto(
        h,
        "a1",
        conditions=[
            {"condition": "template", "value_template": "{{ " + expr + " == 'on' }}"}
        ],
    )
    v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", conditions=[])
    await replace_light(h, "gate")
    try:
        r = await h.switch.apply(h.label, v["id"], attended=False)
    except Refused:
        r = None
    await hass.async_block_till_done()
    assert not auto_cfg(hass, A)["conditions"], (
        r and r["ok"],
        auto_cfg(hass, A)["conditions"],
    )


@pytest.mark.parametrize("recreate", [True, False])
async def test_version_initial(hass, tmp_path, recreate):
    h = await make_home(hass, tmp_path)
    await edit_auto(h, "a2", initial_state=False)
    await h.gw.action("automation", "turn_on", {"entity_id": B})
    assert h.reader.is_on(B)
    v = await h.switch.save(h.label, "Winter")
    if recreate:
        await h.switch.delete_item(B, cause="item", label=h.label)
    else:
        await edit_auto(h, "a2", initial_state=True)
        assert h.reader.is_on(B)
    await hass.async_block_till_done()
    r = await h.switch.apply(h.label, v["id"], attended=False)
    await hass.async_block_till_done()
    assert r["ok"] and h.reader.is_on(B) is True, (r["rows"], h.reader.is_on(B))


async def test_undo_disabled(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    h.reg.async_update_entity(A, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    assert not hass.states.get(A)
    try:
        kid = (await h.switch.delete_item(A, cause="item", label=h.label))["kept"]
    except Refused:
        return
    await hass.async_block_till_done()
    r = await h.switch.restore_kept(kid)
    await hass.async_block_till_done()
    assert h.reg.async_get(
        A
    ).disabled_by == er.RegistryEntryDisabler.USER and not hass.states.get(A), (
        r["ok"],
        h.reader.is_on(A),
        bool(h.kept.get(kid)),
    )


async def test_unrelated(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    x = await _add_auto(
        h,
        "a9",
        {"alias": "Elsewhere", "initial_state": False, "triggers": [], "actions": []},
        label=False,
    )
    await h.gw.action("automation", "turn_on", {"entity_id": x})
    v = await h.switch.save(h.label, "Winter")
    h.reg.async_update_entity(A, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    assert h.reader.is_on(x)
    r = await h.switch.apply(h.label, v["id"], attended=False)
    await hass.async_block_till_done()
    assert h.reader.is_on(x), (r["ok"], h.reader.is_on(x))


async def test_changes_during_snapshot(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", actions=[])
    old = h.gw.before
    swaps = []

    async def change(cause):
        if old:
            await old(cause)
        if cause == "version.restore" and not swaps:
            swaps.append(True)
            await replace_light(h, "porch")

    h.gw.before = change
    try:
        r = await h.switch.apply(h.label, v["id"], attended=False)
    except Refused:
        r = None
    await hass.async_block_till_done()
    assert swaps and not auto_cfg(hass, A)["actions"], (
        r and r["ok"],
        auto_cfg(hass, A)["actions"],
    )


async def test_preview_size(hass, tmp_path, monkeypatch):
    from custom_components.functions_board import kept
    from test_entities import _home
    from test_rc1_review import service

    h = await _home(hass, tmp_path)
    await h.switch.save(h.label, "Winter")
    extra = await _add_auto(h)
    _, _, rec = await h.switch._piece_copy(
        extra, h.reader.ent(extra), h.label, "version", ""
    )
    monkeypatch.setattr(kept, "MAX_KEPT_BYTES", h.kept.size_of(rec) + 1)
    p = await service(hass, not_in_version="delete", dry_run=True)
    with pytest.raises(Refused, match="No room"):
        await service(hass, not_in_version="delete")
    assert p["refused"], (p["would"]["delete"], p["refused"])


async def test_saved_off_rewrite(hass, tmp_path):
    h = await make_home(hass, tmp_path)
    await edit_auto(h, "a2", initial_state=True)
    await h.gw.action("automation", "turn_off", {"entity_id": B})
    assert h.reader.is_on(B) is False
    v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a2", initial_state=False)
    assert h.reader.is_on(B) is False
    r = await h.switch.apply(h.label, v["id"], attended=False)
    await hass.async_block_till_done()
    assert r["ok"] and h.reader.is_on(B) is False, (r["rows"], h.reader.is_on(B))


@pytest.mark.parametrize("path", ["version", "snapshot"])
async def test_plain_external(hass, tmp_path, path):
    from test_putback import _snap, _ticks, pbmod

    h = await make_home(hass, tmp_path)
    h.reg.async_update_entity("light.porch", labels=set())
    await hass.async_block_till_done()
    assert "light.porch" not in h.reader.members(h.label)
    if path == "snapshot":
        sid = await _snap(h)
    else:
        v = await h.switch.save(h.label, "Winter")
    await edit_auto(h, "a1", actions=[])
    await replace_light(h, "porch")
    if path == "snapshot":
        pb = h.board.putback
        ticks = _ticks(pbmod.public(await pb.plan(sid)))
        if ticks:
            await pb.apply(sid, ticks)
    else:
        try:
            await h.switch.apply(h.label, v["id"], attended=False)
        except Refused:
            pass
    await hass.async_block_till_done()
    assert not auto_cfg(hass, A)["actions"], auto_cfg(hass, A)["actions"]


async def test_reload_replacement(hass, tmp_path, monkeypatch):
    h = await make_home(hass, tmp_path)
    v = await h.switch.save(h.label, "Winter")
    h.reg.async_update_entity(A, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.async_block_till_done()
    original = h.gw.action
    new = []

    async def action(dom, svc, *args, **kwargs):
        result = await original(dom, svc, *args, **kwargs)
        if dom == "automation" and svc == "reload" and not new:
            await hass.async_block_till_done()
            h.reg.async_update_entity(A, new_entity_id="automation.original")
            await hass.async_block_till_done()
            other = await _add_auto(
                h,
                "a9",
                {
                    "alias": "Porch on",
                    "initial_state": False,
                    "triggers": [],
                    "actions": [],
                },
                label=False,
            )
            assert other == A and h.reader.is_on(A) is False
            new.append(other)
        return result

    monkeypatch.setattr(h.gw, "action", action)
    try:
        r = await h.switch.apply(h.label, v["id"], attended=False)
    except Refused:
        r = None
    await hass.async_block_till_done()
    assert new and h.reader.is_on(A) is False, (
        r and r["ok"],
        h.reg.async_get(A).unique_id,
        h.reader.is_on(A),
    )
