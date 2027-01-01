"""Diagnostics: a file a person downloads to attach to an issue or a forum post.

Nothing here sends anything anywhere. Home Assistant's own "Download diagnostics" and the board's
Diagnostics dialog both hand the person a file, and the person decides where it goes.

The board's dialog makes the person choose, every time, between anonymised and real names, and lets them
add a snapshot of a function as it is now and any of its saved versions. Home Assistant's own download can't
ask, so it is always anonymised and says where the choice is.

Anonymised means: entity, device, area, floor, label and user IDs and names are replaced with stand-ins that
stay the same throughout the file (so `light.kitchen` is `light.e3` everywhere it appears, keys and templates
included); free text (messages, titles, notes, descriptions) is replaced with its length; addresses, URLs,
e-mail addresses, phone numbers and anything that looks like a key or token are replaced too. What's left is
the shape the board and its functions have: layouts, arrows, trigger, condition and action types, timings,
modes and counts.
"""

from __future__ import annotations

import copy
import re
from datetime import UTC, datetime
from typing import Any

from homeassistant import const as ha_const
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform, __version__ as HA_VERSION
from homeassistant.core import HomeAssistant
from homeassistant.helpers import (
    area_registry as ar,
    entity_registry as er,
    floor_registry as fr,
    label_registry as lr,
)
from homeassistant.loader import async_get_integration

from .const import DOMAIN
from .devices import all_devices
from .setaside import KINDS

# values under these keys are someone's words: anonymised, only their length is kept
# a recipe's spec (0.16.1): the keys whose strings are a choice the recipe offers, not words
RECIPE_KEEP = frozenset({
    "kind", "scope", "domain", "domains", "format", "mode", "device_class", "dc", "dcs", "state_class",
    "output", "out", "outKind", "op", "mathOp", "event", "dir", "source", "by", "combine", "missing",
    "pick", "sortBy", "keep", "reset", "trigger", "transform", "preset", "join", "unit", "attr", "aAttr", "bAttr",
})
RECIPE_STATE_KEYS = frozenset({"states", "state", "value", "targetState", "conditionState"})
ENTITY_RE = re.compile(r"^[a-z_]+\.[a-z0-9_]+$")
# an icon names a picture, not anything in a home (mdi:garage-lock must not become mdi:name_3-lock)
ICON_RE = re.compile(r"^[a-z]+:[a-z0-9-]+$")
TIMEISH_RE = re.compile(r"^(\d{1,2}:\d{2}(:\d{2})?|\d{4}-\d{2}-\d{2}|-?\d+(\.\d+)?)$")
FREE_TEXT_KEYS = frozenset({"message", "title", "text", "desc", "description", "note", "notes", "body", "content", "comment", "subtitle", "caption", "tts", "speech", "payload", "say", "tag"})
# keys whose values may hold a location, credential or network address, even when stored as a number (0.18.3)
REDACTED_KEYS = frozenset({
    "latitude", "longitude", "lat", "lon", "lng", "elevation", "altitude", "gps_accuracy", "gps", "coordinates",
    "code", "pin", "passcode", "password", "passwd", "secret", "client_secret", "private_key", "token", "bearer",
    # (rc10: each hold's token, keyed by the hold's own name, someone's words)
    "holdtokens",
    "authorization", "api_key", "apikey", "access_token", "refresh_token", "webhook_id", "chat_id",
    "ssid", "bssid", "mac", "mac_address", "ip_address", "local_ip", "external_ip", "public_ip",
    "postal_code", "postcode", "zip", "address", "street", "phone", "phone_number", "email",
    # (0.36.6, D29) containers of secrets, whatever shape they hold them in
    "credentials", "username", "api_token", "auth_token", "auth", "secrets",
    # (rc13, an audit: A11) and what other integrations call theirs
    "headers", "usercode", "user_code", "passphrase", "alarm_code", "pin_code", "bot_token", "app_token", "webhook_secret", "api_secret",
    "wifi_password", "access_key", "secret_key", "cookie", "cookies",
})
# values under these keys name something: a stand-in, the same one wherever that name appears
# "svc": a phone's mobile app action, kept by the notification builder (0.11.3: named after the phone)
# (rc8: `holds`, who holds a function's pause, is a name a person or an automation gave)
NAME_KEYS = frozenset({"alias", "name", "friendly_name", "name_by_user", "original_name", "by", "before", "user", "tab", "tabLabel", "svc", "holds"})
# what is under these in a saved check is told as it is: a unit, a picture's name, a topic
RECORDED_KEEP = frozenset({"unit_of_measurement", "device_class", "state_class", "icon", "topic"})
PLACE_RE = re.compile(r"(?:action|sequence)(?:/(?:\d+|if|then|else|choose|default|sequence|conditions?|repeat|while|until|parallel|wait))*")
MOMENT_RE = re.compile(r"^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$")
# service names many integrations share say nothing about a home (turn_on, set_value …); others may (notify.mobile_app_jamies_phone)
CORE_DOMAINS = frozenset({"homeassistant", "automation", "script", "scene", "logbook", "persistent_notification", "input_boolean", "input_number", "input_select", "input_text", "input_datetime", "input_button", "timer", "counter", "schedule", "system_log", "logger", "recorder"})

