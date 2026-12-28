// @vitest-environment jsdom
/**
 * Render test for the Inventory's page 2 — Buildings and Modules. The roster derivation itself
 * is pinned as PURE logic in `buildingsModulesRoster.test.ts`; this file pins only what that
 * cannot — what the component actually puts on screen, and which tiles are drag sources.
 *
 * Acceptance lines pinned here, each of which would otherwise be a review check.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import type {
  BuildingCatalogEntry,
  BuildingTrack,
  ModuleCatalogEntry,
  RaceBuildCosts,
} from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { PopLayerProvider } from '../common/PopLayer'
import { BuildDragProvider } from './BuildDragContext'
import { BuildingModal } from './BuildingModal'
import { useBuildStore } from './buildStore'

const BUILD_ORDER = { owner: 'p1', type: 'BUILD' as const, special: false, index: 0 }

/** A three-track Terran-shaped roster — only `buildingName` matters to this page; the `units`
 *  arrays are page 1's concern (`BuildingModal.units.test.tsx`), left empty here. */
const TRACKS: BuildingTrack[] = [
  { track: 'FIRST', buildingName: 'Barracks', units: [] },
  { track: 'SECOND', buildingName: 'Factory', units: [] },
  { track: 'THIRD', buildingName: 'Starport', units: [] },
]

const RACE_COSTS: RaceBuildCosts = {
  worker: { crystal: 1, gas: 0 },
  transport: { crystal: 1, gas: 0 },
  base: { crystal: 2, gas: 0 },
}

const building = (
  id: string,
  printedName: string,
  level: number,
  crystal: number,
): BuildingCatalogEntry => ({
  id,
  race: 'terran',
  printedName,
  level,
  cost: { crystal, gas: 0 },
})

/** Barracks/Starport go to 3 levels, Factory to 2 — deliberately uneven, so "the max level is
 *  whatever the catalog carries" is exercised by this page too, not just the pure test. */
const BUILDINGS: Record<string, BuildingCatalogEntry> = {
  barracks1: building('barracks1', 'Barracks', 1, 0),
  barracks2: building('barracks2', 'Barracks', 2, 2),
  barracks3: building('barracks3', 'Barracks', 3, 3),
  factory1: building('factory1', 'Factory', 1, 2),
  factory2: building('factory2', 'Factory', 2, 3),
  starport1: building('starport1', 'Starport', 1, 1),
  starport2: building('starport2', 'Starport', 2, 2),
  starport3: building('starport3', 'Starport', 3, 3),
}

const MODULES: Record<string, ModuleCatalogEntry> = {
  'terran:SUPPLY': { race: 'terran', type: 'SUPPLY', cost: { crystal: 2, gas: 0 } },
  'terran:AIR_SUPPORT': { race: 'terran', type: 'AIR_SUPPORT', cost: { crystal: 3, gas: 1 } },
}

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

/** A wire view whose top frame is the viewer's OWN Build order at the `UPGRADES` step — the step
 *  `overlayPageForFrame` derives `'UPGRADES'` from, routing `BuildingModal` to this page. */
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

let container: HTMLDivElement
let root: Root

function render(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <BuildDragProvider>
          <BuildingModal
            race="terran"
            color="#fff"
            leaderSlug="jimraynor"
            tracks={TRACKS}
            raceCosts={RACE_COSTS}
          />
        </BuildDragProvider>
      </PopLayerProvider>,
    )
  })
}

function seed(opts: {
  buildingLevels?: Record<string, number>
  buildings?: Record<string, BuildingCatalogEntry>
  modules?: Record<string, ModuleCatalogEntry>
  moduleComponentCounts?: Record<string, number>
  moduleCounts?: Record<string, number>
  legal?: Command[]
}): void {
  useGameStore.setState((s) => ({
    localPlayer: {
      ...s.localPlayer,
      buildingLevels: opts.buildingLevels ?? {},
      moduleCounts: opts.moduleCounts,
    },
    catalog: {
      ...s.catalog,
      buildings: opts.buildings ?? BUILDINGS,
      modules: opts.modules ?? MODULES,
      moduleComponentCounts: opts.moduleComponentCounts,
    },
  }))
  useLiveStore.getState().setProjection(buildView(), index())
  useLiveStore.getState().setLegal(opts.legal ?? [], 1, 'p1')
}

