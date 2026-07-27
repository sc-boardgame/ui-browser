/**
 * Right-anchored building modal content (rendered inside a reusable `<Modal>` by `BuildOverlay`).
 *
 * **Mock mode** (unchanged from before Iteration 5): a single page — the two flat purchases
 * (worker/transport) up top, then Units with a three-way TRACK selector below. Selecting a track
 * and dragging a tile mutates only the local `buildStore`, never the game state or the server — a
 * client-only prototype.
 *
 * **Live mode (Iteration 5, Stream 8 part B — doc 09 §1/§2)**: the SAME modal now walks the Build
 * order's three sub-steps, one page at a time, driven by `useOverlayPage()` (`Frame.BuildFrame.step`,
 * never a local counter — see `BuildOverlay.tsx`'s header):
 *   - `UNITS` (or no page derived yet — see below) → the content above, unchanged.
 *   - `UPGRADES` → `BuildingsModulesPage`, a placeholder seam for doc 09 §3 (owned by a different
 *     stream: the Buildings/Modules tile content + drag-out-to-purchase gesture).
 *   - `BASE` → `BasePage`, a placeholder seam for doc 09 §4 (owned by a different stream: the Base
 *     tile + drag-to-area placement).
 * A `Next step` button sits at the bottom of every page (§2): it submits whatever `PassBuildStep`
 * `legal-commands` currently offers, VERBATIM, via `submitPassBuildStep` — never constructed here.
 * Disabled (not hidden) when none is offered (`useCanPassBuildStep`). Clicking it does NOT advance
 * this component's own state — the page moves only once the next re-seed lands and
 * `useOverlayPage()` recomputes; a rejection surfaces through the usual `LiveToasts` path with the
 * page unchanged.
 *
 * **Mock mode gate (doc 09 §8)**: the Next-step button and the page router both key off `live`
 * (`useIsLiveMode()`, checked HERE at the component entry, not inferred from `page` being non-null)
 * — mock mode has no `BuildFrame`/`legal` list at all, so it renders exactly what it always has,
 * with no button.
 *
 * **Iteration 6, Stream H1 (doc `.../iteration6/10-technology-purchase.md` §2)**: `useBuildPage()`
 * was renamed to `useOverlayPage()` and its return type widened to `OverlayPage`, which can now
 * also be `'TECHNOLOGY'` (derived from a Research order's own step, never from a `BuildFrame`).
 *
 * **Iteration 6, Stream H2 (doc 10 §3/§5/§7)**: that placeholder seam is now filled — a
 * `'TECHNOLOGY'` page renders `TechnologyPage`, and THREE things about it differ from the three
 * Build pages, each for an engine reason rather than a style one:
 *   - the modal's title reads **Research**, because this page belongs to a Research order;
 *   - the Next-step button submits **`PassResearchStep`**, not `PassBuildStep` (doc 10 §7), and is
 *     labelled *"Skip and finish"* — passing at `TECHNOLOGY` ENDS the order exactly as buying does,
 *     so "Next step" would be actively misleading here;
 *   - the tile list comes from `legal` (`useTechnologiesOnOffer`) and its prices come from each
 *     offer's OWN payment, never from a `techName → cost` catalog lookup (doc 10 §5 — a name does
 *     not determine a price). **There is no discount affordance on this page** and no arithmetic
 *     anywhere subtracts from a technology's cost: `PurchaseTechnology` carries no
 *     `useSpecialDiscount` field at all (doc 10 §5.0).
 * Every Build-page branch below is untouched by this addition — no Build order can ever derive
 * `'TECHNOLOGY'`, and mock mode derives no page at all.
 *
 * **Iteration 6, Stream I-a (doc `.../iteration6/11-strategy-payment.md` §2–§4)**: `OverlayPage`
 * widened again, to `'STRATEGY'` — the Industrial Strategy card's payment, driven by a
 * `RegroupingFrame` rather than any order. Unlike the other three pages it buys nothing, so it
 * renders no tile GRID at all: a single non-draggable cost readout plus **Pay** / **Decline**
 * (`StrategyPage`, below). It also has no Next-step button (Regrouping has no `PassBuildStep`/
 * `PassResearchStep` equivalent to submit) — the page router and the Next-step button's own render
 * guard both special-case `'STRATEGY'` for this reason. `BuildOverlay.tsx` additionally does not
 * mount the staging modal at all for this page (there is nothing to stage — doc 11 §3 is
 * explicit that building a drag-to-staging gesture here "would be ceremony, not consistency"), so
 * this file's own `build-modal__special-order-hint` block staying silent here (`specialOrderInfo`
 * is `null` on a `RegroupingFrame`, per `buildSpecialOrderInfo`'s own contract) needed no new code.
 *
 * **Iteration 6, Stream I-b (doc 11 §5)**: the card-funded technology purchase — Technological
 * Advance / Breakthrough — reuses `TechnologyPage`'s whole shape but is a DIFFERENT command
 * (`PlayEventCard` + `PurchaseTechnologyChoice`). It is the one page here that is **not** selected
 * by `OverlayPage`, and that is deliberate rather than an omission:
 *
 *   - `overlayPageForFrame` is a pure function of the wire VIEW. The Regrouping step that offers
 *     this (`PLAY_EVENT_CARDS`) is open for every player every round whether or not anyone holds a
 *     card that grants a technology, and the frame carries no roster naming who does — so the view
 *     alone genuinely cannot say whether this page has anything on it. The only honest answer is
 *     the one the rest of this file already uses for every tile list: **ask `legal`**. So this page
 *     shows exactly when the server is offering the purchase, via
 *     `useCardFundedTechnologiesOnOffer()`, and it never competes with a derived page (it renders
 *     only where `page === null`, i.e. in place of the default Units page).
 *   - **The consequence, recorded rather than hidden** (`10-known-limitations.md`): the overlay
 *     does NOT auto-open for this page — `BuildOverlay.tsx`'s auto-open keys on an `OverlayPage`
 *     transition, and widening that to a `legal` read is a change to a shared, contended derivation
 *     this milestone chose not to make. The player opens the overlay themselves; nothing else about
 *     the flow differs.
 *
 * There is **no discount affordance here either**, for a stronger reason than on the plain page:
 * the discount is real on this command but it is entirely the server's, already expressed in the
 * offered resolution's own payment. This page shows that payment as the price and pays exactly it.
 * Nothing in this file, or anywhere downstream of it, subtracts a resource from a cost.
 *
 * **Iteration 6, Stream J3 (doc `.../iteration6/12-inventory-overlay.md` §3, milestone M20)**: the
 * right-hand panel is now the **Inventory**, and its first page was restructured — see `UnitsPage`
 * below for the full account. Three things about that are worth knowing at this level:
 *   - the **track tabs are gone** (`TrackTab`, `buildStore.selectedTrackIndex`, `selectTrack`, all
 *     removed), replaced by the full per-race roster as one vertical list of per-building sections
 *     with a locked/unlocked state per unit. This REVERSES an Iteration-5 decision on purpose —
 *     recorded in `13-build-modal.md` §13.21 so a later reader doesn't restore it;
 *   - **`UnitsPage`'s roster is the CATALOG, not `legal`**, which is the second deliberate
 *     Iteration-5 reversal (doc 12 §1.1). Every OTHER page in this file is unchanged and still
 *     sources its tiles from `legal` — page 2's catalog rostering is M22's, not this milestone's;
 *   - **this file's component and CSS-class names are still `BuildingModal` / `build-modal__*`.**
 *     M19 (§13.20) deliberately left them for whichever milestone restructured the CONTENT, and
 *     this one deliberately declines too: a wholesale rename touching every `build-*` class in
 *     `BuildOverlay.css` plus three sibling pages would bury the one thing this diff is about. The
 *     name is a follow-up, and the panel's exported placement constant already reads
 *     `INVENTORY_PLACEMENT`.
 *
 * **Iteration 6, Stream J5 (doc `.../iteration6/12-inventory-overlay.md` §4, milestone M22)**: page
 * 2 (`BuildingsModulesPage`) gets the SAME catalog-not-`legal` reversal `UnitsPage` got from M20 —
 * see that function's own doc comment for the full account. `useBuildingsOnOffer`/
 * `useModulesOnOffer` (`live/liveReact.ts`) are no longer read here; the submit boundary they used
 * to gate was never theirs to begin with (`placementDrag.ts` already resolves straight against
 * `liveStore.legal`), so nothing about submission changes. This milestone also closes the `[M21
 * seam]` `UnitRosterGroup` was left with — see that function's own doc comment.
 *
 * **Iteration 6, Stream J6 (doc `.../iteration6/12-inventory-overlay.md` §7, milestone M23)**: the
 * Inventory's third page — Technology, `TechnologyInventoryPage` below. Reuses `TechnologyTile`
 * and the shared Staging/payment/submit machinery H2 already built (no new cart kind, no new
 * matcher); what this stream adds is the roster (`hud/build/technologyInventory.ts`, sourced from
 * the now-un-redacted `LocalPlayerState.technologyDeck` — doc 13 §2), `CardId`-exact pricing, and
 * an HONEST degraded state for the deck being empty on today's wire (`server/.engine-ref` still
 * predates the merged un-redaction PR). Deliberately a SEPARATE surface from the existing,
 * unchanged `TechnologyPage` (see that component's own doc comment above) and reached through an
 * interim manual toggle rather than doc 12 §6's real page-arrows navigator, which is sibling
 * milestone J5's job — see the `browseTechnologyInventory` state below for the full account.
 */
