#!/usr/bin/env bash
# Free UI smoke test, no AI (2026-11-25). Runs before every push (.githooks/pre-push). Usage: tools/smoke.sh [data dir = ~/study]
# Copies the data (no .git) to a temp dir, starts the mock GitHub + a static server + headless Chromium, runs tools/smoke.mjs.
set -u
APPDIR="$(cd "$(dirname "$0")/.." && pwd)"; DATA_SRC="${1:-$HOME/study}"
W="$HOME/snap/chromium/common/stats-smoke"; rm -rf "$W"; mkdir -p "$W/data" "$W/shots" "$W/profile"   # snap Chromium can only use non-hidden dirs
[ -d "$DATA_SRC" ] || DATA_SRC="$APPDIR/../study"   # cloud: both repos side by side
tar -C "$DATA_SRC/" --exclude=./.git --exclude=node_modules --exclude='./courses/*/material' -cf - . | tar -C "$W/data" -xf - || exit 2
PA=8890; PM=8891; PC=9333
python3 -m http.server $PA --bind 127.0.0.1 --directory "$APPDIR" >/dev/null 2>&1 & S1=$!
python3 "$APPDIR/tools/mock-github.py" "$W/data" $PM >/dev/null 2>&1 & S2=$!
CHROME=$(command -v chromium || command -v chromium-browser || command -v google-chrome || echo /opt/pw-browsers/chromium)
SB=""; [ "$(id -u)" = 0 ] && SB="--no-sandbox"   # cloud container runs as root; Chromium refuses its sandbox there
export no_proxy=localhost,127.0.0.1 NO_PROXY=localhost,127.0.0.1
"$CHROME" $SB --headless=new --remote-debugging-port=$PC --user-data-dir="$W/profile" --no-first-run --disable-gpu about:blank >/dev/null 2>&1 & S3=$!
trap 'kill $S1 $S2 $S3 2>/dev/null' EXIT
for i in $(seq 1 40); do curl -s "http://127.0.0.1:$PC/json/version" >/dev/null && curl -s "http://127.0.0.1:$PA/" >/dev/null && break; sleep 0.25; done
node "$APPDIR/tools/smoke.mjs" "http://127.0.0.1:$PC" "http://localhost:$PA" "http://localhost:$PM" "$W/shots"; R=$?
if [ -d "$APPDIR/next" ]; then mkdir -p "$W/shots/next"; echo "preview (/next/):"; node "$APPDIR/tools/smoke.mjs" "http://127.0.0.1:$PC" "http://localhost:$PA/next" "http://localhost:$PM" "$W/shots/next" || R=1; fi
exit $R
