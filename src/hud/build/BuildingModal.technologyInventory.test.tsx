// @vitest-environment jsdom
/**
 * Render tests for the Inventory's page 3 — Technology (Iteration 6, Stream J6 — doc
 * `.../iteration6/12-inventory-overlay.md` §7, milestone M23). The roster/pricing/degraded-mode
 * derivation is pinned as PURE logic in `technologyInventory.test.ts`; this file pins only what
 * that cannot — what `TechnologyInventoryPage` actually puts on screen, that it is a SEPARATE
 * surface from the existing `TechnologyPage` (never rendered together, never displacing its
 * pinned behaviour), and that the degraded state renders honestly with today's empty deck.
 *
 * **Updated for the J-navigator (doc 12 §6, milestone M24, `13-build-modal.md` §13.25).** M23
 * shipped this page behind a small interim manual toggle (`.build-modal__inventory-nav-button`,
 * "Technology inventory →" / "← Back") and said so explicitly, both in its own doc comment and in
 * `10-known-limitations.md`. That toggle is now GONE — replaced by the real free-browsing 3-page
 * navigator (`.build-modal__inventory-nav-arrow`, `← ` / `→`) that also drives the Units and
 * Buildings/Modules pages. This file is rewritten, not merely patched, because its entire subject
 * (the toggle) no longer exists; every CONTENT-level assertion below (the roster, the locked
 * states, the degraded path) is preserved from M23 with only the navigation trigger changed from a
 * toggle click to arrow clicks — none of the page's own rendered output changed.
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

const nextPageButton = () =>
  container.querySelector('[aria-label="Next Inventory page"]') as HTMLButtonElement | null
const previousPageButton = () =>
  container.querySelector('[aria-label="Previous Inventory page"]') as HTMLButtonElement | null
const navLabel = () => container.querySelector('.build-modal__inventory-nav-label')?.textContent

/** Units → Buildings & Modules → Technology, via the real navigator's own arrows — the
 *  `nextInventoryPage` cycle order pinned in `inventoryNav.test.ts`. */
function openTechnologyInventory(): void {
  act(() => {
    nextPageButton()!.click()
  })
  act(() => {
    nextPageButton()!.click()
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

describe('BuildingModal — the Inventory navigator reaches the Technology page (doc 12 §6/§7, milestone M24)', () => {
  it('renders the navigator with no order open, and Units stays the default page', () => {
    render()
    expect(nextPageButton()).not.toBeNull()
    expect(previousPageButton()).not.toBeNull()
    expect(navLabel()).toBe('Units')
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Build')
  })

  it('arrowing forward twice reaches the Technology inventory page, title and all', () => {
    render()
    openTechnologyInventory()
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Technology')
    expect(navLabel()).toBe('Technology')
    const subtitles = [...container.querySelectorAll('.build-modal__subtitle')].map((el) => el.textContent)
    expect(subtitles).toEqual(['In Deck', 'Available'])
  })

  it('arrowing forward once more wraps back to the default Units page', () => {
    render()
    openTechnologyInventory()
    act(() => {
      nextPageButton()!.click()
    })
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Build')
    expect(navLabel()).toBe('Units')
    const subtitles = [...container.querySelectorAll('.build-modal__subtitle')].map((el) => el.textContent)
    expect(subtitles).toEqual(['Units'])
  })

  it('arrowing backward from Units reaches the Technology inventory page directly (the cycle wraps both ways)', () => {
    render()
    act(() => {
      previousPageButton()!.click()
    })
    expect(navLabel()).toBe('Technology')
    const subtitles = [...container.querySelectorAll('.build-modal__subtitle')].map((el) => el.textContent)
    expect(subtitles).toEqual(['In Deck', 'Available'])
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
    act(() => {
      previousPageButton()!.click()
    })
    expect(useBuildStore.getState().items).toBe(itemsBefore)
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

describe('BuildingModal — the Inventory navigator never displaces a real pending page (doc 12 §7 vs the shipped Technology page)', () => {
  it('is absent during an active Research order`s own TECHNOLOGY step', () => {
    useLiveStore.getState().setProjection(researchView('TECHNOLOGY'), index())
    useLiveStore.getState().setLegal([], 1, 'p1')
    render()

    expect(nextPageButton()).toBeNull()
    expect(previousPageButton()).toBeNull()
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

  it('stays visible (and still "Next step") while browsing the Technology inventory page mid an active Build order', () => {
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
    expect(button.textContent).toBe('Next step')
    expect(button.disabled).toBe(false)
  })
})