import { useEffect, useState } from 'react'
import type { Race, RaceBuildCosts, ResourceCost } from '../../engine/types'
import type { BuildingTrack } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { FACTION_BY_SLUG } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import {
  useIsLiveMode,
  useOverlayPage,
  useBuildSpecialOrderInfo,
  useCardFundedTechnologiesOnOffer,
  useCanDeclineStrategyChoice,
  useCanPassBuildStep,
  useCanPassResearchStep,
  useIndustrialStrategyPayment,
  useTechnologiesOnOffer,
} from '../../live/liveReact'
import {
  submitDeclineStrategyChoice,
  submitPassBuildStep,
  submitPassResearchStep,
  submitUseIndustrialStrategyPayment,
} from '../../live/liveGestures'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { baseMarkerArt, baseMarkerFrontArt } from '../../scene/map/tokens/baseMarkerAssets'
import {
  buildingMarkerFrontArt,
  factionWorkerIconArt,
  moduleMarkerArt,
  moduleMarkerFrontArt,
  transportIconArt,
} from './buildAssets'
import { buildingMarkerFile, buildingMarkerFileForLevel } from './buildTrackIcons'
import { moduleBaseFrontCropRect } from './moduleBaseFrontCrop'
import { MODULE_DISPLAY_NAME, moduleMarkerFile } from './moduleMarkerIcons'
import type { ModuleType } from './moduleMarkerIcons'
import { ImageTile } from './ImageTile'
import { ModelTile } from './ModelTile'
import { TechnologyTile } from './TechnologyTile'
import {
  buildUnitRoster,
  inventoryUnitDraggability,
  TECHNOLOGY_UNLOCK_GROUP,
} from './buildAvailability'
import type { RosteredUnitGroup } from './buildAvailability'
// [Iteration 6, Stream J5, doc 12 §4] Page 2's own catalog-not-`legal` roster — the sibling of
// `buildAvailability`'s page-1 roster, kept in its own module per that file's own convention (one
// concern per file: `buildAvailability` for unit availability, `buildCost` for pricing, this for
// page-2 rostering).
import { buildBuildingRoster, buildModuleRoster, inventoryBuildingDraggability } from './buildingsModulesRoster'
// [Iteration 6, Stream J4, doc 12 §5] The shared `<inPlay>/<total>` + icon-based cost readout —
// see `InventoryReadout.tsx`'s header for why `CostReadout` here is a DIFFERENT component from
// this file's own `LegacyCostReadout`.
import { CostReadout, InPlayCount } from './InventoryReadout'
import { moduleInPlayTotal, raceBuildInPlayTotal, unitInPlayTotal } from './inPlayCount'
import type { InPlayTotal } from './inPlayCount'
// [Iteration 6, Stream J6, doc 12 §7] Page 3 — Technology: the roster/pricing/degraded-mode pure
// logic. See `TechnologyInventoryPage`'s own doc comment, below, for how this differs from the
// engine-driven `TechnologyPage` above.
import { buildTechnologyInventoryRoster, technologyRosterDraggability } from './technologyInventory'

