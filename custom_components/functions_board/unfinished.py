"""(0.38.0rc18) An automation that is being made again, and isn't finished, says so itself.

Making one again takes several steps (its config, its labels, whether it is on), and Home Assistant can refuse any of
them. Until all are done it is off, by a config of its own with `initial_state: false` and a note in its description:
what a person reads in Home Assistant, and, in brackets, what the board reads: the kept copy it is made from, and the
labels it is made for. Its real config is saved last. So one is unfinished exactly while it has the note.

Nothing else is kept of it, anywhere. The note goes when the automation is deleted, isn't there on another made under
the same id or with the same entity id, and comes through a restart, or the integration being turned off, with it.
(0.38.0rc16 and rc17 kept a record beside it, and two reviews found ways for the two to come apart.)"""

from __future__ import annotations

from collections.abc import Iterable
import re
from typing import Any

NOTE = (
    "Functions Board is making this automation again and hasn't finished, so it stays off. Try again from the board. "
    "Or, to keep it as it is, delete this note and set initial_state."
)
_READ = re.compile(r"\[functions_board:unfinished:([0-9a-f]{32}|-):([^\]\s]*)\]")


def marked(cfg: dict[str, Any], of: str | None, needs: Iterable[str]) -> dict[str, Any]:
    """A config as it is while what it is for is being made: off, and saying so."""
    own = cfg.get("description")
    note = f"{NOTE} [functions_board:unfinished:{of or '-'}:{','.join(dict.fromkeys(needs))}]"
    return {**cfg, "description": f"{own}\n\n{note}" if isinstance(own, str) and own else note, "initial_state": False}


def read(cfg: Any) -> dict[str, Any] | None:
    """What the note of an unfinished one says: {of: the kept copy, or None, needs: [label]}. None: it has none."""
    text = cfg.get("description") if isinstance(cfg, dict) else None
    if not isinstance(text, str) or (m := _READ.search(text)) is None:
        return None
    return {"of": None if m[1] == "-" else m[1], "needs": [x for x in m[2].split(",") if x]}
