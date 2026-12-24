# Stats

A small home-screen web app that reads a private GitHub repo with a fine-grained token (Contents: read **and write** on that one repo, because the app saves answers, logs and notes back) and shows daily stats as cards. The app holds no data: everything is fetched on the device at runtime, and the token never leaves the device.

The data repo needs a `stats.json` at its root (file paths, goals, time zone). Install: open the GitHub Pages URL in Chrome → ⋮ → Add to Home screen.

## Credits
Body outline polygons (muscle icons + muscle heatmap, `body.js`) come from [react-body-highlighter](https://github.com/GV79/react-body-highlighter) by GV79, MIT License, Copyright (c) 2020 GV79. Coordinates rounded; the full license notice is at the top of `body.js`.

The **Graph** tab draws the data repo's concept notes (`<graphRoot>/*/graph/**/*.md`) as one zoomable graph. Layout uses [d3-force](https://github.com/d3/d3-force) v3 with d3-dispatch, d3-quadtree and d3-timer (`vendor/d3-force.min.js`, ISC License, Copyright 2010-2021 Mike Bostock); the canvas renderer is this repo's own code.

Versions: the main address is the current app (v2 since 2026-11-12). `v1/` was deleted 25.11 (outsider audit: an untested copy sharing the same login/storage); git history has it. `v2/` only redirects to the main address.

## Smoke test (2026-11-25)
`tools/smoke.sh` = free headless check (no AI): copies the study data, starts the mock GitHub + Chromium at 390 px, clicks every tab + the 🤖 sheet, fails on JS/console errors, overflow or empty tabs; screenshots in `~/snap/chromium/common/stats-smoke/shots`. Runs automatically before every `git push` via `.githooks/pre-push` (`git config core.hooksPath .githooks`, once per machine). Skip once with `--no-verify` only with a reason.

## Runs + bosses (v2.14, currency removed in v2.20)
`loot.js`: runs (study sessions), boss (exam) readiness and a passive-tree view of the concept graph. The balance, drop labels, sounds and the "add spent time" sheet are gone. On a desktop with the optional local daemon (127.0.0.1:8792) the app updates live.

## Live graph (v2.16)
While Study → Graph is on screen, status changes appear without a reload: on a desktop with the local daemon its change events (≈ 1 s), elsewhere a 30 s check of the data repo's head commit (`If-None-Match`, a 304 costs no rate limit). Changed concepts fade to the new colour and send pulses along their links (forward along "Führt zu", fainter back along "Braucht"/"Ketten"); a locked concept whose prerequisites are all learned gets a light-blue "unlockable" ring. New or removed nodes rebuild the view but keep the camera and positions. Search dims non-matches instead of hiding them; Enter zooms to the matches. `tools/mock-github.py` serves `commits/main` for testing this.

## Daily update as tiles (v2.22)
`update.js`: the update sits on top of Today as tiles, nothing to open. Yesterday, sleep, study bars and the week row are computed in the app; `update.json` with `v: 2` only adds `big`, `focus` (tick = a resolved note of kind `done` in the notes CSV), `news`, `needs`, `note`. Week goals: `stats.json` → `updateGoals`. Updates without `v: 2` keep the old text view under "Older updates". Study time fixes: tags in `chatTags` no longer count as study, time rows without a session id count (as in the data repo's own script).

## Exam card (v2.21)
`plan.js`: card on top of Study → Overview, only when `stats.json` has `examCard`. Per dated row of the tracker's deadline table (date · item · course · effort): hours left = effort × (1 − learned share); share = topic table of the course (🟢 1, 🟡 ½, weighted by "(3 h)"), without one the course's study hours since `since`. The verdict is the worst date: hours due up to it minus the hours available before it (`hoursPerDay` from `start`, his real average after `avgAfterDays`). `move` lists which exam to suggest moving, in order; the first one that helps is shown. Maths test: `node tools/plan-check.mjs`. Gone once no exam is left in the window.

## Now marker + trail (v2.17)
"▶ jetzt": the concept whose `## Verlauf` has the newest line (`- YYYY-MM-DD HH:MM · …`, date-only = 00:00) gets a pulsing pink ring + label (DOM over the canvas, CSS animation, no redraw loop); the chip at the stage's top left jumps there (several in the same minute → each tap the next). Older than 6 h → no marker. Recomputed on every live sync. Pulses run ~2.3× slower (hop 1.5 s), and the last change's trail (ring on the changed node, its pulsed links + neighbours) stays lit until the next change, which fades it out. Search/selection/course dimming multiplies into both.

## Claim status (v2.18)
v2.18.1: parsed-node cache `GV` 2 → 3 (records parsed by v2.17 after the data push were reused). A statement line may end with its own status before the block id: `- text {🟡} ^k3` (🔴/🟡/🟢; no marker = inherits the concept). Statement dots, the node sheet's list (coloured bullet + "🔴 n · 🟡 n" count) and the statement sheet use it. Live: a marker change fades that dot to the new colour with one small ring pulse (no pulses along the lines) and becomes the persistent "last change" trail; it doesn't rebuild the view.

v2.18.2: statements with their own marker get their own glow (same radial-gradient pass as nodes, radius ×0.75 on top of the smaller claim dot, opacity ×0.55, same search/selection/course dimming); unmarked statements stay glow-less (inside the node glow). ~+0.7 ms/frame headless for 147 marked claims.

## One marker + self-healing live sync (v2.19)
"▶ jetzt" is now always one concept: when several share the newest Verlauf minute, the file written last wins (the daemon's file mtime; on GitHub/phone the node whose Verlauf the app saw change last; otherwise alphabetical). No "+N" chip any more. Live sync on the desktop: the daemon's `/nodes` carries a content hash `h` + mtime `mt` per node (`?text=1` adds the text); the app re-reads every file whose hash it hasn't applied (10 s poll + events), so a missed event, a daemon restart or a reload with GitHub behind the local files heals by itself. Before, one failed local request switched the app to GitHub mode until the next reload (= frozen colours / ▶). Daemon fetches time out after 8 s; a failed sync keeps its files dirty and retries in 3 s. Test hook: on localhost `?live=http://127.0.0.1:<port>` points the app at a test daemon.

## New look, preview at `/next/` ("Night Ridge", 2026-12-24)
`next/index.html` loads the same `app.js`, `log.js`, … as the live app (one codebase for data, logging, saving) and then `next/icons.js` + `next/next.js` + `next/next.css`, which only replace how pages are drawn. Same login and unsaved list as the live app; the live look is untouched. Flat dark surfaces, Barlow / Barlow Condensed (OFL, self-hosted), Lucide icons (ISC), one colour per area.
- **Day wheel** (Today, also for past days): 24 h with noon on top. Sleep, study blocks at their real times (same 20-minute rule as `studyTime()`), planned items, one icon per log; icons that are too close push each other apart.
- **Peaks:** study per day, height = minutes, snow from 3 h. **Trail:** exam card + "Coming up" in one line of dates. **Stats:** all four areas on one page. **Home:** chores as tiles that fill up until due.
- Going live = moving these files to the root (paths `../`), then deleting `next/`. `tools/smoke.sh` tests both. Don't put `data-tab` on anything but the nav buttons: the shared code finds them by it.
- v2.23: a spend typed into the app that also stands in the money table (same day + amount) counts once.

## Picture of the day + three old wishes (v2.24)
`pics.js`, used by both looks: `stats.json` → `pictures: [{ title, dir, start }]`. `dir` in the data repo holds `index.json` (`n`, `file`, `title`, `line`) + SVGs; day `start` shows picture 1, and so on. One tile on Today, the ones already shown stay as a gallery in Study → Overview. SVGs are stripped to plain shapes before they get into the page.
Also: mood and energy side by side in one chart (`pairBars`), the food sheet lists what's in for today, 💭 Dump opens the Notes board with the cursor in the field.

## Fixes after an independent review (v2.25)
Both looks: a page left open over 04:00 loads the new day · a ticked focus item can be undone (＋ → Undo) · the spend rule also needs a shared word, so two different €3 purchases both count · `pics.js` copies only known shapes and attributes (allowlist) · the newest started picture set is shown, the gallery shows all.
Preview: study blocks no longer get lost when sessions overlap (sort, then join) · wheel icons stay within 25 min of their time (outer lane, inner lane, then a number) · tap the wheel = the day as a list · study after midnight sits on a thin outer ring · graph uses the full height · trail shows exams, smaller things behind one button · Home sorted by most overdue · Esc closes sheets · offline copy via the root `sw.js`.

## Accessibility pass (v2.26)
Both looks, checked with axe-core: every input and chart has a label, one `<main>`, page title per tab, notes open with Enter, `/next/` no longer asks for a missing `sw.js`. Preview: the day wheel works from the keyboard, focus returns to where a sheet was opened.

## Preview: practical Today + seasons (v2.27)
Built from what the app was used for in two months (answers, up, teeth, mood, goodnight), only in `/next/`:
- `next/today.js`: **one button for the moment** ("I'm up" 04–13, "Close the day" from 20), one line when yesterday has gaps ("Fill in", also on any past day up to 3 weeks back, saved without a clock time) · **one text box** for everything else (a `dump` note, boss files it) · the 4 most used buttons of the last 30 days, the rest behind ＋ · **saves by itself** 8 s after the last change, never while a sheet is open or he's typing; offline it stays on the phone and tries again.
- No more generated cards for sleep, up, teeth, mood, energy: the button and the day sheet cover them. Questions from boss still show.
- 4 tabs (Notes opens from Today, the agent log from ⚙). News + last 7 days sit in one fold.
- `next/season.js`: a mountain ridge at the foot of Today. 1 Dec – 6 Jan snow and a lit tree, 31 Dec – 1 Jan fireworks (tap for more), 25 – 31 Oct Halloween, otherwise plain. `?season=ny` previews one. Emojis become drawn icons (not in notes, not the status colours).

## Saving can't double or lose entries (v2.28)
From an independent review, `log.js`, both looks: before anything is sent again the app checks whether GitHub already took the last commit (`inflight` + compare) · one open copy saves at a time (`navigator.locks`) · saved entries stay visible until fresh data is loaded (`saved` mark, dropped in `refresh()`) · Undo also lists the day that's open.
Preview: failed saves retry after 30 s … 5 min · a background redraw waits while there's typed text on the page · the big button follows the clock · up and asleep times can be corrected in the day sheet, nothing is prefilled · `tools/ui-check.sh` = axe + Lighthouse.

## The new look is the app (v3.0)
His "yes u can change it", 24.12.2026. `index.html` loads the shared files plus `next/` (look, Today, seasons). The old look stays at `/old/`, `/next/` forwards to the app. **To go back:** swap the contents of `index.html` and `old/index.html` (paths `../`) and bump the version.

## Northern lights (v3.1)
Idea from a TikTok he sent (24.12.2026). `next/season.js`: from 17:00 to 04:00 the ridge moves to the top of Today with an aurora when he studied: 1 h faint, 2 h more, 3 h full (same 3 h as the snow on a study peak). Below 1 h nothing shows and nothing nags. Not on 31 Dec / 1 Jan (fireworks). It moves for about 35 s after opening, then stands still (measured: ~0.15 of a processor core while moving, without a graphics chip; nothing after). `?aurora=1|2|3` previews it.

## Passive tree view removed (v3.2)
His "I literally never use the weird tree" (24.12.2026). `tree.js` + `tree.css` are in git history (last in v3.1). Locked and unlockable concepts still show in the graph.

## The living graph, exam map, new mountains (v3.3)
Prototypes he tried and loved on 24.12.2026 ("suspended in water", "insanely smooth"), then "go nuts".
- **`next/water.js`** = a skin over `graph.js` (`window.graphSkin`, hooks via `V.skin`; without the file graph.js draws as before, `/old/` does). Model, layout, camera, search, live changes stay in graph.js. Fluid on a 9 px grid + a steady current that bends around courses and dots; flow lines take the colour of the dots they pass; algae = light on a 5 px grid that wakes where water moves (+ plankton sparks), solid dots glow all the time (reef). Dots only get a screen offset, the layout is never touched.
- **Using it:** whole graph in view = a finger stirs, zoomed in = it moves the map, pinch = zoom, double tap = closer, tap a course = fly there, tap a dot = card (Open / Review it → a Claude session with `drill`). Search: list of hits, tap = fly there. Names curve around courses and, zoomed in, around each concept; statements wrap to 3–5 lines.
- **Time travel** (clock button): `files.graphHistory` CSV, day by day. **Due** chip + breathing dots (`DATA.reviews` from the tracker tables). **Today** chip: today's dots one after the other, plays once when there's something new.
- Settings panel in the lower half: water, 8 palettes + own colours, names, layout, courses. Saved on the device (`water`, `waterMine`).
- **Battery:** half speed after 25 s without a touch, stops after 3 min, never runs when hidden or under a sheet; fewer light lines when a phone is slow; reduced motion = still picture.
- `next/map.js`: exams as a hiking map on one screen ("too much friction" to scroll), "Show as list" switches. `next/season.js`: fractal mountains with sunny and shady sides.
- Review found 12 bugs, all fixed: among others a loop that never stopped after an off-screen change, fullscreen, water reset on every resize.

## One loop only (v3.3.1)
His report: smooth, then a slideshow after time travel, fine again after opening a dot. Cause: a wave started inside a frame called `wake()`, which added another endless animation loop (33 after one replay). `tools/loop-check.cjs` (part of `ui-check.sh`) guards it.

## Streak marks (v3.3.2)
Since `streakMarkFrom` in stats.json a day log without a `Streak:` line no longer counts as earned (his own rule); older days keep the old reading.

## Study time as lights (v3.4)
Prototype he loved ("I love that clock", 24.12.2026). `next/swarm.js`: one light = one tracked study minute (`DATA.lights`, `packLights()` in app.js, same rules as `studyTime()`). Tile on Stats → Study shows the clock (time of day), tap = full screen: Clock, All, Course, Month, Week, ▷ = watch it grow. Drawn by WebGL, plain canvas as fallback (`?flat`), sleeps 20 s after the last touch, freed on close.
**Big moment** (rare on purpose): full screen, only for new credits (the total from `files.curriculum`: sum of the ✅ rows, fires when it goes up), a streak longer than ever (once per streak) and every 100 hours. An exit check is not one (his call). Everything that was already true on the first start is old news; what was shown is kept on the device (`wins`, `winEcts`). Preview: `?win=ects|streak|hours`.

## Nearly done (v3.5)
From a TikTok he sent (goal gradient: people push harder close to the finish; car wash study, Nunes + Drèze 2006: 19 % vs 34 % finished). One line on Today under the quick buttons, only when a real goal is close, and it says what's left: last tooth thing in the evening · up to 30 min to 1 / 2 / 3 h of study · one gym session, run or weigh-in left this week (`updateGoals`) · up to 3 days to a new longest streak · up to 10 h to the next 100. First match wins, nothing close = no line, no invented head start. `nearGoal()` in `next/today.js`.
