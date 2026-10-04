/**
 * Engine contract types — HAND-AUTHORED SUBSET of the eventual wire schema.
 *
 * This is NOT the full rules-engine/server schema. It only models the fields this
 * prototype actually renders. The real schema is owned by `server/` (see
 * docs/agents/tasks/implementation-init/01-integration-context.md) and will be
 * generated/validated there. Treat every interface here as versioned and subject
 * to change when the real transport lands — do not assume completeness.
 *
 * Design rules (see 01-integration-context.md §3):
 *  - The rest of the UI imports ONLY this file + `EngineClient` — never `mockClient`
 *    directly. The mock is wired once at the app root (see `EngineProvider.tsx`).
 *  - Ids are opaque and serialize to bare scalars (`CardId(47)` -> `47`). Modeled here
 *    as plain `string`/`number` branded types — see the `__brand` idea below; kept as
 *    lightweight nominal aliases so fixtures stay easy to author by hand.
 *  - Redaction is assumed already done server-side (e.g. opponents' hands are never
 *    modeled as card lists — only counts).
 */

// --- ids (opaque; bare scalars per engine convention) ---
// Branded so structurally-similar ids (e.g. two string ids) aren't accidentally
// interchangeable, while still being plain scalars at the wire boundary.
export type PlayerId = string & { readonly __brand: 'PlayerId' }
export type PlanetId = string & { readonly __brand: 'PlanetId' }
export type CardId = number & { readonly __brand: 'CardId' }
export type UnitDefId = string & { readonly __brand: 'UnitDefId' }

// Small helpers to construct branded ids from raw values without a cast at every
// fixture call site. Purely a fixture/authoring convenience — not part of the wire
// contract itself.
export function playerId(v: string): PlayerId {
  return v as PlayerId
}
export function planetId(v: string): PlanetId {
  return v as PlanetId
}
export function cardId(v: number): CardId {
  return v as CardId
}
export function unitDefId(v: string): UnitDefId {
  return v as UnitDefId
}

// --- catalog subset (static reference data, GET /api/catalog) ---
export interface UnitDef {
  id: UnitDefId
  name: string // e.g. 'Marine'
  assist?: boolean
}

export interface CardDef {
  id: CardId
  name: string
  /** Card face art. OPTIONAL (hookup Phase 3, doc 01 §1.6): the live projection cannot
   *  honestly map engine `CardId`s to the on-disk numeric per-leader files yet (unverified),
   *  so `projectCatalog` leaves this undefined and `<Card>` renders a data-driven placeholder
   *  face (name + printed values) instead of a broken `<img>`. The mock catalog still sets it,
   *  so mock mode is visually unchanged. e.g. '/assets/cards/combat/5.jpg'. */
  art?: string
  attack?: number
  defense?: number
  /**
   * [Iteration 6, Stream J6 — doc `.../iteration6/12-inventory-overlay.md` §7.2 / doc 13 §2] A
   * TECHNOLOGY card's printed cost (`CardDef.TechnologyCard.cost`, wire `{mineral,gas}` ->
   * `{crystal,gas}`), keyed by this exact `CardId` — never by `name`. `undefined` for every
   * combat/event card (they have no printed resource cost) and for a technology the running
   * catalog didn't carry a cost for.
   *
   * **This is the field doc 13 §2's un-redaction argument is actually about.** A technology's
   * printed NAME does not determine its price — the shipped catalog carries two `Cloaking Field`
   * designs at different costs, and the engine prices a purchase from the lowest-`CardId` copy in
   * the player's OWN `technologyDeck`. A `techName -> cost` lookup (`Catalog.technologyCardIds`,
   * which this field is deliberately NOT folded into) is therefore ambiguous by construction; a
   * `CardId -> cost` lookup is exact, because a `CardId` names one physical design. This field is
   * populated for EVERY technology card in the catalog (not just the viewer's own), so once
   * `LocalPlayerState.technologyDeck` carries real `CardId`s (post the doc 13 §2 un-redaction),
   * `hud/build/technologyInventory.ts`'s roster can price each owned copy exactly, with no name
   * involved anywhere in the lookup.
   *
   * See `Catalog.technologyCardIds`'s own doc comment for the sibling, display-only `name ->
   * CardId` bridge this field must never be reached through in the other direction.
   */
  cost?: ResourceCost
}

export interface PlanetMeta {
  name: string // 'Tarsonis'
  faceArt: string // '/assets/planets/tarsonis.jpg' (2D texture, set C)
  // The model is normally DERIVED from PlanetState.directions at load time
  // (directions -> World*.obj filename, see scene/constants.ts). Only set this when
  // a planet needs a specific model regardless of its directions (e.g. a moon variant).
  modelOverride?: string
}

/** A resource cost pair, in the UI's own field names (wire `mineral` -> `crystal`; `gas` is
 *  already named `gas` on the wire). Shared by every buildable thing (units, workers,
 *  transports, bases) — see `RaceBuildCosts`/`BuildableUnitDef` below. */
export interface ResourceCost {
  crystal: number
  gas: number
}

/**
 * One unit a building track can build, SELF-CONTAINED (name + cost live here, not just an id) —
 * see `BuildingTrack` for why. `unitDefId` is the WIRE-CONTRACT id: in live mode the same RAW,
 * race-prefixed id `Catalog.units` is keyed by and `legal-commands`' `BuildUnit.unit` carries
 * (e.g. `'terran_siege_tank'`, NOT the stripped `'siegetank'`); in mock mode there is only one id
 * space, so it's just the fixture's bare name. This id is carried unchanged through the
 * build-modal cart (`PlacedItem.unitDefId`) and the parking→map placement gesture so it can be
 * matched against `legal-commands` (`useBuildableNow`, `matchBuildUnitDrop`) all the way to
 * submission. It is deliberately NOT the model-registry id — a consumer that needs to resolve a
 * 3D model (`src/scene/map/tokens/unitModels.ts`'s `UNIT_MODEL_DEFS`) strips it via
 * `unitModelFor`/`wireUnitTypeToDefId` at the point of lookup (`buildModels.tsx`'s `ModelView`,
 * `BuildPlacementLayer.tsx`, `PendingUnitTokens.tsx` — see `unitModelFor`'s own header for why
 * it's one shared helper), never earlier: carrying the stripped id this far was a live bug (a
 * unit parked via the Building modal could never be dragged to the map, because its
 * legality/placement gates compared a stripped id against the raw wire ids in `legal`). Skipping
 * the strip at a lookup site is the INVERSE bug (the parking→map drag ghost / provisional model
 * silently falling back to the race default) — both are now guarded by `unitModelFor.test.ts`.
 */
export interface BuildableUnitDef {
  unitDefId: UnitDefId
  name: string // printed name, e.g. 'Siege Tank'
  cost: ResourceCost
  // The building LEVEL that unlocks this unit (1-based, matches the wire `BuildingDef.level`
  // that produced it — see `projectBuildTracks` in `projectCatalog.ts`). NOT a UI-computed
  // guess: carried straight through from the catalog so `availableBuildTracks`
  // (`src/hud/build/buildAvailability.ts`) can filter a track's units down to what the player
  // has actually built, without re-deriving level from array position.
  level: number
}

/** One of a race's three Build-order track ids (`BLG-BG-*`'s FIRST/SECOND/THIRD). Also the key
 *  space of `LocalPlayerState.buildingLevels` (the player's own real per-track building level) —
 *  shared so the two line up without a second string-literal union drifting out of sync. */
export type BuildingTrackId = 'FIRST' | 'SECOND' | 'THIRD'

/** One player's real per-track building level (absent = 0 = not built yet) — see
 *  `LocalPlayerState.buildingLevels`'s own doc comment for where this comes from on the wire. */
export type BuildingLevels = Partial<Record<BuildingTrackId, number>>

/**
 * One of a race's three Build-order tabs (`BLG-BG-*`'s FIRST/SECOND/THIRD building track —
 * Barracks/Factory/Starport for Terran, Gateway/Robotics Bay/Stargate for Protoss, Spawning
 * Pool/Queen's Nest/Spire for Zerg), with the units that track's building unlocks, in building
 * LEVEL order (a level-2/3 building's own unlock stacks with the units below it — see
 * `docs/rules.md` `BLG-BG-050`).
 *
 * Deliberately self-contained (`BuildableUnitDef` carries its own name/cost) rather than a bare
 * list of unit ids the modal would have to cross-look-up in `Catalog.units`: even though both are
 * now the same RAW wire id space (see `BuildableUnitDef`'s own doc above), `Catalog.units` is
 * keyed by ALL catalog units while a track only unlocks a subset, and carrying name/cost directly
 * on each `BuildableUnitDef` means the modal never has to perform that lookup at all.
 *
 * `units` here is the STATIC, catalog-wide roster (every level's unlock, for every player of that
 * race) — it is NOT gated by any one player's actual progress. A consumer that needs "what THIS
 * player can currently build" must run this through `availableBuildTracks`
 * (`src/hud/build/buildAvailability.ts`) against that player's own `LocalPlayerState
 * .buildingLevels` first — see that module's header for why this split exists (a live defect
 * fixed in Iteration 4's follow-up: the modal used to render this static roster directly).
 */
export interface BuildingTrack {
  track: BuildingTrackId
  buildingName: string // the track's own building's printed name, e.g. 'Barracks'
  units: BuildableUnitDef[] // ordered by the unlocking building's level
}

/** A race's flat (non-track) Build-order costs — workers, a transport, and a base — the three
 *  buildable things that aren't gated behind a building track. See `BLD-BG-*`. */
export interface RaceBuildCosts {
  worker: ResourceCost
  transport: ResourceCost
  base: ResourceCost
}