/** One labelled roster section on the Units page — a building track (heading: that track's own
 *  building's printed name) or the technology group (`buildAvailability.TECHNOLOGY_UNLOCK_GROUP`).
 *
 *  The heading carries the same PROCESSED front-face-only building icon (`buildingMarkerFrontArt`
 *  — see `scripts/buildArtCrop.mjs`) the removed `TrackTab` used, for exactly the reason that
 *  component's own header gave: the raw two-sided scan renders as a doubled trapezoid. It is
 *  decorative here — the printed heading text names the track, which the art alone doesn't — and is
 *  simply omitted (no placeholder box) for the technology group, which has no building to depict.
 *
 *  **The M21 seam, closed (Iteration 6, Stream J5, doc 12 §4/§5.2).** Every unit tile is now wrapped
 *  in a `.build-purchase-tile` div carrying the shared `<inPlay>/<total>` + cost readout — the count
 *  above the tile, the cost below — exactly as `PurchaseTile` already composes
 *  `<ImageTile> + <CostReadout>` on page 2. `unit.unitDefId` keys `unitInPlayTotal`'s
 *  `Catalog.unitComponentCounts` lookup and its `LocalPlayerState.unitCounts` filter; `unit.cost`
 *  (the catalog's own printed cost) renders via `<CostReadout>` ONLY when present — a
 *  technology-unlocked unit has no `BuildableUnitDef` anywhere to carry one, so its `cost` arrives
 *  `undefined` and this renders nothing rather than a false `0/0` (§1's honesty rule, restated in
 *  `RosteredUnit.cost`'s own doc comment). */
function UnitRosterGroup({
  group,
  race,
  color,
  leaderSlug,
}: {
  group: RosteredUnitGroup
  race: Race
  color: string
  leaderSlug: LeaderSlug
}) {
  const catalog = useGameStore((s) => s.catalog)
  const localPlayer = useGameStore((s) => s.localPlayer)
  const file = group.key === TECHNOLOGY_UNLOCK_GROUP ? '' : buildingMarkerFile(group.heading)
  return (
    <section className="build-modal__roster-group">
      <h4 className="build-modal__roster-heading">
        {file && (
          <img
            className="build-modal__roster-icon"
            src={buildingMarkerFrontArt(leaderSlug, file)}
            alt=""
            draggable={false}
          />
        )}
        <span className="build-modal__roster-name">{group.heading}</span>
      </h4>
      <div className="build-modal__unit-grid">
        {group.units.map((unit) => (
          <div className="build-purchase-tile" key={unit.unitDefId}>
            <InPlayCount count={unitInPlayTotal(catalog, localPlayer, unit.unitDefId)} />
            <ModelTile
              kind="unit"
              unitDefId={unit.unitDefId}
              label={unit.name}
              race={race}
              color={color}
              leaderSlug={leaderSlug}
              // The ONLY thing that withholds the drag affordance (doc 12 §1.1.1/§3.3) — a
              // structural lock, never `legal`. `inventoryUnitDraggability` is a pure predicate
              // that cannot see `legal` at all; see its own doc comment.
              locked={!inventoryUnitDraggability({ unlocked: unit.unlocked }).draggable}
              hint={unit.requires}
            />
            {unit.cost && <CostReadout cost={unit.cost} />}
          </div>
        ))}
        {group.units.length === 0 && <p className="build-modal__empty">This building unlocks no units.</p>}
      </div>
    </section>
  )
}

/**
 * Page 1 — Units (Iteration 6, Stream J3 — doc `.../iteration6/12-inventory-overlay.md` §3,
 * milestone M20). The two flat purchases (worker/transport) up top, then the FULL per-race unit
 * roster below, as one vertical list of labelled per-building sections. Rendered in mock mode
 * ALWAYS, and in live mode whenever the derived page is `UNITS` (or no page has been derived yet —
 * see `BuildingModal`'s own body for why that's the safe default rather than a special state).
 *
 * **The track-tab selector is gone, and that is a deliberate reversal, not a regression.** Doc 12
 * §1's governing principle: the Inventory is a browsable CATALOGUE of everything the player could
 * ever buy, annotated with what they have and what they may act on — three tabs showing one track
 * at a time is the opposite shape. `TrackTab`, `buildStore.selectedTrackIndex` and
 * `buildStore.selectTrack` are removed outright rather than left dormant; there is no hidden page
 * state left to resurrect. See `13-build-modal.md` §13.21.
 *
 * **The roster is the CATALOG, and the affordance is the roster's own `unlocked` flag — neither is
 * `legal`** (doc 12 §1.1/§1.1.1). This component does not read `legal` at all, and nothing in it
 * decides whether a command may be sent: dragging a tile into Staging mutates only the client-local
 * `buildStore` and sends nothing, so a player mid-Planning may stage three Marines purely to read
 * their total cost. The submit boundary is unchanged — dragging back OUT of Staging resolves against
 * `legal` in `placementDrag.ts`, and a no-candidate release still produces `liveGestures.ts`'s
 * established honest toast.
 *
 * `tracks` is now the STATIC per-race catalog roster (`Catalog.buildTracks[race]`, unfiltered) —
 * `BuildOverlay` stopped pre-filtering it for this component when this milestone landed, because a
 * filtered roster cannot render a locked tile. The per-player facts that classify it
 * (`buildingLevels`, `technologyUnlockedUnits`) are read here from the game store, the same way
 * `BuildingsModulesPage` reads its own catalog maps, so the component's prop signature is unchanged.
 */
function UnitsPage({
  race,
  color,
  leaderSlug,
  tracks,
}: {
  race: Race
  color: string
  leaderSlug: LeaderSlug
  tracks: BuildingTrack[]
}) {
  // Real server-provided per-player facts, both projected verbatim — never inferred here. See
  // `buildUnitRoster`'s header for why BOTH are needed and what breaks with only the first.
  const buildingLevels = useGameStore((s) => s.localPlayer.buildingLevels)
  const technologyUnlockedUnits = useGameStore((s) => s.localPlayer.technologyUnlockedUnits)
  const unitNames = useGameStore((s) => s.catalog.units)

  const roster = buildUnitRoster(tracks, buildingLevels, technologyUnlockedUnits, unitNames)

  return (
    <>
      {/* TOP: worker + transport flat purchases — processed marker icons, not 3D models. */}
      <div className="build-modal__flat">
        <ImageTile kind="worker" label="Worker" color={color} src={factionWorkerIconArt(leaderSlug)} />
        <ImageTile kind="transport" label="Transport" color={color} src={transportIconArt(leaderSlug)} />
      </div>

      <div className="build-modal__divider" />

      {/* BODY: every unit of the race, grouped by its unlocking building. */}
      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">Units</h3>
        <div className="build-modal__roster">
          {roster.map((group) => (
            <UnitRosterGroup key={group.key} group={group} race={race} color={color} leaderSlug={leaderSlug} />
          ))}
          {roster.length === 0 && <p className="build-modal__empty">No unit roster for this race.</p>}
        </div>
      </div>
    </>
  )
}

