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


# the suites about the engine's own commands: they get the commands as they are
OWN_READS = {"test_ws_engine", "test_switching"}


@pytest.fixture(autouse=True)
def board_made_snapshots(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch) -> None:
    """(0.38.0) The versions store's tests hand it snapshots of their own making, as a board did before the
    integration read a function itself: in the tests, the three commands take one again (fb_store.py)."""
    if request.module.__name__.rsplit(".", 1)[-1] in OWN_READS:
        return
    from custom_components.functions_board import websocket  # noqa: PLC0415

    import fb_store  # noqa: PLC0415

    real = websocket.async_register

    def register(hass):  # noqa: ANN001, ANN202
        real(hass)
        fb_store.register(hass)

    monkeypatch.setattr(websocket, "async_register", register)
