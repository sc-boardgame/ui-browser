// @vitest-environment jsdom
/**
 * Render tests for the Inventory's page-arrows navigator itself (Iteration 6, doc
 * `.../iteration6/12-inventory-overlay.md` §6, milestone M24 — `13-build-modal.md` §13.25). The
 * per-page CONTENT is pinned in each page's own file (`BuildingModal.units.test.tsx`,
 * `.buildingsModules.test.tsx`, `.technologyInventory.test.tsx`); this file pins the thing none of
 * those own — the navigator's cross-page behaviour: that the derived `OverlayPage` seeds and
 * RESEEDS the local page over a real manual browse, that `BASE` folds into the same local page as
 * Buildings/Modules, that the Next-step button is genuinely conditional (absent, not merely
 * disabled) with no order open, that it stays visible while browsing any local page once a real
 * order IS open, that mock mode is untouched, and that M23's interim toggle is gone rather than
 * living on beside this one.
 *
 * Uses `react-dom/client` + `react`'s own `act` against real `jsdom`, exactly like this file's
 * sibling page-render tests. `@react-three/fiber` is stubbed (as `BuildingModal.units.test.tsx`
 * does) purely so a `tracks` array with real units doesn't need a WebGL context — most cases here
 * use an EMPTY `tracks` array and never touch it at all.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import type { BuildingCatalogEntry, BuildingTrack, ModuleCatalogEntry, RaceBuildCosts } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { PopLayerProvider } from '../common/PopLayer'
import { BuildDragProvider } from './BuildDragContext'
import { BuildingModal } from './BuildingModal'
import { useBuildStore } from './buildStore'

const BUILD_ORDER = { owner: 'p1', type: 'BUILD' as const, special: false, index: 0 }

const TRACKS: BuildingTrack[] = [{ track: 'FIRST', buildingName: 'Barracks', units: [] }]

const BUILDINGS: Record<string, BuildingCatalogEntry> = {
  barracks1: { id: 'barracks1', race: 'terran', printedName: 'Barracks', level: 1, cost: { crystal: 0, gas: 0 } },
}

const MODULES: Record<string, ModuleCatalogEntry> = {
  'terran:SUPPLY': { race: 'terran', type: 'SUPPLY', cost: { crystal: 2, gas: 0 } },
}

const RACE_COSTS: RaceBuildCosts = {
  worker: { crystal: 1, gas: 0 },
  transport: { crystal: 1, gas: 0 },
  base: { crystal: 2, gas: 0 },
}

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

/** A wire view whose top frame is the viewer's own Build order at the given step. */
function buildView(step: 'UNITS' | 'UPGRADES' | 'BASE'): WirePlayerView {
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

const PASS_BUILD: Command = { '@type': 'PassBuildStep', order: BUILD_ORDER } as never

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

function seedCatalog(): void {
  useGameStore.setState((s) => ({
    catalog: { ...s.catalog, buildings: BUILDINGS, modules: MODULES },
  }))
}

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useLiveStore.getState().clear()
  useBuildStore.setState({ items: [] })
  setLiveSession(null)
  seedCatalog()
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

const navLabel = () => container.querySelector('.build-modal__inventory-nav-label')?.textContent
const nextPageButton = () =>
  container.querySelector('[aria-label="Next Inventory page"]') as HTMLButtonElement | null
const previousPageButton = () =>
  container.querySelector('[aria-label="Previous Inventory page"]') as HTMLButtonElement | null
const subtitles = () => [...container.querySelectorAll('.build-modal__subtitle')].map((el) => el.textContent)
const nextStepButton = () => container.querySelector('.build-modal__next-step-button') as HTMLButtonElement | null

describe('BuildingModal — the Inventory navigator seeds from the derived page (doc 12 §1.2)', () => {
  it('a real Build order at UNITS seeds the local page to Units', () => {
    useLiveStore.getState().setProjection(buildView('UNITS'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()
    expect(navLabel()).toBe('Units')
    expect(subtitles()).toEqual(['Units'])
  })

  it('a real Build order at UPGRADES seeds the local page to Buildings & Modules', () => {
    useLiveStore.getState().setProjection(buildView('UPGRADES'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()
    expect(navLabel()).toBe('Buildings & Modules')
  })

  it('a real Build order at BASE ALSO seeds Buildings & Modules — Base has no local page of its own (doc 12 §4)', () => {
    useLiveStore.getState().setProjection(buildView('BASE'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()
    expect(navLabel()).toBe('Buildings & Modules')
  })

  it('BASE renders its own tile ALONGSIDE Buildings and Modules on that one local page', () => {
    useLiveStore.getState().setProjection(buildView('BASE'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()
    expect(subtitles()).toEqual(['Buildings', 'Modules', 'Base'])
  })
})

describe('BuildingModal — a real derived transition RESEEDS the page, overriding a manual browse (doc 12 §1.2)', () => {
  it('browsing away from UNITS, then a real step advance to UPGRADES, wins over the manual browse', () => {
    useLiveStore.getState().setProjection(buildView('UNITS'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()
    expect(navLabel()).toBe('Units')

    // Manual deviation: browse forward to the Technology inventory page.
    act(() => {
      nextPageButton()!.click()
      nextPageButton()!.click()
    })
    expect(navLabel()).toBe('Technology')

    // The engine genuinely advances (the Next-step button's own effect, simulated directly here by
    // re-seeding the store — this file is about the RESULTING page, not the click that causes it).
    act(() => {
      useLiveStore.getState().setProjection(buildView('UPGRADES'), index())
      useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    })

    expect(navLabel()).toBe('Buildings & Modules')
  })

  it('once reseeded, the player may browse away again — reseeding is re-armed, not a one-time event', () => {
    useLiveStore.getState().setProjection(buildView('UNITS'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()

    act(() => {
      useLiveStore.getState().setProjection(buildView('UPGRADES'), index())
      useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    })
    expect(navLabel()).toBe('Buildings & Modules')

    act(() => {
      previousPageButton()!.click() // browse back to Units, manually
    })
    expect(navLabel()).toBe('Units')

    act(() => {
      useLiveStore.getState().setProjection(buildView('BASE'), index())
      useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    })
    expect(navLabel()).toBe('Buildings & Modules')
  })

  it('a transition to "no order" (the order closing) preserves the last-browsed local page rather than resetting it', () => {
    useLiveStore.getState().setProjection(buildView('UPGRADES'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()
    expect(navLabel()).toBe('Buildings & Modules')

    act(() => {
      useLiveStore.getState().clear()
    })

    expect(navLabel()).toBe('Buildings & Modules')
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Build')
  })
})

describe('BuildingModal — the conditional Next Step (doc 12 §6)', () => {
  it('is entirely ABSENT (not merely disabled) with no order open, on every local page', () => {
    render()
    expect(nextStepButton()).toBeNull()
    act(() => {
      nextPageButton()!.click()
    })
    expect(nextStepButton()).toBeNull()
    act(() => {
      nextPageButton()!.click()
    })
    expect(nextStepButton()).toBeNull()
  })

  it('appears, enabled, once a real Build order offers PassBuildStep — on the Units page', () => {
    useLiveStore.getState().setProjection(buildView('UNITS'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()
    const button = nextStepButton()!
    expect(button.textContent).toBe('Next step')
    expect(button.disabled).toBe(false)
  })

  it('stays present while browsing to the Buildings & Modules page mid the SAME active order', () => {
    useLiveStore.getState().setProjection(buildView('UNITS'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()
    act(() => {
      nextPageButton()!.click()
    })
    expect(navLabel()).toBe('Buildings & Modules')
    const button = nextStepButton()!
    expect(button).not.toBeNull()
    expect(button.textContent).toBe('Next step')
  })

  it('disappears again once the order closes (no PassBuildStep offered any more)', () => {
    useLiveStore.getState().setProjection(buildView('UNITS'), index())
    useLiveStore.getState().setLegal([PASS_BUILD], 1, 'p1')
    render()
    expect(nextStepButton()).not.toBeNull()

    act(() => {
      useLiveStore.getState().clear()
    })
    expect(nextStepButton()).toBeNull()
  })
})

describe('BuildingModal — M23`s interim toggle is gone, not duplicated alongside the real navigator', () => {
  it('no `.build-modal__inventory-nav-button` (the removed toggle) exists anywhere in the DOM', () => {
    render()
    expect(container.querySelector('.build-modal__inventory-nav-button')).toBeNull()
    act(() => {
      nextPageButton()!.click()
    })
    expect(container.querySelector('.build-modal__inventory-nav-button')).toBeNull()
  })

  it('exactly one `.build-modal__inventory-nav` block renders — never two side by side', () => {
    render()
    expect(container.querySelectorAll('.build-modal__inventory-nav').length).toBe(1)
  })
})

describe('BuildingModal — mock mode is untouched by the navigator (doc 12 §8 / this iteration`s "byte-identical" bar)', () => {
  it('renders no arrows at all, and always the Units page, regardless of clicking anything', () => {
    useConsoleStore.setState({ activeSeat: null, mapLive: false })
    render()
    expect(nextPageButton()).toBeNull()
    expect(previousPageButton()).toBeNull()
    expect(container.querySelector('.build-modal__inventory-nav')).toBeNull()
    expect(subtitles()).toEqual(['Units'])
    expect(container.querySelector('.build-modal__next-step')).toBeNull()
  })
})
