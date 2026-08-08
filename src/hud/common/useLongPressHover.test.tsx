// @vitest-environment jsdom
/**
 * `useLongPressHover.test.tsx` — Iteration 13, M5 (docs
 * `.../iteration13/02-platform-foundations.md` §5.2, `.../iteration13/04-milestones.md` §2 M5,
 * hazard H5).
 *
 * Pins the hook's own contract directly, via a tiny harness component (mirrors
 * `hud/common/dnd/useDomDrag.pointerSession.test.tsx`'s own render-a-harness shape) plus fake
 * timers. `CLICK_TRAVEL_THRESHOLD_PX` is imported from the SAME `scene/sceneConstants.ts` the hook
 * itself reads from, rather than a literal `5` — so this file cannot drift from the hook if that
 * constant is ever retuned.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../../scene/sceneConstants'
import { LONG_PRESS_MS, useLongPressHover } from './useLongPressHover'
import type { LongPressHoverHandlers, LongPressPointerLike } from './useLongPressHover'

type FakePointerEvent = LongPressPointerLike

function pointerEvent(overrides: Partial<FakePointerEvent> = {}): FakePointerEvent {
  return { pointerId: 1, pointerType: 'touch', clientX: 0, clientY: 0, ...overrides }
}

let container: HTMLDivElement
let root: Root
let handlers: LongPressHoverHandlers<FakePointerEvent>
let onHoverStart: ReturnType<typeof vi.fn<(e: FakePointerEvent) => void>>
let onHoverEnd: ReturnType<typeof vi.fn<(e: FakePointerEvent) => void>>

function Harness() {
  handlers = useLongPressHover<FakePointerEvent>({ onHoverStart, onHoverEnd })
  return null
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<Harness />)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  onHoverStart = vi.fn<(e: FakePointerEvent) => void>()
  onHoverEnd = vi.fn<(e: FakePointerEvent) => void>()
  container = document.createElement('div')
  document.body.appendChild(container)
  mount()
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
})

describe('useLongPressHover — fires only for pointerType !== "mouse" (done-when #1)', () => {
  it('a touch press held past LONG_PRESS_MS emits onHoverStart', () => {
    act(() => handlers.onPointerDown(pointerEvent({ pointerType: 'touch' })))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    expect(onHoverStart).toHaveBeenCalledTimes(1)
  })

  it('a pen press held past LONG_PRESS_MS also emits onHoverStart', () => {
    act(() => handlers.onPointerDown(pointerEvent({ pointerType: 'pen' })))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    expect(onHoverStart).toHaveBeenCalledTimes(1)
  })

  it('a mouse press held past LONG_PRESS_MS never emits onHoverStart', () => {
    act(() => handlers.onPointerDown(pointerEvent({ pointerType: 'mouse' })))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS * 10))
    expect(onHoverStart).not.toHaveBeenCalled()
  })

  it('a mouse pointerup/cancel/leave never emits onHoverEnd either — the whole path is a no-op for mouse', () => {
    act(() => handlers.onPointerDown(pointerEvent({ pointerType: 'mouse' })))
    act(() => handlers.onPointerUp(pointerEvent({ pointerType: 'mouse' })))
    expect(onHoverEnd).not.toHaveBeenCalled()
  })

  it('does not fire before LONG_PRESS_MS elapses', () => {
    act(() => handlers.onPointerDown(pointerEvent()))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS - 1))
    expect(onHoverStart).not.toHaveBeenCalled()
  })
})

describe('useLongPressHover — H5: travel past CLICK_TRAVEL_THRESHOLD_PX cancels the timer (done-when #2)', () => {
  it('a move beyond the threshold cancels the pending timer; onHoverStart never fires', () => {
    act(() => handlers.onPointerDown(pointerEvent({ clientX: 0, clientY: 0 })))
    act(() =>
      handlers.onPointerMove(pointerEvent({ clientX: CLICK_TRAVEL_THRESHOLD_PX + 1, clientY: 0 })),
    )
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS * 10))
    expect(onHoverStart).not.toHaveBeenCalled()
  })

  it('a move exactly AT the threshold does not cancel — only travel strictly beyond it does', () => {
    act(() => handlers.onPointerDown(pointerEvent({ clientX: 0, clientY: 0 })))
    act(() => handlers.onPointerMove(pointerEvent({ clientX: CLICK_TRAVEL_THRESHOLD_PX, clientY: 0 })))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    expect(onHoverStart).toHaveBeenCalledTimes(1)
  })

  it('a move under the threshold does not cancel the timer', () => {
    act(() => handlers.onPointerDown(pointerEvent({ clientX: 0, clientY: 0 })))
    act(() =>
      handlers.onPointerMove(pointerEvent({ clientX: CLICK_TRAVEL_THRESHOLD_PX - 1, clientY: 0 })),
    )
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    expect(onHoverStart).toHaveBeenCalledTimes(1)
  })

  it('a cancelled-by-travel press never re-arms on a later move back near the origin', () => {
    act(() => handlers.onPointerDown(pointerEvent({ clientX: 0, clientY: 0 })))
    act(() =>
      handlers.onPointerMove(pointerEvent({ clientX: CLICK_TRAVEL_THRESHOLD_PX + 50, clientY: 0 })),
    )
    act(() => handlers.onPointerMove(pointerEvent({ clientX: 0, clientY: 0 })))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS * 10))
    expect(onHoverStart).not.toHaveBeenCalled()
  })

  it('diagonal travel is measured by straight-line distance, not per-axis', () => {
    // dx = dy = threshold -> hypot(dx, dy) = threshold * sqrt(2), past the threshold even though
    // neither axis alone exceeds it.
    const dx = CLICK_TRAVEL_THRESHOLD_PX
    const dy = CLICK_TRAVEL_THRESHOLD_PX
    act(() => handlers.onPointerDown(pointerEvent({ clientX: 0, clientY: 0 })))
    act(() => handlers.onPointerMove(pointerEvent({ clientX: dx, clientY: dy })))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    expect(onHoverStart).not.toHaveBeenCalled()
  })
})

describe('useLongPressHover — pointercancel/pointerup/pointerleave retract the hover (done-when #3)', () => {
  it('pointercancel retracts a hover that had already started', () => {
    act(() => handlers.onPointerDown(pointerEvent()))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    expect(onHoverStart).toHaveBeenCalledTimes(1)
    act(() => handlers.onPointerCancel(pointerEvent()))
    expect(onHoverEnd).toHaveBeenCalledTimes(1)
  })

  it('pointercancel retracts even when the long press never fired (interrupted early)', () => {
    act(() => handlers.onPointerDown(pointerEvent()))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS / 2))
    act(() => handlers.onPointerCancel(pointerEvent()))
    expect(onHoverStart).not.toHaveBeenCalled()
    expect(onHoverEnd).toHaveBeenCalledTimes(1)
  })

  it('pointercancel also stops a still-pending timer from firing later', () => {
    act(() => handlers.onPointerDown(pointerEvent()))
    act(() => handlers.onPointerCancel(pointerEvent()))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS * 10))
    expect(onHoverStart).not.toHaveBeenCalled()
  })

  it('pointerup retracts a started hover', () => {
    act(() => handlers.onPointerDown(pointerEvent()))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    act(() => handlers.onPointerUp(pointerEvent()))
    expect(onHoverEnd).toHaveBeenCalledTimes(1)
  })

  it('pointerleave retracts a started hover', () => {
    act(() => handlers.onPointerDown(pointerEvent()))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    act(() => handlers.onPointerLeave(pointerEvent()))
    expect(onHoverEnd).toHaveBeenCalledTimes(1)
  })

  it('a fresh press after retraction can start a new hover', () => {
    act(() => handlers.onPointerDown(pointerEvent()))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    act(() => handlers.onPointerUp(pointerEvent()))
    onHoverStart.mockClear()
    act(() => handlers.onPointerDown(pointerEvent({ pointerId: 2 })))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    expect(onHoverStart).toHaveBeenCalledTimes(1)
  })
})

describe('useLongPressHover — one pointer owns the press', () => {
  it("a second pointer's down does not steal or restart the first pointer's timer", () => {
    act(() => handlers.onPointerDown(pointerEvent({ pointerId: 1, clientX: 0 })))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS / 2))
    act(() => handlers.onPointerDown(pointerEvent({ pointerId: 2, clientX: 500 })))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS / 2))
    // Pointer 1's original timer (armed at t=0, LONG_PRESS_MS total) has now elapsed once, and
    // pointer 2's down was ignored outright rather than resetting anything.
    expect(onHoverStart).toHaveBeenCalledTimes(1)
    expect(onHoverStart).toHaveBeenCalledWith(expect.objectContaining({ pointerId: 1 }))
  })

  it("a second pointer's move does not cancel the first pointer's timer", () => {
    act(() => handlers.onPointerDown(pointerEvent({ pointerId: 1, clientX: 0 })))
    act(() =>
      handlers.onPointerMove(pointerEvent({ pointerId: 2, clientX: CLICK_TRAVEL_THRESHOLD_PX + 100 })),
    )
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    expect(onHoverStart).toHaveBeenCalledTimes(1)
  })

  it("a second pointer's up/cancel does not retract the first pointer's hover", () => {
    act(() => handlers.onPointerDown(pointerEvent({ pointerId: 1 })))
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    act(() => handlers.onPointerUp(pointerEvent({ pointerId: 2 })))
    expect(onHoverEnd).not.toHaveBeenCalled()
    act(() => handlers.onPointerCancel(pointerEvent({ pointerId: 2 })))
    expect(onHoverEnd).not.toHaveBeenCalled()
  })
})
