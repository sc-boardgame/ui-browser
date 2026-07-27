*Part of [UI Design — As-Built](../ui-design.md).*


## 6. Data & contracts

### `src/engine/types.ts` — the hand-authored wire-shape subset

Explicitly documented as **not** the full future server schema — only the fields this prototype
renders. Ids are opaque branded scalars (`PlayerId = string & { __brand }`, etc.) with constructor
helpers (`playerId(v)`, `planetId(v)`, `cardId(v)`, `unitDefId(v)`) so fixtures stay easy to author
without casts at every call site.

```ts
interface Catalog {
  units: Record<UnitDefId, UnitDef>       // { id, name } — no stats modeled
  cards: Record<CardId, CardDef>          // { id, name, art, attack?, defense? }
  cardBackArt: string
  planetsMeta: Record<PlanetId, PlanetMeta>  // { name, faceArt, modelOverride? }
  resourceHeaders: { crystal: string; gas: string }  // iter. 2 — the two default resource-field header images
  // build-modal task — the build modal's (§13) per-race data. LIVE from the rulesEngine catalog
  // (projectCatalog.ts), mirrored for mock/dev mode by the fixture catalog.
  buildTracks: Record<Race, BuildingTrack[]>
  raceBuildCosts: Record<Race, RaceBuildCosts>
}

// build-modal task — a resource cost pair, in the UI's own field names (wire `mineral` -> `crystal`).
interface ResourceCost { crystal: number; gas: number }

// build-modal task — one unit a building track can build, SELF-CONTAINED (name + cost live here,
// not just an id) — see BuildingTrack below for why. `unitDefId` is the WIRE-CONTRACT id: in live
// mode the same RAW, race-prefixed id `Catalog.units` is keyed by and `legal-commands`' `BuildUnit.
// unit` carries (e.g. 'terran_siege_tank', NOT the stripped 'siegetank'); in mock mode there is
// only one id space. It is deliberately NOT the model-registry id — a consumer resolving a 3D
// model strips it via `wireUnitTypeToDefId` at the point of lookup (`buildModels.tsx`'s
// `ModelView`), never earlier — see the Iteration 4 id-space note below.
interface BuildableUnitDef {
  unitDefId: UnitDefId
  name: string        // printed name, e.g. 'Siege Tank'
  cost: ResourceCost
}

// build-modal task — one of a race's three Build-order tabs (Barracks/Factory/Starport for
// Terran, etc.), with the units that track's building unlocks, in building-level order.
interface BuildingTrack {
  track: 'FIRST' | 'SECOND' | 'THIRD'
  buildingName: string  // the track's own (lowest-level) building's printed name, e.g. 'Barracks'
  units: BuildableUnitDef[]
}

// build-modal task — a race's flat (non-track) Build-order costs.
interface RaceBuildCosts {
  worker: ResourceCost
  transport: ResourceCost
  base: ResourceCost
}

interface PlayerView {
  phase: 'PLANNING' | 'EXECUTION' | 'REGROUPING'
  round: number
  localPlayerId: PlayerId
  players: PlayerSummary[]                // includes local + opponents
  planets: PlanetState[]
  connections: [PlanetId, PlanetId][]     // adjacency for routes
  localPlayer: LocalPlayerState
  routeMarkers?: RouteMarkerState[]        // iter. 3 — optional placeholder route markers, see below
}

// iter. 3 — a draggable placeholder marker currently sitting on a route/z-axis snappoint.
// `routeId` matches that snappoint's own DropTarget id (`route-<a>-<b>` or `zaxis-<planet>-<dir>`).
// The shared A5/B3 data path: seeded once via the optional PlayerView field above, then owned
// client-side by gameStore (`routeMarkers` + `moveRouteMarker`), TODO: reconcile with server events.
interface RouteMarkerState {
  id: string
  routeId: string
}

