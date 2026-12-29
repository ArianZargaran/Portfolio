#!/usr/bin/env python3
"""Verify shipped locked assets using only files in this repository.

Usage: python3 scripts/hero/verify_public_locks.py [--root DIR]
"""
import argparse, hashlib, json, sys
from pathlib import Path, PurePosixPath

HERE = Path(__file__).resolve().parent


def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def verify(root, manifest):
    errors = []
    root = Path(root).resolve()
    if manifest.get("version") != 1 or not manifest.get("files"):
        return ["Manifest is empty or has an unsupported version."]
    files = manifest["files"]
    for name, entry in sorted(files.items()):
        rel = PurePosixPath(name)
        path = root / name
        if rel.is_absolute() or ".." in rel.parts or not path.resolve().is_relative_to(root):
            errors.append(f"unsafe path: {name}")
        elif not path.is_file():
            errors.append(f"missing: {name}")
        elif digest(path) != entry.get("sha256"):
            errors.append(f"changed: {name}")
    extensions = set(manifest.get("protectedExtensions", []))
    for directory in manifest.get("protectedDirectories", []):
        base = root / directory
        if not base.exists():
            continue
        for path in sorted(base.rglob("*")):
            if path.is_file() and path.suffix.lower() in extensions:
                name = path.relative_to(root).as_posix()
                if name not in files:
                    errors.append(f"unexpected asset: {name}")
    return errors


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default=str(HERE.parent.parent))
    parser.add_argument("--manifest", default=str(HERE / "public-locks.json"))
    args = parser.parse_args()
    try:
        manifest = json.loads(Path(args.manifest).read_text())
        errors = verify(args.root, manifest)
    except (OSError, ValueError, TypeError, AttributeError) as e:
        print(f"Lock verification failed: {e}", file=sys.stderr)
        return 1
    if errors:
        print("\n".join(errors), file=sys.stderr)
        print(f"Lock verification failed: {len(errors)} problem(s).", file=sys.stderr)
        return 1
    print(f"Lock verification passed: {len(manifest['files'])} assets match.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
