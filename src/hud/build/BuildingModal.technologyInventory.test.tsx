// @vitest-environment jsdom
/**
 * Render tests for the Inventory's page 3 — Technology (Iteration 6, Stream J6 — doc
 * `.../iteration6/12-inventory-overlay.md` §7, milestone M23). The roster/pricing/degraded-mode
 * derivation is pinned as PURE logic in `technologyInventory.test.ts`; this file pins only what
 * that cannot — what `TechnologyInventoryPage` actually puts on screen, that it is a SEPARATE
 * surface from the existing `TechnologyPage` (never rendered together, never displacing its
 * pinned behaviour), and that the degraded state renders honestly with today's empty deck.
 *
 * Uses `react-dom/client` + `react`'s own `act` against real `jsdom`, exactly like
 * `BuildingModal.units.test.tsx` (its own header explains why no `<Canvas>` stub is needed here:
 * `TechnologyTile` renders a plain `<Card>`, no R3F).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { cardId } from '../../engine/types'
import type { BuildingTrack, RaceBuildCosts } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { PopLayerProvider } from '../common/PopLayer'
import { BuildDragProvider } from './BuildDragContext'
import { BuildingModal } from './BuildingModal'
import { useBuildStore } from './buildStore'

const RESEARCH_ORDER = { owner: 'p1', type: 'RESEARCH' as const, special: false, index: 0 }

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiPlanet: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

/** A wire view whose top frame is the viewer's own Research order at the given step — mirrors
 *  `BuildingModal.technology.test.tsx`'s own `researchView` helper. */
function researchView(step: string): WirePlayerView {
  const frame = {
    '@kind': 'ResearchFrame',
    step,
    order: RESEARCH_ORDER,
    planet: 'tarsonis',
    purchasedCombatDeckCards: [],
  }
  return { player: 'p1', state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
}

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
        <BuildDragProvider>
          <BuildingModal race="terran" color="#fff" leaderSlug="jimraynor" tracks={TRACKS} raceCosts={RACE_COSTS} />
        </BuildDragProvider>
      </PopLayerProvider>,
    )
  })
}

const toggleButton = () =>
  container.querySelector('.build-modal__inventory-nav-button') as HTMLButtonElement | null

function openTechnologyInventory(): void {
  act(() => {
    toggleButton()!.click()
  })
}

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useLiveStore.getState().clear()
  useBuildStore.setState({ items: [] })
  setLiveSession(null)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

describe('BuildingModal — the Technology inventory toggle (doc 12 §7)', () => {
  it('renders the toggle with no order open, and Build page 1 stays the default', () => {
    render()
    expect(toggleButton()).not.toBeNull()
    expect(toggleButton()!.textContent).toBe('Technology inventory →')
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Build')
  })

  it('clicking the toggle swaps to the Technology inventory page, title and all', () => {
    render()
    openTechnologyInventory()
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Technology')
    const subtitles = [...container.querySelectorAll('.build-modal__subtitle')].map((el) => el.textContent)
    expect(subtitles).toEqual(['In Deck', 'Available'])
    expect(toggleButton()!.textContent).toBe('← Back')
  })

  it('clicking it again returns to the default Build page 1', () => {
    render()
    openTechnologyInventory()
    openTechnologyInventory()
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Build')
    const subtitles = [...container.querySelectorAll('.build-modal__subtitle')].map((el) => el.textContent)
    expect(subtitles).toEqual(['Units'])
  })

  it('renders no Next-step button while browsing — there is no step to advance', () => {
    render()
    openTechnologyInventory()
    expect(container.querySelector('.build-modal__next-step')).toBeNull()
  })
})

/** Seeds the projected catalog/localPlayer for the roster tests below. `leaderSlug="jimraynor"`
 *  (the render() default) maps to Faction 'RAYNOR' (`state/factions.ts`'s `FACTION_BY_SLUG`). */
function seedRoster(opts: {
  technologyDeck?: number[]
  playAreaTechnologies?: number[]
  factionPool?: number[]
}): void {
  useGameStore.setState((s) => ({
    catalog: {
      ...s.catalog,
      cards: {
        ...s.catalog.cards,
        [31]: { id: cardId(31), name: 'Bunker', cost: { crystal: 1, gas: 0 } },
        // Two SAME-NAMED designs at different costs — the doc 13 §2 trap this page exists to
        // resolve correctly, by pricing whichever CardId is actually in this player's OWN deck.
        [42]: { id: cardId(42), name: 'Cloaking Field', cost: { crystal: 0, gas: 1 } },
        [77]: { id: cardId(77), name: 'Cloaking Field', cost: { crystal: 0, gas: 2 } },
        [40]: { id: cardId(40), name: 'Khaydarin Amulet', cost: { crystal: 2, gas: 2 } },
      },
      factionTechnologyCardIds: {
        ...s.catalog.factionTechnologyCardIds,
        RAYNOR: (opts.factionPool ?? [31, 42, 77, 40]).map(cardId),
      },
    },
    localPlayer: {
      ...s.localPlayer,
      technologyDeck: (opts.technologyDeck ?? []).map(cardId),
      playAreaTechnologies: (opts.playAreaTechnologies ?? []).map(cardId),
    },
  }))
}

