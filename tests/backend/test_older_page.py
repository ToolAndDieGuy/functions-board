"""A page left open over an update goes on asking in its own version's words (0.39.0b11).

What the pages of the versions before send is kept in fixtures/commands.json: every key of every command, and whether it must be
there, as that version's own integration took them. To add a version, in a worktree of its tag with this file and that one copied
into it: `FB_COMMANDS_OF=0.39.0b10 python -m pytest tests/backend -k pages_before`, then copy commands.json back."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
import voluptuous as vol

COMMANDS = Path(__file__).parent / "fixtures" / "commands.json"


def _keys(schema: Any, at: str = "") -> dict[str, bool]:
    """Every key a message can have, by its place ("rows.id"), and whether it must be there."""
    if isinstance(schema, vol.Schema):
        return _keys(schema.schema, at)
    out: dict[str, bool] = {}
    if isinstance(schema, dict):
        for key, value in schema.items():
            name = key.schema if isinstance(key, vol.Marker) else key
            here = f"{at}.{name}" if at else str(name)
            if isinstance(name, str):
                out[here] = isinstance(key, vol.Required) and isinstance(key.default, vol.Undefined)
            out.update(_keys(value, here if isinstance(name, str) else at))
    elif isinstance(schema, list | tuple | set | vol.All | vol.Any):
        for one in getattr(schema, "validators", schema):
            out.update(_keys(one, at))
    return out


def _above(key: str) -> str:
    return key.rpartition(".")[0]


def _refused(then: dict[str, bool], now: dict[str, bool]) -> list[str]:
    """What of a message as it was then isn't taken now: a key nobody knows any more, one asked for that it didn't have (inside
    another only where that one was sent)."""
    return [f"{k} isn't known" for k in then if k not in now and (not _above(k) or any(_above(x) == _above(k) for x in now))] + [
        f"{k} is asked for" for k, must in now.items() if must and not then.get(k) and (not _above(k) or _above(k) in then)
    ]


async def test_what_the_pages_before_send_is_still_taken(hass: HomeAssistant) -> None:
    """A message with something in it that is no longer known, or without something asked for since, is an error in Home Assistant's
    log each time the open page sends it: this version did that, of how checks came out, until its own update was tried. What is new
    in a message may be left out, and is answered as what it then is; or the command gets a name of its own."""
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    await hass.async_block_till_done()
    now = {kind: {k: v for k, v in _keys(schema).items() if k not in ("id", "type")} for kind, (_handler, schema) in hass.data["websocket_api"].items() if kind.startswith("functions_board/")}
    assert len(now) > 20
    if of := os.environ.get("FB_COMMANDS_OF"):
        COMMANDS.write_text(json.dumps({**json.loads(COMMANDS.read_text()), of: now}, sort_keys=True).replace('}, "', '},\n "') + "\n")
        return
    assert now["functions_board/checks"] == {"label": False} and now["functions_board/check_results"]["rows.of"], "the keys inside are read too"
    # (a command that is gone is no error: such a page is told there is none, which isn't logged)
    kept = json.loads(COMMANDS.read_text())
    assert len(kept) > 1
    wrong = [f"{version}: {kind}: {what}" for version, commands in kept.items() for kind, then in commands.items() if kind in now for what in _refused(then, now[kind])]
    assert not wrong, wrong


def test_what_makes_a_message_refused() -> None:
    """The rule itself, on shapes made up for it."""
    then = _keys(vol.Schema({vol.Required("label"): str, vol.Optional("of"): dict, vol.Required("rows"): vol.All([{vol.Required("id"): str}], vol.Length(min=1))}))
    assert then == {"label": True, "of": False, "rows": True, "rows.id": True}
    same = {**then, "client": False, "more": False, "more.id": True}
    assert _refused(then, same) == [], "a new key that may be left out, and what one of those must have when it is there"
    assert _refused(then, {**then, "sets": True, "rows.with": True}) == ["sets is asked for", "rows.with is asked for"]
    assert _refused(then, {**then, "of": True}) == ["of is asked for"], "one that could be left out"
    assert _refused(then, {k: v for k, v in then.items() if k != "of"}) == ["of isn't known"]
    assert _refused(then, {"label": True, "of": False, "rows": True}) == [], "any row is taken now"
    assert _refused(then, {**{k: v for k, v in then.items() if k != "rows.id"}, "rows.key": False}) == ["rows.id isn't known"]
