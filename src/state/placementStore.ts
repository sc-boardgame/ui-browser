/**
 * placementStore — the parking-space → map unit-placement gesture's state (Iteration 4, Stream D,
 * docs .../iteration4/04 §2).
 *
 * Lives in `state/` (not `hud/` or `live/`) deliberately: BOTH `scene/**` (to render the in-flight
 * model and the provisional pending unit) and `hud/**` (to drive the drag out of the parking
 * modal) must read it, and there is no established `hud ↔ scene` import edge. `state/**` is
 * importable from everywhere. Precedent: `uiStore`'s own three-independent `DropTarget` mirror,
 * which exists for exactly this reason.
 *
 * TWO kinds of value live here, and the split is the whole point:
 *  - DISCRETE state (`drag`, `pending`) goes through zustand — mount/unmount-frequency changes
 *    that React and the scene subscribe to.
 *  - The CONTINUOUS ground position is a module-level ref (`setPlacementGround`/
 *    `getPlacementGround`) OUTSIDE zustand, written on every `pointermove` and read in `useFrame`.
 *    The repo's hard rule is no `setState` (React or zustand) in `useFrame` or per-pointermove
 *    (hookup guide §1.8); this mirrors `useDragToken`'s `groundRef` and `useDomDrag`'s imperative
 *    `style.transform` writes.
 *
 * LIFECYCLE HONESTY (doc 04 §6): a `PendingUnit` is removed the moment its `BuildUnit` submit
 * RESOLVES, not when the re-seeded view is observed to contain the new unit. This repo does no
 * client-side event folding (hookup guide §2.4) — the ~1-RTT re-seed lands right after and renders
 * the real unit from `gameStore`, so there may be a one-frame gap where neither is on the board.
 * That is the honest, architecture-consistent behaviour. Do NOT close it with a `gameStore.seed` /
 * `viewSeq` subscription that guesses which new `UnitGroup` corresponds to our command — that
 * would be a second update path of exactly the kind §2.4 forbids.
 *
 * [Iteration 5, Stream 8 part C — doc 09 §5] `PlacementDrag` gained `'building' | 'module' |
 * 'base'` — the Buildings/Modules/Base pages' own parking→map (or parking→anywhere-outside, for
 * building/module) placement gestures, alongside the pre-existing `'unit'`/`'worker'`/
 * `'transport'`. Each captures its printed cost at drag-START (`buildCost.ts`'s `buildingCost`/
 * `moduleCost`, resolved once by `placementDrag.ts`'s `useStagingItemPress` from the
 * `Catalog.buildings`/`Catalog.modules` maps already threaded down) — the SAME "capture once at
 * start, don't re-derive at release" convention `worker`/`transport`'s own `cost` field already
 * uses, for the same reason (see this union's pre-existing header note on `worker`/`transport`).
 *
 * [Iteration 11, M6b — doc `.../iteration11/03-resolution-kinds/09-purchaseBuildingOrModule.md`]
 * `'building'`/`'module'` each gained a `funding?: 'order' | 'eventCard'` field, the exact fork
 * `'technology'` already carries (below) — Base Construction/Brilliant Engineering park the
 * identical cart item but submit a `PlayEventCard` + `PurchaseBuildingOrModuleChoice` instead of a
 * plain `PurchaseBuildingOrModule`. Decided at drag-start by a `legal` presence check
 * (`live/cardFundedPurchase.ts`'s `cardFundedBuildingOrModuleOnOffer`), never a rule.
 *
 * [Iteration 11, M7 — docs `.../iteration11/03-resolution-kinds/01-gainUnits.md`] `PlacementDrag`
 * gained `'grantedUnit'`, the FIRST member that is not a build-cart item at all: an Event card's
 * unit gift (Scouting Party / Air Support / Reinforcements / Flagship / Invasion Preparation),
 * staged by `hud/event/EventCardStaging.tsx` and dragged onto a planet area. It is modelled on the
 * `'technology'` variant — the closest existing member, because that one too resolves to a
 * `PlayEventCard` selected from `legal` at drag-start — but drops BOTH of that variant's
 * cart-shaped fields; see the variant's own doc comment for why.
 */
