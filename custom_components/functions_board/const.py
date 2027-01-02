"""Constants for the Functions Board integration."""

from typing import Final

DOMAIN: Final = "functions_board"

PANEL_URL: Final = "functions"
PANEL_TITLE: Final = "Functions"
PANEL_ICON: Final = "mdi:sitemap-outline"
WEBCOMPONENT: Final = "functions-board"
STATIC_URL: Final = "/functions_board_static"
STATIC_V_URL: Final = "/functions_board_static_v"
BOARD_FILE: Final = "functions-board.js"
CARD_LOADER_FILE: Final = "card-loader.js"

STORAGE_KEY: Final = DOMAIN
STORAGE_VERSION: Final = 1
STORAGE_MINOR_VERSION: Final = 2

# dispatcher signal for functions_board/subscribe (v0.3 fired a bus event, which the recorder stored)
SIGNAL_UPDATED: Final = "functions_board_updated"

MAX_DATA_BYTES: Final = 2_000_000
MAX_LAYOUT_BYTES: Final = 200_000
MAX_LABEL_LEN: Final = 100
MAX_CLIENT_LEN: Final = 64
MAX_SOURCES: Final = 500
MAX_NODERED_BYTES: Final = 1_000_000
# (0.39.0b11) which answers the board's sandbox gives (ANSWERS in lib/sandbox/checks.js): another number when the same check on the
# same configurations can come out otherwise than before. How a check came out under another number is no answer any more
CHECK_ANSWERS = 13
# saved sandbox checks (checks.py): decoupled from the 200 KB layout limit. (0.39.0b9) A function's own rules, kept with its
# checks as one record, take none of their places
MAX_CHECKS_PER_FN: Final = 50
MAX_CHECKS_FN_BYTES: Final = 1_000_000
MAX_CHECKS_BYTES: Final = 10_000_000
# (0.39.0b9) the most a check, and a layout, may hold of each of its lists: what the page keeps of them when it reads one
# (lib/limits.js; a static rule holds them equal). More is refused when it is
# written, with the numbers, where it was stored whole and cut short at the next read
CHECK_PARTS_MAX: Final = {"start": 300, "steps": 100, "answers": 50, "expect": 100, "items": 300}
LAYOUT_PARTS_MAX: Final = {"pins": 200, "panel.groups": 50, "panel.presets": 30, "dismissed": 500, "tools": 100}
# (0.39.0b11) the things one run of a check was given, that its answer can come with (GIVEN_MAX there)
MAX_GIVEN: Final = 2000
# (0.39.0b12) among those: the automations and scripts it was handed to begin with, the function's and the check's, as one fingerprint of
# their names. The rest were met on the way. One that left the function is still there, just as it was, so nothing else says that it
# is no part of the scenario any more
ITEMS: Final = "items"
# saved versions of functions (versions.py): one snapshot, how many per function, all of them together
# (0.38.0) 2.5 MB: a version keeps the function's saved checks too (themselves up to 1 MB)
MAX_VERSION_BYTES: Final = 2_500_000
# (rc20) a function keeps at most this many versions a person saved, and beside them this many automatic saves (the
# oldest of those give way to a new one): neither takes the other's room
MAX_VERSIONS: Final = 30
MAX_AUTO_VERSIONS: Final = 50
MAX_VERSIONS_BYTES: Final = 20_000_000
MAX_VERSION_TEXT: Final = 2000
# allowlisted Home Assistant domains that a saved version snapshot may contain and restore
VERSION_DOMAINS: Final = frozenset(
    {
        "automation",
        "script",
        "input_boolean",
        "input_number",
        "input_text",
        "input_select",
        "input_datetime",
        "input_button",
        "counter",
        "timer",
        "schedule",
        # (0.38.0) a version keeps scenes too
        "scene",
    }
)
# (0.38.0) what is done with what a version doesn't have when it is made active: parked (the default), taken out of
# the function and left as it is, or deleted from Home Assistant
EXTRA_PARK: Final = "park"
EXTRA_LEAVE: Final = "leave"
EXTRA_DELETE: Final = "delete"
EXTRA_CHOICES: Final = (EXTRA_PARK, EXTRA_LEAVE, EXTRA_DELETE)

# snapshots of the whole home (snapshots.py, 0.22.0; per-category retention 0.23.0): defaults for automatic
# categories (open, write), count bounds, named count cap, one item, one message from the board, one snapshot's
# items in all, every distinct item kept in all, and the named snapshots' share of it (leaving at least 30 MB for
# automatic snapshots)
DEFAULT_SNAP_OPEN: Final = 5
DEFAULT_SNAP_WRITE: Final = 20
MIN_SNAP_KEEP: Final = 1
MAX_SNAP_KEEP: Final = 100
MAX_SNAP_NAMED: Final = 25
MAX_SNAP_BYTES: Final = 40_000_000
MAX_SNAPS_BYTES: Final = 80_000_000
MAX_SNAPS_NAMED_BYTES: Final = 50_000_000
# the helpers made in Home Assistant's UI as collections (input_*, counter, timer, schedule): their list commands
HELPER_COLLECTIONS: Final = frozenset(
    {"input_boolean", "input_number", "input_text", "input_select", "input_datetime", "input_button", "counter", "timer", "schedule"}
)

# options. (0.38.0rc25) Two are gone: "mode" (Organize only, or Full manager: the board does all it can, always) and
# "entities" (each function as a device with its entities: always)
GONE_OPTIONS: Final = ("mode", "entities")
CONF_CARD: Final = "card"
# (0.37.1b4) what happens to the board's own data when the integration is deleted: kept (the default) or deleted
CONF_ON_DELETE: Final = "on_delete"
# (0.39.0) a record of the MQTT messages, webhooks and sentences that start automations (heard.py): on unless turned off
CONF_HEAR: Final = "hear"
ON_DELETE_KEEP: Final = "keep"
ON_DELETE_DELETE: Final = "delete"

# (rc9, R8-06) a function's Pause in its layout: what it holds off, who each is, and who holds it. Live state, never
# part of a version: not saved with one, not taken from one, and no difference between one and what's there.
PAUSE_KEYS: Final = ("paused", "pausedIds", "holds", "holdTokens")
# (0.38.0) what a function's layout keeps that is no part of a version: where the board is scrolled to, and the areas the
# function is filed under on Home. Never saved in one, never a change since one, and left as they are by a switch
LAYOUT_ASIDE: Final = ("view", "area_id")