/**
 * A race's flat (non-track) component-count MAXIMUMS — the stock cap ("how many figures exist in
 * the box") for workers, transports, and bases (wire `WorkerDef`/`TransportDef`/`BaseDef
 * .componentCount`; `UNIT-BG-050`'s stock-cap rule, the same one `unitComponentCounts` answers for
 * ordinary units). Identical across all three races on the real catalog (15 / 7 / 6) but read live
 * rather than hard-coded — see `projectRaceBuildComponentCounts` in `projectCatalog.ts`. Kept as a
 * SIBLING of `RaceBuildCosts` (never folded into it) so the existing `RaceBuildCosts` shape — and
 * every test pinned against its exact `{worker, transport, base}` cost literal — stays untouched
 * (doc 13 §4 / iteration 6 U2).
 */
export interface RaceBuildComponentCounts {
  worker: number
  transport: number
  base: number
}

/**
 * [Iteration 7, Stream 0, doc 01 §4 Gap 3] The six base-game Faction identifiers, mirrored locally
 * — same convention `Race` (below) already follows — rather than imported from `sc-console/core`,
 * so this frozen, `sc-console`-free contract stays importable by `hud/**` (hookup guide §4.1's
 * boundary: `hud/**` may never import `sc-console/core`). Values are IDENTICAL to the wire
 * `Faction` enum and to `src/state/factions.ts`'s own `Faction` type — that file's header explains
 * why a THIRD copy exists there rather than an import: it can't import THIS file's `Faction`
 * either, because `state/factions.ts` already imports `Race` FROM here, and this file must stay
 * import-free (the "frozen contract" leaf of the dependency graph).
 */
export type Faction = 'RAYNOR' | 'MENGSK' | 'KERRIGAN' | 'OVERMIND' | 'ALDARIS' | 'TASSADAR'

/**
 * [Iteration 7, Stream 0, doc 01 §4 Gap 3 / §3.5] One faction's Setup starting-force data — the
 * `GAL-BG-140`/`GAL-BG-150` roster/worker/transport grants the faction picker (doc 02) reads to
 * render a card's "starting units / workers / transports" line. See `Catalog.startingForces`'s own
 * doc comment for the full sourcing story and the `live/**` vs `hud/**` split.
 */
export interface FactionStartingForces {
  /** Raw wire `UnitDefId` strings (`GAL-BG-140`'s roster, printed order) — NOT resolved to
   *  printed names here; a consumer cross-references `Catalog.units[id].name` the same way every
   *  other unit-id-keyed field in this file does. */
  units: string[]
  /** `GAL-BG-150`'s worker grant — 8 for every faction on the real catalog, read live rather than
   *  hard-coded. */
  workers: number
  /** `GAL-BG-140`'s "single starting transport" count — 1 for every faction. Display-only: the
   *  `PlaceStartingForces` command's bare `transportRoute` field already enforces "exactly one"
   *  structurally, so nothing outside the picker card ever COUNTS this (see `Catalog
   *  .startingForces`'s doc comment). */
  transports: number
}

/** A Leadership card's printed stage (`LEAD-BW-010`) — the wire `Stage` enum's exact literals. */
export type Stage = 'I' | 'II' | 'III'

/**
 * One printed Brood War Leadership card (`LEAD-BW-*`), as the Setup picker displays it — the UI
 * mirror of `sc-console/core`'s `LeadershipCardDefJson`, projected by `projectCatalog.ts`. Every
 * field is printed catalog data read live, never typed out here; `hud/**` reads this shape because
 * it may not reach `CatalogIndex` at all (hookup guide §4.1).
 *
 * `faction` + `stage` + `index` together ARE the wire `LeadershipCardId` (`{faction, stage, index}`
 * — the printed position, never a shuffled-pool index: Leadership cards are per-faction and never
 * randomized). `leadershipCardKey` below is the one string spelling of that triple, shared by
 * `hud/**` and `live/**` so a card rendered on the board and a legal `ChooseLeadershipCard`
 * offered by the server can be matched without either side importing the other.
 */
export interface LeadershipCardInfo {
  faction: Faction
  stage: Stage
  index: number
  /** This card's entry in `Catalog.cards` — a ui `CardId` in the Leadership-card namespace
   *  (`projectCatalog.ts`'s `uiLeadershipCardId`), so the shared `<Card>` component renders the REAL
   *  scanned card face (`CardDef.art`, resolved by id through `leadershipCardArtManifest.ts`) with
   *  its ordinary preview → hover/long-press enlarge. The face carries every printed fact; the
   *  fields below exist for captions and matching, never as a second rendering of the card. */
  cardId: CardId
  name: string
  /** The printed card text, verbatim. */
  text: string
  /** Raw wire `UnitDefId` strings — the card's own starting roster (`LEAD-BW-060`, Stage I only;
   *  `[]` on Stage II/III). NOT resolved to printed names here; cross-reference
   *  `Catalog.units[id].name` exactly like `FactionStartingForces.units`. */
  startingUnits: string[]
  /** Stage I only — `0` on Stage II/III. */
  startingWorkers: number
  startingTransports: number
  /** `LEAD-BW-070` — the faction's one Special Victory card. */
  specialVictoryTrait: boolean
  /** `LEAD-BW-080` — Stage II/III only. */
  heroTrait: boolean
  /** `LEAD-BW-050` — the card stays in the holder's play area for the rest of the game. */
  keepInPlayArea: boolean
  /**
   * Whether committing this card needs a `LeadershipCardResolution` beyond "which card":
   *  - `'none'` — a bare `ChooseLeadershipCard` is the whole commit (every card but two);
   *  - `'optional'` — the card's printed powers are independently optional, so a bare commit is
   *    legal and simply declines them (Emperor Arcturus I: choosing your own starting planets,
   *    handing the first-player token on);
   *  - `'mandatory'` — the card cannot be committed without one (Storage Facilities' game-start
   *    resource-token grant), so the server never offers it as a bare legal command; the picker
   *    composes it on the card (`live/leadershipResolution.ts`).
   * Derived by the projection from the card's own first effect kind (`api-reference.md` §9.2) —
   * a deterministic function of catalog data, documented per hookup guide §2.5 option 1, and
   * DISPLAY-ONLY: which card is actually choosable is always the legal set's call, never this.
   */
  extraChoice: 'none' | 'optional' | 'mandatory'
  /** Storage Facilities only: how many resource tokens its game-start grant gives
   *  (`atGameStart`) — the total its mandatory resolution must split. Absent on every other card. */
  gameStartTokens?: number
}

/** `{faction, stage, index}` → `"RAYNOR|I|0"` — the one shared spelling of a Leadership card id.
 *  Total over any faction/stage string (never throws), so a `hud/**` caller can key a rendered
 *  card and a `live/**` caller can key a wire `LeadershipCardId` without importing each other. */
export function leadershipCardKey(id: { faction: string; stage: string; index: number }): string {
  return `${id.faction}|${id.stage}|${id.index}`
}

/**
 * One purchasable BUILDING option's catalog data (doc `09-build-overlay-step-flow.md` §3.1/§5) —
 * keyed in `Catalog.buildings` by its `BuildingDefId` (the SAME wire id
 * `PurchaseBuildingOrModule.upgrade.id`/`Upgrade.Building.id` carries), so a Buildings-page tile
 * built from a `legal-commands` offer can look up its printed name / level / cost with no
 * client-side derivation. Deliberately NOT derived from `Catalog.buildTracks` (that roster is the
 * STATIC, unfiltered, catalog-wide list — see `BuildingTrack`'s own doc comment) — the Buildings
 * page's source of truth is `legal`, never the catalog, per doc 09 §3.1; this map only resolves
 * DISPLAY facts (name/level/cost) for whatever id `legal` already offered, the same "catalog
 * supplies naming/pricing, never legality" role `Catalog.units` plays for `BuildableUnits`.
 */
export interface BuildingCatalogEntry {
  id: string
  race: Race
  /** e.g. 'Barracks' — matches `BuildingTrack.buildingName` / `buildingMarkerFileForLevel`'s
   *  `buildingName` parameter (both ultimately come from the same wire `printedName`). */
  printedName: string
  level: number
  cost: ResourceCost
}

/**
 * One purchasable MODULE option's catalog data. A `ModuleDefId` is the composite `{race, type}`
 * the wire `Upgrade.Module.id` carries (never a single scalar) — `Catalog.modules` is keyed by
 * `moduleCatalogKey(race, type)` (below) rather than a bare `type` string, since `type` alone
 * collides across races. `type` is kept a bare `string` here (not a narrowed union) so this
 * frozen, universally-importable contract doesn't need its own copy of the wire `ModuleType`
 * enum — `hud/build/moduleMarkerIcons.ts`'s `ModuleType` is the validated, race-scoped local
 * mirror callers narrow against before/after touching this map.
 */
export interface ModuleCatalogEntry {
  race: Race
  type: string
  cost: ResourceCost
}

/** `(race, type)` -> the composite key `Catalog.modules` is indexed by — the ONE place this
 *  format is spelled out, used both by the live projection (`projectCatalog.ts`, which builds the
 *  map) and by `hud/build/buildCost.ts` (which looks it up), so the two can never drift apart. */
export function moduleCatalogKey(race: Race, type: string): string {
  return `${race}:${type}`
}

