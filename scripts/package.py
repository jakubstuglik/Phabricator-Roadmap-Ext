#!/usr/bin/env python3
"""
Sync shared board assets into chrome-extension/vendor/ and build release ZIP packages:
  - dist/phabricator-roadmap-ext-v<version>.zip     (Phabricator server drop-in)
  - dist/phabricator-roadmap-chrome-v<version>.zip  (Chrome/Chromium MV3 extension)

Usage:
  python scripts/package.py --sync
  python scripts/package.py --check
  python scripts/package.py --version 1.0.0
"""

import argparse
import json
import shutil
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB_DIR = ROOT / "lib"
EXT_DIR = ROOT / "extension"
BIN_DIR = ROOT / "bin"
CHROME_DIR = ROOT / "chrome-extension"
VENDOR_DIR = CHROME_DIR / "vendor"
DIST_DIR = ROOT / "dist"

SHARED_ASSETS = ("roadmap.js", "roadmap.css")


def sync_vendor():
    VENDOR_DIR.mkdir(parents=True, exist_ok=True)
    for name in SHARED_ASSETS:
        src = LIB_DIR / name
        dst = VENDOR_DIR / name
        shutil.copyfile(src, dst)
    print(f"Synced {', '.join(SHARED_ASSETS)} -> {VENDOR_DIR.relative_to(ROOT)}")


def check_vendor():
    ok = True
    for name in SHARED_ASSETS:
        src = LIB_DIR / name
        dst = VENDOR_DIR / name
        if not dst.is_file():
            print(f"FAIL: missing {dst.relative_to(ROOT)} (run: python scripts/package.py --sync)")
            ok = False
            continue
        if src.read_bytes() != dst.read_bytes():
            print(f"FAIL: {dst.relative_to(ROOT)} is out of sync with {src.relative_to(ROOT)} (run: python scripts/package.py --sync)")
            ok = False
    if ok:
        print("OK: chrome-extension/vendor matches lib/")
    return ok


def read_manifest_version():
    manifest = json.loads((CHROME_DIR / "manifest.json").read_text(encoding="utf-8"))
    return manifest.get("version", "0.0.0")


def add_tree(zf, base_dir, arc_prefix, skip_names=()):
    for path in sorted(base_dir.rglob("*")):
        if path.is_dir():
            continue
        if path.name in skip_names or path.name.startswith("."):
            continue
        rel = path.relative_to(base_dir).as_posix()
        arc = f"{arc_prefix}/{rel}" if arc_prefix else rel
        zf.write(path, arc)


def build_packages(version):
    sync_vendor()
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    ver = version.lstrip("v")

    phab_zip = DIST_DIR / f"phabricator-roadmap-ext-v{ver}.zip"
    with zipfile.ZipFile(phab_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        add_tree(zf, EXT_DIR, "extension", skip_names=(".gitkeep",))
        add_tree(zf, LIB_DIR, "lib")
        add_tree(zf, BIN_DIR, "bin")
        for extra in ("README.md", "CHANGELOG.md", "LICENSE", "params.example.json"):
            p = ROOT / extra
            if p.is_file():
                zf.write(p, extra)

    chrome_zip = DIST_DIR / f"phabricator-roadmap-chrome-v{ver}.zip"
    with zipfile.ZipFile(chrome_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        add_tree(zf, CHROME_DIR, "")
        for extra in ("LICENSE",):
            p = ROOT / extra
            if p.is_file():
                zf.write(p, extra)

    print(f"Built {phab_zip.relative_to(ROOT)} ({phab_zip.stat().st_size} bytes)")
    print(f"Built {chrome_zip.relative_to(ROOT)} ({chrome_zip.stat().st_size} bytes)")


def main():
    parser = argparse.ArgumentParser(description="Sync shared assets and build release archives.")
    parser.add_argument("--sync", action="store_true", help="Copy shared lib/ assets into chrome-extension/vendor/")
    parser.add_argument("--check", action="store_true", help="Verify chrome-extension/vendor/ matches lib/")
    parser.add_argument("--version", default=None, help="Release version (defaults to manifest.json version)")
    args = parser.parse_args()

    if args.check:
        sys.exit(0 if check_vendor() else 1)
    if args.sync and args.version is None:
        sync_vendor()
        return

    version = args.version or read_manifest_version()
    build_packages(version)


if __name__ == "__main__":
    main()
