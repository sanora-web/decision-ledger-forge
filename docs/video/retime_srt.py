#!/usr/bin/env python3
"""Moves the cues of demo.srt onto the assembled timeline.
usage: retime_srt.py demo.srt out.srt  id:plan_start:plan_end:new_start:new_len  [...]
A cue belongs to the scene whose plan window holds its start time. It is SHIFTED with that scene
(never stretched), and cut at the end of the scene. Cues shorter than 0.8 s after the cut are dropped
with a message."""
import re, sys

def t2s(t):
    h, m, rest = t.split(":"); s, ms = rest.split(",")
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000

def s2t(x):
    x = max(0, x); ms = int(round(x * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

src, out, *scenes = sys.argv[1:]
sc = []
for a in scenes:
    i, ps, pe, ns, nl = a.split(":"); sc.append((i, float(ps), float(pe), float(ns), float(nl)))
blocks = re.split(r"\n\s*\n", open(src).read().strip())
res, n, dropped = [], 0, 0
for b in blocks:
    lines = b.split("\n")
    m = re.match(r"(\S+) --> (\S+)", lines[1])
    a, z = t2s(m.group(1)), t2s(m.group(2))
    hit = next((s for s in sc if s[1] <= a + 0.001 < s[2]), None)
    if not hit:
        dropped += 1; print("drop (no scene):", lines[2:], file=sys.stderr); continue
    _, ps, pe, ns, nl = hit
    na = ns + (a - ps)
    nz = min(ns + (z - ps), ns + nl - 0.05)
    if nz - na < 0.8:
        dropped += 1; print("drop (too short after cut):", lines[2:], file=sys.stderr); continue
    n += 1
    res.append(f"{n}\n{s2t(na)} --> {s2t(nz)}\n" + "\n".join(lines[2:]))
open(out, "w").write("\n\n".join(res) + "\n")
print(f"{n} cues written, {dropped} dropped")