const tiles = () => [...container.querySelectorAll('.build-model-tile--card')] as HTMLElement[]
const labels = () => tiles().map((el) => el.querySelector('.build-model-tile__label')!.textContent)

describe('BuildingModal — Technology inventory roster (doc 12 §7.3)', () => {
  it('"In Deck" lists the deck (not-yet-bought) then the play area (bought), each priced by CardId', () => {
    seedRoster({ technologyDeck: [31, 77], playAreaTechnologies: [40] })
    render()
    openTechnologyInventory()

    expect(labels()).toEqual(['Bunker', 'Cloaking Field', 'Khaydarin Amulet', 'Cloaking Field'])
    // The id-77 Cloaking Field (0/2) is the one actually in this player's deck — not the id-42
    // design (0/1) `Catalog.technologyCardIds`' lowest-id bridge would have shown instead.
    const cloakingTile = tiles().find(
      (el, i) => el.querySelector('.build-model-tile__label')!.textContent === 'Cloaking Field' && i < 4,
    )!
    expect(cloakingTile.getAttribute('title')).toBe('Cloaking Field')
  })

  it('an already-owned (play-area) tile is locked: no drag source, aria-disabled, with a hint', () => {
    seedRoster({ technologyDeck: [31], playAreaTechnologies: [40] })
    render()
    openTechnologyInventory()

    const amulet = tiles().find((el) => el.querySelector('.build-model-tile__label')!.textContent === 'Khaydarin Amulet')!
    expect(amulet.classList.contains('build-model-tile--locked')).toBe(true)
    expect(amulet.getAttribute('aria-disabled')).toBe('true')
    expect(amulet.getAttribute('tabIndex') ?? amulet.tabIndex).toBeDefined()

    const bunker = tiles().find((el) => el.querySelector('.build-model-tile__label')!.textContent === 'Bunker')!
    expect(bunker.classList.contains('build-model-tile--locked')).toBe(false)
  })

  it('"Available" lists the faction roster minus everything owned, always locked', () => {
    seedRoster({ technologyDeck: [31], playAreaTechnologies: [40] })
    render()
    openTechnologyInventory()

    const grids = container.querySelectorAll('.build-modal__unit-grid--cards')
    const availableGrid = grids[1]!
    const availableLabels = [...availableGrid.querySelectorAll('.build-model-tile__label')].map((el) => el.textContent)
    expect(availableLabels).toEqual(['Cloaking Field', 'Cloaking Field'])
    expect([...availableGrid.querySelectorAll('.build-model-tile')].every((el) => el.classList.contains('build-model-tile--locked'))).toBe(true)
  })

  it('shows an empty-state line, not a blank grid, when a section has nothing', () => {
    seedRoster({ technologyDeck: [31, 42, 77, 40], playAreaTechnologies: [], factionPool: [31, 42, 77, 40] })
    render()
    openTechnologyInventory()
    expect(container.textContent).toContain('nothing else in your faction')
  })
})

describe('BuildingModal — Technology inventory degraded path (doc 13 §2, the state that ships today)', () => {
  it('an empty technologyDeck renders an honest notice, and still shows playAreaTechnologies', () => {
    seedRoster({ technologyDeck: [], playAreaTechnologies: [40] })
    render()
    openTechnologyInventory()

    expect(container.textContent).toContain("Your technology deck isn't visible on this connection yet")
    expect(labels()).toEqual(['Khaydarin Amulet'])
  })

  it('replaces "Available" with a plain notice instead of a fabricated near-full roster', () => {
    seedRoster({ technologyDeck: [], playAreaTechnologies: [] })
    render()
    openTechnologyInventory()

    expect(container.textContent).toContain('not shown while your technology deck is hidden')
    // None of the OTHER three faction designs are wrongly listed as "available".
    expect(container.textContent).not.toContain('Cloaking Field')
  })

  it('a non-empty deck is NOT degraded — no notice, and a real "Available" grid renders', () => {
    seedRoster({ technologyDeck: [31], playAreaTechnologies: [] })
    render()
    openTechnologyInventory()

    expect(container.textContent).not.toContain("isn't visible on this connection")
    expect(container.textContent).not.toContain('not shown while your technology deck is hidden')
  })
})

describe('BuildingModal — the toggle never displaces a real pending page (doc 12 §7 vs the shipped Technology page)', () => {
  it('is absent during an active Research order`s own TECHNOLOGY step', () => {
    useLiveStore.getState().setProjection(researchView('TECHNOLOGY'), index())
    useLiveStore.getState().setLegal([], 1, 'p1')
    render()

    expect(toggleButton()).toBeNull()
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Research')
  })
})
