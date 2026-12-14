#!/usr/bin/env python3
"""Turn a generated clip into a seamless loop.

Two ways to close the seam:

  --pingpong       play a monotonic segment forward, then reverse it. Start and
                   end are the same frame; the turnaround is a smooth velocity
                   reversal. Best for a clip that pushes in and pulls back.
  --blend N        overlap the last N seconds with the head (circular
                   crossfade). Best when the motion already returns naturally.

    python3 scripts/make_loop.py in.mp4 out.mp4 --pingpong --target 7
    python3 scripts/make_loop.py in.mp4 out.mp4 --min 5.5 --max 10 --blend 1.5
"""
import argparse
import json
import pathlib
import subprocess
import sys

import numpy as np

FF = "/opt/homebrew/bin/ffmpeg"
FP = "/opt/homebrew/bin/ffprobe"
AW, AH = 480, 270


def probe(path):
    out = subprocess.run(
        [FP, "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height,r_frame_rate:format=duration",
         "-of", "json", str(path)],
        capture_output=True, text=True, timeout=60,
    )
    info = json.loads(out.stdout)
    st = info["streams"][0]
    num, den = st["r_frame_rate"].split("/")
    fps = float(num) / float(den) if float(den) else 24.0
    return int(st["width"]), int(st["height"]), fps, float(info["format"]["duration"])


def decode(path, w, h, timeout=1800):
    p = subprocess.run(
        [FF, "-v", "error", "-i", str(path),
         "-vf", "scale=%d:%d:flags=area" % (w, h),
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        capture_output=True, timeout=timeout,
    )
    if p.returncode != 0:
        raise RuntimeError(p.stderr[-500:].decode("utf-8", "replace"))
    raw = np.frombuffer(p.stdout, dtype=np.uint8)
    n = len(raw) // (w * h * 3)
    return raw[: n * w * h * 3].reshape(n, h, w, 3)


def decode_full(path, w, h):
    return decode(path, w, h)


def encode(frames, dst, w, h, fps):
    proc = subprocess.Popen(
        [FF, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
         "-s", "%dx%d" % (w, h), "-r", str(fps), "-i", "-",
         "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "18",
         "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(dst)],
        stdin=subprocess.PIPE,
    )
    proc.stdin.write(frames.tobytes())
    proc.stdin.close()
    proc.wait()
    if proc.returncode != 0:
        raise RuntimeError("encode failed")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--min", type=float, default=5.5)
    ap.add_argument("--max", type=float, default=10.0)
    ap.add_argument("--blend", type=float, default=0.0, help="seconds of tail rolled into the head")
    ap.add_argument("--pingpong", action="store_true")
    ap.add_argument("--target", type=float, default=7.0, help="target loop seconds (pingpong)")
    ap.add_argument("--start", type=float, default=0.0, help="skip this many seconds of the clip (pingpong)")
    args = ap.parse_args()

    src = pathlib.Path(args.src)
    dst = pathlib.Path(args.dst)
    W, H, fps, dur = probe(src)

    if args.pingpong:
        half = int(round(args.target * fps / 2))
        full = decode_full(src, W, H)
        start = int(round(args.start * fps))
        half = max(2, min(half, len(full) - start - 1))
        seg = full[start : start + half + 1]
        out = np.concatenate([seg, seg[-2:0:-1]], axis=0)
        encode(out, dst, W, H, fps)
        report = {"src": str(src), "dst": str(dst), "mode": "pingpong",
                  "loop_seconds": round(len(out) / fps, 3), "frames": int(len(out)), "start_frame": start,
                  "fps": fps, "size": [W, H]}
        dst.with_suffix(".loop.json").write_text(json.dumps(report, indent=2))
        print(json.dumps(report, ensure_ascii=False))
        return 0

    frames = decode(src, AW, AH)
    n = len(frames)
    g = frames.astype(np.float32).mean(axis=3)
    ref = np.median(g, axis=0)
    mask = np.abs(g - ref).max(axis=0) > 10
    if mask.sum() < 100:
        mask = np.ones(mask.shape, dtype=bool)
    diffs = np.array([np.abs(g[i] - g[i + 1])[mask].mean() for i in range(n - 1)])
    med = float(np.median(diffs)) if len(diffs) else 0.0

    lo = max(2, int(round(args.min * fps)))
    hi = min(n - 1, int(round(args.max * fps)))
    if hi <= lo:
        print("bad search window (clip %.2fs, %d frames)" % (dur, n), file=sys.stderr)
        return 1

    cands = []
    for e in range(lo, hi + 1):
        seam = float(np.abs(g[e - 1] - g[0])[mask].mean())
        cands.append((seam / med if med else seam, e))
    cands.sort()
    best_ratio, best_e = cands[0]
    print("clip %.2fs %dx%d %.2ffps, median motion %.3f" % (dur, W, H, fps, med))
    print("best seam: end frame %d (%.2fs) ratio %.2f" % (best_e, best_e / fps, best_ratio))

    full = decode_full(src, W, H)[:best_e]
    w = int(round(args.blend * fps))
    w = max(0, min(w, best_e - 2))
    if w:
        out = full[: best_e - w].astype(np.float32)
        t = np.linspace(0, np.pi / 2, w, dtype=np.float32)[:, None, None, None]
        head = full[:w].astype(np.float32)
        tail = full[best_e - w:best_e].astype(np.float32)
        out[:w] = head * np.sin(t) + tail * np.cos(t)
        out = np.clip(out, 0, 255).astype(np.uint8)
    else:
        out = full

    encode(out, dst, W, H, fps)
    report = {"src": str(src), "dst": str(dst), "mode": "blend",
              "loop_seconds": round(len(out) / fps, 3), "end_frame": best_e,
              "blend_frames": w, "source_seam_ratio": round(best_ratio, 2),
              "fps": fps, "size": [W, H]}
    dst.with_suffix(".loop.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
