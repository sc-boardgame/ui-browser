# Live verification — Iteration 6 (light smoke check, mock mode only)

**Date:** 2026-07-28
**Scope:** a deliberately time-boxed smoke check, run in place on `feat/iteration6` in
`/home/user/SyncedProgramming/sc-boardgame/ui-browser`. No worktree, no branch switch, no commits
to code. **No Java server was started and no two-seat game was driven.** This is explicitly *not*
the doc 05 §4 live acceptance script — see "What was NOT verified" below for why, and what that
means for acceptance box 41.

## Summary verdict

The app builds, the dev server boots cleanly, and the initial screen renders correctly in mock mode
with no console errors or unhandled rejections. The Inventory panel opens from the bottom bar and
shows its Units page; the Staging and Resources panels open alongside it without overlapping each
other or the bottom bar. The Commands area is absent, as expected in mock mode. **The three-page
Inventory navigator (arrows) and the Commands area could not be meaningfully exercised beyond
confirming their absence**, because — as the source itself documents — both are gated `live &&` and
render nothing at all in mock mode; this is by design, not a defect, but it means this check could
only confirm mock-mode behaviour, not the live behaviour the milestones (M23/M24, M9) actually
target. The full doc 05 §4 two-seat live script (Mobilize drag, retreat, destroy, auto-opening Build
modals on a real order, technology purchase) was **not attempted** — it requires a running Java
server and two browser seats, which this time-boxed pass explicitly excluded per instructions.
**Acceptance box 41 ("A live two-seat run completed...") remains open.**

## 1. Build and boot (doc 05 §4 prerequisite)

```
$ npm run build
> prebuild: npm --prefix ../ui-console run build   (tsc -p tsconfig.build.json)  — OK
> build: tsc -b && vite build
vite v8.1.5 building client environment for production...
✓ 872 modules transformed.
dist/index.html                  0.46 kB │ gzip:  0.29 kB
dist/assets/index-DQ8TQPiM.css  45.38 kB │ gzip:  8.50 kB
dist/assets/index-BUH_QE7J.js 1,464.47 kB │ gzip: 400.38 kB
✓ built in 241ms
```

Exit 0. One pre-existing chunk-size warning (>500 kB), unrelated to this iteration's changes.

```
$ npm run dev -- --port 5183 --strictPort
> predev: npm --prefix ../ui-console run build   — OK
VITE v8.1.5  ready in 105 ms
➜  Local:   http://localhost:5183/
```

Server started clean. Full dev-server log for the session (captured while the browser was attached,
see §2) contains **only** `[vite] Re-optimizing dependencies` (lockfile-change notice, harmless) and
repeated `THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.` warnings —
no errors, no stack traces, nothing added by this iteration's work.

**PASS.** This alone confirms something genuinely unverified before this pass: the 24 milestones
merged onto `feat/iteration6` do boot as a working Vite app.

## 2. Renders without exploding (headless browser)

Playwright (`chromium 1.62.0`, browser binaries already present in `~/.cache/ms-playwright`,
resolved and driven via a scratch npm install in `/tmp/pw-tmp` — **not** added to this repo's
`node_modules` or `package.json`) loaded `http://localhost:5183/` (mock mode, the app's default —
no server/game id needed) at 1440×900, with `console`, `pageerror` and `requestfailed` listeners
attached from before navigation.

**Full console transcript, first load through settle (~2.5s, `networkidle` + 1.5s):**

```
[console:debug] [vite] connecting...
[console:debug] [vite] connected.
[console:info] Download the React DevTools for a better development experience...
[console:warning] THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.
[console:warning] [.WebGL-...] GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels   (×4, then "will no longer repeat")
```

**Zero `pageerror` events. Zero `requestfailed` events. No unhandled rejection anywhere in the
transcript.** The WebGL "GPU stall" messages are a driver-level performance advisory from running
Chromium's software/virtual GL path in this sandboxed environment, not an application error, and it
self-silences after 4 occurrences ("this message will no longer repeat"). The `THREE.Clock`
deprecation warning is pre-existing (three.js library warning, not iteration-6 code) and repeats on
every render-loop frame during interaction — noisy but not a defect.

Screenshot of the initial render: [`screenshots/01-initial-render.png`](screenshots/01-initial-render.png).

**PASS** — the app renders without exploding, no runtime errors surfaced.

## 3. Targeted visual checks (mock mode)

All four checks below were run in the *same* Playwright session as §2, against the same
`localhost:5183` mock-mode load — no server, no game id.

### 3a. Initial screen: map + bottom bar, no visual collapse

Visible in `01-initial-render.png`: the three-planet map (Crebus Station / Vyctor V / Tarsonis),
faction/CP panel top-left, phase tabs (Planning/Execution/Regrouping) top-center, and along the
bottom bar: faction logo, **Inventory** button, unit-type buildable tiles (Marine/Firebat/.../
Battlecruiser), resource summary, strategy card slots, Bunker/Siege Mode tiles, hand of cards, and
Draw/Discard piles. No overlapping or clipped elements observed. **PASS.**

### 3b. Inventory panel opens; three-page navigator

Clicked the bottom bar's **Inventory** button (`getByRole('button', { name: /inventory/i })`,
matched exactly one element). Result: three panels opened simultaneously — **Resources** (top-left),
**Staging** (center — the ex-Parking modal), and a right-hand modal titled **Build** (the panel the
Inventory button opens; its header text is still "Build" — the rename in this iteration is the
bottom-bar *button* label, per doc 12). Screenshot:
[`screenshots/02-inventory-resources-staging-open.png`](screenshots/02-inventory-resources-staging-open.png).

