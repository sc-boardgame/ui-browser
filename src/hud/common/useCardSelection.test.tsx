// @vitest-environment jsdom
/**
 * useCardSelection (iteration 14, M8) — the shared click-away contract that replaces `CardHand`'s
 * old per-component `document` listener (hazard H4, docs .../iteration14/05-prominent-display-and-
 * touch.md §3, .../02-architecture.md §4). Three things pinned here, matching that spec verbatim:
 *
 *  1. A `pointerdown` OUTSIDE every registered container and outside `.hud-card-enlarged` clears
 *     the selection.
 *  2. A `pointerdown` INSIDE any registered container does NOT clear it — tested with TWO
 *     simultaneously-mounted consumers (standing in for the hand and an in-play strip), so a click
 *     inside strip B must not be treated as "outside" strip A's own container.
 *  3. A `pointerdown` inside the portaled `.hud-card-enlarged` overlay does NOT clear it either.
 *
 * Plus the structural claim hazard H4 exists for: however many consumers are mounted, there is
 * exactly ONE `document`-level `pointerdown` listener, not one per consumer.
 */
import { act, useRef } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCardSelection } from './useCardSelection'
import { useUiStore } from '../../state/uiStore'
import { cardId } from '../../engine/types'
import type { CardId } from '../../engine/types'

const CARD_A = cardId(1)
const CARD_B = cardId(2)

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useUiStore.getState().setSelectedCardId(null)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  useUiStore.getState().setSelectedCardId(null)
})

/** One stand-in "cluster" (the hand, an in-play strip, …): a container `<div>` with a button per
 *  card that toggles selection through the hook, exactly as `CardHand`'s per-card `onClick` does. */
function Cluster({ testId, cardIds }: { testId: string; cardIds: CardId[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const { selectedCardId, toggle, clear, isSelected } = useCardSelection(containerRef)
  return (
    <div ref={containerRef} data-testid={testId}>
      {cardIds.map((id) => (
        <button key={id} data-testid={`${testId}-card-${id}`} onClick={() => toggle(id)}>
          {isSelected(id) ? 'selected' : 'idle'}
        </button>
      ))}
      {/* [Live report, iteration 14 — the combat hand's hold-during-placement] The third writer.
          A mid-press dismissal that no `pointerdown` can express, because the finger never lifted. */}
      <button data-testid={`${testId}-clear`} onClick={() => clear()}>
        clear
      </button>
      <span data-testid={`${testId}-selected`}>{selectedCardId ?? 'none'}</span>
    </div>
  )
}

function render(el: ReactElement) {
  act(() => {
    root = createRoot(container)
    root.render(el)
  })
}

function pointerDownOn(el: Element) {
  act(() => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  })
}

describe('useCardSelection — single container', () => {
  it('clicking a card selects it (writes uiStore.selectedCardId)', () => {
    render(<Cluster testId="hand" cardIds={[CARD_A, CARD_B]} />)
    const btn = container.querySelector('[data-testid="hand-card-1"]') as HTMLElement
    act(() => btn.click())
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)
  })

  it('clicking the SAME card again deselects it (toggle)', () => {
    render(<Cluster testId="hand" cardIds={[CARD_A, CARD_B]} />)
    const btn = container.querySelector('[data-testid="hand-card-1"]') as HTMLElement
    act(() => btn.click())
    act(() => btn.click())
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })

  it('[live report] clear() empties the slot mid-gesture, with no pointerdown involved', () => {
    render(<Cluster testId="hand" cardIds={[CARD_A, CARD_B]} />)
    const btn = container.querySelector('[data-testid="hand-card-1"]') as HTMLElement
    act(() => btn.click())
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)
    const clearBtn = container.querySelector('[data-testid="hand-clear"]') as HTMLElement
    act(() => clearBtn.click())
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })

  it('[live report] clear() on an already-empty slot is a harmless no-op', () => {
    render(<Cluster testId="hand" cardIds={[CARD_A]} />)
    const clearBtn = container.querySelector('[data-testid="hand-clear"]') as HTMLElement
    act(() => clearBtn.click())
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })

  it('clicking a DIFFERENT card replaces the selection (one global slot)', () => {
    render(<Cluster testId="hand" cardIds={[CARD_A, CARD_B]} />)
    const btnA = container.querySelector('[data-testid="hand-card-1"]') as HTMLElement
    const btnB = container.querySelector('[data-testid="hand-card-2"]') as HTMLElement
    act(() => btnA.click())
    act(() => btnB.click())
    expect(useUiStore.getState().selectedCardId).toBe(CARD_B)
  })

  it('a pointerdown OUTSIDE the container clears the selection', () => {
    render(<Cluster testId="hand" cardIds={[CARD_A]} />)
    const btn = container.querySelector('[data-testid="hand-card-1"]') as HTMLElement
    act(() => btn.click())
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    pointerDownOn(outside)
    expect(useUiStore.getState().selectedCardId).toBeNull()
    outside.remove()
  })

  it('a pointerdown INSIDE the container does NOT clear the selection', () => {
    render(<Cluster testId="hand" cardIds={[CARD_A]} />)
    const clusterEl = container.querySelector('[data-testid="hand"]') as HTMLElement
    const btn = container.querySelector('[data-testid="hand-card-1"]') as HTMLElement
    act(() => btn.click())
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)

    pointerDownOn(clusterEl)
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)
  })

  it('a pointerdown inside `.hud-card-enlarged` does NOT clear the selection', () => {
    render(<Cluster testId="hand" cardIds={[CARD_A]} />)
    const btn = container.querySelector('[data-testid="hand-card-1"]') as HTMLElement
    act(() => btn.click())
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)

    // Simulates the portaled enlarged overlay: NOT inside the registered container, but carrying
    // the marker class the shared listener special-cases (same `.closest()` check `CardHand`'s
    // original inline effect used, kept verbatim in the extraction).
    const enlarged = document.createElement('div')
    enlarged.className = 'hud-card-enlarged'
    document.body.appendChild(enlarged)
    pointerDownOn(enlarged)
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)
    enlarged.remove()
  })

  it('a pointerdown with no selection active is a no-op (does not throw, does not touch the store)', () => {
    render(<Cluster testId="hand" cardIds={[CARD_A]} />)
    expect(useUiStore.getState().selectedCardId).toBeNull()
    const outside = document.createElement('div')
    document.body.appendChild(outside)
    expect(() => pointerDownOn(outside)).not.toThrow()
    expect(useUiStore.getState().selectedCardId).toBeNull()
    outside.remove()
  })
})

