# Implementation Plan — Hookup Phase 3 (drive the map/HUD from the real game)

This directory is a **detailed, hand-off-ready implementation plan** for **Phase 3** of the
three-phase server-hookup effort. It is written so an agentic development team can pick it up and
build without further discovery work.

> **Task source:** [`../prompt.md`](../prompt.md). Phase 3 verbatim:
> *"Hookup existing UI elements: If possible we want to be able to interact with ui elements to
> execute commands where the ui already supports it. This can use the console application as the
> same interface. The goal is that it is possible to use both — either the Console or the UI to do
> actions in the game."*
>
> **Phase 1 is complete** — `../../../../../../ui-console/` plays a full game against the server.
> **Phase 2 is complete** — `src/console/` is a real-server console panel inside `ui-browser`,
> consuming `ui-console`'s isomorphic core as `sc-console/core` through one `GameSession`
> (see [`../hookup1-phase2/README.md`](../hookup1-phase2/README.md) and the as-built
> [`ui-design/11-console-panel.md`](../../../../design/ui-design/11-console-panel.md)).
> The map/HUD, however, still renders entirely from `MockEngineClient` fixtures and its
> interactions mutate `gameStore` optimistically with `TODO: reconcile with server events`
> markers everywhere.

## The two ideas Phase 3 is built on

1. **You cannot act on a game you aren't looking at.** Before any map gesture can send a real
   command, the map must *render* the real game. The wire `PlayerView` (from
   `sc-console/core`) and the hand-authored UI `PlayerView` (`src/engine/types.ts`) are two very
   different shapes, so the heart of Phase 3 is a **pure projection layer**
   (wire view + wire catalog → the exact `PlayerView`/`Catalog` shape `gameStore.seed()` already
   takes). The entire existing render tree — scene, HUD, every iteration-1/2/3 refinement —
   then works on real data **unchanged**. We adapt the data to the UI, not the UI to the data.

2. **One session, one legality authority, two frontends.** The console panel's `GameSession` is
   already the app's only real-server client. Phase 3 hoists it so the map side shares it: map
   gestures translate to the **same wire `Command` objects** the console's menu produces, submitted
   through the **same** `session.submit()`, gated by the **same** `GET /api/legal-commands`
   (no client-side rulebook — `ui-console`'s load-bearing decision #1 holds on the map too). Where
   a command has degrees of freedom the server doesn't enumerate (payments, card sets), the map
   hands off to the console panel's existing confirm/editor flow — "the console application as the
   same interface", exactly as the prompt asks.

## Required reading (in order)

1. [`../../../../design/summarization.md`](../../../../design/summarization.md) — `ui-browser`
   quick-start: the engine seam, `gameStore`/`uiStore`, scene DnD, HUD patterns, and the
   "Console panel (hookup Phase 2)" section.
2. [`ui-design/11-console-panel.md`](../../../../design/ui-design/11-console-panel.md) — the
   as-built Phase 2: `sc-console/core` seam, `ConsoleProvider`/`consoleStore`/`sessionWiring`/
   `sessionActions`, DoMenu/ConfirmSend/editors, and §11.9 (the Phase-3 seam this plan grows into).
3. [`rulesEngine/docs/api-reference.md`](../../../../../../rulesEngine/docs/api-reference.md) —
   §3 (all 40 commands), §7 (`PlayerView`), §8 (the state model the wire view embeds), §9
   (catalog). This is the data Phase 3 projects and the commands it sends.
4. [`server/docs/api-reference.md`](../../../../../../server/docs/api-reference.md) — the
   transport (already fully consumed by `core`; needed for context only).
5. [`ui-console/docs/design/`](../../../../../../ui-console/docs/design/) ch. 4 (session &
   state), ch. 5 (command layer — `COMMAND_SPECS`, `buildMenuTree`, editors), ch. 6 (formatting).

## Load-bearing facts discovered during planning (read before designing anything)

These were verified against the actual code/data during planning; they shape every stream.

- **The wire `PlayerView` carries no geometry.** No planet grid positions, no rotations. The
  engine derives orientation itself via BFS and never stores it (`TargetPositionOccupied` proves
  positions exist internally). The client must therefore **derive the galaxy layout from the
  routes**: each `NormalRoute` carries `RouteEndpoint(planet, printedSide)` for both ends — which
  is exactly the attachment information `PlacePlanet` consumed. A deterministic BFS over routes in
  `RouteId` order yields every planet's grid position and rotation. See
  [`01 §1.2`](./01-live-view-projection.md).
- **The asset manifest and the engine catalog agree.** All 12 engine planets
  (`abaddon` … `vyctor_v`) exist in `src/engine/fixtures/planetManifest.ts` with **exactly**
  matching printed connector sets (engine `Side` ↔ UI `Direction`: `NORTH→U`, `EAST→R`,
  `SOUTH→D`, `WEST→L`) and matching `areaCount`s — verified by hand against
  `CatalogFixtures.m1Stub()`'s `planets()` table. Only the id spelling differs
  (`antiga_prime` vs `antigaprime`, `bhekar_ro` vs `bhekarro`, `chau_sara`, `dylar_iv`,
  `vyctor_v`); a small hand-authored mapping table + a cross-check test settles it permanently.
  The manifest's 5 extra planets (`avernusstation`, `erebusstation`, `gehennastation`, `hydrax`,
  `paladinobelt`) are simply not in the base-game galaxy — unused in live mode.
