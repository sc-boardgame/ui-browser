/**
 * Engine contract types — HAND-AUTHORED SUBSET of the eventual wire schema.
 *
 * This is NOT the full rules-engine/server schema. It only models the fields this prototype
 * actually renders.
 * - The rest of the UI imports ONLY this file + `EngineClient` — never `mockClient` directly.
 * - Ids are opaque and serialize to bare scalars (`CardId(47)` -> `47`).
 * - Redaction is assumed already done server-side (e.g. opponents' hands are never modeled as
 *   card lists — only counts).
 */

import type { PlanetLayout } from '../drawn'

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
  type?: UnitType
  /** The kinds of unit it can attack (`GVF-BG-020`). */
  hits?: readonly UnitType[]
}

export type UnitType = 'GROUND' | 'FLYING'

export interface CardDef {
  id: CardId
  name: string
  /**
   * Card face art. OPTIONAL: the live projection cannot honestly map engine `CardId`s to the
   * on-disk numeric per-leader files yet (unverified), so `projectCatalog` leaves this undefined
   * and `<Card>` renders a data-driven placeholder face (name + printed values) instead of a
   * broken `<img>`.
   */
  art?: string
  attack?: number
  defense?: number
  /**
   * A TECHNOLOGY card's printed cost (`CardDef.TechnologyCard.cost`, wire `{mineral,gas}` ->
   * `{crystal,gas}`), keyed by this exact `CardId` — never by `name`. `undefined` for every
   * combat/event card (they have no printed resource cost) and for a technology the running
   * catalog didn't carry a cost for.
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
 * see `BuildingTrack` for why.
 */
export interface BuildableUnitDef {
  unitDefId: UnitDefId
  name: string // printed name, e.g. 'Siege Tank'
  cost: ResourceCost
  // The building LEVEL that unlocks this unit (1-based, matches the wire `BuildingDef.level`
  // that produced it — see `projectBuildTracks` in `projectCatalog.ts`).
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
 * LEVEL order.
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
 * the box") for workers, transports, and bases (wire
 * `WorkerDef`/`TransportDef`/`BaseDef.componentCount`; `UNIT-BG-050`'s stock-cap rule, the same
 * one `unitComponentCounts` answers for ordinary units).
 */
export interface RaceBuildComponentCounts {
  worker: number
  transport: number
  base: number
}

/**
 * The six base-game Faction identifiers, mirrored locally — same convention `Race` already
 * follows — rather than imported from `sc-console/core`, so this frozen, `sc-console`-free
 * contract stays importable by `hud/`.
 */
export type Faction = 'RAYNOR' | 'MENGSK' | 'KERRIGAN' | 'OVERMIND' | 'ALDARIS' | 'TASSADAR'

/**
 * One faction's Setup starting-force data — the `GAL-BG-140`/`GAL-BG-150`
 * roster/worker/transport grants the faction picker reads to render a card's "starting units /
 * workers / transports" line. See `Catalog.startingForces`'s own doc comment for the full
 * sourcing story and the `live/**` vs `hud/**` split.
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
 * field is printed catalog data read live, never typed out here; `hud/` reads this shape because
 * it may not reach `CatalogIndex` at all.
 */
export interface LeadershipCardInfo {
  faction: Faction
  stage: Stage
  index: number
  /**
   * This card's entry in `Catalog.cards` — a ui `CardId` in the Leadership-card namespace
   * (`projectCatalog.ts`'s `uiLeadershipCardId`), so the shared `<Card>` component renders the
   * REAL scanned card face (`CardDef.art`, resolved by id through
   * `leadershipCardArtManifest.ts`) with its ordinary preview → hover/long-press enlarge.
   */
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
  /** Whether committing this card needs a `LeadershipCardResolution` beyond "which card". */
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
 * One purchasable BUILDING option's catalog data — keyed in `Catalog.buildings` by its
 * `BuildingDefId` (the SAME wire id `PurchaseBuildingOrModule.upgrade.id`/`Upgrade.Building.id`
 * carries), so a Buildings-page tile built from a `legal-commands` offer can look up its printed
 * name / level / cost with no client-side derivation.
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
 * `moduleCatalogKey(race, type)` rather than a bare `type` string, since `type` alone collides
 * across races.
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
  /**
   * Every currently-known purchasable building's display data, keyed by `BuildingDefId`. LIVE
   * from the rulesEngine catalog (`projectCatalog.ts`); empty in mock mode.
   */
  buildings: Record<string, BuildingCatalogEntry>
  /** Every currently-known purchasable module's display data, keyed by `moduleCatalogKey(race,
   *  type)` — see `ModuleCatalogEntry`'s own doc comment. LIVE from the rulesEngine catalog; empty
   *  in mock mode (same reason as `buildings` above). */
  modules: Record<string, ModuleCatalogEntry>

