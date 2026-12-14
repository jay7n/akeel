#!/usr/bin/env python3
"""Validate catalog.json and write public/catalog.json.

The catalog is the single source of truth: three moods, each with a pool of
audio segments (3-6 min) and one looping background video. No database --
the player only reads this file.

    python3 scripts/build.py
"""
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "catalog.json"
OUT = ROOT / "public" / "catalog.json"
FFPROBE = "/opt/homebrew/bin/ffprobe"


def probe_seconds(path: pathlib.Path):
    if not path.exists():
        return None
    try:
        out = subprocess.run(
            [FFPROBE, "-v", "error", "-show_entries", "format=duration",
             "-of", "default=nw=1:nk=1", str(path)],
            capture_output=True, text=True, timeout=30,
        )
        if out.returncode == 0 and out.stdout.strip():
            return round(float(out.stdout.strip()), 2)
    except Exception:
        pass
    return None


def main() -> int:
    catalog = json.loads(SRC.read_text(encoding="utf-8"))
    seen = set()
    problems = []

    for mood in catalog.get("moods", []):
        mid = mood.get("id")
        if not mid:
            problems.append("mood without id")
            continue
        if mid in seen:
            problems.append(f"duplicate mood id: {mid}")
        seen.add(mid)

        for seg in mood.get("segments", []):
            f = seg.get("file", "")
            if not f:
                problems.append(f"{mid}: segment without file")
                continue
            # local file (dev) -> measure it; remote URL -> leave as-is
            if not f.startswith(("http://", "https://", "/")):
                local = ROOT / f
                secs = probe_seconds(local)
                if secs:
                    seg["seconds"] = secs
                elif not local.exists():
                    print(f"warning: {mid}: local file not found: {f}")
            seg.setdefault("title", "")

        if not mood.get("segments"):
            print(f"note: {mid} has no segments yet")

    if problems:
        for p in problems:
            print("error:", p, file=sys.stderr)
        return 1

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    total = sum(len(m.get("segments", [])) for m in catalog.get("moods", []))
    print(f"wrote {OUT} ({len(catalog.get('moods', []))} moods, {total} segments)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