/**
 * A small `◆N ▲N` cost readout — the same symbol vocabulary `StagingModal.tsx`'s per-item hover
 * chip already uses. **Deliberately NOT unified with `InventoryReadout.tsx`'s icon-based
 * `CostReadout`** (Iteration 6, Stream J4, doc 12 §5.1's "one implementation" ask): the two
 * consumers left below (`TechnologyPage`/`CardFundedTechnologyPage`) have PRE-EXISTING pinned
 * tests (`BuildingModal.technology.test.tsx`, `BuildingModal.cardFundedTechnology.test.tsx`) that
 * assert this exact glyph `textContent` (`'1◆ 0▲'`, etc.) via the `.build-purchase-tile__cost`
 * class, and this milestone's own bar forbids editing a pre-existing test. Kept, scoped to exactly
 * those two pages; `PurchaseTile` below (buildings/modules/base — a SEPARATE render path with no
 * such pin) uses the shared icon-based component instead. See `InventoryReadout.tsx`'s header for
 * the full story.
 */
function LegacyCostReadout({ cost }: { cost: { crystal: number; gas: number } }) {
  return (
    <span className="build-purchase-tile__cost">
      {cost.crystal}◆ {cost.gas}▲
    </span>
  )
}

/** One purchasable tile (building, module, or base): the flat `<ImageTile>` (doc 09 §11.1 — flat
 *  art in the modal, the real model lives in the parking canvas) plus its printed name/cost, and
 *  (Iteration 6, Stream J4, doc 12 §5.2) its `<inPlay>/<total>` — modules and base carry one;
 *  buildings don't, so callers simply omit `inPlay` there and `<InPlayCount>` renders nothing.
 *
 *  **Iteration 6, Stream J5 (doc 12 §4)**: `maxed`, additive and defaulting to `false` — every
 *  pre-J5 call site (module, base, and every unmaxed building) is unaffected. A maxed tile has no
 *  `cost` to show (the caller passes `undefined` — never a fabricated `0/0`) and is not a drag
 *  source (`ImageTile`'s own `locked`), showing `'Max Level'` where the cost would otherwise sit —
 *  the SAME `.build-model-tile__hint` slot page 1's locked units print their catalog hint through,
 *  reused rather than inventing a second "small text under a tile" convention. */
function PurchaseTile({
  label,
  cost,
  src,
  kind,
  buildingDefId,
  moduleDefId,
  color,
  inPlay,
  maxed = false,
}: {
  label: string
  cost?: ResourceCost
  src: string
  kind: 'building' | 'module' | 'base'
  buildingDefId?: string
  moduleDefId?: { race: Race; type: ModuleType }
  color: string
  inPlay?: InPlayTotal
  /** [J5, doc 12 §4] `kind: 'building'` only — no next level exists to buy. The page-2 equivalent
   *  of page 1's structural "locked", decided by `inventoryBuildingDraggability`, never `legal`. */
  maxed?: boolean
}) {
  return (
    <div className="build-purchase-tile">
      <InPlayCount count={inPlay} />
      <ImageTile
        kind={kind}
        label={label}
        color={color}
        src={src}
        buildingDefId={buildingDefId}
        moduleDefId={moduleDefId}
        locked={maxed}
        hint={maxed ? 'Max Level' : undefined}
      />
      {!maxed && cost && <CostReadout cost={cost} />}
    </div>
  )
}

/**
 * Page 2 — Buildings (top) and Modules (below) (Iteration 6, Stream J5 — doc
 * `.../iteration6/12-inventory-overlay.md` §4, milestone M22).
 *
 * **Reverses Iteration 5 doc 09 §3.1's rule on purpose, the SAME reversal `UnitsPage` (M20)
 * already performed for page 1.** The old rule — "the tile list is `legal`'s currently-offered
 * `PurchaseBuildingOrModule`s, NEVER the catalog" — meant a maxed building track, or a module type
 * with none currently purchasable, simply never appeared. The Inventory's whole point (doc 12 §1)
 * is a browsable catalogue of everything the race could ever build, so both rosters below are now
 * `buildingsModulesRoster.ts`'s pure catalog classifications (`buildBuildingRoster`/
 * `buildModuleRoster`), not `useBuildingsOnOffer`/`useModulesOnOffer`. Nothing here reads `legal`
 * at all — the submit boundary those two hooks used to gate was never actually theirs:
 * `placementDrag.ts`'s `matchPurchaseBuildingOrModule` already resolves straight against
 * `liveStore.legal` at drag-OUT time, independent of how the tile got onto the page.
 *
 * **Buildings** show the NEXT purchasable level's cost, or `'Max Level'` (via `PurchaseTile`'s
 * `maxed`) instead of a cost when there is none — the max level is whatever `Catalog.buildings`
 * actually carries for that building (2 for Robotics Bay/Queen's Nest/Spire, 3 for the rest), never
 * a hard-coded 3 (doc 12 §4). **Modules** show every module type the race's catalog carries, each
 * with its own `<inPlay>/<total>` (`moduleInPlayTotal`, unchanged since M21) and cost — Zerg's
 * absent Supply module needs no special case; it simply isn't in `Catalog.modules` for `zerg` at
 * all (`buildModuleRoster`'s own doc comment).
 */
