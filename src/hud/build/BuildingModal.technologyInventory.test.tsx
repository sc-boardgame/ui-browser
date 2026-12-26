// @vitest-environment jsdom
/** The Inventory's Technology page: one grid with every card still in the player's own technology
 *  deck. The roster logic itself is tested in `technologyInventory.test.ts`. */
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
    baseIdByUiBase: new Map(),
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

const tabs = () => [...container.querySelectorAll('[role="tab"]')] as HTMLButtonElement[]
const navLabel = () => tabs().find((t) => t.getAttribute('aria-selected') === 'true')?.getAttribute('aria-label')
const openPage = (label: string) => act(() => tabs().find((t) => t.getAttribute('aria-label') === label)!.click())
const openTechnologyInventory = () => openPage('Technology')
const subtitles = () => [...container.querySelectorAll('.build-modal__subtitle')].map((el) => el.textContent)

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

describe('BuildingModal — the Inventory navigator reaches the Technology page (doc 12 §6/§7, milestone M24)', () => {
  it('opens on Units with no order open', () => {
    render()
    expect(tabs()).toHaveLength(3)
    expect(navLabel()).toBe('Units')
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Inventory')
  })

  it('the Technology tab opens the technology deck and Units leads back', () => {
    render()
    openTechnologyInventory()
    expect(navLabel()).toBe('Technology')
    expect(subtitles()).toEqual(['Technology Deck'])
    openPage('Units')
    expect(subtitles()).toEqual(['Units'])
  })

  it('renders no Next-step button while browsing with no order open — nothing to advance (doc 12 §6\'s "conditional Next Step")', () => {
    render()
    openTechnologyInventory()
    expect(container.querySelector('.build-modal__next-step')).toBeNull()
  })

  it('navigating pages issues no command and does not touch buildStore (doc 12 §1.2 — navigation is local)', () => {
    render()
    const itemsBefore = useBuildStore.getState().items
    openTechnologyInventory()
    openPage('Units')
    expect(useBuildStore.getState().items).toBe(itemsBefore)
  })
})

/** Seeds the projected catalog/localPlayer for the roster tests below. `playAreaTechnologies` is
 *  still seeded — not because the page reads it (it no longer does), but so the tests can PROVE
 *  it doesn't leak in. */
function seedRoster(opts: { technologyDeck?: number[]; playAreaTechnologies?: number[] }): void {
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
    },
    localPlayer: {
      ...s.localPlayer,
      technologyDeck: (opts.technologyDeck ?? []).map(cardId),
      playAreaTechnologies: (opts.playAreaTechnologies ?? []).map(cardId),
    },
  }))
}

const tiles = () => [...container.querySelectorAll('.build-model-tile--card')] as HTMLElement[]
const grids = () => container.querySelectorAll('.build-modal__unit-grid--cards')

/**
 * The page's whole roster is `technologyDeck`, in one grid (see this file's own header). Every
 * tile is an unlocked drag source; `playAreaTechnologies` never appears.
 */
