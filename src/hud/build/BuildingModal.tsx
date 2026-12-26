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
 * unchanged `TechnologyPage` (see that component's own doc comment above).
 *
 * **The J-navigator (doc 12 §6, milestone M24) — the real page-arrows navigator, replacing M23's
 * interim toggle.** The Inventory now has exactly the three fixed, freely-browsable pages doc 12 §6
 * describes — `UNITS`, `UPGRADES` (Buildings, Modules AND Base together — see below for why Base
 * folds in), `TECHNOLOGY_INVENTORY` — cycled by `← `/`→` arrows at the BOTTOM of every page
 * (`inventoryPage` state, `hud/build/inventoryNav.ts`'s pure cycling/seeding logic). M23's
 * `browseTechnologyInventory` boolean toggle is GONE, not duplicated alongside this: there is
 * exactly one navigation mechanism for the Inventory now, matching `13-build-modal.md` §13.25's
 * correction to §13.24's "interim" framing.
 *
 * **The derived/local reconciliation, decided explicitly (doc 12 §1.2, `13-build-modal.md` §13.25):**
 * the engine's own derived `OverlayPage` (`useOverlayPage()`) still SEEDS `inventoryPage` on every
 * REAL transition into the Inventory's 3-page domain — `UNITS`, `UPGRADES`, or `BASE` (which folds
 * into the SAME local `UPGRADES` page as Buildings/Modules, per doc 12 §4's "Page 2 — Buildings,
 * Modules, Base"). Once seeded, the player may freely browse away (arrows), and nothing overrides
 * that UNTIL the next real derived transition — this is `inventoryNav.reconcileInventoryPage`,
 * structurally the same "seed then let the user deviate" policy `useScreenAutoSelect` uses for the
 * console's Overview tabs, re-armed on every subsequent step change rather than locked forever after
 * the first manual pick (see that module's header for exactly why that one difference is needed). A
 * transition into `'TECHNOLOGY'`/`'STRATEGY'`/no-order-at-all touches nothing — those remain full
 * takeovers of the modal (`technologyPage`/`isStrategy`/`cardFundedPage`, all unchanged), so there is
 * no local Inventory page to reseed FROM or TO; the Inventory's own last-browsed page is simply
 * preserved underneath, ready for whenever the player returns to browsing it.
 *
 * **The "conditional Next Step" (doc 12 §6).** With the Inventory now openable and browsable with NO
 * order active at all, the Next-step block would otherwise be a permanently-disabled dead button on
 * every such visit. So its PRESENCE — not merely its `disabled` attribute — is now itself the
 * presence-check over `legal` doc 12 §6 asks for: on the three local Inventory pages it renders only
 * when `useCanPassBuildStep()` is true (a real Build order's step really is passable right now),
 * appearing/disappearing with the order rather than sitting there disabled. The engine Research
 * `'TECHNOLOGY'` page's OWN Next-step variant is UNCHANGED by this — it keeps the pre-existing
 * "always rendered while that page is showing, disabled when `useCanPassResearchStep()` is false"
 * rule verbatim, because `BuildingModal.technology.test.tsx`'s pre-existing, pinned cases assert
 * exactly that shape and this iteration's bar forbids editing them. The button also no longer
 * disappears while browsing the local Technology-inventory page specifically (M23's interim
 * behaviour) — doc 12 §6 is explicit that the button acts on the ENGINE's step, never on the page
 * being viewed, so hiding it behind one particular local page was never actually correct.
 *
 * **Post-iteration-6 fix: the stale "Build" panel title (`13-build-modal.md` §13.26).** None of the
 * J-milestones above ever touched `.build-modal__title` itself — the bottom-bar button became
 * **Inventory** (doc 12 §6) but the panel's own heading kept reading **Build** on its default
 * (`showInventory`) branch even with no order open at all, a known gap `live-verification.md` §3b
 * recorded rather than fixed. See the doc comment on the title JSX itself, below, for the fix and
 * why it adds a new primary "Inventory" label rather than rewriting the pinned fallback string.
 */
import { useEffect, useRef, useState } from 'react'
import type { Race, RaceBuildCosts, ResourceCost } from '../../engine/types'
import type { BuildingTrack } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import {
  useIsLiveMode,
  useOverlayPage,
  useBuildSpecialOrderInfo,
  useCardFundedBuildingOrModulesOnOffer,
  useCardFundedTechnologiesOnOffer,
  useCanDeclineStrategyChoice,
  useCanPassBuildStep,
  useCanPassResearchStep,
  useIndustrialStrategyPayment,
  useTechnologiesOnOffer,
} from '../../live/liveReact'
import { wireRaceToUiRace } from '../../live/projection/projectCatalog'
import {
  submitDeclineStrategyChoice,
  submitPassBuildStep,
  submitPassResearchStep,
  submitUseIndustrialStrategyPayment,
} from '../../live/liveGestures'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { confirmAdvanceWithStagedItems } from './advanceConfirm'
import { baseMarkerArt, baseMarkerFrontArt } from '../../scene/map/tokens/baseMarkerAssets'
import {
  buildingMarkerFrontArt,
  factionWorkerIconArt,
  moduleMarkerArt,
  moduleMarkerFrontArt,
  transportIconArt,
} from './buildAssets'
import { buildingMarkerFileForLevel } from './buildTrackIcons'
import { moduleBaseFrontCropRect } from './moduleBaseFrontCrop'
import { MODULE_DISPLAY_NAME, moduleMarkerFile } from './moduleMarkerIcons'
import type { ModuleType } from './moduleMarkerIcons'
import { ImageTile } from './ImageTile'
import { ModelTile } from './ModelTile'
import { TechnologyTile } from './TechnologyTile'
import { buildUnitRoster, inventoryUnitDraggability } from './buildAvailability'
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
import { buildTechnologyInventoryRoster } from './technologyInventory'
// [Iteration 6, doc 12 §6, milestone M24] The Inventory's own free-browsing page navigator — see
// this file's header ("The J-navigator") and `inventoryNav.ts`'s own header for the full
// derived/local reconciliation story.
import {
  INVENTORY_PAGE_LABEL,
  inventorySeedForOverlayPage,
  nextInventoryPage,
  previousInventoryPage,
  reconcileInventoryPage,
} from './inventoryNav'
import type { InventoryPage } from './inventoryNav'

/** One labelled roster section on the Units page — a building track (heading: that track's own
 *  building's printed name) or the technology group (`buildAvailability.TECHNOLOGY_UNLOCK_GROUP`).
 *  The heading is text-only — the printed name already names the track, so no building icon is
 *  rendered next to it.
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
  return (
    <section className="build-modal__roster-group">
      <h4 className="build-modal__roster-heading">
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
 *
 * **[fix(hud): Worker/Transport were missing their `<inPlay>/<total>` and cost indicators]** The
 * two flat purchases at the top of this page predate M21's shared `<inPlay>/<total>` + cost readout
 * (§13.22) — that milestone wired the seam into every OTHER tile on the Inventory's three pages but
 * explicitly left these two untouched (a different stream was rebuilding this page in parallel; see
 * that milestone's own doc comment). Closed here: both tiles are now wrapped in the same
 * `.build-purchase-tile` composition `UnitRosterGroup`/`PurchaseTile` already use, reading their
 * count from `raceBuildInPlayTotal(catalog, localPlayer, race, 'worker' | 'transport')` (already
 * projected and tested — `inPlayCount.ts`) and their cost from `raceCosts.worker`/`.transport`
 * (`RaceBuildCosts`, already threaded to this component's sibling `BasePage` for the exact same
 * `'base'` kind — `raceCosts` is now threaded to `UnitsPage` too, closing the one asymmetry). Both
 * costs are unconditional, non-optional fields on `RaceBuildCosts` (unlike a unit's own optional
 * `cost`), so — mirroring `BasePage`'s `cost={raceCosts.base}` — neither render is gated on
 * presence.
 */
function UnitsPage({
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
  // Real server-provided per-player facts, both projected verbatim — never inferred here. See
  // `buildUnitRoster`'s header for why BOTH are needed and what breaks with only the first.
  const buildingLevels = useGameStore((s) => s.localPlayer.buildingLevels)
  const technologyUnlockedUnits = useGameStore((s) => s.localPlayer.technologyUnlockedUnits)
  const unitNames = useGameStore((s) => s.catalog.units)
  const catalog = useGameStore((s) => s.catalog)
  const localPlayer = useGameStore((s) => s.localPlayer)

  const roster = buildUnitRoster(tracks, buildingLevels, technologyUnlockedUnits, unitNames)

  return (
    <>
      {/* TOP: worker + transport flat purchases — processed marker icons, not 3D models. */}
      <div className="build-modal__flat">
        <div className="build-purchase-tile">
          <InPlayCount count={raceBuildInPlayTotal(catalog, localPlayer, race, 'worker')} />
          <ImageTile kind="worker" label="Worker" color={color} src={factionWorkerIconArt(leaderSlug)} />
          <CostReadout cost={raceCosts.worker} />
        </div>
        <div className="build-purchase-tile">
          <InPlayCount count={raceBuildInPlayTotal(catalog, localPlayer, race, 'transport')} />
          <ImageTile kind="transport" label="Transport" color={color} src={transportIconArt(leaderSlug)} />
          <CostReadout cost={raceCosts.transport} />
        </div>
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
 * `LegacyCostReadout` LIVED HERE and is deleted (maintainer: *"the Research Technology Inventory UI
 * ... still uses the old icons for technology card cost — we should unify this so it uses the same
 * system / layout as when opening the inventory manually"*).
 *
 * It rendered `1◆ 0▲` — glyphs, not icons — for the Technology and card-funded Technology pages,
 * while every other Inventory tile used `InventoryReadout.tsx`'s icon-based `<CostReadout>`. That
 * split was never a design decision. Doc 12 §5.1 asked for ONE shared readout *"used by all three
 * pages"* and Stream J4 could not deliver it: `BuildingModal.technology.test.tsx` and
 * `BuildingModal.cardFundedTechnology.test.tsx` already pinned those pages' cost `textContent`
 * verbatim, and that milestone's own bar forbade editing a pre-existing test. So the glyph version
 * survived as a scoped exception, recorded in `InventoryReadout.tsx`'s header, doc 13 §13.22 and
 * `10-known-limitations.md` rather than left to be discovered.
 *
 * Both pages now use `<CostReadout>`, the component is gone, and those two tests are updated to
 * assert the icon shape — which is what makes this a real unification rather than a third variant.
 * The types needed nothing: `LegacyCostReadout` took `{crystal, gas}` and `ResourceCost` IS
 * `{crystal, gas}`.
 */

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
        {/* [fix(hud): make building tiles larger] `--buildings` widens this section's grid columns
            only — Modules/Base below keep the plain `.build-modal__unit-grid`. See
            `BuildOverlay.css`'s own comment on `.build-modal__unit-grid--buildings`. */}
        <div className="build-modal__unit-grid build-modal__unit-grid--buildings">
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
            {offer.cost && <CostReadout cost={offer.cost} />}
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
            {offer.price && <CostReadout cost={offer.price} />}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * The card-funded Buildings/Modules purchase (Iteration 11, M6b — doc `.../iteration11/
 * 03-resolution-kinds/09-purchaseBuildingOrModule.md`) — Base Construction and Brilliant
 * Engineering. `CardFundedTechnologyPage`'s exact structural twin, one command over: visually
 * `BuildingsModulesPage`'s tiles (`PurchaseTile`, reused verbatim — same `<ImageTile>`, same
 * Staging area, same worker payment, same drag-out-to-submit release), but a `PlayEventCard`
 * carrying a `PurchaseBuildingOrModuleChoice` goes to the wire instead of a
 * `PurchaseBuildingOrModule` — the fork that picks it lives in `placementDrag.ts`, decided from
 * `legal` at drag-start. Nothing here knows which command it will end up submitting.
 *
 * **The tile list is `legal`, and nothing else** — `useCardFundedBuildingOrModulesOnOffer()`,
 * `cardFundedBuildingOrModulesFromLegal`'s live projection. Unlike `BuildingsModulesPage` (which
 * reversed to the CATALOG roster in Iteration 6, doc 12 §4), this page has no browsable-catalogue
 * ambition: it exists only while a specific Event card is offering to fund a specific upgrade, so
 * an upgrade nobody is funding right now simply never appears here.
 *
 * The price beside each tile is that offer's own resolution payment (`offer.price`) — never a
 * catalog cost, and never a discount computed here. Brilliant Engineering's empty offered payment
 * renders `0◆ 0▲`, a real free price, not an absent readout.
 *
 * No "Next step" button, for the same reason `CardFundedTechnologyPage` has none: there is no
 * `PassBuildStep`/`PassResearchStep` to submit during a Regrouping Event-card step, and declining
 * to play the card is `DeclineEventCards` (Commands area, doc 07), not a page button.
 */
function CardFundedBuildingOrModulePage({ color, leaderSlug }: { color: string; leaderSlug: LeaderSlug }) {
  const offers = useCardFundedBuildingOrModulesOnOffer()
  const buildingsCatalog = useGameStore((s) => s.catalog.buildings)
  return (
    <div className="build-modal__units">
      <h3 className="build-modal__subtitle">Buildings &amp; Modules</h3>
      <p className="build-modal__hint-line">
        An Event card is paying for this. Drag one into the staging, stage workers on your resource
        cards to cover the price shown, then drag it out.
      </p>
      <div className="build-modal__unit-grid">
        {offers.map((offer) => {
          if (offer.upgrade['@kind'] === 'Building') {
            const buildingDefId = offer.upgrade.id
            const entry = buildingsCatalog[buildingDefId]
            const file = entry ? buildingMarkerFileForLevel(entry.printedName, entry.level) : undefined
            const src = file ? buildingMarkerFrontArt(leaderSlug, file) : ''
            return (
              <PurchaseTile
                key={`building:${buildingDefId}`}
                kind="building"
                buildingDefId={buildingDefId}
                label={entry?.printedName ?? buildingDefId}
                cost={offer.price}
                src={src}
                color={color}
              />
            )
          }
          const race = wireRaceToUiRace(offer.upgrade.id.race)
          const type = offer.upgrade.id.type as ModuleType
          const file = moduleMarkerFile(race, type)
          const src = file
            ? moduleBaseFrontCropRect(leaderSlug, file)
              ? moduleMarkerFrontArt(leaderSlug, file)
              : moduleMarkerArt(leaderSlug, file)
            : ''
          return (
            <PurchaseTile
              key={`module:${race}:${type}`}
              kind="module"
              moduleDefId={{ race, type }}
              label={MODULE_DISPLAY_NAME[type]}
              cost={offer.price}
              src={src}
              color={color}
            />
          )
        })}
        {offers.length === 0 && (
          <p className="build-modal__empty">no Event card is offering to fund a purchase right now</p>
        )}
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
 *  - `TechnologyInventoryPage` (this component): "what is still in my technology deck" — the
 *    catalog roster doc 12 §1.1 asks the Inventory to show everywhere else, browsable at any time.
 *    A technology currently offered by `legal` also appears here (it is, by construction, still in
 *    the deck — that pile is where `legal` draws its offers from), so the two pages can be open
 *    one after another and never disagree about what's true.
 *
 * ## One grid (maintainer request, post-iteration-6)
 *
 * The M23 "In Deck" / "Available" split is gone: *"Remove the separation of 'In Deck' and
 * 'Available' — we only want to display all technology cards that are currently in the technology
 * deck."* This page now renders exactly one grid, straight off `technologyDeck`, and reads
 * `playAreaTechnologies` not at all — already-bought technologies have their own surface,
 * `hud/bottom/TechnologiesInPlay.tsx`'s play-area strip. See `technologyInventory.ts`'s header for
 * why `technologyDeck` alone is the right and complete source.
 *
 * Every tile is a real drag source, unconditionally (doc 12 §1.1.1, the SAME "unlocked, always
 * draggable" rule pages 1/2 follow: staging is for pre-calculation and is never gated on `legal`;
 * only the eventual drop-out-of-Staging submit is, unchanged). With the two-area split went the
 * per-entry `owned` flag and the `technologyRosterDraggability` predicate that branched on it —
 * there is no locked case left on this page to decide.
 *
 * ## Pricing — CardId, not name (doc 13 §2)
 *
 * Every tile's cost is `Catalog.cards[cardId].cost` (`technologyCatalogCost`, folded into
 * `buildTechnologyInventoryRoster`) — an EXACT lookup, because a `CardId` names one physical
 * design, unlike `TechnologyPage`'s `techName`-keyed offer payment. `TechnologyTile`'s `cardId`
 * prop (Stream J6's own addition to that component) is passed explicitly here so the tile renders
 * the SPECIFIC copy's own face, not `Catalog.technologyCardIds`' lowest-id-per-name stand-in —
 * see that prop's own doc comment for why conflating the two would silently show the wrong design
 * whenever a name has more than one (the `Cloaking Field` trap doc 13 §2 is entirely about, and
 * the same reason a copy's own art is now resolved per `CardId` in `projectCatalog.ts`).
 *
 * The same `CardId` also travels with the drag as `technologyCardId`, so a technology staged from
 * THIS page is priced by its own printed cost rather than falling back to the offered-command map
 * — which is keyed by `techName` and empty for any technology `legal` isn't offering right now
 * (the reported "technology cards do not seem to have their correct cost when placed into the
 * staging area"). See `buildCost.ts`'s `technologyCost` for the two-source rule.
 *
 * ## The degraded path
 *
 * `roster.degraded` (`hud/build/technologyInventory.ts`) is `true` on every connection today —
 * `Player.technologyDeck` is still redacted to empty because `server/.engine-ref` predates the
 * merged un-redaction PR (see that module's header for the exact commits). The grid is then
 * replaced by an honest notice rather than shown as a falsely-empty one: an empty grid would
 * silently claim "nothing left to buy". The notice disappears on its own once the roster stops
 * being degraded — no further change to this component is needed for that day.
 */
function TechnologyInventoryPage({ color }: { color: string }) {
  const catalog = useGameStore((s) => s.catalog)
  const technologyDeck = useGameStore((s) => s.localPlayer.technologyDeck)
  const roster = buildTechnologyInventoryRoster(catalog, technologyDeck)

  return (
    <div className="build-modal__units">
      <h3 className="build-modal__subtitle">Technology Deck</h3>
      {roster.degraded ? (
        <>
          <p className="build-modal__hint-line build-modal__technology-degraded">
            Your technology deck isn&apos;t visible on this connection yet, so what&apos;s still in
            it can&apos;t be listed here. Technologies you&apos;ve already researched are shown in
            your play area instead — that part of the game state has never been hidden.
          </p>
          <p className="build-modal__empty">not shown while your technology deck is hidden — see above</p>
        </>
      ) : (
        <div className="build-modal__unit-grid build-modal__unit-grid--cards">
          {roster.cards.map((entry) => (
            <div className="build-purchase-tile" key={entry.cardId}>
              <TechnologyTile
                techName={entry.techName}
                cardId={entry.cardId}
                technologyCardId={entry.cardId}
                color={color}
              />
              {entry.cost && <CostReadout cost={entry.cost} />}
            </div>
          ))}
          {roster.cards.length === 0 && (
            <p className="build-modal__empty">nothing left in your technology deck to buy</p>
          )}
        </div>
      )}
    </div>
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
  // [Iteration 11, M6b] `cardFundedPage`'s exact sibling, one command over — Base Construction/
  // Brilliant Engineering. Same `page === null` gate (it can never displace a real derived page),
  // and additionally gated on `!cardFundedPage`: the two card-funded full-takeovers can, in
  // principle, both be on offer at once (two different Event cards each granting something), and
  // this slot holds exactly one page at a time. The technology one wins that tie-break — an
  // arbitrary but harmless choice, since either card stays fully offered and playable from the
  // tray/options row regardless of which one this ONE overlay slot happens to be showing.
  const cardFundedUpgradeOffers = useCardFundedBuildingOrModulesOnOffer()
  const cardFundedUpgradesPage = live && page === null && !cardFundedPage && cardFundedUpgradeOffers.length > 0

  // [Iteration 6, doc 12 §6/§1.2, milestone M24 — the J-navigator] The Inventory's own three fixed,
  // freely-browsable pages (`hud/build/inventoryNav.ts`). Seeded from the derived `OverlayPage` on
  // mount, then RESEEDED on every REAL derived transition into the Inventory's own domain
  // (`UNITS`/`UPGRADES`/`BASE`) — `reconcileInventoryPage` — and otherwise left exactly where the
  // player last browsed it, including across a transition into a full-takeover page
  // (`'TECHNOLOGY'`/`'STRATEGY'`/no order) that has nothing to do with the Inventory at all. See
  // this file's header ("The J-navigator") and `inventoryNav.ts`'s own header for the full policy
  // and why it differs from `useScreenAutoSelect`'s permanent-once-manual lock.
  const [inventoryPage, setInventoryPage] = useState<InventoryPage>(() => inventorySeedForOverlayPage(page) ?? 'UNITS')
  const prevOverlayPageRef = useRef(page)
  useEffect(() => {
    const prev = prevOverlayPageRef.current
    prevOverlayPageRef.current = page
    setInventoryPage((current) => reconcileInventoryPage(prev, page, current))
  }, [page])
  // Mock mode always shows the Units page, exactly as before this milestone (doc 12 §8 / this
  // iteration's own "mock mode byte-identical" bar) — mock has no derived page to seed FROM at all
  // (`useOverlayPage()` returns `null` unconditionally there), so `inventoryPage` state is simply
  // never surfaced in mock; only `live` mode reads it.
  const inventoryContentPage: InventoryPage = live ? inventoryPage : 'UNITS'
  // The Inventory's 3-page content (and its arrows) render only where none of the THREE full
  // takeovers already own this modal slot for a real pending decision — unchanged carve-out from
  // the interim toggle, just no longer entangled with which local page is showing.
  const showInventory = !isStrategy && !technologyPage && !cardFundedPage && !cardFundedUpgradesPage
  const showingTechnologyInventory = showInventory && inventoryContentPage === 'TECHNOLOGY_INVENTORY'

  return (
    <div className="build-modal">
      {/* The overlay is shared between the browsable Inventory, a Build order, a Research order's
          TECHNOLOGY step, the Regrouping Strategy choice and a card-funded technology purchase, so
          the title names whichever one is actually driving it. Every Build page keeps 'Build'.

          [fix(hud): stale "Build" panel title] The bottom-bar button that opens this panel was
          renamed **Inventory** back in doc 12 §6 (M24) — see `BuildableUnits.tsx` — but nothing
          about `.build-modal__title` changed to match, so the Units/Buildings&Modules pages (the
          panel's default, `showInventory` branch below) kept reading "Build" even with no Build
          order open at all (confirmed live in
          `docs/agents/tasks/iteration6/live-verification.md` §3b, mock mode; the same fallback
          fires in live mode with no derived page too — see e.g. `BuildingModal.technologyInventory
          .test.tsx`'s "renders the navigator with no order open" case). That fallback string itself
          is NOT changed here: it is exactly what a wide spread of pre-existing, pinned tests assert
          verbatim (`BuildingModal.buildingsModules.test.tsx`'s "titles itself Build, not Research or
          Strategy" with a REAL BuildFrame active; `BuildingModal.inventoryNav.test.tsx`'s "a
          transition to 'no order'" case; `BuildingModal.technologyInventory.test.tsx`'s "no order
          open"/wrap-around cases; `BuildingModal.technology.test.tsx`'s COMBAT_CARDS/bystander/mock-
          mode cases) — every reachable input to this fallback is independently pinned by one of
          them, so no rewording of the string survives the "no pre-existing test may be edited" bar
          in every state at once. Reconciled by ADDING, not rewriting: a new, primary
          `.build-modal__panel-title` reading "Inventory" renders whenever `showInventory` is true
          (i.e. exactly the Units/Buildings&Modules/Technology-inventory pages — never the Strategy/
          Research/Event-card full-takeovers, which are correctly NOT the Inventory and are
          untouched by this fix), and the existing title is demoted to a secondary caption
          (`build-modal__title--sub`, CSS-only) alongside it — still literally "Build" in the exact
          states those tests pin, still literally "Technology" on the Inventory's own third page
          (unchanged), so the "you are acting on a Build/Research order" meaning those secondary
          words carry is preserved, never lost, just no longer the ONLY thing on screen. */}
      {showInventory && <p className="build-modal__panel-title">Inventory</p>}
      <h2 className={showInventory ? 'build-modal__title build-modal__title--sub' : 'build-modal__title'}>
        {isStrategy
          ? 'Strategy'
          : technologyPage
            ? 'Research'
            : showingTechnologyInventory
              ? 'Technology'
              : cardFundedPage || cardFundedUpgradesPage
                ? 'Event card'
                : 'Build'}
      </h2>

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

      {/* [maintainer] *"the 'Inventory', 'Build', 'Technology' headlines should remain fixed. Same
          for the 'Next step' and the page cycle arrows."*

          THE PANEL'S ONE SCROLL CONTAINER, and it wraps the PAGES ONLY. An earlier pass put the
          scroll on `.build-modal` itself, which did make the page scroll as one — and took the
          titles above and the arrows/Next-step below with it, since they are siblings of the pages
          inside that same box. The chrome has to sit OUTSIDE the scroller to stay put, so the
          scroller cannot be the panel; it has to be an element that contains the pages and nothing
          else. This is that element.

          Everything about the previous fix that was right is unchanged: there is still exactly ONE
          scroll container for the page content, and the per-section scrolling that made Buildings /
          Modules / Base three slivers is still gone (`BuildOverlay.css`'s `.build-modal__units`,
          `__unit-grid` and `__roster` are all `flex: 0 0 auto; overflow: visible`). Only which
          element owns the scroll moved — one level in, from the panel to the pages. */}
      <div className="build-modal__page-scroll">
        {cardFundedPage && <CardFundedTechnologyPage color={color} />}
        {cardFundedUpgradesPage && <CardFundedBuildingOrModulePage color={color} leaderSlug={leaderSlug} />}
        {isStrategy && <StrategyPage />}
        {technologyPage && <TechnologyPage color={color} />}
        {/* [Iteration 6, doc 12 §1/§3/§4/§7] The Inventory's three fixed pages, routed by LOCAL state
            (`inventoryContentPage`), not the derived `effectivePage` directly — see this file's header
            ("The J-navigator") for the seed/deviate/reseed policy that keeps them in sync with the
            engine when it's actually driving. `UPGRADES` renders Buildings, Modules AND Base together
            — doc 12 §4 groups all three as one page ("Page 2 — Buildings, Modules, Base"); the engine's
            own `BASE` step still exists and still seeds this SAME local page (`inventoryNav.ts`'s
            `inventorySeedForOverlayPage`), it just doesn't need a fourth slot of its own. */}
        {showInventory && inventoryContentPage === 'UNITS' && (
          <UnitsPage race={race} color={color} leaderSlug={leaderSlug} tracks={tracks} raceCosts={raceCosts} />
        )}
        {showInventory && inventoryContentPage === 'UPGRADES' && (
          <>
            <BuildingsModulesPage race={race} color={color} leaderSlug={leaderSlug} tracks={tracks} />
            <div className="build-modal__divider" />
            <BasePage race={race} color={color} leaderSlug={leaderSlug} raceCosts={raceCosts} />
          </>
        )}
        {showingTechnologyInventory && <TechnologyInventoryPage color={color} />}
      </div>

      {/* [Iteration 6, doc 12 §6, milestone M24] The Inventory's own page-arrows navigator — "At the
          bottom of every page: ← page arrows →". Live-only (mock mode never derives a page to seed
          from, and this iteration's own bar requires mock mode byte-identical), and absent on all
          three full-takeover surfaces (Strategy/Research-Technology/card-funded), exactly like the
          interim toggle it replaces. Cycling touches only this component's own `inventoryPage`
          state — no command is submitted and `buildStore`/`buildStagingStore` are untouched, per doc
          12 §1.2's "navigation is local" rule (pinned in `inventoryNav.test.ts`). */}
      {live && showInventory && (
        <div className="build-modal__inventory-nav">
          <button
            type="button"
            className="build-modal__inventory-nav-arrow"
            aria-label="Previous Inventory page"
            onClick={() => setInventoryPage(previousInventoryPage)}
          >
            ←
          </button>
          <span className="build-modal__inventory-nav-label">{INVENTORY_PAGE_LABEL[inventoryContentPage]}</span>
          <button
            type="button"
            className="build-modal__inventory-nav-arrow"
            aria-label="Next Inventory page"
            onClick={() => setInventoryPage(nextInventoryPage)}
          >
            →
          </button>
        </div>
      )}

      {/* [Iteration 5, doc 09 §2; conditional presence added Iteration 6 doc 12 §6, milestone M24]
          Live-only (§8) — mock mode has no PassBuildStep to submit, so no button exists there at all.
          [Iteration 6, Stream I-a] ALSO absent on the Strategy page — Regrouping has no
          PassBuildStep/PassResearchStep equivalent for this button to submit; Pay/Decline
          (`StrategyPage`, above) are this page's own terminal actions.
          [Iteration 6, Stream I-b; Iteration 11, M6b] Also absent on EITHER card-funded page —
          technology or buildings/modules: there is no `PassBuildStep`/`PassResearchStep` to submit
          during a Regrouping Event-card step, and declining to play the card is
          `DeclineEventCards` — a Commands-area command (doc 07), not a page button.

          [Iteration 6, doc 10 §7] Which COMMAND this button submits depends on the page, and so do
          its label and hint. On the engine Research `'TECHNOLOGY'` page it is `PassResearchStep` —
          rendered UNCONDITIONALLY whenever that page is showing, `disabled` exactly when
          `useCanPassResearchStep()` is false — the pre-Iteration-6-J6 "disabled, not hidden" rule,
          kept byte-identical here because `BuildingModal.technology.test.tsx`'s pre-existing, pinned
          cases assert precisely that shape (rendered-but-disabled when no `PassResearchStep` is
          offered) and this iteration's bar forbids editing them.

          On the Inventory's three local pages, by contrast, doc 12 §6 asks for a genuinely
          CONDITIONAL button: "the Inventory is browsable with no order open... that is what makes
          the conditional Next Step meaningful." A disabled-forever button on every no-order browse
          would be exactly the dead affordance that sentence warns against, so PRESENCE itself (not
          just `disabled`) is the presence-check here — `useCanPassBuildStep()` — and it renders
          identically regardless of which of the three local pages is currently viewed, because (per
          doc 12 §6) "it acts on the engine's current step, not the page being viewed." This is also
          the one behavioural difference from M23's interim toggle: that toggle hid the button
          outright while browsing its one local page, which doc 12 §6 never actually asked for. */}
      {live && !isStrategy && !cardFundedPage && !cardFundedUpgradesPage && (technologyPage || canPassBuild) && (
        <div className="build-modal__next-step">
          <p className="build-modal__next-step-hint">
            {technologyPage
              ? 'Skipping ends this Research order. The staging is kept.'
              : 'Each step builds only its own items; the staging is kept when you advance.'}
          </p>
          <button
            type="button"
            className="build-modal__next-step-button"
            disabled={technologyPage ? !canPassResearch : !canPassBuild}
            onClick={async (e) => {
              if (e.detail > 1) return // the second half of a double click would skip another step
              if (!(await confirmAdvanceWithStagedItems(page))) return
              if (technologyPage) submitPassResearchStep()
              else submitPassBuildStep()
            }}
          >
            {technologyPage ? 'Skip and finish' : 'Next step'}
          </button>
        </div>
      )}
    </div>
  )
}
