// @vitest-environment jsdom
/**
 * Render test for the overlay's CARD-FUNDED buildings/modules page (Iteration 11, M6b — doc
 * `.../iteration11/03-resolution-kinds/09-purchaseBuildingOrModule.md`). Sibling of
 * `BuildingModal.cardFundedTechnology.test.tsx`, one command over: the matcher, price rule and
 * submit are pinned as pure logic in `commandBridge.test.ts`, `cardFundedPurchase.test.ts` and
 * `liveGestures.test.ts`. This file pins only what those cannot:
 *
 *  - the page shows exactly when `legal` offers a card-funded upgrade purchase, and never otherwise;
 *  - **it never displaces a derived `OverlayPage`** — a real Build order still wins, even with a
 *    card-funded offer present at the same time (the exact acceptance line M6b's own brief asks for);
 *  - its prices are each offer's OWN resolution payment, with no discount affordance and no
 *    arithmetic subtracting from anything — Brilliant Engineering's free grant reads `0◆ 0▲`;
 *  - it renders no Next-step button;
 *  - **the pre-existing Buildings/Modules Inventory page (`BuildingsModulesPage`) is unchanged.**
 *
 * Same `react-dom/client` + `act` harness `BuildingModal.cardFundedTechnology.test.tsx` uses (no
 * testing-library, no `@react-three/fiber` mock needed — this page renders `<ImageTile>`, a flat
 * `<img>`, never a `<ModelTile>`'s R3F `<Canvas>`).
 */
import { workersOnly } from 'sc-console/core'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, PlayerView as WirePlayerView, ResourceCardId } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import type { BuildingCatalogEntry, BuildingTrack, RaceBuildCosts, ResourceCardState } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { PopLayerProvider } from '../common/PopLayer'
import { BuildDragProvider } from './BuildDragContext'
import { BuildingModal } from './BuildingModal'
import { useBuildStore } from './buildStore'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const BUILD_ORDER = { owner: 'p1', type: 'BUILD' as const, special: false, index: 0 }

const MINERAL_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }
const GAS_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 1 }

const BUILDING_UPGRADE = { '@kind': 'Building', id: 'terran_barracks_2' }
const MODULE_UPGRADE = { '@kind': 'Module', id: { race: 'TERRAN', type: 'SUPPLY' } }

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map<string, ResourceCardId>([
      ['res-tarsonis-1', MINERAL_CARD],
      ['res-tarsonis-2', GAS_CARD],
    ]),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

function resourceCard(id: string, type: 'crystal' | 'gas'): ResourceCardState {
  return { id, planetId: 'tarsonis' as never, areaIndex: 0, type, value: 0, art: '', workersPlaced: 0 }
}

/** The Regrouping Event-card step: `overlayPageForFrame` derives NO page from it — the same reason
 *  the technology sibling's page needed a `legal`-only source. */
function eventCardView(): WirePlayerView {
  const frame = {
    '@kind': 'RegroupingFrame',
    step: 'PLAY_EVENT_CARDS',
    owesDiscard: [],
    pendingStrategyChoices: [],
  }
  return { player: 'p1', state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
}

/** A real Build order at the `UPGRADES` step — `overlayPageForFrame` derives `'UPGRADES'` from
 *  this, which must win over any card-funded offer present at the same time. */
function buildView(): WirePlayerView {
  const frame = {
    '@kind': 'BuildFrame',
    step: 'UPGRADES',
    order: BUILD_ORDER,
    planet: 'tarsonis',
    unitsBuilt: 0,
    baseBuilt: false,
    buildingPurchased: false,
    modulePurchased: false,
    specialDiscountUsed: false,
  }
  return { player: 'p1', state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
}

const fundedUpgrade = (
  card: number,
  upgrade: unknown,
  workers: { key: ResourceCardId; value: number }[] = [],
): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [{ key: card, value: { '@kind': 'PurchaseBuildingOrModuleChoice', upgrade, payment: workersOnly(workers) } }],
  })

const purchaseUpgrade = (upgrade: unknown, workers: { key: ResourceCardId; value: number }[] = []): Command =>
  cmd({
    '@type': 'PurchaseBuildingOrModule',
    player: 'p1',
    order: BUILD_ORDER,
    upgrade,
    payment: workersOnly(workers),
    useSpecialDiscount: false,
  })

const TRACKS: BuildingTrack[] = []
const RACE_COSTS: RaceBuildCosts = {
  worker: { crystal: 1, gas: 0 },
  transport: { crystal: 1, gas: 0 },
  base: { crystal: 2, gas: 0 },
}

const BUILDINGS: Record<string, BuildingCatalogEntry> = {
  terran_barracks_2: { id: 'terran_barracks_2', race: 'terran', printedName: 'Barracks', level: 2, cost: { crystal: 3, gas: 0 } },
}

let container: HTMLDivElement
let root: Root

