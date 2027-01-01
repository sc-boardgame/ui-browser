// @vitest-environment jsdom
/**
 * `useHoldToDragPress` — the swipe-scrolls / hold-drags gate, for the live device report *"in
 * the inventory on the technology page, scrolling is very difficult: if the swipe starts on a
 * card, drag and drop is automatically activated which prevents scrolling"*.
 *
 * What IS provable here, and is the half a CSS assertion cannot reach, is the decision table:
 * WHEN `begin` fires and when it must not. That is the half that would otherwise only be checked
 * by hand on a phone nobody has.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOLD_TO_DRAG_MS, HOLD_TRAVEL_PX, useHoldToDragPress } from './useHoldToDragPress'
import { LONG_PRESS_MS } from '../../../scene/dnd/longPressHover'

/** A press event as the three tiles hand one over — structurally, not a real `PointerEvent`. */
function press(pointerType: string | undefined, x = 100, y = 100) {
  return { clientX: x, clientY: y, pointerType, pointerId: 7 }
}

function windowPointer(type: string, x: number, y: number, pointerId = 7) {
  const e = new Event(type, { bubbles: true }) as Event & {
    clientX: number
    clientY: number
    pointerId: number
  }
  e.clientX = x
  e.clientY = y
  e.pointerId = pointerId
  return e
}

let began: Array<{ clientX: number; clientY: number }>
let fire: (e: ReturnType<typeof press>) => void
let root: Root
let host: HTMLDivElement

let tapped: number

function Harness({ sidewaysRow }: { sidewaysRow?: boolean }) {
  const onPress = useHoldToDragPress(
    (at) => began.push(at),
    () => (tapped += 1),
    sidewaysRow,
  )
  fire = onPress
  return null
}

function mount(sidewaysRow?: boolean) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => {
    root.render(<Harness sidewaysRow={sidewaysRow} />)
  })
}

function unmount() {
  act(() => {
    root.unmount()
  })
  host.remove()
}

beforeEach(() => {
  vi.useFakeTimers()
  began = []
  tapped = 0
  mount()
})

afterEach(() => {
  // ⚠ Close any session this test left OPEN before tearing the tree down. A test that arms
  // without ever moving (and there are several — that is the preview case) leaves a live
  // `window` listener, and `window` outlives an individual test: the next test's `pointermove`
  // would then be answered by BOTH sessions and `begin` would count twice.
  act(() => window.dispatchEvent(windowPointer('pointercancel', 0, 0)))
  // The unmount test tears its own tree down; a second unmount would throw.
  try {
    unmount()
  } catch {
    // already gone
  }
  vi.useRealTimers()
})

// "on technology card page it just takes a tiny bit too long for hold to enable drag and drop
// (instead of scroll)". The hold went 500ms -> 300ms, which also INVERTED its order against
// `<Card>`'s own preview timer.
describe("the hold, against <Card>'s prominent-preview timer", () => {
  it('is never EQUAL to LONG_PRESS_MS — equal timers started in the same event race', () => {
    expect(HOLD_TO_DRAG_MS).not.toBe(LONG_PRESS_MS)
  })

  it('is shorter than it, so a quick hold-then-move never opens a preview it would destroy', () => {
    // The order is free BECAUSE arming is invisible (it starts no drag and cancels nothing). What
    // this buys is the removal of the preview FLASH: a drag that arms before the preview timer
    // fires leaves no preview to collapse. A future change back to `LONG_PRESS_MS + n` re-opens it.
    expect(HOLD_TO_DRAG_MS).toBeLessThan(LONG_PRESS_MS)
  })
})

describe('a pointer that is not a finger — unchanged, immediate, no timer', () => {
  it('a mouse press begins the drag synchronously', () => {
    act(() => fire(press('mouse')))
    expect(began).toEqual([{ clientX: 100, clientY: 100 }])
  })

  it("a synthetic event's empty pointerType is treated as a mouse, not as a finger", () => {
    // The polarity guard: jsdom's `new PointerEvent(...)` reports `''`, so under the opposite
    // polarity every component test in this repo would silently start taking the touch path.
    act(() => fire(press('')))
    expect(began).toHaveLength(1)
  })

  it('an absent pointerType is treated as a mouse too', () => {
    act(() => fire(press(undefined)))
    expect(began).toHaveLength(1)
  })
})

/** Press, then rest for the whole hold — i.e. reach the ARMED phase without starting a drag. */
function pressAndArm() {
  act(() => fire(press('touch')))
  act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS))
}