interface PlayerSummary {
  id: PlayerId; name: string; leader: string
  race: 'terran' | 'protoss' | 'zerg'
  colorIndex: number; conquestPoints: number; isActive: boolean
  heroArt: string                          // iter. 2 — real hero/leader logo, e.g. '/assets/heroes/arcturusmengsk.png'
                                            // unit-models branch: also the FACTION identity key — see
                                            // `factions.ts` below. `colorIndex` is kept on the wire shape
                                            // but is no longer what token/UI colors resolve through.
}

// iter. 2 — which units may occupy a planet area; prototype shape only.
type UnitCategory = 'flying' | 'nonflying' | 'all'

// iter. 2 — one subdivided area of a planet's face (a planet has `areaCount` of these).
interface PlanetArea {
  id: string; index: number; capacity: number; unitCategory: UnitCategory
}

interface PlanetState {
  id: PlanetId; pos: { x: number; z: number }
  directions: Direction[]                  // 'U'|'D'|'L'|'R' — selects the World*.obj variant
  rotationY?: number
  orderSlots: OrderSlot[]; unitGroups: UnitGroup[]
  // building-modal task — `areaIndex` OPTIONAL: the wire `BaseEntity` carries a real one and
  // `projectView.ts` projects it straight through, but mock fixtures still seed bare `{ownerId}`
  // literals; an absent areaIndex is treated as area 0 (still "a specific area", not a
  // planet-level float) — see BaseMarker in §4.4.3.
  base?: { ownerId: PlayerId; areaIndex?: number }
  conquestMarker?: number                  // DEPRECATED iter. 2 — re-cast as a z-axis route marker (see zAxisStubs); field kept, no fixture populates it, old render path removed
  areaCount: 2 | 3 | 4                     // iter. 2 — from planetManifest.ts
  areas: PlanetArea[]                      // iter. 2 — length === areaCount
  zAxisStubs?: Direction[]                 // iter. 2 — dangling directions (⊆ directions) carrying a z-axis marker
}

// unit-models branch — which unit's own model a UnitGroup renders (see the faction/unit-model
// registry below). OPTIONAL: live mode does not send this yet, so it falls back to the owner's
// race-representative model (marine/zealot/zergling) via `unitModels.ts`'s `unitModelUrl`.
interface UnitGroup {
  id: string; ownerId: PlayerId; areaIndex: number; count: number
  unitDefId?: UnitDefId
}

// iter. 2 — crystal | gas
type ResourceType = 'crystal' | 'gas'

// (sc-boardgame/ui-browser#9) The raw per-card depletion state read off the wire, mirrored here as
// its OWN ui-local type — same convention as `ResourceType` above being its own enum rather than
// importing the wire one, so this file never needs `sc-console/core` (hud/scene, which read
// `ResourceCardState`, must never import it directly — see the hookup guide §4.1). Value set is
// intentionally identical to `sc-console/core`'s `Depletion`: one force mine partially depletes a
// card (it survives), a second fully depletes it (removed from the game); a permanent resource can
// never reach either state (`RES-BG-060`) and a fully-depleted card can never be mined further
// (`CORE-BG-130`).
type ResourceDepletionState = 'NONE' | 'PARTIALLY_DEPLETED' | 'FULLY_DEPLETED'

