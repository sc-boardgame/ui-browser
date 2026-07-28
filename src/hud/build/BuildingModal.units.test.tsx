// @vitest-environment jsdom
/**
 * Render test for the Inventory's page 1 — Units (Iteration 6, Stream J3, milestone M20 — doc
 * `.../iteration6/12-inventory-overlay.md` §3). The roster classification and the two-path unlock
 * rule are pinned as PURE logic in `buildAvailability.test.ts`; this file pins only what that
 * cannot — what the component actually puts on screen, and which tiles are drag sources.
 *
 * Five acceptance lines live here, each of which would otherwise be a review check:
 *  - the track tabs are GONE and all three tracks render at once (§3.2's reversal);
 *  - a locked unit is still on the page, greyed, with its printed "Requires Barracks 2" hint (§3.3);
 *  - a locked tile is NOT a drag source, and an unlocked one IS — **with `legal` empty** (§1.1.1);
 *  - the roster hides nothing when `legal` is empty (§1.1);
 *  - Zerg **Guardian** renders unlocked from `technologyUnlockedUnits` alone, and vanishes without
 *    it — doc 12 §3.3's correctness trap, seen from the component (§3.3).
 *
 * Uses `react-dom/client` + `react`'s own `act` against real `jsdom` — the harness
 * `hud/common/ConfirmModal.test.tsx` established and `BuildingModal.technology.test.tsx` follows.
 *
 * **The one mock in this file, and why it is needed.** `<ModelTile>` frames each unit in a real
 * R3F `<Canvas>`, which needs a WebGL context jsdom does not have — which is exactly why the two
 * pre-existing `BuildingModal` render tests pass an EMPTY `tracks` array and never exercise this
 * page. `@react-three/fiber` is stubbed at the module boundary so `<Canvas>` renders an inert box
 * and its children are never mounted; every DOM element this file asserts on (`build-model-tile`,
 * its label, its hint, its locked modifier) is `ModelTile`'s own plain DOM, entirely outside the
 * canvas. Nothing about the drag path is mocked — `BuildDragProvider` and its real pointer
 * listeners drive the draggability assertions below.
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
import { unitDefId } from '../../engine/types'
import type { BuildingTrack, Race, RaceBuildComponentCounts, RaceBuildCosts, UnitDefId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { PopLayerProvider } from '../common/PopLayer'
import { BuildDragProvider } from './BuildDragContext'
import { BuildingModal } from './BuildingModal'
import { useBuildStore } from './buildStore'

const BUILD_ORDER = { owner: 'p1', type: 'BUILD' as const, special: false, index: 0 }

const GUARDIAN = unitDefId('zerg_guardian')

/** A three-track Terran-shaped roster — the STATIC catalog roster `BuildOverlay` now hands this
 *  component unfiltered, exactly as `Catalog.buildTracks[race]` carries it. */
const TRACKS: BuildingTrack[] = [
  {
    track: 'FIRST',
    buildingName: 'Barracks',
    units: [
      { unitDefId: unitDefId('terran_marine'), name: 'Marine', cost: { crystal: 1, gas: 0 }, level: 1 },
      { unitDefId: unitDefId('terran_firebat'), name: 'Firebat', cost: { crystal: 1, gas: 1 }, level: 2 },
      { unitDefId: unitDefId('terran_ghost'), name: 'Ghost', cost: { crystal: 1, gas: 1 }, level: 3 },
    ],
  },
  {
    track: 'SECOND',
    buildingName: 'Factory',
    units: [
      { unitDefId: unitDefId('terran_vulture'), name: 'Vulture', cost: { crystal: 1, gas: 0 }, level: 1 },
      { unitDefId: unitDefId('terran_siege_tank'), name: 'Siege Tank', cost: { crystal: 2, gas: 1 }, level: 2 },
    ],
  },
  {
    track: 'THIRD',
    buildingName: 'Starport',
    units: [
      { unitDefId: unitDefId('terran_wraith'), name: 'Wraith', cost: { crystal: 1, gas: 1 }, level: 1 },
    ],
  },
]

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