export interface Catalog {
  units: Record<UnitDefId, UnitDef> // buildable units (name only for the prototype)
  cards: Record<CardId, CardDef> // combat + event cards: id -> { name, art }
  cardBackArt: string // '/assets/cards/back/genericcardbg.jpg' (shared card back, set B)
  planetsMeta: Record<PlanetId, PlanetMeta>
  // prototype shape, real schema owned by rulesEngine/server — the two default
  // resource-field header images (crystal/gas), shown at the top of the play area.
  resourceHeaders: { crystal: string; gas: string }
  /** The build modal's per-race data: each race's three building tracks (tabs), self-contained
   *  per `BuildingTrack`'s own doc comment. LIVE from the rulesEngine catalog (`projectCatalog.ts`)
   *  — never hand-maintained per unit outside the mock fixture, which mirrors the same shape for
   *  dev/mock mode. */
  buildTracks: Record<Race, BuildingTrack[]>
  /** The build modal's per-race flat costs (worker/transport/base). Same live-vs-mock split as
   *  `buildTracks`. */
  raceBuildCosts: Record<Race, RaceBuildCosts>
  /** Every currently-known purchasable building's display data, keyed by `BuildingDefId` — see
   *  `BuildingCatalogEntry`'s own doc comment. LIVE from the rulesEngine catalog
   *  (`projectCatalog.ts`); empty in mock mode (doc 09 §8 — the Buildings/Modules/Base pages are
   *  live-only, so mock mode has nothing truthful to look up). */
  buildings: Record<string, BuildingCatalogEntry>
  /** Every currently-known purchasable module's display data, keyed by `moduleCatalogKey(race,
   *  type)` — see `ModuleCatalogEntry`'s own doc comment. LIVE from the rulesEngine catalog; empty
   *  in mock mode (same reason as `buildings` above). */
  modules: Record<string, ModuleCatalogEntry>

  // ── Iteration 6, Stream U2 (doc 13 §4 / doc 12 §5.2): the `<inPlay>/<total>` maximums the
  // Inventory overlay annotates every tile with. Every one of these is a real wire number the
  // projection previously dropped — see each field's own doc comment for its wire source. Added as
  // NEW, OPTIONAL, SIBLING fields/maps (never folded into `units`/`buildTracks`/`modules`/
  // `raceBuildCosts` themselves) so every existing exact-shape assertion pinned against those maps'
  // entries stays byte-identical — this is purely additive. `undefined`/absent means "the running
  // catalog didn't carry it" (never a fabricated 0/default — see this file's own "never throw,
  // never guess" convention).

  /** Per-unit-type maximum ("how many figures of this type exist in the box" — `UNIT-BG-050`, wire
   *  `UnitDef.componentCount`), per unit type, per player, NOT race-pooled (e.g. Zergling 9,
   *  Marine 6, most others 3). Keyed by the SAME `UnitDefId` space `units` and every
   *  `BuildableUnitDef.unitDefId` already use, so a consumer holding either can look this up with
   *  one read — see `projectCatalog.ts`'s `projectUnitComponentCounts`. NOT the same number as
   *  `UnitBuildLimitExceeded`'s per-Build-order allowance — see doc 12 §5.2's explicit warning
   *  against conflating the two. */
  unitComponentCounts?: Record<UnitDefId, number>
  /** Per-module-type maximum (wire `ModuleDef.componentCount` — R&D 3, Air Support 1, Supply
   *  Terran 4 / Protoss 3), keyed by `moduleCatalogKey(race, type)` — the SAME key space `modules`
   *  uses, so a Modules-page tile can look up cost and cap with the same key. Empty in mock mode,
   *  same reason as `modules` (doc 09 §8: nothing truthful to show without a live `legal` list). */
  moduleComponentCounts?: Record<string, number>
  /** Each race's COMBINED module-space cap across all types (`MOD-BG-010`; wire top-level
   *  `Catalog.moduleSpaceLimit` — Protoss 5, Terran 5, Zerg 3), the maximum the `<inPlay>/<total>`
   *  "Modules" race headline (doc 12 §5.2) compares Σ `LocalPlayerState.moduleCounts` against.
   *  `Partial` (not a full `Record`) because a race missing an entry on the wire is recorded as
   *  absent, never guessed as 0 — see `BuildingLevels`'s identical `Partial` rationale above. */
  moduleSpaceLimit?: Partial<Record<Race, number>>
  /** Worker/transport/base maximums (wire `WorkerDef`/`TransportDef`/`BaseDef.componentCount` — 15
   *  / 7 / 6, identical across races but read live) — see `RaceBuildComponentCounts`'s own doc
   *  comment for why this is a sibling of `raceBuildCosts` rather than folded into it. */
  raceBuildComponentCounts?: Record<Race, RaceBuildComponentCounts>
  /**
   * [Iteration 6, Stream H2 — doc `.../iteration6/10-technology-purchase.md` §5.1] `techName` (the
   * bare printed design name a `PurchaseTechnology` carries — the ONLY identity an offered
   * technology gives the client) → the `CardId` of that design's lowest-id copy, so the Technology
   * page can render a real `<Card>` (its printed name over the data-driven placeholder face today,
   * its real art once the technology art manifest lands — doc 10 §8) instead of a guessed `<img>`.
   *
   * **Display only — a technology's COST is never read through this map.** A name does not
   * determine a price (two shipped `Cloaking Field` designs disagree); the cost comes from the
   * offered command's own payment (`live/technologyCost.ts`). See
   * `projectCatalog.ts`'s `technologyCardIdsByTechName` for the full argument.
   *
   * LIVE from the rulesEngine catalog; `{}` in mock mode (same reason as `buildings`/`modules`
   * above — the Technology page is live-only, doc 10 §10, so mock has nothing truthful to look up).
   *
   * **Optional purely so pre-existing tests keep compiling unedited**, not because absence is a
   * meaningful state: both real producers (`projectCatalog.ts`, `engine/fixtures/catalog.ts`) always
   * populate it, in the same lockstep the hookup guide §1.2 requires. Several tests predating this
   * field hand-build a whole `Catalog` literal to pass to `gameStore.seed(...)`, and Iteration 6's
   * own bar (doc 05 §2) forbids editing a pre-existing test to accommodate a change — a required
   * field would have forced exactly that. Read it as `catalog.technologyCardIds ?? {}`.
   */
  technologyCardIds?: Record<string, CardId>
  /**
   * [Iteration 6, Stream J6 — doc `.../iteration6/12-inventory-overlay.md` §7.3] The local
   * player's own FACTION's full printed technology roster — the source for the Inventory
   * Technology page's "Available" area (every design the faction prints, whether or not this
   * player currently owns a copy). Wire `Catalog.factionCardPool[myFaction]`, filtered to
   * `kind === 'TechnologyCard'` — the SAME `catalog.raw.factionCardPool` walk
   * `projectCatalog.ts`'s `technologyCardArtById`/`combatCardArtById` already perform, just
   * collecting ids instead of resolving art. Keyed by the WIRE `Faction` string (`'RAYNOR'`,
   * `'MENGSK'`, …) — the exact literal values `state/factions.ts`'s own `Faction` type uses, so a
   * caller holding a `LeaderSlug` reaches this via `FACTION_BY_SLUG[leaderSlug]` with no second
   * enum. `string`-keyed (not the app-side `Faction` type) so this file — the wire-shape module —
   * never has to import from `state/**`, the same boundary `Race` already respects.
   *
   * **Unlike `technologyCardIds`, THIS map's ids may be priced** — every id in it is a real
   * `CardId`, and `Catalog.cards[id].cost` (this file's own `CardDef.cost`) is keyed by `CardId`,
   * never by name, so there is no ambiguity to inherit here.
   *
   * `Partial` because a faction absent from a running (possibly stub/partial) catalog is recorded
   * as absent, never guessed as an empty roster that would misreport "you have nothing left to
   * research". Optional for the same pre-existing-test-compiles-unedited reason `technologyCardIds`
   * documents; both real producers always populate it in lockstep.
   */
  factionTechnologyCardIds?: Partial<Record<string, CardId[]>>
  /**
   * [Iteration 7, Stream 0, doc 01 §4 Gap 3 / §3.5] Per-faction Setup starting-force data, for ALL
   * SIX factions — the faction picker (doc 02) renders every card before anyone has chosen a
   * faction, and `hud/**` may not import `sc-console/core` to read the wire `CatalogIndex` itself
   * for this (hookup guide §4.1's boundary). Source: `CatalogIndex.startingUnits`/
   * `startingWorkers`/`startingTransports` (`ui-console/src/core/catalogIndex.ts:167,170,175`) —
   * all three are real wire data (doc 01 §3.5's research, NOT a gap needing an upstream request).
   *
   * **`live/**` must NOT read this map** for the actual roster/placement gesture (doc 01 §3.5): it
   * has direct access to `CatalogIndex.startingUnits` and to `sc-console/core`'s own
   * `startingForcesRows`/`withAreaAssignment` (`setEditors.ts`) for composing/placing the real
   * `PlaceStartingForces` command. This projection exists ONLY so the picker card (which cannot
   * reach `CatalogIndex` at all) can display the three numbers/roster.
   *
   * `workers`/`transports` degrade to `0` for a faction the running catalog didn't carry an entry
   * for (mirrors `CatalogIndex`'s own `undefined` degrade one step further into a display-safe
   * default — never fabricated beyond that). Optional for the same pre-existing-test-compiles-
   * unedited reason `technologyCardIds` documents above — the one real producer
   * (`projectCatalog.ts`) always populates it live; mock mode never shows the picker (doc 02 is
   * live-only), so mock fixtures never need it.
   */
  startingForces?: Record<Faction, FactionStartingForces>
  /**
   * Every printed Brood War Leadership card, per faction, all three stages in catalog order —
   * `LeadershipCardInfo` for the shape. LIVE from the rulesEngine catalog's `leadershipCards`
   * table (`projectCatalog.ts`), which the catalog carries under BOTH rulesets (the data is
   * printed-component data, not a ruleset switch); whether the cards are in use is the running
   * game's `ruleset.broodWar`, which `live/liveReact.ts`'s `useBroodWarRuleset()` reads off the
   * wire view, never inferred from this map's presence. Consumers: the Setup picker
   * (`hud/setup/**`) — the faction detail's Stage I preview and the Stage I choice itself.
   * Optional for the same reason `startingForces` is: mock mode never shows the picker, so the
   * mock fixture never needs it, and every pre-existing exact-shape test compiles unedited.
   */
  leadershipCards?: Record<Faction, LeadershipCardInfo[]>
  /**
   * Each faction's Leadership card BACK art per stage (`/assets/cards/leadership/<leader>/back-<n>
   * .jpg`, `leadershipCardArtManifest.ts`) — what an opponent's committed-but-unrevealed Stage I card
   * is drawn as during `SET-BW-075` (the server redacts everyone else's choice, so a face-down card
   * is the honest rendering). A stage the manifest carries no back for is simply absent. Same
   * optionality reasoning as `leadershipCards` above.
   */
  leadershipCardBacks?: Record<Faction, Partial<Record<Stage, string>>>
}

