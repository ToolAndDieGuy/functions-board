"""Which version of an automation or a script the home had, at a moment (0.39.0b16, an outside review).

That one was running, when it was started and that it was done by then is so of the version there was, and of no other. So whoever hands any of that on
says of which version it is: the sandbox (bench/host.py), of what a scenario begins with. Two know it: Home Assistant, of the one it runs now, which it has
had for as long as its entity has been as it is (one loaded again with another config is set up anew); and the board's own list of what was changed
(fnlog.py), of those before."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from typing import Any

from homeassistant.core import HomeAssistant

from .bench.marks import mark_of
from .fnlog import FunctionLog
from .reader import steps_now

# what it does isn't in these
WORDS = ("alias", "description", "id", "initial_state")


def version(cfg: Mapping[str, Any]) -> str:
    """The mark of what it does: another when any of that is."""
    return str(mark_of({k: v for k, v in cfg.items() if k not in WORDS}))


class AsRun:
    """The versions there were."""

    def __init__(self, hass: HomeAssistant, log: Callable[[], FunctionLog | None] = lambda: None) -> None:
        self.hass, self._log = hass, log

    async def at(self, eid: str, then: float) -> dict[str, Any] | None:
        """The one it had then. None: nobody can say."""
        now, st = steps_now(self.hass, eid), self.hass.states.get(eid)
        if now is not None and st is not None and st.last_changed_timestamp <= then:
            return now
        cfg = await log.config_at(eid, then) if (log := self._log()) is not None else None
        # (one made from a blueprint is kept as what it was made from: which steps those were then, nobody can say)
        return None if cfg is None or "use_blueprint" in cfg else cfg

    async def of(self, eid: str, mark: str) -> dict[str, Any] | None:
        """The one with this mark. None: nobody has it any more."""
        if (now := steps_now(self.hass, eid)) is not None and version(now) == mark:
            return now
        for cfg in await log.configs(eid) if (log := self._log()) is not None else ():
            if version(cfg) == mark:
                return cfg
        return None
