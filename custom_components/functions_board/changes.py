"""What happened to a function, said for Home Assistant (0.38.0, step 3): a version made active, saved or deleted; a
switch that failed; the function paused, resumed or edited. Each function's Changes event entity (event.py) hears
these and passes them on, with who asked and why, for automations to react to.

They are said where they happen: the engine (switching.py) for a switch and a save, the board's command for a
version deleted, and the entities' own model (entities.py) for Pause and Resume (whoever wrote the layout: a board
or Home Assistant) and for an edit (the function's fingerprint changed with no switch). Nothing here changes Home
Assistant.
"""

from __future__ import annotations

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
KINDS: Final = (MADE_ACTIVE, SAVED, DELETED, PAUSED, RESUMED, FAILED, EDITED)


def _paused(layout: Any) -> list[Any]:
    paused = layout.get("paused") if isinstance(layout, dict) else None
    return paused if isinstance(paused, list) else []


@callback
def paused_or_resumed(hass: HomeAssistant, label: str, was: Any, now: Any, by: str | None) -> None:
    """Pause and Resume, as a function's layout records them (whoever wrote it, a board or Home Assistant): the list
    of what Pause turned off begun (paused) or let go (resumed). Called where a layout is written."""
    before, after = _paused(was), _paused(now)
    if bool(before) != bool(after):
        said(hass, label, PAUSED if after else RESUMED, by=by or None, count=len(after or before))


@callback
def said(hass: HomeAssistant, label: str, kind: str, **data: Any) -> None:
    """Tell whoever listens that this happened to a function (label: its label id). data: who asked (by), the
    version's name (version), why it failed (code, why), how many (count); only what is known."""
    async_dispatcher_send(hass, SIGNAL_CHANGE, {"label": label, "kind": kind, **{k: v for k, v in data.items() if v is not None}})
