/**
 * Right-anchored building modal content (rendered inside a reusable `<Modal>` by
 * `BuildOverlay`).
 *
 * Selecting a track and dragging a tile mutates only the local `buildStore`, never the game
 * state or the server — a client-only prototype.
 * - the modal's title reads **Research**, because this page belongs to a Research order;
 * - the Next-step button submits **`PassResearchStep`**, not `PassBuildStep`, and is labelled
 *   *"Skip and finish"* — passing at `TECHNOLOGY` ENDS the order exactly as buying does, so
 *   "Next step" would be actively misleading here;
 * - the tile list comes from `legal` (`useTechnologiesOnOffer`) and its prices come from each
 *   offer's OWN payment, never from a `techName → cost` catalog lookup.
 *
 * It is the one page here that is **not** selected by `OverlayPage`, and that is deliberate
 * rather than an omission.
 *
 * With the Inventory now openable and browsable with NO order active at all, the Next-step block
 * would otherwise be a permanently-disabled dead button on every such visit.
 */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Race, RaceBuildCosts, ResourceCost } from '../../engine/types'
import type { BuildingTrack } from '../../engine/types'
import type { LeaderSlug } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { UNPLAYED_OVERMIND } from '../../state/playerNames'
import {
  useIsLiveMode,
  useOverlayPage,
  useBuildSpecialOrderInfo,
  useCardFundedBuildingOrModulesOnOffer,
  useCardFundedTechnologiesOnOffer,
  useCanDeclineStrategyChoice,
  useCanPassBuildStep,
  useCanPassResearchStep,
  useEndingDrawsEventCard,
  useIndustrialStrategyPayment,
  useTechnologiesOnOffer,
} from '../../live/liveReact'
import { LABEL_CANCEL_TARGETING } from '../../live/eventCardPlay'
import { backToEventCards } from '../../live/hud/EventCardOptionsRow'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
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
import type { OverlayPage } from '../../live/buildStepFlow'
import { ImageTile } from './ImageTile'
import { ModelTile } from './ModelTile'
import { TechnologyTile } from './TechnologyTile'
import { buildUnitRoster, inventoryUnitDraggability } from './buildAvailability'
import type { RosteredUnitGroup } from './buildAvailability'
// Page 2's own catalog-not-`legal` roster — the sibling of `buildAvailability`'s page-1 roster,
// kept in its own module per that file's own convention (one concern per file:
// `buildAvailability` for unit availability, `buildCost` for pricing, this for page-2
// rostering).
import {
  buildBuildingRoster,
  buildModuleRoster,
  inventoryBuildingDraggability,
  inventoryModuleDraggability,
  maxBuildingLevel,
} from './buildingsModulesRoster'
import type { RosteredBuilding } from './buildingsModulesRoster'
// The shared `<inPlay>/<total>` + icon-based cost readout — see `InventoryReadout.tsx`'s header
// for why `CostReadout` here is a DIFFERENT component from this file's own `LegacyCostReadout`.
import { BuildingLevel, CostReadout, InPlayCount } from './InventoryReadout'
import { moduleInPlayTotal, raceBuildInPlayTotal, unitInPlayTotal } from './inPlayCount'
import type { InPlayTotal } from './inPlayCount'
// Page 3 — Technology: the roster/pricing/degraded-mode pure logic.
import { buildTechnologyInventoryRoster } from './technologyInventory'
import {
  INVENTORY_PAGE_LABEL,
  INVENTORY_PAGES,
  inventorySeedForOverlayPage,
  reconcileInventoryPage,
} from './inventoryNav'
import type { InventoryPage } from './inventoryNav'

/**
 * One labelled roster section on the Units page — a building track (heading: that track's own
 * building's printed name) or the technology group
 * (`buildAvailability.TECHNOLOGY_UNLOCK_GROUP`). The heading is text-only — the printed name
 * already names the track, so no building icon is rendered next to it.
 */
function UnitRosterGroup({
  group,
  building,
  race,
  color,
  leaderSlug,
}: {
  group: RosteredUnitGroup
  /** The building that unlocks these units; none for the technology group. */
  building?: RosteredBuilding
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
        {building && <BuildingLevel built={building.builtLevel} max={building.maxLevel} />}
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
              // The ONLY thing that withholds the drag affordance — a structural lock, never
              // `legal`. `inventoryUnitDraggability` is a pure predicate that cannot see `legal`
              // at all.
              locked={!inventoryUnitDraggability({ unlocked: unit.unlocked }).draggable}
              hint={unit.requires}
            />
            {unit.cost && <CostReadout cost={unit.cost} />}
          </div>
        ))}
        {group.units.length === 0 && (
          <p className="build-modal__empty">This building unlocks no units.</p>
        )}
      </div>
    </section>
  )
}