const buildingsGrid = () => container.querySelectorAll('.build-modal__units')[0]!
const modulesGrid = () => container.querySelectorAll('.build-modal__units')[1]!
const tilesIn = (root: Element) => [...root.querySelectorAll('.build-model-tile')] as HTMLElement[]
const tileFor = (root: Element, label: string) =>
  tilesIn(root).find((el) => el.querySelector('.build-model-tile__label')!.textContent === label)!
const labelsIn = (root: Element) =>
  tilesIn(root).map((el) => el.querySelector('.build-model-tile__label')!.textContent)

/** A real pointer-down on a tile — the gesture `ImageTile` binds `startDrag` to. Mirrors
 *  `BuildingModal.units.test.tsx`'s identical helper exactly. */
function pressAndCheckDragStarted(tile: HTMLElement): boolean {
  act(() => {
    tile.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }))
  })
  const started = container.querySelector('.build-drag-ghost') !== null
  act(() => {
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 10, clientY: 10 }))
  })
  return started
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

describe('Inventory page 2 — Buildings/Modules come from the catalog, never `legal` (doc 12 §1.1/§4)', () => {
  it('renders one tile per track and one per module, with an EMPTY legal set — nothing is hidden', () => {
    seed({ buildingLevels: { FIRST: 1 }, legal: [] })
    render()

    expect(labelsIn(buildingsGrid())).toEqual(['Barracks', 'Factory', 'Starport'])
    expect(labelsIn(modulesGrid())).toEqual(['Supply Module', 'Air Support Module'])
  })

  it('titles itself Inventory, not Research or Strategy', () => {
    seed({ buildingLevels: {} })
    render()
    expect(container.querySelector('.build-modal__title')!.textContent).toBe('Inventory')
  })
})

describe('Inventory page 2 — Buildings: next level, or "Highest level" (doc 12 §4)', () => {
  it("shows the NEXT level's cost for an unmaxed building", () => {
    seed({ buildingLevels: { FIRST: 1 } })
    render()

    const barracks = tileFor(buildingsGrid(), 'Barracks')
    const cost = barracks.parentElement!.querySelector('.inventory-readout__cost')!
    expect(cost.textContent!.replace(/\s+/g, ' ').trim()).toBe('2')
    expect(barracks.classList.contains('build-model-tile--locked')).toBe(false)
  })

  it('a track at its highest catalog level shows "Highest level" instead of a cost', () => {
    seed({ buildingLevels: { FIRST: 3 } })
    render()

    const barracks = tileFor(buildingsGrid(), 'Barracks')
    expect(barracks.classList.contains('build-model-tile--locked')).toBe(true)
    expect(barracks.querySelector('.build-model-tile__hint')!.textContent).toBe('Highest level')
    expect(barracks.parentElement!.querySelector('.inventory-readout__cost')).toBeNull()
  })

  it('the max level is whatever the catalog carries — Factory maxes at 2, not a hard-coded 3', () => {
    seed({ buildingLevels: { SECOND: 2 } })
    render()

    const factory = tileFor(buildingsGrid(), 'Factory')
    expect(factory.classList.contains('build-model-tile--locked')).toBe(true)
    expect(factory.querySelector('.build-model-tile__hint')!.textContent).toBe('Highest level')
  })

  it('says how far each building is built, and which level the tile offers', () => {
    seed({ buildingLevels: { FIRST: 1, SECOND: 2 } })
    render()
    const level = (name: string) =>
      tileFor(buildingsGrid(), name).parentElement!.querySelector('.inventory-readout__level')!
    const squares = (name: string) => [
      level(name).querySelectorAll('.inventory-readout__level-on').length,
      level(name).querySelectorAll('.inventory-readout__level-squares > span').length,
    ]

    expect(level('Barracks').textContent).toBe('Level 1 → 2')
    expect(level('Barracks').getAttribute('aria-label')).toBe('Level 1 of 3. This is level 2.')
    expect(squares('Barracks')).toEqual([1, 3])
    // At its highest level there is no next one.
    expect(level('Factory').textContent).toBe('Level 2')
    expect(squares('Factory')).toEqual([2, 2])
    expect(level('Starport').textContent).toBe('Not built')
    expect(squares('Starport')[0]).toBe(0)
  })

  it('shows every building even with NOTHING built at all — the catalogue is the roster', () => {
    seed({ buildingLevels: {} })
    render()
    expect(labelsIn(buildingsGrid())).toEqual(['Barracks', 'Factory', 'Starport'])
  })
})

