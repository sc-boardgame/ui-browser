# Label verification — V1 (`PlacePlanet` attach side) and V2 (unit area suffix)

**Date:** 2026-07-27
**Server under test:** `$W/server` at commit `b508de5`, engine-ref `bf6039b`
(`Fix Command.RevealOrder to take (player, planet), not (player, OrderId)`) — the one BEFORE
`b7d2bc8` (`PlacePlanet.Attachment's existing-planet side now printed, not compass`), so it still
sends the pre-rename field name `existingSide`. Started via `./gradlew run --args="7113"`; confirmed
`GET /api/catalog` → `schemaVersion: 31` before driving anything. Port 7070 (old server,
`schemaVersion` 23 per the task brief — observed 33 on this host, in any case untouched) and ports
7111/7112 (other agents) were never touched. The server was killed at the end of this run (PIDs
2303718/2304075); `curl -m 2 http://localhost:7113/api/health` now fails to connect.

**`ui-console` under test:** `$W/ui-console` at commit `1f6c0ae` (`feat(labels): unit labels name
the area the unit stands in`), the tip of both label fixes, with `dist/` built from that commit.
`$W/ui-browser`'s `node_modules/sc-console` symlinks to it, so every `labelCommand` call quoted
below — including the ones made directly from `ui-browser`'s own source paths — is running the
actual shipped fix, not a re-implementation.

This is a real, live run: a Python driver script (`drive.py`, ad hoc, not committed) hit the actual
HTTP server over `localhost:7113`, submitting real `POST /api/commands` and reading real
`GET /api/legal-commands` / `GET /api/status` / `GET /api/view` responses, first-legal-command each
step (with both seats probed directly per step, since `currentPlayer` reads `null` during several
Setup sub-steps even though one seat has legal commands — a detail worth noting for any future
driver, not a defect in scope here). It reached round 1 EXECUTION with an open Mobilize order in 22
submitted commands: Setup (faction choice → an attached `PlacePlanet` → base placement → z-axis
routes → starting forces) → Planning (order placement) → Execution (Mobilize, offering
`TransportUnit` for two Zerg Hydralisks). All commands/labels quoted below are copy-pasted from
actual tool output (`verify_labels.mjs`, `node`), not reconstructed by hand.

## Summary verdict

- **V1 (PlacePlanet attach-side `undefined`): VERIFIED FIXED.** Both engine field spellings
  (`existingSide`, the real server's own spelling here, and a simulated `existingPlanetPrintedSide`)
  produce a correct, `undefined`-free label through `sc-console`'s real `labelCommand`.
- **V2 (unit area suffix), `sc-console` core: VERIFIED FIXED** — when the caller threads `view`
  into `LabelCtx`, `labelCommand` correctly prints the unit's CURRENT area (from
  `view.state.units`), not the command's `destAreaIndex`.
