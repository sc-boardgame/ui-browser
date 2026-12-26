// @vitest-environment jsdom
/** The build panel's title names what it is showing. */
import { NO_PAYMENT } from 'sc-console/core'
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
import { cardId, planetId } from '../../engine/types'
import type { BuildingTrack, RaceBuildCosts, ResourceCardState } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { PopLayerProvider } from '../common/PopLayer'
import { BuildingModal } from './BuildingModal'
import { useBuildStore } from './buildStore'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const BUILD_ORDER = { owner: 'p1', type: 'BUILD' as const, special: false, index: 0 }
const RESEARCH_ORDER = { owner: 'p1', type: 'RESEARCH' as const, special: false, index: 0 }

const MINERAL_CARD: ResourceCardId = {
  '@kind': 'AreaResourceCardId',
  planet: 'tarsonis',
  areaIndex: 0,
}
const GAS_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 1 }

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
  return {
    id,
    planetId: planetId('tarsonis'),
    areaIndex: 0,
    type,
    value: 0,
    art: '',
    workersPlaced: 0,
  }
}

function buildView(step = 'UPGRADES'): WirePlayerView {
  const frame = {
    '@kind': 'BuildFrame',
    step,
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

function researchView(step = 'TECHNOLOGY'): WirePlayerView {
  const frame = {
    '@kind': 'ResearchFrame',
    step,
    order: RESEARCH_ORDER,
    planet: 'tarsonis',
    purchasedCombatDeckCards: [],
  }
  return { player: 'p1', state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
}

/** Mirrors `buildStepFlow.test.ts`'s `regroupingFrame` fixture. */
function regroupingFrame(step: string, over: Record<string, unknown> = {}) {
  return {
    '@kind': 'RegroupingFrame',
    step,
    owesDiscard: [],
    pendingStrategyChoices: ['p1'],
    ...over,
  }
}

function frameView(frame: Record<string, unknown>): WirePlayerView {
  return { player: 'p1', state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
}

/** Mirrors `buildStepFlow.test.ts`'s `industrialStrategyLegal` fixture exactly. */
const industrialStrategyLegal = (): Command[] =>
  [
    { '@type': 'UseIndustrialStrategy', player: 'p1', card: 5, payment: NO_PAYMENT },
  ] as unknown as Command[]

const purchaseTech = (
  techName: string,
  payment: { key: ResourceCardId; value: number }[],
): Command =>
  cmd({ '@type': 'PurchaseTechnology', player: 'p1', order: RESEARCH_ORDER, techName, payment })

const fundedTech = (
  techName: string,
  payment: { key: ResourceCardId; value: number }[] = [],
): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [7],
    resolutions: [
      {
        key: 7,
        value: { '@kind': 'PurchaseTechnologyChoice', techName, payment, addOneToHand: false },
      },
    ],
  })

const TRACKS: BuildingTrack[] = []
const RACE_COSTS: RaceBuildCosts = {
  worker: { crystal: 1, gas: 0 },
  transport: { crystal: 1, gas: 0 },
  base: { crystal: 2, gas: 0 },
}

let container: HTMLDivElement
let root: Root

function render(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <BuildingModal
          race="terran"
          color="#fff"
          leaderSlug="jimraynor"
          tracks={TRACKS}
          raceCosts={RACE_COSTS}
        />
      </PopLayerProvider>,
    )
  })
}

function seed(view: WirePlayerView, legal: Command[]): void {
  useLiveStore.getState().setProjection(view, index())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

const title = () => container.querySelector('.build-modal__title')!

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useLiveStore.getState().clear()
  useBuildStore.setState({ items: [] })
  setLiveSession(null)
  useGameStore.setState((s) => ({
    catalog: {
      ...s.catalog,
      cards: {
        ...s.catalog.cards,
        [cardId(31)]: { id: cardId(31), name: 'Stim Packs' },
      },
      technologyCardIds: { 'Stim Packs': cardId(31) },
    },
    localPlayer: {
      ...s.localPlayer,
      resourceCards: [
        resourceCard('res-tarsonis-1', 'crystal'),
        resourceCard('res-tarsonis-2', 'gas'),
      ],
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

describe('BuildingModal — the panel title says what the panel is', () => {
  it('"Inventory" in mock mode', () => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    render()

    expect(title().textContent).toBe('Inventory')
  })

  it('"Inventory" with no order open', () => {
    render() // beforeEach already cleared the live store — nothing seeded

    expect(title().textContent).toBe('Inventory')
  })

  it('"Inventory" during a Build order', () => {
    seed(buildView('UPGRADES'), [])
    render()

    expect(title().textContent).toBe('Inventory')
  })

  it('"Inventory" on its Technology page too', () => {
    render()
    act(() =>
      (container.querySelector('[role="tab"][aria-label="Technology"]') as HTMLElement).click(),
    )

    expect(title().textContent).toBe('Inventory')
  })

  it('"Strategy" for Industrial Strategy', () => {
    seed(frameView(regroupingFrame('DESTROY_BASES_AND_TRANSPORTS')), industrialStrategyLegal())
    render()

    expect(title().textContent).toBe('Strategy')
  })

  it('"Research" during a Research order', () => {
    seed(researchView('TECHNOLOGY'), [
      purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }]),
    ])
    render()

    expect(title().textContent).toBe('Research')
  })

  it('"Event card" when an event card pays', () => {
    seed(frameView(regroupingFrame('PLAY_EVENT_CARDS', { pendingStrategyChoices: [] })), [
      fundedTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }]),
    ])
    render()

    expect(title().textContent).toBe('Event card')
  })
})