  /** Combat cards drawn when defending, where custom rules changed the numbers. */
  defendingDraw?: { protoss: number; others: number }

  // ── the `<inPlay>/<total>` maximums the ──
  // Inventory overlay annotates every tile with. `undefined`/absent means "the running catalog
  // didn't carry it" (never a fabricated 0/default — see this file's own "never throw, never
  // guess" convention).

  /**
   * Per-unit-type maximum ("how many figures of this type exist in the box" — `UNIT-BG-050`,
   * wire `UnitDef.componentCount`), per unit type, per player, NOT race-pooled (e.g. Zergling 9,
   * Marine 6, most others 3).
   */
  unitComponentCounts?: Record<UnitDefId, number>
  /**
   * Per-module-type maximum (wire `ModuleDef.componentCount` — R&D 3, Air Support 1, Supply
   * Terran 4 / Protoss 3), keyed by `moduleCatalogKey(race, type)` — the SAME key space
   * `modules` uses, so a Modules-page tile can look up cost and cap with the same key. Empty in
   * mock mode, same reason as `modules`.
   */
  moduleComponentCounts?: Record<string, number>
  /**
   * Each race's COMBINED module-space cap across all types (`MOD-BG-010`; wire top-level
   * `Catalog.moduleSpaceLimit` — Protoss 5, Terran 5, Zerg 3), the maximum the
   * `<inPlay>/<total>` "Modules" race headline compares Σ `LocalPlayerState.moduleCounts`
   * against.
   */
  moduleSpaceLimit?: Partial<Record<Race, number>>
  /** Worker/transport/base maximums (wire `WorkerDef`/`TransportDef`/`BaseDef.componentCount` — 15
   *  / 7 / 6, identical across races but read live) — see `RaceBuildComponentCounts`'s own doc
   *  comment for why this is a sibling of `raceBuildCosts` rather than folded into it. */
  raceBuildComponentCounts?: Record<Race, RaceBuildComponentCounts>
  /**
   * `techName` (the bare printed design name a `PurchaseTechnology` carries — the ONLY identity
   * an offered technology gives the client) → the `CardId` of that design's lowest-id copy, so
   * the Technology page can render a real `<Card>` instead of a guessed `<img>`.
   *
   * **Display only — a technology's COST is never read through this map.**
   */
  technologyCardIds?: Record<string, CardId>
  /**
   * The local player's own FACTION's full printed technology roster — the source for the
   * Inventory Technology page's "Available" area (every design the faction prints, whether or
   * not this player currently owns a copy).
   */
  factionTechnologyCardIds?: Partial<Record<string, CardId[]>>
  /**
   * Per-faction Setup starting-force data, for ALL SIX factions — the faction picker renders
   * every card before anyone has chosen a faction, and `hud/` may not import `sc-console/core`
   * to read the wire `CatalogIndex` itself for this.
   */
  startingForces?: Record<Faction, FactionStartingForces>
  /**
   * Every printed Brood War Leadership card, per faction, all three stages in catalog order —
   * `LeadershipCardInfo` for the shape.
   */
  leadershipCards?: Record<Faction, LeadershipCardInfo[]>
  /**
   * Each faction's Leadership card BACK art per stage
   * (`/assets/cards/leadership/<leader>/back-<n>.jpg`, `leadershipCardArtManifest.ts`) — what an
   * opponent's committed-but-unrevealed Stage I card is drawn as during `SET-BW-075` (the server
   * redacts everyone else's choice, so a face-down card is the honest rendering).
   */
  leadershipCardBacks?: Record<Faction, Partial<Record<Stage, string>>>
}

// player-view subset (per-player redacted snapshot, GET /api/view) --- Hookup Phase 3 grew this
// union with 'SETUP' and 'GAME_OVER' so the live projection can report the real bottom-most flow
// frame truthfully. The mock fixtures stay on 'EXECUTION'.
export type Phase = 'SETUP' | 'PLANNING' | 'EXECUTION' | 'REGROUPING' | 'GAME_OVER'

/**
 * UI-local mirror of `sc-console/core`'s `SetupStep` (`enums.ts`) — same "own copy so hud/** and
 * live/** never need `sc-console/core` for a bare enum comparison" convention `Phase` above and
 * `ResourceDepletionState`/`ResourceType` below already use.
 */
export type SetupStep =
  | 'DETERMINE_FIRST_PLAYER'
  | 'CHOOSE_FACTIONS'
  | 'ASSEMBLE_EVENT_DECK'
  // Brood War only (engine BW3.4, `SET-BW-075`): the simultaneous secret Stage I Leadership
  // choice, which sits between assembling the Event deck and drawing planets because two Stage I
  // cards (Emperor Arcturus I, Forward Planning) change how planets are drawn and placed. A base
  // game never reaches it.
  | 'CHOOSE_STAGE_I_LEADERSHIP_CARDS'
  | 'DRAW_PLANETS'
  | 'PLACE_PLANETS_ROUND_1'
  | 'PLACE_PLANETS_ROUND_2'
  | 'PLACE_PLANETS_ROUND_3' // only in a Larger Galaxy
  | 'PLACE_Z_AXIS_ROUTES'
  | 'PLACE_STARTING_FORCES'
  | 'SPLIT_DECKS'
  | 'DRAW_STARTING_HANDS'
  | 'CHOOSE_SCENARIO_EVENT_CARDS' // only in Desperate Alliance

export type Race = 'terran' | 'protoss' | 'zerg'

/**
 * One resource type's two headline numbers on a player card (`hud/left/PlayerCard.tsx` — the
 * mineral/gas chip and its small top-right "+N" corner badge).
 */
export interface PlayerResourceStat {
  /** How much of this resource the player can still harvest this round: Σ over his resource cards
   *  (real per-area cards AND permanent resources) of `max(0, capacity − workersPlaced)`. Floored
   *  PER CARD, never in aggregate, so an over-capacity (force-mined) card can't quietly eat another
   *  card's headroom. */
  available: number
  /**
   * How much MORE he could theoretically harvest by force mining (`RES-BG-070`/`090`/`100`): Σ
   * over his REAL per-area cards of 2 for an undepleted card, 1 for a partially depleted one, 0
   * for a fully depleted one (two force mines take a card from full to removed). Permanent
   * resources can never be force mined (`RES-BG-060`) and contribute 0.
   */
  depletionExtra: number
}

/** The printed scenario a game plays: who is in it and what each side is after. */
export interface ScenarioSummary {
  name: string
  /** The factions of this game. */
  factions: Faction[]
  sides: { factions: Faction[]; goal: string }[]
  /** The game ends after this many rounds. */
  rounds?: number
}

/** Desperate Alliance's choice at the end of Setup: some of the offered Event cards for the game. */
export interface ScenarioEventCardChoice {
  /** What to choose from; empty once chosen. */
  offered: CardId[]
  picks: number
  /** The cards this player has taken already. */
  taken: CardId[]
}

/** One optional rule or game mode this game is played with, for the menu. */
export interface SpecialRule {
  title: string
  text: string
}

export interface PlayerSummary {
  id: PlayerId
  name: string
  leader: string // 'Arcturus Mengsk'
  race: Race
  colorIndex: number
  conquestPoints: number
  /** Galactic Conquest and Survival have no conquest points, so their cards show none. */
  playsForPoints?: boolean
  /** Team Play: who wins with this player and what they have together. */
  team?: { mate: string; withViewer: boolean; points: number; goal: number }
  isActive: boolean // the game waits for them (red marker); can be true for several players
  /** Holds the first player token (wire `Flow.firstPlayer`). */
  isFirstPlayer?: boolean
  /** Why this player is out of the game, if they are. */
  out?: 'forfeited' | 'eliminated'
  // prototype shape, real schema owned by rulesEngine/server.
  heroArt: string // '/assets/heroes/arcturusmengsk.png' — real faction/hero logo
  /**
   * THIS player's own face-up `InPlayArea` event cards, as ui `CardId`s — the per-player sibling
   * of `LocalPlayerState.eventCardsInPlay`, which only ever carries the VIEWER's own.
   *
   * DISPLAY ONLY — like `eventCardsInHand`, this says what art to draw and never what is legal;
   * `eventCardAcceptsInPlayCard` (`live/eventCardTargeting.ts`) is the only legality answer.
   */
  eventCardsInPlay?: CardId[]

