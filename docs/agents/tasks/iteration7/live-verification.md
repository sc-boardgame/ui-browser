# Live verification — Iteration 7 (basic core-flow smoke, by design)

**Date:** 2026-08-01
**Branch:** `feat/it7-liveverify`, worked in
`/home/user/SyncedProgramming/sc-boardgame/ui-browser/.claude/worktrees/liveverify`.

## Scope note (read this first)

This pass was **deliberately narrowed mid-task** to a basic core-flow smoke check: get a real
Java engine up, connect the real browser app to it, observe what happens, and take the
milestone-0.5 API measurement. **In-depth walking of doc 06 §5's full acceptance list — cross-seat
faction-picker verification, planet/z-axis/starting-forces drag gestures, the full "steps with no
UI" sweep — is explicitly out of scope for this pass** and is being done separately by hand. Every
acceptance box below not directly observed is marked **not attempted (out of scope)**, not "pass."

The honesty discipline follows `docs/agents/tasks/iteration6/live-verification.md`: nothing here is
recorded as passing unless it was actually observed.

## Summary verdict

A real two-seat game was provisioned against the real Java engine (seed `4242`, players `p1`/`p2`,
Brood War off, no variants) and driven via the HTTP API all the way to `PLACE_STARTING_FORCES`,
confirming the server side of the stack works end to end. **The browser app, however, could not be
brought up against this live game at all: every attempt (three separate loads, two different seat
tokens, two different points in Setup) crashed the entire React tree to a blank white page within
the first few render cycles**, before the faction picker or anything else ever painted. This is a
genuine, reproducible client defect (root-caused below), not a setup mistake on my part — confirmed
by reading the source, not just by the crash trace. Because of it, **the faction picker, cross-seat
greying, and every other browser-observable acceptance box in doc 06 §5 are unverified** — the app
never rendered anything past a blank page on a live connection.

The milestone-0.5 measurement was taken successfully, via the API only (no browser needed): **660
`PlaceStartingForces` candidates**, computed in ~30ms.

## 1. Getting a live game up

### 1.1 Deviation from doc 06 §0: `manager` and even a runtime `/admin/bootstrap` call, replaced by `SCBG_*` startup env vars

Per the task brief, `manager` is a dead end on this machine (`PROVISIONER=memory` fabricates an
unreachable `baseUrl`). I first followed the brief's own fallback and started the server plain, then
called `POST /admin/bootstrap`:

```bash
cd server && ./gradlew run
# game id: 015a5646-be01-41a5-a6d9-331252ca432c  (pre-provisioned player1/player2)

curl -s -X POST -H "X-Admin-Token: $ADMIN" -H "Content-Type: application/json" \
  -d '{"players":["p1","p2"],"ruleset":{"broodWar":false,"variants":[]},"seed":4242}' \
  http://localhost:7070/admin/bootstrap
# -> gameId 02ef1c6d-ea20-4186-95ba-02465eb2de26, seat tokens for p1/p2
```

This **worked for `/api/commands` and `/api/legal-commands`**, but `GET /api/view` (the endpoint the
browser app actually calls to bootstrap its connection) returned `401 {"error":"unknown or invalid
bearer token"}` for the freshly-minted p1/p2 tokens. This is a **documented** server behaviour, not a
bug I'm reporting: `server/docs/quickstart.md` §7 says plainly that "`GET /api/view` and the SSE feed
still observe the game that was live at startup until the process restarts." I confirmed it by
reading `ViewHandler`/`GameHostRegistry`: `/admin/bootstrap` swaps the *command/legal-commands* path
over to the new game via `GameHostRegistry.replace`, but `/api/view` was constructed once at server
startup against the *original* pre-provisioned game's `Seats`, and never re-reads the registry.

**Workaround used:** restart the server with `SCBG_PLAYERS`/`SCBG_RULESET`/`SCBG_SEED` env vars set,
so the desired game *is* the one the server is pre-provisioned with at startup — no `/admin/bootstrap`
call needed at all, and `/api/view` is correct from the first request:

