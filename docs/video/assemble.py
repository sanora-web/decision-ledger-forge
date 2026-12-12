#!/usr/bin/env python3
"""Assemble the Decision Ledger demo video (1920x1080, 30 fps, no audio, burned-in English subtitles).

Reads video-tools/scenes.conf. One line per scene:
    id  plan_start  plan_end  clips
clips are joined with '+'. A clip is video/raw/<name>.mp4, else video/scenes/<name>.mp4.
Each clip may carry options after '@', separated by commas:
    A-B        use the range A..B seconds of the clip      (A- = from A to the end, A = same as A-)
    xN         play that range N times faster (setpts), e.g. x3
    holdN      freeze the last frame until the piece is N seconds long
    blur=x/y/w/h   blur that rectangle (1920x1080 coordinates), e.g. the browser address bar
Times in scenes.conf (plan_start, plan_end) are seconds or m:ss. They only tell the subtitle step
which scene a cue belongs to: cues are SHIFTED into place (never stretched). If a scene's real length
differs from its plan length the script prints a notice with the real start and length.
Usage: assemble.py [--keep]    (ALLOW_MISSING=1 skips scenes whose clips are not recorded yet)
"""
import os, subprocess, sys, re, shutil

ROOT = os.environ.get("CODEGEIST_ROOT", "/workspace/contests/codegeist-2026")
V = os.environ.get("VIDEO_DIR", f"{ROOT}/video")
T = f"{V}/tmp/assemble"
CONF = f"{ROOT}/video-tools/scenes.conf"
SRT = f"{ROOT}/decision-ledger/docs/demo.srt"
OUT = f"{V}/final/decision-ledger-demo.mp4"
FF = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y"]

def to_s(x):
    x = str(x)
    if ":" in x:
        m, s = x.split(":"); return int(m) * 60 + float(s)
    return float(x)

def dur(p):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p]).decode())

def find_clip(name):
    for d in ("raw", "scenes"):
        p = f"{V}/{d}/{name}.mp4"
        if os.path.exists(p): return p
    return None

def parse_opts(spec):
    o = {"a": 0.0, "b": None, "speed": 1.0, "hold": None, "blur": None}
    for tok in [t for t in spec.split(",") if t]:
        if tok.startswith("x"): o["speed"] = float(tok[1:])
        elif tok.startswith("hold"): o["hold"] = float(tok[4:])
        elif tok.startswith("blur="): o["blur"] = [int(float(n)) for n in tok[5:].split("/")]
        elif re.fullmatch(r"[\d.:]+-[\d.:]*", tok):
            a, b = tok.split("-"); o["a"] = to_s(a) if a else 0.0; o["b"] = to_s(b) if b else None
        elif re.fullmatch(r"[\d.:]+", tok): o["a"] = to_s(tok)
        else: sys.exit(f"bad clip option: {tok}")
    return o

def norm(src, out, o):
    src_len = dur(src)
    b = o["b"] if o["b"] is not None else src_len
    b = min(b, src_len)
    length = b - o["a"]
    if length <= 0: sys.exit(f"empty range for {src}: {o}")
    vf = ["scale=1920:1080:force_original_aspect_ratio=decrease", "pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black", "setsar=1"]
    if o["speed"] != 1.0: vf.append(f"setpts=(PTS-STARTPTS)/{o['speed']}")
    vf.append("fps=30")
    out_len = length / o["speed"]
    if o["hold"] and o["hold"] > out_len:
        vf.append(f"tpad=stop_mode=clone:stop_duration={o['hold'] - out_len:.3f}"); out_len = o["hold"]
    vf.append("format=yuv420p")
    chain = ",".join(vf)
    if o["blur"]:
        x, y, w, h = o["blur"]
        chain = f"{chain},split[m][c];[c]crop={w}:{h}:{x}:{y},scale=max(2\\,{w}/24):max(2\\,{h}/14):flags=area,scale={w}:{h}:flags=neighbor[bl];[m][bl]overlay={x}:{y},format=yuv420p"
    subprocess.check_call(FF + ["-ss", f"{o['a']:.3f}", "-t", f"{length:.3f}", "-i", src, "-vf", chain, "-an",
                                "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-r", "30", out])
    return dur(out)

