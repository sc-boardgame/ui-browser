import { describe, expect, it, beforeEach } from 'vitest'
import type { Command, PlayerView as WirePlayerView, UnitId } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { useLiveStore } from './liveStore'
import { setLiveSession } from './sessionRegistry'
import type { ProjectionIndex } from './projection/projectView'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import {
  liveAcceptsBuildDrop,
  liveAcceptsUnitDrop,
  liveModeActive,
  routeMarkerDraggable,
  submitBuildDrop,
  submitChosen,
} from './liveGestures'

const u = (type: string, index: number): UnitId => ({ type, index })
const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map<string, UnitId[]>([['ug-tarsonis-a0-p1', [u('marine', 0)]]]),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
  }
}

/** A session that throws if ANY method is touched — proves the hot path never fetches/submits. */
const explodingSession = new Proxy(
  {},
  {
    get() {
      throw new Error('hot path must not touch the session')
    },
  },
)

const unit = { kind: 'unitGroup', id: 'ug-tarsonis-a0-p1' }

describe('liveGestures live-mode gate', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
    setLiveSession(null)
  })

  it('liveModeActive follows activeSeat + mapLive', () => {
    expect(liveModeActive()).toBe(false)
    useConsoleStore.setState({ activeSeat: 'p1' })
    expect(liveModeActive()).toBe(true)
    useConsoleStore.setState({ mapLive: false })
    expect(liveModeActive()).toBe(false)
  })

  it('routeMarkerDraggable is true in mock, false in live (§3.6 gate)', () => {
    expect(routeMarkerDraggable()).toBe(true)
    useConsoleStore.setState({ activeSeat: 'p1' })
    expect(routeMarkerDraggable()).toBe(false)
  })
})

describe('liveAcceptsUnitDrop (hot path)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setLiveSession(explodingSession as any)
  })

  it('mock mode accepts any unitGroup (byte-identical to the old predicate) without consulting legal', () => {
    expect(liveAcceptsUnitDrop(unit, 'braken', 3)).toBe(true)
    expect(liveAcceptsUnitDrop({ kind: 'card', id: 'x' }, 'braken', 3)).toBe(false)
  })

  it('live mode accepts only where the cached legal set has a candidate — no fetch', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    const legal = [cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })]
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal(legal, 1)

    expect(liveAcceptsUnitDrop(unit, 'tarsonis', 1)).toBe(true) // legal MoveUnit into area 1
    expect(liveAcceptsUnitDrop(unit, 'tarsonis', 0)).toBe(false) // no legal move into area 0
  })

  it('live mode rejects when the legal cache is empty', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    expect(liveAcceptsUnitDrop(unit, 'tarsonis', 1)).toBe(false)
  })
})

function wireViewWithBuildFrame(planet: string): WirePlayerView {
  return {
    state: {
      flow: {
        stack: [
          {
            '@kind': 'BuildFrame',
            step: 'UNITS',
            order: { owner: 'p1', type: 'BUILD', special: false, index: 0 },
            planet,
            unitsBuilt: 0,
            baseBuilt: false,
            buildingPurchased: false,
            modulePurchased: false,
          },
        ],
      },
    },
  } as unknown as WirePlayerView
}

describe('liveAcceptsBuildDrop / submitBuildDrop (M4, BuildUnit DOM->scene drop)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null })
    useLiveStore.getState().clear()
  })

  it('accepts only where the cached legal set has a matching BuildUnit for that planet+area', () => {
    const legal = [cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })]
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal(legal, 1)

    expect(liveAcceptsBuildDrop('marine', 'tarsonis', 1)).toBe(true)
    expect(liveAcceptsBuildDrop('marine', 'tarsonis', 0)).toBe(false)
    expect(liveAcceptsBuildDrop('marine', 'braken', 1)).toBe(false) // wrong planet
  })

  it('rejects when the legal/wire cache is empty', () => {
    expect(liveAcceptsBuildDrop('marine', 'tarsonis', 1)).toBe(false)
  })

  it('submitBuildDrop routes the single candidate through the confirm mailbox (BuildUnit needsConfirm)', () => {
    const built = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [{ key: 'x', value: 2 }] })
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([built], 1)

    submitBuildDrop('marine', 'tarsonis', 1)

    expect(useConsoleStore.getState().pendingConfirm).toBe(built)
    expect(useConsoleStore.getState().open).toBe(true)
  })

  it('submitBuildDrop is a no-op when there is no matching candidate', () => {
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([], 1)

    submitBuildDrop('marine', 'tarsonis', 1)

    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })
})

describe('submitChosen routes a needsConfirm command (e.g. a chosen BuildUnit) to the mailbox', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    setLiveSession(null) // submitAndReport must not even need a session for a needsConfirm command
  })

  it('sets consoleStore.pendingConfirm instead of calling session.submit', () => {
    const built = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })
    submitChosen(built)
    expect(useConsoleStore.getState().pendingConfirm).toBe(built)
  })
})