# domains with entities or services that aren't entity platforms
OTHER_DOMAINS = frozenset({"person", "zone", "group", "sun", "device_tracker", "notify", "tts", "rest_command", "shell_command", "mqtt", "plant", "proximity", "alert", "media_extractor", "conversation", "mobile_app"})

# service names Home Assistant's entity domains share; kept whether or not this home has the domain loaded
GENERIC_SERVICES = frozenset(
    "turn_on turn_off toggle reload set_value select_option select_first select_last select_next select_previous "
    "press open_cover close_cover stop_cover toggle_cover_tilt set_cover_position set_cover_tilt_position lock unlock "
    "open set_temperature set_hvac_mode set_preset_mode set_fan_mode set_humidity set_percentage set_direction "
    "oscillate media_play media_pause media_stop media_play_pause media_next_track media_previous_track volume_set "
    "volume_mute volume_up volume_down play_media select_source set_datetime increment decrement reset start pause "
    "cancel finish change trigger create dismiss dismiss_all log set_level set_options send_command return_to_base "
    "clean_spot locate set_operation_mode set_away_mode set_speed snapshot record speak apply".split()
)
# MQTT topic parts that are protocol, not someone's naming (zigbee2mqtt/<name>/set keeps zigbee2mqtt and set)
TOPIC_WORDS = frozenset(
    "zigbee2mqtt zwave zwavejs2mqtt homeassistant tasmota tele stat cmnd shellies shelly esphome frigate valetudo "
    "ring theengs rtl_433 openmqttgateway owntracks set get state status availability attributes config command "
    "cmd result sensor bridge event events device devices info lwt online power".split()
)
# Home Assistant's own event types with a dot in them, kept whether or not anything listens right now
KNOWN_EVENTS = frozenset({"timer.started", "timer.finished", "timer.cancelled", "timer.paused", "timer.restarted", "timer.changed"})

# the keys whose dict is keyed by a function's label: each key gets the label's stand-in by its place
LABEL_KEYED = frozenset({"layouts", "revs", "versions", "checks", "switches", "functions"})

EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
URL = re.compile(r"\b(?:https?|wss?|ftp|rtsps?|mqtts?)://[^\s'\"<>]+", re.IGNORECASE)
IPV4 = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
IPV6 = re.compile(
    r"(?<![\w:])(?:"
    r"(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}"
    r"|(?:(?:[0-9a-f]{1,4}:){1,5}|:):(?:[0-9a-f]{1,4}:){0,4}(?:\d{1,3}\.){3}\d{1,3}"
    r"|(?:[0-9a-f]{1,4}:){1,6}:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,5}"
    r"|::(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4}"
    r"|(?:[0-9a-f]{1,4}:){1,7}:"
    r")(?:%[0-9a-z_]+)?(?![\w:])",
    re.IGNORECASE,
)
MAC = re.compile(r"\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b", re.IGNORECASE)
# +44 20 7946 0958, (616) 555-0123, 616-555-0123; not dates (2026-11-18) or times
PHONE = re.compile(r"(?<![\w.:+-])(?:\+\d[\d .-]{7,}\d|\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4})(?![\w.:-])")
# long runs of letters and digits look like keys, tokens or hardware IDs
SECRET = re.compile(r"\b(?=[A-Za-z0-9_\-]*\d)(?=[A-Za-z0-9_\-]*[A-Za-z])[A-Za-z0-9_\-]{24,}\b")
STATES_DOT = re.compile(r"\bstates\.([a-z_][a-z0-9_]*)\.([a-z0-9_]+)\b")
STATES_BRACKET = re.compile(r"\bstates\.([a-z_][a-z0-9_]*)\[(['\"])([a-z0-9_]+)\2\]")
TOKEN = re.compile(r"\b([a-z_]+)\.([a-z0-9_]+)\b")
# the board's names for an area, floor, label or device ("area:garden_shed"), and the config keys that hold their
# IDs: replaced even when Home Assistant no longer knows them (a problem is often about one that's gone)
REF = re.compile(r"\b(area|floor|label|device):([A-Za-z0-9_\-]+)")
ID_KEYS = {"area_id": "area", "floor_id": "floor", "label_id": "label", "device_id": "device", "tag_id": "tag"}
# words the board's and Home Assistant's own structures use: never taken for someone's name, even if something is called that
STRUCTURE = frozenset(
    "mode state states trigger triggers condition conditions action actions sequence single restart queued parallel on off "
    "entity_id device_id area_id to from for data target service event time sun zone template delay wait choose default "
    "repeat if then else stop variables id alias description nodes frames notes tests layout layouts functions label labels "
    "name revs versions snapshot items helpers devices members cfg yaml dom kind auto print size open closed home away "
    "true false none unknown unavailable idle active paused above below value".split()
)
# Home Assistant's own words, as its configs and states write them (attribute and option names, states, device classes,
# trigger types): an entity Home Assistant named "Temperature" or "Motion" is not what attribute: temperature or a device
# trigger's type: motion mean (0.16.2: 0.14's case-blind names turned them into stand-ins). From its constants here,
# and the device classes and attribute names of this home's states in the Anonymiser
HA_WORDS = frozenset(
    {v for k, v in vars(ha_const).items() if k.isupper() and isinstance(v, str) and re.fullmatch(r"[a-z][a-z0-9_]*", v)}
    | {p.value for p in Platform}
)


def _numberish(text: str) -> bool:
    try:
        float(text)
    except ValueError:
        return False
    return True