// --- player-view subset (per-player redacted snapshot, GET /api/view) ---
// Hookup Phase 3 (doc 01 §1.4) grew this union with 'SETUP' and 'GAME_OVER' so the live
// projection can report the real bottom-most flow frame truthfully. The mock fixtures stay on
// 'EXECUTION'. Consumers audited: `TopBar`'s presentational phase strip lists only the three
// round-phases (SETUP/GAME_OVER are not round phases — deliberately not highlighted there) and
// `gameStore` only stores the field; there is no exhaustive switch over `Phase` to update.
export type Phase = 'SETUP' | 'PLANNING' | 'EXECUTION' | 'REGROUPING' | 'GAME_OVER'

/**
 * [Iteration 7, Stream B, doc 03 §3 / doc 06 §2.1] UI-local mirror of `sc-console/core`'s
 * `SetupStep` (`enums.ts`) — same "own copy so hud/** and live/** never need `sc-console/core` for
 * a bare enum comparison" convention `Phase` above and `ResourceDepletionState`/`ResourceType`
 * below already use. `hud/setup/setupStagingModel.ts` (decision D5's step table) is the reason
 * this exists: `importBoundary.test.ts` forbids `hud/**` from importing `sc-console/core` at all,
 * even for a type-only import, so the pure staging-contents function can't read the wire type
 * directly. `src/live/setupFrameFlow.ts`'s `setupFrameInfo` is the one place a wire `SetupFrame.
 * step` is narrowed into this mirror (a plain assignment — the two unions are the exact same
 * string literals, kept in sync by hand). Values verified against `sc-console/core/src/core/
 * model/enums.ts` on 2026-08-23 (engine `0e05081`, which added the Brood War step below).
 * Declaration order is the engine's real step order; `live/liveReact.ts` relies on that.
 */
export type SetupStep =
  | 'DETERMINE_FIRST_PLAYER'
  | 'CHOOSE_FACTIONS'
  | 'ASSEMBLE_EVENT_DECK'
  // Brood War only (engine BW3.4, `SET-BW-075`): the simultaneous secret Stage I Leadership
  // choice, which sits between assembling the Event deck and drawing planets because two Stage I
  // cards (Emperor Arcturus I, Forward Planning) change how planets are drawn and placed. A base
  // game never reaches it. The Setup picker (`hud/setup/FactionPicker.tsx`) owns the step; the
  // staging panel has no entry for it.
  | 'CHOOSE_STAGE_I_LEADERSHIP_CARDS'
  | 'DRAW_PLANETS'
  | 'PLACE_PLANETS_ROUND_1'
  | 'PLACE_PLANETS_ROUND_2'
  | 'PLACE_Z_AXIS_ROUTES'
  | 'PLACE_STARTING_FORCES'
  | 'SPLIT_DECKS'
  | 'DRAW_STARTING_HANDS'

export type Race = 'terran' | 'protoss' | 'zerg'

/**
 * [Iteration 16, player cards] One resource type's two headline numbers on a player card
 * (`hud/left/PlayerCard.tsx` — the mineral/gas chip and its small top-right "+N" corner badge).
 *
 * Both are PUBLIC facts about any player, not just the viewer: every input is un-redacted on the
 * wire for every seat (`GameState.resourceCards[].owner`, `Player.workerPool.working`,
 * `Planet.depletion`, and the catalog's own printed capacities) — see `projectPlayerResources`
 * in `live/projection/projectView.ts`, which is the one producer.
 *
 * Deliberately a SIBLING shape of `ResourceSummary` (the bottom bar's own `{value, workers}` pair)
 * rather than a widening of it: that type is the local player's harvest-progress readout (printed
 * total + workers standing on it) and every test pinned to its exact shape stays byte-identical.
 * This one answers the different question the card asks — "how much can this player still spend".
 */
export interface PlayerResourceStat {
  /** How much of this resource the player can still harvest this round: Σ over his resource cards
   *  (real per-area cards AND permanent resources) of `max(0, capacity − workersPlaced)`. Floored
   *  PER CARD, never in aggregate, so an over-capacity (force-mined) card can't quietly eat another
   *  card's headroom. */
  available: number
  /** How much MORE he could theoretically harvest by force mining (`RES-BG-070`/`090`/`100`): Σ
   *  over his REAL per-area cards of 2 for an undepleted card, 1 for a partially depleted one, 0
   *  for a fully depleted one (two force mines take a card from full to removed). Permanent
   *  resources can never be force mined (`RES-BG-060`) and contribute 0.
   *
   *  "Theoretically" is the exact word: this counts the resource-card headroom ONLY, and is
   *  deliberately NOT clamped by the player's worker supply, by what a given order could pay for,
   *  or by anything else — the client never enforces legality (see
   *  `docs/ui-element-hookup-guide.md` §3.1). */
  depletionExtra: number
}

export interface PlayerSummary {
  id: PlayerId
  name: string
  leader: string // 'Arcturus Mengsk'
  race: Race
  colorIndex: number
  conquestPoints: number // maintainer: "conquest", never "siege"
  isActive: boolean // whose turn / priority (red marker)
  // prototype shape, real schema owned by rulesEngine/server.
  heroArt: string // '/assets/heroes/arcturusmengsk.png' — real faction/hero logo
  /** [Iteration 12, M5, R-A, doc `.../iteration12/03-new-surfaces.md` §1.2] THIS player's own
   *  face-up `InPlayArea` event cards, as ui `CardId`s — the per-player sibling of
   *  `LocalPlayerState.eventCardsInPlay`, which only ever carries the VIEWER's own. Exists so
   *  `hud/event/OpponentPlayAreaPicker.tsx` (Saboteur, Informant, The End Draws Near) can render
   *  every opponent's in-play cards grouped under their name — before this field, an opponent's
   *  `InPlayArea` card was projected nowhere at all.
   *
   *  DISPLAY ONLY — like `eventCardsInHand`, this says what art to draw and never what is legal;
   *  `eventCardAcceptsInPlayCard` (`live/eventCardTargeting.ts`) is the only legality answer.
   *
   *  **The filter is an allowlist and it is the whole safety argument**: `loc['@kind'] ===
   *  'InPlayArea'` and `loc.player === thatPlayer`. `InPlayArea` is PUBLIC —
   *  `PlayerView.withoutHiddenEventCards` never hides it, for any viewer — so this is safe to
   *  populate for every seat, unlike almost everything else in `PlayerSummary`. It is NOT safe to
   *  relax the `@kind` check: `Revealed(p)`/`DrawnForImmediateExecution(p)` are hidden from
   *  non-owners and `DrawnUnread(p)` is hidden from EVERYONE including its owner, and all three
   *  carry the identical `player` field `InPlayArea` does.
   *
   *  Optional so mock fixtures and any pre-iteration-12 hand-built `PlayerSummary` literal stay
   *  valid — the one real producer (`projectView.ts`) always populates it, live or not, as `[]`
   *  when the player has nothing in play. */
  eventCardsInPlay?: CardId[]

  // ── Iteration 16, player cards (`hud/left/PlayerCard.tsx`) ──────────────────────────────────
  //
  // Everything below is what the redesigned player card shows for EVERY player — the viewer's own
  // (bottom-left) and each opponent's (left rail) alike. Before this iteration the rail card could
  // only show a name, a hero badge and a conquest count, because those were the only per-player
  // facts `PlayerSummary` carried; the wire had carried the rest all along.
  //
  // **Every one of these is PUBLIC on the wire for every seat** — that is the whole safety
  // argument, exactly as it is for `eventCardsInPlay` above, and it is worth restating per field
  // rather than assuming: `Player.workerPool`, `Player.buildingLevels`, `Player.moduleCounts`,
  // `GameState.resourceCards[].owner`, `Planet.depletion` and `Flow.stack`'s `PlanningFrame` are
  // un-redacted on every viewer's `PlayerView`, and the two card COUNTS come from the opaque
  // count-not-identity sidecars the engine ships for exactly this purpose
  // (`PlayerView.handSizes` / `drawnEventCardCounts`). Nothing here reveals a card's identity, an
  // order's type, or anything else `PlayerView.withoutHidden*` strips.
  //
  // All OPTIONAL, for the same reason every additive field in this file is: pre-existing
  // hand-built `PlayerSummary` literals (tests, older fixtures) must keep compiling unedited. The
  // one real producer (`projectView.ts`) always populates all of them, live or not. `undefined`
  // means "this view didn't carry it" and the card renders the field as absent — never as a
  // fabricated 0 (see this file's own "never guess" convention).

