"""The runs Home Assistant keeps traces of (0.39.0): one way to them, for everything here that reads one (the record of
each automation's runs in tplwatch.py, what a trigger brought in heard.py). It only reads what the trace integration holds in
memory; nothing is asked of the recorder."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant


def kept_of(hass: HomeAssistant, unique_id: str | None) -> list[list[Any]]:
    """The traces kept of one automation (by its unique ID), as Home Assistant keeps them: so many of each kind, each kind oldest first. Up to 2026.12 all
    runs are one kind; from 2027.1 there is one for each way a run ends, and one for those still going. A trigger that started nothing is no run."""
    from homeassistant.components.trace.const import DATA_TRACE  # noqa: PLC0415

    bucket = (hass.data.get(DATA_TRACE) or {}).get(f"automation.{unique_id}") if unique_id else None
    kinds = getattr(bucket, "buckets", None)
    lists = list(kinds.values()) if kinds is not None else [getattr(bucket, "runs", {})]
    return [runs for one in lists if (runs := [t for t in list(one.values()) if not getattr(t, "not_triggered", False)])]


def runs_of(hass: HomeAssistant, unique_id: str | None) -> list[Any]:
    """All of them, oldest first."""
    return sorted((t for one in kept_of(hass, unique_id) for t in one), key=lambda t: _iso(t.as_short_dict()["timestamp"]["start"]))


def began(trace: Any) -> float | None:
    """When a run began. None for one from before the last restart, which is kept as text."""
    start = trace.as_short_dict()["timestamp"]["start"]
    return start.timestamp() if hasattr(start, "timestamp") else None


def _iso(when: Any) -> str:
    return when.isoformat() if hasattr(when, "isoformat") else str(when)