  // ── player cards (`hud/left/PlayerCard.tsx`) ──
  // Everything below is what the redesigned player card shows for EVERY player — the viewer's
  // own (bottom-left) and each opponent's (left rail) alike.
  //
  // All OPTIONAL, for the same reason every additive field in this file is: pre-existing
  // hand-built `PlayerSummary` literals (tests, older fixtures) must keep compiling unedited.

  /**
   * Orders this player still has to place in the CURRENT Planning Phase — the number of times
   * his id appears in the open `PlanningFrame.pending` placement schedule
   * (`RoundQuery.fullPlacementSchedule`, one entry per remaining placement, `PLAN-BG-010`'s four
   * per player per round). `0` outside the Planning Phase, and `0` for a player who has placed
   * all of his.
   */
  ordersRemaining?: number
  /** Workers in this player's Worker Pool, free to be assigned (wire `Player.workerPool.available`
   *  — the same number `LocalPlayerState.workers.available` carries for the viewer). */
  workersAvailable?: number
  /** Workers in this player's Unavailable Workers area — e.g. built this round, not yet retrieved
   *  (wire `Player.workerPool.unavailable`; `REGR-BG-100` returns them at Regrouping). Workers
   *  placed on resources are NOT in here, see `workersAtWork`. */
  workersUnavailable?: number
  /** Workers this player has placed on resource cards and permanent resources this round (the sum
   *  of wire `Player.workerPool.working`). With the two above, all the workers they own. */
  workersAtWork?: number
  /** Per-type spendable/force-minable resource headline — see `PlayerResourceStat`. */
  resources?: { crystal: PlayerResourceStat; gas: PlayerResourceStat }
  /** Combat cards in this player's hand, as a COUNT — never their identities. Wire
   *  `PlayerView.handSizes` for an opponent; that sidecar deliberately omits the VIEWER (his own
   *  `Player.hand` is un-redacted), so the projection falls back to `hand.length` for him. See
   *  `projectView.ts`'s comment at the lookup for the engine citation. */
  combatCardsInHand?: number
  /** Cards left in this player's Combat draw pile (wire `PlayerView.combatCardDrawPileSizes`). */
  drawPileSize?: number
  /** This player's discarded Combat cards, in no particular order (a set on the wire). They lie
   *  face up (`BTL-BG-230`), so everyone may look at them. */
  discardPile?: CardId[]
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
  /**
   * This player's real per-track building level (wire `Player.buildingLevels`; a track absent
   * from the map means level 0 — see `BuildingLevels`).
   */
  buildingLevels?: BuildingLevels