describe('Inventory page 2 — draggability is the structural "Highest level" lock, never `legal` (doc 12 §1.1.1)', () => {
  it('an UNMAXED building starts a drag with no legal command anywhere', () => {
    seed({ buildingLevels: { FIRST: 1 }, legal: [] })
    render()
    expect(pressAndCheckDragStarted(tileFor(buildingsGrid(), 'Barracks'))).toBe(true)
  })

  it('a MAXED building starts no drag at all', () => {
    seed({ buildingLevels: { FIRST: 3 }, legal: [] })
    render()
    expect(pressAndCheckDragStarted(tileFor(buildingsGrid(), 'Barracks'))).toBe(false)
  })

  it('a module tile is draggable with an empty legal set', () => {
    seed({ legal: [] })
    render()
    expect(pressAndCheckDragStarted(tileFor(modulesGrid(), 'Supply Module'))).toBe(true)
  })
})

describe('Inventory page 2 — the module cap readout, and the tile greyed out at the cap', () => {
  it('renders no `<inPlay>/<total>` when the catalog carries no maximum for that module', () => {
    seed({})
    render()
    expect(
      tileFor(modulesGrid(), 'Supply Module').parentElement!.querySelector(
        '.inventory-readout__inplay',
      ),
    ).toBeNull()
  })

  it('renders the real pair when both the catalog max and the in-play count are known', () => {
    seed({ moduleComponentCounts: { 'terran:SUPPLY': 3 }, moduleCounts: { SUPPLY: 1 } })
    render()
    const readout = tileFor(modulesGrid(), 'Supply Module').parentElement!.querySelector(
      '.inventory-readout__inplay',
    )!
    expect(readout.textContent).toBe('1/3')
  })

  it('greys out a module once every token is built, and leaves the others alone', () => {
    seed({
      moduleComponentCounts: { 'terran:SUPPLY': 2, 'terran:AIR_SUPPORT': 2 },
      moduleCounts: { SUPPLY: 2, AIR_SUPPORT: 1 },
    })
    render()

    const supply = tileFor(modulesGrid(), 'Supply Module')
    expect(supply.classList.contains('build-model-tile--locked')).toBe(true)
    expect(supply.querySelector('.build-model-tile__hint')!.textContent).toBe('All built')
    expect(supply.getAttribute('title')).toBe('Supply Module — All built')
    expect(supply.parentElement!.querySelector('.inventory-readout__inplay')!.textContent).toBe(
      '2/2',
    )
    expect(supply.parentElement!.querySelector('.inventory-readout__cost')).toBeNull()
    expect(pressAndCheckDragStarted(supply)).toBe(false)

    const airSupport = tileFor(modulesGrid(), 'Air Support Module')
    expect(airSupport.classList.contains('build-model-tile--locked')).toBe(false)
    expect(airSupport.parentElement!.querySelector('.inventory-readout__cost')).not.toBeNull()
    expect(pressAndCheckDragStarted(airSupport)).toBe(true)
  })

  it('greys nothing out when the catalog carries no maximum', () => {
    seed({ moduleCounts: { SUPPLY: 5 } })
    render()
    expect(
      tileFor(modulesGrid(), 'Supply Module').classList.contains('build-model-tile--locked'),
    ).toBe(false)
  })
})