import { create } from 'zustand'
import type { Race, ResourceCost } from '../engine/types'

/** Local mirror of `hud/build/moduleMarkerIcons.ts`'s `ModuleType` (itself a local mirror of the
 *  wire `sc-console/core` type) — kept in sync manually. `state/**` stays free of a `hud/**`
 *  import (this file must be readable from `scene/**` too, and there is no established `hud <->
 *  scene` edge — see this module's own header), the same reason that file gives for not importing
 *  the wire type directly. */
export type ModuleType =
  'SUPPLY' | 'AIR_SUPPORT' | 'RESEARCH_AND_DEVELOPMENT' | 'DEFENSIVE' | 'ASSIST' | 'OFFENSIVE'

/** The `PlacementDrag` union's discriminants. The first seven mirror
 *  `hud/build/buildComposition.ts`'s `PlacedItemKind` — kept in sync manually, the same convention
 *  `state/uiStore.ts`'s `DragKind` mirror already uses, since `state/**` stays free of a `hud/**`
 *  import (this file must be readable from `scene/**` too, and there is no established
 *  `hud ↔ scene` edge — see this module's own header).
 *
 *  `'grantedUnit'` (Iteration 11, M7) deliberately has NO `PlacedItemKind` counterpart and must
 *  never gain one: an Event card's unit gift is not a cart purchase, it is a `legal`-derived READ
 *  (see the variant's own doc comment). This list is therefore a SUPERSET of `PlacedItemKind`, not
 *  a mirror of it — stated here so a future reader doesn't "restore" the correspondence by adding
 *  a cart kind that has no cart. */
export type PlacementDragKind =
  | 'unit'
  | 'worker'
  | 'transport'
  | 'building'
  | 'module'
  | 'base'
  | 'technology'
  | 'grantedUnit'
  | 'heldUnits'
  | 'installation'
  | 'hero'
  | 'conquestPointToken'
  | 'defendOrder'

/**
 * The parking-cart item currently in flight over the map. A discriminated union on `kind`
 * (Iteration 4 follow-up, doc 04 §8 — worker/transport placement, previously out of scope):
 *  - `'unit'` targets a planet area (`live/buildDrop.ts`'s `resolveBuildPlacementTarget`); its cost
 *    is looked up at RELEASE time from the full flattened catalog (`placementDrag.ts`'s
 *    `costOfUnit`) since `unitDefId` is a globally-unique wire id and needs no race lookup.
 *  - `'worker'`/`'transport'` have no such globally-unique id to key a cost lookup on — a race's
 *    flat build costs are keyed `Record<Race, RaceBuildCosts>`. Rather than re-derive "which race
 *    is the local player" a second time inside `placementDrag.ts` (the exact
 *    `RACE_BY_SLUG`/`leaderSlugFromHeroArt` dance `BuildOverlay.tsx` already does once), `cost` is
 *    captured HERE, at drag-START, from the `raceCosts` prop already threaded down to
 *    `StagingCanvas` — one derivation, reused.
 */