/**
 * Page 1 — Units. The two flat purchases (worker/transport) up top, then the FULL per-race unit
 * roster below, as one vertical list of labelled per-building sections.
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
  // The Overmind of Trump Card keeps the three he starts with (`SCEN-BW-560`).
  const buildsTransports = useGameStore((s) => s.localPlayerId !== UNPLAYED_OVERMIND)

  const roster = buildUnitRoster(tracks, buildingLevels, technologyUnlockedUnits, unitNames)
  const buildings = buildBuildingRoster(catalog.buildings, tracks, buildingLevels, race)

  return (
    <>
      {/* TOP: worker + transport flat purchases — processed marker icons, not 3D models. */}
      <div className="build-modal__flat">
        <div className="build-purchase-tile">
          <InPlayCount count={raceBuildInPlayTotal(catalog, localPlayer, race, 'worker')} />
          <ImageTile
            kind="worker"
            label="Worker"
            color={color}
            src={factionWorkerIconArt(leaderSlug)}
          />
          <CostReadout cost={raceCosts.worker} />
        </div>
        {buildsTransports && (
          <div className="build-purchase-tile">
            <InPlayCount count={raceBuildInPlayTotal(catalog, localPlayer, race, 'transport')} />
            <ImageTile
              kind="transport"
              label="Transport"
              color={color}
              src={transportIconArt(leaderSlug)}
            />
            <CostReadout cost={raceCosts.transport} />
          </div>
        )}
      </div>

      <div className="build-modal__divider" />

      {/* BODY: every unit of the race, grouped by its unlocking building. */}
      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">Units</h3>
        <div className="build-modal__roster">
          {roster.map((group) => (
            <UnitRosterGroup
              key={group.key}
              group={group}
              building={buildings.find((b) => b.printedName === group.heading)}
              race={race}
              color={color}
              leaderSlug={leaderSlug}
            />
          ))}
          {roster.length === 0 && (
            <p className="build-modal__empty">No unit roster for this race.</p>
          )}
        </div>
      </div>
    </>
  )
}

/**
 * `LegacyCostReadout` LIVED HERE and is deleted (maintainer: *"the Research Technology Inventory
 * UI... still uses the old icons for technology card cost — we should unify this so it uses the
 * same system / layout as when opening the inventory manually"*).
 */

/**
 * One purchasable tile (building, module, or base): the flat `<ImageTile>` plus its printed
 * name/cost, and its `<inPlay>/<total>` — modules and base carry one; buildings don't, so
 * callers simply omit `inPlay` there and `<InPlayCount>` renders nothing.
 */
function PurchaseTile({
  label,
  cost,
  src,
  kind,
  buildingDefId,
  moduleDefId,
  color,
  inPlay,
  level,
  lockedHint,
}: {
  label: string
  cost?: ResourceCost
  src: string
  kind: 'building' | 'module' | 'base'
  buildingDefId?: string
  moduleDefId?: { race: Race; type: ModuleType }
  color: string
  inPlay?: InPlayTotal
  /** `kind: 'building'` only. */
  level?: { built: number; max: number; next?: number }
  /**
   * Why nothing is left to buy (a building at its highest level, a module with every token
   * built). Greys the tile out and hides its price. Never read off `legal`.
   */
  lockedHint?: string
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
        locked={lockedHint !== undefined}
        hint={lockedHint}
      />
      {level && <BuildingLevel {...level} />}
      {lockedHint === undefined && cost && <CostReadout cost={cost} />}
    </div>
  )
}

