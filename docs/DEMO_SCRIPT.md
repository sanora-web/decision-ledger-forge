# Demo video: captions only, no voice (target 4:20, limit 5:00)

The video has **English subtitles only**. No narration, no music with third-party rights
(use no music, or a CC0 track). Captions are short, at most two lines of about 42 characters,
and stay on screen long enough to read (about 15 characters per second). Subtitle file: `docs/demo.srt`.

Because nothing is spoken, every scene needs the cursor to move slowly and to pause on what the caption talks about.

## Prep (on the demo site, before recording)
- App installed, four example decisions loaded (Apps → Decision Ledger → "Add four example decisions").
- Issue MSD-19 "Migrate the reporting service to MongoDB" exists on the demo site (project MSD), with the description from `docs/TESTING.md`.
- Rovo chat open on MSD-19 with the agent Decision Historian selected.
- Scene 10 depends on what is verified. Option A (only if the admin "Enable tools" toggle and the external client both worked): external MCP client connected to the app's endpoint. Option B (works through the Rovo Studio path in the Forge docs): a Rovo Studio custom agent that has the Decision Ledger tools added under Tools → Connected apps. Pick one and change the scene 10 caption in `demo.srt` to match; do not claim "any MCP client" for Option B.
- Browser at 1920×1080, zoom 110%, bookmarks bar hidden, notifications off.

## Scenes, on-screen captions and timing

| # | Time | Screen | Caption (summary; exact text and timing in demo.srt) |
|---|---|---|---|
| 1 | 0:00–0:14 | Old Jira issue, long comment thread scrolling | "Teams decide things in Jira comments." / "Then the thread gets buried." |
| 2 | 0:14–0:28 | New ticket: "Migrate the reporting service to MongoDB" | "Months later: a ticket reopens a closed question." / "Nobody remembers why we said no." |
| 3 | 0:28–0:42 | Title card: Decision Ledger (static, plain background) | "Decision Ledger" / "A Forge app that remembers what you decided, and why." |
| 4 | 0:42–1:15 | Open MSD-19, open the Decisions panel, warning appears | "The issue panel warns before work starts." / "DEC-2 flagged: this ticket proposes MongoDB," / "which DEC-2 already considered and rejected." |
| 5 | 1:15–1:40 | Zoom on the evidence line and the card ("Why", "Considered") | "Every flag shows its reason and the sentence behind it." / "It's a deterministic check in a Forge function. No LLM." |
| 6 | 1:40–2:05 | Add the comment "Decision: run the slow reports from a read replica because…", click Refresh | "A decision written in a normal comment..." / "...is picked up as not yet recorded." |
| 7 | 2:05–2:35 | Add to ledger → Preview → Save; show the new comment on the issue | "Preview first. Nothing is saved until you confirm." / "Saved as DEC-5, linked back on the issue." |
| 8 | 2:35–3:05 | Rovo chat: "Does this ticket go against anything we decided?" → answer with DEC-2 | "Same ledger in Rovo: the Decision Historian agent" / "(rovo:agent) cites DEC-2 with its reason and the rejected options." |
| 9 | 3:05–3:35 | Rovo chat: "Record that we freeze deploys during the last two days of a sprint, because QA needs a stable build." → preview → "yes" → DEC-6 | "Writing needs a preview and a yes." / "The app enforces it with a draft id, not just the prompt." |
| 10 | 3:35–4:05 | Admin → Connected apps → Decision Ledger (2 s), then MCP client: "search the decision ledger for feature flags" | "The same four actions are MCP tools (rovo:mcp)." / "Any MCP client can use them, as the signed-in user." |
| 11 | 4:05–4:20 | Project page with ledger, "Show superseded" on | "Decisions keep their reasons. Replaced ones stay as history." / "Built on Forge: UI Kit, KVS, rovo:agent, rovo:mcp." |

Final 4 seconds: black background with the Devpost project name and the repo URL (added once the repo exists).

Notes for the edit
- Scene 9 ends with the app's own recall: the "freeze deploys" sentence also shows DEC-3 as *Related* in the preview. Pause on it for a moment.
- Keep each cut at least 3 seconds longer than its caption, so the viewer isn't reading while the screen jumps.
- No third-party logos or trademarks beyond the Atlassian product UI itself being demonstrated.

## Capturing the screen recordings on the box (after deploy)

Everything below is free software already on the box (Xvfb, Google Chrome, ffmpeg) or installable with apt/pip/npm.

1. **Virtual display + browser**
   ```bash
   Xvfb :99 -screen 0 1920x1080x24 &
   export DISPLAY=:99
   google-chrome --no-first-run --user-data-dir=/workspace/contests/codegeist-2026/chrome-profile \
     --window-size=1920,1080 --window-position=0,0 --force-device-scale-factor=1.1 \
     https://<demo-site>.atlassian.net &
   ```
   The one-time Atlassian sign-in in this Chrome profile is the owner's step (or a short remote session). After that the profile stays logged in.
2. **Record**, one file per scene so retakes are cheap:
   ```bash
   ffmpeg -f x11grab -framerate 30 -video_size 1920x1080 -i :99 \
     -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p scene04.mp4
   ```
   Press `q` to stop. The pointer is drawn by default (`-draw_mouse 1`).
3. **Driving the browser**: scripted with Playwright or Puppeteer (`npm i playwright`, use the installed Chrome via `channel: 'chrome'`) so clicks, typing and pauses are repeatable. Add `await page.waitForTimeout()` pauses to match the table above. If automation proves flaky on Atlassian pages, fall back to a human driving the display.
4. **Assemble and burn in the subtitles**
   ```bash
   printf "file 'scene01.mp4'\nfile 'scene02.mp4'\n..." > list.txt
   ffmpeg -f concat -safe 0 -i list.txt -c copy raw.mp4
   ffmpeg -i raw.mp4 \
     -vf "subtitles=docs/demo.srt:force_style='FontName=DejaVu Sans,FontSize=26,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=3,Outline=1,Shadow=0,MarginV=40'" \
     -c:v libx264 -crf 20 -pix_fmt yuv420p -an final.mp4
   ```
   Burned-in captions (`-an` because there is no audio) are the safest choice: they are always visible, whatever player or YouTube setting the judges use. The rules ask for English; a burned-in track satisfies that without relying on YouTube's caption feature.
5. **Also upload the .srt to YouTube** as a captions file for the same video (Studio → Subtitles → Upload file). This is optional and gives judges a searchable transcript.
6. **Check before upload**: `ffprobe -v error -show_entries format=duration -of csv=p=0 final.mp4` must print less than 300 (aim for about 260). Watch the full file once, and confirm the captions can be read on a phone-sized preview.
7. **Upload** is the owner's login step (YouTube, Public visibility).
