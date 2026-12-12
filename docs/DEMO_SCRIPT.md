# Demo video: captions only, no voice (target 4:20, limit 5:00)

The video has **English subtitles only**. No narration, no music with third-party rights
(use no music, or a CC0 track). Captions are short, at most two lines of about 42 characters,
and stay on screen long enough to read (about 15 characters per second). Subtitle file: `docs/demo.srt`.

Because nothing is spoken, every scene needs the cursor to move slowly and to pause on what the caption talks about.

## Prep (on the demo site, before recording)
- App installed, four example decisions loaded (Apps → Decision Ledger → "Add four example decisions").
- Issue MSD-19 "Migrate the reporting service to MongoDB" exists on the demo site (project MSD), with the description from `docs/TESTING.md`.
- Rovo chat open on MSD-19 with the agent Decision Historian selected.
- Scene 10 is verified: a site admin clicked **Enable tools** and the official MCP Python SDK client completed OAuth consent, listed the four tools and ran two of them. It is shown as a terminal replay of that real output (`video-tools/make_mcp_terminal.py`), after a short look at the admin page. A Rovo Studio custom agent was not tested, so the video must not show or claim one.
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
| 10 | 3:35–4:05 | Admin → Connected apps → Decision Ledger → "Enable tools" (4 s), then terminal clip `scene10_mcp_terminal.mp4`: tools/list, search-decisions "database", check-decision-conflicts | "The same four actions are MCP tools (rovo:mcp)." / "An external MCP client signs in and calls them as that user." |
| 11 | 4:05–4:20 | Project page with ledger, "Show superseded" on | "Decisions keep their reasons. Replaced ones stay as history." / "Built on Forge: UI Kit, KVS, rovo:agent, rovo:mcp." |

Final 4 seconds: black background with the Devpost project name and the repo URL (added once the repo exists).

Notes for the edit
- Scene 9 ends with the app's own recall: the "freeze deploys" sentence also shows DEC-3 as *Related* in the preview. Pause on it for a moment.
- Keep each cut at least 3 seconds longer than its caption, so the viewer isn't reading while the screen jumps.
- No third-party logos or trademarks beyond the Atlassian product UI itself being demonstrated.

## Capturing and assembling on the box

A copy of the assembly scripts (clip ranges, speed-ups, holds, blur, burned-in captions) is in `docs/video/`; the working copy used for recording lives outside this repository, in `/workspace/contests/codegeist-2026/video-tools` (`rec_start.sh`, `rec_stop.sh`, `fit_window.sh`, `make_mcp_terminal.py`, `make_cards.py`, `assemble.sh`, `scenes.conf`). The per-scene clip names, lengths and steps are in `devpost/SHOT_LIST.md`.

- The browser runs on X display :83 and is captured with ffmpeg `x11grab` at 1920x1080, 20 fps, CRF 28, no audio.
- The title card, the MCP terminal replay (real output of the 2026-12-12 run) and the end card are rendered by script.
- `assemble.sh` normalises the clips to 1920x1080 at 30 fps, cuts each scene to its planned length (plus at most 2 s), re-times `demo.srt` to the real clip lengths, burns the captions in and writes `video/final/decision-ledger-demo.mp4`. It reports a warning above 300 s.
- Burned-in captions (no audio track) are used so they are visible in any player. Optionally upload `demo.srt` to YouTube as well. The upload itself is the owner's login step.