/**
 * Page 2 — Buildings (top) and Modules.
 *
 * The old rule — "the tile list is `legal`'s currently-offered `PurchaseBuildingOrModule`s,
 * NEVER the catalog" — meant a maxed building track, or a module type with none currently
 * purchasable, simply never appeared.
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
        {/* See `BuildOverlay.css`'s own comment on `.build-modal__unit-grid--buildings`. */}
        <div className="build-modal__unit-grid build-modal__unit-grid--buildings">
          {buildingRoster.map((building) => {
            const file = buildingMarkerFileForLevel(building.printedName, building.level)
            // Processed FRONT-FACE crop (`buildingMarkerFrontArt`) — this is the flat 2D tile,
            // the same art family `TrackTab` already uses for the same reason.
            const src = file ? buildingMarkerFrontArt(leaderSlug, file) : ''
            return (
              <PurchaseTile
                key={building.printedName}
                kind="building"
                buildingDefId={building.buildingDefId}
                label={building.printedName}
                cost={building.cost}
                level={{
                  built: building.builtLevel,
                  max: building.maxLevel,
                  next: building.maxed ? undefined : building.level,
                }}
                lockedHint={
                  inventoryBuildingDraggability({ maxed: building.maxed }).draggable
                    ? undefined
                    : 'Highest level'
                }
                src={src}
                color={color}
              />
            )
          })}
          {buildingRoster.length === 0 && (
            <p className="build-modal__empty">No buildings for this race.</p>
          )}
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
            // `buildingMarkerFrontArt`, not the raw scan.
            const src = file
              ? moduleBaseFrontCropRect(leaderSlug, file)
                ? moduleMarkerFrontArt(leaderSlug, file)
                : moduleMarkerArt(leaderSlug, file)
              : ''
            const inPlay = moduleInPlayTotal(catalog, localPlayer, offer.race, offer.type)
            return (
              <PurchaseTile
                key={key}
                kind="module"
                moduleDefId={offer}
                label={MODULE_DISPLAY_NAME[offer.type]}
                cost={offer.cost}
                src={src}
                color={color}
                inPlay={inPlay}
                lockedHint={inventoryModuleDraggability(inPlay).draggable ? undefined : 'All built'}
              />
            )
          })}
          {moduleRoster.length === 0 && (
            <p className="build-modal__empty">No modules for this race.</p>
          )}
        </div>
      </div>
    </>
  )
}

/** Page 3 — Base. */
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
  // Base's `<inPlay>/<total>` — the worker/transport/base maximums live in
  // `Catalog.raceBuildComponentCounts`, the in-play counterpart in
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

/**
 * A resource-cost readout matching the doc's exact wording — "N conquest point(s) — M
 * mineral(s), K gas". Deliberately plain text, not a purchasable tile's cost-line glyphs/icons:
 * those live inside a tile's cost line, and this isn't one.
 */
function strategyCostLine(cost: ResourceCost, conquestPoints: number): string {
  const cp = `${conquestPoints} conquest point${conquestPoints === 1 ? '' : 's'}`
  const mineral = `${cost.crystal} mineral${cost.crystal === 1 ? '' : 's'}`
  const gas = `${cost.gas} gas`
  return `${cp} for ${mineral} and ${gas}`
}

/**
 * The Strategy page: Industrial Strategy buys nothing and has no discount — a flat cost for one
 * conquest point.
 */