```bash
cd server && SCBG_PLAYERS='p1,p2' SCBG_RULESET='{"broodWar":false,"variants":[]}' SCBG_SEED='4242' \
  ./gradlew run
```

```
game id: a28f5177-49c7-43ca-8a7c-f4c0c2f62878
seat token for "p1": 7MxHaEPOHyaqP2EXSKxFv4SKA3MCtO34oHhD6-NXKEQ
seat token for "p2": l34THeFzwfqpofflbV7cWBlALNBT4s0fJjNnYrW_PT4
admin token (X-Admin-Token): A58VAaWkvT2aiorQyp8mWKlCYJO3pWjeIjFTRzlXgQI
```

**Record this deviation:** the game used for the rest of this pass is **gameId
`a28f5177-49c7-43ca-8a7c-f4c0c2f62878`, seed `4242`, players `p1`/`p2`**, provisioned via `SCBG_*`
startup env vars, not `manager` and not a runtime `/admin/bootstrap` call. A future live-verification
pass that needs `/api/view` to work should use this same env-var route rather than bootstrap, or
restart the server after bootstrapping.

### 1.2 Dev server

```bash
cd .claude/worktrees/liveverify && npm run dev -- --port 5183 --strictPort
```

Came up clean; `predev` rebuilt `../ui-console` successfully (no fixing needed, no transient error
hit). Confirmed listening via `curl http://localhost:5183/`.

### 1.3 Scratch Playwright

`mkdir -p /tmp/pw-tmp && cd /tmp/pw-tmp && npm init -y && npm install playwright` — installed cleanly
against the already-cached Chromium in `~/.cache/ms-playwright/`. Not added to this repo.

Per instructions, **no coordinate-based drag automation over the WebGL canvas was attempted** — that
was explicitly dropped from scope. Playwright was used only to load the page, seed
`localStorage['sc-console:connection']` (shape read from `src/console/connectionConfig.ts`:
`{ baseUrl: '', seats: [{ token }] }`), and capture the console/network log + a screenshot.

## 2. What actually happened in the browser — the blocking defect

Three separate loads were attempted against the live game above:

1. p1's token, at `DETERMINE_FIRST_PLAYER` (before I'd realized p2 goes first under this seed).
2. p2's token, at the same point — confirming the result isn't seat- or turn-dependent.
3. (Both loads landed on/around `CHOOSE_FACTIONS`, the step the browser would need to render the
   faction picker.)

**Every load produced the same result: a blank white page**, with this console transcript:

```
[error] The result of getSnapshot should be cached to avoid an infinite loop
[pageerror] Maximum update depth exceeded. This can happen when a component repeatedly calls
  setState inside componentWillUpdate or componentDidUpdate. React limits the number of nested
  updates to prevent infinite loops.
[warning] An error occurred in the <SetupStaging> component. Consider adding an error boundary...
```

The same trace appears in the Vite dev-server log (`[Unhandled error] Error: Maximum update depth
exceeded`, stack rooted in `forceStoreRerender`/`updateStoreInstance`), so this is not a
Playwright/headless artifact — it happens in the real dev server too.

### Root cause (read from source, not guessed)

`src/hud/setup/SetupStaging.tsx` is mounted **unconditionally** by `HudOverlay` whenever live mode is
active (its own header comment says so explicitly — "a component that must observe a step transition
cannot be mounted behind that step"). Its very first hook call is:

```ts
// src/hud/setup/SetupStaging.tsx:289
const planetsInHand = useGameStore((s) => s.localPlayer.planetsInHand ?? [])
```

`src/state/gameStore.ts`'s initial/default state (`emptyLocalPlayer`, used until the first live
`seed()` call actually lands) does **not** set `planetsInHand` at all — it's an optional field
(`engine/types.ts:785`), so on every render before the first live projection arrives,
`s.localPlayer.planetsInHand` is `undefined` and the `?? []` fallback allocates a **new** array
literal every single call. Because this selector feeds Zustand's `useSyncExternalStore`, returning a
different reference on two consecutive calls against the *same* store state is exactly what trips
React's "getSnapshot should be cached" guard, which — with no `<SetupStaging>`-local or ancestor
error boundary anywhere in the tree (the console warning says so directly) — crashes the whole React
root to a blank page, permanently, before the real live connection (which necessarily takes at least
one network round trip) ever gets a chance to replace the default state and stop the loop.

