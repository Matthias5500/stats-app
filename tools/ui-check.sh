#!/usr/bin/env bash
# Accessibility + speed check, free, no AI (v2.27). Usage: tools/ui-check.sh [data dir = ~/study]
# axe-core on every tab + sheet of both looks (local, against a copy of the data), Lighthouse on the live pages (setup screen, no data).
# Downloads axe-core + lighthouse from npm into a cache folder the first time. Needs Playwright + Chromium (cloud has both).
set -u
D="$(cd "$(dirname "$0")/.." && pwd)"; SRC="${1:-$HOME/study}"; [ -d "$SRC" ] || SRC="$D/../study"
C="${XDG_CACHE_HOME:-$HOME/.cache}/stats-ui-check"; mkdir -p "$C"; T="$(mktemp -d)"
[ -d "$C/node_modules/lighthouse" ] || (cd "$C" && npm i --no-audit --no-fund --ignore-scripts axe-core lighthouse >/dev/null 2>&1) || { echo "npm failed"; exit 2; }
tar -C "$SRC/" --exclude=./.git --exclude=node_modules --exclude='./courses/*/material' -cf - . | tar -C "$T" -xf - || exit 2
python3 -m http.server 8892 --bind 127.0.0.1 --directory "$D" >/dev/null 2>&1 & S1=$!
python3 "$D/tools/mock-github.py" "$T" 8893 >/dev/null 2>&1 & S2=$!
trap 'kill $S1 $S2 2>/dev/null' EXIT
export no_proxy=localhost,127.0.0.1 NO_PROXY=localhost,127.0.0.1 APP=http://localhost:8892 API=http://localhost:8893
export CHROME_PATH="${CHROME_PATH:-$(command -v chromium || command -v google-chrome || echo /opt/pw-browsers/chromium)}"
for i in $(seq 1 40); do curl -s "$APP/" >/dev/null && curl -s -o /dev/null "$API/" && break; sleep 0.25; done
L=https://matthias5500.github.io/stats-app
node "$D/tools/axe.cjs" "$C/node_modules/axe-core/axe.min.js" ,old/ & A=$!
"$C/node_modules/.bin/lighthouse" "$L/" --quiet --chrome-flags="--headless=new --no-sandbox" --output=json --output-path="$T/live.json" --only-categories=performance,accessibility,best-practices 2>/dev/null & B=$!
node "$D/tools/loop-check.cjs" & E=$!
wait $A $B $E
"$C/node_modules/.bin/lighthouse" "$L/old/" --quiet --chrome-flags="--headless=new --no-sandbox" --output=json --output-path="$T/old.json" --only-categories=performance,accessibility,best-practices 2>/dev/null
node -e 'for (const n of ["live","old"]) { try { const d = require(process.argv[1] + "/" + n + ".json"); console.log("Lighthouse", n, Object.values(d.categories).map((c) => c.title + " " + Math.round(c.score * 100)).join(" · "), "· first paint", d.audits["first-contentful-paint"].displayValue); } catch { console.log("Lighthouse", n, "no result"); } }' "$T"
