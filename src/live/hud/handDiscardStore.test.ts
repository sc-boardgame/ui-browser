/**
 * handDiscardStore.test.ts — the discard picks' own store.
 *
 * Small on purpose: this store holds a `Set` and knows nothing else (every server fact lives in the
 * pure `../handDiscard.ts`, which has its own tests). What IS worth pinning is the one non-obvious
 * property its implementation buys — `clear()` on an already-empty selection keeps the SAME `Set`
 * identity — because that is a rendering property, not a bookkeeping one: `CardHand.tsx` calls
 * `clearHandDiscardPicks()` on every inactive frame, and a fresh `Set` each time would re-render the
 * whole seven-card fan on every re-seed for nothing.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { cardId } from '../../engine/types'
import { useHandDiscardStore } from './handDiscardStore'

const A = cardId(10)
const B = cardId(11)

beforeEach(() => {
  useHandDiscardStore.setState({ selected: new Set() })
})

describe('useHandDiscardStore', () => {
  it('starts empty', () => {
    expect(useHandDiscardStore.getState().selected.size).toBe(0)
  })

  it('toggle adds, and toggling the same card again removes it', () => {
    const { toggle } = useHandDiscardStore.getState()
    toggle(A)
    expect([...useHandDiscardStore.getState().selected]).toEqual([A])
    toggle(B)
    expect(useHandDiscardStore.getState().selected.size).toBe(2)
    toggle(A)
    expect([...useHandDiscardStore.getState().selected]).toEqual([B])
  })

  it('never mutates the previous Set in place — a subscriber sees a new identity per change', () => {
    const before = useHandDiscardStore.getState().selected
    useHandDiscardStore.getState().toggle(A)
    const after = useHandDiscardStore.getState().selected
    expect(after).not.toBe(before)
    expect(before.size).toBe(0)
  })

  it('clear drops every pick', () => {
    useHandDiscardStore.getState().toggle(A)
    useHandDiscardStore.getState().toggle(B)
    useHandDiscardStore.getState().clear()
    expect(useHandDiscardStore.getState().selected.size).toBe(0)
  })

  // The property `CardHand.tsx`'s unconditional per-frame clear depends on — see this file's header.
  it('clear on an already-empty selection is a true no-op, keeping the same Set identity', () => {
    const before = useHandDiscardStore.getState().selected
    useHandDiscardStore.getState().clear()
    expect(useHandDiscardStore.getState().selected).toBe(before)
  })
})