  /** Orders this player still has to place in the CURRENT Planning Phase — the number of times his
   *  id appears in the open `PlanningFrame.pending` placement schedule
   *  (`RoundQuery.fullPlacementSchedule`, one entry per remaining placement, `PLAN-BG-010`'s four
   *  per player per round). `0` outside the Planning Phase, and `0` for a player who has placed all
   *  of his. The card only renders this during Planning (see `PlayerCard.tsx`). */
  ordersRemaining?: number
  /** Workers in this player's Worker Pool, free to be assigned (wire `Player.workerPool.available`
   *  — the same number `LocalPlayerState.workers.available` carries for the viewer). */
  workersAvailable?: number
  /** Workers in this player's Unavailable Workers area — spent this round and not yet retrieved
   *  (wire `Player.workerPool.unavailable`; `RES-BG-040` returns them at Regrouping). The card
   *  prints this as a small corner number on the worker icon, beside the available count, so one
   *  icon answers both "what can he still spend" and "how much has he already committed". */
  workersUnavailable?: number
  /** Per-type spendable/force-minable resource headline — see `PlayerResourceStat`. */
  resources?: { crystal: PlayerResourceStat; gas: PlayerResourceStat }
  /** Combat cards in this player's hand, as a COUNT — never their identities. Wire
   *  `PlayerView.handSizes` for an opponent; that sidecar deliberately omits the VIEWER (his own
   *  `Player.hand` is un-redacted), so the projection falls back to `hand.length` for him. See
   *  `projectView.ts`'s comment at the lookup for the engine citation. */
  combatCardsInHand?: number
  /** Event cards this player currently holds unresolved — drawn this round and neither played nor
   *  discarded yet — as a COUNT. Wire `PlayerView.drawnEventCardCounts`, which likewise omits the
   *  viewer's OWN visible (`Revealed` / `DrawnForImmediateExecution`) cards; the projection adds
   *  those back for him so this field means the same thing on every player's card. */
  eventCardsDrawn?: number
  /** This player's real per-module-type counts (wire `Player.moduleCounts`), keyed by the bare
   *  module-type string — the SAME key space `ModuleCatalogEntry.type`/`moduleCatalogKey` and
   *  `LocalPlayerState.moduleCounts` use. A type bought twice reads as `2` and occupies two module
   *  fields on the card (`playerCardModel.ts`'s `moduleFields`). */
  moduleCounts?: Record<string, number>
  /** This player's real per-track building level (wire `Player.buildingLevels`; a track absent from
   *  the map means level 0 — see `BuildingLevels`). The per-player sibling of
   *  `LocalPlayerState.buildingLevels`, and the card's Buildings column reads it through
   *  `playerCardModel.ts`'s `builtBuildings`, which resolves each track's printed name and marker
   *  art from `Catalog.buildTracks`. */
  buildingLevels?: BuildingLevels

  // ── In-play card panels (`hud/inplay/PlayerInPlayPanel.tsx`) ────────────────────────────────
  //
  // The per-player in-play panel beside each player card shows everything a player has face up in
  // their play area, sectioned by kind. All three fields are PUBLIC for every seat:
  // `Player.playAreaTechnologies` and `Player.leadershipCardsInPlayArea`/`armedLeadershipCards` are
  // untouched by `PlayerView` for any viewer, and a unit's `HeldOnLeadershipCard` location is
  // ordinary public board state like any other unit's area. Optional for the same reason every
  // additive field here is; the one real producer (`projectView.ts`) always populates them.

  /** This player's permanent play-area technologies (wire `Player.playAreaTechnologies`), as the
   *  ordinary technology-card `CardId`s `LocalPlayerState.playAreaTechnologies` uses. */
  playAreaTechnologies?: CardId[]
  /** This player's face-up Leadership cards (Brood War): `Player.leadershipCardsInPlayArea`, then any
   *  `armedLeadershipCards` key not already in it, as ui Leadership-card `CardId`s
   *  (`projectCatalog.ts`'s `uiLeadershipCardId`). Always `[]` under the base ruleset. */
  leadershipCardsInPlay?: CardId[]
  /** Units held off-board on one of this player's Leadership cards (Covert Operations, Conclave
   *  Fleet — `UnitLocation.HeldOnLeadershipCard`), one entry per card that holds any. */
  cardHeldUnits?: CardHeldUnits[]
}

/** The units held on one Leadership card, grouped by type in a stable order. `cardKey` is the wire
 *  `LeadershipCardId` spelled by `leadershipCardKey`, so `live/**` can name the card in a command.
 *  `unitDefId` is the RAW wire unit type (the `Catalog.units` key), like `GrantedUnit`'s. */
export interface CardHeldUnits {
  card: CardId
  cardKey: string
  units: { unitDefId: UnitDefId; count: number }[]
}

// Cardinal route directions — match World*.obj naming (see scene/constants.ts).
export type Direction = 'U' | 'D' | 'L' | 'R'

/**
 * How many areas a planet's face is divided into (`scene/map/areas.ts`'s `CENTROIDS` has a
 * layout per value).
 *
 * [Iteration 17] `5` exists for exactly one tile — **Moria**, a 4-wedge disc PLUS a moon as
 * area index 4 — and was added here rather than inline so the six places that used to spell
 * `2 | 3 | 4` cannot drift apart again. It is deliberately NOT open-ended: every value needs a
 * `CENTROIDS` entry and a `World*.obj` that draws it, so widening this type is a real piece of
 * work, not a typing convenience. See `engine/fixtures/planetManifest.ts`'s Moria entry.
 */
export type AreaCount = 2 | 3 | 4 | 5

export interface OrderSlot {
  id: string
  ownerId: PlayerId
  kind?: 'mobilize' | 'build' | 'research' | 'unknown'
}

export interface UnitGroup {
  id: string
  ownerId: PlayerId
  count: number
  // prototype shape, real per-area occupancy owned by rulesEngine/server — which area of
  // its planet this group resides in (0-based, < the planet's areaCount). Drives per-area
  // token placement (UnitGroupTokens) and is updated in place by gameStore.moveUnitGroup.
  areaIndex: number
  // prototype shape, real schema owned by rulesEngine/server — which unit type this group
  // renders as (selects its `.obj` model via scene/map/tokens/unitModels.ts's `unitModelUrl`).
  // OPTIONAL: live mode does not provide this yet, so it stays undefined there and the scene
  // falls back to the owner's race-representative model (marine/zealot/zergling) — this keeps
  // live mode compiling and rendering unchanged. Mock fixtures set it to showcase the roster.
  unitDefId?: UnitDefId
  /** Brood War hero (wire `Unit.heroFrom` set). A hero is never grouped with ordinary units of
   *  the same type, and renders standing on its owner's hero token (ui-browser#101). */
  hero?: boolean
  /** Brood War Mind Control (`KEY-BW-260`, wire `Unit.mindControlledBy`): the player who currently
   *  controls these units, when that is not their owner. Mind-controlled units are never grouped with
   *  their owner's ordinary units, and each is drawn with the controller's mind-control marker beside
   *  it (`UnitGroupTokens.tsx`). Absent for every ordinary unit. */
  mindControlledBy?: PlayerId
}

// prototype shape, real schema owned by rulesEngine/server — which units may occupy
// a given PlanetArea (see 02 §2 for the render-side subdivision this drives).
export type UnitCategory = 'flying' | 'nonflying' | 'all'

// prototype shape, real schema owned by rulesEngine/server — one subdivided area of a
// planet's face (a planet has `areaCount` of these; see PlanetState.areas below).
export interface PlanetArea {
  id: string // stable, e.g. 'bhekarro-area-0'
  index: number // 0-based, matches the area layout order in 02 §2
  capacity: number // how many units may occupy this area (display/logic later)
  unitCategory: UnitCategory // which units may be placed here
  /** [Iteration 12, R-C] This area's resource depletion, straight off the wire
   *  `Planet.depletion[index]`. A GLOBAL BOARD FACT — not redacted, not owner-scoped, unlike
   *  `LocalPlayerState.resourceCards[].depletionState` which carries the same value for the
   *  viewer's OWN cards only. Optional: mock fixtures don't seed it, and absent must render as
   *  "no marker", never as `'NONE'` guessed into existence. Drives `Planet.tsx`'s
   *  `<DepletionMarker>` render (doc 03 §3). */
  depletion?: ResourceDepletionState
}

/**
 * One base marker on a planet [sc-boardgame/ui-browser#32].
 *
 * `areaIndex` is OPTIONAL: the wire `BaseEntity` (sc-console core/model/view.ts) carries a real
 * one and `projectView.ts` projects it, but the mock fixtures (`fixtures/playerView.ts`) seed
 * bare bases with no area. A consumer with no `areaIndex` (mock mode) should treat the base as
 * sitting in area 0 — "a specific area, still snapped like a unit" — rather than picking a
 * planet-level anchor; see `Planet.tsx`'s own `?? 0` fallback at the render call site.
 */
export interface PlanetBase {
  /**
   * This base's own ui id (`live/projection/baseUiId.ts`'s `uiBaseId`) — what a click or drag
   * names so a specific base can be addressed on a planet that holds more than one, and the key
   * `ProjectionIndex.baseIdByUiBase` resolves back to a wire `BaseId`.
   *
   * Like every other ui id in this projection (`resourceCardIdByUiId`, the route-marker id) it
   * ENCODES its parts but is never parsed back — a `PlayerId` may contain a `-`, so the string is
   * not delimiter-safe. Go through the index, never a split.
   */
  id: string
  ownerId: PlayerId
  areaIndex?: number
}

/**
 * One board installation on a planet (Brood War, engine BW4 / `INST-BW-040`) —
 * [sc-boardgame/ui-browser#100]. Projected from the wire `GameState.installations`
 * (`{ id: {owner, type, index}, planet, areaIndex }`, sc-console `core/model/view.ts`) by
 * `projectView.ts`, and drawn by `scene/map/tokens/InstallationMarker.tsx` in its own area, the way
 * a `PlanetBase` is. An area holds a base OR an installation, never both (`INST-BW-010`), so the two
 * share the area-centroid placement without colliding.
 */
