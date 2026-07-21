# Stream A — Live view projection (`src/live/projection/`)

**Goal:** a pure, exhaustively-tested module that turns the real wire data
(`sc-console/core`'s `PlayerView` + `CatalogJson`) into the exact shapes the existing UI already
renders — `src/engine/types.ts`'s `PlayerView`/`Catalog`, as consumed by `gameStore.seed()` —
plus a **lookup index** that lets Stream C translate UI-side ids back to wire ids.

No React, no I/O, no store access anywhere in this stream. Everything is
`(wireView, wireCatalog) → data`, colocated `*.test.ts` next to every file — the same discipline
as `scene/lib/*` and `core`'s own pure modules.

## 1.1 Placement & boundaries

New directory: `src/live/projection/`. Import rules (enforced by a boundary test, see
[`05 §5.3`](./05-milestones-testing-acceptance.md)):

- `src/live/**` may import `sc-console/core`, `src/engine/types`, and pure helpers — never
  `ui-console/src/**` internals, never `node:*`, never scene/hud components.
- `src/scene/**` and `src/hud/**` must **not** import `sc-console/core` directly — the core import
  surface stays confined to `src/console/**` and `src/live/**` so the wire contract has exactly
  two well-known consumers.

The top-level entry point:

```ts
// src/live/projection/projectView.ts
export interface ProjectionResult {
  view: UiPlayerView          // src/engine/types.ts PlayerView — feed to gameStore.seed()
  index: ProjectionIndex      // wire↔ui lookup tables for the command bridge (Stream C)
}
export function projectView(
  wire: WirePlayerView,       // sc-console/core PlayerView
  catalog: CatalogIndex,      // sc-console/core CatalogIndex (never throws on misses)
): ProjectionResult

// src/live/projection/projectCatalog.ts
export function projectCatalog(catalog: CatalogIndex): UiCatalog
```

`ProjectionIndex` (frozen shape, grown only by need):

```ts
export interface ProjectionIndex {
  /** ui unit-group id → the wire UnitIds in that group (stable order). */
  unitsByGroup: ReadonlyMap<string, UnitId[]>
  /** ui route DropTarget id ('route-<a>-<b>' / z-axis snap id) ↔ wire RouteId. */
  routeIdByUiRoute: ReadonlyMap<string, RouteId>
  uiRouteByRouteId: ReadonlyMap<number, string>
  /** engine PlanetId ('antiga_prime') ↔ ui/manifest planet id ('antigaprime'). */
  planetIdMap: PlanetIdMapping
  /** per-planet derived placement, for anyone needing world math beyond PlanetState. */
  layout: GalaxyLayout
}
```

## 1.2 The galaxy layout derivation (the spike — land this first)

**Problem.** The wire view has no positions/rotations; `PlanetState` needs
`pos: {x, z}` (coarse grid, fed to `gridToWorld`), `directions: Direction[]` (selects the
`World*.obj` variant — **printed** sides), and `rotationY` (aligns the printed model with the
board). The engine derives placement itself (BFS, not stored) — the client mirrors that
derivation from the routes.

**Input:** `wire.state.routes` — `NormalRoute { id, a: {planet, side}, b: {planet, side} }`
entries, where `side` is the **printed** connector side (pre-rotation), plus
`ZAxisRoute { id, majorEnd, minorEnd }` (no geometric constraint — z-axis routes connect
arbitrary planets). `RouteId.index` is creation order: normal routes are created by
`PlacePlanet` (the anchoring route first, then any forced `GAL-BG-060` extras), so **processing
normal routes in ascending `RouteId` order replays placement order**.

**Algorithm** (`src/live/projection/galaxyLayout.ts`):

```
SIDE_TO_DIR: NORTH→'U', EAST→'R', SOUTH→'D', WEST→'L'    // verified: engine defs ↔ manifest
DIR_DELTA:   U→(0,-1), R→(+1,0), D→(0,+1), L→(-1,0)      // grid steps, matches DIRECTION_AXIS

place(routes):
  positioned = {}                                  // planet → {col, row, quarterTurns}
  for route in normalRoutes sorted by id.index:
    (p, sideP), (q, sideQ) = route.a, route.b
    if neither p nor q positioned:
      # only possible for the very first route; anchor p at origin, unrotated
      positioned[p] = {0, 0, 0}
    if exactly one end positioned (say p):
      worldSideP = rotate(SIDE_TO_DIR[sideP], positioned[p].quarterTurns)
      positioned[q].pos = positioned[p].pos + DIR_DELTA[worldSideP]
      # rotate q so its printed sideQ faces back toward p:
      positioned[q].quarterTurns = turnsSo(SIDE_TO_DIR[sideQ] → opposite(worldSideP))
    if both positioned:                            # a forced extra route — consistency check only
      assert adjacency + facing sides agree; else record a diagnostic (never throw)
  return positioned
```

Notes the implementer must respect:

- **The first placed planet is the origin, rotation 0.** Every other placement is relative, so the
  whole map may be translated/rotated vs. the physical table — irrelevant, it's self-consistent.
  (If no routes exist yet — Setup before the second planet — planets with `inPlayerHand == null`
  are laid out on a provisional row; see 1.3.)
- `rotate(dir, quarterTurns)` and `turnsSo` are 4-cycle arithmetic on `U→R→D→L`. `rotationY` for
  the scene = `quarterTurns * -π/2` (verify sign against `AreaMarkers.tsx`'s `rotateY`
  convention with a unit test, not by eye).
- **Output per planet:** `pos = {x: col, z: row}` (the coarse grid `gridToWorld` expects),
  `directions` = the planet's **printed** connector set from the manifest (selects the OBJ),
  `rotationY` as above.
- **`zAxisStubs`:** printed connectors that carry **no** normal route (dangling) — computed as
  `manifest.directions minus {printed sides used by normal routes}`. This is exactly the
  existing render semantics (half-disc markers on dangling stubs). Note that a stub *may* carry a
  z-axis route; it still renders as a stub (there is no cross-map z-axis line visual in the
  prototype — out of scope to add one).
- **`connections`:** one `[uiPlanetIdA, uiPlanetIdB]` pair per `NormalRoute` — feeds the existing
  `routeSnappoints`. The ui route DropTarget id (`route-<a>-<b>`, see `scene/map/routes.ts`) is
  recorded in `ProjectionIndex.routeIdByUiRoute` against the wire `RouteId`. Z-axis routes do
  **not** produce `connections` entries; their wire `RouteId` maps to the z-axis snap id of their
  `majorEnd` stub (the existing `zAxisSnappoints` id convention).
- **Determinism & totality:** same input ⇒ same output; unknown planets (a `PlanetDefId` missing
  from the manifest) get a diagnostic entry and are skipped, never a throw. Degradation over
  crashes, like everything in `core`.

**Spike exit criterion (milestone 0):** feed the layout a route list captured from a real
completed Setup (record one with `ui-console` against a live server; commit it as a JSON fixture)
and assert: every placed planet positioned, no grid collisions, every route's two endpoints
mutually adjacent with facing sides aligned, z-axis stubs match the dangling connectors. This
fixture becomes the permanent golden test.

## 1.3 Projecting planets, orders, units, bases

Per placed planet (`inPlayerHand == null` — planets still in hand during Setup are **not** map
planets; their count/owner already shows in the console's setup screen):

- `id`: the **ui/manifest id** via `planetIdMap` (`antiga_prime → antigaprime`, `bhekar_ro →
  bhekarro`, `chau_sara → chausara`, `dylar_iv → dylariv`, `vyctor_v → vyctorv`; the other seven
  are spelled identically). The mapping is a hand-authored table in
  `src/live/projection/planetIdMap.ts` with a test cross-checking **all 12** engine ids against
  `PLANET_MANIFEST` (directions + areaCount must match too — this pins the SIDE↔DIR convention
  forever).
- `areaCount`/`areas`: from the manifest entry (identical to today's fixture path);
  `capacity` from the wire catalog's `unitLimitPerArea`, `unitCategory: 'all'` (the engine has no
  per-area category restriction — keep the field, don't invent data).
- `orderSlots`: from `wire.orderStacks[planet]` (bottom→top `RedactedOrder`s):
  `{ id: 'order-<planet>-<i>', ownerId, kind: 'unknown' }`. **A face-down order's type is hidden
  from everyone including its owner** — always `'unknown'`; never infer. (The revealed order —
  `ExecutionFrame.revealed` — names an `OrderId` whose type is public in its id; Stream C/D may
  surface that in the chooser UI, but `OrderSlot.kind` stays honest.)
- `unitGroups`: group `wire.state.units` on the planet by `(areaIndex, controller)`:
  `{ id: 'ug-<planet>-a<areaIndex>-<controller>', ownerId, count, areaIndex }`, with the member
  `UnitId`s (stable order: by unit type then index) recorded in `ProjectionIndex.unitsByGroup`.
  Grouping by controller (not by unit type) matches what `UnitChip` can display today (owner
  color + count). Stable ids keep React keys and in-flight drags coherent across re-seeds.
- `base`: from `wire.state.bases` — `{ ownerId: base.id.owner }` for the planet's base if any
  (the UI doesn't render the base's area yet; don't add it).
- `conquestMarker`: leave absent (deprecated field).
- `routeMarkers` (ui `RouteMarkerState[]`): projected from `wire.state.transports` —
  `{ id: 'tr-<owner>-<index>', routeId: uiRouteByRouteId[transport.route] }`. Transports are the
  *real* thing the iteration-3 placeholder route markers were anticipating. (They are **not
  draggable** in live mode — there is no move-transport command; Stream C gates that.)

## 1.4 Projecting players & phase

- `players`: one `PlayerSummary` per `wire.state.players` entry, ordered by
  `wire.state.flow.turnOrder`. `colorIndex` = turn-order position (stable across seats);
  `race` from `FACTION_RACE` (core export), lowercased to the ui union; `leader`/`name` from the
  faction/`PlayerId` (the `PlayerId` *is* the leader string); `heroArt` from a small
  faction→asset table (`arcturusmengsk`/`jimraynor`/`queenofblades`/`aldaris`/… — the files under
  `public/assets/heroes/` exist; hand-verify the six mappings in one table + test);
  `conquestPoints` verbatim; `isActive` = whoever the top frame names (`ExecutionFrame.current`,
  `PlanningFrame.pending[0]`, `BattleFrame.awaiting`-side, Setup's pending player, else false).
- `localPlayerId`: `wire.player` (the seat this view is redacted for).
- `phase`/`round`: from the **bottom-most** frame of `flow.stack` (`SETUP`/`PLANNING`/…) and
  `flow.round`. The ui `Phase` union (`src/engine/types.ts`) must grow `'SETUP'` and
  `'GAME_OVER'` — the one deliberate touch to the frozen mock contract. Audit the two consumers
  (`TopBar` phase strip, anything switching on phase) for exhaustiveness; the mock fixtures stay
  on `'EXECUTION'` untouched.

## 1.5 Projecting the local player (bottom bar)

From `me = wire.state.players[wire.player]` (always present in full — own record is never
redacted):

- `hand`: `me.hand` verbatim (own hand is full; **others'** hands are zeroed and their sizes live
  in `wire.handSizes` — the left rail doesn't show opponent hand counts today, don't add it).
- `drawCount`: `me.combatCardDrawPile.length` (owner-only identity, but *own* pile is present);
  `discardCount`: `me.discardPile.length`; `discardTopId`: **omit** — the wire discard is a
  `PSet` (unordered), there is no "top card"; `DrawDiscardPiles` already falls back to a card
  back when absent. Do not fake an order.
- `eventCardsInPlay`: event cards with location `InPlayArea(me)` or `InCommonPlayArea`.
  (Own `Revealed` cards are a Regrouping-step-8 concern; they surface through the console's
  play-event-card flow, not this strip — note it in the code comment.)
- `buildableUnits`: the wire catalog's units filtered to my race, in catalog order. True
  buildability (building unlocked, limits) is *not* recomputed — highlighting what's actually
  buildable right now is Stream C's legality overlay, not projection data.
- `moduleSlots`: from `me.moduleCounts` (three module types → filled/empty slots).
- `workers`: `me.workerPool.{available, unavailable}` verbatim.
- `resourceCards`: for each `wire.state.resourceCards` entry with `owner == me`: type/value from
  the wire catalog's `resourceCards` def (`type` mineral→`'crystal'` — **the UI word is
  "crystal", the engine word is `MINERAL`; map it in exactly one function**), `value = capacity`,
  `depleted` from the planet's `depletion[areaIndex]`, `workersPlaced` from
  `me.workerPool.working` (`ResourceCardId`-keyed map entries), `planetId` via `planetIdMap`,
  `art` via the resource-asset table below, plus the two synthetic `default-crystal`/
  `default-gas` header cards with workers from the *permanent* resource entries of
  `workerPool.working` (`PermanentResourceId`) — preserving the iteration-3.1 modal contract.
- `resourceSummary`: **computed by the projection** (sum of owned card values + workers per
  type). This deviates from the letter of the "UI never computes aggregates" rule; the spirit
  holds — the *render tree* still gets server-shaped aggregates from one seam, and the projection
  is the client-side stand-in for the server's summary until the real view grows one. Marked
  with a comment referencing the rule so the deviation is deliberate, visible, and tested.

## 1.6 Projecting the catalog & the art problem

`projectCatalog(catalogIndex) → UiCatalog`:

- `units`: id + `printedName` for every wire unit.
- `planetsMeta`: printed name + `faceArt` from the manifest-backed asset path (the same
  `/assets/planets/<id>.jpg` files the fixtures use), keyed by **ui** planet id.
- `resourceHeaders`, `cardBackArt`: the existing static asset paths.
- `cards`: for every wire `CardDef` — `name = printedName`, `attack`/`defense` from a Standard
  card's major values (reinforcements/tech cards: leave undefined). **`art`: none yet.**

**The art gap (decided policy):** engine `CardId`s cannot be honestly mapped to the on-disk
numeric per-leader files today (nothing verifies `combat/3.jpg` *is* card #3's design — the
planet manifest needed hand-verification for exactly this kind of claim, and cards haven't had
it). So:

1. **Now (this phase):** `Card.tsx` gains a data-driven **placeholder face** used when a
   `CardDef` has no `art`: card frame, printed name, major/minor values — consistent with the
   repo's only-permitted-assets/`[PLACEHOLDER]` policy and honest about what's verified. Same
   treatment for event cards (`EventCardDef.printedName` exists in the wire catalog).
2. **Follow-up (separately landable, not blocking):** a hand-verified per-faction card-art
   manifest (`cardArtManifest.ts`, mirroring `planetManifest.ts`'s pattern: table + filename
   cross-check test + a human pass comparing art to printed names), after which `projectCatalog`
   fills `art` and the placeholder path naturally stops triggering.

Resource-card art: `/assets/resources/<planet>-<n>.jpg` files exist for the fixture planets;
verify coverage for all 12 live planets during implementation — any gap uses the same
placeholder-face fallback (never a broken `<img>`).

## 1.7 Tests (colocated, pure)

| Test | Proves |
|---|---|
| `planetIdMap.test.ts` | All 12 engine planets resolve; directions + areaCount match `PLANET_MANIFEST` per entry (pins SIDE↔DIR forever). |
| `galaxyLayout.test.ts` | Hand-built cases: 2-planet chain, L-shaped growth with rotation, forced-extra-route consistency, z-axis stub derivation, first-planet origin; property: connected endpoints are adjacent + facing. |
| `galaxyLayout.golden.test.ts` | The recorded real-Setup route fixture lays out collision-free and fully placed (the spike's exit criterion, kept forever). |
| `projectView.test.ts` | Field-by-field projection against `core`'s own exported fixtures (`sc-console/core`'s test fixtures are hand-written mid-game + battle views — reuse them as input if exported; otherwise commit a captured real view JSON). Orders stay `'unknown'`; own hand full; groups stable; workers/`working` mapped; summary sums. |
| `projectCatalog.test.ts` | Units/planets/cards mapping; MINERAL→crystal; placeholder-art policy (no `art` ⇒ undefined, never a guessed path). |
| `projectionIndex.test.ts` | Round-trips: group→units, uiRoute↔RouteId, planet ids. |

Everything in this stream can land, green, **before any UI changes** — it is pure code plus one
`Phase` union extension.