function StrategyPage() {
  const payment = useIndustrialStrategyPayment()
  const canDecline = useCanDeclineStrategyChoice()
  const staged = useBuildStagingStore((s) => s.staged)

  if (!payment) {
    return (
      <div className="build-modal__units">
        <h3 className="build-modal__subtitle">Strategy</h3>
        <p className="build-modal__empty">Nothing to choose right now.</p>
      </div>
    )
  }

  const { cost, conquestPoints } = payment

  async function handlePay() {
    const outcome = await submitUseIndustrialStrategyPayment(staged, cost)
    if (outcome.kind === 'ok' && outcome.spent)
      useBuildStagingStore.getState().consume(outcome.spent)
  }

  return (
    <div className="build-modal__units">
      <h3 className="build-modal__subtitle">Strategy</h3>
      <p className="build-modal__strategy-tile">{strategyCostLine(cost, conquestPoints)}</p>
      <div className="build-modal__strategy-actions">
        <button
          type="button"
          className="build-modal__strategy-pay"
          onClick={() => void handlePay()}
        >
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
 * Page 4 — Technology. Reached only from a Research order's own `TECHNOLOGY` step
 * (`overlayPageForFrame`), never from a Build order.
 *
 * An already-purchased technology, or one whose prerequisites aren't met, simply never appears —
 * because the server never offered it.
 */
function TechnologyPage({ color }: { color: string }) {
  const offers = useTechnologiesOnOffer()
  return (
    <div className="build-modal__units">
      <h3 className="build-modal__subtitle">Technology</h3>
      <p className="build-modal__hint-line">Buy one: stage it, pay, drag it out.</p>
      <div className="build-modal__unit-grid build-modal__unit-grid--cards">
        {offers.map((offer) => (
          <div className="build-purchase-tile" key={offer.techName}>
            <TechnologyTile techName={offer.techName} color={color} />
            {offer.cost && <CostReadout cost={offer.cost} />}
          </div>
        ))}
        {offers.length === 0 && <p className="build-modal__empty">No technology available.</p>}
      </div>
    </div>
  )
}

/**
 * The card-funded technology purchase — Technological Advance and its family. Visually
 * `TechnologyPage`, deliberately: it is the same tiles, the same Staging area, the same worker
 * payment and the same drag-out-to-submit release.
 */
function CardFundedTechnologyPage({ color }: { color: string }) {
  const offers = useCardFundedTechnologiesOnOffer()
  return (
    <div className="build-modal__units">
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
 * The card-funded Buildings/Modules purchase — Base Construction and Brilliant Engineering.
 *
 * The price beside each tile is that offer's own resolution payment (`offer.price`) — never a
 * catalog cost, and never a discount computed here.
 */
function CardFundedBuildingOrModulePage({
  color,
  leaderSlug,
}: {
  color: string
  leaderSlug: LeaderSlug
}) {
  const offers = useCardFundedBuildingOrModulesOnOffer()
  const buildingsCatalog = useGameStore((s) => s.catalog.buildings)
  return (
    <div className="build-modal__units">
      <div className="build-modal__unit-grid">
        {offers.map((offer) => {
          if (offer.upgrade['@kind'] === 'Building') {
            const buildingDefId = offer.upgrade.id
            const entry = buildingsCatalog[buildingDefId]
            const file = entry
              ? buildingMarkerFileForLevel(entry.printedName, entry.level)
              : undefined
            const src = file ? buildingMarkerFrontArt(leaderSlug, file) : ''
            return (
              <PurchaseTile
                key={`building:${buildingDefId}`}
                kind="building"
                buildingDefId={buildingDefId}
                label={entry?.printedName ?? buildingDefId}
                level={
                  entry && {
                    built: entry.level - 1,
                    max: maxBuildingLevel(buildingsCatalog, entry),
                    next: entry.level,
                  }
                }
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
        {offers.length === 0 && <p className="build-modal__empty">Nothing on offer.</p>}
      </div>
    </div>
  )
}

/** Page 3 — Technology, the Inventory's browsable catalogue. */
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
            Technology deck not visible.
          </p>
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
            <p className="build-modal__empty">Your technology deck is empty.</p>
          )}
        </div>
      )}
    </div>
  )
}

/** The end of a long name gives way on a phone. */
const TAB_LABEL: Record<InventoryPage, ReactNode> = {
  UNITS: 'Units',
  UPGRADES: (
    <>
      Buildings<span className="build-modal__tab-more"> and modules</span>
    </>
  ),
  TECHNOLOGY_INVENTORY: (
    <>
      Tech<span className="build-modal__tab-more">nology</span>
    </>
  ),
}
const NEXT_LABEL: Partial<Record<OverlayPage, string>> = {
  UNITS: 'Next: Upgrades',
  UPGRADES: 'Next: Base',
  BASE: 'Finish',
}
const NEXT_HINT: Partial<Record<OverlayPage, string>> = {
  UNITS: 'This step: workers, transports, units.',
  UPGRADES: 'This step: one building, one module.',
  BASE: 'This step: one base.',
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
  const endingDrawsEventCard = useEndingDrawsEventCard()
  const specialOrderInfo = useBuildSpecialOrderInfo()

  // Mock mode, and live mode with no page derived yet (never opened a BuildFrame, or one just
  // closed and the overlay hasn't re-rendered as closed yet) both render page 1 — composing the
  // cart is a client-only action unaffected by legality either way.
  const effectivePage = live && page !== null ? page : 'UNITS'
  // The Strategy page isn't a Build/Research step at all — it has no Next-step button
  // (Regrouping has no PassBuildStep/PassResearchStep equivalent) and its own title, so it's
  // special-cased here rather than falling through the generic Build chrome below.
  const isStrategy = effectivePage === 'STRATEGY'
  const technologyPage = effectivePage === 'TECHNOLOGY'
  // The one page not selected by `OverlayPage`.
  const cardFundedOffers = useCardFundedTechnologiesOnOffer()
  const cardFundedPage = live && page === null && cardFundedOffers.length > 0
  // `cardFundedPage`'s exact sibling, one command over — Base Construction/ Brilliant
  // Engineering.
  const cardFundedUpgradeOffers = useCardFundedBuildingOrModulesOnOffer()
  const cardFundedUpgradesPage =
    live && page === null && !cardFundedPage && cardFundedUpgradeOffers.length > 0
  const eventCard = useEventCardPlayStore((s) => s.selectedCardId)
  const eventCardName = useGameStore((s) =>
    eventCard === null ? undefined : s.catalog.cards[eventCard]?.name,
  )

  // The Inventory's own three fixed, freely-browsable pages (`hud/build/inventoryNav.ts`).
  const [inventoryPage, setInventoryPage] = useState<InventoryPage>(
    () => inventorySeedForOverlayPage(page) ?? 'UNITS',
  )
  const prevOverlayPageRef = useRef(page)
  useEffect(() => {
    const prev = prevOverlayPageRef.current
    prevOverlayPageRef.current = page
    setInventoryPage((current) => reconcileInventoryPage(prev, page, current))
  }, [page])
  const inventoryContentPage: InventoryPage = live ? inventoryPage : 'UNITS'
  const showInventory = !isStrategy && !technologyPage && !cardFundedPage && !cardFundedUpgradesPage
  const showingTechnologyInventory =
    showInventory && inventoryContentPage === 'TECHNOLOGY_INVENTORY'

  return (
    <div className="build-modal">
      <h2 className="build-modal__title">
        {isStrategy
          ? 'Strategy'
          : technologyPage
            ? 'Research'
            : cardFundedPage || cardFundedUpgradesPage
              ? (eventCardName ?? 'Event card')
              : 'Inventory'}
      </h2>
      {live && showInventory && (
        <div className="build-modal__tabs" role="tablist" aria-label="Inventory pages">
          {INVENTORY_PAGES.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={p === inventoryContentPage}
              className="build-modal__tab"
              aria-label={INVENTORY_PAGE_LABEL[p]}
              onClick={() => setInventoryPage(p)}
            >
              {TAB_LABEL[p]}
            </button>
          ))}
        </div>
      )}

      {/*
       * `specialOrderInfo` shares `useOverlayPage`'s own "own order only" guard
       * (`buildStepFlow.ts`'s `buildSpecialOrderInfo`), so this can never disagree with which
       * BuildFrame the rest of the overlay is reading.
       */}
      {live && specialOrderInfo?.special && (
        <p className="build-modal__special-order-hint">
          {specialOrderInfo.special === 'STRATEGIC_AREA'
            ? 'Special order, you control the strategic area: '
            : 'Special order: '}
          {specialOrderInfo.discountUsed
            ? 'discount used.'
            : '1 mineral or gas off, once. Not for workers.'}
        </p>
      )}

      {(cardFundedPage || cardFundedUpgradesPage) && (
        <div className="build-modal__event-card">
          <p className="build-modal__hint-line">
            Buy one at this price: stage it, pay, drag it out.
          </p>
          {eventCard !== null && (
            <button type="button" className="build-modal__back" onClick={backToEventCards}>
              {LABEL_CANCEL_TARGETING}
            </button>
          )}
        </div>
      )}

      {/*
       * THE PANEL'S ONE SCROLL CONTAINER, and it wraps the PAGES ONLY. An earlier pass put the
       * scroll on `.build-modal` itself, which did make the page scroll as one — and took the
       * titles above and the arrows/Next-step below with it, since they are siblings of the
       * pages inside that same box.
       */}
      <div className="build-modal__page-scroll">
        {cardFundedPage && <CardFundedTechnologyPage color={color} />}
        {cardFundedUpgradesPage && (
          <CardFundedBuildingOrModulePage color={color} leaderSlug={leaderSlug} />
        )}
        {isStrategy && <StrategyPage />}
        {technologyPage && <TechnologyPage color={color} />}
        {showInventory && inventoryContentPage === 'UNITS' && (
          <UnitsPage
            race={race}
            color={color}
            leaderSlug={leaderSlug}
            tracks={tracks}
            raceCosts={raceCosts}
          />
        )}
        {showInventory && inventoryContentPage === 'UPGRADES' && (
          <>
            <BuildingsModulesPage
              race={race}
              color={color}
              leaderSlug={leaderSlug}
              tracks={tracks}
            />
            <div className="build-modal__divider" />
            <BasePage race={race} color={color} leaderSlug={leaderSlug} raceCosts={raceCosts} />
          </>
        )}
        {showingTechnologyInventory && <TechnologyInventoryPage color={color} />}
      </div>
      {/* Live-only — mock mode has no PassBuildStep to submit, so no button exists there at all. */}
      {live &&
        !isStrategy &&
        !cardFundedPage &&
        !cardFundedUpgradesPage &&
        (technologyPage || canPassBuild) && (
          <div className="build-modal__next-step">
            <p
              className={`build-modal__next-step-hint${endingDrawsEventCard ? ' build-modal__next-step-hint--warn' : ''}`}
            >
              {technologyPage
                ? 'Skipping ends this Research order.'
                : endingDrawsEventCard
                  ? 'Build something, or you draw an Event card.'
                  : NEXT_HINT[effectivePage]}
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
              {technologyPage ? 'Skip and finish' : NEXT_LABEL[effectivePage]}
            </button>
          </div>
        )}
    </div>
  )
}
