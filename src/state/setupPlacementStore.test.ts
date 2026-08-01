/**
 * setupPlacementStore — targeted coverage for the doc 04 (z-axis) additions:
 * `zAxisMajorEnd`/`zAxisEndpoints`/`beginZAxisDrag`/`setZAxisMajorEnd`, plus `endDrag`'s updated
 * contract (clears `zAxisEndpoints`, leaves `zAxisMajorEnd` alone).
 *
 * The planet/base half of this store (`beginDrag`/`setHoveredIndex`/`setProvisional`) is exercised
 * indirectly by `setupPlacementGhosts.test.ts`/`liveGestures.test.ts` and has no dedicated suite of
 * its own; this file adds one rather than mixing z-axis assertions into an unrelated module.
 */
import { describe, expect, it } from 'vitest'
import { useSetupPlacementStore } from './setupPlacementStore'
import type { ZAxisEndpoint } from './setupPlacementStore'

const major: ZAxisEndpoint = { uiPlanetId: 'tarsonis', direction: 'D' }
const minorA: ZAxisEndpoint = { uiPlanetId: 'vyctorv', direction: 'U' }
const minorB: ZAxisEndpoint = { uiPlanetId: 'braken', direction: 'L' }

function reset(): void {
  useSetupPlacementStore.setState({
    dragging: null,
    candidates: [],
    hoveredIndex: null,
    boardWideDrop: false,
    provisional: null,
    zAxisMajorEnd: null,
    zAxisEndpoints: [],
  })
}

describe('setupPlacementStore — zAxisMajorEnd / zAxisEndpoints (doc 04)', () => {
  it('setZAxisMajorEnd records the half-placed major end', () => {
    reset()
    useSetupPlacementStore.getState().setZAxisMajorEnd(major)
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).toEqual(major)
  })

  it('setZAxisMajorEnd(null) clears it', () => {
    reset()
    useSetupPlacementStore.getState().setZAxisMajorEnd(major)
    useSetupPlacementStore.getState().setZAxisMajorEnd(null)
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).toBeNull()
  })

  it('beginZAxisDrag populates zAxisEndpoints and clears candidates/boardWideDrop/hoveredIndex, without touching zAxisMajorEnd', () => {
    reset()
    useSetupPlacementStore.setState({ hoveredIndex: 2, boardWideDrop: true })
    useSetupPlacementStore.getState().setZAxisMajorEnd(major)
    useSetupPlacementStore.getState().beginZAxisDrag({ kind: 'setupZAxis', id: 'zaxis' }, [minorA, minorB])

    const s = useSetupPlacementStore.getState()
    expect(s.dragging).toEqual({ kind: 'setupZAxis', id: 'zaxis' })
    expect(s.zAxisEndpoints).toEqual([minorA, minorB])
    expect(s.candidates).toEqual([])
    expect(s.boardWideDrop).toBe(false)
    expect(s.hoveredIndex).toBeNull()
    // The major end survives a NEW drag starting — it is what the new drag's endpoint list was
    // even derived FROM (doc 04 §2: it persists across the two separate drags).
    expect(s.zAxisMajorEnd).toEqual(major)
  })

  it('endDrag clears zAxisEndpoints but leaves zAxisMajorEnd set (it outlives one drag by design)', () => {
    reset()
    useSetupPlacementStore.getState().setZAxisMajorEnd(major)
    useSetupPlacementStore.getState().beginZAxisDrag({ kind: 'setupZAxis', id: 'zaxis' }, [minorA])
    useSetupPlacementStore.getState().endDrag()

    const s = useSetupPlacementStore.getState()
    expect(s.dragging).toBeNull()
    expect(s.zAxisEndpoints).toEqual([])
    expect(s.zAxisMajorEnd).toEqual(major)
  })

  it('clearing mid-gesture (setZAxisMajorEnd(null)) returns the store to a state a fresh major-end drag can populate', () => {
    reset()
    // First drag: major endpoints only, nothing chosen yet.
    useSetupPlacementStore.getState().beginZAxisDrag({ kind: 'setupZAxis', id: 'zaxis' }, [major])
    useSetupPlacementStore.getState().endDrag()
    useSetupPlacementStore.getState().setZAxisMajorEnd(major)

    // Second drag: minor endpoints of the chosen major.
    useSetupPlacementStore.getState().beginZAxisDrag({ kind: 'setupZAxis', id: 'zaxis' }, [minorA, minorB])
    expect(useSetupPlacementStore.getState().zAxisEndpoints).toEqual([minorA, minorB])

    // Cancel mid-second-drag (Escape / re-clicking the tile, doc 04 §2 step 5): the major end
    // clears, and the NEXT drag (simulated here by the caller re-deriving from `legal` with no
    // major end and calling beginZAxisDrag again) is fed the major-endpoint list once more — the
    // store itself places no obstacle in the way of that re-derivation.
    useSetupPlacementStore.getState().setZAxisMajorEnd(null)
    useSetupPlacementStore.getState().endDrag()
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).toBeNull()

    useSetupPlacementStore.getState().beginZAxisDrag({ kind: 'setupZAxis', id: 'zaxis' }, [major])
    expect(useSetupPlacementStore.getState().zAxisEndpoints).toEqual([major])
  })

  it('beginDrag (the planet/base path) clears zAxisEndpoints too, so a stale z-axis highlight never survives a different drag starting', () => {
    reset()
    useSetupPlacementStore.getState().beginZAxisDrag({ kind: 'setupZAxis', id: 'zaxis' }, [major])
    useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'tarsonis' }, [], false)
    expect(useSetupPlacementStore.getState().zAxisEndpoints).toEqual([])
  })
})