  // ── In-play card panels (`hud/inplay/PlayerInPlayPanel.tsx`) ──
  // The per-player in-play panel beside each player card shows everything a player has face up
  // in their play area, sectioned by kind.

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
 * It is deliberately NOT open-ended: every value needs a `CENTROIDS` entry and a `World*.obj`
 * that draws it, so widening this type is a real piece of work, not a typing convenience.
 */
export type AreaCount = 2 | 3 | 4 | 5 | 6

export interface OrderSlot {
  id: string
  ownerId: PlayerId
  kind?: 'mobilize' | 'build' | 'research' | 'star' | 'unknown'
  /** A revealed special order, whose token has a golden icon. */
  special?: boolean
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
  unitDefId?: UnitDefId
  /** Brood War hero (wire `Unit.heroFrom` set). A hero is never grouped with ordinary units of
   *  the same type, and renders standing on its owner's hero token (ui-browser#101). */
  hero?: boolean
  /** Brood War Mind Control (`KEY-BW-260`, wire `Unit.mindControlledBy`): the player who currently
   *  controls these units, when that is not their owner. Mind-controlled units are never grouped with
   *  their owner's ordinary units, and each is drawn with the controller's mind-control marker beside
   *  it (`UnitGroupTokens.tsx`). Absent for every ordinary unit. */
  mindControlledBy?: PlayerId
  /** The scenario item these units carry: a group of one, since every item is in the game once. */
  item?: ScenarioItem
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
  /**
   * This area's resource depletion, straight off the wire `Planet.depletion[index]`. A GLOBAL
   * BOARD FACT — not redacted, not owner-scoped, unlike
   * `LocalPlayerState.resourceCards[].depletionState` which carries the same value for the
   * viewer's OWN cards only.
   */
  depletion?: ResourceDepletionState
}

/** One base marker on a planet [sc-boardgame/ui-browser#32]. */
export interface PlanetBase {
  /**
   * This base's own ui id (`live/projection/baseUiId.ts`'s `uiBaseId`) — what a click or drag
   * names so a specific base can be addressed on a planet that holds more than one, and the key
   * `ProjectionIndex.baseIdByUiBase` resolves back to a wire `BaseId`.
   */
  id: string
  ownerId: PlayerId
  areaIndex?: number
}

/**
 * One board installation on a planet (Brood War, engine BW4 / `INST-BW-040`) —
 * [sc-boardgame/ui-browser#100]. Projected from the wire `GameState.installations` (`{ id:
 * {owner, type, index}, planet, areaIndex }`, sc-console `core/model/view.ts`) by
 * `projectView.ts`, and drawn by `scene/map/tokens/InstallationMarker.tsx` in its own area, the
 * way a `PlanetBase` is.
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

export type ScenarioItem = 'URAJ_CRYSTAL' | 'KHALIS_CRYSTAL' | 'PSI_EMITTER'

/** A scenario item lying in an area; one that is carried is on its unit's {@link UnitGroup}. */
export interface PlanetScenarioItem {
  id: string
  item: ScenarioItem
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
 * One row of the viewer's own faction's starting-unit roster, in the catalog's own order —
 * computed live-side (`live/liveReact.ts`'s `useStartingForcesRoster`) via `sc-console/core`'s
 * `startingForcesRows`, never re-derived here: `hud/` may not import `sc-console/core` at all
 * (`importBoundary.test.ts`), so this small ui-local row shape is what crosses that boundary,
 * exactly the way `PlanetInHand` below crosses it for a drawn planet.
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
  /** A scenario's hero, who stands on his token. */
  hero?: boolean
}

/**
 * One planet drawn (`GAL-BG-070`) and not yet placed — `LocalPlayerState.planetsInHand`'s entry
 * shape.
 */
export interface PlanetInHand {
  /**
   * The wire `PlanetId` string, unmapped — `commandBridge.ts`'s `matchPlacePlanet` needs this
   * verbatim to name the planet in a `PlacePlanet` command.
   */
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
   * base, and `projectView.ts` filled it with `state.bases.find(b => b.value.planet ===
   * engineId)` — the FIRST base the wire happened to list for that planet.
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
  scenarioItems?: PlanetScenarioItem[]
  // Deprecated by iteration 2: the yellow 'N' half-circle this drove is re-cast as the z-axis
  // route marker.
  conquestMarker?: number
  // prototype shape, real schema owned by rulesEngine/server — from the planet
  // manifest (see fixtures/planetManifest.ts); drives area subdivision + snappoints.
  areaCount: AreaCount
  areas: PlanetArea[] // length === areaCount
  /**
   * Overrides the `World*.obj` that `directions` would otherwise select. Set ONLY for a tile
   * whose model cannot be derived from its printed connectors — Moria is ULRD like Torus,
   * Helios, Hydrax and Paladino Belt, but needs `World with moon.obj` for its fifth area.
   */
  modelUrl?: string
  /** Where the areas lie, on a tile that custom rules drew. Absent on a printed one. */
  layout?: PlanetLayout
  /** @deprecated Directions that are dangling (no connected neighbor). */
  zAxisStubs?: Direction[]
  /**
   * One entry per REAL z-axis route connector on this planet — distinct from the deprecated,
   * merely-dangling `zAxisStubs` above. `direction` is this connector's printed direction;
   * `colorName` is the color shared by BOTH ends of that same z-axis route (one-pair-one-color —
   * see `src/live/projection/zAxisColors.ts`'s assignment rule).
   */
  zAxisRouteMarkers?: { direction: Direction; colorName: string; end?: 'major' | 'minor' }[]
}

// prototype shape, real schema owned by rulesEngine/server.
export type ResourceType = 'crystal' | 'gas'

// (sc-boardgame/ui-browser#9) The raw per-card depletion state read off the wire
// (`planet.depletion[areaIndex]`), mirrored here as its OWN UI-local type — same convention as
// `ResourceType` above being its own enum rather than importing the wire one — so this file
// never needs `sc-console/core`.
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

export interface ResourceCardState {
  id: string // stable, e.g. 'res-bhekarro-1'
  planetId: PlanetId // which planet this resource belongs to
  areaIndex: number // which area on that planet it corresponds to
  type: ResourceType // crystal | gas — drives grouping + which default header it sits under
  value: number // the number printed on the card's resource field
  art: string // '/assets/resources/bhekarro-1.jpg' (full card)
  // Coarse "is this in ANY depleted state at all" flag — drives which art variant renders (the
  // `_depleted` jpg vs the normal one).
  depleted?: boolean
  // (sc-boardgame/ui-browser#9) The raw depletion state this flag was collapsed from.
  depletionState?: ResourceDepletionState
  // NEW (iteration 3) — how many workers sit on THIS specific card (for the modal detail).
  // Server-provided; 0 when none. The modal's optimistic DnD adjusts it locally (TODO:
  // reconcile with server events).
  workersPlaced: number
  // NEW — true for the two synthetic cards ('default-crystal' / 'default-gas') that back the
  // always-present crystal/gas HEADER shown once above each column, as opposed to a real
  // per-planet resource field. Backing these with an ordinary ResourceCardState entry (rather
  // than a bespoke type) lets `gameStore.placeWorkerOnResource` work on them completely
  // unchanged.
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
  /** How many times the printed number of figures, and of workers and transports, he has: two in
   *  some scenarios, else absent. */
  pieceSets?: { figures: number; others: number }
  buildableUnits: UnitDefId[]
  moduleSlots: { id: string; filled: boolean }[]
  resourceCards: ResourceCardState[]
  hand: CardId[] // face-up to the local player (combat-card art)
  /** This viewer's own `InPlayArea(me)` face-up event cards ONLY. */
  eventCardsInPlay: CardId[]
  /**
   * The ownerless common play area (`EventCardLocation.InCommonPlayArea`) — today only The End
   * Draws Near lands here. Public to everyone; no redaction question, unlike almost everything
   * else in this interface.
   */
  eventCardsInCommonPlay?: CardId[]
  /**
   * The local player's own `Revealed` event cards — "in my hand, playable at Regrouping Step 8."
   * DISPLAY ONLY: this field says what art is on the tray, never whether a card may be played.
   */
  eventCardsInHand?: CardId[]
  /**
   * The single card at `DrawnForImmediateExecution(me)` — Accelerated Progress's
   * drawn-but-unresolved card (rulesEngine cf028d6). At most one; absent when none.
   */
  pendingEventCardResolution?: CardId
  // NEW — CardIds of purchased technologies with a permanent play-area effect, currently sitting
  // on the table. Straight off the wire `Player.playAreaTechnologies`, mapped through verbatim
  // by `projectView.ts`'s `projectLocalPlayer`, right beside `eventCardsInPlay` above.
  playAreaTechnologies: CardId[]
  /**
   * The local player's own REAL technology deck — CardIds still available to purchase — straight
   * off the wire `Player.technologyDeck`, mapped verbatim by `projectView.ts`'s
   * `projectLocalPlayer`, right beside `playAreaTechnologies` above.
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
  // NEW (live-defect fix) — the player's own REAL per-track building level, straight off the
  // wire `Player.buildingLevels`. A track absent from this map means level 0 (not built at all
  // yet) — the engine only ever seeds `FIRST: 1` at `ChooseFaction` (the free starting
  // building); SECOND/THIRD stay absent until purchased.
  buildingLevels: BuildingLevels
  // NEW — the player's own REAL per-type module counts, off the wire `Player.moduleCounts`
  // verbatim, keyed by the bare module-type string (the SAME key space
  // `ModuleCatalogEntry.type`/`moduleCatalogKey` use — 'SUPPLY' / 'RESEARCH_AND_DEVELOPMENT' /
  // 'AIR_SUPPORT').
  moduleCounts?: Record<string, number>
  // NEW — unit types the player can currently build via a TECHNOLOGY unlock rather than a
  // building level.
  technologyUnlockedUnits?: UnitDefId[]
  // NEW — the player's own REAL in-play count of each unit type currently on the board, counted
  // directly off the wire `state.units` list and keyed by the SAME raw, race-prefixed
  // `UnitDefId` space `Catalog.unitComponentCounts` and `BuildableUnitDef.unitDefId` use (e.g.
  // 'terran_marine') — deliberately NOT the stripped model-registry id
  // `PlanetState.unitGroups[].unitDefId` carries.
  unitCounts?: Record<UnitDefId, number>
  // NEW — the player's own REAL in-play worker/transport/base counts, the counterpart to
  // `Catalog.raceBuildComponentCounts`'s maximums.
  raceBuildCounts?: RaceBuildComponentCounts
  /** How many bases he may have, where the rules leave him fewer than the printed number: Survival. */
  baseLimit?: number
  /**
   * Planets this viewer has drawn (`GAL-BG-070`) and not yet placed, in engine order. The map
   * projection deliberately EXCLUDES these from `PlanetState` (`projectView.ts`'s planets loop,
   * `inPlayerHand != null` ⇒ `continue`) — the Setup staging area is the only thing that renders
   * them, via THIS field.
   */
  planetsInHand?: PlanetInHand[]
}

// prototype shape, real schema owned by rulesEngine/server — iteration 3: a draggable
// placeholder marker currently sitting on a route snappoint. `routeId` matches the route
// snappoint's own id (`RouteSnap.id` / that route's DropTarget id, i.e.
// `route-<planetA>-<planetB>`, see scene/map/routes.ts) it currently occupies.
export interface RouteMarkerState {
  id: string
  routeId: string
  /**
   * Optional: the owning player's `PlayerSummary.heroArt` (e.g. `/assets/heroes/jimraynor.png`),
   * carried through so the renderer can pick the right per-leader `transport.jpg` art for the
   * real coin token (`RouteMarkerToken`) — resolve the leader slug at render time via
   * `leaderSlugFromHeroArt` (`src/state/factions.ts`), which already degrades a
   * missing/unrecognized value to `DEFAULT_LEADER_SLUG`.
   */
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
  /** The printed scenario being played, if any. */
  scenario?: ScenarioSummary | null
  /** The optional rules and game modes in play; absent or empty in an ordinary game. */
  specialRules?: SpecialRule[]
}

// The prototype never actually sends a real command; these exist so `EngineClient`'s signatures
// match the future transport shape.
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