function BuildingsModulesPage({
  race,
  color,
  leaderSlug,
  tracks,
}: {
  race: Race
  color: string
  leaderSlug: LeaderSlug
  tracks: BuildingTrack[]
}) {
  const buildingLevels = useGameStore((s) => s.localPlayer.buildingLevels)
  const buildingsCatalog = useGameStore((s) => s.catalog.buildings)
  const modulesCatalog = useGameStore((s) => s.catalog.modules)
  const catalog = useGameStore((s) => s.catalog)
  const localPlayer = useGameStore((s) => s.localPlayer)

  const buildingRoster = buildBuildingRoster(buildingsCatalog, tracks, buildingLevels, race)
  const moduleRoster = buildModuleRoster(modulesCatalog, race)

  return (
    <>
      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">Buildings</h3>
        <div className="build-modal__unit-grid">
          {buildingRoster.map((building) => {
            const file = buildingMarkerFileForLevel(building.printedName, building.level)
            // Processed FRONT-FACE crop (`buildingMarkerFrontArt`) — this is the flat 2D tile, the
            // same art family `TrackTab` already uses for the same reason (see that component's
            // own header on why the raw two-sided scan looks broken here).
            const src = file ? buildingMarkerFrontArt(leaderSlug, file) : ''
            return (
              <PurchaseTile
                key={building.printedName}
                kind="building"
                buildingDefId={building.buildingDefId}
                label={building.printedName}
                cost={building.cost}
                maxed={!inventoryBuildingDraggability({ maxed: building.maxed }).draggable}
                src={src}
                color={color}
              />
            )
          })}
          {buildingRoster.length === 0 && <p className="build-modal__empty">no buildings known for this race</p>}
        </div>
      </div>

      <div className="build-modal__divider" />

      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">Modules</h3>
        <div className="build-modal__unit-grid">
          {moduleRoster.map((offer) => {
            const key = `${offer.race}:${offer.type}`
            const file = moduleMarkerFile(offer.race, offer.type)
            // Processed FRONT-FACE crop (`moduleMarkerFrontArt`, hand-verified table in
            // `moduleBaseFrontCrop.ts`) — same reason `TrackTab`/the buildings grid above use
            // `buildingMarkerFrontArt`, not the raw scan. Degrades to the raw two-sided scan (never
            // a guessed crop) if this exact (leader, file) pair somehow isn't in that table — every
            // file this codebase currently ships module art for IS covered, so this fallback should
            // never actually fire; it exists for a hypothetical future file added without a fresh
            // measurement pass.
            const src = file
              ? moduleBaseFrontCropRect(leaderSlug, file)
                ? moduleMarkerFrontArt(leaderSlug, file)
                : moduleMarkerArt(leaderSlug, file)
              : ''
            return (
              <PurchaseTile
                key={key}
                kind="module"
                moduleDefId={offer}
                label={MODULE_DISPLAY_NAME[offer.type]}
                cost={offer.cost}
                src={src}
                color={color}
                inPlay={moduleInPlayTotal(catalog, localPlayer, offer.race, offer.type)}
              />
            )
          })}
          {moduleRoster.length === 0 && <p className="build-modal__empty">no modules known for this race</p>}
        </div>
      </div>
    </>
  )
}

/**
 * Page 3 — Base (doc 09 §4). Shown whenever the derived page is `BASE` (`BuildingModal`'s own
 * router, below) — one tile, `base.jpg` (`marker/modules/`), no `legal` gate of its own: like
 * every other parked kind, the drag is "always allow, but show it's illegal"
 * (`stagingDraggability.ts`'s established rule) and the engine is the sole legality authority at
 * submit time (`NoFriendlyUnitInArea`/`BaseAlreadyOnPlanet`/`BaseAlreadyBuiltThisOrder`/
 * `AreaOccupiedByEnemy`). The tile shows the processed FRONT-FACE crop (`baseMarkerFrontArt`,
 * `moduleBaseFrontCrop.ts`'s hand-verified table), same reason as the module tiles above —
 * degrading to the raw two-sided scan only if this leader's `base.jpg` somehow isn't in that
 * table (never true today: all six leaders are covered).
 */
function BasePage({
  race,
  color,
  leaderSlug,
  raceCosts,
}: {
  race: Race
  color: string
  leaderSlug: LeaderSlug
  raceCosts: RaceBuildCosts
}) {
  const src = moduleBaseFrontCropRect(leaderSlug, 'base.jpg')
    ? baseMarkerFrontArt(leaderSlug)
    : baseMarkerArt(leaderSlug)
  // [Iteration 6, Stream J4, doc 12 §5.2] Base's `<inPlay>/<total>` — the worker/transport/base
  // maximums live in `Catalog.raceBuildComponentCounts`, the in-play counterpart in
  // `LocalPlayerState.raceBuildCounts` (see `projectView.ts`'s derivation for exactly what each
  // counts).
  const catalog = useGameStore((s) => s.catalog)
  const localPlayer = useGameStore((s) => s.localPlayer)
  return (
    <div className="build-modal__units">
      <h3 className="build-modal__subtitle">Base</h3>
      <div className="build-modal__unit-grid">
        <PurchaseTile
          kind="base"
          label="Base"
          cost={raceCosts.base}
          src={src}
          color={color}
          inPlay={raceBuildInPlayTotal(catalog, localPlayer, race, 'base')}
        />
      </div>
    </div>
  )
}

/** A resource-cost readout matching the doc's exact wording (§3's "Recommended shape") —
 *  "N conquest point(s) — M mineral(s), K gas". Deliberately plain text, not a purchasable tile's
 *  cost-line glyphs/icons: those live inside a tile's cost line, and this isn't one (doc 11 §3 —
 *  "the right-hand modal has no tile list to render: nothing is being bought"). */
function strategyCostLine(cost: ResourceCost, conquestPoints: number): string {
  const cp = `${conquestPoints} conquest point${conquestPoints === 1 ? '' : 's'}`
  const mineral = `${cost.crystal} mineral${cost.crystal === 1 ? '' : 's'}`
  const gas = `${cost.gas} gas`
  return `${cp} — ${mineral}, ${gas}`
}

/**
 * The Strategy page (Iteration 6, Stream I-a, doc `.../iteration6/11-strategy-payment.md` §2–§4):
 * Industrial Strategy buys nothing and has no discount — a flat cost for one conquest point. Per
 * doc 11 §3, the right-hand modal has no tile list to render here; this is a single non-draggable
 * cost readout plus **Pay** / **Decline**. The actual payment is composed elsewhere — by staging
 * workers onto resource cards in the resource modal, which is already showing beside this one
 * (`BuildOverlay.tsx`'s existing auto-open effect opens it whenever the build overlay is open, for
 * ANY page, via `resourceModalPolicy.ts`'s `'staging'` mode — the SAME mechanism every other
 * Build-overlay payment already uses; nothing new was needed to make it appear here).
 *
 * `Pay` composes `buildStagingStore`'s currently staged workers into the exact printed payment
 * (`submitUseIndustrialStrategyPayment`, `live/liveGestures.ts`) and, on an accepted payment,
 * consumes exactly what was spent — leaving any surplus staged worker exactly where the player put
 * it, mirroring every other construction gesture's `SubmitOutcome.spent` handling
 * (`hud/build/placementDrag.ts`'s own `if (outcome.spent) consume(outcome.spent)` precedent).
 * `Decline` submits the server-offered `DeclineStrategyChoice` verbatim, no payment involved.
 *
 * Neither button is a drag — doc 11 §3 is explicit that inventing a drag-to-staging gesture here
 * "would be ceremony, not consistency" (there is no item to stage), so this page never touches
 * `buildStore`'s cart at all.
 */