// iter. 2 — replaces the old bare `{ id, value }` resource placeholder.
interface ResourceCardState {
  id: string; planetId: PlanetId; areaIndex: number
  type: ResourceType; value: number; art: string
  depleted?: boolean                       // coarse "is this in ANY depleted state" flag — drives which
                                           //   art variant renders; as of sc-boardgame/ui-browser#9 also
                                           //   read directly by ResourceModal/ResourceSummaryPanel to
                                           //   decide whether to show a depletion indicator at all
  depletionState?: ResourceDepletionState  // (sc-boardgame/ui-browser#9) the fine-grained sibling `depleted`
                                           //   can't express (partial vs full). `undefined` for the two
                                           //   synthetic default-resource header cards (isDefault: true,
                                           //   backed by a permanent resource, which per RES-BG-060 can
                                           //   never deplete) and for any real card the projection
                                           //   couldn't read a depletion cell for — never guessed worse
                                           //   than undefined; callers needing a concrete state
                                           //   (classifyStaging, worstDepletionOfType) default it to
                                           //   'NONE' themselves.
  workersPlaced: number                    // iter. 3 — how many workers sit on THIS card (modal detail)
  isDefault?: boolean                      // iter. 3.1 follow-up — the default crystal/gas card everyone
                                           //   has (`default-crystal`/`default-gas`, planetId '');
                                           //   rendered ONLY as a modal column header (a worker drop
                                           //   target), filtered out of the per-planet grid.
}

// iter. 3 — the worker pool (compact panel's top strip). BOTH server-provided; UI never computes.
interface WorkerPoolState {
  available: number    // "Worker Pool"
  unavailable: number  // "Unavailable Workers"
}

// iter. 3 — one aggregate per resource type for the COMPACT summary panel. Server aggregates,
// shown verbatim — NOT summed client-side from resourceCards (the "UI computes nothing" rule).
interface ResourceSummary {
  value: number    // compact crystal/gas field's right-side number
  workers: number  // workers placed on this resource type, left-side (by the worker symbol)
}

interface LocalPlayerState {
  buildableUnits: UnitDefId[]
  moduleSlots: { id: string; filled: boolean }[]
  resourceCards: ResourceCardState[]        // iter. 2 — was `{ id: string; value: number }[]`
  hand: CardId[]; eventCardsInPlay: CardId[]
  drawCount: number; discardCount: number
  discardTopId?: CardId                    // optional — added post-plan, see §8
  workers: WorkerPoolState                 // iter. 3
  resourceSummary: { crystal: ResourceSummary; gas: ResourceSummary }  // iter. 3
}
```

**Iteration 3's only engine-contract touch** (Stream C — the plan's Phase-0 shared commit): the four
additions above (`ResourceCardState.workersPlaced`, `WorkerPoolState`, `ResourceSummary`,
`LocalPlayerState.workers`/`.resourceSummary`) plus the optional `PlayerView.routeMarkers` field
(shared by Streams A/B, see the `PlayerView` block above). No other Iteration-3 stream touched
`types.ts` — Streams A/B/D are presentation/interaction-only, per the plan's dependency note.

Thin, deliberately non-sealed `Command`/`Event`/`Rejection` envelopes (`{ type: string; payload?: unknown }`
shape) exist so `EngineClient`'s method signatures match the future transport shape, without
attempting to model the real sealed hierarchies.

### Iteration 4 additions — `ProjectionIndex.resourceCardIdByUiId` and `DropTarget.planetId`/`areaIndex`

Neither addition touches `engine/types.ts` — both live one layer over from it (the live projection's
index, and the scene/DOM drop-target abstraction), but are the "data & contracts" surface Iteration
4's item 5 (parking→map placement) needed:

```ts
// src/live/projection/projectView.ts — ProjectionIndex, frozen-but-growable (hookup guide §2.2)
interface ProjectionIndex {
  // ...unitsByGroup, routeIdByUiRoute, uiRouteByRouteId, planetIdMap, layout (pre-existing)...
  // [Iter. 4, item 4/5] ui resource-card id (`res-<uiPlanet>-<n>`, `default-crystal`, `default-gas`)
  // -> the wire id it was projected from (an AreaResourceCardId for a planet card, a
  // PermanentResourceId for a default header). Populated in the SAME push loops that already build
  // `resourceCards` — no new traversal. The reverse lookup `live/buildPayment.ts`'s
  // `stagedToPaymentWire` needs to turn staged worker counts into a wire `PaymentWire`.
  resourceCardIdByUiId: ReadonlyMap<string, ResourceCardId>
}