- **There is no standalone "place worker" command.** Workers move onto resource cards **only** as
  the `payment: Map<ResourceCardId, Integer>` inside `BuildWorkers`/`BuildTransport`/`BuildUnit`/
  `BuildBase`/`PurchaseBuildingOrModule`, and return via Regrouping's automatic Step 4. The
  resource modal's optimistic worker DnD therefore has **no 1:1 command** to map to; in live mode
  it becomes a *display* of `workerPool.working` (per-card assignments are in the view), and
  payment editing stays in the console's `PaymentEditor`. See [`04 §4.3`](./04-console-interplay-and-shared-flows.md).
- **The engine moves one unit per command.** `MoveUnit`/`TransportUnit` name a single `UnitId`;
  the map drags a whole unit-group token. Per-drag semantics must be decided up front — this plan
  fixes it as **one unit per drag** (see [`03 §3.3`](./03-map-command-affordances.md)), with the
  projection keeping group→`UnitId[]` lookup tables so the bridge can pick a concrete unit.
- **Combat/event card art identity is unverified.** Real per-leader combat art exists on disk
  (`assets/main/<race>/<leader>/cards/combat/1.jpg…`) but the numeric filenames' mapping to engine
  `CardId`s/printed names has never been verified (unlike the planet manifest, which was
  hand-verified in Iteration 2). Live-mode hands render with a **data-driven placeholder card
  face** first (name + printed values from the catalog); a hand-verified per-faction card-art
  manifest is a separately-landable follow-up. See [`01 §1.6`](./01-live-view-projection.md).
- **`sessionWiring`'s view refresh is gated on the console panel.** The coalesced view-refetch
  only runs "while the panel is open on a view-backed screen". Live mode adds a second consumer —
  the condition must become *"the panel needs it OR the live map is on"*, or the map goes stale
  whenever the panel is closed. See [`02 §2.4`](./02-session-unification-and-live-mode.md).
- **`ConsoleProvider` currently mounts inside `HudOverlay`,** wrapping only `ConsolePanel`. The
  map side can't reach the session from there; Phase 3 hoists it to the App root (above
  `EngineProvider`). See [`02 §2.1`](./02-session-unification-and-live-mode.md).
- **The server still serves `CatalogFixtures.m1Stub()`** — but that "stub" contains the real
  12-planet galaxy, real per-faction rosters/decks, and the real cost tables (M6.10 data landed in
  it). Card *content* may still be thinner than the printed game in places; everything downstream
  of `CatalogIndex` already degrades to raw ids instead of throwing, and the projection must do
  the same.

## What we are NOT doing in Phase 3 (scope guards)

- **Not** building new game-UI surfaces the prototype doesn't already have. No combat/battle UI on
  the map (skirmish pairing, support, card placement stay console-only), no planet-placement
  gesture (Setup's `PlacePlanet`/`PlaceZAxisRoute`/`PlaceStartingForces` stay console-driven —
  the map *renders* the growing galaxy live, which is already a big win), no tech-purchase UI.
  The prompt's own qualifier is the scope rule: *"where the ui already supports it."*
- **Not** removing or breaking mock mode. `MockEngineClient` remains the default when no server
  connection exists; every existing test keeps passing; the mock fixtures keep working for pure
  UI iteration. Live mode is additive.
- **Not** re-implementing any rule client-side. Legality gating on the map = "does a matching
  legal command exist"; nothing else. Rejections render via `core`'s `formatRejection`.
