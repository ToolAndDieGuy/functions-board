"""Fixtures for the backend tests (Home Assistant's own pytest-homeassistant, which loads itself). Run from the repo
root: sh tests/run.sh --only backend
"""

from __future__ import annotations

import pytest

# import this repo's custom_components first, before the plugin's own testing_config shadows it
import custom_components  # noqa: F401


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Load the integration from custom_components/ in this repo."""
    return
