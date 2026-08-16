// @vitest-environment jsdom
/**
 * `useHoldToDragPress` — the swipe-scrolls / hold-drags gate, for the live device report
 * *"in the inventory on the technology page, scrolling is very difficult: if the swipe starts on a
 * card, drag and drop is automatically activated which prevents scrolling"*.
 *
 * ⚠ **What this file can and cannot prove.** jsdom implements no `touch-action`, no scrolling and
 * no compositor, so nothing here can show that a swipe actually scrolls the Inventory — that half
 * is `touchAction.test.ts`'s CSS assertion plus the browser measurement recorded in
 * `docs/design/ui-design/10-known-limitations.md`. What IS provable here, and is the half a CSS
 * assertion cannot reach, is the decision table: WHEN `begin` fires and when it must not. That is
 * the half that would otherwise only be checked by hand on a phone nobody has.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOLD_TO_DRAG_MS, HOLD_TRAVEL_PX, useHoldToDragPress } from './useHoldToDragPress'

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

function Harness() {
  const onPress = useHoldToDragPress((at) => began.push(at))
  fire = onPress
  return null
}

function mount() {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => {
    root.render(<Harness />)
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
  mount()
})

afterEach(() => {
  // The unmount test tears its own tree down; a second unmount would throw.
  try {
    unmount()
  } catch {
    // already gone
  }
  vi.useRealTimers()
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

describe('a finger — one of four outcomes', () => {
  it('holding still for the full hold begins the drag, at the latest position', () => {
    act(() => fire(press('touch')))
    expect(began, 'began on contact — the whole defect').toHaveLength(0)
    act(() => {
      window.dispatchEvent(windowPointer('pointermove', 103, 101))
      vi.advanceTimersByTime(HOLD_TO_DRAG_MS)
    })
    expect(began).toEqual([{ clientX: 103, clientY: 101 }])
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
    expect(began, 'a swipe started a drag — this is the reported bug').toHaveLength(0)
  })

  it('drift WITHIN the slop does not abandon it — a resting finger jitters', () => {
    act(() => fire(press('touch')))
    act(() => window.dispatchEvent(windowPointer('pointermove', 100 + HOLD_TRAVEL_PX - 1, 100)))
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS))
    expect(began).toHaveLength(1)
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
    // The `pointerId` filter `beginPointerSession` provides — a second finger touching anything
    // used to end every drag in the app (M2's D3b).
    act(() => fire(press('touch')))
    act(() => {
      window.dispatchEvent(windowPointer('pointermove', 400, 400, 99))
      window.dispatchEvent(windowPointer('pointerup', 400, 400, 99))
    })
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS))
    expect(began).toHaveLength(1)
  })
})

describe('the scroll suppressor', () => {
  it('is installed only once the drag is armed, and preventDefaults a cancelable touchmove', () => {
    act(() => fire(press('touch')))
    const before = new TouchEvent('touchmove', { bubbles: true, cancelable: true })
    act(() => {
      window.dispatchEvent(before)
    })
    expect(before.defaultPrevented, 'suppressing scrolling before the hold armed').toBe(false)

    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS))
    const after = new TouchEvent('touchmove', { bubbles: true, cancelable: true })
    act(() => {
      window.dispatchEvent(after)
    })
    expect(after.defaultPrevented, 'the browser can still scroll out from under the drag').toBe(true)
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

describe('unmounting mid-hold', () => {
  it('leaves no timer armed — a tile scrolled out of the canvas budget must not fire later', () => {
    act(() => fire(press('touch')))
    unmount()
    act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS * 3))
    expect(began).toHaveLength(0)
  })
})
