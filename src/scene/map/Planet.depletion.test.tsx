// @vitest-environment jsdom
/**
 * Planet.depletion.test.tsx — [Iteration 12, R-C, doc 03 §3 / doc 05 §2 M0's "Planet render test"
 * row] proves `Planet.tsx`'s per-area depletion-marker composition: one `<DepletionMarker>` per
 * area whose `PlanetArea.depletion` is present and not `'NONE'`, positioned at THAT area's own
 * centroid regardless of whether a base sits there — and, the negative control that matters most
 * per this repo's own plan-doc-was-wrong history (see the milestone brief), an all-`'NONE'`/
 * all-absent planet renders ZERO of them, the "ordinary board stays byte-identical" guarantee
 * `<BattleAreaMarker>`/`<RetreatDestinationMarkers>` already make for their own surfaces.
 *
 * Mounted through plain `react-dom`, no `<Canvas>`/no real R3F reconciler — the repo's standing
 * idiom for scene components with no `@testing-library` (`BattleAreaMarker.test.tsx`,
 * `BattleMarkerToken.test.tsx`). `Planet.tsx` composes a LOT of other children
 * (`PlanetModel`/`AreaMarkers`/`BattleAreaMarker`/`OrderMarkerStack`/`UnitGroupTokens`/
 * `PendingUnitTokens`/`DebugUnitTokens`/`BaseMarker`/`RetreatDestinationMarkers`/
 * `CloakWithdrawalDestinationMarkers`), several of which suspend on an OBJ load
 * (`useLoader`/`useWorldModel`/`useBaseMarkerModel`) with no `<Suspense>` boundary in this
 * harness — so ALL of them are replaced with trivial stand-ins here; this file's only subject is
 * the depletion-marker composition Planet.tsx itself owns (the `areas.map(...)` block added by
 * this milestone), not any of those other surfaces (each already has, or will have, its own test).
 * `./tokens/DepletionMarker` is mocked too, for the identical reason (`useDepletionMarkerModel`
 * also suspends on an OBJ load) — the stub renders a plain `<group>` carrying the `state`/
 * `position` it was called with as DOM attributes, so this test can assert Planet.tsx called it
 * the right number of times, for the right areas, with the right props, without needing the real
 * geometry/texture pipeline to run (that pipeline has its own tests:
 * `depletionMarkerGeometry.test.ts`).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-three/drei', () => ({ useCursor: () => {} }))
vi.mock('./tokens/PlanetModel', () => ({ PlanetModel: () => null }))
vi.mock('./AreaMarkers', () => ({ AreaMarkers: () => null }))
vi.mock('./BattleAreaMarker', () => ({ BattleAreaMarker: () => null }))
vi.mock('./RetreatDestinationMarkers', () => ({ RetreatDestinationMarkers: () => null }))
vi.mock('./CloakWithdrawalDestinationMarkers', () => ({ CloakWithdrawalDestinationMarkers: () => null }))
vi.mock('./tokens/ZAxisMarkers', () => ({ ZAxisMarkers: () => null }))
vi.mock('./tokens/OrderSlots', () => ({ OrderMarkerStack: () => null }))
vi.mock('./tokens/UnitGroupTokens', () => ({ UnitGroupTokens: () => null }))
vi.mock('./tokens/PendingUnitTokens', () => ({ PendingUnitTokens: () => null }))
vi.mock('./tokens/DebugUnitTokens', () => ({ DebugUnitTokens: () => null }))
vi.mock('./tokens/BaseMarker', () => ({ BaseMarker: () => null }))
vi.mock('./tokens/DepletionMarker', () => ({
  DepletionMarker: ({ state, position }: { state: string; position: { x: number; z: number } }) => (
    <group data-depletion-marker="" data-state={state} data-x={position.x} data-z={position.z} />
  ),
}))

import type { PlanetArea, PlanetState } from '../../engine/types'
import { planetId, playerId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useConsoleStore } from '../../console/consoleStore'
import { areaSnappoints } from './areas'
import { PLANET_DISC_RADIUS } from '../constants'
import { Planet } from './Planet'

let container: HTMLDivElement
let root: Root | null = null

function area(index: number, depletion?: PlanetArea['depletion']): PlanetArea {
  return { id: `p-area-${index}`, index, capacity: 3, unitCategory: 'all', depletion }
}

function planet(areas: PlanetArea[], bases: PlanetState['bases'] = []): PlanetState {
  return {
    id: planetId('tarsonis'),
    pos: { x: 0, z: 0 },
    directions: ['U', 'D'],
    orderSlots: [],
    unitGroups: [],
    bases,
    areaCount: areas.length as 2 | 3 | 4,
    areas,
    zAxisStubs: [],
    zAxisRouteMarkers: [],
  }
}

function mount(p: PlanetState): void {
  act(() => {
    root = createRoot(container)
    root.render(<Planet planet={p} name="tarsonis" faceArt="/assets/planets/tarsonis.jpg" />)
  })
}

function unmount(): void {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
}

function markers(): Element[] {
  return [...container.querySelectorAll('[data-depletion-marker]')]
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useGameStore.setState({ players: [] })
  useConsoleStore.setState({ activeSeat: null, mapLive: true }) // mock mode
})

afterEach(() => {
  unmount()
  container.remove()
})

describe('Planet — depletion markers: zero for an all-NONE / all-absent planet (negative control)', () => {
  it('renders zero markers when every area is NONE', () => {
    mount(planet([area(0, 'NONE'), area(1, 'NONE'), area(2, 'NONE')]))
    expect(markers()).toHaveLength(0)
  })

  it('renders zero markers when depletion is absent (undefined) everywhere — never guessed as a marker', () => {
    mount(planet([area(0), area(1), area(2)]))
    expect(markers()).toHaveLength(0)
  })

  it('renders zero markers for a 2-area planet with no depletion data at all — the ordinary board stays byte-identical (the one <group> present is Planet.tsx\'s own outer wrapper, unrelated to this milestone)', () => {
    mount(planet([area(0), area(1)]))
    expect(markers()).toHaveLength(0)
  })
})

describe('Planet — one marker per non-NONE area', () => {
  it('renders exactly one marker for a single PARTIALLY_DEPLETED area among several NONE ones, at that area\'s own centroid', () => {
    const areas4 = areaSnappoints(4, PLANET_DISC_RADIUS)
    mount(planet([area(0, 'NONE'), area(1, 'PARTIALLY_DEPLETED'), area(2, 'NONE'), area(3, 'NONE')]))

    const found = markers()
    expect(found).toHaveLength(1)
    expect(found[0]!.getAttribute('data-state')).toBe('PARTIALLY_DEPLETED')
    expect(Number(found[0]!.getAttribute('data-x'))).toBeCloseTo(areas4[1]!.local.x, 10)
    expect(Number(found[0]!.getAttribute('data-z'))).toBeCloseTo(areas4[1]!.local.z, 10)
  })

  it('renders one marker per depleted area, each carrying its OWN state — mixed partial/full/none', () => {
    mount(
      planet([
        area(0, 'FULLY_DEPLETED'),
        area(1, 'NONE'),
        area(2, 'PARTIALLY_DEPLETED'),
        area(3, undefined),
      ]),
    )

    const byIndex = new Map(markers().map((el) => [Number(el.getAttribute('data-x')), el]))
    expect(markers()).toHaveLength(2)
    const areas4 = areaSnappoints(4, PLANET_DISC_RADIUS)
    expect(byIndex.get(areas4[0]!.local.x)?.getAttribute('data-state')).toBe('FULLY_DEPLETED')
    expect(byIndex.get(areas4[2]!.local.x)?.getAttribute('data-state')).toBe('PARTIALLY_DEPLETED')
  })

  it('an area with NO base still places its marker correctly — the marker never depends on planet.bases', () => {
    // No bases anywhere on this planet at all.
    mount(planet([area(0, 'FULLY_DEPLETED'), area(1, 'NONE')], []))
    const areas2 = areaSnappoints(2, PLANET_DISC_RADIUS)

    const found = markers()
    expect(found).toHaveLength(1)
    expect(Number(found[0]!.getAttribute('data-x'))).toBeCloseTo(areas2[0]!.local.x, 10)
    expect(Number(found[0]!.getAttribute('data-z'))).toBeCloseTo(areas2[0]!.local.z, 10)
  })

  it('a depleted area WITH a base in it still renders its own marker (coexistence, not exclusion)', () => {
    mount(
      planet(
        [area(0, 'PARTIALLY_DEPLETED'), area(1, 'NONE')],
        [{ id: 'base-1', ownerId: playerId('raynor'), areaIndex: 0 }],
      ),
    )
    expect(markers()).toHaveLength(1)
    expect(markers()[0]!.getAttribute('data-state')).toBe('PARTIALLY_DEPLETED')
  })
})
