"""Templates of simulated runs, rendered together (0.39.0b12, render.py and functions_board/template_render)."""

from __future__ import annotations

import time
from unittest.mock import patch

from homeassistant.core import HomeAssistant
from homeassistant.helpers.template import Template
from homeassistant.setup import async_setup_component
import pytest

from custom_components.functions_board import render


async def test_each_with_its_own_variables(hass: HomeAssistant, caplog: pytest.LogCaptureFixture) -> None:
    """Values as they are, an error where it is one, and nothing in Home Assistant's log."""
    one = render.Renderer(hass)
    rows = await one.render("{% set k = 10 %}", ["{{ a + k }}", "{{ a.b.c }}", "{{ {'x': [a, 1.5]} }}", "{{ missing }}|", "{{ 1 / a }}", "{{ a +"],
                            [{"t": 0, "v": {"a": 1}}, {"t": 0, "v": {"a": 2}}, {"t": 1, "v": {"a": 1}}, {"t": 2, "v": {"a": 3}}, {"t": 3, "v": {}}, {"t": 4, "v": {"a": 0}}, {"t": 5, "v": {}}, {"t": 9, "v": {}}])
    assert [r.get("r") for r in rows] == [11, 12, None, {"x": [3, 1.5]}, "|", None, None, None]
    assert ["e" in r for r in rows] == [False, False, True, False, False, True, True, True]
    assert "ZeroDivisionError" in rows[5]["e"] or "division" in rows[5]["e"]
    assert not [r for r in caplog.records if "emplate" in r.getMessage()]


async def test_a_text_is_compiled_once(hass: HomeAssistant) -> None:
    """A text asked for again is the one kept, tried in a worker the first time only; one that is slow, each time; the oldest go."""
    one = render.Renderer(hass)
    tried: list[str] = []
    will = Template.async_render_will_timeout

    async def count(self, *a, **k):
        tried.append(self.template)
        return await will(self, *a, **k)

    with patch.object(Template, "async_render_will_timeout", count):
        for n in range(5):
            assert (await one.render("", ["{{ n * 2 }}"], [{"t": 0, "v": {"n": n}}] * 3))[2] == {"r": n * 2}
        assert len(tried) == 1
        with patch.object(render, "SLOW", -1):
            await one.render("", ["{{ n * 3 }}"], [{"t": 0, "v": {"n": 1}}] * 3)
        assert len(tried) == 4
    with patch.object(render, "KEEP", 3):
        await one.render("", [f"{{{{ {n} }}}}" for n in range(6)], [{"t": n, "v": {}} for n in range(6)])
    assert len(one._texts) == 3


async def test_one_that_takes_too_long_is_refused(hass: HomeAssistant) -> None:
    """It is stopped in its worker, and said to be late: another time it may not be."""
    with patch.object(render, "RENDER_SECS", 0.2):
        began = time.monotonic()
        rows = await render.Renderer(hass).render("", ["{% for a in range(99999) %}{% for b in range(99999) %}{% endfor %}{% endfor %}", "{{ 1 }}"], [{"t": 0, "v": {}}, {"t": 1, "v": {}}])
    assert rows[0].get("late") and "maximum execution time" in rows[0]["e"] and rows[1] == {"r": 1}
    assert time.monotonic() - began < 5


async def test_an_answer_is_told_in_the_zone_it_was_asked_in(hass: HomeAssistant) -> None:
    """0.39.0b13 (an outside audit, C01): once the home's zone is another, there is no answer, and none a page would keep; one changed
    while a template was tried in a worker is one of these. A page from before says no zone, and is answered as it was."""
    await hass.config.async_set_time_zone("America/New_York")
    one, text, item = render.Renderer(hass), "{{ as_local(as_datetime('2026-01-12T09:50:00Z')).hour }}", [{"t": 0, "v": {}}]
    assert await one.render("", [text], item, "America/New_York") == [{"r": 4}]
    await hass.config.async_set_time_zone("UTC")
    lost = await one.render("", [text], item, "America/New_York")
    assert lost[0]["why"] == "zone" and lost[0]["late"] is True and "r" not in lost[0]
    assert await one.render("", [text], item, "UTC") == await one.render("", [text], item) == [{"r": 9}]
    will = Template.async_render_will_timeout

    async def moves(self, *a, **k):
        await hass.config.async_set_time_zone("America/New_York")
        return await will(self, *a, **k)

    with patch.object(Template, "async_render_will_timeout", moves):
        assert (await one.render("", [text + " "], item, "UTC"))[0].get("why") == "zone"


async def test_the_command(hass: HomeAssistant, hass_ws_client, hass_read_only_access_token: str) -> None:
    """Asked by the board; not by one who isn't an administrator, nor more than its most at once."""
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/template_render", "templates": ["{{ a + 1 }}"], "items": [{"t": 0, "v": {"a": 1}}]})
    got = await ws.receive_json()
    assert got["success"] and got["result"] == {"rows": [{"r": 2}]}
    await ws.send_json_auto_id({"type": "functions_board/template_render", "templates": ["{{ 1 }}"], "items": [{"t": 0, "v": {}}], "tz": "Asia/Tokyo"})
    assert (await ws.receive_json())["result"]["rows"][0]["why"] == "zone"
    await ws.send_json_auto_id({"type": "functions_board/template_render", "templates": ["{{ 1 }}"], "items": [{"t": 0, "v": {}}] * (render.MAX_ITEMS + 1)})
    assert not (await ws.receive_json())["success"]
    other = await hass_ws_client(hass, hass_read_only_access_token)
    await other.send_json_auto_id({"type": "functions_board/template_render", "templates": ["{{ 1 }}"], "items": []})
    assert (await other.receive_json())["error"]["code"] == "unauthorized"
