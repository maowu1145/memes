#!/usr/bin/env python3
"""
Packages the clean runtime web bundle for Bilibili Toy ("100000个梗") into
memes-toy.zip with index.html at the archive root.
"""
from __future__ import annotations

import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ZIP_PATH = ROOT / "memes-toy.zip"

RUNTIME_PATHS = [
    ROOT / "index.html",
    ROOT / "src",
]


def build_zip() -> None:
    if ZIP_PATH.exists():
        ZIP_PATH.unlink()

    files_to_pack: list[Path] = []
    for item in RUNTIME_PATHS:
        if item.is_file():
            files_to_pack.append(item)
        elif item.is_dir():
            for child in sorted(item.rglob("*")):
                if child.is_file() and child.name != ".DS_Store" and not child.name.endswith(".pyc"):
                    files_to_pack.append(child)

    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for fp in files_to_pack:
            arcname = fp.relative_to(ROOT).as_posix()
            zf.write(fp, arcname)

    size_mb = ZIP_PATH.stat().st_size / (1024 * 1024)
    print(f"Built {ZIP_PATH} ({len(files_to_pack)} files, {size_mb:.2f} MB)")


if __name__ == "__main__":
    build_zip()