describe('Inventory page 2 — mock mode (doc 12 §8)', () => {
  it('an empty catalog (mock mode) renders empty-state text, never a thrown error or a fabricated roster', () => {
    seed({ buildings: {}, modules: {} })
    render()
    expect(labelsIn(buildingsGrid())).toEqual([])
    expect(labelsIn(modulesGrid())).toEqual([])
    expect(buildingsGrid().textContent).toContain('No buildings for this race.')
    expect(modulesGrid().textContent).toContain('No modules for this race.')
  })
})

/**
 * Buildings get their own, wider grid + taller-canvas tile — Modules keep the shared sizing. See
 * `BuildOverlay.tileOverflow.test.ts` for the CSS side of this (the actual pixel values); this
 * only pins that the RIGHT elements get the RIGHT classes.
 */
describe('Inventory page 2 — building tiles are marked for the larger size, modules are not (fix(hud))', () => {
  it('the buildings grid carries the --buildings size modifier; the modules grid does not', () => {
    seed({ buildingLevels: { FIRST: 1 } })
    render()
    expect(
      buildingsGrid()
        .querySelector('.build-modal__unit-grid')!
        .classList.contains('build-modal__unit-grid--buildings'),
    ).toBe(true)
    expect(
      modulesGrid()
        .querySelector('.build-modal__unit-grid')!
        .classList.contains('build-modal__unit-grid--buildings'),
    ).toBe(false)
  })

  it('a building tile carries the --building size modifier; a module tile does not', () => {
    seed({ buildingLevels: { FIRST: 1 } })
    render()
    expect(
      tileFor(buildingsGrid(), 'Barracks').classList.contains('build-model-tile--building'),
    ).toBe(true)
    expect(
      tileFor(modulesGrid(), 'Supply Module').classList.contains('build-model-tile--building'),
    ).toBe(false)
  })
})

/**
 * This pins that it renders as ONE roster entry with the full, un-truncated name in the DOM
 * (truncation is CSS-only — `text-overflow: ellipsis`, pinned at the CSS level by
 * `BuildOverlay.tileOverflow.test.ts` — never a JS string cut, which would lose information a
 * hover/hint can't recover).
 */
describe('Inventory page 2 — a long module name renders as one tile among its siblings, not a JS-truncated string (fix(hud))', () => {
  it('renders "Research & Development Module" verbatim alongside its siblings, none dropped', () => {
    seed({
      modules: {
        ...MODULES,
        'terran:RESEARCH_AND_DEVELOPMENT': {
          race: 'terran',
          type: 'RESEARCH_AND_DEVELOPMENT',
          cost: { crystal: 2, gas: 2 },
        },
      },
    })
    render()
    expect(labelsIn(modulesGrid())).toEqual([
      'Supply Module',
      'Air Support Module',
      'Research & Development Module',
    ])
  })
})

/**
 * Page 2's maxed-building hint reuses the SAME `.build-model-tile__hint` slot page 1's locked
 * units print through — so it inherited the same hover-only CSS treatment for free. Pinned here
 * too, on this page's own "Highest level" case, rather than assumed from page 1's coverage
 * alone.
 */
describe('Inventory page 2 — a maxed building\'s "Highest level" hint is hover-only too (fix(hud))', () => {
  it('marks the maxed-building hint span aria-hidden, with the same text always on title/aria-label', () => {
    seed({ buildingLevels: { FIRST: 3 } }) // Barracks tops out at level 3 in this file's own BUILDINGS fixture
    render()
    const tile = tileFor(buildingsGrid(), 'Barracks')
    expect(tile.classList.contains('build-model-tile--locked')).toBe(true)
    const hint = tile.querySelector('.build-model-tile__hint')!
    expect(hint.textContent).toBe('Highest level')
    expect(hint.getAttribute('aria-hidden')).toBe('true')
    expect(tile.getAttribute('title')).toBe('Barracks — Highest level')
  })
})
