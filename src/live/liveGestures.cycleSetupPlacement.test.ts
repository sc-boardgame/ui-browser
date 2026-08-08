/**
 * `cycleSetupPlacement` — Iteration 13, M14 (doc `.../iteration13/02-platform-foundations.md`
 * §5.3, `04-milestones.md` §2 M14 *done when* #1/#2). This is the shared walk `SetupRotateButtons`
 * and the mousewheel handler both call — extracted out of `handleSetupPlacementWheel`, which used
 * to inline the `cycleCandidateIndex` call this file now pins as `cycleSetupPlacement`'s ONLY
 * caller of it.
 *
 * Operates directly on `state/setupPlacementStore.ts` (via `beginDrag`/`setHoveredIndex`) rather
 * than through a full `beginSetupPlanetDrag`/scene-resolution pipeline — `cycleSetupPlacement`
 * itself reads nothing but that store, so a synthetic `PlacementGhost` fixture is the whole
 * dependency. The multi-touch, real-DOM version of this same walk is pinned end to end in
 * `hud/setup/SetupRotateButtons.pointerIsolation.test.tsx`; this file is the walk's own unit test.
 *
 * ⚠️ **The H15 regression guard**: `handleSetupPlacementWheel` must return `true` for the WHOLE
 * duration of a `'setupPlanet'` drag regardless of `cycleSetupPlacement`'s own return value — see
 * the last `describe` block below. The CANONICAL pin for this is the pre-existing
 * `liveGestures.test.ts`'s "Setup planet mousewheel-rotate" suite, run UNMODIFIED (doc 02 §5.3's
 * own instruction); this file adds a second, narrower guard at the unit level.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { useConsoleStore } from '../console/consoleStore'
import { useSetupPlacementStore } from '../state/setupPlacementStore'
import type { PlacementGhost } from '../state/setupPlacementStore'
import { cycleSetupPlacement, handleSetupPlacementWheel } from './liveGestures'

function ghost(key: string, grid: { x: number; z: number }, commandIndex: number): PlacementGhost {
  return { key, grid, quarterTurns: 0, rotationY: 0, commandIndex }
}

/** Three candidates at ONE grid cell (a genuine cycle group) plus one at a DIFFERENT cell — the
 *  same "tied cell + one distinct-cell candidate" shape `liveGestures.test.ts`'s own wheel suite
 *  uses, so the cycle only ever walks within the tied group. */
function tiedCandidates(): PlacementGhost[] {
  return [
    ghost('a', { x: 0, z: 0 }, 0),
    ghost('b', { x: 0, z: 0 }, 1),
    ghost('c', { x: 0, z: 0 }, 2),
    ghost('d', { x: 5, z: 5 }, 3),
  ]
}

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useSetupPlacementStore.getState().endDrag()
})

describe('cycleSetupPlacement — the one walk (done when #1)', () => {
  it('steps forward through the hovered cell\'s group and wraps', () => {
    useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, tiedCandidates(), false)
    useSetupPlacementStore.getState().setHoveredIndex(0)

    expect(cycleSetupPlacement(1)).toBe(true)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1)
    expect(cycleSetupPlacement(1)).toBe(true)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(2)
    expect(cycleSetupPlacement(1)).toBe(true) // wraps
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(0)
  })

  it('steps backward the opposite way', () => {
    useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, tiedCandidates(), false)
    useSetupPlacementStore.getState().setHoveredIndex(0)

    expect(cycleSetupPlacement(-1)).toBe(true)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(2) // wraps the other way
  })

  it('never crosses into a candidate at a DIFFERENT grid cell', () => {
    const candidates = tiedCandidates()
    useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, candidates, false)
    useSetupPlacementStore.getState().setHoveredIndex(2) // last member of the tied group

    cycleSetupPlacement(1)
    // Wraps back to index 0 of the SAME group, never to index 3 (the distinct-cell candidate).
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(0)
  })

  it('returns false and leaves hoveredIndex untouched when nothing is hovered', () => {
    useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, tiedCandidates(), false)
    expect(cycleSetupPlacement(1)).toBe(false)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBeNull()
  })

  it('returns false for a lone candidate — nothing to cycle to', () => {
    const candidates = [ghost('a', { x: 0, z: 0 }, 0)]
    useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, candidates, false)
    useSetupPlacementStore.getState().setHoveredIndex(0)

    expect(cycleSetupPlacement(1)).toBe(false)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(0)
  })

  it('returns false when no setupPlanet drag is in flight — a setupBase drag does not repurpose it', () => {
    useSetupPlacementStore.getState().beginDrag({ kind: 'setupBase', id: 'base' }, [], false)
    expect(cycleSetupPlacement(1)).toBe(false)
  })

  it('returns false with no drag at all', () => {
    expect(cycleSetupPlacement(1)).toBe(false)
  })
})

// H15 — a narrower unit-level guard alongside the canonical, UNMODIFIED pin in
// `liveGestures.test.ts`'s own "Setup planet mousewheel-rotate" suite (done when #2).
describe('handleSetupPlacementWheel — consumed for the whole drag, independent of cycleSetupPlacement (H15)', () => {
  it('returns true even when the notch has nothing to cycle to (lone candidate)', () => {
    const candidates = [ghost('a', { x: 0, z: 0 }, 0)]
    useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, candidates, false)
    useSetupPlacementStore.getState().setHoveredIndex(0)

    expect(cycleSetupPlacement(1)).toBe(false) // the cycle itself: nothing moved
    expect(handleSetupPlacementWheel(1)).toBe(true) // the wheel: still consumed
  })

  it('returns true even with nothing hovered at all', () => {
    useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, tiedCandidates(), false)
    expect(handleSetupPlacementWheel(1)).toBe(true)
  })

  it('returns false outside a setupPlanet drag — the two functions agree there', () => {
    expect(cycleSetupPlacement(1)).toBe(false)
    expect(handleSetupPlacementWheel(1)).toBe(false)
  })
})