export type PlacementDrag =
  | {
      kind: 'unit'
      /** The `buildStore` cart item in flight (`PlacedItem.id`). */
      placedItemId: string
      unitDefId: string
      label: string
      /** Where it sat in the staging (normalized 0..1) — the in-flight snap-back
       *  affordance's copy; the actual restore goes through `buildStore.restoreItem(item)` with
       *  the captured `PlacedItem`, not this field. */
      origin: { x: number; y: number }
    }
  | {
      kind: 'worker'
      placedItemId: string
      label: string
      origin: { x: number; y: number }
      /** The printed cost for this race's worker build — see the union's own header for why this
       *  is captured here rather than re-derived at release time. */
      cost: ResourceCost
    }
  | {
      kind: 'transport'
      placedItemId: string
      label: string
      origin: { x: number; y: number }
      /** The printed cost for this race's transport build — see the union's own header for why
       *  this is captured here rather than re-derived at release time. */
      cost: ResourceCost
    }
  | {
      kind: 'building'
      placedItemId: string
      /** The `BuildingDefId` (`PurchaseBuildingOrModule.upgrade.id` when the upgrade is a
       *  Building) — the same wire id `matchPurchaseBuildingOrModule` structurally filters on. */
      buildingDefId: string
      label: string
      origin: { x: number; y: number }
      /** Captured at drag-start from `Catalog.buildings` — see this union's own header.
       *
       *  [Iteration 11, M6b] For `funding: 'eventCard'` this is instead the price the SERVER is
       *  offering for a card-funded purchase of this exact upgrade (`live/cardFundedPurchase.ts`'s
       *  `offeredCardFundedBuildingOrModulePrice`) — which may legitimately be below the printed
       *  cost, or genuinely zero (Brilliant Engineering). Same "capture once at start" convention
       *  as `'technology'`'s own `cost` field, for the same reason. */
      cost: ResourceCost
      /** [Iteration 11, M6b, doc `.../iteration11/03-resolution-kinds/09-purchaseBuildingOrModule.md`]
       *  WHICH command this release submits — `'technology'`'s own `funding` fork, one command
       *  over. `'order'` (default, and the value whenever absent) is `PurchaseBuildingOrModule`,
       *  byte-identical to every drag before this field existed; `'eventCard'` is a `PlayEventCard`
       *  carrying a `PurchaseBuildingOrModuleChoice`, funded by Base Construction/Brilliant
       *  Engineering. Decided at drag-START by a presence check over `legal`
       *  (`cardFundedBuildingOrModuleOnOffer`), read back at release to pick the submit. */
      funding?: 'order' | 'eventCard'
    }
  | {
      kind: 'module'
      placedItemId: string
      /** The composite `ModuleDefId` (`PurchaseBuildingOrModule.upgrade.id` when the upgrade is a
       *  Module) — never stringified (see `buildComposition.ts`'s header on this same point). */
      moduleDefId: { race: Race; type: ModuleType }
      label: string
      origin: { x: number; y: number }
      /** Captured at drag-start from `Catalog.modules`. [Iteration 11, M6b] Same card-funded
       *  override as `'building'`'s own `cost` field, above — see that field's doc comment. */
      cost: ResourceCost
      /** [Iteration 11, M6b] `'building'`'s own `funding` fork, verbatim. */
      funding?: 'order' | 'eventCard'
    }
  | {
      kind: 'base'
      placedItemId: string
      label: string
      origin: { x: number; y: number }
      /** Captured at drag-start from `Catalog.raceBuildCosts[race].base` — same field the Units
       *  page's `worker`/`transport` costs already come from, no new lookup needed. */
      cost: ResourceCost
    }
  | {
      kind: 'technology'
      placedItemId: string
      /** The `techName` the offering `PurchaseTechnology` carried — the same string
       *  `matchPurchaseTechnology` structurally filters on, never re-derived (doc 10 §5.1). */
      technologyId: string
      label: string
      origin: { x: number; y: number }
      /** [Iteration 6, doc 10 §5] Captured at drag-start from the CURRENTLY OFFERED command's own
       *  payment (`live/technologyCost.ts`'s `offeredTechnologyCost`) — NOT from a catalog lookup by
       *  name, which would be wrong rather than merely indirect (two shipped `Cloaking Field`
       *  designs disagree on price). Same "capture once at start" convention as every cost above.
       *
       *  [Iteration 6, Stream I-b] For `funding: 'eventCard'` this is the price the SERVER is
       *  offering (which may legitimately be one resource below the printed cost — the discount is
       *  implicit and pre-filled), not a printed cost. Captured at drag-start for the same reason,
       *  with a sharper one on top: re-deriving it at release time would redefine the price
       *  mid-gesture. See `live/cardFundedPurchase.ts`. */
      cost: ResourceCost
      /**
       * [Iteration 6, Stream I-b, doc 11 §5] WHICH command this release submits — the two
       * technology purchases are different commands that park the identical cart item:
       *  - `'order'` (default, and the value whenever this field is absent) — the Research order's
       *    own `PurchaseTechnology`, M13's path, byte-identical to before this field existed.
       *  - `'eventCard'` — a `PlayEventCard` carrying a `PurchaseTechnologyChoice`, funded by
       *    Technological Advance/Breakthrough.
       * Decided at drag-START by a presence check over `legal`
       * (`cardFundedPurchase.cardFundedTechnologyOnOffer`) — "did the server offer this", never a
       * phase, frame or rule test — and read back at release to pick the submit.
       */
      funding?: 'order' | 'eventCard'
    }
  | {
      /**
       * [Iteration 11, M7 — doc `03-resolution-kinds/01-gainUnits.md`] One printed OR-branch of an
       * Event card's unit gift, in flight from `hud/event/EventCardStaging.tsx` toward a planet
       * area. Modelled on `'technology'` above (the closest existing member: it too resolves to a
       * `PlayEventCard` selected from `legal` at drag-start), minus BOTH of that variant's
       * cart-shaped fields:
       *  - **no `cost`** — a grant is not paid for. `GainUnitsChoice` carries no `payment` at all
       *    (`EventCardResolution.java:28` is `(optionIndex, planet, areaIndex)`), so there is
       *    nothing to capture at drag-start and nothing to compose at release.
       *  - **no `placedItemId`** — there is no `buildStore` cart entry behind this tile. The tile is
       *    a `legal`-derived READ, so a rejected submit has nothing to restore; it simply keeps
       *    rendering, because `legal` still offers it. See `releaseGrantedUnitPlacement`.
       */
      kind: 'grantedUnit'
      /** The UI `CardId` (`uiEventCardId(wireEventCardId)`, i.e. `EVENT_CARD_ID_OFFSET + id`) whose
       *  resolution this drag will submit — the same id the tray's selection is keyed on. Carried
       *  as a plain `number` so `state/**` needs no `engine/types` brand import beyond the ones it
       *  already has. */
      cardId: number
      /** Which printed `UnitGiftOption` branch — the opaque integer `GainUnitsChoice.optionIndex`
       *  carries VERBATIM. Never interpreted as a unit type (`06-open-questions.md` Q2): the units
       *  below come from the card definition, keyed by this same index, never guessed from it. */
      optionIndex: number
      /** The branch's printed label, as `sc-console/core`'s own `resolutionModelsFor` computed it
       *  (`"2× Marine + 1× Siege Tank"`) — captured at drag-start with everything else. */
      label: string
      /** The WIRE unit ids this branch grants, in printed order, resolved once at drag-start from
       *  the card definition (`EventCardDefJson.effects[].options[].units[]` — the same field
       *  `core`'s `unitGiftLabel` reads). Drives the in-flight ghost
       *  (`scene/map/BuildPlacementLayer.tsx`) and nothing else; EMPTY when the definition is
       *  unreachable, in which case no ghost renders rather than a guessed one. */
      unitDefIds: readonly string[]
      origin: { x: number; y: number }
    }
  | {
      /**
       * The units held on one of the viewer's own Leadership cards (Covert Operations, Conclave
       * Fleet), in flight from the in-play panel (`hud/inplay/HeldUnitsTile.tsx`) toward a planet
       * area. `'grantedUnit'`-shaped: no cart entry and no cost — the tile is a read of the wire
       * view, so a rejected drop has nothing to restore. The engine only ever moves a card's whole
       * stack, so the drag names the card, never individual units.
       */
      kind: 'heldUnits'
      /** The card, as `leadershipCardKey` spells the wire `LeadershipCardId`. */
      cardKey: string
      label: string
      /** Wire unit types on the card, for the in-flight ghost (the first one is drawn). */
      unitDefIds: readonly string[]
      origin: { x: number; y: number }
    }
  | {
      /**
       * [sc-boardgame/ui-browser#100] The Brood War installation token the viewer owes the board
       * (Cerebrate Doggath at Regrouping; The Overmind / Warp Gate at Setup), in flight from
       * `hud/installation/InstallationStaging.tsx` toward a planet area — `PlaceInstallation`.
       * `'heldUnits'`-shaped: no cart entry, no cost, and the tile is a `legal`-derived read, so a
       * miss or a rejection has nothing to restore. The engine owes at most one installation at a
       * time, so nothing but the type (for the ghost's art) needs carrying.
       */
      kind: 'installation'
      /** The wire `InstallationDefId` — picks the ghost's token art. */
      installation: string
      label: string
      origin: { x: number; y: number }
    }
  | {
      /**
       * The hero the server is waiting for the viewer to place (a revealed Stage II hero card,
       * `PlaceHero`) or respawn (Torrasque, `RespawnHero`), in flight from `hud/hero/HeroStaging.tsx`
       * toward a planet area. `'heldUnits'`-shaped: a `legal`-derived read, nothing to restore.
       */
      kind: 'hero'
      label: string
      /** The hero's figure (raw wire unit id) for the in-flight ghost; absent when unknown. */
      unitDefId: string | undefined
      origin: { x: number; y: number }
    }
  | {
      /**
       * A Tactical Mastery special conquest-point token the viewer still owes, in flight from
       * `hud/staging/OwedTokenStaging.tsx` toward a planet area — `PlaceConquestPointToken`.
       * `'installation'`-shaped: the tokens are interchangeable and owner-neutral, so the drag names
       * nothing (one shared art for the ghost).
       */
      kind: 'conquestPointToken'
      label: string
      origin: { x: number; y: number }
    }
  | {
      /**
       * The Brood War Defend order (BW6): the viewer's Defend coin in flight from
       * `hud/staging/DefendOrderStaging.tsx` toward one of his areas (`UseDefendOrder`).
       * `'conquestPointToken'`-shaped; `artUrl` is the coin's leader-specific face for the ghost.
       */
      kind: 'defendOrder'
      label: string
      artUrl: string
      origin: { x: number; y: number }
    }

