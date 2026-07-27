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
 */
import type { Race, RaceBuildCosts, ResourceCost } from '../../engine/types'
import type { BuildingTrack } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import {
  useIsLiveMode,
  useOverlayPage,
  useBuildingsOnOffer,
  useBuildSpecialOrderInfo,
  useCardFundedTechnologiesOnOffer,
  useCanDeclineStrategyChoice,
  useCanPassBuildStep,
  useCanPassResearchStep,
  useIndustrialStrategyPayment,
  useModulesOnOffer,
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
import { buildingCost, moduleCost } from './buildCost'
import { moduleBaseFrontCropRect } from './moduleBaseFrontCrop'
import { MODULE_DISPLAY_NAME, moduleMarkerFile } from './moduleMarkerIcons'
import type { ModuleType } from './moduleMarkerIcons'
import { ImageTile } from './ImageTile'
import { ModelTile } from './ModelTile'
import { TechnologyTile } from './TechnologyTile'
import { useBuildStore } from './buildStore'
// [Iteration 6, Stream J4, doc 12 §5] The shared `<inPlay>/<total>` + icon-based cost readout —
// see `InventoryReadout.tsx`'s header for why `CostReadout` here is a DIFFERENT component from
// this file's own `LegacyCostReadout`.
import { CostReadout, InPlayCount } from './InventoryReadout'
import { moduleInPlayTotal, raceBuildInPlayTotal } from './inPlayCount'
import type { InPlayTotal } from './inPlayCount'

/** One track's marker in the tab strip. The selected marker renders large/highlighted; the two
 *  others render small + greyed and select their track on click. The image is the PROCESSED
 *  front-face-only icon (`buildingMarkerFrontArt` — see `scripts/buildArtCrop.mjs`), not the raw
 *  two-sided scan: rendering the raw jpg here used to show a doubled trapezoid (front+back
 *  stacked) at a tiny, letterboxed size (item 3). The text label is kept regardless — it names
 *  the track, which the art alone doesn't (three buildings can look similar at a glance). */
function TrackTab({
  track,
  leaderSlug,
  selected,
  onSelect,
}: {
  track: BuildingTrack
  leaderSlug: LeaderSlug
  selected: boolean
  onSelect: () => void
}) {
  const file = buildingMarkerFile(track.buildingName)
  return (
    <button
      type="button"
      className={`build-track-tab${selected ? ' build-track-tab--selected' : ''}`}
      aria-pressed={selected}
      onClick={onSelect}
      title={track.buildingName}
    >
      {file ? (
        <img
          className="build-track-tab__icon"
          src={buildingMarkerFrontArt(leaderSlug, file)}
          alt=""
          draggable={false}
        />
      ) : (
        <span className="build-track-tab__icon build-track-tab__icon--placeholder" aria-hidden="true" />
      )}
      <span className="build-track-tab__name">{track.buildingName}</span>
    </button>
  )
}

/** Page 1 — Units: the two flat purchases (worker/transport) up top, then the three-way
 *  track-tab selector with the selected track's buildable units below. Rendered in mock mode
 *  ALWAYS, and in live mode whenever the derived page is `UNITS` (or no page has been derived yet
 *  — see `BuildingModal`'s own body for why that's the safe default rather than a special state). */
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
  const selectedTrackIndex = useBuildStore((s) => s.selectedTrackIndex)
  const selectTrack = useBuildStore((s) => s.selectTrack)

  const selected = Math.min(selectedTrackIndex, Math.max(tracks.length - 1, 0))
  const selectedTrack = tracks[selected]
  // The two OTHER tracks, in index order, flanking the selected one (left, then right).
  const others = tracks.map((_, i) => i).filter((i) => i !== selected)
  const [leftIdx, rightIdx] = [others[0], others[1]]

  return (
    <>
      {/* TOP: worker + transport flat purchases — processed marker icons, not 3D models. */}
      <div className="build-modal__flat">
        <ImageTile kind="worker" label="Worker" color={color} src={factionWorkerIconArt(leaderSlug)} />
        <ImageTile kind="transport" label="Transport" color={color} src={transportIconArt(leaderSlug)} />
      </div>

      <div className="build-modal__divider" />

      {/* BODY: units, with the three-way track selector on top. */}
      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">Units</h3>

        <div className="build-track-tabs">
          {leftIdx !== undefined && tracks[leftIdx] ? (
            <TrackTab
              track={tracks[leftIdx]}
              leaderSlug={leaderSlug}
              selected={false}
              onSelect={() => selectTrack(leftIdx)}
            />
          ) : (
            <span className="build-track-tab build-track-tab--empty" aria-hidden="true" />
          )}

          {selectedTrack && (
            <TrackTab track={selectedTrack} leaderSlug={leaderSlug} selected onSelect={() => selectTrack(selected)} />
          )}

          {rightIdx !== undefined && tracks[rightIdx] ? (
            <TrackTab
              track={tracks[rightIdx]}
              leaderSlug={leaderSlug}
              selected={false}
              onSelect={() => selectTrack(rightIdx)}
            />
          ) : (
            <span className="build-track-tab build-track-tab--empty" aria-hidden="true" />
          )}
        </div>

        <div className="build-modal__unit-grid">
          {selectedTrack?.units.map((unit) => (
            <ModelTile
              key={unit.unitDefId}
              kind="unit"
              unitDefId={unit.unitDefId}
              label={unit.name}
              race={race}
              color={color}
              leaderSlug={leaderSlug}
            />
          ))}
          {selectedTrack && selectedTrack.units.length === 0 && (
            <p className="build-modal__empty">This track builds no units.</p>
          )}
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
 *  buildings don't (they show "Max Level" instead, a different, later milestone's concern), so
 *  callers simply omit `inPlay` there and `<InPlayCount>` renders nothing. */
function PurchaseTile({
  label,
  cost,
  src,
  kind,
  buildingDefId,
  moduleDefId,
  color,
  inPlay,
}: {
  label: string
  cost: { crystal: number; gas: number }
  src: string
  kind: 'building' | 'module' | 'base'
  buildingDefId?: string
  moduleDefId?: { race: Race; type: ModuleType }
  color: string
  inPlay?: InPlayTotal
}) {
  return (
    <div className="build-purchase-tile">
      <InPlayCount count={inPlay} />
      <ImageTile kind={kind} label={label} color={color} src={src} buildingDefId={buildingDefId} moduleDefId={moduleDefId} />
      <CostReadout cost={cost} />
    </div>
  )
}

/**
 * Page 2 — Buildings (top) and Modules (below). Doc 09 §3.1's whole point: the tile list is
 * `legal`'s currently-offered `PurchaseBuildingOrModule`s (`useBuildingsOnOffer`/
 * `useModulesOnOffer`, `live/liveReact.ts`), NEVER the catalog — a track already at its own max
 * level, a full module space, or a wrong-race option simply never appears here, because the
 * server never offered it; there is no client-side filter anywhere in this component. `Catalog.
 * buildings`/`Catalog.modules` (live-projected) are consulted ONLY for DISPLAY data (printed
 * name/level/cost) for an id `legal` already named — never to decide whether to show it.
 */
function BuildingsModulesPage({ color, leaderSlug }: { color: string; leaderSlug: LeaderSlug }) {
  const buildingIds = useBuildingsOnOffer()
  const moduleOffers = useModulesOnOffer()
  const buildingsCatalog = useGameStore((s) => s.catalog.buildings)
  const modulesCatalog = useGameStore((s) => s.catalog.modules)
  // [Iteration 6, Stream J4, doc 12 §5.2] Modules carry a real `<inPlay>/<total>` — buildings
  // don't (doc 12 §4: a maxed building shows "Max Level" instead, a later milestone's concern), so
  // only the module tile below is passed an `inPlay` prop.
  const catalog = useGameStore((s) => s.catalog)
  const localPlayer = useGameStore((s) => s.localPlayer)

  return (
    <>
      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">Buildings</h3>
        <div className="build-modal__unit-grid">
          {buildingIds.map((id) => {
            const entry = buildingsCatalog[id]
            const printedName = entry?.printedName ?? id
            const level = entry?.level
            const file = level !== undefined ? buildingMarkerFileForLevel(printedName, level) : ''
            // Processed FRONT-FACE crop (`buildingMarkerFrontArt`) — this is the flat 2D tile, the
            // same art family `TrackTab` already uses for the same reason (see that component's
            // own header on why the raw two-sided scan looks broken here).
            const src = file ? buildingMarkerFrontArt(leaderSlug, file) : ''
            return (
              <PurchaseTile
                key={id}
                kind="building"
                buildingDefId={id}
                label={printedName}
                cost={buildingCost(id, buildingsCatalog)}
                src={src}
                color={color}
              />
            )
          })}
          {buildingIds.length === 0 && <p className="build-modal__empty">no buildings available this order</p>}
        </div>
      </div>

      <div className="build-modal__divider" />

      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">Modules</h3>
        <div className="build-modal__unit-grid">
          {moduleOffers.map((offer) => {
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
                cost={moduleCost(offer, modulesCatalog)}
                src={src}
                color={color}
                inPlay={moduleInPlayTotal(catalog, localPlayer, offer.race, offer.type)}
              />
            )
          })}
          {moduleOffers.length === 0 && <p className="build-modal__empty">no modules available this order</p>}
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
            : cardFundedPage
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

      {effectivePage === 'UNITS' && !cardFundedPage && (
        <UnitsPage race={race} color={color} leaderSlug={leaderSlug} tracks={tracks} />
      )}
      {cardFundedPage && <CardFundedTechnologyPage color={color} />}
      {effectivePage === 'UPGRADES' && <BuildingsModulesPage color={color} leaderSlug={leaderSlug} />}
      {effectivePage === 'BASE' && <BasePage race={race} color={color} leaderSlug={leaderSlug} raceCosts={raceCosts} />}
      {isStrategy && <StrategyPage />}
      {technologyPage && <TechnologyPage color={color} />}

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
      {live && !isStrategy && !cardFundedPage && (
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
