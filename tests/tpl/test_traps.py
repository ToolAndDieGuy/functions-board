"""Template Studio's traps (0.17.0), held to Home Assistant's own core.

For every "trap_" template of the corpus, the studio finds the trap it's there for, and nowhere else does it find
one it shouldn't. Each trap is what Home Assistant does: the template as written stops with the error the trap says,
or gives the wrong value it says; fixed by the studio, it renders and gives the right one.
"""

from __future__ import annotations

import json
from pathlib import Path
import subprocess

import pytest

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import TemplateError
from homeassistant.helpers import template

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CORPUS = json.loads((HERE / "corpus.json").read_text(encoding="utf-8"))

# trap example: the trap, what Home Assistant does with the template as written (an error, or a value), and what it
# gives fixed
CASES = {
    "trap_filter_binds": ("filter_binds", "0.6665", "0.7"),
    "trap_no_default": ("no_default", TemplateError, "1"),
    "trap_no_default_fn": ("no_default", TemplateError, "0"),
    "trap_text_vs_number": ("text_vs_number", TemplateError, "True"),
    "trap_text_eq_number": ("text_eq_number", "no", "yes"),
    "trap_text_math": ("text_math", TemplateError, "30.0"),
    "trap_text_math_mul": ("text_math", "33", "6.0"),
    "trap_states_dot": ("states_dot", "", "unknown"),
    "trap_states_dot_attr": ("states_dot", TemplateError, "None"),
    "trap_not_a_list": ("not_a_list", TemplateError, "1"),
    "trap_not_a_list_item": ("not_a_list", "", "Porch"),
    "trap_unknown": ("unknown", TemplateError, None),
    "trap_immutable": ("immutable", TemplateError, "1"),
    "trap_limited": ("limited", TemplateError, None),
    "trap_limited_test": ("limited", TemplateError, None),
    "trap_no_entity": ("no_entity", "unknown", None),
    "trap_all_states": ("all_states", "1", None),
    "trap_attr_math": ("attr_math", TemplateError, "0.0"),
    "trap_attr_cmp": ("attr_math", TemplateError, "False"),
    "trap_default_none": ("default_none", TemplateError, "6"),
    "trap_map_default": ("map_default", TemplateError, "1.0"),
    "trap_last_changed": ("last_changed", "True", None),
}
# where the studio may find a trap outside the trap examples, and which
ELSEWHERE = {"precedence": {"filter_binds"}, "attrs": {"states_dot"}, "time": {"last_changed"}}


@pytest.fixture
def traps() -> dict:
    out = subprocess.run(["node", str(HERE / "traps.js")], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def _home(hass: HomeAssistant) -> None:
    hass.states.async_set("sensor.a", "1")
    hass.states.async_set("sensor.b", "0.333")
    hass.states.async_set("sensor.u", "unavailable")
    hass.states.async_set("sensor.t", "25")
    hass.states.async_set("sensor.n", "3")
    hass.states.async_set("light.porch", "on", {"friendly_name": "Porch", "brightness": 180})


def _render(hass: HomeAssistant, text: str, limited: bool = False):
    return template.Template(text, hass).async_render(parse_result=False, limited=limited)


async def test_each_trap_is_what_home_assistant_does(hass: HomeAssistant, traps: dict) -> None:
    _home(hass)
    for key, (trap, before, after) in CASES.items():
        found = {t["id"]: t for t in traps[key]}
        assert trap in found, (key, traps[key])
        limited = key.startswith("trap_limited")
        if before is TemplateError:
            try:
                got = _render(hass, CORPUS[key], limited)
            except TemplateError:
                got = TemplateError
            assert got is TemplateError, (key, got)
        else:
            assert _render(hass, CORPUS[key], limited) == before, key
        fixed = found[trap]["fixed"]
        if after is None:
            assert fixed is None, key
        else:
            assert fixed and _render(hass, fixed, limited) == after, (key, fixed)
    # "every state read": Home Assistant says so too
    info = template.Template(CORPUS["trap_all_states"], hass).async_render_to_info()
    assert info.all_states


async def test_no_trap_where_there_is_none(traps: dict) -> None:
    for key, found in traps.items():
        if key.startswith("trap_"):
            continue
        assert {t["id"] for t in found} == ELSEWHERE.get(key, set()), (key, found)
