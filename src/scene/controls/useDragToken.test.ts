import { describe, it, expect } from 'vitest'
import { resolveUnitDropMiss } from './useDragToken'
import type { DropTarget as UiDropTarget, DropTargetId } from '../../state/uiStore'

// [Iter. 6, A2 — docs .../iteration6/02-mobilize-drag.md §3.2/§3.2.1] `resolveUnitDropMiss` is
// the pure core of `useDragToken`'s illegal-drop-miss branch: given the release point and the
// live drop-target registry, decide what (if anything) to report. This repo has no React Testing
// Library, so the drop-in-place regression — the one this change most invites, per doc 02 §3.2.1
// — is pinned here directly rather than by mounting the hook (the test bar's own suggested
// fallback, doc 02 §7).

function areaTarget(
  id: DropTargetId,
  planetId: string,
  areaIndex: number,
  x: number,
  z: number,
): UiDropTarget {
  return {
    id,
    kind: 'planet',
    worldAnchor: { x, y: 0, z },
    planetId,
    areaIndex,
    accepts: () => false, // irrelevant: resolveUnitDropMiss only runs once accepts already failed
    onDrop: () => {},
  }
}

function routeTarget(id: DropTargetId, x: number, z: number): UiDropTarget {
  return {
    id,
    kind: 'slot',
    worldAnchor: { x, y: 0, z },
    routeId: id,
    accepts: () => false,
    onDrop: () => {},
  }
}

const registry = (...targets: UiDropTarget[]): Record<DropTargetId, UiDropTarget> =>
  Object.fromEntries(targets.map((t) => [t.id, t]))

describe('resolveUnitDropMiss', () => {
  it('returns the aimed-at (planet, area) for a genuine miss', () => {
    const r = registry(areaTarget('braken#area0', 'braken', 0, 10, 0))
    expect(resolveUnitDropMiss({ x: 9, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5)).toEqual({
      toPlanetId: 'braken',
      toAreaIndex: 0,
    })
  })

  // The regression this change most invites (README/doc 02 §3.2.1): dropping a unit back on its
  // own starting area must resolve to nothing — no toast, no command.
  it('DROP-IN-PLACE: returns null when the nearest target IS the drag\'s own origin', () => {
    const r = registry(areaTarget('tarsonis#area0', 'tarsonis', 0, 0, 0))
    expect(resolveUnitDropMiss({ x: 0, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5)).toBeNull()
  })

  it('still reports a miss on the SAME planet but a DIFFERENT area than the origin', () => {
    const r = registry(areaTarget('tarsonis#area1', 'tarsonis', 1, 0, 0))
    expect(resolveUnitDropMiss({ x: 0, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5)).toEqual({
      toPlanetId: 'tarsonis',
      toAreaIndex: 1,
    })
  })

  it('still reports a miss on a DIFFERENT planet at the same area index as the origin', () => {
    const r = registry(areaTarget('braken#area0', 'braken', 0, 0, 0))
    expect(resolveUnitDropMiss({ x: 0, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5)).toEqual({
      toPlanetId: 'braken',
      toAreaIndex: 0,
    })
  })

  it('returns null when nothing is within range', () => {
    const r = registry(areaTarget('braken#area0', 'braken', 0, 100, 100))
    expect(resolveUnitDropMiss({ x: 0, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5)).toBeNull()
  })

  it('returns null when the nearest miss is not a planet-area target (e.g. a route snap)', () => {
    const r = registry(routeTarget('route-tarsonis-braken', 0, 0))
    expect(resolveUnitDropMiss({ x: 0, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5)).toBeNull()
  })

  it('an empty registry resolves to null', () => {
    expect(resolveUnitDropMiss({ x: 0, z: 0 }, {}, { planetId: 'tarsonis', areaIndex: 0 }, 2.5)).toBeNull()
  })
})