class Anonymiser:
    """Replaces what's personal in a value with stand-ins that stay the same within one file."""

    def __init__(self, hass: HomeAssistant, users: list[Any] | None = None, labels: set[str] | None = None) -> None:
        """Learn the names and IDs this Home Assistant has, so they can be found wherever they appear."""
        self._map: dict[str, str] = {}
        self._out: set[str] = set()
        self._count: dict[str, int] = {}
        self._known_ci: dict[str, tuple[str, str]] = {}  # lowercase text → (canonical text, kind of stand-in)
        self._known_re: re.Pattern[str] | None = None
        self._re_built: bool = False
        # every domain an entity ID or service can start with, whether or not this home has it loaded right now
        self._domains: set[str] = (
            set(hass.services.async_services())
            | {s.split(".", 1)[0] for s in hass.states.async_entity_ids()}
            | {p.value for p in Platform}
            | CORE_DOMAINS
            | OTHER_DOMAINS
        )
        # (and the words this home's states are written in: their attribute names and device classes)
        self._words: set[str] = set(HA_WORDS) | self._domains
        self._in_checks = False
        for st in hass.states.async_all():
            self._words.update(k for k in st.attributes if isinstance(k, str))
            if isinstance(dc := st.attributes.get("device_class"), str):
                self._words.add(dc)
        services = hass.services.async_services()
        shared: dict[str, int] = {}
        for svcs in services.values():
            for name in svcs:
                shared[name] = shared.get(name, 0) + 1
        self._generic = {f"{d}.{n}" for d, svcs in services.items() for n in svcs if d in CORE_DOMAINS or shared.get(n, 0) >= 2}
        # event types (timer.finished, …) say what happened, not whose
        self._generic |= set(hass.bus.async_listeners()) | KNOWN_EVENTS
        ents = er.async_get(hass)
        for e in ents.entities.values():
            self._domains.add(e.domain)
            self._learn(e.id, "entry")
            # a helper's or automation's own ID (bramblewood_test_switch, 1700000000001) and the entity's object ID;
            # only ones that can't be an ordinary word or a small number
            for ident in (e.unique_id, e.entity_id.split(".", 1)[1]):
                if isinstance(ident, str) and len(ident) >= 6 and ident.lower() not in STRUCTURE and ("_" in ident or (any(c.isalpha() for c in ident) and any(c.isdigit() for c in ident)) or ident.isdigit()):
                    self._learn(ident, "id")
            for n in (e.name, e.original_name):
                self._learn_name(n)
        for st in hass.states.async_all():
            self._learn_name(st.attributes.get("friendly_name"))
        for d in all_devices(hass):
            self._learn(d.id, "device")
            for n in (d.name, d.name_by_user):
                self._learn_name(n)
            # (0.38.0, step 3: the integration's own devices are known by words of its own, "board" and "fn_" with
            # a label the labels already stand in for; those words are the file's shape, not anyone's)
            for dom, ident in d.identifiers:
                if dom != DOMAIN:
                    self._learn(str(ident), "hw")
            for _, conn in d.connections:
                self._learn(str(conn), "hw")
        for a in ar.async_get(hass).async_list_areas():
            self._learn(a.id, "area")
            self._learn_name(a.name)
        for f in fr.async_get(hass).async_list_floors():
            self._learn(f.floor_id, "floor")
            self._learn_name(f.name)
        for lab in lr.async_get(hass).async_list_labels():
            self._learn_label(lab.label_id)
            self._learn_name(lab.name)
        # what the board keeps is keyed by label, including labels deleted since; structural/short labels are
        # still anonymised in structural label positions (layouts, revs, versions, checks, functions, label:…)
        for lab_id in labels or ():
            self._learn_label(lab_id)
        for u in users or []:
            self._learn(u.id, "user")
            self._learn_name(u.name)

    def _ensure_re(self) -> None:
        if self._re_built:
            return
        self._re_built = True
        # whole words only, longest first, case-insensitive, skipping structural words
        keys = sorted((k for k in self._known_ci if len(k) >= 3 and k not in STRUCTURE), key=len, reverse=True)
        self._known_re = re.compile(r"(?<![\w])(?:" + "|".join(re.escape(k) for k in keys) + r")(?![\w])", re.IGNORECASE) if keys else None

    def _learn(self, text: str | None, kind: str) -> None:
        if text and isinstance(text, str) and len(text) >= 3 and text.lower() not in STRUCTURE:
            self._known_ci.setdefault(text.lower(), (text, kind))

    def _learn_label(self, text: str | None) -> None:
        if text and isinstance(text, str) and len(text) >= 3 and text.lower() not in STRUCTURE:
            self._known_ci[text.lower()] = (text, "label")

    def _learn_name(self, text: str | None) -> None:
        if text and isinstance(text, str) and len(t := text.strip()) >= 3 and t.lower() not in STRUCTURE:
            self._known_ci.setdefault(t.lower(), (t, "name"))

    def _stand_in(self, text: str, kind: str) -> str:
        if (found := self._map.get(text)) is not None:
            return found
        n = self._count[kind] = self._count.get(kind, 0) + 1
        self._map[text] = found = f"{kind}_{n}"
        return found

    def _piece(self, v: dict[str, Any], depth: int) -> dict[str, Any]:
        """A piece as a version keeps it. Its id is what Home Assistant made of its name (a script's, a helper's; an
        automation's is a number, which stays): the stand-in its entity id has. A setting's value is someone's words
        unless it is a number, a time or on/off (a dropdown's option and a text helper's text are whatever the
        person typed)."""
        out = {self.key(k) if isinstance(k, str) else k: self.value(x, k if isinstance(k, str) else None, depth + 1) for k, x in v.items() if k != "value"}
        pid = v.get("id")
        if isinstance(pid, str) and pid and not pid.isdigit():
            out["id"] = stand = self.entity(v["dom"], pid).split(".", 1)[1]
            if isinstance(out.get("cfg"), dict) and isinstance(v.get("cfg"), dict) and v["cfg"].get("id") == pid:
                out["cfg"]["id"] = stand
        # (rc13, an audit: A11) a text helper's own text, a number too: it may be a PIN
        words = v.get("dom") in ("input_text", "text")
        if words and isinstance(out.get("cfg"), dict) and out["cfg"].get("initial") not in (None, ""):
            out["cfg"]["initial"] = "[text]"
        if "value" in v:
            held = v["value"]
            plain = not isinstance(held, str) or (not words and (held in ("on", "off") or bool(TIMEISH_RE.match(held)) or _numberish(held)))
            out["value"] = held if plain else f"[text, {len(held)} characters]"
        return out

    def _state_of(self, v: dict[str, Any], key: str | None) -> str:
        """A state in a saved check: Home Assistant's own words, numbers and times stay; anything else, and all of
        what a text helper holds or where a person is, is only so many characters."""
        state = v["state"]
        of = next((x for x in (v.get("id"), v.get("entity_id"), key) if isinstance(x, str) and "." in x), "")
        mine = of.split(".", 1)[0] in ("input_text", "text", "person", "device_tracker", "sensor", "select", "input_select")
        if (_numberish(state) or TIMEISH_RE.match(state)) and of.split(".", 1)[0] not in ("input_text", "text"):
            return state
        if state.lower() in STRUCTURE or (not mine and state in self._words):
            return state
        return f"[text, {len(state)} characters]"

    def _led(self, rows: Any, key: str | None, depth: int) -> Any:
        """(0.39.0b16) What a thing was before a saved check begins, as a state in one is, and what started it: whoever's words those are."""
        return [
            [self._state_of({"state": x}, key) if i == 1 and isinstance(x, str) and len(row) == 6 else self.recorded(x, None, depth + 2) for i, x in enumerate(row)] if isinstance(row, list) else None
            for row in (rows if isinstance(rows, list) else ())
        ]

    def entity(self, domain: str, obj: str) -> str:
        """An entity ID's stand-in: its domain kept, the rest numbered."""
        key = f"{domain}.{obj}"
        if key in self._out:
            return key
        if (found := self._map.get(key)) is not None:
            return found
        n = self._count["e." + domain] = self._count.get("e." + domain, 0) + 1
        self._map[key] = found = f"{domain}.e{n}"
        self._out.add(found)
        return found

    def text(self, s: str) -> str:
        """Every personal piece of a string replaced (templates and keys included)."""
        self._ensure_re()
        s = URL.sub("[url]", s)
        s = EMAIL.sub("[email]", s)
        s = MAC.sub("[mac]", s)
        s = IPV6.sub("[ip]", s)
        s = IPV4.sub("[ip]", s)
        s = PHONE.sub("[phone]", s)

        s = STATES_DOT.sub(
            lambda m: f"states.{self.entity(m.group(1), m.group(2))}" if m.group(1) in self._domains else m.group(0),
            s,
        )
        s = STATES_BRACKET.sub(
            lambda m: f"states.{m.group(1)}[{m.group(2)}{self.entity(m.group(1), m.group(3)).split('.', 1)[1]}{m.group(2)}]"
            if m.group(1) in self._domains else m.group(0),
            s,
        )

        def token(m: re.Match[str]) -> str:
            dom, obj = m.group(1), m.group(2)
            if dom not in self._domains or m.group(0) in self._generic or obj in GENERIC_SERVICES:
                return m.group(0)
            return self.entity(dom, obj)

        s = TOKEN.sub(token, s)
        s = REF.sub(lambda m: f"{m.group(1)}:{self._stand_in(m.group(2), m.group(1))}", s)
        if self._known_re is not None:
            s = self._known_re.sub(self._known_sub, s)
        return SECRET.sub(lambda m: self._stand_in(m.group(0), "id"), s)

    def _known_sub(self, m: re.Match[str]) -> str:
        """A name found in text, whatever its case: its stand-in, unless it's one of Home Assistant's own words written
        as Home Assistant writes them (temperature, motion) and the name is written otherwise (Temperature)."""
        found = m.group(0)
        text, kind = self._known_ci[found.lower()]
        if kind == "name" and found != text and found in self._words:
            return found
        return self._stand_in(text, kind)

    def topic(self, t: str) -> str:
        """An MQTT topic: its shape and protocol words kept, the names in it replaced (the same one everywhere)."""
        return "/".join(p if p in ("+", "#", "") or p.lower() in TOPIC_WORDS or p.isdigit() else self._stand_in(p, "topic") for p in t.split("/"))

    def key(self, k: str) -> str:
        """A dict key: a board key for an MQTT topic (mqtt:…) is a topic; anything else is text."""
        return "mqtt:" + self.topic(k[5:]) if k.startswith("mqtt:") else self.text(k)

    def recipe(self, v: Any, key: str | None = None, depth: int = 0) -> Any:
        """A recipe's spec (Template Studio's and the automation recipes', 0.16.1): what someone wrote is under keys of
        the recipe's own (a label, a fallback, a map's `to`) that mean other things elsewhere, so here every string is
        their words, but an entity, a choice the recipe offers, a state, a clock time, a date or a number."""
        if depth > 64:
            return None
        if key and key.lower() in REDACTED_KEYS:
            return v if v is None or isinstance(v, bool) else "[redacted]"
        if key in ("then", "cleared"):
            return self.value(v, key, depth + 1)
        if isinstance(v, dict):
            return {self.key(k) if isinstance(k, str) else k: self.recipe(x, k if isinstance(k, str) else None, depth + 1) for k, x in v.items()}
        if isinstance(v, list):
            return [self.recipe(x, key, depth + 1) for x in v]
        if isinstance(v, str) and v:
            if key == "topic" or v.startswith("mqtt:"):
                return self.key(v) if v.startswith("mqtt:") else self.topic(v)
            if key in ID_KEYS:
                return self._stand_in(v, ID_KEYS[key])
            if key in RECIPE_STATE_KEYS:
                return self.text(v) if v in self._words or v.lower() in STRUCTURE else f"[text, {len(v)} characters]"
            if (ENTITY_RE.match(v) and v.split(".", 1)[0] in self._domains) or REF.fullmatch(v) or key in RECIPE_KEEP or TIMEISH_RE.match(v):
                return self.text(v)
            return f"[text, {len(v)} characters]"
        return v

    def recorded(self, v: Any, key: str | None = None, depth: int = 0) -> Any:
        """What a saved check keeps of a thing's attributes, and of what something was handed (0.39.0b16: whole, where one that was long was
        left out): what a calendar says, a message, a name. Every string is somebody's words, but one Home Assistant has, an entity, a time,
        a number and a unit."""
        if depth > 64:
            return None
        secret = bool(key) and str(key).lower() in REDACTED_KEYS
        if isinstance(v, dict) and not secret:
            return {self.key(k) if isinstance(k, str) else k: self.recorded(x, k if isinstance(k, str) else None, depth + 1) for k, x in v.items()}
        if isinstance(v, list) and not secret:
            return [self.recorded(x, key, depth + 1) for x in v]
        ours = secret or key in RECORDED_KEEP or key in NAME_KEYS or key in FREE_TEXT_KEYS or key in ID_KEYS
        if ours or not isinstance(v, str) or not v or v in self._words or v.lower() in STRUCTURE or _numberish(v) or TIMEISH_RE.match(v):
            return self.value(v, key, depth)
        if MOMENT_RE.match(v) or PLACE_RE.fullmatch(v):
            return v  # (a phone number's digits look much like it; and a step's place in a config is nobody's words)
        if (ENTITY_RE.fullmatch(v) and v.split(".", 1)[0] in self._domains) or REF.fullmatch(v):
            return self.value(v, key, depth)
        return f"[text, {len(v)} characters]"

    def value(self, v: Any, key: str | None = None, depth: int = 0) -> Any:
        """A value with everything personal in it replaced; its shape stays."""
        if depth > 64:
            return None
        if isinstance(v, dict) and key == "builders":
            return {self.key(k) if isinstance(k, str) else k: (
                {"kind": self.text(bk) if isinstance(bk := b.get("kind"), str) else bk, "spec": self.recipe(b.get("spec"), None, depth + 2)}
                if isinstance(b, dict) and b.get("kind") != "notify"
                else self.value(b, None, depth + 1)
            ) for k, b in v.items()}
        # (0.36.6, D29) under a key that holds secrets, everything is redacted, whatever its shape (a dict or a list of
        # them as much as a string)
        if key and key.lower() in REDACTED_KEYS and isinstance(v, (dict, list)):
            return "[redacted]"
        # (rc13, an audit: A11) a saved check holds states as they were: whatever a text helper or a person's whereabouts said
        # among them. (0.39.0b16: a function's own list of them too, not only all of them by function)
        if key == "checks" and not self._in_checks and isinstance(v, (dict, list)):
            self._in_checks = True
            try:
                return self.value(v, key, depth)
            finally:
                self._in_checks = False
        if isinstance(v, dict):
            if self._in_checks and key in ("attributes", "vars", "data", "query"):
                return self.recorded(v, None, depth + 1)
            if self._in_checks and isinstance(v.get("state"), str):
                return {self.key(k) if isinstance(k, str) else k: (self._state_of(v, key) if k == "state" else self._led(x, key, depth) if k in ("was", "ran") else self.value(x, k if isinstance(k, str) else None, depth + 1)) for k, x in v.items()}
            # (rc20) "functions" as a dict too (the pause facts): a label too short or too plain to be known by its
            # text (home, away, tv) stood there as itself, and as its stand-in everywhere else
            if key in LABEL_KEYED:
                return {self._stand_in(k, "label") if isinstance(k, str) and k else k: self.value(x, None, depth + 1) for k, x in v.items()}
            # (0.38.0) a piece as a version keeps it
            if isinstance(v.get("dom"), str) and ("cfg" in v or "reg" in v or v.get("yaml") is True):
                return self._piece(v, depth)
            return {self.key(k) if isinstance(k, str) else k: self.value(x, k if isinstance(k, str) else None, depth + 1) for k, x in v.items()}
        if isinstance(v, list):
            if key in ("functions", "labels"):
                return [self._stand_in(x, "label") if isinstance(x, str) and x else self.value(x, key, depth + 1) for x in v]
            # (0.38.0) what a version keeps of a piece's voice names, and of the Node-RED flows it leans on: names
            if key in ("aliases", "flows") and v and all(isinstance(x, str) for x in v):
                return [self._stand_in(x, "name") if x else x for x in v]
            child_key = None if key in LABEL_KEYED and key != "functions" else key
            return [self.value(x, child_key, depth + 1) for x in v]
        if key and key.lower() in REDACTED_KEYS and not isinstance(v, (dict, list)):
            if v is None or isinstance(v, bool):
                return v
            return "[redacted]"
        if isinstance(v, str):
            if key in ("function", "label", "label_id") and v:
                return self._stand_in(v, "label")
            if key == "icon" and ICON_RE.match(v):
                return v
            if key == "topic" or v.startswith("mqtt:"):
                return self.key(v) if v.startswith("mqtt:") else self.topic(v)
            if key in FREE_TEXT_KEYS and v:
                return f"[text, {len(v)} characters]"
            if key in ID_KEYS and v:
                return self._stand_in(v, ID_KEYS[key])
            if key in NAME_KEYS and v:
                return self._stand_in(v, "name") if v.lower() not in self._known_ci else self.text(v)
            return self.text(v)
        return v

    def anonymise(self, v: Any) -> Any:
        """Compile regex and anonymise a diagnostics tree (safe to run in an executor thread)."""
        self._ensure_re()
        return self.value(v)


