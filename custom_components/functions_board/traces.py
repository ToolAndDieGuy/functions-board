"""The runs Home Assistant keeps traces of (0.39.0): one way to them, for everything here that reads one (the record of
each automation's runs in tplwatch.py, what a trigger brought in heard.py). It only reads what the trace integration holds in
memory; nothing is asked of the recorder."""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant


def runs_of(hass: HomeAssistant, unique_id: str | None) -> list[Any]:
    """The traces kept of one automation (by its unique ID), oldest first; one of a trigger that started nothing is left out."""
    from homeassistant.components.trace.const import DATA_TRACE  # noqa: PLC0415

    bucket = (hass.data.get(DATA_TRACE) or {}).get(f"automation.{unique_id}") if unique_id else None
    return [t for t in list(getattr(bucket, "runs", {}).values()) if not getattr(t, "not_triggered", False)]
