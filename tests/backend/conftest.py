"""Fixtures for the backend tests (Home Assistant's own pytest-homeassistant, which loads itself). Run from the repo
root: sh tests/run.sh --only backend
"""

from __future__ import annotations

import asyncio
import contextlib
import os
import subprocess
import threading

import pytest
from homeassistant.core import HomeAssistant

# import this repo's custom_components first, before the plugin's own testing_config shadows it
import custom_components  # noqa: F401


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Load the integration from custom_components/ in this repo."""
    return


@pytest.fixture(autouse=True)
def nothing_of_ours_going_away(caplog: pytest.LogCaptureFixture):
    """(0.39.0b10) What an integration uses that Home Assistant is about to drop it says in its log, once for each place, with the
    integration's name on it and where to report it. Nobody looked: a function taken off had it in people's logs since 2026.12. A
    test in which it says so of ours fails."""
    yield
    said = [r.getMessage() for when in ("setup", "call") for r in caplog.get_records(when) if "custom integration 'functions_board'" in r.getMessage()]
    assert not said, said[0]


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


# how long one test may take (the slowest takes seconds) before the run is ended, saying which it was and what it waits for
TEST_SECONDS = 240


@contextlib.contextmanager
def watchdog(seconds: float, over):  # noqa: ANN001, ANN201
    """over() called when what is inside takes longer than that. Its thread is gone when this ends (after 0.38.1): only
    cancelled, it was still there for a moment, and now and then Home Assistant's own check for what a test leaves behind
    found it."""
    timer = threading.Timer(seconds, over)
    timer.daemon = True
    timer.start()
    try:
        yield timer
    finally:
        timer.cancel()
        timer.join()


def waits_at(task: asyncio.Task) -> str:
    """(0.39.0b16) Where a task waits, from its own code in to what it waits for: get_stack() gives the outermost alone."""
    at, step = [], task.get_coro()
    while step is not None:
        if (frame := getattr(step, "cr_frame", None) or getattr(step, "gi_frame", None)) is not None:
            at.append(f"{frame.f_code.co_filename.rsplit('/', 1)[-1]}:{frame.f_lineno}")
        step = getattr(step, "cr_await", None) or getattr(step, "gi_yieldfrom", None)
    return " > ".join(at)


def processes() -> list[str]:
    """What this run started and is still there (the sandbox's processes), and what each is doing. In a test whose clock is held, no limit on
    waiting for one ever comes up."""
    # (-ww: how wide its lines are is undefined where nobody looks at them, and at 80 there is nothing left of what each is)
    told = subprocess.run(["ps", "-ww", "-eo", "pid,ppid,stat,wchan:24,etimes,args"], capture_output=True, text=True, check=False).stdout.splitlines()  # noqa: S607
    return [line[:200] for line in told if "child.py" in line or f" {os.getpid()} " in line]


@pytest.fixture(autouse=True)
def names_what_hangs(request: pytest.FixtureRequest):  # noqa: ANN201
    """(0.38.0rc25) A test that waits for ever ended the whole suite at its time limit, half an hour later, with no word
    of which it was."""
    loops: list[asyncio.AbstractEventLoop] = []

    def over() -> None:
        capture = request.config.pluginmanager.getplugin("capturemanager")
        capture.suspend_global_capture(in_=True)
        print(f"\nHUNG: {request.node.nodeid} took more than {TEST_SECONDS} s. What was waiting:", flush=True)  # noqa: T201
        for loop in loops:
            for task in asyncio.all_tasks(loop):
                print(f"  {task.get_name()[:80]}: {waits_at(task)}", flush=True)  # noqa: T201
        print("\n".join(processes()), flush=True)  # noqa: T201
        os._exit(3)

    if "event_loop" in request.fixturenames or "hass" in request.fixturenames:
        loops.append(request.getfixturevalue("hass").loop)
    with watchdog(TEST_SECONDS, over):
        yield


@pytest.fixture(autouse=True)
def waiting_inside_the_engine(monkeypatch: pytest.MonkeyPatch) -> None:
    """(0.38.0rc25) A test that puts something in the middle of a piece of the engine's work (an edit made elsewhere
    meanwhile) waits there for Home Assistant to be done with it, while that work holds the engine's lock. Waiting for
    everything, it waited for the engine's other work too (what pause.py does a moment after a change), which waits for
    that lock: for ever, when the moment fell right. From inside the engine's work, only what isn't the engine's is
    waited for. The integration itself never waits so."""
    real = HomeAssistant.async_block_till_done
    ours = "functions_board "

    async def done(self: HomeAssistant, wait_background_tasks: bool = False) -> None:
        me = asyncio.current_task()
        if me is None or not me.get_name().startswith(ours):
            await real(self, wait_background_tasks)
            return
        await asyncio.sleep(0)
        while tasks := [t for t in self._tasks if t is not me and not t.get_name().startswith(ours) and not t.done()]:
            await asyncio.wait(tasks)

    monkeypatch.setattr(HomeAssistant, "async_block_till_done", done)