function StrategyPage() {
  const payment = useIndustrialStrategyPayment()
  const canDecline = useCanDeclineStrategyChoice()
  const staged = useBuildStagingStore((s) => s.staged)

  if (!payment) {
    return (
      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">Strategy</h3>
        <p className="build-modal__empty">no Strategy choice owed right now</p>
      </div>
    )
  }

  const { cost, conquestPoints } = payment

  async function handlePay() {
    const outcome = await submitUseIndustrialStrategyPayment(staged, cost)
    if (outcome.kind === 'ok' && outcome.spent) useBuildStagingStore.getState().consume(outcome.spent)
  }

  return (
    <div className="build-modal__units">
      <h3 className="build-modal__subtitle">Strategy</h3>
      <p className="build-modal__strategy-tile">{strategyCostLine(cost, conquestPoints)}</p>
      <div className="build-modal__strategy-actions">
        <button type="button" className="build-modal__strategy-pay" onClick={() => void handlePay()}>
          Pay
        </button>
        <button
          type="button"
          className="build-modal__strategy-decline"
          disabled={!canDecline}
          onClick={() => submitDeclineStrategyChoice()}
        >
          Decline
        </button>
      </div>
    </div>
  )
}

/**
 * Page 4 — Technology (Iteration 6, doc 10 §3). Reached only from a Research order's own
 * `TECHNOLOGY` step (`overlayPageForFrame`), never from a Build order.
 *
 * **The tile list is `legal`, and nothing else.** `useTechnologiesOnOffer()` enumerates the
 * currently-offered `PurchaseTechnology`s; there is no catalog roster and no client-side filter
 * anywhere in this component. An already-purchased technology, or one whose prerequisites aren't
 * met, simply never appears — because the server never offered it. That is not merely the right
 * pattern here, it is the ONLY possible one: `Player.technologyDeck` is redacted to empty for every
 * viewer including its own owner, so no catalog-plus-view path to "what can I buy" exists at all
 * (doc 10 §3.1). `Catalog.technologyCardIds` is consulted by `TechnologyTile` for the card FACE of a
 * name `legal` already gave us — never to decide whether to show it.
 *
 * **Each price is its own offer's payment** (`TechnologyOffer.cost`, from `live/technologyCost.ts`)
 * — never a `techName → cost` catalog lookup, which would be *wrong* rather than merely indirect:
 * the shipped catalog carries two `Cloaking Field` designs at different costs. A cost the offered
 * payment couldn't be typed into (`undefined`) renders NO readout rather than a wrong one — a false
 * cost reads as fact.
 *
 * **No discount affordance, deliberately** (doc 10 §5.0): `PurchaseTechnology` has no
 * `useSpecialDiscount` field, and `ResearchDecider` prices it through the no-discount
 * `classifyPayment` overload, so `SPO-BG-060`'s special-order discount does not apply even on a
 * special Research order. The card-funded *discounted* purchase that does exist in the game is a
 * different command entirely (doc 11 §5), not this one.
 */
function TechnologyPage({ color }: { color: string }) {
  const offers = useTechnologiesOnOffer()
  return (
    <div className="build-modal__units">
      <h3 className="build-modal__subtitle">Technology</h3>
      <p className="build-modal__hint-line">
        Drag one into the staging, pay for it by staging workers on your resource cards, then
        drag it out. Buying one ends this Research order.
      </p>
      <div className="build-modal__unit-grid build-modal__unit-grid--cards">
        {offers.map((offer) => (
          <div className="build-purchase-tile" key={offer.techName}>
            <TechnologyTile techName={offer.techName} color={color} />
            {offer.cost && <LegacyCostReadout cost={offer.cost} />}
          </div>
        ))}
        {offers.length === 0 && <p className="build-modal__empty">no technologies available this order</p>}
      </div>
    </div>
  )
}

/**
 * The card-funded technology purchase (Iteration 6, Stream I-b, doc 11 §5) — Technological Advance
 * and its family. Visually `TechnologyPage`, deliberately: it is the same tiles, the same Staging
 * area, the same worker payment and the same drag-out-to-submit release. What differs is entirely
 * underneath — a `PlayEventCard` carrying a `PurchaseTechnologyChoice` goes to the wire instead of
 * a `PurchaseTechnology` — and the fork that picks it lives in `placementDrag.ts`, decided from
 * `legal` at drag-start. Nothing in this component knows which command it will end up submitting.
 *
 * **The tile list is `legal`, and nothing else**, exactly as on the plain page and for exactly the
 * same hard reason (the technology deck these names come from is redacted from every viewer,
 * including its owner). The price beside each tile is that offer's own resolution payment — see
 * `live/cardFundedPurchase.ts` for why it is called a price rather than a cost, and why claiming
 * the card's one-resource discount any more aggressively than the server already has would mean
 * computing a price client-side.
 *
 * No "Skip and finish" button: declining to play an Event card is `DeclineEventCards`, a plain
 * no-target command that belongs to the Commands area (doc 07), not a page button here.
 */
