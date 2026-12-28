"""Two tellings of the same things, paired (0.39.0b11). Pure.

Home Assistant says of one run in several places (its event as it begins, the trace of it, the recorder), each with a time of
its own, a little apart. Which of one telling is which of the other is worked out here alone (the page's twin is
`frontend/lib/pairs.js`): what names it first, where both know that; then one to one, the nearest in time first. What is left over
has no other telling, and stays by itself. Each place used to take the first within two seconds: two runs a second and a half
apart were both given how the first of them ended, so one failure was told as none, or as two.
"""

from __future__ import annotations

from collections.abc import Sequence


def pair_up(these: Sequence[tuple[float, str | None]], those: Sequence[tuple[float, str | None]], near: float) -> dict[int, int]:
    """What each of two tells, as (when, what names it or None): {place in these: place in those}, each place at most once.
    near: how far apart two tellings of one thing can be, in the times' own unit."""
    out: dict[int, int] = {}
    named: dict[str, int] = {}
    for j, (_t, name) in enumerate(those):
        if name:
            named.setdefault(name, j)
    for i, (_t, name) in enumerate(these):
        if name and (j := named.pop(name, None)) is not None:
            out[i] = j
    taken = set(out.values())
    # (two with names that differ are two things, however close)
    left = sorted((abs(t - u), i, j) for i, (t, name) in enumerate(these) if i not in out
                  for j, (u, other) in enumerate(those) if j not in taken and abs(t - u) <= near and not (name and other))
    for _apart, i, j in left:
        if i not in out and j not in taken:
            out[i] = j
            taken.add(j)
    return out