ENGINE_LOG_KEPT = 100


def _engine(board: Any) -> dict[str, Any] | None:
    gw, sw = getattr(board, "gateway", None), getattr(board, "switch", None)
    if gw is None:
        return None
    log = [{k: e[k] for k in ("at", "kind", "ok", "error") if k in e} for e in list(gw.log)[-ENGINE_LOG_KEPT:]]
    last = getattr(sw, "last", None) or {}
    switches = {
        label: {k: v for k, v in (("at", x.get("at")), ("ok", x.get("ok")), ("active", bool(x.get("active"))), ("onoff_only", bool(x.get("onoff_only"))), ("failed", x.get("failed"))) if v is not None}
        for label, x in last.items() if isinstance(label, str) and isinstance(x, dict)
    }
    return {"log": log, "switches": switches}


async def async_build(
    hass: HomeAssistant,
    *,
    anonymise: bool,
    label: str | None = None,
    snapshot: dict[str, Any] | None = None,
    version_ids: list[str] | None = None,
    how: str = "board",
) -> dict[str, Any]:
    """The diagnostics file: what the board keeps, and what the person chose to add."""
    from . import DATA_KEY  # noqa: PLC0415 - avoids an import cycle

    board = hass.data[DATA_KEY]
    versions = board.versions
    checks = board.checks
    out: dict[str, Any] = {
        "about": {
            "integration": str((await async_get_integration(hass, DOMAIN)).version),
            "home_assistant": HA_VERSION,
            "card": bool(board.extra_js),
            "made": datetime.now(UTC).isoformat(timespec="seconds"),
            "made_by": how,
            "anonymised": anonymise,
        },
        # the boards' own store: functions, layouts, notes, frames, tests (as the boards save them)
        # (the same shape before anything is saved: an empty list and no layouts)
        "board": {"functions": [], "layouts": {}, **(board.stored() or {})},
        # saved sandbox checks per function (checks.py)
        "checks": dict(checks.by_label) if checks else {},
        # the list of saved versions of every function, without their snapshots
        "versions": {lab: versions.list(lab) for lab in versions.by_label} if versions else {},
        "nodered": board.nodered.kept if board.nodered else None,
        # (0.37.0) when templates were last true (tplwatch.py): how many it watches, never which
        "template_watch": board.tplwatch.counts() if board.tplwatch else None,
        # (0.39.0) the list of what was changed about each function (fnlog.py): how many, never what
        # (0.39.0) what started automations and isn't recorded: how many, never what
        "heard": board.heard.counts() if getattr(board, "heard", None) else None,
        # (0.39.0b16) the sandbox's processes: how many scenarios, how long the longest took, how one that gave no answer ended; never what was played
        "sandbox": board.bench.counts() if getattr(board, "bench", None) else None,
        "log": board.log.counts() if getattr(board, "log", None) else None,
        # (0.39.0) what people set aside across the home (setaside.py): how many of each kind, never of what
        "set_aside": {k: len(board.aside.of(k)) for k in KINDS} if getattr(board, "aside", None) else None,
        # (0.39.2) edits that aren't deployed (undeployed.py): how many, never what
        "undeployed": len(board.undeployed.items) if getattr(board, "undeployed", None) else None,
        # (0.38.0) what the engine deleted and kept (kept.py): how many copies and how big, never what
        "kept": board.kept.counts() if getattr(board, "kept", None) else None,
        # (0.38.0rc6) what the engine did, for an issue report: the last of its operations (what kind, allowed or
        # refused, and why, never on what) and each function's last switch (how it went, never which version or who)
        "engine": _engine(board),
        # (0.38.0rc11) the pause facts (pause.py): who holds each function, and how many automations wait or were
        # turned on by hand meanwhile, never which
        # (not "pause": that is the Pause switch's own name, which the anonymiser replaces wherever it stands)
        "pause_facts": board.pause.counts() if getattr(board, "pause", None) else None,
    }
    if label is not None:
        out["function"] = label
        if snapshot is not None:
            out["snapshot_now"] = snapshot
        if version_ids and versions:
            snaps: dict[str, Any] = {}
            for vid in version_ids:
                if (v := await versions.async_get(label, vid)) is not None:
                    snaps[vid] = v
            out["version_snapshots"] = snaps
    if how == "home_assistant":
        out["about"]["note"] = (
            "Home Assistant's own download is always anonymized. For real names, or to add a snapshot of a "
            "function or its saved versions, use Diagnostics in the board's About dialog."
        )
    if anonymise:
        about = out.pop("about")
        data = board.data if isinstance(board.data, dict) else {}
        raw_fns = data.get("functions")
        raw_lays = data.get("layouts")
        # (whatever the store holds: functions_board/set takes any data, so only strings are labels)
        found: list[Any] = [*(raw_lays if isinstance(raw_lays, dict) else ()), *(raw_fns if isinstance(raw_fns, list) else ()), *board.revs, *(versions.by_label if versions else ()), *(checks.by_label if checks else ()), *((getattr(board.switch, "last", None) or {}) if board.switch is not None else ()), label]
        labels = {x for x in found if isinstance(x, str) and x}
        anonymiser = Anonymiser(hass, await hass.auth.async_get_users(), labels)
        # (rc13, an audit: M10) a copy: what is held can change while the worker goes through it
        out = await hass.async_add_executor_job(anonymiser.anonymise, copy.deepcopy(out))
        out = {"about": about, **out}
    return out


async def async_get_config_entry_diagnostics(hass: HomeAssistant, entry: ConfigEntry) -> dict[str, Any]:
    """Home Assistant's own download: it can't ask, so it's anonymised."""
    return await async_build(hass, anonymise=True, how="home_assistant")