/** A wire view whose top frame is the viewer's OWN Build order at the `UNITS` step. */
function buildView(): WirePlayerView {
  const frame = {
    '@kind': 'BuildFrame',
    step: 'UNITS',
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

/** Seed the two per-player facts the page classifies the roster against, plus an EMPTY legal set —
 *  the default in every case below, which is what makes "nothing is hidden / unlocked tiles are
 *  still draggable" mean something.
 *
 *  [fix(hud): Worker/Transport were missing their `<inPlay>/<total>` and cost indicators]
 *  `raceBuildComponentCounts`/`raceBuildCounts`, both additive and optional — every pre-existing
 *  call site (which never passes either) seeds neither field, so `raceBuildInPlayTotal` still
 *  returns `undefined` for those cases exactly as before this fix. */
function seed(opts: {
  buildingLevels?: Record<string, number>
  technologyUnlockedUnits?: UnitDefId[]
  legal?: Command[]
  raceBuildComponentCounts?: Record<Race, RaceBuildComponentCounts>
  raceBuildCounts?: RaceBuildComponentCounts
}): void {
  useGameStore.setState((s) => ({
    localPlayer: {
      ...s.localPlayer,
      buildingLevels: opts.buildingLevels ?? {},
      technologyUnlockedUnits: opts.technologyUnlockedUnits ?? [],
      raceBuildCounts: opts.raceBuildCounts,
    },
    catalog: {
      ...s.catalog,
      units: { ...s.catalog.units, [GUARDIAN]: { id: GUARDIAN, name: 'Guardian' } },
      raceBuildComponentCounts: opts.raceBuildComponentCounts,
    },
  }))
  useLiveStore.getState().setProjection(buildView(), index())
  useLiveStore.getState().setLegal(opts.legal ?? [], 1, 'p1')
}

const rosterEl = () => container.querySelector('.build-modal__roster')!
const headings = () =>
  [...rosterEl().querySelectorAll('.build-modal__roster-name')].map((el) => el.textContent)
const tiles = () => [...rosterEl().querySelectorAll('.build-model-tile')] as HTMLElement[]
const tileFor = (label: string) =>
  tiles().find((el) => el.querySelector('.build-model-tile__label')!.textContent === label)!
const labels = () => tiles().map((el) => el.querySelector('.build-model-tile__label')!.textContent)
const lockedLabels = () =>
  tiles()
    .filter((el) => el.classList.contains('build-model-tile--locked'))
    .map((el) => el.querySelector('.build-model-tile__label')!.textContent)

/** A real pointer-down on a tile — the gesture `ModelTile` binds `startDrag` to. A drag that
 *  actually started renders `BuildDragProvider`'s own floating ghost, so its presence is the
 *  observable "this tile is a drag source". */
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

describe('Inventory page 1 — the track tabs are gone, the whole roster is on the page (doc 12 §3.2)', () => {
  it('renders one labelled section per building, all three at once', () => {
    seed({ buildingLevels: { FIRST: 1 } })
    render()
    expect(headings()).toEqual(['Barracks', 'Factory', 'Starport'])
  })

  it('renders NO track tab, and no selectable track control of any kind', () => {
    seed({ buildingLevels: { FIRST: 1 } })
    render()
    expect(container.querySelectorAll('.build-track-tab')).toHaveLength(0)
    expect(container.querySelectorAll('.build-track-tabs')).toHaveLength(0)
    expect(container.querySelectorAll('[aria-pressed]')).toHaveLength(0)
  })

  /**
   * Doc 12 §1.1's reversal, seen from the component: `legal` is EMPTY here — under the Iteration-5
   * rule this page would have been blank. Every unit of every track is on it instead.
   */
  it('shows every unit of every track with an EMPTY legal set — nothing is hidden', () => {
    seed({ buildingLevels: { FIRST: 1 }, legal: [] })
    render()
    expect(labels()).toEqual(['Marine', 'Firebat', 'Ghost', 'Vulture', 'Siege Tank', 'Wraith'])
  })

  it('shows every unit even with NOTHING built at all — the catalogue is the roster', () => {
    seed({ buildingLevels: {} })
    render()
    expect(labels()).toHaveLength(6)
  })
})

describe('Inventory page 1 — the locked state (doc 12 §3.3)', () => {
  it('greys exactly the units whose building level the player has not reached', () => {
    seed({ buildingLevels: { FIRST: 2 } })
    render()
    expect(lockedLabels()).toEqual(['Ghost', 'Vulture', 'Siege Tank', 'Wraith'])
  })

  it('prints the catalog hint under a locked tile, naming its own building and level', () => {
    seed({ buildingLevels: { FIRST: 2 } })
    render()
    expect(tileFor('Ghost').querySelector('.build-model-tile__hint')!.textContent).toBe(
      'Requires Barracks 3',
    )
    expect(tileFor('Siege Tank').querySelector('.build-model-tile__hint')!.textContent).toBe(
      'Requires Factory 2',
    )
  })

  /** Doc 12 §3.3: only the locked state explains itself, and only because the hint is printed on
   *  the card. An unlocked tile says nothing — "you can't afford this" / "it isn't your turn" are
   *  rules the server declined to explain, so neither do we. */
  it('prints no hint at all under an UNLOCKED tile', () => {
    seed({ buildingLevels: { FIRST: 2 } })
    render()
    expect(tileFor('Marine').querySelector('.build-model-tile__hint')).toBeNull()
    expect(tileFor('Marine').classList.contains('build-model-tile--locked')).toBe(false)
  })

  it('marks a locked tile aria-disabled and out of the tab order', () => {
    seed({ buildingLevels: { FIRST: 2 } })
    render()
    expect(tileFor('Ghost').getAttribute('aria-disabled')).toBe('true')
    expect(tileFor('Ghost').getAttribute('tabindex')).toBe('-1')
    expect(tileFor('Marine').getAttribute('aria-disabled')).toBeNull()
    expect(tileFor('Marine').getAttribute('tabindex')).toBe('0')
  })
})

/**
 * Doc 12 §1.1.1, the decision most likely to be "fixed" back into a `legal` gate — pinned here as
 * real pointer behaviour rather than only as the pure predicate's return value. `legal` is EMPTY in
 * both cases: an unlocked tile is a drag source anyway (the Inventory is a between-turns planning
 * surface), and only the STRUCTURAL lock withholds the gesture.
 */
describe('Inventory page 1 — draggability is the lock, never `legal` (doc 12 §1.1.1)', () => {
  it('an UNLOCKED tile starts a drag with no legal command anywhere', () => {
    seed({ buildingLevels: { FIRST: 1 }, legal: [] })
    render()
    expect(pressAndCheckDragStarted(tileFor('Marine'))).toBe(true)
  })

  it('a LOCKED tile starts no drag at all', () => {
    seed({ buildingLevels: { FIRST: 1 }, legal: [] })
    render()
    expect(pressAndCheckDragStarted(tileFor('Ghost'))).toBe(false)
  })
})

/**
 * Doc 12 §3.3's documented correctness trap, seen from the component. Zerg Guardian hangs off no
 * building at all, so it reaches the page ONLY through `technologyUnlockedUnits` — the projection
 * of the engine's own second unlock check. A building-level-only rule renders the second case here
 * for every Zerg player, forever, and looks entirely plausible doing it.
 */
describe('Inventory page 1 — the technology unlock path, by name (doc 12 §3.3)', () => {
  it('renders Zerg GUARDIAN, unlocked and draggable, from technologyUnlockedUnits alone', () => {
    seed({ buildingLevels: {}, technologyUnlockedUnits: [GUARDIAN], legal: [] })
    render()

    expect(headings()).toEqual(['Barracks', 'Factory', 'Starport', 'Technology'])
    expect(labels()).toContain('Guardian')
    expect(tileFor('Guardian').classList.contains('build-model-tile--locked')).toBe(false)
    expect(pressAndCheckDragStarted(tileFor('Guardian'))).toBe(true)
  })

  it('renders no Guardian and no Technology section without it — what the trap actually looks like', () => {
    seed({ buildingLevels: { FIRST: 3, SECOND: 3, THIRD: 3 } })
    render()

    expect(headings()).toEqual(['Barracks', 'Factory', 'Starport'])
    expect(container.textContent).not.toContain('Guardian')
  })
})

/**
 * [fix(hud): remove the "requires X" text from greyed-out units, show only on hover] The hint
 * DOM node and its exact text stay pinned by the pre-existing
 * "prints the catalog hint under a locked tile" case above (unedited — its assertion is DOM
 * text-content, unaffected by the CSS-only hover mechanism this fix adds). What's new here is the
 * accessibility split the maintainer's report specifically asked for: the hover-revealed node
 * itself is decorative (`aria-hidden`), and the SAME words are always present, hover or not, on
 * the tile's own `title`/`aria-label` — so a keyboard/assistive-tech user never depends on hover
 * state to learn why a tile is locked.
 */
describe('Inventory page 1 — the locked hint is hover-only, and stays reachable without hover', () => {
  it('marks the visible hint span aria-hidden — it is a decorative duplicate, not the accessible copy', () => {
    seed({ buildingLevels: { FIRST: 2 } })
    render()
    const hint = tileFor('Ghost').querySelector('.build-model-tile__hint')!
    expect(hint.getAttribute('aria-hidden')).toBe('true')
  })

  it('carries the SAME hint text on title and aria-label regardless of hover', () => {
    seed({ buildingLevels: { FIRST: 2 } })
    render()
    const tile = tileFor('Ghost')
    expect(tile.getAttribute('title')).toBe('Ghost — Requires Barracks 3')
    expect(tile.getAttribute('aria-label')).toBe('Ghost — locked. Requires Barracks 3')
  })
})

/**
 * [fix(hud): Worker/Transport were missing their <inPlay>/<total> and cost indicators] `UnitsPage`'s
 * top two flat purchases now compose the SAME `.build-purchase-tile` (`<InPlayCount>` + tile +
 * `<CostReadout>`) every other Inventory tile already uses — closing the seam M21 (doc 12 §5)
 * deliberately left open on this page (`13-build-modal.md` §13.22).
 */
describe('Inventory page 1 — Worker/Transport gain the shared <inPlay>/<total> + cost readout', () => {
  it('always shows a cost readout for Worker and Transport — RaceBuildCosts is never optional', () => {
    seed({ buildingLevels: {} })
    render()
    const flat = container.querySelector('.build-modal__flat')!
    const costs = [...flat.querySelectorAll('.inventory-readout__cost')]
    expect(costs).toHaveLength(2)
    // RACE_COSTS: worker { crystal: 1, gas: 0 }, transport { crystal: 1, gas: 0 } — see this file's
    // own fixture above.
    expect(flat.textContent).toContain('1')
  })

  it('renders no <inPlay>/<total> for Worker/Transport when raceBuildCounts/raceBuildComponentCounts are absent — mock-shaped honesty', () => {
    seed({ buildingLevels: {} })
    render()
    const flat = container.querySelector('.build-modal__flat')!
    expect(flat.querySelectorAll('.inventory-readout__inplay')).toHaveLength(0)
  })

  it('shows a real <inPlay>/<total> for Worker and Transport once both halves are projected', () => {
    const raceBuildComponentCounts: Record<Race, RaceBuildComponentCounts> = {
      terran: { worker: 15, transport: 7, base: 6 },
      protoss: { worker: 15, transport: 7, base: 6 },
      zerg: { worker: 15, transport: 7, base: 6 },
    }
    seed({ buildingLevels: {}, raceBuildComponentCounts, raceBuildCounts: { worker: 9, transport: 2, base: 1 } })
    render()
    const flat = container.querySelector('.build-modal__flat')!
    const inplay = [...flat.querySelectorAll('.inventory-readout__inplay')].map((el) => el.textContent)
    expect(inplay).toEqual(['9/15', '2/7'])
  })
})
