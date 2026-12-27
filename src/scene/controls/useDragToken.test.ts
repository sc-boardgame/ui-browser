import { describe, it, expect } from 'vitest'
import { classifyUnitDragRelease, isOverUnitOrigin, resolveUnitDropMiss } from './useDragToken'
import { DRAG_THRESHOLD_PX } from '../dnd/clickVsDrag'
import type { DropTarget as UiDropTarget, DropTargetId } from '../../state/uiStore'

// `resolveUnitDropMiss` is the pure core of `useDragToken`'s illegal-drop-miss branch: given the
// release point and the live drop-target registry, decide what (if anything) to report.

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
    expect(
      resolveUnitDropMiss({ x: 9, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5),
    ).toEqual({
      toPlanetId: 'braken',
      toAreaIndex: 0,
    })
  })

  it("DROP-IN-PLACE: returns null when the nearest target IS the drag's own origin", () => {
    const r = registry(areaTarget('tarsonis#area0', 'tarsonis', 0, 0, 0))
    expect(
      resolveUnitDropMiss({ x: 0, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5),
    ).toBeNull()
  })

  it('still reports a miss on the SAME planet but a DIFFERENT area than the origin', () => {
    const r = registry(areaTarget('tarsonis#area1', 'tarsonis', 1, 0, 0))
    expect(
      resolveUnitDropMiss({ x: 0, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5),
    ).toEqual({
      toPlanetId: 'tarsonis',
      toAreaIndex: 1,
    })
  })

  it('still reports a miss on a DIFFERENT planet at the same area index as the origin', () => {
    const r = registry(areaTarget('braken#area0', 'braken', 0, 0, 0))
    expect(
      resolveUnitDropMiss({ x: 0, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5),
    ).toEqual({
      toPlanetId: 'braken',
      toAreaIndex: 0,
    })
  })

  it('returns null when nothing is within range', () => {
    const r = registry(areaTarget('braken#area0', 'braken', 0, 100, 100))
    expect(
      resolveUnitDropMiss({ x: 0, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5),
    ).toBeNull()
  })

  it('returns null when the nearest miss is not a planet-area target (e.g. a route snap)', () => {
    const r = registry(routeTarget('route-tarsonis-braken', 0, 0))
    expect(
      resolveUnitDropMiss({ x: 0, z: 0 }, r, { planetId: 'tarsonis', areaIndex: 0 }, 2.5),
    ).toBeNull()
  })

  it('an empty registry resolves to null', () => {
    expect(
      resolveUnitDropMiss({ x: 0, z: 0 }, {}, { planetId: 'tarsonis', areaIndex: 0 }, 2.5),
    ).toBeNull()
  })
})

// `classifyUnitDragRelease` is the FIRST fork of the three-way pointer-up split
// (`useDragToken.ts`'s `up`), consulted only once a release has already failed to land on a
// valid drop target (a hit always commits, tested nowhere here — this repo has no way to mount
// the hook, so the commit branch is proven by `AreaMarkers`' own `onDrop` wiring instead).
describe('classifyUnitDragRelease (doc 08 §4.1 — the click vs. drag-miss fork)', () => {
  it('CLICK: a release at the exact press point', () => {
    expect(classifyUnitDragRelease({ x: 100, y: 100 }, { x: 100, y: 100 })).toBe('click')
  })

  it('CLICK: a release within the threshold of the press point', () => {
    expect(
      classifyUnitDragRelease({ x: 100, y: 100 }, { x: 100 + DRAG_THRESHOLD_PX, y: 100 }),
    ).toBe('click')
  })

  it('CLICK: the threshold boundary itself counts as a click (isClickNotDrag is <=, not <)', () => {
    expect(classifyUnitDragRelease({ x: 0, y: 0 }, { x: 0, y: DRAG_THRESHOLD_PX })).toBe('click')
  })

  it('MISS: a release just past the threshold', () => {
    expect(classifyUnitDragRelease({ x: 0, y: 0 }, { x: DRAG_THRESHOLD_PX + 1, y: 0 })).toBe('miss')
  })

  it('MISS: a release far away from the press point', () => {
    expect(classifyUnitDragRelease({ x: 0, y: 0 }, { x: 500, y: 500 })).toBe('miss')
  })

  it('MISS: defensively, when no press point was recorded at all', () => {
    expect(classifyUnitDragRelease(undefined, { x: 0, y: 0 })).toBe('miss')
  })
})

describe('isOverUnitOrigin', () => {
  const registry = {
    a: { id: 'a', planetId: 'tarsonis', areaIndex: 0, worldAnchor: { x: 0, y: 0, z: 0 } },
    b: { id: 'b', planetId: 'tarsonis', areaIndex: 1, worldAnchor: { x: 2, y: 0, z: 0 } },
  } as never
  const origin = { planetId: 'tarsonis', areaIndex: 0 }

  it('is true as long as no other area is nearer, so a short slip moves nothing', () => {
    expect(isOverUnitOrigin({ x: 0.8, z: 0 }, registry, origin, 5)).toBe(true)
    expect(isOverUnitOrigin({ x: 1.2, z: 0 }, registry, origin, 5)).toBe(false)
  })

  it('is false without a known origin', () => {
    expect(isOverUnitOrigin({ x: 0, z: 0 }, registry, {}, 5)).toBe(false)
  })
})