/** One provisionally-placed unit: dropped on a legal area, its `BuildUnit` submitted, outcome not
 *  yet known. Rendered visibly provisional by `scene/map/tokens/PendingUnitTokens.tsx`. */
export interface PendingUnit {
  /** `pending-<n>` — a module counter, deterministic within a session, no RNG (the same discipline
   *  as `buildComposition.nextPlacedItemId`). */
  id: string
  unitDefId: string
  uiPlanetId: string
  areaIndex: number
  /** The raw WORLD `{x, z}` ground hit the player released at. Converted to the planet's local
   *  frame at RENDER time by `PendingUnitTokens`, which is mounted inside `Planet.tsx` and
   *  therefore already holds that planet's `world` offset and `rotationY` — this keeps `live/**`
   *  and `hud/**` out of scene-space math entirely (doc 04 §5.3, "decided"). */
  world: { x: number; z: number }
}

export interface PlacementStore {
  drag: PlacementDrag | null
  pending: PendingUnit[]
  startDrag: (d: PlacementDrag) => void
  endDrag: () => void
  /** Returns the generated id, so the caller can remove exactly this entry after its await. */
  addPending: (p: Omit<PendingUnit, 'id'>) => string
  removePending: (id: string) => void
  /** Drop every pending entry — the build overlay's unmount safety net (doc 04 §6). */
  clearPending: () => void
}