function CardFundedTechnologyPage({ color }: { color: string }) {
  const offers = useCardFundedTechnologiesOnOffer()
  return (
    <div className="build-modal__units">
      <h3 className="build-modal__subtitle">Technology</h3>
      <p className="build-modal__hint-line">
        An Event card is paying for this. Drag one into the staging, stage workers on your resource
        cards to cover the price shown, then drag it out.
      </p>
      <div className="build-modal__unit-grid build-modal__unit-grid--cards">
        {offers.map((offer) => (
          <div className="build-purchase-tile" key={offer.techName}>
            <TechnologyTile techName={offer.techName} color={color} />
            {offer.price && <LegacyCostReadout cost={offer.price} />}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Page 3 — Technology, the Inventory's browsable catalogue (Iteration 6, Stream J6 — doc
 * `.../iteration6/12-inventory-overlay.md` §7). **Deliberately a SEPARATE surface from
 * `TechnologyPage` above, not a replacement of it** — the two answer different questions and one
 * pinned test (`BuildingModal.technology.test.tsx`) fixes `TechnologyPage`'s exact roster/shape:
 *
 *  - `TechnologyPage` (existing, unchanged): "what can I buy RIGHT NOW" — `legal`'s offers only,
 *    priced from each offer's own payment, shown only during the viewer's own active Research
 *    order's `TECHNOLOGY` step.
 *  - `TechnologyInventoryPage` (this component): "what do I own, and what else exists for my
 *    faction" — the catalog roster doc 12 §1.1 asks the Inventory to show everywhere else, browsable
 *    at any time, per doc 12 §1.1's "roster from the catalog, affordance from `legal`" split. A
 *    technology already offered by `legal` also appears here (still in the deck, so `owned: false`,
 *    still draggable) — the two pages can be open one after another and never disagree about
 *    what's true, they just show different SLICES of it.
 *
 * ## The two areas (doc 12 §7.3)
 *
 * **In Deck** — `technologyDeck ∪ playAreaTechnologies`. A not-yet-bought entry is a real drag
 * source (`TechnologyTile`, unconditionally — doc 12 §1.1.1, the SAME "unlocked, always draggable"
 * rule pages 1/2 already follow: staging is for pre-calculation and is never gated on `legal`; only
 * the eventual drop-out-of-Staging submit is, unchanged). An already-bought entry is locked —
 * nothing left to buy, the technology equivalent of a maxed building's "Max Level".
 *
 * **Available** — this faction's printed roster minus everything owned. Always locked (there is no
 * command that lets a player acquire a technology outside their own dealt deck) — informational,
 * not a purchase surface.
 *
 * ## Pricing — CardId, not name (doc 13 §2)
 *
 * Every tile's cost is `Catalog.cards[cardId].cost` (`technologyCatalogCost`, folded into
 * `buildTechnologyInventoryRoster`) — an EXACT lookup, because a `CardId` names one physical
 * design, unlike `TechnologyPage`'s `techName`-keyed offer payment. `TechnologyTile`'s `cardId`
 * prop (Stream J6's own addition to that component) is passed explicitly here so the tile renders
 * the SPECIFIC owned copy's face, not `Catalog.technologyCardIds`' lowest-id-per-name stand-in —
 * see that prop's own doc comment for why conflating the two would silently show the wrong design
 * whenever a name has more than one (the `Cloaking Field` trap doc 13 §2 is entirely about).
 *
 * ## The degraded path
 *
 * `roster.degraded` (`hud/build/technologyInventory.ts`) is `true` on every connection today —
 * `Player.technologyDeck` is still redacted to empty because `server/.engine-ref` predates the
 * merged un-redaction PR (see that module's header for the exact commits). This renders an honest
 * notice instead of a guessed roster: `playAreaTechnologies` (never redacted) still shows in "In
 * Deck", but nothing beyond it is claimed, and "Available" is replaced by a note rather than the
 * wildly-wrong "almost my whole faction roster" list computing it against an empty deck would
 * produce. The notice disappears on its own once the roster stops being degraded — no further
 * change to this component is needed for that day.
 */
function TechnologyInventoryPage({ color, leaderSlug }: { color: string; leaderSlug: LeaderSlug }) {
  const catalog = useGameStore((s) => s.catalog)
  const technologyDeck = useGameStore((s) => s.localPlayer.technologyDeck)
  const playAreaTechnologies = useGameStore((s) => s.localPlayer.playAreaTechnologies)
  const faction = FACTION_BY_SLUG[leaderSlug]
  const roster = buildTechnologyInventoryRoster(catalog, faction, technologyDeck, playAreaTechnologies)

  return (
    <>
      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">In Deck</h3>
        {roster.degraded && (
          <p className="build-modal__hint-line build-modal__technology-degraded">
            Your technology deck isn&apos;t visible on this connection yet, so it can&apos;t be
            listed here. Technologies you&apos;ve already researched (below) are unaffected — that
            part of the game state has never been hidden.
          </p>
        )}
        <div className="build-modal__unit-grid build-modal__unit-grid--cards">
          {roster.owned.map((entry) => (
            <div className="build-purchase-tile" key={entry.cardId}>
              <TechnologyTile
                techName={entry.techName}
                cardId={entry.cardId}
                color={color}
                locked={!technologyRosterDraggability(entry).draggable}
                hint={entry.owned ? 'Already in your play area' : undefined}
              />
              {entry.cost && <CostReadout cost={entry.cost} />}
            </div>
          ))}
          {roster.owned.length === 0 && (
            <p className="build-modal__empty">
              {roster.degraded ? 'nothing purchased yet' : 'no technologies in your deck or play area'}
            </p>
          )}
        </div>
      </div>

      <div className="build-modal__divider" />

      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">Available</h3>
        {roster.degraded ? (
          <p className="build-modal__empty">not shown while your technology deck is hidden — see above</p>
        ) : (
          <div className="build-modal__unit-grid build-modal__unit-grid--cards">
            {roster.available.map((entry) => (
              <div className="build-purchase-tile" key={entry.cardId}>
                <TechnologyTile
                  techName={entry.techName}
                  cardId={entry.cardId}
                  color={color}
                  locked
                  hint="Not in your technology deck"
                />
                {entry.cost && <CostReadout cost={entry.cost} />}
              </div>
            ))}
            {roster.available.length === 0 && (
              <p className="build-modal__empty">nothing else in your faction&apos;s technology roster</p>
            )}
          </div>
        )}
      </div>
    </>
  )
}

export function BuildingModal({
  race,
  color,
  leaderSlug,
  tracks,
  raceCosts,
}: {
  race: Race
  color: string
  leaderSlug: LeaderSlug
  tracks: BuildingTrack[]
  raceCosts: RaceBuildCosts
}) {
  const live = useIsLiveMode()
  const page = useOverlayPage()
  const canPassBuild = useCanPassBuildStep()
  const canPassResearch = useCanPassResearchStep()
  const specialOrderInfo = useBuildSpecialOrderInfo()

  // Mock mode, and live mode with no page derived yet (never opened a BuildFrame, or one just
  // closed and the overlay hasn't re-rendered as closed yet) both render page 1 — composing the
  // cart is a client-only action unaffected by legality either way (doc 09 §1's derivation only
  // decides which of the THREE real Build steps is showing; it never invents a fourth "no order"
  // page). A derived `'TECHNOLOGY'` page (Iteration 6, doc 10 §2/§3) routes to `TechnologyPage`
  // below, and a `'STRATEGY'` page to `StrategyPage` — see this file's header.
  const effectivePage = live && page !== null ? page : 'UNITS'
  // [Iteration 6, Stream I-a] The Strategy page isn't a Build/Research step at all — it has no
  // Next-step button (Regrouping has no PassBuildStep/PassResearchStep equivalent) and its own
  // title, so it's special-cased here rather than falling through the generic Build chrome below.
  const isStrategy = effectivePage === 'STRATEGY'
  const technologyPage = effectivePage === 'TECHNOLOGY'
  // [Iteration 6, Stream I-b] The one page not selected by `OverlayPage` — see this file's header.
  // It takes the place of the default Units page (`page === null`) exactly while the server is
  // offering a card-funded purchase, so it can never displace a real derived page, and with no such
  // offer every branch below is byte-identical to before this addition.
  const cardFundedOffers = useCardFundedTechnologiesOnOffer()
  const cardFundedPage = live && page === null && cardFundedOffers.length > 0

  // [Iteration 6, Stream J6, doc 12 §7/§1.2] The Inventory Technology page has no engine step of
  // its own to derive from — it is browsable at any time, per doc 12 §6's "the Inventory is
  // browsable with no order open". Doc 12's own answer to this is a free-browsing 3-page
  // navigator (§6), which is the sibling milestone J5's job (still unbuilt in this tree); this is
  // the interim, deliberately minimal manual toggle described in `BuildOverlay.css`'s own comment
  // on `.build-modal__inventory-nav`. "Seed then let the user deviate" (doc 12 §1.2) still applies
  // in miniature: whenever the ENGINE-derived page actually changes (a fresh order opened, or the
  // active one advanced/closed), the toggle resets so a real order's own page is never left hidden
  // behind a stale manual browse — the same policy `useScreenAutoSelect` already uses elsewhere.
  const [browseTechnologyInventory, setBrowseTechnologyInventory] = useState(false)
  useEffect(() => {
    setBrowseTechnologyInventory(false)
  }, [page])
  // Never available on top of a page that already owns this exact modal slot for a REAL pending
  // decision (`technologyPage`/`isStrategy`) or the card-funded purchase (`cardFundedPage`) — all
  // three keep their own shipped, pinned behaviour untouched by this toggle existing.
  const canBrowseTechnologyInventory = live && !technologyPage && !isStrategy && !cardFundedPage
  const inventoryTechnologyPage = canBrowseTechnologyInventory && browseTechnologyInventory

  return (
    <div className="build-modal">
      {/* The overlay is shared between a Build order, a Research order's TECHNOLOGY step and the
          Regrouping Strategy choice, so the title names whichever one is actually driving it.
          Every Build page keeps 'Build'. */}
      <h2 className="build-modal__title">
        {isStrategy
          ? 'Strategy'
          : technologyPage
            ? 'Research'
            : inventoryTechnologyPage
              ? 'Technology'
              : cardFundedPage
                ? 'Event card'
                : 'Build'}
      </h2>

      {/* [Iteration 6, Stream J6] The interim manual entry point to the Inventory's Technology page
          — see the state comment above for why this exists instead of doc 12 §6's real navigator. */}
      {canBrowseTechnologyInventory && (
        <div className="build-modal__inventory-nav">
          <button
            type="button"
            className="build-modal__inventory-nav-button"
            onClick={() => setBrowseTechnologyInventory((v) => !v)}
          >
            {inventoryTechnologyPage ? '← Back' : 'Technology inventory →'}
          </button>
        </div>
      )}

      {/* [sc-boardgame/ui-browser#9] Additive, live-only: an ordinary (non-special) Build order
          renders exactly as before this fix — no note at all. `specialOrderInfo` shares
          `useOverlayPage`'s own "own order only" guard (`buildStepFlow.ts`'s `buildSpecialOrderInfo`),
          so this can never disagree with which BuildFrame the rest of the overlay is reading.
          [Iteration 6, doc 10 §2.2.1] Gated on `specialOrderInfo?.special` (non-null check baked
          into the optional chain), NEVER on `page !== null` — the two can now disagree on the
          Technology/Strategy pages, since `buildSpecialOrderInfo` stays `null` there. See
          `buildStepFlow.ts`'s `BuildSpecialOrderInfo` doc comment for the full invariant. */}
      {live && specialOrderInfo?.special && (
        <p className="build-modal__special-order-hint">
          Special Build order —{' '}
          {specialOrderInfo.discountUsed
            ? 'the one-resource discount for this order has already been used.'
            : 'one resource (mineral or gas) may be paid one less, once, for a single build this order.'}
        </p>
      )}

      {effectivePage === 'UNITS' && !cardFundedPage && !inventoryTechnologyPage && (
        <UnitsPage race={race} color={color} leaderSlug={leaderSlug} tracks={tracks} />
      )}
      {cardFundedPage && <CardFundedTechnologyPage color={color} />}
      {effectivePage === 'UPGRADES' && !inventoryTechnologyPage && (
        <BuildingsModulesPage race={race} color={color} leaderSlug={leaderSlug} tracks={tracks} />
      )}
      {effectivePage === 'BASE' && !inventoryTechnologyPage && (
        <BasePage race={race} color={color} leaderSlug={leaderSlug} raceCosts={raceCosts} />
      )}
      {isStrategy && <StrategyPage />}
      {technologyPage && <TechnologyPage color={color} />}
      {inventoryTechnologyPage && <TechnologyInventoryPage color={color} leaderSlug={leaderSlug} />}

      {/* [Iteration 5, doc 09 §2] Live-only (§8) — mock mode has no PassBuildStep to submit, so no
          button exists there at all, gated on `live` here at the component entry rather than on
          `canPass` alone (a disabled-but-present button is the doc's own "disabled, not hidden"
          rule — but that rule is scoped to LIVE mode; mock mode never had a step to pass).
          [Iteration 6, Stream I-a] ALSO absent on the Strategy page — Regrouping has no
          PassBuildStep/PassResearchStep equivalent for this button to submit; Pay/Decline
          (`StrategyPage`, above) are this page's own terminal actions.

          [Iteration 6, doc 10 §7] Which COMMAND this button submits depends on the page, and so do
          its label and hint. On the Technology page it is `PassResearchStep` — a different command,
          gated on its own presence check (`useCanPassResearchStep`), never on an assumption that
          "the pass for the current frame" is legal. And passing at `TECHNOLOGY` ENDS the Research
          order exactly as buying does (it never advances to a fourth purchasing page), so the
          Build overlay's "Next step" wording would be actively misleading there. The three Build
          pages keep the shipped command, label and hint verbatim. */}
      {/* [Iteration 6, Stream I-b] Also absent on the card-funded page: there is no
          `PassBuildStep`/`PassResearchStep` to submit during a Regrouping Event-card step, and
          declining to play the card is `DeclineEventCards` — a Commands-area command (doc 07), not
          a page button. Rendering the Build "Next step" button here would submit the wrong pass. */}
      {/* [Iteration 6, Stream J6] Also absent while browsing the Technology inventory — nothing on
          that page is a step to advance; the toggle button above is its own return path. */}
      {live && !isStrategy && !cardFundedPage && !inventoryTechnologyPage && (
        <div className="build-modal__next-step">
          <p className="build-modal__next-step-hint">
            {technologyPage
              ? 'Skipping ends this Research order, and clears the staging and any staged workers.'
              : 'Advancing clears the staging and un-stages any workers — nothing carries between Build steps.'}
          </p>
          <button
            type="button"
            className="build-modal__next-step-button"
            disabled={technologyPage ? !canPassResearch : !canPassBuild}
            onClick={() => (technologyPage ? submitPassResearchStep() : submitPassBuildStep())}
          >
            {technologyPage ? 'Skip and finish' : 'Next step'}
          </button>
        </div>
      )}
    </div>
  )
}
