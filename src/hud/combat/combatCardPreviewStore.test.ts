/**
 * combatCardPreviewStore.test — milestone G.5 (doc 10 §2.4). Proves the lock/unlock state machine
 * the ask specifies verbatim, the per-side independence that is its one genuinely novel requirement,
 * and the no-op-when-unchanged discipline `combatDragStore.test.ts` already established for
 * `setHoveredSlotId` (referential identity via `toBe`, zero-subscriber-calls via `vi.fn()`).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useCombatCardPreviewStore, selectPreview } from './combatCardPreviewStore'
import { cardId } from '../../engine/types'

const CARD_A = cardId(1)
const CARD_B = cardId(2)
const CARD_C = cardId(3)

beforeEach(() => {
  useCombatCardPreviewStore.setState({
    hovered: { viewer: null, opponent: null },
    locked: { viewer: null, opponent: null },
  })
})

describe('combatCardPreviewStore — initial state', () => {
  it('starts with nothing hovered or locked on either side', () => {
    const s = useCombatCardPreviewStore.getState()
    expect(s.hovered).toEqual({ viewer: null, opponent: null })
    expect(s.locked).toEqual({ viewer: null, opponent: null })
  })
})

describe('selectPreview — locked wins over hovered', () => {
  it('returns the locked card when both are set', () => {
    useCombatCardPreviewStore.setState({
      hovered: { viewer: CARD_B, opponent: null },
      locked: { viewer: CARD_A, opponent: null },
    })
    expect(selectPreview(useCombatCardPreviewStore.getState(), 'viewer')).toBe(CARD_A)
  })

  it('falls back to hovered, never straight to null, once the lock clears', () => {
    useCombatCardPreviewStore.setState({
      hovered: { viewer: CARD_B, opponent: null },
      locked: { viewer: null, opponent: null },
    })
    expect(selectPreview(useCombatCardPreviewStore.getState(), 'viewer')).toBe(CARD_B)
  })

  it('is null when neither is set', () => {
    expect(selectPreview(useCombatCardPreviewStore.getState(), 'viewer')).toBeNull()
    expect(selectPreview(useCombatCardPreviewStore.getState(), 'opponent')).toBeNull()
  })
})

describe('setHovered', () => {
  it('sets the hovered card for that side only, leaving the other side untouched', () => {
    useCombatCardPreviewStore.getState().setHovered('viewer', CARD_A)
    const s = useCombatCardPreviewStore.getState()
    expect(s.hovered.viewer).toBe(CARD_A)
    expect(s.hovered.opponent).toBeNull()
  })

  it('a hover on the opponent side never disturbs the viewer side, and vice versa — both can be non-null at once', () => {
    useCombatCardPreviewStore.getState().setHovered('viewer', CARD_A)
    useCombatCardPreviewStore.getState().setHovered('opponent', CARD_B)
    const s = useCombatCardPreviewStore.getState()
    expect(s.hovered.viewer).toBe(CARD_A)
    expect(s.hovered.opponent).toBe(CARD_B)
  })

  it('does not disturb a locked side — hovering while locked has no visible effect via selectPreview', () => {
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_A)
    useCombatCardPreviewStore.getState().setHovered('viewer', CARD_B)
    const s = useCombatCardPreviewStore.getState()
    expect(s.locked.viewer).toBe(CARD_A) // the lock itself is untouched
    expect(selectPreview(s, 'viewer')).toBe(CARD_A) // and still wins the read
  })

  describe('no-op when unchanged (doc 08 §5.1 / H3, the combatDragStore.setHoveredSlotId discipline)', () => {
    it('is a referential no-op when called twice with the SAME id', () => {
      useCombatCardPreviewStore.getState().setHovered('viewer', CARD_A)
      const after1 = useCombatCardPreviewStore.getState()
      useCombatCardPreviewStore.getState().setHovered('viewer', CARD_A)
      const after2 = useCombatCardPreviewStore.getState()
      expect(after2).toBe(after1)
    })

    it('is a referential no-op when called with null twice from the initial (null) state', () => {
      const before = useCombatCardPreviewStore.getState()
      useCombatCardPreviewStore.getState().setHovered('opponent', null)
      expect(useCombatCardPreviewStore.getState()).toBe(before)
    })

    it('does NOT notify subscribers when the id is unchanged', () => {
      useCombatCardPreviewStore.getState().setHovered('viewer', CARD_A)
      const listener = vi.fn()
      const unsubscribe = useCombatCardPreviewStore.subscribe(listener)
      useCombatCardPreviewStore.getState().setHovered('viewer', CARD_A)
      expect(listener).not.toHaveBeenCalled()
      unsubscribe()
    })

    it('DOES update — and notify — when the id genuinely changes', () => {
      const listener = vi.fn()
      const unsubscribe = useCombatCardPreviewStore.subscribe(listener)
      useCombatCardPreviewStore.getState().setHovered('viewer', CARD_A)
      expect(listener).toHaveBeenCalledTimes(1)
      expect(useCombatCardPreviewStore.getState().hovered.viewer).toBe(CARD_A)
      unsubscribe()
    })

    it('moving from a real hovered card back to null is also a real, notified change', () => {
      useCombatCardPreviewStore.getState().setHovered('viewer', CARD_A)
      const listener = vi.fn()
      const unsubscribe = useCombatCardPreviewStore.subscribe(listener)
      useCombatCardPreviewStore.getState().setHovered('viewer', null)
      expect(listener).toHaveBeenCalledTimes(1)
      expect(useCombatCardPreviewStore.getState().hovered.viewer).toBeNull()
      unsubscribe()
    })
  })
})

describe('toggleLocked — click semantics, verbatim from the ask', () => {
  it('locking a side leaves the other side entirely untouched — both can be locked simultaneously', () => {
    useCombatCardPreviewStore.getState().toggleLocked('opponent', CARD_A)
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_B)
    const s = useCombatCardPreviewStore.getState()
    expect(s.locked.opponent).toBe(CARD_A)
    expect(s.locked.viewer).toBe(CARD_B)
  })

  it('clicking the LOCKED card of this side clears it', () => {
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_A)
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_A)
    expect(useCombatCardPreviewStore.getState().locked.viewer).toBeNull()
  })

  it('clicking another card of this side REPLACES the lock', () => {
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_A)
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_B)
    expect(useCombatCardPreviewStore.getState().locked.viewer).toBe(CARD_B)
  })

  it('locking/unlocking one side never touches the other side`s lock — asserted by reference', () => {
    useCombatCardPreviewStore.getState().toggleLocked('opponent', CARD_C)
    const opponentLockedBefore = useCombatCardPreviewStore.getState().locked.opponent

    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_A)
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_B) // replace
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_B) // clear

    expect(useCombatCardPreviewStore.getState().locked.opponent).toBe(opponentLockedBefore)
  })

  it('a click on a card of the OTHER side does not touch this side`s lock', () => {
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_A)
    useCombatCardPreviewStore.getState().toggleLocked('opponent', CARD_B)
    expect(useCombatCardPreviewStore.getState().locked.viewer).toBe(CARD_A)
  })

  it('does not touch `hovered` at all', () => {
    useCombatCardPreviewStore.getState().setHovered('viewer', CARD_B)
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_A)
    expect(useCombatCardPreviewStore.getState().hovered.viewer).toBe(CARD_B)
  })
})

/**
 * Issue #66 — *"In combat ui, clicking the prominent view of a card should close the prominent
 * view again."* The display is opened by a tap on a small card in the row and covers most of a
 * phone screen, so the card that would close it is underneath the thing covering it.
 */