export interface PlanetInstallation {
  /** A stable ui key — `inst-<uiPlanet>-a<area>-<type>-<owner>-<index>`. Encodes its parts, like
   *  `PlanetBase.id`, but is never parsed back; it only keys React lists. */
  id: string
  ownerId: PlayerId
  /** The wire `InstallationDefId` (`overmind_token`, `warp_gate_token`, `cerebrate_token`,
   *  `infested_command_center`) — picks the token art (`installationMarkerAssets.ts`). */
  type: string
  areaIndex: number
}

/**
 * One Brood War board token with no type of its own — a Tactical Mastery special conquest-point
 * token (wire `GameState.conquestPointTokens`, `{ id: {owner, index}, planet, areaIndex }`) or a
 * Defend-order guard token (wire `GameState.guardTokens`, the same shape). Projected by
 * `projectView.ts` and drawn on its area by `scene/map/tokens/BoardTokenMarkers.tsx`.
 */
export interface PlanetBoardToken {
  /** A stable ui key — `<kind>-<uiPlanet>-a<area>-<owner>-<index>`. Keys React lists only. */
  id: string
  /** Who placed it. A conquest-point token is owner-neutral once placed (whoever controls the area
   *  scores it), so this is bookkeeping there; a guard token belongs to its owner's side. */
  ownerId: PlayerId
  areaIndex: number
}

/**
 * [Iteration 7, Stream C, doc 05 §2] One row of the viewer's own faction's starting-unit roster,
 * in the catalog's own order — computed live-side (`live/liveReact.ts`'s `useStartingForcesRoster`)
 * via `sc-console/core`'s `startingForcesRows`, never re-derived here: `hud/**` may not import
 * `sc-console/core` at all (`importBoundary.test.ts`), so this small ui-local row shape is what
 * crosses that boundary, exactly the way `PlanetInHand` below crosses it for a drawn planet.
 * `rosterIndex` is the join key of the whole starting-forces feature — it is `PlaceStartingForces
 * .unitAreaIndexes`' own index, so it must never be re-sorted or de-duplicated by `unitDefId`
 * (`startingForcesStore.ts`'s header has the full reasoning). Both `live/**` (which builds this
 * row) and `hud/setup/**` (which renders it) may import this type — it lives here, not in either
 * of theirs, for exactly that reason.
 */
export interface StartingForcesRosterRow {
  /** Index into `PlaceStartingForces.unitAreaIndexes` — this row's position in
   *  `startingForcesRows`' own return array, i.e. the roster's catalog order. */
  rosterIndex: number
  /** The wire `UnitDefId` (`StartingForcesRow.unitDef`) — resolves the board/staging model via
   *  `scene/map/tokens/unitModelFor`, exactly like every other wire-contract unit id in this repo. */
  unitDefId: string
  /** The printed unit name (`CatalogIndex.unitName`), already resolved — never re-looked-up. */
  label: string
}

/**
 * [Iteration 7, Stream 0, doc 01 §4 Gap 2] One planet drawn (`GAL-BG-070`) and not yet placed —
 * `LocalPlayerState.planetsInHand`'s entry shape. The map projection deliberately EXCLUDES a
 * held-in-hand planet from `PlanetState` (`projectView.ts`'s `state.planets` loop `continue`s
 * past every `inPlayerHand != null` entry — correct, it has no layout position yet) — this is the
 * ONLY place a drawn planet is visible at all, for the Setup staging area (doc 03).
 */
export interface PlanetInHand {
  /** The wire `PlanetId` string, unmapped — `commandBridge.ts`'s `matchPlacePlanet` (doc 03 §4)
   *  needs this verbatim to name the planet in a `PlacePlanet` command. */
  engineId: string
  /** The ui/manifest planet id (`PLANET_MANIFEST_BY_ID`'s key) — what the staging area's art
   *  lookup and every OTHER ui-side id convention in this file use. */
  uiId: string
  areaCount: AreaCount
  /** This planet's OWN printed connector directions (`PLANET_MANIFEST_BY_ID`'s `directions`) —
   *  NOT rotated/placed (it isn't on the board yet), unlike `PlanetState.directions`. */
  directions: Direction[]
  /** Set only when the tile needs a model its `directions` cannot select — see
   *  `PlanetState.modelUrl`. Moria is currently the only one. */
  modelUrl?: string
}

export interface PlanetState {
  id: PlanetId
  pos: { x: number; z: number } // grid/map coords (coarse grid — see scene/constants.ts gridToWorld)
  directions: Direction[] // which sides have routes; SELECTS the World*.obj variant
  //   e.g. ['U','L','R','D'] -> WorldULRD.obj, ['L','R'] -> WorldLR.obj
  rotationY?: number // optional extra yaw if the chosen model must be spun to align routes
  orderSlots: OrderSlot[] // 0..3
  unitGroups: UnitGroup[] // colored count tokens (draggable)
  /**
   * Every base marker on this planet — one per base, NOT one per planet.
   *
   * [sc-boardgame/ui-browser#32] This was `base?: { ownerId, areaIndex? }`, a single optional
   * base, and `projectView.ts` filled it with `state.bases.find(b => b.value.planet === engineId)`
   * — the FIRST base the wire happened to list for that planet. A planet holds one base per AREA,
   * so two players contesting one planet each have their own: the reported case had player1 on
   * Antiga Prime area 1 and player2 on area 2, and player2's simply never rendered. The reporter's
   * own guess ("maybe because we already have a base on a1 of the zerg player") was exactly right.
   */
  bases: PlanetBase[]
  /** Brood War board installations on this planet, one per installation (#100). Optional: the mock
   *  fixtures and the base ruleset never carry any, and absent renders exactly like `[]`. */
  installations?: PlanetInstallation[]
  /** Tactical Mastery's special conquest-point tokens on this planet (Brood War BW10.12), one per
   *  token. Optional like `installations`; absent renders exactly like `[]`. */
  conquestPointTokens?: PlanetBoardToken[]
  /** Guard tokens placed by the Defend order (Brood War BW6), one per token. Optional, same rule. */
  guardTokens?: PlanetBoardToken[]
  // Deprecated by iteration 2: the yellow 'N' half-circle this drove is re-cast as the
  // z-axis route marker (see zAxisStubs below / docs/agents/tasks/iteration2/02 §5).
  // Field kept for now (a real conquest chip may return later) but fixtures no longer
  // populate it — the old render path for it is removed.
  conquestMarker?: number
  // prototype shape, real schema owned by rulesEngine/server — from the planet
  // manifest (see fixtures/planetManifest.ts); drives area subdivision + snappoints.
  areaCount: AreaCount
  areas: PlanetArea[] // length === areaCount
  /**
   * Overrides the `World*.obj` that `directions` would otherwise select. Set ONLY for a tile
   * whose model cannot be derived from its printed connectors — Moria is ULRD like Torus,
   * Helios, Hydrax and Paladino Belt, but needs `World with moon.obj` for its fifth area.
   * Undefined for every other planet, which keeps `worldModelUrl(directions)` the rule and
   * this the single, named exception.
   */
  modelUrl?: string
  /** @deprecated [Live-testing bug fix] Directions that are dangling (no connected neighbor).
   *  The half-disc marker this used to drive (`<ZAxisMarker>`) is REMOVED entirely — it rendered
   *  on every open connector, which during live Setup placement is every not-yet-connected stub
   *  (semantically wrong; a dangling stub is not the same thing as a real z-axis route). Kept in
   *  the type/fixtures for now (a real z-axis marker design may return later) but nothing renders
   *  from it — see docs/design/ui-design/10-known-limitations.md. */
  zAxisStubs?: Direction[]
  /** One entry per REAL z-axis route connector on this planet — distinct from the deprecated,
   *  merely-dangling `zAxisStubs` above. `direction` is this connector's printed direction;
   *  `colorName` is the color shared by BOTH ends of that same z-axis route (one-pair-one-color —
   *  see `src/live/projection/zAxisColors.ts`'s assignment rule). Rendered by
   *  `scene/map/tokens/ZAxisMarkers.tsx` as a textured half-disc (`square.obj` +
   *  `markers/planetary/z-axis/<colorName>.jpg`) attached to the connector, its flat/arrow edge
   *  facing inward toward the connector and its body extending outward along the stub.
   *  `end` says which end of its route this connector is (#29): the major end is the larger
   *  piece and carries a transport (`MOB-BG-110`), the minor end renders smaller. Absent means
   *  major, which keeps hand-built fixtures that predate the field rendering as before. */
  zAxisRouteMarkers?: { direction: Direction; colorName: string; end?: 'major' | 'minor' }[]
}

// prototype shape, real schema owned by rulesEngine/server.
export type ResourceType = 'crystal' | 'gas'

// (sc-boardgame/ui-browser#9) The raw per-card depletion state read off the wire
// (`planet.depletion[areaIndex]`), mirrored here as its OWN UI-local type — same convention as
// `ResourceType` above being its own enum rather than importing the wire one — so this file never
// needs `sc-console/core` (hud/scene, which read `ResourceCardState`, must never import it
// directly; see docs/ui-element-hookup-guide.md §4.1). Value set is intentionally identical to
// `sc-console/core`'s `Depletion` (`'NONE' | 'PARTIALLY_DEPLETED' | 'FULLY_DEPLETED'`): one force
// mine partially depletes a card (it survives), a second fully depletes it (removed from the
// game); a permanent resource can never reach either state and a `FULLY_DEPLETED` card can never
// be mined further (rulesEngine PR #6).
export type ResourceDepletionState = 'NONE' | 'PARTIALLY_DEPLETED' | 'FULLY_DEPLETED'

