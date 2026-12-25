"""Fixtures for the judge's record: Home Assistant's own core, from its own pytest-homeassistant."""

import pytest


@pytest.fixture
def expected_lingering_timers() -> bool:
    """A day ends with its automations still armed (a time trigger's next time): that's expected here."""
    return True