describe('dismiss — the prominent display closes itself', () => {
  it('closes the side outright: nothing selected afterwards', () => {
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_A)
    useCombatCardPreviewStore.getState().dismiss('viewer')
    expect(selectPreview(useCombatCardPreviewStore.getState(), 'viewer')).toBeNull()
  })

  it('clears `hovered` too — a `locked`-only clear would re-open the same card on touch', () => {
    // The touch sequence exactly: the finger emits `pointerover` (hover set) and then `click`
    // (lock set), and no `pointerout` ever follows. `toggleLocked` alone falls back to `hovered`,
    // which still holds this card — the display would not move.
    useCombatCardPreviewStore.getState().setHovered('viewer', CARD_A)
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_A)
    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_A)
    expect(selectPreview(useCombatCardPreviewStore.getState(), 'viewer')).toBe(CARD_A)

    useCombatCardPreviewStore.getState().dismiss('viewer')
    expect(useCombatCardPreviewStore.getState().hovered.viewer).toBeNull()
    expect(useCombatCardPreviewStore.getState().locked.viewer).toBeNull()
  })

  it('never touches the other side — asserted by reference', () => {
    useCombatCardPreviewStore.getState().setHovered('opponent', CARD_C)
    useCombatCardPreviewStore.getState().toggleLocked('opponent', CARD_B)
    const hoveredBefore = useCombatCardPreviewStore.getState().hovered
    const lockedBefore = useCombatCardPreviewStore.getState().locked

    useCombatCardPreviewStore.getState().toggleLocked('viewer', CARD_A)
    useCombatCardPreviewStore.getState().dismiss('viewer')

    expect(useCombatCardPreviewStore.getState().hovered.opponent).toBe(hoveredBefore.opponent)
    expect(useCombatCardPreviewStore.getState().locked.opponent).toBe(lockedBefore.opponent)
    expect(selectPreview(useCombatCardPreviewStore.getState(), 'opponent')).toBe(CARD_B)
  })

  it('is a no-op on an already-closed side — same state object, no subscriber call', () => {
    const before = useCombatCardPreviewStore.getState()
    const listener = vi.fn()
    const unsubscribe = useCombatCardPreviewStore.subscribe(listener)
    useCombatCardPreviewStore.getState().dismiss('viewer')
    unsubscribe()
    expect(listener).not.toHaveBeenCalled()
    expect(useCombatCardPreviewStore.getState().hovered).toBe(before.hovered)
    expect(useCombatCardPreviewStore.getState().locked).toBe(before.locked)
  })
})