This reproduced identically for both seat tokens and at two different points in Setup, so it is not
a race that sometimes resolves — on this build, a fresh browser load against a live game reaching
`HudOverlay` appears to crash **every time**, in dev mode with `StrictMode` (`src/main.tsx`) at
least. I did not test a production build (`vite build && preview`), since modifying/rebuilding to
test that further would have meant iterating on the defect rather than just reporting it — flagged
as an open question for whoever fixes this, not something I ruled out.

**I did not modify this code** — per instructions, defects are reported, not fixed, by this pass.

Screenshot: [`screenshots/01-live-load-crash-blank.png`](screenshots/01-live-load-crash-blank.png)
(blank — this is the actual, faithful capture of what the browser showed).

### Practical consequence for this verification pass

Because of this, **no browser-observable acceptance box could be checked**: the faction picker never
painted, so the six-card row, the accent colours, the cross-seat greying check, and everything else
under doc 06 §5 that requires the app to render past this point are all **not reached**, not merely
"not attempted by scope."

## 3. Milestone 0.5 — `PlaceStartingForces` candidate count (API-only, no browser needed)

Since the browser was blocked, this measurement was taken purely via `GET /api/legal-commands` /
`POST /api/commands`, per the task brief's explicit allowance. Starting from the same live game
(`a28f5177…`, seed `4242`), a small script looped "read legal-commands for each seat → submit the
first candidate → repeat" to drive through Setup:

```
[0] step -> DETERMINE_FIRST_PLAYER
[1] step -> CHOOSE_FACTIONS
[2] step -> PLACE_PLANETS_ROUND_1
[6] step -> PLACE_PLANETS_ROUND_2
[8] step -> PLACE_Z_AXIS_ROUTES
[9] step -> PLACE_STARTING_FORCES
```

Nine committed commands to reach `PLACE_STARTING_FORCES` — fast, no friction, no rejections.

At that point:

```bash
curl -s -H "Authorization: Bearer $P2" http://localhost:7070/api/legal-commands
```