describe('useCardSelection — multiple simultaneously-mounted consumers (hazard H4)', () => {
  function TwoClusters() {
    return (
      <div>
        <Cluster testId="hand" cardIds={[CARD_A]} />
        <Cluster testId="inplay" cardIds={[CARD_B]} />
      </div>
    )
  }

  it('selecting a card in cluster B clears cluster A`s selection — still ONE global slot', () => {
    render(<TwoClusters />)
    const handBtn = container.querySelector('[data-testid="hand-card-1"]') as HTMLElement
    const inplayBtn = container.querySelector('[data-testid="inplay-card-2"]') as HTMLElement
    act(() => handBtn.click())
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)
    act(() => inplayBtn.click())
    expect(useUiStore.getState().selectedCardId).toBe(CARD_B)
  })

  it('a pointerdown inside cluster B does NOT clear a selection made in cluster A — "outside" means outside EVERY registered container', () => {
    render(<TwoClusters />)
    const handBtn = container.querySelector('[data-testid="hand-card-1"]') as HTMLElement
    const inplayEl = container.querySelector('[data-testid="inplay"]') as HTMLElement
    act(() => handBtn.click())
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)

    pointerDownOn(inplayEl)
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)
  })

  it('a pointerdown outside BOTH containers still clears the selection', () => {
    render(<TwoClusters />)
    const handBtn = container.querySelector('[data-testid="hand-card-1"]') as HTMLElement
    act(() => handBtn.click())
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    pointerDownOn(outside)
    expect(useUiStore.getState().selectedCardId).toBeNull()
    outside.remove()
  })

  it('exactly ONE document-level pointerdown listener serves both consumers, not two', () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    render(<TwoClusters />)
    const pointerdownCalls = addSpy.mock.calls.filter(([type]) => type === 'pointerdown')
    expect(pointerdownCalls).toHaveLength(1)
    addSpy.mockRestore()
  })

  it('unmounting ONE of two consumers leaves the shared listener installed for the other', () => {
    render(<TwoClusters />)
    // Re-render with only the hand cluster mounted — the in-play cluster's hook instance unmounts.
    act(() => {
      root.render(<Cluster testId="hand" cardIds={[CARD_A]} />)
    })
    const handBtn = container.querySelector('[data-testid="hand-card-1"]') as HTMLElement
    act(() => handBtn.click())
    expect(useUiStore.getState().selectedCardId).toBe(CARD_A)

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    pointerDownOn(outside)
    expect(useUiStore.getState().selectedCardId).toBeNull()
    outside.remove()
  })
})
