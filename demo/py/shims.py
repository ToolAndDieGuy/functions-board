"""What a web page's Python hasn't, and Home Assistant asks for (the demo, demo/README.md).

Home Assistant itself is not changed: its files are in the demo as they were published. What is here stands in for the libraries that talk
to hardware, the network or another program (there is none of either in a page), and for three small ones that are written in C."""

from __future__ import annotations

import collections
import datetime as dt
import importlib.abc
import importlib.machinery
import json
from pathlib import Path
import selectors
import socket
import sys
import types
from typing import Any

# libraries nothing in the demo calls: a name taken from one is there, and does nothing. Which those are is found as the demo is built, from what
# Home Assistant's files here import (build.py, _absent); these are asked for by the libraries that are here, or in more than one step
_FOUND = Path(__file__).with_name("absent.json")
ABSENT = frozenset(json.loads(_FOUND.read_text()) if _FOUND.exists() else ()) | frozenset(
    "aiodns bcrypt bleak cryptography dbus_fast habluetooth httpcore2 httpx2 jmespath nacl psutil pycares requests urllib3 zeroconf".split()
)


class _Kind(type):
    def __getattr__(cls, name: str) -> Any:
        if name.startswith("__"):
            raise AttributeError(name)
        return _Nothing()

    def __or__(cls, _: Any) -> Any:
        return cls

    __ror__ = __or__


class _Nothing(metaclass=_Kind):
    def __init__(self, *_: Any, **__: Any) -> None:
        """Whatever it is made with."""

    def __call__(self, *_: Any, **__: Any) -> Any:
        return _Nothing()

    def __getattr__(self, name: str) -> Any:
        if name.startswith("__"):
            raise AttributeError(name)
        return _Nothing()

    def __class_getitem__(cls, _: Any) -> Any:
        return cls

    def __or__(self, _: Any) -> Any:
        return self

    __ror__ = __or__


class _Absent(types.ModuleType):
    __version__ = "0"

    def __getattr__(self, name: str) -> Any:
        if name.startswith("__"):
            raise AttributeError(name)
        made = type(name, (Exception,) if name.endswith(("Error", "Exception", "Timeout")) else (_Nothing,), {"__module__": self.__name__})
        setattr(self, name, made)
        return made


class _Finder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, name: str, _path: Any, _target: Any = None) -> Any:
        return importlib.machinery.ModuleSpec(name, self, is_package=True) if name.partition(".")[0] in ABSENT else None

    def create_module(self, spec: Any) -> Any:
        made = _Absent(spec.name)
        made.__path__ = []
        return made

    def exec_module(self, module: Any) -> None:
        """Nothing to run."""


def _ciso8601() -> types.ModuleType:
    m = types.ModuleType("ciso8601")

    def parse_datetime(text: str) -> dt.datetime:
        if not isinstance(text, str):
            raise TypeError("argument must be str")
        if not text[:4].isdigit() or len(text) < 4:
            raise ValueError(text)
        return dt.datetime.fromisoformat(text)

    m.parse_datetime = m.parse_rfc3339 = parse_datetime  # type: ignore[attr-defined]
    return m


class LRU:
    """lru-dict's, by what Home Assistant uses of it."""

    def __init__(self, size: int, callback: Any = None) -> None:
        self._d: collections.OrderedDict[Any, Any] = collections.OrderedDict()
        self._n = size

    def __getitem__(self, k: Any) -> Any:
        v = self._d[k]
        self._d.move_to_end(k)
        return v

    def __setitem__(self, k: Any, v: Any) -> None:
        self._d[k] = v
        self._d.move_to_end(k)
        while len(self._d) > self._n:
            self._d.popitem(last=False)

    def __delitem__(self, k: Any) -> None:
        del self._d[k]

    def __contains__(self, k: Any) -> bool:
        return k in self._d

    def __len__(self) -> int:
        return len(self._d)

    def get(self, k: Any, default: Any = None) -> Any:
        return self[k] if k in self._d else default

    def pop(self, k: Any, *default: Any) -> Any:
        return self._d.pop(k, *default)

    def setdefault(self, k: Any, v: Any = None) -> Any:
        if k not in self._d:
            self[k] = v
        return self[k]

    def update(self, other: Any) -> None:
        for k, v in other.items():
            self[k] = v

    def keys(self) -> list[Any]:
        return list(reversed(self._d))

    def values(self) -> list[Any]:
        return list(reversed(self._d.values()))

    def items(self) -> list[Any]:
        return list(reversed(self._d.items()))

    def clear(self) -> None:
        self._d.clear()

    def get_size(self) -> int:
        return self._n

    def set_size(self, size: int) -> None:
        self._n = size


class _End:
    """One end of the pair of sockets by which asyncio wakes itself: nobody else is there to wake it."""

    def setblocking(self, _: bool) -> None: ...
    def fileno(self) -> int:
        return id(self) & 0xFFFF

    def close(self) -> None: ...
    def send(self, data: bytes) -> int:
        return len(data)

    def recv(self, _: int) -> bytes:
        raise BlockingIOError


class _Quiet(selectors.BaseSelector):
    """What asyncio waits on, where nothing can come from."""

    def __init__(self) -> None:
        self._m: dict[int, selectors.SelectorKey] = {}

    def register(self, fileobj: Any, events: int, data: Any = None) -> selectors.SelectorKey:
        key = self._m[id(fileobj)] = selectors.SelectorKey(fileobj, fileobj if isinstance(fileobj, int) else fileobj.fileno(), events, data)
        return key

    def unregister(self, fileobj: Any) -> selectors.SelectorKey:
        return self._m.pop(id(fileobj))

    def modify(self, fileobj: Any, events: int, data: Any = None) -> selectors.SelectorKey:
        return self.register(fileobj, events, data)

    def get_map(self) -> Any:
        return self._m

    def get_key(self, fileobj: Any) -> selectors.SelectorKey:
        return self._m[id(fileobj)]

    def select(self, _timeout: float | None = None) -> list[Any]:
        return []


def install() -> None:
    """Before anything of Home Assistant is imported."""
    sys.meta_path.insert(0, _Finder())
    sys.modules["ciso8601"] = _ciso8601()
    lru = types.ModuleType("lru")
    lru.LRU = LRU  # type: ignore[attr-defined]
    sys.modules["lru"] = lru
    socket.socketpair = lambda *_, **__: (_End(), _End())  # type: ignore[assignment,return-value]
    selectors.DefaultSelector = _Quiet  # type: ignore[misc,assignment]
    here = types.ModuleType("ifaddr")
    at = types.SimpleNamespace(ip="192.0.2.1", network_prefix=24, nice_name="page", is_IPv4=True, is_IPv6=False)
    here.get_adapters = lambda *_, **__: [types.SimpleNamespace(name="page", nice_name="page", ips=[at], index=1)]  # type: ignore[attr-defined]
    sys.modules["ifaddr"] = here
    # (it goes without cryptography where that isn't there, and is told so rather than given one that does nothing: a token's signature is real)
    sys.modules["cryptography"] = None  # type: ignore[assignment]
    import jwt  # noqa: F401, PLC0415

    del sys.modules["cryptography"]