The Build panel showed its Units page (Worker/Transport, then Barracks/Factory/Starport unit tiles)
— correct as the default/only page reachable in mock mode.

**The three-page navigator arrows were searched for and not found** (`aria-label*="next"`,
`aria-label*="forward"`, and `button:has-text(">")` selectors all returned zero matches; a click on
each candidate was attempted and produced no DOM change). Reading the source before concluding
anything was broken: `src/hud/build/BuildingModal.tsx` lines 998–1005 gate the entire
`.build-modal__inventory-nav` block on `live && showInventory` — **the navigator is live-only by
explicit design**, and the project's own test suite pins this exact behaviour
(`BuildingModal.inventoryNav.test.tsx`, describe block *"mock mode is untouched by the navigator (doc
12 §8 / this iteration's 'byte-identical' bar)"*: `renders no arrows at all, and always the Units
page, regardless of clicking anything`).

**So: what this check actually verified is that mock mode matches its own documented spec (no
arrows, Units-only) — which is correct. It did NOT and could not verify that the navigator itself
works** (cycling Units → Buildings/Modules/Base → Technology, doc 12 §6/§7, milestone M24) — that
requires live mode with a derived `OverlayPage`, i.e. a running server. **Not verified**, and
flagged here rather than silently treated as covered by "the Inventory panel opens" bullet above.

### 3c. Staging and Resources panels don't overlap the bottom bar or each other

Visible directly in `02-inventory-resources-staging-open.png`: Resources, Staging and Build all sit
in a row from y≈30 to y≈745, and the bottom bar starts at y≈757 — a clear gap, no overlap. The three
panels themselves are laid out side-by-side (Resources left edge to x≈270, Staging x≈280–825, Build
x≈835–1420) with no visible overlap between them either. **PASS** — confirms M6/M19's placement goal
at this one viewport size (1440×900). Not checked at other viewport sizes or on a "short window" as
doc 05 §5 (part two) calls for — out of scope for this time-boxed pass.

### 3d. Commands area absent in mock mode

`page.getByText(/^Commands/i).count()` returned **0** on the loaded page — no "Commands" heading or
toggle anywhere in the DOM. This matches the source: `src/live/hud/CommandsArea.tsx` lives entirely
under `src/live/`, and `src/live/liveWiring.ts` / `LiveHud.tsx` only mount live-tree components when
`useIsLiveMode()` is true, which mock mode never is. **PASS — correctly absent, as the task expected
(this is the correct result, not a failure).**

## What was NOT verified, and why

- **The entire doc 05 §4 two-seat live script (all 21 steps)** — Mobilize drag with per-drop
  highlighting, the `movedThisOrder` re-drag toast, illegal-drop toast, drop-back-on-origin no-op,
  cross-planet transport drag, the retreat gesture opening `live/hud/RetreatPicker`, a Build order's
  modals auto-opening, closing them with `×` without spring-back, the Commands area's *live* prompted
  states (not just its absence), Destroy targeting (own unit / opponent unit / mid-battle), the
  confirm-modal Deny/Confirm split, click-vs-drag disambiguation, a Research order's Technology page
  auto-open, a technology purchase with staged workers, and the Industrial Strategy payment overlay.
  **None of this was attempted.** It requires a real Java server (`server/`, `./gradlew run`) and two
  browser seats (or hotseat) actually playing through Setup → Planning → Execution → a Mobilize order
  → a Build order → a Research order → Regrouping. This task's instructions explicitly excluded
  starting a Java server or driving a two-seat game, and time-boxed the whole pass; I did not attempt
  a shortcut or partial version of it.
- **The Inventory navigator's actual cycling behaviour** (Units → Buildings/Modules/Base →
  Technology, and back) — confirmed unreachable in mock mode by design (§3b above), not exercised in
  live mode.
- **The Commands area's live-populated states** — its *absence* in mock mode was confirmed (§3d), but
  its documented live behaviour (appearing with a prompted command, e.g. "pass mobilize step" or
  "draw 3 combat cards", and disappearing again) was not and could not be checked without a server.
- **Any viewport other than 1440×900**, and the "short window" case doc 05 §5 calls out for the
  D2/M6/M19 no-overlap requirement.
- **`npm run lint` and `npm test`** were not re-run in this pass (the task states the build is
  "already known green"; I did not additionally re-verify lint/test counts here — if that matters,
  it should be done as its own check, not inferred from this smoke pass).

**Acceptance box 41 in doc 05 §5** — *"A live two-seat run completed with the console panel closed,
screenshots captured, `live-verification.md` written"* — **remains open.** This document satisfies
only the "screenshots captured, `live-verification.md` written" clause for a *mock-mode smoke check*;
it does not and cannot satisfy "a live two-seat run completed," because no such run happened.

## Artifacts

- Screenshots: `docs/agents/tasks/iteration6/screenshots/01-initial-render.png`,
  `docs/agents/tasks/iteration6/screenshots/02-inventory-resources-staging-open.png`
- Playwright driven from a scratch install at `/tmp/pw-tmp` (not part of this repo); dev server run
  via `npm run dev -- --port 5183 --strictPort`, stopped at the end of this pass. Neither the scratch
  install nor the dev-server log were committed.