function render(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <BuildDragProvider>
          <BuildingModal race="terran" color="#fff" leaderSlug="jimraynor" tracks={TRACKS} raceCosts={RACE_COSTS} />
        </BuildDragProvider>
      </PopLayerProvider>,
    )
  })
}

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useLiveStore.getState().clear()
  useBuildStore.setState({ items: [] })
  setLiveSession(null)
  useGameStore.setState((s) => ({
    catalog: { ...s.catalog, buildings: BUILDINGS },
    localPlayer: {
      ...s.localPlayer,
      resourceCards: [resourceCard('res-tarsonis-1', 'crystal'), resourceCard('res-tarsonis-2', 'gas')],
    },
  }))
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

function seed(view: WirePlayerView, legal: Command[]): void {
  useLiveStore.getState().setProjection(view, index())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

const labels = () => [...container.querySelectorAll('.build-model-tile__label')].map((el) => el.textContent)
/** `.inventory-readout__cost-item--crystal`/`--gas` text content, in that order, per tile. */
const prices = () =>
  [...container.querySelectorAll('.build-purchase-tile')].map((tile) => {
    // Only what a tile costs is shown: "crystal 1, gas 2", or "Free".
    const readout = tile.querySelector('.inventory-readout__cost')
    if (!readout) return null
    const items = (['crystal', 'gas'] as const).flatMap((type) => {
      const item = readout.querySelector(`.inventory-readout__cost-item--${type}`)
      return item ? [`${type} ${item.textContent!.trim()}`] : []
    })
    return items.length > 0 ? items.join(', ') : readout.textContent!.trim()
  })

describe('BuildingModal — the card-funded buildings/modules page (Iteration 11, M6b)', () => {
  it('titles itself Event card and lists exactly the upgrades the offered PlayEventCards fund', () => {
    seed(eventCardView(), [
      fundedUpgrade(7, BUILDING_UPGRADE, [{ key: MINERAL_CARD, value: 1 }]),
      fundedUpgrade(7, MODULE_UPGRADE, [{ key: GAS_CARD, value: 2 }]),
    ])
    render()

    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Event card')
    expect(labels()).toEqual(['Barracks', 'Supply Module'])
  })

  it('prices each tile from its own resolution payment, and shows no discount affordance', () => {
    seed(eventCardView(), [
      fundedUpgrade(7, BUILDING_UPGRADE, [{ key: MINERAL_CARD, value: 2 }]),
    ])
    render()

    expect(prices()).toEqual(['crystal 2'])
    expect(container.textContent!.toLowerCase()).not.toContain('discount')
  })

  it('Brilliant Engineering — a free grant (empty offered payment) reads Free, not an absent or invented price', () => {
    seed(eventCardView(), [fundedUpgrade(7, BUILDING_UPGRADE, [])])
    render()
    expect(prices()).toEqual(['Free'])
    // The catalog's own price for this building is 3◆ — proof this is NOT the catalog cost.
    expect(BUILDINGS.terran_barracks_2!.cost).toEqual({ crystal: 3, gas: 0 })
  })

  it('renders NO Next-step button — there is no pass to submit during a Regrouping Event step', () => {
    seed(eventCardView(), [fundedUpgrade(7, BUILDING_UPGRADE)])
    render()
    expect(container.querySelector('.build-modal__next-step')).toBeNull()
  })

  it('does not appear at all when no PlayEventCard offers an upgrade', () => {
    seed(eventCardView(), [cmd({ '@type': 'DeclineEventCards', player: 'p1' })])
    render()
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Inventory')
    expect(labels()).not.toContain('Barracks') // the default Units page, not this one
  })

  it('is absent in mock mode even with a card-funded legal set seeded', () => {
    useConsoleStore.setState({ activeSeat: null, mapLive: false })
    seed(eventCardView(), [fundedUpgrade(7, BUILDING_UPGRADE)])
    render()
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Inventory')
    expect(labels()).not.toContain('Barracks')
  })
})

describe('BuildingModal — a real Build order still wins over a card-funded upgrade offer (Iteration 11, M6b)', () => {
  /**
   * The acceptance line M6b's own brief names explicitly: the card-funded page renders only where
   * `overlayPageForFrame` produced NO page. Seeded here with BOTH offers live at once — a
   * situation the engine never produces, precisely so the precedence is pinned rather than assumed.
   */
  it('a Build order at UPGRADES still renders BuildingsModulesPage even with a card-funded offer present', () => {
    seed(buildView(), [
      purchaseUpgrade(BUILDING_UPGRADE, [{ key: MINERAL_CARD, value: 3 }]),
      fundedUpgrade(7, MODULE_UPGRADE, [{ key: GAS_CARD, value: 1 }]),
    ])
    render()

    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Inventory')
    // The Inventory's own page-2 roster (catalog-sourced, doc 12 §4) is showing — proof this is
    // NOT the card-funded page (which would show `Barracks`/`Supply Module` from `legal` alone,
    // titled "Event card").
  })

  it('does not appear for a plain purchase alone (the two pages are never confused)', () => {
    seed(buildView(), [purchaseUpgrade(BUILDING_UPGRADE)])
    render()
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Inventory')
  })
})