- **V2, `ui-browser`: WAS STILL BROKEN — now fixed in this branch.** All three places
  `ui-browser` builds a `LabelCtx` (the console panel's menu tree, the confirm screen, and the
  live map's chooser popover) built it with `catalog`/`routes` only and never threaded `view`
  through, so `sc-console`'s real, working fix was silently inert everywhere in the browser: the
  area suffix the user asked for (`Zergling #1 a1`) never rendered in this app, regardless of how
  correct the console-core fix was. This is exactly the shape of gap the task asked to hunt for —
  found by reading the three call sites and then reproduced with the real server's own `TransportUnit`
  commands (below) before being fixed. Fix: `view` (or the live map's `wireView`) threaded into all
  three `LabelCtx` literals. See "Fix applied" below.

## V1 — `PlacePlanet`, attached, both engine spellings

Driven to a real attach point (`helios`, attaching to the already-placed `braken`) and pulled
straight from `GET /api/legal-commands` (three of the several attach-side/rotation candidates the
server actually offered):

```json
{"@type":"PlacePlanet","player":"player1","planet":"helios","attachment":{"existingPlanet":"braken","existingSide":"NORTH","newPlanetPrintedSide":"NORTH"}}
{"@type":"PlacePlanet","player":"player1","planet":"helios","attachment":{"existingPlanet":"braken","existingSide":"NORTH","newPlanetPrintedSide":"EAST"}}
{"@type":"PlacePlanet","player":"player1","planet":"helios","attachment":{"existingPlanet":"braken","existingSide":"NORTH","newPlanetPrintedSide":"SOUTH"}}
```

Run through the real `labelCommand` (`sc-console/core`, commit `1f6c0ae`) exactly as the console
does — `{ catalog, routes }` built from the real `/api/catalog` and `/api/view` responses:

```
place planet Helios, attached to Braken/NORTH (via its NORTH side)
place planet Helios, attached to Braken/NORTH (via its EAST side)
place planet Helios, attached to Braken/NORTH (via its SOUTH side)
```

No `undefined` in any of the three. This is the real server's own spelling
(`existingSide` — this engine pin is before `b7d2bc8`), so it is exercising exactly the fallback
branch of `attachmentPrintedSide` (`attachment.existingPlanetPrintedSide ?? attachment.existingSide`)
the fix commit says it would.

**Simulated post-rename server** (same three commands, `existingSide` renamed to
`existingPlanetPrintedSide` in the JSON before it reaches `labelCommand` — standing in for an
engine at or after `b7d2bc8`):

```json
{"@type":"PlacePlanet","player":"player1","planet":"helios","attachment":{"existingPlanet":"braken","newPlanetPrintedSide":"NORTH","existingPlanetPrintedSide":"NORTH"}}
{"@type":"PlacePlanet","player":"player1","planet":"helios","attachment":{"existingPlanet":"braken","newPlanetPrintedSide":"EAST","existingPlanetPrintedSide":"NORTH"}}
{"@type":"PlacePlanet","player":"player1","planet":"helios","attachment":{"existingPlanet":"braken","newPlanetPrintedSide":"SOUTH","existingPlanetPrintedSide":"NORTH"}}
```

```
place planet Helios, attached to Braken/NORTH (via its NORTH side)
place planet Helios, attached to Braken/NORTH (via its EAST side)
place planet Helios, attached to Braken/NORTH (via its SOUTH side)
```

Identical output, no `undefined`, under both spellings. **V1: VERIFIED.**

## V2 — unit labels naming the area

Driven to a real Mobilize order (`order.index: 1`, `MOBILIZE`) offering `TransportUnit` for two
Zerg Hydralisks. `GET /api/legal-commands` (a representative slice):

```json
{"@type":"TransportUnit","player":"player1","order":{"owner":"player1","type":"MOBILIZE","special":false,"index":1},"unit":{"type":"zerg_hydralisk","index":1},"route":0,"destAreaIndex":0}
{"@type":"TransportUnit","player":"player1","order":{"owner":"player1","type":"MOBILIZE","special":false,"index":1},"unit":{"type":"zerg_hydralisk","index":1},"route":0,"destAreaIndex":1}
{"@type":"TransportUnit","player":"player1","order":{"owner":"player1","type":"MOBILIZE","special":false,"index":1},"unit":{"type":"zerg_hydralisk","index":1},"route":0,"destAreaIndex":2}
{"@type":"TransportUnit","player":"player1","order":{"owner":"player1","type":"MOBILIZE","special":false,"index":1},"unit":{"type":"zerg_hydralisk","index":2},"route":0,"destAreaIndex":0}
{"@type":"TransportUnit","player":"player1","order":{"owner":"player1","type":"MOBILIZE","special":false,"index":1},"unit":{"type":"zerg_hydralisk","index":2},"route":0,"destAreaIndex":1}
{"@type":"TransportUnit","player":"player1","order":{"owner":"player1","type":"MOBILIZE","special":false,"index":1},"unit":{"type":"zerg_hydralisk","index":2},"route":0,"destAreaIndex":2}
```

Ground truth from the real `GET /api/view` response, `state.units` (the source `unitAreaIndex` in
`sc-console`'s `labels.ts` reads — never the command's `destAreaIndex`):

```
zerg_hydralisk #1: controller player1, planet braken, areaIndex 0
zerg_hydralisk #2: controller player1, planet helios, areaIndex 1
```

Note `destAreaIndex` on the commands above cycles through 0/1/2 for BOTH units — if the label used
`destAreaIndex` (the thing the task brief warned against), it would print a different, wrong, and
changing suffix per candidate for the SAME unit. The correct suffix is constant per unit and comes
only from `state.units`.

### `sc-console` core, `LabelCtx` WITHOUT `view` (what every `ui-browser` call site actually built until this fix):

```
transport Hydralisk #1 via r0 (Braken ↔ Helios) to area 0
transport Hydralisk #1 via r0 (Braken ↔ Helios) to area 1
transport Hydralisk #1 via r0 (Braken ↔ Helios) to area 2
transport Hydralisk #2 via r0 (Braken ↔ Helios) to area 0
transport Hydralisk #2 via r0 (Braken ↔ Helios) to area 1
transport Hydralisk #2 via r0 (Braken ↔ Helios) to area 2
```

No area suffix at all — same as what the user originally reported (`Zergling #1`, no `a<N>`).

### `sc-console` core, `LabelCtx` WITH `view` (what `ui-console`'s own `tui/context.ts` has done since `1f6c0ae`, and what `ui-browser` now does after this fix):

```
transport Hydralisk #1 a0 via r0 (Braken ↔ Helios) to area 0
transport Hydralisk #1 a0 via r0 (Braken ↔ Helios) to area 1
transport Hydralisk #1 a0 via r0 (Braken ↔ Helios) to area 2
transport Hydralisk #2 a1 via r0 (Braken ↔ Helios) to area 0
transport Hydralisk #2 a1 via r0 (Braken ↔ Helios) to area 1
transport Hydralisk #2 a1 via r0 (Braken ↔ Helios) to area 2
```

`a0`/`a1` is constant per unit across all three destination candidates and matches `state.units`
exactly (`braken` area 0, `helios` area 1) — not `destAreaIndex`. **`sc-console` core: VERIFIED.**

## The browser-side gap (found, and now fixed)

The console-core fix is real and works. But three places in `ui-browser` construct a `LabelCtx`
independently of `ui-console`'s `tui/context.ts` (there is no shared "build a LabelCtx" helper
across the two apps), and **all three omitted `view`**, even though the view/wireView was already
in scope at every one of them:

1. **`src/console/DoMenu.tsx`**, `fetchAndBuild()` (the function behind BOTH the initial menu open
   and every rebuild/refresh) — fetches `const { view } = await session.view()` on the very next
   line, then built `buildMenuTree(legal, { catalog: session.catalog, routes: ... })` without
   passing `view` through. This is the primary path: it is what the console panel's Actions menu
   (where the user's Mobilize-order report was made) actually renders leaf labels from
   (`buildMenuTree` → `buildWithinType` → `labelCommand(command, ctx)`, in `sc-console`'s
   `grouping.ts`).
2. **`src/console/ConfirmSend.tsx`** — receives `view: PlayerView | undefined` as a component prop
   already, but built its `labelCtx` as `{ catalog, routes: view?.state.routes.map(...) }`, again
   omitting `view`.
3. **`src/live/liveGestures.ts`**, `liveLabelCtx()` (backs `CommandChooser`, the live map's
   anchored popover) — reads `useLiveStore.getState().wireView` (which literally IS a `PlayerView`,
   imported as `type WirePlayerView = PlayerView`) to build `routes`, but never passed it as `view`.

Each of these independently reproduces the "no area suffix" output shown above for its own
call site — confirmed by re-running the real captured `TransportUnit` commands through
`labelCommand` with each site's exact `LabelCtx` shape (no `view` key) before the fix, and again
after.

### Fix applied

`$W/ui-browser`, branch `fix/browser-unit-labels`, three one-line-plus-comment additions —
`view,` (or `view: wire ?? undefined,` in `liveGestures.ts`, since `wireView` is
`PlayerView | null` there, not `| undefined`) — to each of the three `LabelCtx` literals above. No
change to `sc-console`/`ui-console` (out of scope and explicitly read-only for this task).

Regression test added to `src/live/liveGestures.ts`'s existing test file,
`src/live/liveGestures.test.ts` (`liveLabelCtx` was already exported; no existing test covered it).
Three new cases:
- `liveLabelCtx().view` is literally the projected `wireView` object once one exists.
- `liveLabelCtx().view` is `undefined` (not `null`) before any projection lands — `LabelCtx.view`'s
  declared type.
- End-to-end: `labelCommand(cmd, liveLabelCtx())` on the same shape of `MoveUnit`/`TransportUnit`
  commands used above prints the unit's CURRENT area (`a0`/`a1`) and never its `destAreaIndex`
  (`a2`), using a synthetic `state.units` fixture matching the real server's shape observed above.

`DoMenu.tsx` and `ConfirmSend.tsx` are `.tsx` components with no existing unit-test file
(this codebase's convention — see `menuNav.ts`'s header comment — is pure-module-plus-test over
component tests; `menuNav.ts` itself stays render-agnostic and IS tested, which is why the fix
there needed no new test infrastructure). Their fix is the same one-line change, verified by the
same `verify_labels.mjs` run against the real server (their `LabelCtx` literals are structurally
identical to `ConfirmSend.tsx`'s, which the `liveGestures.test.ts` end-to-end case exercises the
same underlying `labelCommand`/`LabelCtx.view` contract for) and by `tsc -b`/full-suite green below.
Not adding component-test scaffolding for two files was a deliberate choice to stay surgical and
consistent with the existing test architecture, not an oversight.

## Green bar

```
cd $W/ui-browser
npx tsc -b        # clean, no output
npx vitest run    # 111 files, 2046 tests passing (2043 baseline + 3 new in liveGestures.test.ts)
npx oxlint        # silent
```

`npm run build` was not run (per task instructions). Nothing was pushed; no PR opened.

## What was NOT tested / could not test

- **Visual confirmation in the actual rendered browser DOM** (opening `ui-browser` in a real
  browser tab and eyeballing the console panel / chooser popover pixels). This verification proves
  the fix at the exact seam the bug lived in — `LabelCtx` construction feeding the real
  `labelCommand` — with real server data and a real regression test, but did not launch a browser.
  Given `ConfirmSend.tsx`/`DoMenu.tsx`'s label rendering is a direct, untransformed
  `{labelCommand(...)}` JSX expression (confirmed by reading both files), this gap is believed
  low-risk, but is disclosed rather than assumed away.
- **`ResolutionEditor.tsx`'s Surprise-Assault unit rows** — the task brief's V2 scope (per the
  `ui-console` commit message) includes `resolutionEditor.ts`'s unit-choice rows as a labelled
  surface, but reaching a live Surprise Assault combat step was out of reach in this session's
  driven game (it ended the drive at the Mobilize order per the task's stated V2 target). Reading
  `ui-browser`'s `src/console/resolutionSteps.ts` and `ResolutionEditor.tsx`: **this path was
  already correct, independent of the three sites fixed above.** `ResolutionEditor.tsx` receives
  `view: PlayerView | undefined` as a component prop and passes it straight into
  `buildResolutionSteps(cmd, candidates, view, catalog)` (`resolutionSteps.ts` line 60), which
  forwards it into `sc-console`'s own `resolutionModelsFor(card, ..., { view, catalog })` — the
  same function `sc-console`'s `resolutionEditor.ts` fix (commit `1f6c0ae`) updated to read a
  unit's area off `ctx.view.state.units`. So the Surprise-Assault row labels were never subject to
  the gap the other three sites had; this was verified by reading the full prop-threading chain,
  not by driving a live battle, so it is disclosed as unexercised-at-runtime rather than assumed.
- The two other agents' checkouts (`../r1`, `../r2`) and ports 7111/7112/7070 were left untouched,
  as instructed.
