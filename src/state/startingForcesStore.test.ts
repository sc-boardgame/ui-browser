import { beforeEach, describe, expect, it } from 'vitest'
import type { PlaceStartingForces } from 'sc-console/core'
import { useStartingForcesStore } from './startingForcesStore'

const candidate = (over: Partial<PlaceStartingForces> = {}): PlaceStartingForces =>
  ({
    '@type': 'PlaceStartingForces',
    player: 'p1',
    unitAreaIndexes: [0, 0, 0],
    transportRoute: 7,
    ...over,
  }) as unknown as PlaceStartingForces

describe('startingForcesStore', () => {
  beforeEach(() => {
    useStartingForcesStore.getState().clear()
  })

  it('starts empty: no draft, no placed, no transport route', () => {
    const s = useStartingForcesStore.getState()
    expect(s.draft).toBeNull()
    expect(s.placed.size).toBe(0)
    expect(s.transportUiRoute).toBeNull()
  })

  it('seed sets the draft and resets placed/transportUiRoute', () => {
    useStartingForcesStore.getState().seed(candidate())
    const s = useStartingForcesStore.getState()
    expect(s.draft).toEqual(candidate())
    expect(s.placed.size).toBe(0)
    expect(s.transportUiRoute).toBeNull()
  })

  it('seed is a no-op once a draft already exists', () => {
    useStartingForcesStore.getState().seed(candidate())
    useStartingForcesStore.getState().assign(0, 2)
    useStartingForcesStore.getState().seed(candidate({ unitAreaIndexes: [9, 9, 9] }))
    expect(useStartingForcesStore.getState().draft?.unitAreaIndexes).toEqual([2, 0, 0])
  })

  it('assign goes through withAreaAssignment and leaves other indexes untouched', () => {
    useStartingForcesStore.getState().seed(candidate())
    useStartingForcesStore.getState().assign(1, 2)
    const s = useStartingForcesStore.getState()
    expect(s.draft?.unitAreaIndexes).toEqual([0, 2, 0])
    expect(s.placed.has(1)).toBe(true)
    expect(s.placed.size).toBe(1)
  })

  it('assign is a no-op when there is no draft yet', () => {
    useStartingForcesStore.getState().assign(0, 1)
    expect(useStartingForcesStore.getState().draft).toBeNull()
    expect(useStartingForcesStore.getState().placed.size).toBe(0)
  })

  it('unassign shrinks placed WITHOUT mutating the draft array', () => {
    useStartingForcesStore.getState().seed(candidate())
    useStartingForcesStore.getState().assign(0, 2)
    useStartingForcesStore.getState().unassign(0)
    const s = useStartingForcesStore.getState()
    expect(s.placed.has(0)).toBe(false)
    expect(s.draft?.unitAreaIndexes).toEqual([2, 0, 0]) // draft untouched by unassign itself
  })

  it('setTransportRoute records both the ui id and the wire RouteId on the draft', () => {
    useStartingForcesStore.getState().seed(candidate())
    useStartingForcesStore.getState().setTransportRoute('route-tarsonis-braken', 42)
    const s = useStartingForcesStore.getState()
    expect(s.transportUiRoute).toBe('route-tarsonis-braken')
    expect(s.draft?.transportRoute).toBe(42)
  })

  it('setTransportRoute(null, null) clears the ui selection without touching the stale draft route', () => {
    useStartingForcesStore.getState().seed(candidate())
    useStartingForcesStore.getState().setTransportRoute('route-tarsonis-braken', 42)
    useStartingForcesStore.getState().setTransportRoute(null, null)
    const s = useStartingForcesStore.getState()
    expect(s.transportUiRoute).toBeNull()
    expect(s.draft?.transportRoute).toBe(42) // stale but harmless — see the store's own doc comment
  })

  it('clear resets everything', () => {
    useStartingForcesStore.getState().seed(candidate())
    useStartingForcesStore.getState().assign(0, 1)
    useStartingForcesStore.getState().setTransportRoute('route-a-b', 1)
    useStartingForcesStore.getState().clear()
    const s = useStartingForcesStore.getState()
    expect(s.draft).toBeNull()
    expect(s.placed.size).toBe(0)
    expect(s.transportUiRoute).toBeNull()
  })

  it('is NOT cleared by anything other than an explicit clear() — a rejection must survive (doc 05 §6)', () => {
    useStartingForcesStore.getState().seed(candidate())
    useStartingForcesStore.getState().assign(0, 1)
    useStartingForcesStore.getState().assign(1, 2)
    // Simulate "submit rejected" — the caller (liveGestures.submitStartingForces) does NOT call
    // clear() on a rejection, so nothing here should reset the assignment.
    const s = useStartingForcesStore.getState()
    expect(s.placed.size).toBe(2)
    expect(s.draft?.unitAreaIndexes).toEqual([1, 2, 0])
  })
})
