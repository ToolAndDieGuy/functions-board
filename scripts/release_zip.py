#!/usr/bin/env python3
"""The zip HACS installs a release from (0.39.0b8): the integration's folder as it is in this commit, its files at the top.

    python3 scripts/release_zip.py 0.39.0b8 [folder to write it in]

HACS unpacks it straight into custom_components/functions_board, so it holds what a copy of the repository's folder would:
only files git has (no cache, nothing left over from a test), none in a folder of its own. Opened again and compared before
anyone gets it: a file missing, one too many, one that differs, or another version's manifest stops the release.
"""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parent.parent
FOLDER = "custom_components/functions_board"


def git(*args: str) -> bytes:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True).stdout


def wrong(path: Path, version: str, ref: str = "HEAD") -> str | None:
    """What is wrong with the zip, or None: it is this commit's folder, of that version."""
    want = {}
    for line in git("ls-tree", "-r", "-z", ref, FOLDER + "/").decode().split("\0"):
        if line:
            meta, name = line.split("\t", 1)
            want[name[len(FOLDER) + 1:]] = meta.split()[2]
    with zipfile.ZipFile(path) as z:
        if (bad := z.testzip()) is not None:
            return f"{bad} is damaged"
        got = {i.filename: i for i in z.infolist() if not i.is_dir()}
        if missing := sorted(set(want) - set(got)):
            return f"missing: {', '.join(missing[:5])}"
        if more := sorted(set(got) - set(want)):
            return f"not in the repository's folder: {', '.join(more[:5])}"
        for name, sha in want.items():
            data = z.read(name)
            if git_hash(data) != sha:
                return f"{name} differs"
        said = json.loads(z.read("manifest.json"))["version"]
        if said != version:
            return f"its manifest says {said}, not {version}"
    return None


def git_hash(data: bytes) -> str:
    import hashlib  # noqa: PLC0415

    return hashlib.sha1(b"blob %d\0" % len(data) + data, usedforsecurity=False).hexdigest()


def main() -> None:
    version, where = sys.argv[1], Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT
    out = where / json.loads((ROOT / "hacs.json").read_text(encoding="utf-8"))["filename"]
    git("archive", "--format=zip", "-o", str(out.resolve()), f"HEAD:{FOLDER}")
    if (why := wrong(out, version)) is not None:
        sys.exit(f"{out.name}: {why}")
    print(f"{out.name}: {len(zipfile.ZipFile(out).namelist())} entries, {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
