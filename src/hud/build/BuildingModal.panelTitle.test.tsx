// @vitest-environment jsdom
/**
 * Pins the fix for the stale "Build" panel title (`13-build-modal.md` §13.26 — see the doc comment
 * on `BuildingModal`'s title JSX for the full account of why this is a NEW element, not a rewrite
 * of the pre-existing, widely-pinned `.build-modal__title` fallback string).
 *
 * **Why this lives in its own file rather than extending one of the five pre-existing ones.** Every
 * pre-existing `BuildingModal.*.test.tsx` file that queries `.build-modal__title` already pins that
 * element's exact `textContent` for its own scenario ('Build'/'Research'/'Strategy'/'Technology'/
 * 'Event card') — this iteration's bar forbids editing any of them, and the fix deliberately leaves
 * every one of those assertions passing unchanged (proven collectively by the full suite still being
 * green). What none of them pins is the NEW `.build-modal__panel-title` element this fix adds, and
 * that it appears in exactly the states doc 12 calls "the Inventory" and nowhere else — that is this
 * file's whole job, one case per reachable state:
 *
 *  - mock mode (the exact scenario `docs/agents/tasks/iteration6/live-verification.md` §3b caught
 *    live: button says Inventory, panel said only "Build");
 *  - live mode with no order open at all;
 *  - live mode with a REAL Build order active (the panel is showing more than just a bare catalogue
 *    here — it's still correctly part of "the Inventory" per doc 12 §1.2's seed/deviate policy, so
 *    the new label appears here too, alongside the still-meaningful "Build" caption);
 *  - live mode on the Inventory's own third page (Technology-inventory) — the label appears there
 *    too, since it's still one of the Inventory's three pages, and the existing "Technology" caption
 *    is untouched;
 *  - and, on the three full-takeover pages that are NOT the Inventory (Strategy, the Research
 *    order's own Technology page, the card-funded Event-card page) — the label is deliberately
 *    ABSENT, and each page's own existing caption is unchanged verbatim.
 */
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

const MINERAL_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }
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
  return { id, planetId: planetId('tarsonis'), areaIndex: 0, type, value: 0, art: '', workersPlaced: 0 }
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
  [{ '@type': 'UseIndustrialStrategy', player: 'p1', card: 5, payment:NO_PAYMENT }] as unknown as Command[]

const purchaseTech = (techName: string, payment: { key: ResourceCardId; value: number }[]): Command =>
  cmd({ '@type': 'PurchaseTechnology', player: 'p1', order: RESEARCH_ORDER, techName, payment })

const fundedTech = (techName: string, payment: { key: ResourceCardId; value: number }[] = []): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [7],
    resolutions: [{ key: 7, value: { '@kind': 'PurchaseTechnologyChoice', techName, payment, addOneToHand: false } }],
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
        <BuildingModal race="terran" color="#fff" leaderSlug="jimraynor" tracks={TRACKS} raceCosts={RACE_COSTS} />
      </PopLayerProvider>,
    )
  })
}

function seed(view: WirePlayerView, legal: Command[]): void {
  useLiveStore.getState().setProjection(view, index())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

const panelTitle = () => container.querySelector('.build-modal__panel-title')
const title = () => container.querySelector('.build-modal__title')!
const nextPageButton = () => container.querySelector('[aria-label="Next Inventory page"]') as HTMLButtonElement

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

describe('BuildingModal — the panel title fix: a new, primary "Inventory" label', () => {
  it('appears in mock mode — the exact scenario the live-verification screenshot caught (button: Inventory, panel: bare "Build")', () => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    render()

    expect(panelTitle()?.textContent).toBe('Inventory')
    expect(title().textContent).toBe('Build') // unchanged — pinned elsewhere too; not rewritten here
  })

  it('appears in live mode with no order open at all', () => {
    render() // beforeEach already cleared the live store — nothing seeded

    expect(panelTitle()?.textContent).toBe('Inventory')
    expect(title().textContent).toBe('Build')
  })

  it('appears in live mode with a REAL Build order active on the Inventory\'s default page', () => {
    seed(buildView('UPGRADES'), [])
    render()

    expect(panelTitle()?.textContent).toBe('Inventory')
    expect(title().textContent).toBe('Build') // the Build-order meaning is preserved as a caption
  })

  it('appears alongside the unchanged "Technology" caption on the Inventory\'s own third page', () => {
    render()
    act(() => {
      nextPageButton().click()
      nextPageButton().click()
    })

    expect(panelTitle()?.textContent).toBe('Inventory')
    expect(title().textContent).toBe('Technology')
  })

  it('is ABSENT on the Strategy page (Industrial Strategy is not the Inventory), whose own title is untouched', () => {
    seed(frameView(regroupingFrame('DESTROY_BASES_AND_TRANSPORTS')), industrialStrategyLegal())
    render()

    expect(panelTitle()).toBeNull()
    expect(title().textContent).toBe('Strategy')
  })

  it('is ABSENT on the Research order\'s own Technology page, whose own title is untouched', () => {
    seed(researchView('TECHNOLOGY'), [purchaseTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }])])
    render()

    expect(panelTitle()).toBeNull()
    expect(title().textContent).toBe('Research')
  })

  it('is ABSENT on the card-funded Event-card page, whose own title is untouched', () => {
    seed(frameView(regroupingFrame('PLAY_EVENT_CARDS', { pendingStrategyChoices: [] })), [
      fundedTech('Stim Packs', [{ key: MINERAL_CARD, value: 1 }]),
    ])
    render()

    expect(panelTitle()).toBeNull()
    expect(title().textContent).toBe('Event card')
  })
})
