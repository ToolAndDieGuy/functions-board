"""What happened to a function, said for Home Assistant (0.38.0, step 3): a version made active, saved or deleted; a
switch that failed; the function paused, resumed or edited. Each function's Changes event entity (event.py) hears
these and passes them on, with who asked and why, for automations to react to.

They are said where they happen: the engine (switching.py) for a switch and a save, the board's command for a
version deleted, and the entities' own model (entities.py) for Pause and Resume (whoever wrote the layout: a board
or Home Assistant) and for an edit (the function's fingerprint changed with no switch). Nothing here changes Home
Assistant.
"""

from __future__ import annotations

import time
from typing import Any, Final

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send

SIGNAL_CHANGE: Final = "functions_board_change"
# a snapshot taken or deleted: the board device's Last snapshot
SIGNAL_SNAPSHOT: Final = "functions_board_snapshot"

MADE_ACTIVE: Final = "version_made_active"
SAVED: Final = "version_saved"
DELETED: Final = "version_deleted"
PAUSED: Final = "paused"
RESUMED: Final = "resumed"
FAILED: Final = "switch_failed"
EDITED: Final = "edited"
# (0.38.2) automations that came up otherwise than they were left when Home Assistant started, put back
PUT_RIGHT: Final = "corrected_after_start"
KINDS: Final = (MADE_ACTIVE, SAVED, DELETED, PAUSED, RESUMED, FAILED, EDITED, PUT_RIGHT)


# (0.39.0b5) a version made active in one function rewrote a piece another function has too: the other is about to be
# found edited, and nothing it knows says by what. The switch notes the cause here; whoever finds the edit (the entities'
# model for the Changes event, the function's log for its row) takes it. Kept two minutes: an edit found later is its own
CAUSES: Final = "functions_board_causes"
CAUSE_FOR: Final = 120.0
BY_SWITCH: Final = "by_switch"


@callback
def because(hass: HomeAssistant, label: str, *, function: str, version: str | None, pieces: list[str]) -> None:
    """The function `label` is about to change because `function` made `version` active, which rewrote `pieces` of it."""
    hass.data.setdefault(CAUSES, {})[label] = {"at": time.monotonic(), "function": function, "version": version, "pieces": list(pieces)}


@callback
def cause_of(hass: HomeAssistant, label: str) -> dict[str, Any] | None:
    """Why this function is found edited now, if a switch elsewhere said it would be; None when nothing did, or long ago."""
    c = (hass.data.get(CAUSES) or {}).get(label)
    return c if c and time.monotonic() - c["at"] < CAUSE_FOR else None


@callback
def said(hass: HomeAssistant, label: str, kind: str, **data: Any) -> None:
    """Tell whoever listens that this happened to a function (label: its label id). data: who asked (by), the
    version's name (version), why it failed (code, why), how many (count); only what is known."""
    async_dispatcher_send(hass, SIGNAL_CHANGE, {"label": label, "kind": kind, **{k: v for k, v in data.items() if v is not None}})
