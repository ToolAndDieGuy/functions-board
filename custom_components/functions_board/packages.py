"""Reading a shared package (0.16.2): the YAML someone pasted or picked, parsed for the board's import.

Only parsing: nothing is written, and nothing outside the text is read. PyYAML's safe loader knows no `!include`,
`!secret` or `!env_var`, so a package can't make Home Assistant read a file or a secret; one that uses them is refused,
naming the tag, so the person can take it out. Why a text is refused goes back as a reason the board words itself
(its words are all in its own table): `too_large`, `tag` (with the tag) or `yaml` (with the line and YAML's own note).
"""

from __future__ import annotations

import datetime as dt
import re
from typing import Any

import yaml

MAX_PACKAGE_BYTES = 512_000


class PackageError(ValueError):
    """The text isn't a package the board can read: why, and where."""

    def __init__(self, why: str, line: int | None = None, detail: str = "") -> None:
        """Keep the reason, the line (from 1) and YAML's own note."""
        super().__init__(why)
        self.why, self.line, self.detail = why, line, detail

    def as_dict(self) -> dict[str, Any]:
        """The reason as the board reads it."""
        return {"why": self.why, "line": self.line, "detail": self.detail}


def _plain(v: Any) -> Any:
    """What YAML gives as JSON can carry it: dates and times as text, keys as text."""
    if isinstance(v, dict):
        return {str(k): _plain(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [_plain(x) for x in v]
    if isinstance(v, (dt.date, dt.datetime, dt.time)):
        return v.isoformat()
    if isinstance(v, (str, int, float, bool)) or v is None:
        return v
    return str(v)


def parse_package(text: str) -> Any:
    """The package's YAML as plain data, or PackageError."""
    if len(text.encode("utf-8")) > MAX_PACKAGE_BYTES:
        raise PackageError("too_large")
    try:
        data = yaml.load(text, Loader=getattr(yaml, "CSafeLoader", yaml.SafeLoader))  # noqa: S506 - the safe loader
    except yaml.constructor.ConstructorError as err:
        mark = getattr(err, "problem_mark", None)
        found = re.search(r"tag '([^']+)'", getattr(err, "problem", "") or "")
        tag = found.group(1) if found else ""
        if tag.startswith("tag:yaml.org,2002:"):
            tag = "!!" + tag[len("tag:yaml.org,2002:") :]
        raise PackageError("tag", mark.line + 1 if mark is not None else None, tag) from err
    except yaml.YAMLError as err:
        mark = getattr(err, "problem_mark", None)
        raise PackageError("yaml", mark.line + 1 if mark is not None else None, str(getattr(err, "problem", None) or "")) from err
    return _plain(data)
