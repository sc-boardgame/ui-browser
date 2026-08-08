# Iteration 12 — acceptance report (small-scale live smoke)

**Pass:** a maintainer-requested, deliberately small-scale live smoke run on `iteration12`
(`154579c`, all eleven milestones merged), against the priorities named in the task brief: **P1**
boot/crash check, **P2** a screenshot, **P3** the two things no unit test can judge (the depletion
marker's face orientation, `ROUTE_PICK_RADIUS` comfort). Follows iteration 7's
[`acceptance-report.md`](../iteration7/acceptance-report.md) as the format template and its honesty
discipline: nothing below is recorded as verified unless it was actually observed running, and
"not reached" is stated as plainly as a pass.

**Method.** A real Java server (`../server`, `./gradlew run`, Java 24) and a real Vite dev server
(`npm run dev`) were brought up and driven with a real (if RNG-blind) two-seat game over the network
— no mock mode. The browser side was exercised with Playwright's cached Chromium
(`~/.cache/ms-playwright/chromium-1234`, installed to a scratch `/tmp/pw-tmp`, not part of this
repo — the same approach iteration 7's live-verification pass used), launched headless with
`--use-angle=swiftshader` so the WebGL board actually rasterizes under a headless GPU. Console
messages, uncaught page errors, and failed requests were captured on every load. Game progression
was driven via the HTTP command API (`GET /api/legal-commands` → `POST /api/commands`), which is far
cheaper than clicking through 3D gestures and is the same technique iteration 7's own
`live-verification.md` used for its milestone measurement.

---

## Verdict summary

| Priority | Result |
|---|---|
| **P1 — boots, runs, zero console errors/exceptions** | **PASS.** Four separate live browser loads (fresh game at `CHOOSE_FACTIONS`; after Setup completed, at `PLANNING`; at `GAME_OVER`; and a no-console-panel capture) plus two full automated playthroughs (round 1 → `GAME_OVER`) — **zero console errors, zero uncaught exceptions, zero failed requests** on every load. |
| **P2 — screenshot the board** | **DONE.** Four PNGs, listed below, including the WebGL board actually rendering (not blank). |
| **P3a — depletion marker face orientation (M0)** | **NOT REACHED.** Requires drawing and resolving one of three specific event cards (Refinery Bombardement/Sabotage/Materials Shortage) during Regrouping — RNG-dependent, and reaching Regrouping at all proved expensive (see below). Not faked, not guessed. |
| **P3b — `ROUTE_PICK_RADIUS` comfort (M3)** | **NOT REACHED**, same reason: the pick radius in question is the one added for event-card route targeting (Stellar Maelstrom), reachable only after that card is drawn and played during Regrouping. |

---

## 1. Bringing the stack up

```
cd ../server && SCBG_PLAYERS='p1,p2' SCBG_RULESET='{"broodWar":false,"variants":[]}' SCBG_SEED='4242' ./gradlew run
# listens on 7070, prints seat tokens for p1/p2 and an admin token
cd ui-browser && npm run dev -- --port 5173 --strictPort
# predev rebuilt ../ui-console cleanly first; vite ready in ~110ms
```

Both came up clean on the first try. `GET /api/health` → `200 {"status":"ok"}`. `GET /` on 5173 →
`200`. No deviation from `../server/README.md` was needed this time (unlike iteration 7's pass,
which had to route around a stale `/api/view` after `/admin/bootstrap` — this run used the
`SCBG_*`-env-var route from the start, per that lesson).

## 2. P1 — boot and crash check

Four separate fresh browser loads were made against the real server (Playwright Chromium,
headless, `--use-angle=swiftshader`), seeding `localStorage['sc-console:connection']` with a real
seat token (the same shape `src/console/connectionConfig.ts` defines) and reloading:

1. **Fresh game, `CHOOSE_FACTIONS`.** Faction picker rendered for both seats immediately, six
   faction cards visible, accents distinct, "Waiting for another player to choose…" caption shown
   correctly for the not-my-turn seat.
2. **After Setup completed (`PlaceStartingForces` for both seats), at `PLANNING`.** The galaxy
   rendered: three planets, base markers, unit tokens, route corridors between planets, resource
   icons per area, the bottom inventory/hand strip, and the top phase tabs
   (Planning/Execution/Regrouping).
3. **At `GAME_OVER`** (after an automated playthrough ended in mutual base destruction — see §4).
4. **Same `PLANNING` state, with the `sc-console` panel closed**, for an unobstructed board view.

**Console transcript, verbatim, for every one of the four loads (identical each time):**

```
[debug] [vite] connecting...
[debug] [vite] connected.
[info] %cDownload the React DevTools for a better development experience: https://react.dev/link/react-devtools font-weight:bold
[debug] [vite] connecting...
[debug] [vite] connected.
[info] %cDownload the React DevTools for a better development experience: https://react.dev/link/react-devtools font-weight:bold
[warning] THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.
```

**Page errors: none, on any of the four loads.** **Failed requests: none, on any of the four
loads.** The `THREE.Clock` deprecation warning is pre-existing library noise (three.js itself, not
this iteration's code) and was present identically across every load, including the very first
faction-picker screenshot before any of this iteration's targeting code could have executed — it is
not attributed to iteration 12.

This is a clean result by the standard iteration 7's own pass set: that pass's first live load
crashed the entire React tree to a blank white page (`Maximum update depth exceeded`, no error
boundary). **No such crash, or any other crash, occurred here** across four loads spanning the
full lifecycle from a brand-new game through Setup, Planning, and an actual `GAME_OVER`.

## 3. P2 — screenshots

All under `/home/user/.claude/jobs/2c53b57e/tmp/smoke/` (not part of the repo):

| File | What it shows |
|---|---|
| `01-boot-faction-picker.png` | Fresh game, `CHOOSE_FACTIONS` — six faction cards, both seats, "Waiting for another player…" caption |
| `02-board-planning.png` | Full Setup complete, `PLANNING` phase — three planets, bases, units, routes, resource icons, hand/inventory strip (console panel open, covering the right third) |
| `03-game-over.png` | The same game after an automated playthrough ended in mutual base destruction, round 1 |
| `04-board-noconsole.png` | Same `PLANNING` state as (2), with the `sc-console` dev panel collapsed, for an unobstructed view of the board |

The WebGL canvas rendered real content in every capture (not a blank canvas) — `--use-angle=swiftshader`
was sufficient; no fallback to the cached Playwright binary beyond what was already used was needed.

## 4. P3 — what was attempted, and why it stopped short

**The honest constraint, stated first.** Both of P3's items depend on state that only exists after
a specific event card is drawn and resolved during **Regrouping**: the depletion marker needs
Refinery Bombardement, Refinery Sabotage, or Materials Shortage to actually run
(`RegroupingApplier.applyAreasDepletedByEventCard`, `../rulesEngine/src/main/java/engine/reduce/applier/RegroupingApplier.java:279`
— depletion is set **only** by that event-card path, never by ordinary harvesting); the
`ROUTE_PICK_RADIUS` in question (`sceneConstants.ts:154`) is specifically the one added for M3's
event-card route targeting (Stellar Maelstrom), same constraint. Both need round 1 combat to
resolve *without* ending the game, and then Regrouping's event-card draw to cooperate.

**Two independent attempts were made to get there via the HTTP command API** (submitting the
server's own offered legal commands — no coordinate-based UI automation attempted, same choice
iteration 7's live-verification made):

1. **Naive "always take the first legal candidate" driver.** Reached `PLANNING` → `EXECUTION`
   cleanly (Setup took 11 commands, identical shape to iteration 7's own 9-command Setup trace),
   then got stuck oscillating `PairSkirmish` ⇄ `UnpairSkirmish` indefinitely — a property of
   picking a fixed index from a list that offers its own exact reverse, not a product defect.
2. **A smarter driver** that avoids `Unpair*`/`Cancel*`/`Undo*`-shaped commands and rotates its
   pick when the same command-type set repeats. This broke the toggle loop and drove real combat
   resolution (`ConfirmArrangement`, `AssignSupport`, `PlaceStandardCard`, `ResolveSkirmish`,
   `Retreat`, `DestroyUnit`) — but **twice**, in two separate fresh games (same seed `4242`), ended
   the game in `GAME_OVER` during **round 1**, before Regrouping was ever reached: a
   `TakeEventCardOption` (a Special Order ability, not the targeted-event-card flow this iteration
   built) let one seat destroy the other's units/bases directly, and blind combat-command selection
   escalated to both bases destroyed within round 1.

At that point, per the task brief's explicit instruction — **"Do not sink the whole session into
reaching Regrouping Step 8 with two seats. If driving the game that far proves expensive, stop"** —
this was stopped rather than building a smarter/scripted AI to steer two seats through a
non-destructive round 1 and into Regrouping, which would have been exactly the kind of heroics the
brief rules out. No third attempt was made.

**Result: both P3 items are NOT REACHED, not inconclusive and not guessed.** Nothing here is
recorded as verified. Specifically:

- **Depletion marker face (M0):** unverified against the running app, exactly as the code's own
  header already says (`depletionMarkerGeometry.ts:63`, quoted below). Not contradicted, not
  confirmed — never observed rendering at all in this pass, because no area was ever depleted.
- **`ROUTE_PICK_RADIUS` comfort (M3):** unverified against the running app, exactly as that
  constant's own header already says (`sceneConstants.ts:147`, quoted below). The route corridors
  between planets are visible in `02-board-planning.png`/`04-board-noconsole.png`, but that is
  ordinary route rendering, not the invisible event-card pick-radius hit-test this item asks about,
  which only exists while a route-targeting event card's resolution is active.

**Quoted for the record, both already-honest code comments this pass could not move past:**

> `depletionMarkerGeometry.ts:63-66` — "⚠ UNVERIFIED AGAINST THE RUNNING APP. `PARTIALLY_DEPLETED`
> is assumed to be the model's un-rotated resting face (`0`); `FULLY_DEPLETED` is assumed to be the
> opposite face... If a live check ever shows yellow (partial) rendering on the red side or vice
> versa, flip these two values."

> `sceneConstants.ts:147-150` — "⚠ UNVERIFIED AGAINST THE RUNNING APP. Chosen by geometry reasoning
> only, not a live check... **This is the one number to tune** if a live session finds the route
> pick target too small (or too large) at default zoom."

Both remain exactly as unverified after this pass as before it. `ROTATION_X_BY_STATE` in
`depletionMarkerGeometry.ts:68-71` (`PARTIALLY_DEPLETED: 0`, `FULLY_DEPLETED: Math.PI`) was **not**
observed to be swapped or correct — it was never observed at all. **This is not a defect finding;
it is an unresolved unknown**, identical in kind to the one iteration 7's own report closed several
of its boxes with.

## 5. What this report cannot tell you

Everything beyond P1/P2 above: the faction-picker cross-seat live update, the planet/z-axis drag
gestures, the new iteration-12 targeting surfaces themselves (area/route click-to-target, the
opponents'-play-area picker, the common-play-area corner, the branch step, the transport
gain/relocate drags) — **none of these were exercised in this pass**. The task brief scoped this
run to P1/P2 always, P3 only if reachable without heroics, and explicitly named Regrouping Step 8
as the boundary not to chase. Reaching it — deterministically, without two RNG-blind API-driven
seats destroying each other in round 1 — would need either much more careful/strategic command
selection or real UI-level play, which was judged out of scope for a "small-scale" pass.

## 6. Cleanup

- Playwright Chromium processes: closed by each script (`browser.close()`).
- Java server (`./gradlew run` with the `SCBG_*` env vars): killed; `./gradlew --stop` also run to
  stop the Gradle daemon it started.
- Vite dev server (`npm run dev -- --port 5173 --strictPort`): killed.
- Confirmed after cleanup: `ss -ltnp` shows nothing on `7070` or `5173`.
- Scratch Playwright install (`/tmp/pw-tmp`, `npm init -y && npm install playwright`, plus the
  driver/smoke scripts written there): left in place as scratch, not part of this repo, nothing
  from it committed — same convention iteration 7's pass used.
- `git status` in `ui-browser`: clean except this report. `git status` in `../ui-console` and
  `../server`: unchanged from before this pass (both carry pre-existing untracked `.claude/`
  directories and, in `ui-console`, a pre-existing `tsconfig.tsbuildinfo` — neither touched by this
  pass).
- No code under `src/` or `scripts/` was modified. No defect was fixed; none was found either —
  the one thing this pass found is an absence of evidence on two already-flagged unknowns, not a
  new finding.
