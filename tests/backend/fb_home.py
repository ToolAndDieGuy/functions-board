"""An invented home for the engine's tests (0.38.0): Home Assistant's own automation, script, scene and helper code on
files in a folder of its own, with the integration set up on it and one function, "Porch".

    home = await make_home(hass, tmp_path)
    home.switch / home.reader / home.gw / home.board / home.versions / home.label ("porch")

What it holds, all in the function unless said:
  automation.porch_on   (id a1, on)   motion on → light.porch on, when input_boolean.armed is on
  automation.porch_off  (id a2, on)   motion off for input_number.minutes → light.porch off, and turns input_boolean.armed on
  automation.by_hand    (no id: set up in YAML by hand; not in the function: Home Assistant gives it no registry entry)
  script.chime          (key chime)
  scene.evening         (id s1)
  input_number.minutes  a setting: nothing in the home changes it
  input_boolean.armed   what the function is doing: porch_off changes it
  light.porch, binary_sensor.motion: plain entities with the label
Nothing in it is from a real home.
"""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from typing import Any

from homeassistant import config as conf_util
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er, label_registry as lr
from homeassistant.setup import async_setup_component

from custom_components.functions_board import DATA_KEY

try:  # (what Home Assistant reads its files of automations, scripts and scenes with: `_read(path)` in it. Its config editor from 2027.1, the view of its API before)
    from homeassistant.helpers import config_editor as files
except ImportError:
    from homeassistant.components.config import view as files  # noqa: F401

CONFIG = """
automation: !include automations.yaml
automation by_hand:
  - alias: By hand
    triggers:
      - trigger: event
        event_type: by_hand
    actions: []
script: !include scripts.yaml
scene: !include scenes.yaml
input_boolean:
input_number:
input_text:
input_select:
input_datetime:
counter:
timer:
"""
AUTOS = """
- id: a1
  alias: Porch on
  triggers:
    - trigger: state
      entity_id: binary_sensor.motion
      to: 'on'
  conditions:
    - condition: state
      entity_id: input_boolean.armed
      state: 'on'
  actions:
    - action: light.turn_on
      target:
        entity_id: light.porch
- id: a2
  alias: Porch off
  triggers:
    - trigger: state
      entity_id: binary_sensor.motion
      to: 'off'
      for:
        minutes: "{{ states('input_number.minutes') | int(5) }}"
  actions:
    - action: light.turn_off
      target:
        entity_id: light.porch
    - action: input_boolean.turn_on
      target:
        entity_id: input_boolean.armed
"""
SCRIPTS = """
chime:
  alias: Chime
  sequence:
    - action: light.toggle
      target:
        entity_id: light.porch
"""
SCENES = """
- id: s1
  name: Evening
  entities:
    light.porch:
      state: 'on'
"""
LABEL = "porch"


async def make_home(hass: HomeAssistant, tmp_path: Path) -> SimpleNamespace:
    """The home above, set up, with its function made."""
    (tmp_path / "configuration.yaml").write_text(CONFIG)
    (tmp_path / "automations.yaml").write_text(AUTOS)
    (tmp_path / "scripts.yaml").write_text(SCRIPTS)
    (tmp_path / "scenes.yaml").write_text(SCENES)
    hass.config.config_dir = str(tmp_path)
    # (the plain entities first, with their states: an automation set up after hears no change from them)
    reg = er.async_get(hass)
    reg.async_get_or_create("light", "demo", "porch", suggested_object_id="porch")
    reg.async_get_or_create("binary_sensor", "demo", "motion", suggested_object_id="motion")
    hass.states.async_set("light.porch", "off")
    hass.states.async_set("binary_sensor.motion", "on")
    conf = await conf_util.async_hass_config_yaml(hass)
    for dom in ("http", "config", "input_boolean", "input_number", "input_text", "input_select", "input_datetime", "counter", "timer", "automation", "script", "scene"):
        assert await async_setup_component(hass, dom, conf), dom
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    board = hass.data[DATA_KEY]
    gw = board.gateway
    labels = lr.async_get(hass)
    assert (labels.async_get_label_by_name("Porch") or labels.async_create("Porch")).label_id == LABEL
    minutes = await gw.helper_create("input_number", {"name": "Minutes", "min": 0, "max": 60, "step": 1, "mode": "slider"})
    armed = await gw.helper_create("input_boolean", {"name": "Armed"})
    await hass.async_block_till_done()
    await gw.set_value("input_number.minutes", 7)
    for eid in ("automation.porch_on", "automation.porch_off", "script.chime", "scene.evening", "input_number.minutes", "input_boolean.armed", "light.porch", "binary_sensor.motion"):
        assert reg.async_get(eid) is not None, eid
        reg.async_update_entity(eid, labels={LABEL})
    board.data = {**board.data, "functions": [LABEL], "layouts": {LABEL: {"nodes": {"automation.porch_on": {"x": 10, "y": 20}}, "view": {"z": 1}}}}
    await hass.async_block_till_done()
    return SimpleNamespace(
        hass=hass, path=tmp_path, board=board, gw=gw, reader=board.reader, switch=board.switch, versions=board.versions, kept=board.kept, label=LABEL, reg=reg,
        minutes_id=minutes["id"], armed_id=armed["id"],
    )


def auto_cfg(hass: HomeAssistant, entity_id: str) -> dict[str, Any]:
    """An automation's config as Home Assistant runs it."""
    from homeassistant.helpers.entity_component import DATA_INSTANCES  # noqa: PLC0415

    return dict(hass.data[DATA_INSTANCES]["automation"].get_entity(entity_id).raw_config)


async def edit_auto(home: SimpleNamespace, key: str, **changes: Any) -> None:
    """An automation edited, as Home Assistant's editor would save it."""
    cfg = await home.gw.config_stored("automation", key)
    # (not the engine's own way in, which looks at the pauses first)
    await home.gw._config_save("automation", key, {**cfg, **changes})
    await home.hass.async_block_till_done()


async def soon(home: SimpleNamespace, once: bool = False) -> None:
    """What the reconciler does a moment after something changed outside it, done now."""
    p = home.board.pause
    for _ in range(1 if once else 6):
        if p._later is None:
            break
        p._later()
        p._later = None
        for t in p._tries.values():  # (their time has come)
            t["due"] = 0.0 if t["due"] is not None else None
        await p._reconcile_alone()
        await home.hass.async_block_till_done()


def waiting(home: SimpleNamespace, label: str | None = None) -> list[str]:
    """What waits for a function's pause to end (entity ids)."""
    return home.board.pause.view(label or home.label)["waiting"]


def put_checks(board: Any, label: str, rows: list[dict[str, Any]]) -> dict[str, Any]:
    """One function's saved checks as they are to be, whatever is there (boarddata.change, the only way in)."""
    from custom_components.functions_board.boarddata import change  # noqa: PLC0415

    res = change(board.hub.hass if board.hub else board.reader.hass, board, [{"op": "checks", "label": label, "to": rows}], strict=False)
    assert res["done"], res
    return res


def put_layout(board: Any, label: str, layout: dict[str, Any] | None) -> dict[str, Any]:
    """One function's layout as it is to be, whatever is there."""
    from custom_components.functions_board.boarddata import change  # noqa: PLC0415

    res = change(board.hub.hass if board.hub else board.reader.hass, board, [{"op": "layout", "label": label, "to": layout}])
    assert res["done"], res
    return res