def srt_to_ass(srt_path, ass_path, plain_path):
    """Burn-in style: captions on the top band (the browser window frame has no content there);
    cues that start with [bottom] sit just above the footer instead (used for the terminal replay)."""
    def t2s(t):
        h, m, rest = t.split(":"); s, ms = rest.split(","); return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000
    def a2t(x):
        cs = int(round(x * 100)); h, cs = divmod(cs, 360000); m, cs = divmod(cs, 6000); s, cs = divmod(cs, 100)
        return f"{h}:{m:02d}:{s:02d}.{cs:02d}"
    head = ("[Script Info]\nScriptType: v4.00+\nPlayResX: 1920\nPlayResY: 1080\nWrapStyle: 2\nScaledBorderAndShadow: yes\n\n"
            "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
            "Style: Default,DejaVu Sans,45,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,3,4,0,8,40,40,6,1\n"
            "Style: Bottom,DejaVu Sans,45,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,3,4,0,2,40,40,80,1\n\n"
            "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n")
    ev, plain = [], []
    for b in re.split(r"\n\s*\n", open(srt_path).read().strip()):
        lines = b.split("\n"); m = re.match(r"(\S+) --> (\S+)", lines[1]); text = "\n".join(lines[2:])
        style = "Default"
        if text.startswith("[bottom]"): style = "Bottom"; text = text[len("[bottom]"):].lstrip()
        ev.append(f"Dialogue: 0,{a2t(t2s(m.group(1)))},{a2t(t2s(m.group(2)))},{style},,0,0,0,,{text.replace(chr(10), chr(92) + 'N')}")
        plain.append(f"{len(plain) + 1}\n{lines[1]}\n{text}")
    open(ass_path, "w").write(head + "\n".join(ev) + "\n")
    open(plain_path, "w").write("\n\n".join(plain) + "\n")

def main():
    shutil.rmtree(T, ignore_errors=True); os.makedirs(T); os.makedirs(f"{V}/final", exist_ok=True)
    allow_missing = os.environ.get("ALLOW_MISSING") == "1"
    scene_files, mapping, pos, n = [], [], 0.0, 0
    for line in open(CONF):
        line = line.strip()
        if not line or line.startswith("#"): continue
        sid, ps, pe, clips = line.split(None, 3)
        parts, missing = [], False
        for it in clips.split("+"):
            name, _, spec = it.partition("@")
            f = find_clip(name)
            if not f:
                print(f"missing clip: {name} (scene {sid})", file=sys.stderr); missing = True; continue
            n += 1; p = f"{T}/c{n}.mp4"; norm(f, p, parse_opts(spec)); parts.append(p)
        if missing:
            if allow_missing: continue
            sys.exit("stop: record the missing clips (see devpost/SHOT_LIST.md)")
        lst = f"{T}/s_{sid}.txt"
        open(lst, "w").write("".join(f"file '{p}'\n" for p in parts))
        sc = f"{T}/scene_{sid}.mp4"
        subprocess.check_call(FF + ["-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", sc])
        length = dur(sc)
        if sid != "end":
            plan = to_s(pe) - to_s(ps)
            mapping.append(f"{sid}:{to_s(ps)}:{to_s(pe)}:{pos:.3f}:{length:.3f}")
            note = "" if abs(plan - length) < 0.5 else f"   <-- plan said {plan:.1f}s; set plan to {pos:.1f}..{pos + length:.1f}"
            print(f"scene {sid:4s} start {pos:7.1f}  len {length:6.1f}{note}")
        else:
            print(f"scene {sid:4s} start {pos:7.1f}  len {length:6.1f}")
        scene_files.append(sc); pos += length
    open(f"{T}/list.txt", "w").write("".join(f"file '{p}'\n" for p in scene_files))
    subprocess.check_call(FF + ["-f", "concat", "-safe", "0", "-i", f"{T}/list.txt", "-c", "copy", f"{T}/joined.mp4"])
    subprocess.check_call(["python3", f"{ROOT}/video-tools/retime_srt.py", SRT, f"{T}/demo.retimed.srt", *mapping])
    srt_to_ass(f"{T}/demo.retimed.srt", f"{T}/demo.ass", f"{V}/final/demo.retimed.srt")
    subprocess.check_call(FF + ["-i", f"{T}/joined.mp4", "-vf", f"ass={T}/demo.ass",
                                "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p",
                                "-movflags", "+faststart", OUT])
    d = dur(OUT)
    print(f"final: {OUT}  duration={d:.1f}s  size={os.path.getsize(OUT)/1e6:.1f} MB")
    if d >= 300: print("WARNING: longer than 5:00, trim scenes", file=sys.stderr); sys.exit(2)

main()
