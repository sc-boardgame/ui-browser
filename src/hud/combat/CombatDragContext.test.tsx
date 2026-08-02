// @vitest-environment jsdom
/**
 * CombatDragContext.test — doc 07 §3's D.1 acceptance line: "Listeners are torn down on EVERY exit
 * path including `pointercancel`" (asserted here as three SEPARATE cases — normal release, cancel,
 * unmount mid-drag, per this milestone's own brief), plus the release-routing glue (assign/unassign/
 * none) that hands off to `combatStore`.
 *
 * `combatDrop.ts` (D.2) is still a Wave-0 stub that throws — it is being written concurrently by a
 * sibling agent — so it is FULLY mocked here (not a partial `vi.mock` of a module anything else in
 * this test's tree imports transitively; `CombatDragContext.tsx` is the only importer in this file's
 * render tree). Every other module this file touches (`combatStore`, `combatDragStore`,
 * `combatSceneLayout`, `combatModel`, `combatPan`) is real and already landed — using the real ones
 * is what lets this file prove the ACTUAL wiring rather than a mock agreeing with itself.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./combatDrop', () => ({
  candidateSlotsFor: vi.fn(() => []),
  resolveCombatRelease: vi.fn(() => ({ kind: 'none' })),
}))

import { candidateSlotsFor, resolveCombatRelease } from './combatDrop'
import { CombatDragProvider } from './CombatDragContext'
import { useCombatDrag } from './combatDragApi'
import type { CombatDragApi } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { getCombatPointer } from './combatDragPointer'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import type { CombatDragPayload } from './combatTypes'

const STAGING_PAYLOAD: CombatDragPayload = {
  kind: 'combatUnit',
  unitId: 'u1',
  from: { kind: 'staging' },
  unitDefId: 'MARINE',
  color: '#fff',
}
const SUPPORT_PAYLOAD: CombatDragPayload = {
  kind: 'combatUnit',
  unitId: 'u2',
  from: { kind: 'support', row: 0 },
  unitDefId: 'ZERGLING',
  color: '#0f0',
}

let container: HTMLDivElement
let root: Root | null = null
let api: CombatDragApi | null = null
let addSpy: ReturnType<typeof vi.spyOn>
let removeSpy: ReturnType<typeof vi.spyOn>

function Harness() {
  api = useCombatDrag()
  return null
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <CombatDragProvider>
        <Harness />
      </CombatDragProvider>,
    )
  })
}

function callsFor(spy: ReturnType<typeof vi.spyOn>, type: string): number {
  return spy.mock.calls.filter((c: unknown[]) => c[0] === type).length
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  api = null
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useCombatDragStore.setState({ dragging: false, payload: null, hoveredSlotId: null })
  vi.mocked(candidateSlotsFor).mockReset().mockReturnValue([])
  vi.mocked(resolveCombatRelease).mockReset().mockReturnValue({ kind: 'none' })
  addSpy = vi.spyOn(window, 'addEventListener')
  removeSpy = vi.spyOn(window, 'removeEventListener')
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  addSpy.mockRestore()
  removeSpy.mockRestore()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useCombatDragStore.setState({ dragging: false, payload: null, hoveredSlotId: null })
})

describe('CombatDragProvider — start: discrete state flips once, listeners attach once', () => {
  it('startDrag flips combatDragStore.dragging and records the payload', () => {
    mount()
    act(() => api!.startDrag(STAGING_PAYLOAD, 10, 20))
    expect(useCombatDragStore.getState().dragging).toBe(true)
    expect(useCombatDragStore.getState().payload).toBe(STAGING_PAYLOAD)
  })

  it('attaches exactly one pointermove/pointerup/pointercancel window listener', () => {
    mount()
    act(() => api!.startDrag(STAGING_PAYLOAD, 10, 20))
    expect(callsFor(addSpy, 'pointermove')).toBe(1)
    expect(callsFor(addSpy, 'pointerup')).toBe(1)
    expect(callsFor(addSpy, 'pointercancel')).toBe(1)
  })
})

describe('CombatDragProvider — move: the pointer ref only, never React/store state', () => {
  it('pointermove writes ONLY combatDragPointer — no combatDragStore write, no hit test', () => {
    mount()
    act(() => api!.startDrag(STAGING_PAYLOAD, 10, 20))
    const before = useCombatDragStore.getState()
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 111, clientY: 222 }))
    })
    expect(getCombatPointer()).toEqual({ clientX: 111, clientY: 222 })
    expect(useCombatDragStore.getState()).toBe(before) // referentially unchanged
    expect(candidateSlotsFor).not.toHaveBeenCalled()
    expect(resolveCombatRelease).not.toHaveBeenCalled()
  })
})

describe('CombatDragProvider — release: pointerup resolves through combatDrop.ts and routes the result', () => {
  it('an "assign" release calls combatStore.assignSupport exactly once, with the resolved args', () => {
    const assignSupport = vi.fn()
    useCombatStore.setState({ assignSupport })
    vi.mocked(resolveCombatRelease).mockReturnValue({ kind: 'assign', unitId: 'u1', row: 2 })
    mount()

    act(() => api!.startDrag(STAGING_PAYLOAD, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 50, clientY: 60 })))

    expect(candidateSlotsFor).toHaveBeenCalledWith(STAGING_PAYLOAD, expect.any(Object))
    expect(resolveCombatRelease).toHaveBeenCalledWith(STAGING_PAYLOAD, null)
    expect(assignSupport).toHaveBeenCalledTimes(1)
    expect(assignSupport).toHaveBeenCalledWith('u1', 2)
    expect(useCombatDragStore.getState().dragging).toBe(false)
    expect(useCombatDragStore.getState().payload).toBeNull()
  })

  it('an "unassign" release calls combatStore.unassignSupport', () => {
    const unassignSupport = vi.fn()
    useCombatStore.setState({ unassignSupport })
    vi.mocked(resolveCombatRelease).mockReturnValue({ kind: 'unassign', unitId: 'u2' })
    mount()

    act(() => api!.startDrag(SUPPORT_PAYLOAD, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 999, clientY: 999 })))

    expect(unassignSupport).toHaveBeenCalledWith('u2')
  })

  it('a "none" release calls NEITHER combatStore action — a plain miss is silent', () => {
    const assignSupport = vi.fn()
    const unassignSupport = vi.fn()
    useCombatStore.setState({ assignSupport, unassignSupport })
    vi.mocked(resolveCombatRelease).mockReturnValue({ kind: 'none' })
    mount()

    act(() => api!.startDrag(STAGING_PAYLOAD, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 999, clientY: 999 })))

    expect(assignSupport).not.toHaveBeenCalled()
    expect(unassignSupport).not.toHaveBeenCalled()
  })

  it('removes all three window listeners on pointerup, and a later pointermove is inert', () => {
    mount()
    act(() => api!.startDrag(STAGING_PAYLOAD, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 1, clientY: 1 })))

    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)

    const before = useCombatDragStore.getState()
    act(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: 5, clientY: 5 })))
    expect(useCombatDragStore.getState()).toBe(before)
  })
})

describe('CombatDragProvider — pointercancel: treated as a miss, resolved WITHOUT a ground/candidate query', () => {
  it('resolves via resolveCombatRelease(payload, null) directly — candidateSlotsFor is never called', () => {
    const assignSupport = vi.fn()
    useCombatStore.setState({ assignSupport })
    vi.mocked(resolveCombatRelease).mockReturnValue({ kind: 'none' })
    mount()

    act(() => api!.startDrag(STAGING_PAYLOAD, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointercancel')))

    expect(candidateSlotsFor).not.toHaveBeenCalled()
    expect(resolveCombatRelease).toHaveBeenCalledWith(STAGING_PAYLOAD, null)
    expect(assignSupport).not.toHaveBeenCalled()
    expect(useCombatDragStore.getState().dragging).toBe(false)
  })

  it('removes all three listeners on pointercancel', () => {
    mount()
    act(() => api!.startDrag(STAGING_PAYLOAD, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointercancel')))

    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)
  })

  it('a support-sourced cancel still routes to unassignSupport — the miss table applies identically', () => {
    const unassignSupport = vi.fn()
    useCombatStore.setState({ unassignSupport })
    vi.mocked(resolveCombatRelease).mockReturnValue({ kind: 'unassign', unitId: 'u2' })
    mount()

    act(() => api!.startDrag(SUPPORT_PAYLOAD, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointercancel')))

    expect(unassignSupport).toHaveBeenCalledWith('u2')
  })
})

describe('CombatDragProvider — unmount mid-drag tears down listeners without resolving a release', () => {
  it('removes all three listeners, resets combatDragStore, but calls no combatStore action', () => {
    const assignSupport = vi.fn()
    const unassignSupport = vi.fn()
    useCombatStore.setState({ assignSupport, unassignSupport })
    mount()

    act(() => api!.startDrag(STAGING_PAYLOAD, 10, 20))
    expect(useCombatDragStore.getState().dragging).toBe(true)

    act(() => {
      root!.unmount()
    })
    root = null

    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)
    expect(useCombatDragStore.getState().dragging).toBe(false)
    expect(useCombatDragStore.getState().payload).toBeNull()
    expect(assignSupport).not.toHaveBeenCalled()
    expect(unassignSupport).not.toHaveBeenCalled()
    expect(resolveCombatRelease).not.toHaveBeenCalled()
  })

  it('unmounting with NO drag in progress removes no pointer listeners (nothing was ever added)', () => {
    mount()
    act(() => {
      root!.unmount()
    })
    root = null
    expect(callsFor(removeSpy, 'pointermove')).toBe(0)
    expect(callsFor(removeSpy, 'pointerup')).toBe(0)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(0)
  })
})

describe('CombatDragProvider — a second gesture after the first completes uses fresh listeners', () => {
  it('does not leak or double-fire across two sequential drags', () => {
    mount()
    vi.mocked(resolveCombatRelease).mockReturnValue({ kind: 'none' })

    act(() => api!.startDrag(STAGING_PAYLOAD, 10, 20))
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 1, clientY: 1 })))
    addSpy.mockClear()
    removeSpy.mockClear()

    act(() => api!.startDrag(SUPPORT_PAYLOAD, 30, 40))
    expect(callsFor(addSpy, 'pointermove')).toBe(1)
    expect(callsFor(addSpy, 'pointerup')).toBe(1)
    expect(callsFor(addSpy, 'pointercancel')).toBe(1)

    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 2, clientY: 2 })))
    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)
  })

  it('a re-entrant startDrag while a gesture is already in flight tears down the stale listeners first', () => {
    mount()
    act(() => api!.startDrag(STAGING_PAYLOAD, 10, 20))
    addSpy.mockClear()
    removeSpy.mockClear()

    act(() => api!.startDrag(SUPPORT_PAYLOAD, 30, 40))

    // The stale gesture's three listeners came off, and exactly one fresh set went on.
    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)
    expect(callsFor(addSpy, 'pointermove')).toBe(1)
    expect(callsFor(addSpy, 'pointerup')).toBe(1)
    expect(callsFor(addSpy, 'pointercancel')).toBe(1)
    expect(useCombatDragStore.getState().payload).toBe(SUPPORT_PAYLOAD)

    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 1, clientY: 1 })))
  })
})