describe('the holding phase — before the hold elapses', () => {
  it('nothing begins on contact', () => {
    act(() => fire(press('touch')))
    expect(began, 'began on contact — the whole first defect').toHaveLength(0)
  })

  it('nothing begins one tick BEFORE the hold elapses', () => {
    act(() => fire(press('touch')))
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS - 1))
    expect(began).toHaveLength(0)
  })

  it('a swipe — travel past the slop — abandons it, and a later hold cannot resurrect it', () => {
    act(() => fire(press('touch')))
    act(() => window.dispatchEvent(windowPointer('pointermove', 100 + HOLD_TRAVEL_PX + 1, 100)))
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS * 3))
    act(() => window.dispatchEvent(windowPointer('pointermove', 300, 300)))
    expect(began, 'a swipe started a drag — this is the reported bug').toHaveLength(0)
  })

  it('a tap — lifting before the hold — is not a drag', () => {
    act(() => fire(press('touch')))
    act(() => window.dispatchEvent(windowPointer('pointerup', 100, 100)))
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS * 3))
    expect(began).toHaveLength(0)
  })

  it('the browser claiming the gesture (pointercancel) is not a drag either', () => {
    // The case the whole hook exists to permit: a cancel here means the page IS scrolling.
    act(() => fire(press('touch')))
    act(() => window.dispatchEvent(windowPointer('pointercancel', 100, 100)))
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS * 3))
    expect(began).toHaveLength(0)
  })

  it("another finger's events do not abandon this one's hold", () => {
    act(() => fire(press('touch')))
    act(() => {
      window.dispatchEvent(windowPointer('pointermove', 400, 400, 99))
      window.dispatchEvent(windowPointer('pointerup', 400, 400, 99))
    })
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS))
    act(() => window.dispatchEvent(windowPointer('pointermove', 140, 100)))
    expect(began).toHaveLength(1)
  })
})

// "drag and drop should only begin after moving the finger away from the card it was holding on
// — otherwise it conflicts with the 'hold for prominent preview'." `<Card>`'s preview opens on
// its own, shorter `LONG_PRESS_MS` hold; when the hold WAS the drag, that preview was destroyed
// ~100ms later by the caller's own `setEnlargedCardId(null)`.
describe('the armed phase — the hold has elapsed, the finger has not moved', () => {
  it('arming alone does NOT begin the drag — a stationary hold stays a preview', () => {
    pressAndArm()
    expect(began, 'the drag started on the hold, killing the prominent preview').toHaveLength(0)
  })

  it('holding on well past the hold still begins nothing', () => {
    pressAndArm()
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS * 5))
    expect(began).toHaveLength(0)
  })

  it('jitter within the slop is not "moving away from the card"', () => {
    pressAndArm()
    act(() => window.dispatchEvent(windowPointer('pointermove', 100 + HOLD_TRAVEL_PX - 1, 100)))
    expect(began, 'a resting hand flickered the preview away').toHaveLength(0)
  })

  it('moving away from the card begins the drag, at the finger', () => {
    pressAndArm()
    act(() => window.dispatchEvent(windowPointer('pointermove', 100 + HOLD_TRAVEL_PX + 1, 104)))
    expect(began).toEqual([{ clientX: 111, clientY: 104 }])
  })

  it('the drag begins exactly once, however far the finger then travels', () => {
    pressAndArm()
    act(() => {
      window.dispatchEvent(windowPointer('pointermove', 200, 200))
      window.dispatchEvent(windowPointer('pointermove', 300, 300))
      window.dispatchEvent(windowPointer('pointermove', 400, 400))
    })
    expect(began).toHaveLength(1)
  })

  it('lifting while armed, never having moved, begins nothing — that was the preview gesture', () => {
    pressAndArm()
    act(() => window.dispatchEvent(windowPointer('pointerup', 100, 100)))
    act(() => window.dispatchEvent(windowPointer('pointermove', 300, 300)))
    expect(began).toHaveLength(0)
  })

  it('the drift accumulated DURING the hold does not count toward moving away', () => {
    // Travel is measured from where the finger was when it armed, not from where it first landed.
    // Otherwise a hold that drifted 9px would start the drag on the 2nd px of real movement.
    act(() => fire(press('touch')))
    act(() => window.dispatchEvent(windowPointer('pointermove', 100 + HOLD_TRAVEL_PX - 1, 100)))
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS))
    act(() => window.dispatchEvent(windowPointer('pointermove', 100 + HOLD_TRAVEL_PX + 1, 100)))
    expect(began, 'armed at 109 and began 2px later').toHaveLength(0)
  })
})