let pendingCounter = 0

/** Next unique pending-unit id. Module counter, no RNG — see `PendingUnit.id`. Exported for the
 *  store only; nothing else should mint one. */
function nextPendingId(): string {
  pendingCounter += 1
  return `pending-${pendingCounter}`
}

export const usePlacementStore = create<PlacementStore>((set) => ({
  drag: null,
  pending: [],

  startDrag: (d) => set({ drag: d }),
  endDrag: () => set({ drag: null }),

  addPending: (p) => {
    const id = nextPendingId()
    set((s) => ({ pending: [...s.pending, { id, ...p }] }))
    return id
  },
  removePending: (id) => set((s) => ({ pending: s.pending.filter((e) => e.id !== id) })),
  clearPending: () => set({ pending: [] }),
}))

// ── the continuous value: a module ref, NEVER store/React state ─────────────────────────────

let ground: { x: number; z: number } | null = null

/** Written on every `pointermove` during a placement drag (and cleared on release). Read in
 *  `useFrame` by `scene/map/BuildPlacementLayer.tsx`. See the module header for why this is not
 *  zustand state. */
export function setPlacementGround(p: { x: number; z: number } | null): void {
  ground = p
}

/** The live ground position of the in-flight placement, or `null` when the pointer is off-map (or
 *  no drag is running). */
export function getPlacementGround(): { x: number; z: number } | null {
  return ground
}