describe('BuildingModal — Technology inventory roster (one grid, the deck only)', () => {
  it('lists exactly the technologyDeck, in one grid, and never a play-area technology', () => {
    seedRoster({ technologyDeck: [31, 77], playAreaTechnologies: [40] })
    render()
    openTechnologyInventory()

    expect(grids()).toHaveLength(1)
    const labels = [...grids()[0]!.querySelectorAll('.build-model-tile__label')].map((el) => el.textContent)
    expect(labels).toEqual(['Bunker', 'Cloaking Field'])
    // The already-bought Khaydarin Amulet is in `playAreaTechnologies`, which this page no longer
    // reads at all — it belongs to the play-area strip now, not the Inventory.
    expect(container.textContent).not.toContain('Khaydarin Amulet')
  })

  it('renders the SPECIFIC same-named copy that is in the deck, not the lowest-id stand-in', () => {
    seedRoster({ technologyDeck: [77] })
    render()
    openTechnologyInventory()

    // The id-77 Cloaking Field (0/2) is the one actually in this player's deck — not the id-42
    // design (0/1) `Catalog.technologyCardIds`' lowest-id bridge would have shown instead.
    const cloakingTile = tiles().find(
      (el) => el.querySelector('.build-model-tile__label')!.textContent === 'Cloaking Field',
    )!
    expect(cloakingTile.getAttribute('title')).toBe('Cloaking Field')
  })

  it('every tile is an unlocked drag source — there is no locked case left on this page', () => {
    seedRoster({ technologyDeck: [31, 42, 77], playAreaTechnologies: [40] })
    render()
    openTechnologyInventory()

    expect(tiles()).toHaveLength(3)
    for (const tile of tiles()) {
      expect(tile.classList.contains('build-model-tile--locked')).toBe(false)
      expect(tile.getAttribute('aria-disabled')).toBeNull()
    }
  })

  it('shows an empty-state line, not a blank grid, when the roster is non-degraded but empty', () => {
    // A non-empty technologyDeck (so `degraded` is false) whose only entry the catalog can't
    // resolve — not the `deck.length === 0` degraded case, a genuinely empty roster instead.
    seedRoster({ technologyDeck: [999] })
    render()
    openTechnologyInventory()
    expect(container.textContent).toContain('Your technology deck is empty.')
  })
})

describe('BuildingModal — Technology inventory degraded path (doc 13 §2, the state that ships today)', () => {
  it('an empty technologyDeck renders an honest notice instead of the grid', () => {
    seedRoster({ technologyDeck: [], playAreaTechnologies: [40] })
    render()
    openTechnologyInventory()

    expect(container.textContent).toContain("Your technology deck can't be shown right now.")
    expect(grids()).toHaveLength(0)
  })

  it('never falls back to some other roster while degraded — no design is listed at all', () => {
    seedRoster({ technologyDeck: [], playAreaTechnologies: [] })
    render()
    openTechnologyInventory()

    expect(container.textContent).not.toContain('Cloaking Field')
    expect(container.textContent).not.toContain('Bunker')
  })

  it('a non-empty deck is NOT degraded — no notice, and a real grid renders', () => {
    seedRoster({ technologyDeck: [31] })
    render()
    openTechnologyInventory()

    expect(container.textContent).not.toContain("can't be shown right now")
    const labels = [...grids()[0]!.querySelectorAll('.build-model-tile__label')].map((el) => el.textContent)
    expect(labels).toEqual(['Bunker'])
  })
})

describe('BuildingModal — the Inventory navigator never displaces a real pending page (doc 12 §7 vs the shipped Technology page)', () => {
  it('is absent during an active Research order`s own TECHNOLOGY step', () => {
    useLiveStore.getState().setProjection(researchView('TECHNOLOGY'), index())
    useLiveStore.getState().setLegal([], 1, 'p1')
    render()

    expect(tabs()).toHaveLength(0)
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Research')
  })
})

describe('BuildingModal — Next Step acts on the engine`s step, never on the Inventory page being viewed (doc 12 §6)', () => {
  /** A wire view whose top frame is the viewer's OWN Build order at `UNITS` — real enough that
   *  `PassBuildStep` is legal, unlike every test above (which never seeds a projection at all). */
  function buildView(): WirePlayerView {
    const frame = {
      '@kind': 'BuildFrame',
      step: 'UNITS',
      order: { owner: 'p1', type: 'BUILD' as const, special: false, index: 0 },
      planet: 'tarsonis',
      unitsBuilt: 0,
      baseBuilt: false,
      buildingPurchased: false,
      modulePurchased: false,
      specialDiscountUsed: false,
    }
    return { player: 'p1', state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
  }

  it('stays visible while browsing the Technology inventory page mid an active Build order', () => {
    useLiveStore.getState().setProjection(buildView(), index())
    useLiveStore.getState().setLegal(
      [{ '@type': 'PassBuildStep', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 } }] as never,
      1,
      'p1',
    )
    render()
    openTechnologyInventory()

    expect(navLabel()).toBe('Technology')
    const button = container.querySelector('.build-modal__next-step-button') as HTMLButtonElement
    expect(button).not.toBeNull()
    expect(button.textContent).toBe('Next: Upgrades')
    expect(button.disabled).toBe(false)
  })
})