- **Not** client-side event folding. The map re-renders from re-fetched, re-projected views
  (`ui-console`'s FR-3.3 decision, inherited wholesale). Events remain narration + wake-ups.
  Per-event animation is a possible later phase and is explicitly deferred.
- **Not** production identity/token issuance (unchanged `TODO(phase-prod)` upstream dependency).

## The work streams

| # | Stream | One-line goal | Doc |
|---|---|---|---|
| A | **Live view projection** | A pure, heavily-tested `src/live/projection/` module: wire `PlayerView` + wire catalog → the exact UI `PlayerView`/`Catalog` shapes `gameStore.seed()` takes — including the galaxy-layout derivation (positions/rotations from routes), entity grouping, id/asset mapping, and the lookup index the command bridge needs. **Foundational; the layout spike gates everything.** | [`01-live-view-projection.md`](./01-live-view-projection.md) |
| B | **Session unification & live mode** | Hoist `ConsoleProvider` to the App root; a `SessionEngineClient` implementing the existing `EngineClient` seam backed by the shared `GameSession` + Stream A's projection; the live-mode policy/switch; the re-seed loop (event → coalesced view refetch → re-project → `gameStore.seed`). | [`02-session-unification-and-live-mode.md`](./02-session-unification-and-live-mode.md) |
| C | **Map command affordances** | The gesture→command bridge: legality-driven drop targets and clicks on the *existing* UI elements — unit-group drag → `MoveUnit`/`TransportUnit`, planet click → `PlaceOrder`, top-of-stack order click → `RevealOrder` + follow-up chooser, buildable-unit drag → `BuildUnit`, area click → `PlaceBase` (setup) — submitted through the shared session; optimistic-then-reconcile visuals; live-mode gating of the old mock-only mutations. | [`03-map-command-affordances.md`](./03-map-command-affordances.md) |
| D | **Console interplay & shared flows** | The "same interface" glue: map gestures that need confirmation/editors open the console panel's existing ConfirmSend/editor flow pre-loaded with the picked command; rejection + notice surfacing on the map; the resource modal's live-mode behavior; HUD status truthfulness (SETUP/GAME_OVER phases, live round/turn). | [`04-console-interplay-and-shared-flows.md`](./04-console-interplay-and-shared-flows.md) |
| — | **Milestones, testing & acceptance** | Phasing, dependency order, the mandatory tests (projection goldens, bridge tests, boundary-guard extensions), acceptance criteria mapped to the prompt, explicit open items. | [`05-milestones-testing-acceptance.md`](./05-milestones-testing-acceptance.md) |

**Dependency order.** A is the foundation and its §1.2 galaxy-layout spike **must land first** —
it is the one genuinely novel algorithm in the phase and everything renders through it. B depends
on A (it seeds what A projects) but its provider/plumbing skeleton can be built against a trivial
stub projection in parallel. C depends on A (the lookup index) **and** B (the shared session +
live-mode flag). D depends on C's bridge existing but is mostly console-side and can start once
B's store/session surface is frozen. The natural build order is **A → B → (C ∥ D)**, with the
A-spike as milestone 0.

## Suggested ownership & agent sizing

| Stream | Complexity | Suggested model | Notes |
|---|---|---|---|
| A — live view projection | **High (algorithmic novelty)** | **Opus 4.8** | The galaxy-layout BFS (positions/rotations from printed-side route endpoints, incl. forced extra routes and z-axis stubs) is the one piece nothing existing demonstrates. The rest is careful, exhaustively-testable data mapping — but every field has a redaction/emptiness subtlety. Pure code, no React. |
| B — session unification & live mode | Medium | **Sonnet 5** | Provider re-composition + a re-seed loop following existing StrictMode-safe patterns (`EngineProvider`, `ConsoleProvider`, `sessionWiring` are all worked examples). The care is in mode switching and not regressing mock mode. |
| C — map command affordances | **High** | **Opus 4.8** | The richest interaction surface: matching gestures against the legal set, one-unit-per-drag semantics, pending/reconcile visuals, keeping every mock-mode behavior intact behind the mode flag. All legality stays server-side; the work is faithful translation. |
| D — console interplay & shared flows | Medium | **Sonnet 5** | Extracting the confirm/editor flow behind a small controller so both DoMenu and the map bridge can drive it; toast/notice plumbing; small HUD truthfulness fixes. |

## The end-state (what "done" looks like for Phase 3)

With the server running and the Vite dev proxy in place (`npm run dev`), a user opens the console
panel, connects, and adds one or two seat tokens — exactly as in Phase 2. The moment a seat is
active, the **map flips from mock to live**: the real galaxy appears (planets positioned and
rotated as the routes dictate, growing live during Setup as players place tiles from the console),
real order stacks, real unit groups per area, the real hand/resources/worker pool in the bottom
bar, and the left rail shows the real opponents. During the player's turns, the map's existing
affordances act for real: dragging a unit token to a legal area issues `MoveUnit`/`TransportUnit`;
clicking a planet in Planning offers the legal `PlaceOrder` types; clicking the top order token in
Execution reveals it and then offers execute/event-card; dragging a buildable unit onto an area
opens the console's confirm/payment flow for `BuildUnit`. Every action a map gesture can't express
remains one click away in the console panel — and every action taken in *either* surface shows up
in *both* immediately, because there is only one session, one event stream, and one view. A
rejection renders with its bespoke explanation; nothing in the UI ever guesses legality. With no
server connection, the app behaves exactly as before Phase 3 — mock map, mock interactions, all
green tests.