// src/state/uiStore.ts / src/scene/dnd/types.ts — DropTarget (two mirrored shapes, see below)
interface DropTarget {
  id: DropTargetId
  kind: 'planet' | 'slot'
  worldAnchor: { x: number; y: number; z: number }  // THREE.Vector3 in the scene-side mirror
  // [Iter. 4, item 5] For AREA targets: which planet/area this target is, so a resolver
  // (`live/buildDrop.ts`'s `resolveBuildPlacementTarget`) can report the destination WITHOUT
  // parsing `id` (target ids, `${planetId}#area${index}`, are deliberately not delimiter-safe —
  // same reasoning as `commandBridge.ts`'s `sourceUiPlanetOf`). Optional: non-area targets (route
  // snappoints) leave them unset.
  planetId?: string
  areaIndex?: number
  accepts: (payload: { kind: DragKind; id: string }) => boolean
  onDrop: (payload: { kind: DragKind; id: string; from?: DropTargetId; groundPos?: { x: number; z: number } }) => void
}
```

`AreaMarkers.tsx` populates `planetId`/`areaIndex` on registration; `scene/dnd/registry.ts` mirrors
them from the scene-side `DropTarget` (`THREE.Vector3` anchor) into `uiStore.ts`'s
three-independent one, the same adaptation it already does for `worldAnchor`.

**The id-space bug this iteration fixed** (merge commit `b8ae652` — full account in
[`08-deviations.md`](./08-deviations.md)): `Catalog.buildTracks`' units and `LocalPlayerState.
buildableUnits`/`Catalog.units` must key on the **same** id space — the raw wire unit id
(`terran_marine` in live mode), never a race-stripped bare id. A prior version of
`projectCatalog.ts` minted the stripped id (`marine`) for `buildTracks` only; that silently
diverged from `buildableUnits`/`Catalog.units`, which Stream D's live gate (`useBuildableNow`,
`matchBuildUnitDrop`, `resolveBuildPlacementTarget`, `submitBuildPlacement`) compares against — so a
unit parked via the Building modal could never be dragged to the map, in the committed code, while
every unit test passed (two `projectCatalog.test.ts` assertions had encoded the stripped-id
expectation, and doc comments had baked the wrong contract in as though intentional — see the
`BuildableUnitDef`/`BuildingTrack` comments above, now corrected). Resolved by making the wire id
canonical everywhere in the data path; the bare model-registry id (`wireUnitTypeToDefId`'s output,
the id `scene/map/tokens/unitModels.ts`'s `UNIT_MODEL_DEFS` keys on) is now stripped at exactly ONE
point, `hud/build/buildModels.tsx`'s `ModelView` — the single function both the building-modal
tiles and the parking space render through. `src/live/projection/unitDefSpaces.test.ts` (new) pins
that `Catalog.units`' key and `BuildingTrack.units[].unitDefId` are the same string for the same
unit, so the two spaces cannot drift apart again.

### Issue #9 additions — the `legal-commands` two-variant contract, the empty-payment map, and depletion state

Two client-visible contract changes, both consequences of sibling-repo fixes to
[sc-boardgame/ui-browser#9](https://github.com/sc-boardgame/ui-browser/issues/9) rather than a
change to `engine/types.ts` itself — recorded here because the next reader of `legal-commands` or a
composed payment needs to know about them:

- **A construction command can now appear TWICE in `legal-commands`.** `rulesEngine`'s
  `LegalCommandGenerator` used to hardcode `useSpecialDiscount=false` on all five construction
  commands (`BuildUnit`/`BuildWorkers`/`BuildTransport`/`BuildBase`/`PurchaseBuildingOrModule`), so
  rule `SPO-BG-060`'s one-resource special-order discount — correctly implemented in `BuildDecider`
  all along — was structurally unreachable by any client. As of `rulesEngine` PR #5 (open, unmerged
  as of this writing), whenever a special order's discount is still unused, the SAME build (same
  `unit`/`areaIndex`/`route`/`upgrade`/order) is offered TWICE: once at `useSpecialDiscount:false`
  (full price) and once at `useSpecialDiscount:true` (one resource cheaper). Every gesture matcher
  in `commandBridge.ts` is structural — none of them dedupe between the two — so
  `src/live/buildPayment.ts`'s `selectConstructionPayment` is the one place that chooses (see
  [`08-deviations.md`](./08-deviations.md) for the full rule and why preferring the discount
  whenever it's merely affordable, rather than only when needed, would be wrong).
- **A composed construction payment can legitimately be an EMPTY wire payment.** `rulesEngine`'s
  `canonicalPayment` never offered a force-mining payment (`rulesEngine` PR #6, same open/unmerged
  status), so — separately from the discount above — no client could ever force-mine through any
  "submit the offered candidate" path; it now falls back to a force-mining payment only when
  nothing else is affordable. Combined with the discount: a 1-mineral item's `useSpecialDiscount:
  true` candidate can have a printed cost of ZERO once the discount is applied, so
  `selectConstructionPayment`/`stagedToPaymentWire` composing `{kind: 'ok', wire: [], spent: {}}` is
  a valid, intentional result — not a bug, and not distinguishable from "not ready" by an empty
  check alone. `SubmitOutcome` (`commandBridge.ts`) gained an optional `spent`, the exact map the
  chosen composition drew from, precisely so a caller never has to re-derive (and risk diverging
  from) this fact — see `08-deviations.md`'s account of the `placementDrag.ts` bug this closes.
- **Depletion, previously collapsed to a boolean, is now the fine-grained `ResourceDepletionState`**
  (`'NONE' | 'PARTIALLY_DEPLETED' | 'FULLY_DEPLETED'`, added to `ResourceCardState.depletionState`
  above). `src/live/paymentClassification.ts`'s `classifyStaging` bridges the sibling `ui-console`
  repo's new, additive `classifyPayment`/`PaymentOutcome`/`PaymentOption.depletion` exports (`core`
  PR #3, also open/unmerged as of this writing) so `hud/**` never has to import `sc-console/core`
  directly to answer "what would staging this many more workers onto this card actually DO to it."

**Cross-repo dependency, not yet landed as of this writing:** all three sibling-repo PRs this
section depends on — `rulesEngine` #5, `rulesEngine` #6, `ui-console` #3 — are open and unmerged.
This repo's own fix (this branch) is written against their contracts and exercised against a local
sibling checkout with those branches present; it has not been exercised against a deployment where
those PRs are absent. `08-deviations.md` has precedent for recording a sibling-repo dependency this
way (the SPO-BG-060 fix's `sc-console/core` commit `512b40c` dependency, Iteration 4) — the
difference here is that dependency had already landed by the time it was documented; these three
have not.

### `src/engine/fixtures/planetManifest.ts` — the planet directions/areaCount source of truth (Iteration 2)

A hand-authored, typed table (`PLANET_MANIFEST` / `PLANET_MANIFEST_BY_ID`) verified against the
on-disk planet-marker filenames under `assets/main/shared/marker/planetary/planets/`, which encode
both `directions` and `areaCount` in the filename itself (`<name><DIRS>-<AREACOUNT>.<ext>`, e.g.
`bhekarro-UD-3.jpg` → `directions: ['U','D'], areaCount: 3`; dash-before-`DIRS` is inconsistent on
disk, e.g. `dylarivULRD-4.jpg`). `parsePlanetFilename` exists **only** to cross-check this table
against the real directory in `planetManifest.test.ts` (build-time/test-only — never imported at
runtime); the manifest itself is the thing fixtures and `scripts/prep-assets.mjs` actually consume.
`moria` (`moria-special-5.jpg`) and `typhon` (`typhon-L-2.png`) are both excluded entirely this
iteration (special/out-of-scope) and do not appear in the manifest.

### Fixture content actually authored (`src/engine/fixtures/`)

- **`catalog.ts`**: 11 buildable unit names (Marine → Battlecruiser, name-only); 7 combat cards
  (ids `0`–`6`, art `/assets/cards/combat/{id}.jpg`); 3 event cards (ids `101`–`103`, individual
  high-quality files — **not** sliced sheet art, see §5's event-card note); 4 planets' meta (name +
  `faceArt`); `resourceHeaders` (crystal/gas default header images).
- **`playerView.ts`**: local player **Arcturus Mengsk** (terran, red) + 3 opponents — **Aldaris**
  (protoss, blue, `isActive: true`), **Queen of Blades** (zerg, green), **Jim Raynor** (terran,
  yellow) — conquest points 4/5/6/7, each with a real `heroArt` logo. **The fixture cluster shrank
  to exactly 4 planets in Iteration 2**: `erebusstation, vyctorv, tarsonis, bhekarro` (the mockup's
  Erebus Station–Vyctor V–Tarsonis–Bhekar Ro cluster) — the 3 extra off-screen panning-demo planets
  from Iteration 1 (`antigaprime, chausara, paladinobelt`) were dropped because their old hand-picked
  `directions` conflicted with the new filename-encoded manifest, and the plan's recommended cluster
  didn't require them (see §8's Iteration 2 note). Every planet's `directions`/`areaCount` comes
  directly from `planetManifest.ts`; `areas[]` are placeholder-capacity (`capacity: 2,
  unitCategory: 'all'`) since real per-area capacity/category is rules-engine-owned, later work.
  `resourceCards` covers bhekarro (2 crystal + 1 gas, deliberately exercising the same-planet
  same-type stacking rule) + vyctorv (1 gas) + tarsonis (1 crystal + 1 gas). Local hand = 7 combat
  cards (ids `0`–`6`); `drawCount: 9`, `discardCount: 3`, `discardTopId: 4`. **Iteration 3**: each
  `resourceCards` entry gained `workersPlaced` (a few nonzero, e.g. one bhekarro crystal card and
  one tarsonis gas card, so the modal has something to show); `localPlayer` gained
  `workers: { available: 3, unavailable: 2 }` and
  `resourceSummary: { crystal: { value: 5, workers: 1 }, gas: { value: 6, workers: 3 } }`, matching
  the iteration-3 reference art (`resource-overview.png`) — deliberately **independent** numbers
  from the `workersPlaced` sum, per the "UI computes nothing" rule (a fixture comment records this).
  `PlayerView.routeMarkers` is seeded with one placeholder per real connection plus one per
  `zAxisStubs` entry, so every route and z-axis snappoint starts with a draggable token.

### `directions` ↔ `connections` invariant (extended in Iteration 2)

Every planet's `directions` array is hand-verified (in code comments) to agree with the
`connections` adjacency list — e.g. `tarsonis: ['U','L','D']` because it connects `L`→`vyctorv`,
`D`→`bhekarro` (`U` dangles, flagged in `zAxisStubs`). This invariant is **not enforced by types**,
only by fixture-author discipline and comments; `fixtures.test.ts` is the automated check — see §9.
**Iteration 2 added two more invariants to the same file**: every planet's `areas.length ===
areaCount`, and every `zAxisStubs` entry is a member of that planet's `directions` (a dangling stub
can only be flagged as a z-axis marker if it's actually a direction the planet has, per
`zAxisStubs ⊆ directions`).

### The faction registry (`src/state/factions.ts`) — the color source of truth

**As of the unit-models/faction-colors branch, player/token colors are assigned by FACTION, not
seat.** `factions.ts` is the single source of truth: identity is the **leader slug**, the basename
of `PlayerSummary.heroArt` (e.g. `/assets/heroes/arcturusmengsk.png` → `arcturusmengsk`) — chosen
because it's the one field that reliably identifies "which of the six leaders" in both mock and
live mode (`PlayerSummary.leader`/`colorIndex` aren't: `leader` is a display string in mock mode and
the raw wire `PlayerId` in live mode; `colorIndex` is seat order, not faction identity).

```ts
LEADER_SLUGS = ['jimraynor', 'arcturusmengsk', 'queenofblades',
                'theovermind', 'aldaris', 'tassadar']
FACTION_BY_SLUG: Record<LeaderSlug, Faction>            // e.g. jimraynor -> 'RAYNOR'
FACTION_COLOR_BY_SLUG: Record<LeaderSlug, string>        // reuses PLAYER_COLORS entries directly
RACE_BY_SLUG: Record<LeaderSlug, Race>
UNIT_MODEL_BY_RACE: Record<Race, string>                 // race-representative marine/zealot/zergling model url
leaderSlugFromHeroArt(heroArt): LeaderSlug                // basename of heroArt, or DEFAULT_LEADER_SLUG ('arcturusmengsk')
factionColorFromHeroArt(heroArt): string
unitModelUrlFromHeroArt(heroArt): string
```

| Faction | Leader slug | Race | Color |
|---|---|---|---|
| RAYNOR | `jimraynor` | terran | `#3f78c9` (blue) |
| MENGSK | `arcturusmengsk` | terran | `#d64545` (red) |
| KERRIGAN | `queenofblades` | zerg | `#8b5cc9` (purple) |
| OVERMIND | `theovermind` | zerg | `#4caf6b` (green) |
| ALDARIS | `aldaris` | protoss | `#d98336` (orange) |
| TASSADAR | `tassadar` | protoss | `#e0b53a` (yellow) |

These six hexes are **exactly** the six `PLAYER_COLORS` values below (referenced directly, not
copied by hand — `factions.test.ts` asserts set-equality so the two palettes can't drift); what
changed is the *assignment*, from `colorIndex` (seat order) to faction (leader identity) — two
players controlling the same faction now render the same color, and a faction's color no longer
shifts with seating order. `src/scene/map/ownerColor.ts`'s `makeColorOf(players)` resolves through
`factionColorFromHeroArt`, and its sibling `makeOwnerVisuals(players) => (ownerId) => { color,
unitModelUrl, race }` adds the owner's race and race-representative model url for token rendering
(§4.4). DOM sites `PlayerOverviewCard.tsx`, `FactionPanel.tsx`, and `BuildableUnits.tsx` also now
resolve their accent/swatch colors through `factionColorFromHeroArt` instead of `playerColor`.

### The palette (`src/state/palette.ts`)

```ts
PLAYER_COLORS = ['#d64545' /*red*/, '#3f78c9' /*blue*/, '#4caf6b' /*green*/,
                 '#e0b53a' /*yellow*/, '#d98336' /*orange*/, '#8b5cc9' /*purple*/]
playerColor(colorIndex: number): string   // double-modulo wrap, handles negative indices
RACE_DEFAULT_COLOR_INDEX: Record<Race, number> = { terran: 0, protoss: 1, zerg: 2 }
raceColor(race: Race): string
```
The six raw color values `factions.ts` reuses. `playerColor`/`raceColor` themselves still exist and
are still used in places that are genuinely seat- or race-indexed rather than faction-identified
(e.g. base markers); they are **no longer** how unit-group tokens, `PlayerOverviewCard`,
`FactionPanel`, or `BuildableUnits` resolve their colors — see the faction registry above. Two
markers remain exceptions to any owner tint at all, textured with fixed real art instead: the
Iteration 2 z-axis marker (a fixed textured half-disc) and, **as of Iteration 2.1, the order
marker** (real `hexagon.obj` + order-kind JPGs — order markers used to be owner-tinted primitives;
see §4.4).

---

[← 5 · The card display model](./05-card-display-model.md) · [Overview](../ui-design.md) · [7 · Design tokens & visual language →](./07-design-tokens.md)