// NEW (iteration 3) — the worker pool (the top strip of the compact panel). BOTH numbers
// are SERVER-PROVIDED; the UI never computes them (see 03 §2, cardinal rule). The prototype
// modal's optimistic worker DnD (gameStore.placeWorkerOnResource) shuffles them between the
// two fields locally, marked TODO: reconcile with server events.
export interface WorkerPoolState {
  available: number // "Worker Pool" — workers free to be placed
  unavailable: number // "Unavailable Workers" — spent/committed workers
}

// NEW (iteration 3) — one aggregate per resource type for the COMPACT summary panel. These
// are SERVER aggregates shown verbatim; the UI does NOT sum the resourceCards array itself
// to produce them (that independence is the whole point of the "UI computes nothing" rule).
export interface ResourceSummary {
  value: number // total shown on the compact crystal/gas field (right side)
  workers: number // workers currently placed on this resource type (left side, by the worker symbol)
}

// prototype shape, real schema owned by rulesEngine/server — a planet-linked resource
// card in the local player's play area (replaces the old bare {id,value} placeholder).
export interface ResourceCardState {
  id: string // stable, e.g. 'res-bhekarro-1'
  planetId: PlanetId // which planet this resource belongs to
  areaIndex: number // which area on that planet it corresponds to
  type: ResourceType // crystal | gas — drives grouping + which default header it sits under
  value: number // the number printed on the card's resource field
  art: string // '/assets/resources/bhekarro-1.jpg' (full card)
  // Coarse "is this in ANY depleted state at all" flag — drives which art variant renders (the
  // `_depleted` jpg vs the normal one). Was genuinely unused beyond that for a while ("unused this
  // iteration, modeled anyway"); as of sc-boardgame/ui-browser#9 it's also read directly by
  // `ResourceModal`/`ResourceSummaryPanel` to decide whether to show a depletion indicator at all,
  // and by `resourceLayout.ts`'s `worstDepletionOfType`. `depletionState` (below) is the
  // fine-grained sibling this coarse flag can't express (partial vs full).
  depleted?: boolean
  // (sc-boardgame/ui-browser#9) The raw depletion state this flag was collapsed from — see
  // `ResourceDepletionState`'s own doc comment. `undefined` for the two synthetic default-resource
  // header cards (`isDefault: true`, backed by a permanent resource, which per rulesEngine RES-BG-060
  // can never deplete — there is no wire depletion cell to read for them) and for any real card the
  // projection couldn't read a depletion cell for. Never guessed worse than `undefined` — callers
  // needing a concrete state (`classifyStaging`, `worstDepletionOfType`) default it to `'NONE'`
  // themselves, the same "false fact reads as true" rule the rest of this codebase follows.
  depletionState?: ResourceDepletionState
  // NEW (iteration 3) — how many workers sit on THIS specific card (for the modal detail).
  // Server-provided; 0 when none. The modal's optimistic DnD adjusts it locally (TODO:
  // reconcile with server events).
  workersPlaced: number
  // NEW (iteration 3.1, item 6B/worker-drop headers) — true for the two synthetic cards
  // ('default-crystal' / 'default-gas') that back the always-present crystal/gas HEADER
  // shown once above each column, as opposed to a real per-planet resource field. Backing
  // these with an ordinary ResourceCardState entry (rather than a bespoke type) lets
  // `gameStore.placeWorkerOnResource` work on them completely unchanged. They are NOT tied
  // to a real planet/area, so `planetId` is the empty-string sentinel (`planetId('')`) and
  // `areaIndex` is unused (kept 0) — callers that group/render by planet MUST filter these
  // out first (see `ResourceModal`'s grid, which excludes `isDefault` cards and renders them
  // only as the two headers). Absent/false for every real per-planet card.
  isDefault?: boolean
  // Brood War: set on a permanent resource field a Leadership card granted (Endless Hunger, Orbital
  // Platform) — the card's printed name. Such a card is also `isDefault` (permanent, never force
  // mined, no planet), but renders as its own field below the default headers instead of as one.
  grantedBy?: string
}

