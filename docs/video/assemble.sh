#!/usr/bin/env bash
# Assemble the demo video. All logic lives in assemble.py (clip ranges, speed-ups, holds, blur, subtitles).
set -euo pipefail
exec python3 "$(dirname "$0")/assemble.py" "$@"