- **p1** (KERRIGAN, not their turn): **0** candidates.
- **p2** (OVERMIND, base on `antiga_prime`): **660** `PlaceStartingForces` candidates.
  - Wall time: ~30ms (`time curl ...` — not noticeably slow at all).
  - Roster size: **5** (every candidate's `unitAreaIndexes` has length 5).
  - Area count: **3** (`antiga_prime` has areas 0/1/2, all three appear across the candidate set).
  - Routes from the base planet: **3** (`transportRoute` takes values 0/1/2 — matches the 3
    `NormalRoute`s touching `antiga_prime` in the wire state).

Doc 01 §3's naive formula (`areaCount ^ rosterSize × routes`) predicts `3^5 × 3 = 729`. The measured
number, **660**, is about 90% of that naive ceiling — consistent with some area-capacity constraint
pruning a fraction of the raw combinations (an area that can't legally hold all 5 units stacked on it
is excluded), though I did not chase the exact pruning rule; that's beyond this pass's scope. Either
way: **the real number is 660, not unbounded, and the fetch was fast**, not the risk R2 worried
about.

## 4. Per-acceptance-box result (doc 06 §5)

| Box | Result |
|---|---|
| Faction picker: six cards render for both seats, fixed order, portraits/accents/blurbs, starting-force numbers | **Not reached** — browser crashed to blank before paint (§2) |
| Cross-seat greying (seat 1 takes a faction → seat 2 sees it live) | **Not reached** — same crash blocks this entirely |
| Not-my-turn state (no card clickable, waiting caption) | **Not reached** |
| Planet placement, ghost/result agreement, base, z-axis, starting-forces drags | **Not attempted (out of scope this pass)** — per the narrowed brief, no drag automation was attempted, and the browser crash would have blocked observation anyway |
| Confirm row "N of M" | **Not attempted (out of scope)** |
| Steps with no UI pass cleanly | **Not verified through the browser** (blocked by the crash); verified indirectly via the API driver in §3, which passed through `DETERMINE_FIRST_PLAYER`/`ASSEMBLE_EVENT_DECK`/`DRAW_PLANETS`/`SPLIT_DECKS`/`DRAW_STARTING_HANDS` with no rejected commands and no stuck state |
| Regression (mock mode unaffected) | **Not attempted this pass** — no mock-mode check was run; the whole pass targeted live mode |
| Milestone 0.5 measurement | **Done** — 660 candidates, roster 5, areas 3, routes 3, ~30ms (§3) |

## 5. Other findings

- The `/api/view`-staleness-after-bootstrap behaviour (§1.1) is documented, not a new bug, but worth
  restating here since it's easy to hit and cost real time to diagnose: **`POST /admin/bootstrap`
  does not make `GET /api/view` (or the SSE feed) observe the new game** until the server process
  restarts. Anyone driving the browser app (as opposed to just the command API) against an
  admin-bootstrapped game needs to restart with `SCBG_PLAYERS`/`SCBG_RULESET`/`SCBG_SEED` instead, or
  restart the server *after* bootstrapping.
- The stray `server-server-1` Docker container (crash-looping on `UnknownHostException: postgres`)
  was left alone, as instructed — not needed, not touched.

## Artifacts

- `docs/agents/tasks/iteration7/screenshots/01-live-load-crash-blank.png` — the actual (blank)
  browser output on a live connection attempt.
- Playwright driven from a scratch install at `/tmp/pw-tmp` (not part of this repo, not committed).
  The API-driver script used for §3 (`drive.py`) also lived only in `/tmp/pw-tmp`.

## Cleanup

- Java server (`./gradlew run` with the `SCBG_*` env vars) killed.
- Dev server (`npm run dev -- --port 5183 --strictPort`) killed.
- `/tmp/pw-tmp` left in place (scratch, not part of the repo) but nothing from it committed.
- `git -C ../ui-console status` confirmed still on `main`, clean, before finishing.

## Note added by the iteration-7 final closing pass (after this run)

Everything above this note was captured **before** four rework streams landed on `iteration7` in
response to the defects this run (and the repo owner's own separate manual live pass) surfaced —
notably the `SetupStaging.tsx` crash this run's own §2 root-causes is fixed (a frozen module-level
fallback replaces the selector that minted a fresh array per `getSnapshot`), the staging area's tiles
and drag now render real 3D assets through a new shared `StagingTile` component instead of text/an
`<img>`/a DOM chip, the faction-picker gate was widened further, and the two rendering defects this
run could not have reached (the invisible half-placed z-axis marker; the invisible-blank-page crash
that blocked everything else here) are addressed. **Do not read this file's "not reached" / "blocked
by the crash" verdicts as the current state of the app** — they describe a build several fixes ago.
The closing pass's own acceptance record, updated with each fix and its evidence, is
[`acceptance-report.md`](./acceptance-report.md); the architectural account of what changed is
[`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md). This run's own
milestone-0.5 measurement (§3 — 660 candidates, ~30ms) and its documented `/api/view`-after-bootstrap
behaviour (§1.1) are unaffected by the rework and remain accurate. No new live run against a real
server was performed as part of the final closing pass; a fresh mock-mode load smoke (zero console
errors, zero failed requests) was done instead — see the closing pass's own report for that result.