describe('in a row that scrolls sideways only', () => {
  beforeEach(() => {
    unmount()
    mount(true)
  })

  const touchMoveIsSuppressed = () => {
    const move = new TouchEvent('touchmove', { bubbles: true, cancelable: true })
    window.dispatchEvent(move)
    return move.defaultPrevented
  }

  it.each([
    ['left', 60, 106],
    ['right', 140, 94],
    ["left, in a thumb's arc", 60, 120],
  ])('a swipe to the %s scrolls: no drag, and nothing stops the browser', (_way, x, y) => {
    act(() => fire(press('touch')))
    act(() => window.dispatchEvent(windowPointer('pointermove', x, y)))
    expect(touchMoveIsSuppressed()).toBe(false)
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS * 3))
    act(() => window.dispatchEvent(windowPointer('pointermove', x, 300)))
    expect(began).toHaveLength(0)
  })

  it.each([
    ['down', 106, 120],
    ['up', 94, 80],
    ['down and across', 70, 124],
  ])('a finger moving %s drags at once, without the hold', (_way, x, y) => {
    act(() => fire(press('touch')))
    act(() => window.dispatchEvent(windowPointer('pointermove', x, y)))
    expect(began).toEqual([{ clientX: x, clientY: y }])
    expect(touchMoveIsSuppressed()).toBe(true)
    act(() => window.dispatchEvent(windowPointer('pointermove', 300, 300)))
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS * 3))
    expect(began).toHaveLength(1)
  })

  it('a hold still allows a drag along the row', () => {
    pressAndArm()
    act(() => window.dispatchEvent(windowPointer('pointermove', 140, 100)))
    expect(began).toHaveLength(1)
  })

  it('a tap is still a tap', () => {
    act(() => fire(press('touch')))
    act(() => window.dispatchEvent(windowPointer('pointerup', 102, 101)))
    expect([began.length, tapped]).toEqual([0, 1])
  })
})

describe('the scroll suppressor', () => {
  // It goes on at ARM time, not at `begin` time, and the difference is load-bearing now that the
  // two are separate events: the very movement that starts the drag is the one the browser would
  // otherwise claim as a scroll, so arriving one event later would be arriving too late.
  it('is installed once the drag ARMS — before the move that begins it', () => {
    act(() => fire(press('touch')))
    const before = new TouchEvent('touchmove', { bubbles: true, cancelable: true })
    act(() => {
      window.dispatchEvent(before)
    })
    expect(before.defaultPrevented, 'suppressing scrolling before the hold armed').toBe(false)

    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS))
    expect(began, 'armed is not yet dragging').toHaveLength(0)
    const after = new TouchEvent('touchmove', { bubbles: true, cancelable: true })
    act(() => {
      window.dispatchEvent(after)
    })
    expect(after.defaultPrevented, 'the browser can still scroll out from under the drag').toBe(
      true,
    )
  })

  it('is retired when the finger lifts — it must not outlive the gesture', () => {
    act(() => fire(press('touch')))
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS))
    act(() => {
      window.dispatchEvent(new TouchEvent('touchend', { bubbles: true }))
    })
    const later = new TouchEvent('touchmove', { bubbles: true, cancelable: true })
    act(() => {
      window.dispatchEvent(later)
    })
    expect(later.defaultPrevented, 'the page is now unscrollable for good').toBe(false)
  })
})

// The watch session must NOT take pointer capture.
//
// This models the missing platform method instead, the idiom
// `hud/build/stagingDragHandover.test.tsx` established, and asserts the call is never made.
describe('the watch session never takes pointer capture', () => {
  it("does not call setPointerCapture — that would steal the card's own pointer events", () => {
    const setPointerCapture = vi.fn()
    const releasePointerCapture = vi.fn()
    const body = document.body as unknown as Record<string, unknown>
    body.setPointerCapture = setPointerCapture
    body.releasePointerCapture = releasePointerCapture
    try {
      act(() => fire(press('touch')))
      act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS))
      act(() => window.dispatchEvent(windowPointer('pointermove', 300, 300)))
      expect(began, 'control: the gesture really did run').toHaveLength(1)
      expect(
        setPointerCapture,
        'captured the pointer — the card stops receiving its own events',
      ).not.toHaveBeenCalled()
    } finally {
      delete body.setPointerCapture
      delete body.releasePointerCapture
    }
  })

  it('still hears the pointer from window, so the hold and the drag both work uncaptured', () => {
    // The other half: a non-capturing session is only acceptable if it still sees everything it
    // needs. Both phases are driven here purely by events dispatched at `window`.
    act(() => fire(press('touch')))
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS))
    act(() => window.dispatchEvent(windowPointer('pointermove', 300, 300)))
    expect(began).toHaveLength(1)
  })
})

describe('unmounting mid-hold', () => {
  it('leaves no timer armed — a tile scrolled out of the canvas budget must not fire later', () => {
    act(() => fire(press('touch')))
    unmount()
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS * 3))
    expect(began).toHaveLength(0)
  })
})
