#!/usr/bin/env python3
"""Would this version be the first of GitHub's list of releases (0.39.0b11)? HACS takes the first as the newest.

    gh api 'repos/<owner>/<repo>/releases?per_page=30' | python3 scripts/release_order.py 0.39.0b11 "$(git show -s --format=%cI HEAD)"

The list goes by day, newest first, and a release's day is the one its commit was made on, in UTC, not the one it is published on.
Within a day it goes by version, and there what comes after the third number is compared as text: b10 is under b9. 0.39.0b10 was
published a minute after midnight for that reason, from a commit of the day before, and came under b8. Refused before it is out: a
version can't be taken back.
"""

from __future__ import annotations

from datetime import UTC, datetime
import json
import re
import sys


def day(at: str) -> str:
    """The day of a time, in UTC."""
    return datetime.fromisoformat(at).astimezone(UTC).date().isoformat()


def rank(version: str, at: str) -> tuple:
    """What the list is sorted by, highest first. A full release is above its own pre-releases."""
    m = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)(.*)", version)
    if not m:
        raise SystemExit(f"{version} isn't a version")
    return (day(at), *(int(m.group(i)) for i in (1, 2, 3)), not m.group(4), m.group(4))


def above(version: str, at: str, releases: list[dict]) -> list[str]:
    """The releases that would stay above it."""
    mine = rank(version, at)
    others = [r for r in releases if not r.get("draft") and re.fullmatch(r"v?\d+\.\d+\.\d+.*", r["tag_name"]) and r["tag_name"].removeprefix("v") != version.removeprefix("v")]
    return [r["tag_name"] for r in others if rank(r["tag_name"], r["created_at"]) > mine]


def main() -> None:
    version, at = sys.argv[1:3]
    if over := above(version, at, json.load(sys.stdin)):
        raise SystemExit(
            f"{version}, from a commit of {day(at)} (UTC), would be under {', '.join(over[:3])} in GitHub's list, and HACS would not offer it. "
            "Make a new commit on a later day (git commit --amend --no-edit --date now), let Validate pass on it, and run this again"
        )
    print(f"{version} will be the first of the list")


if __name__ == "__main__":
    main()
