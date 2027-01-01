"""Which version of an automation or a script the home had, at a moment (0.39.0b16, an outside review).

That one was running, when it was started and that it was done by then is so of the version there was, and of no other. So whoever hands any of that on
says of which version it is: the sandbox (bench/host.py), of what a scenario begins with. Two know it: Home Assistant, of the one it runs now, which it has
had for as long as its entity has been as it is (one loaded again with another config is set up anew); and the board's own list of what was changed
(fnlog.py), of those before."""

from __future__ import annotations

from collections.abc import Callable, Mapping
import time
from typing import Any

from homeassistant.core import HomeAssistant

from .bench.marks import mark_of
from .fnlog import SEEN_AFTER, FunctionLog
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
        if (log := self._log()) is None or (cfg := await log.config_at(eid, then)) is None:
            return None
        if "use_blueprint" not in cfg:
            return cfg
        # (one made from a blueprint is kept as what it was made from, with the blueprint's mark: where neither is another since, its steps are the ones it has
        # now. 0.39.2: after every start of Home Assistant nobody could say which they were. Else nobody can)
        if now is None or st is None or time.time() - st.last_changed_timestamp < SEEN_AFTER:
            return None
        was, last = await log.item_at(eid, then), await log.item_at(eid, time.time())
        return now if was and last and was.get("bp") and (was["cfg"], was["bp"]) == (last.get("cfg"), last.get("bp")) else None

    async def of(self, eid: str, mark: str) -> dict[str, Any] | None:
        """The one with this mark. None: nobody has it any more."""
        if (now := steps_now(self.hass, eid)) is not None and version(now) == mark:
            return now
        for cfg in await log.configs(eid) if (log := self._log()) is not None else ():
            if version(cfg) == mark:
                return cfg
        return None