export interface LocalPlayerState {
  /** Brood War round resource tokens this player holds (`Player.resourceTokens`, `RES-BW-105`) —
   *  each pays one resource of its type. Public on the wire. Optional so hand-built literals compile
   *  unedited; absent reads as none (every base-game player). */
  resourceTokens?: ResourceCost
  buildableUnits: UnitDefId[]
  moduleSlots: { id: string; filled: boolean }[]
  resourceCards: ResourceCardState[]
  hand: CardId[] // face-up to the local player (combat-card art)
  /** [Iteration 12, M6, R-B, doc `.../iteration12/03-new-surfaces.md` §2.1] This viewer's own
   *  `InPlayArea(me)` face-up event cards ONLY. Until iteration 12 this also carried the
   *  ownerless `InCommonPlayArea` cards (merged in, nothing to tell them apart) — SPLIT, on
   *  purpose, into this field and the new `eventCardsInCommonPlay` sibling below, so each card
   *  has exactly one place it renders (`hud/bottom/EventCardsInPlay.tsx` for this one,
   *  `hud/event/CommonPlayArea.tsx` for that one). Leaving `InCommonPlayArea` in both would draw
   *  every common card twice (H8) — see `projectView.ts`'s filter for the exact allowlist. */
  eventCardsInPlay: CardId[]
  /** [Iteration 12, M6, R-B] The ownerless common play area
   *  (`EventCardLocation.InCommonPlayArea`) — today only The End Draws Near lands here. Public to
   *  everyone; no redaction question, unlike almost everything else in this interface. Rendered
   *  top-left by `hud/event/CommonPlayArea.tsx`, DISPLAY ONLY — R-B's ruling is explicit this is
   *  "not yet implemented," i.e. this field says what art to draw and models no behaviour of the
   *  common play area itself.
   *
   *  Optional for the same pre-existing-hand-built-literal-compiles-unedited reason
   *  `eventCardsInHand`/`technologyDeck` document nearby — the one real producer
   *  (`projectView.ts`'s `projectLocalPlayer`) always populates it (as `[]` when empty), live or
   *  not; absent (mock fixtures, older hand-built test literals) renders identically to `[]` —
   *  `CommonPlayArea.tsx` treats both as "nothing to show" and returns `null`. */
  eventCardsInCommonPlay?: CardId[]
  /** [Iteration 11] The local player's own `Revealed` event cards — "in my hand, playable at
   *  Regrouping Step 8." DISPLAY ONLY: this field says what art is on the tray, never whether a
   *  card may be played. That answer comes from `liveStore.legal` and nowhere else.
   *
   *  Optional for the same pre-existing-hand-built-literal-compiles-unedited reason
   *  `technologyDeck`/`moduleCounts` document below — the one real producer
   *  (`projectView.ts`'s `projectLocalPlayer`) always populates it, live or not. */
  eventCardsInHand?: CardId[]
  /** [Iteration 11] The single card at `DrawnForImmediateExecution(me)` — Accelerated Progress's
   *  drawn-but-unresolved card (rulesEngine cf028d6). At most one; absent when none. DISPLAY ONLY,
   *  as above: its presence is not the legality signal, a legal `ResolveDrawnEventCard` is.
   *
   *  Optional for the same reason `eventCardsInHand` above is. */
  pendingEventCardResolution?: CardId
  // NEW (Iteration 6, Stream H3, doc `.../iteration6/10-technology-purchase.md` §9) — CardIds of
  // purchased technologies with a permanent play-area effect, currently sitting on the table.
  // Straight off the wire `Player.playAreaTechnologies` (never redacted for the owning player,
  // unlike the sibling `technologyDeck` — api-reference.md §7/§8.3), mapped through verbatim by
  // `projectView.ts`'s `projectLocalPlayer`, right beside `eventCardsInPlay` above. Rendered by
  // `hud/bottom/TechnologiesInPlay.tsx`. **The client never inspects a technology's `outcome`/
  // `TechnologyOutcome` to decide whether it belongs here** — doc 10 §9.1 is explicit that this
  // field IS the placement decision, already made server-side; classifying by outcome kind would
  // be a client-side rulebook (hookup guide §3.1) that breaks the day an effect moves a card for a
  // reason the client can't see.
  playAreaTechnologies: CardId[]
  /**
   * [Iteration 6, Stream J6 — doc `.../iteration6/12-inventory-overlay.md` §7, doc 13 §2] The
   * local player's own REAL technology deck — CardIds still available to purchase (not yet moved
   * to `playAreaTechnologies` or the still-blanked `combatCardDrawPile`, doc 12 §7.4) — straight
   * off the wire `Player.technologyDeck`, mapped verbatim by `projectView.ts`'s
   * `projectLocalPlayer`, right beside `playAreaTechnologies` above.
   *
   * **Today's wire still redacts this to an empty array for every viewer, including its own
   * owner** — `rulesEngine` PR #13 (`sc-boardgame/rulesEngine` commit `270457c`) un-redacts it,
   * and is MERGED to `rulesEngine`'s `main`, but `server/.engine-ref` still pins an ancestor
   * commit (`3298dac`) that predates it, so the live wire has not picked it up yet. The `ui-console`
   * mirror's `Player.technologyDeck: CardId[]` type already carries the field (it always has —
   * only its VALUES were empty); no mirror change was needed, only this projection field and its
   * consumer, `hud/build/technologyInventory.ts`.
   *
   * **Degrades honestly, never guesses.** `technologyInventory.ts`'s roster treats an empty (or
   * absent, e.g. mock mode — doc 12 §8) deck as the documented DEGRADED state: it shows
   * `playAreaTechnologies` (never redacted, so still accurate) but renders no "Available" roster
   * and no price for a design it cannot see, with UI copy that says so plainly rather than
   * fabricating a `techName`-keyed guess (doc 13 §2's whole argument against pricing by name).
   * The degraded state disappears the moment BOTH halves are true: `server/.engine-ref` re-pins
   * past `270457c`, AND this field keeps being projected (it already is, unconditionally) — no
   * further `ui-browser` change is needed for it to start carrying real `CardId`s.
   *
   * Optional for the same pre-existing-test-compiles-unedited reason `moduleCounts`/`unitCounts`
   * document (Iteration 6's own bar forbids editing a pre-existing hand-built `LocalPlayerState`
   * literal) — the one real producer (`projectLocalPlayer`) always populates it, live or not.
   */
  technologyDeck?: CardId[]
  drawCount: number
  discardCount: number
  /** Optional: id of the top discard card, if the engine exposes one (it may not — a
   *  discard pile can be legitimately empty, or the server may only send a count). When
   *  absent, `<DrawDiscardPiles>` falls back to a plain `<CardBack>` for the discard pile. */
  discardTopId?: CardId
  // NEW (iteration 3) — server-provided worker pool + per-type resource aggregates for the
  // compact summary panel (03 §2). Both are shown verbatim; the UI never computes totals.
  workers: WorkerPoolState
  resourceSummary: { crystal: ResourceSummary; gas: ResourceSummary }
  // NEW (Iteration 4 follow-up, live-defect fix) — the player's own REAL per-track building
  // level, straight off the wire `Player.buildingLevels` (`PMap<BuildingType, Integer>`, present
  // verbatim on your own player record per `rulesEngine/docs/api-reference.md` §7/§8.3 — never
  // redacted). A track absent from this map means level 0 (not built at all yet) — the engine
  // only ever seeds `FIRST: 1` at `ChooseFaction` (the free starting building); SECOND/THIRD stay
  // absent until purchased. This is the one authority `availableBuildTracks`
  // (`src/hud/build/buildAvailability.ts`) filters `Catalog.buildTracks[race]` against — it is
  // never inferred/guessed client-side.
  buildingLevels: BuildingLevels
  // NEW (Iteration 6, Stream U2, doc 13 §4) — the player's own REAL per-type module counts, off
  // the wire `Player.moduleCounts` verbatim, keyed by the bare module-type string (the SAME key
  // space `ModuleCatalogEntry.type`/`moduleCatalogKey` use — 'SUPPLY' / 'RESEARCH_AND_DEVELOPMENT'
  // / 'AIR_SUPPORT'). This is the true per-track count `moduleSlots` above (a UI-only
  // filled/empty placeholder grid, kept unchanged — see its own construction site in
  // `projectView.ts` for why it stays a boolean) has never carried. OPTIONAL and a SIBLING field
  // (never folded into `moduleSlots`) so `moduleSlots`'s own pinned exact-shape tests stay
  // byte-identical. Doc 12 §5.2's `<inPlay>` annotation sums this client-side, beside
  // `resourceSummary` — the established precedent for a UI-shaped aggregate — never inside a
  // component.
  moduleCounts?: Record<string, number>
  // NEW (Iteration 6, Stream U2, doc 13 §4) — unit types the player can currently build via a
  // TECHNOLOGY unlock rather than a building level. Zerg Guardian and Protoss Archon appear in NO
  // `BuildingDef.unlocksUnit` at all (`BLG-BG-070`/`080`) — the engine's own
  // `ConstructionQuery.unitTypeUnlocked` falls through to a SECOND, independent check
  // (`technologyUnlockFor`) over `Player.playAreaTechnologies` for exactly these two. This field is
  // that second check's result, pre-computed here from the same public `playAreaTechnologies` data
  // (never redacted for your own player) so a building-level-only lock rule doesn't mark either
  // unit permanently locked (doc 12 §3.3's documented correctness trap). Deliberately a plain SET
  // of unlocked unit ids — not a boolean, not a comparison against anything — the actual
  // `unlocked` verdict (this OR the building-level check) is still `availableBuildTracks`
  // (`src/hud/build/buildAvailability.ts`)'s job, not the projection's.
  technologyUnlockedUnits?: UnitDefId[]
  // NEW (Iteration 6, Stream J4, doc 12 §5.2 / doc 13 §1) — the player's own REAL in-play count of
  // each unit type currently on the board, counted directly off the wire `state.units` list and
  // keyed by the SAME raw, race-prefixed `UnitDefId` space `Catalog.unitComponentCounts` and
  // `BuildableUnitDef.unitDefId` use (e.g. 'terran_marine') — deliberately NOT the stripped
  // model-registry id `PlanetState.unitGroups[].unitDefId` carries (see
  // `wireUnitTypeToDefId`'s own doc comment for why those are different id spaces). Ownership is
  // read through `projectView.ts`'s transitional `unitOwner` helper (doc 13 §1) — the SAME one the
  // per-planet unit-group loop already uses — so this survives the `UnitId.owner` mirror-fix
  // re-pin with no second dual-shape read anywhere. OPTIONAL and left absent (never a fabricated
  // `{}`) in mock mode, which has no wire `state.units` to count (doc 12 §8: "ignore mock mode").
  // A consumer pairs this with `Catalog.unitComponentCounts` via `hud/build/inPlayCount.ts`'s
  // `unitInPlayTotal`, which renders nothing rather than a false 0 when this whole map is absent
  // — see that module's own doc comment for the absence-vs-real-zero distinction.
  unitCounts?: Record<UnitDefId, number>
  // NEW (Iteration 6, Stream J4, doc 12 §5.2) — the player's own REAL in-play worker/transport/base
  // counts, the counterpart to `Catalog.raceBuildComponentCounts`'s maximums (doc 13 §4). `worker`
  // is the FULL pool (`workers.available + workers.unavailable` — `UNIT-BG-050`'s stock cap counts
  // every worker, not just ones currently placed on a resource card); `transport`/`base` are
  // counted by real wire ownership (`TransportId`/`BaseId.owner`, which ALREADY carry a real owner
  // today, unlike `UnitId` — no dual-shape transition needed for either). Same "OPTIONAL, absent
  // (never fabricated) in mock, paired via `hud/build/inPlayCount.ts`" contract as `unitCounts`.
  raceBuildCounts?: RaceBuildComponentCounts
  /**
   * [Iteration 7, Stream 0, doc 01 §4 Gap 2] Planets this viewer has drawn (`GAL-BG-070`) and not
   * yet placed, in engine order. Empty outside Setup (and for a viewer who hasn't drawn yet — D2's
   * "seat not in `state.players`" case degrades to `[]` here the same as everywhere else in this
   * type, never a throw). The map projection deliberately EXCLUDES these from `PlanetState`
   * (`projectView.ts`'s planets loop, `inPlayerHand != null` ⇒ `continue`) — the Setup staging
   * area (doc 03) is the only thing that renders them, via THIS field.
   *
   * Optional for the same pre-existing-test-compiles-unedited reason `unitCounts`/`moduleCounts`
   * document above — the one real producer (`projectView.ts`'s `projectView`) always populates it,
   * live or not; mock mode has no `SetupFrame` (doc 01 README's scope note) so mock fixtures never
   * need it.
   */
  planetsInHand?: PlanetInHand[]
}

// prototype shape, real schema owned by rulesEngine/server — iteration 3 (Stream A/B): a
// draggable placeholder marker currently sitting on a route snappoint. `routeId` matches
// the route snappoint's own id (`RouteSnap.id` / that route's DropTarget id, i.e.
// `route-<planetA>-<planetB>`, see scene/map/routes.ts) it currently occupies. This is the
// shared A5/B3 data path: seeded once via this optional PlayerView field so it matches the
// eventual server shape (see docs/agents/tasks/iteration3/05 §2 — approach (b)), then owned
// client-side by gameStore (`routeMarkers` + `moveRouteMarker`, optimistic, TODO: reconcile
// with server events).
export interface RouteMarkerState {
  id: string
  routeId: string
  /** Optional: the owning player's `PlayerSummary.heroArt` (e.g.
   *  `/assets/heroes/jimraynor.png`), carried through so the renderer can pick the right
   *  per-leader `transport.jpg` art for the real coin token (`RouteMarkerToken`) — resolve the
   *  leader slug at render time via `leaderSlugFromHeroArt` (`src/state/factions.ts`), which
   *  already degrades a missing/unrecognized value to `DEFAULT_LEADER_SLUG`. Absent for mock
   *  fixtures' placeholder markers (no real owner) and for a z-axis stub marker with no
   *  transport yet — both fall back to the default leader's art, never a broken image. */
  heroArt?: string
}

export interface PlayerView {
  phase: Phase
  round: number
  localPlayerId: PlayerId
  players: PlayerSummary[] // includes local + opponents
  planets: PlanetState[]
  connections: [PlanetId, PlanetId][] // adjacency for routes
  localPlayer: LocalPlayerState // richer data for the bottom bar
  /** Optional: placeholder route markers (iteration 3, A5/B3). Absent/empty is valid — no
   *  markers are seeded. See RouteMarkerState above. */
  routeMarkers?: RouteMarkerState[]
  /** The printed stage of the Event deck's top card (engine `PlayerView.eventDeckTopStage`), `null`
   *  for an empty deck or an engine too old to report it. ui-browser#139. */
  eventDeckStage?: Stage | null
  /** The stage whose Leadership card the local player still owes: the deck has reached it but they
   *  have not chosen one yet, so the choice is due at the next Regrouping Phase (`REGR-BW-107`).
   *  `null` when nothing is owed (base game, the No Leadership Cards variant, Stage I, or chosen). */
  leadershipChoiceDue?: Stage | null
}

// --- thin command/event/rejection envelopes ---
// Deliberately NOT a full sealed hierarchy — see 01-integration-context.md §3/§4.
// The prototype never actually sends a real command; these exist so `EngineClient`'s
// signatures match the future transport shape.
export interface Command {
  type: string
  payload?: unknown
}

export interface Event {
  type: string
  payload?: unknown
}

export interface Rejection {
  commandType: string
  reason: string
}
