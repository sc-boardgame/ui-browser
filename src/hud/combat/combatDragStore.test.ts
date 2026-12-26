/**
 * combatDragStore.test — doc 07 §3's D.1 acceptance line, verbatim: listener teardown is
 * `CombatDragContext.test.tsx`'s job (the store has no listeners of its own), but
 * "`hoveredSlotId`'s setter is a no-op when unchanged (asserted by referential equality)"
 * belongs here, against the store directly.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useCombatDragStore } from './combatDragStore'
import type { CombatDragPayload } from './combatTypes'

const PAYLOAD: CombatDragPayload = {
  kind: 'combatUnit',
  unitId: 'u1',
  from: { kind: 'staging' },
  unitDefId: 'MARINE',
  color: '#abc123',
}

beforeEach(() => {
  useCombatDragStore.setState({ dragging: false, payload: null, hoveredSlotId: null })
})

describe('combatDragStore — initial state', () => {
  it('starts with no drag in flight', () => {
    const s = useCombatDragStore.getState()
    expect(s.dragging).toBe(false)
    expect(s.payload).toBeNull()
    expect(s.hoveredSlotId).toBeNull()
  })
})

describe('combatDragStore.begin', () => {
  it('flips dragging, stores the payload, and clears a stale hover left over from a prior gesture', () => {
    useCombatDragStore.setState({ hoveredSlotId: 'stale-from-last-gesture' })
    useCombatDragStore.getState().begin(PAYLOAD)
    const s = useCombatDragStore.getState()
    expect(s.dragging).toBe(true)
    expect(s.payload).toBe(PAYLOAD)
    expect(s.hoveredSlotId).toBeNull()
  })
})

describe('combatDragStore.setHoveredSlotId — no-op when unchanged (doc 07 §3, doc 08 §5.1)', () => {
  it('is a referential no-op when called twice with the SAME id', () => {
    useCombatDragStore.getState().setHoveredSlotId('sk0-viewer-support-0')
    const after1 = useCombatDragStore.getState()
    useCombatDragStore.getState().setHoveredSlotId('sk0-viewer-support-0')
    const after2 = useCombatDragStore.getState()
    expect(after2).toBe(after1) // referential equality — NOT a fresh state object
  })

  it('is a referential no-op when called with null twice from the initial (null) state', () => {
    const before = useCombatDragStore.getState()
    useCombatDragStore.getState().setHoveredSlotId(null)
    expect(useCombatDragStore.getState()).toBe(before)
  })

  it('does NOT notify subscribers when the id is unchanged', () => {
    useCombatDragStore.getState().setHoveredSlotId('sk1-viewer-support-0')
    const listener = vi.fn()
    const unsubscribe = useCombatDragStore.subscribe(listener)
    useCombatDragStore.getState().setHoveredSlotId('sk1-viewer-support-0')
    expect(listener).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('DOES update — and notify — when the id genuinely changes', () => {
    const listener = vi.fn()
    const unsubscribe = useCombatDragStore.subscribe(listener)
    useCombatDragStore.getState().setHoveredSlotId('sk2-viewer-support-0')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(useCombatDragStore.getState().hoveredSlotId).toBe('sk2-viewer-support-0')
    unsubscribe()
  })

  it('moving from a real slot id back to null is also a real, notified change', () => {
    useCombatDragStore.getState().setHoveredSlotId('sk3-viewer-support-0')
    const listener = vi.fn()
    const unsubscribe = useCombatDragStore.subscribe(listener)
    useCombatDragStore.getState().setHoveredSlotId(null)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(useCombatDragStore.getState().hoveredSlotId).toBeNull()
    unsubscribe()
  })
})

describe('combatDragStore.end', () => {
  it('clears dragging, payload and hoveredSlotId from a fully in-flight gesture', () => {
    useCombatDragStore.getState().begin(PAYLOAD)
    useCombatDragStore.getState().setHoveredSlotId('sk0-viewer-support-0')
    useCombatDragStore.getState().end()
    const s = useCombatDragStore.getState()
    expect(s.dragging).toBe(false)
    expect(s.payload).toBeNull()
    expect(s.hoveredSlotId).toBeNull()
  })

  it('is safe to call when nothing is in flight (unmount-with-no-drag path)', () => {
    expect(() => useCombatDragStore.getState().end()).not.toThrow()
    const s = useCombatDragStore.getState()
    expect(s.dragging).toBe(false)
    expect(s.payload).toBeNull()
  })
})
