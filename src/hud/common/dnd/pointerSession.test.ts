// @vitest-environment jsdom
//
// [Iteration 13, M2] `pointerSession.ts`'s own suite — doc `.../iteration13/05-testing.md` §3.3's
// first table, one `it` per row, plus the `pointerId`-isolation rows the M14 ruling added.
//
// The shape is `CombatDragContext.test.tsx`'s ("removes all three listeners on pointercancel,
// without a ground/candidate query"): spy on `addEventListener`/`removeEventListener`, count
// registrations by type, and assert the *absence* of the commit path rather than only the presence
// of the abort path.
//
// jsdom implements no pointer capture at all (`Element.prototype.setPointerCapture` is `undefined`
// in jsdom 30), so the default here is the capture-FAILED fallback — window listeners, i.e. exactly
// the pre-M2 binding every one of the eight drag systems used. That is deliberate and it is why
// every pre-existing drag test in this repo keeps passing unmodified. The capture-SUCCEEDED path is
// reached by stubbing the two methods onto the element, below.
//
// [Staging-drag regression fix] `lostpointercapture` is bound ONLY by a session that captured, and
// only on the element it captured — see `pointerSession.ts`'s "Only a capturing session listens for
// `lostpointercapture`". So the rows below that used to dispatch it at `window` against a
// capture-less session now assert the opposite (it is not bound, and a stray one does not cancel),
// and its cancel routing is pinned where it actually lives, in the `capture` block at the bottom.
// The behaviour those rows used to pin is the defect: `lostpointercapture` bubbles, so a
// window-bound session heard every OTHER element's release — including the one `dispose()` fires
// itself, which is how the Build overlay's staging drag ended up cancelling itself mid-hand-over
// (`hud/build/stagingDragHandover.test.tsx`).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { ADOPT_FIRST_POINTER_ID, beginPointerSession, pointerIdOf } from './pointerSession'
import type { PointerSessionHandlers } from './pointerSession'

const POINTER = 7

let target: HTMLDivElement
let addSpy: ReturnType<typeof vi.spyOn>
let removeSpy: ReturnType<typeof vi.spyOn>

function callsFor(spy: ReturnType<typeof vi.spyOn>, type: string): number {
  return spy.mock.calls.filter((c: unknown[]) => c[0] === type).length
}

/** Every session opened by a test, torn down in `afterEach`. `window` outlives an individual test,
 *  so a session left attached would answer the NEXT test's dispatches too — which is the very leak
 *  this module exists to prevent, and it would silently double every teardown count below. */
const sessions: Array<() => void> = []

function begin(
  t: Element,
  id: number,
  h: PointerSessionHandlers,
  options?: Parameters<typeof beginPointerSession>[3],
): () => void {
  const dispose = beginPointerSession(t, id, h, options)
  sessions.push(dispose)
  return dispose
}

function handlers() {
  return { onMove: vi.fn(), onUp: vi.fn(), onCancel: vi.fn() }
}

/** A pointer event carrying an explicit id — the only kind this module is allowed to act on. */
function ev(type: string, pointerId = POINTER, init: PointerEventInit = {}): PointerEvent {
  return new PointerEvent(type, { pointerId, ...init })
}

beforeEach(() => {
  target = document.createElement('div')
  document.body.appendChild(target)
  addSpy = vi.spyOn(window, 'addEventListener')
  removeSpy = vi.spyOn(window, 'removeEventListener')
})

afterEach(() => {
  sessions.splice(0).forEach((dispose) => dispose())
  addSpy.mockRestore()
  removeSpy.mockRestore()
  target.remove()
})

describe('beginPointerSession — binding', () => {
  it('binds exactly one each of pointermove/pointerup/pointercancel', () => {
    begin(target, POINTER, handlers())
    expect(callsFor(addSpy, 'pointermove')).toBe(1)
    expect(callsFor(addSpy, 'pointerup')).toBe(1)
    expect(callsFor(addSpy, 'pointercancel')).toBe(1)
  })

  it('binds NO lostpointercapture on window — a session that never captured cannot lose it', () => {
    begin(target, POINTER, handlers())
    expect(callsFor(addSpy, 'lostpointercapture')).toBe(0)
  })

  it('removes all three on pointerup', () => {
    const h = handlers()
    begin(target, POINTER, h)
    window.dispatchEvent(ev('pointerup'))
    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)
    expect(callsFor(removeSpy, 'lostpointercapture')).toBe(0) // never bound, never removed
    expect(h.onUp).toHaveBeenCalledTimes(1)
  })

  it('removes all three on pointercancel', () => {
    const h = handlers()
    begin(target, POINTER, h)
    window.dispatchEvent(ev('pointercancel'))
    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)
  })

  it('removes all three on an explicit dispose', () => {
    const dispose = beginPointerSession(target, POINTER, handlers())
    dispose()
    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
    expect(callsFor(removeSpy, 'pointercancel')).toBe(1)
  })

  it('a pointermove after any exit path is inert', () => {
    const h = handlers()
    begin(target, POINTER, h)
    window.dispatchEvent(ev('pointercancel'))
    window.dispatchEvent(ev('pointermove'))
    expect(h.onMove).not.toHaveBeenCalled()
  })
})

describe('beginPointerSession — cancel is not commit (H3, the load-bearing routing)', () => {
  it('pointercancel calls onCancel and NEVER onUp', () => {
    const h = handlers()
    begin(target, POINTER, h)
    window.dispatchEvent(ev('pointercancel'))
    expect(h.onCancel).toHaveBeenCalledTimes(1)
    expect(h.onUp).not.toHaveBeenCalled()
  })

  it('lostpointercapture on the CAPTURED element calls onCancel and NEVER onUp', () => {
    Object.assign(target, { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() })
    const h = handlers()
    begin(target, POINTER, h)
    target.dispatchEvent(ev('lostpointercapture'))
    expect(h.onCancel).toHaveBeenCalledTimes(1)
    expect(h.onUp).not.toHaveBeenCalled()
  })

  it('pointerup calls onUp and NEVER onCancel', () => {
    const h = handlers()
    begin(target, POINTER, h)
    window.dispatchEvent(ev('pointerup'))
    expect(h.onUp).toHaveBeenCalledTimes(1)
    expect(h.onCancel).not.toHaveBeenCalled()
  })

  it('a pointercancel arriving after a pointerup does not re-fire onCancel', () => {
    const h = handlers()
    begin(target, POINTER, h)
    window.dispatchEvent(ev('pointerup'))
    window.dispatchEvent(ev('pointercancel'))
    expect(h.onUp).toHaveBeenCalledTimes(1)
    expect(h.onCancel).not.toHaveBeenCalled()
  })
})

describe('beginPointerSession — the disposer', () => {
  it('is idempotent: a second call removes nothing further', () => {
    const dispose = beginPointerSession(target, POINTER, handlers())
    dispose()
    const after = removeSpy.mock.calls.length
    dispose()
    dispose()
    expect(removeSpy.mock.calls.length).toBe(after)
  })

  it('called from inside onCancel does not re-enter', () => {
    let disposeInside: (() => void) | null = null
    const onCancel = vi.fn(() => {
      disposeInside?.()
    })
    disposeInside = beginPointerSession(target, POINTER, { onMove: vi.fn(), onUp: vi.fn(), onCancel })
    window.dispatchEvent(ev('pointercancel'))
    expect(onCancel).toHaveBeenCalledTimes(1)
    // Exactly one teardown happened, not two — the handler ran with the listeners already gone.
    expect(callsFor(removeSpy, 'pointermove')).toBe(1)
  })

  it('called from inside onUp does not re-enter', () => {
    let disposeInside: (() => void) | null = null
    const onUp = vi.fn(() => {
      disposeInside?.()
    })
    disposeInside = beginPointerSession(target, POINTER, { onMove: vi.fn(), onUp, onCancel: vi.fn() })
    window.dispatchEvent(ev('pointerup'))
    expect(onUp).toHaveBeenCalledTimes(1)
    expect(callsFor(removeSpy, 'pointerup')).toBe(1)
  })
})

describe('beginPointerSession — pointerId isolation (H13, the M14 enabler)', () => {
  it('ignores a pointermove from a foreign pointer', () => {
    const h = handlers()
    begin(target, POINTER, h)
    window.dispatchEvent(ev('pointermove', POINTER + 1))
    expect(h.onMove).not.toHaveBeenCalled()
  })

  it('a foreign pointerup does NOT end the session — the drag is still live', () => {
    const h = handlers()
    begin(target, POINTER, h)
    window.dispatchEvent(ev('pointerup', POINTER + 1))
    expect(h.onUp).not.toHaveBeenCalled()
    expect(h.onCancel).not.toHaveBeenCalled()
    expect(callsFor(removeSpy, 'pointerup')).toBe(0)
    // ...and the session's OWN pointer still works afterwards.
    window.dispatchEvent(ev('pointermove'))
    expect(h.onMove).toHaveBeenCalledTimes(1)
  })

  it('a foreign pointercancel does not cancel the session', () => {
    const h = handlers()
    begin(target, POINTER, h)
    window.dispatchEvent(ev('pointercancel', POINTER + 1))
    expect(h.onCancel).not.toHaveBeenCalled()
    window.dispatchEvent(ev('pointerup'))
    expect(h.onUp).toHaveBeenCalledTimes(1)
  })

  it("a foreign pointer's lostpointercapture does not cancel a capturing session", () => {
    Object.assign(target, { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() })
    const h = handlers()
    begin(target, POINTER, h)
    target.dispatchEvent(ev('lostpointercapture', POINTER + 1))
    expect(h.onCancel).not.toHaveBeenCalled()
  })

  it("a DESCENDANT's lostpointercapture, bubbling through, does not cancel the session", () => {
    // The event bubbles, so it reaches the captured element's own listener with a matching
    // `pointerId` — only `e.target` tells the two apart. See `pointerSession.ts`'s header.
    Object.assign(target, { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() })
    const child = document.createElement('span')
    target.appendChild(child)
    const h = handlers()
    begin(target, POINTER, h)
    child.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: POINTER, bubbles: true }))
    expect(h.onCancel).not.toHaveBeenCalled()
    // ...and the session is still live afterwards.
    target.dispatchEvent(ev('pointermove'))
    expect(h.onMove).toHaveBeenCalledTimes(1)
  })
})

describe('beginPointerSession — ADOPT_FIRST_POINTER_ID', () => {
  it('latches onto the first event it sees and filters everything after by that id', () => {
    const h = handlers()
    begin(target, ADOPT_FIRST_POINTER_ID, h)
    window.dispatchEvent(ev('pointermove', 4))
    expect(h.onMove).toHaveBeenCalledTimes(1)
    window.dispatchEvent(ev('pointerup', 9)) // a second finger — not ours
    expect(h.onUp).not.toHaveBeenCalled()
    window.dispatchEvent(ev('pointerup', 4))
    expect(h.onUp).toHaveBeenCalledTimes(1)
  })

  it('latches on a pointerUP too — a press/release with no move in between is a real gesture', () => {
    const h = handlers()
    begin(target, ADOPT_FIRST_POINTER_ID, h)
    window.dispatchEvent(ev('pointerup', 3))
    expect(h.onUp).toHaveBeenCalledTimes(1)
  })

  it('attempts no capture at all (there is no id to capture)', () => {
    const setPointerCapture = vi.fn()
    Object.assign(target, { setPointerCapture, releasePointerCapture: vi.fn() })
    begin(target, ADOPT_FIRST_POINTER_ID, handlers())
    expect(setPointerCapture).not.toHaveBeenCalled()
  })
})

// [live device defect — the Inventory's prominent preview] `capture: false` exists for a session
// that only WATCHES a press over an element which needs to keep its own pointer events. Capture
// retargets them, and the spec's boundary events make that visible immediately: the watched element
// gets a `pointerleave` the moment capture is taken and never sees the `pointerup`. Measured on the
// real thing before this option existed — the technology card's trace was `pointerenter →
// pointerdown → pointerleave`, so `<Card>`'s enlarge timer was cancelled and its preview could
// never open while the finger was down.
describe('beginPointerSession — capture: false', () => {
  it('takes no capture even with a real pointerId', () => {
    const setPointerCapture = vi.fn()
    Object.assign(target, { setPointerCapture, releasePointerCapture: vi.fn() })
    begin(target, 7, handlers(), { capture: false })
    expect(setPointerCapture).not.toHaveBeenCalled()
  })

  it('still binds on window and still filters by pointerId', () => {
    Object.assign(target, { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() })
    const h = handlers()
    begin(target, 7, h, { capture: false })
    window.dispatchEvent(ev('pointermove', 9)) // another pointer — ignored
    expect(h.onMove).not.toHaveBeenCalled()
    window.dispatchEvent(ev('pointermove', 7))
    expect(h.onMove).toHaveBeenCalledTimes(1)
    window.dispatchEvent(ev('pointerup', 7))
    expect(h.onUp).toHaveBeenCalledTimes(1)
  })

  it('releases nothing on dispose — it never took anything', () => {
    const releasePointerCapture = vi.fn()
    Object.assign(target, { setPointerCapture: vi.fn(), releasePointerCapture })
    const dispose = begin(target, 7, handlers(), { capture: false })
    dispose()
    expect(releasePointerCapture).not.toHaveBeenCalled()
  })

  it('the DEFAULT is still to capture — no existing caller changes behaviour', () => {
    const setPointerCapture = vi.fn()
    Object.assign(target, { setPointerCapture, releasePointerCapture: vi.fn() })
    begin(target, 7, handlers())
    expect(setPointerCapture).toHaveBeenCalledWith(7)
  })
})

describe('beginPointerSession — capture', () => {
  it('a setPointerCapture that THROWS does not prevent the session from working', () => {
    Object.assign(target, {
      setPointerCapture: () => {
        throw new DOMException('no such pointer', 'NotFoundError')
      },
    })
    const h = handlers()
    expect(() => begin(target, POINTER, h)).not.toThrow()
    // Fell back to window listeners, so the whole session still runs.
    window.dispatchEvent(ev('pointermove'))
    window.dispatchEvent(ev('pointercancel'))
    expect(h.onMove).toHaveBeenCalledTimes(1)
    expect(h.onCancel).toHaveBeenCalledTimes(1)
  })

  it('captures the pointer on the target when the platform supports it', () => {
    const setPointerCapture = vi.fn()
    Object.assign(target, { setPointerCapture, releasePointerCapture: vi.fn() })
    begin(target, POINTER, handlers())
    expect(setPointerCapture).toHaveBeenCalledWith(POINTER)
  })

  it('with capture, listeners bind to the captured element rather than window', () => {
    Object.assign(target, { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() })
    const h = handlers()
    begin(target, POINTER, h)
    expect(callsFor(addSpy, 'pointermove')).toBe(0) // nothing on window
    target.dispatchEvent(ev('pointermove'))
    expect(h.onMove).toHaveBeenCalledTimes(1)
  })

  it('releases the capture on dispose', () => {
    const releasePointerCapture = vi.fn()
    Object.assign(target, { setPointerCapture: vi.fn(), releasePointerCapture })
    const dispose = beginPointerSession(target, POINTER, handlers())
    dispose()
    expect(releasePointerCapture).toHaveBeenCalledWith(POINTER)
  })

  it('binds lostpointercapture on the captured element, and takes it off again on dispose', () => {
    Object.assign(target, { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() })
    const addOnTarget = vi.spyOn(target, 'addEventListener')
    const removeOnTarget = vi.spyOn(target, 'removeEventListener')
    const dispose = beginPointerSession(target, POINTER, handlers())
    expect(callsFor(addOnTarget, 'lostpointercapture')).toBe(1)
    expect(callsFor(addSpy, 'lostpointercapture')).toBe(0) // and never on window
    dispose()
    expect(callsFor(removeOnTarget, 'lostpointercapture')).toBe(1)
  })

  it('a releasePointerCapture that throws does not escape the disposer', () => {
    Object.assign(target, {
      setPointerCapture: vi.fn(),
      releasePointerCapture: () => {
        throw new DOMException('gone', 'NotFoundError')
      },
    })
    const dispose = beginPointerSession(target, POINTER, handlers())
    expect(() => dispose()).not.toThrow()
  })
})

describe('pointerIdOf', () => {
  it('returns a real pointerId unchanged, including 0 (the mouse)', () => {
    expect(pointerIdOf({ pointerId: 0 })).toBe(0)
    expect(pointerIdOf({ pointerId: 12 })).toBe(12)
  })

  it('falls back to ADOPT_FIRST_POINTER_ID for a press shape that carries none', () => {
    expect(pointerIdOf({})).toBe(ADOPT_FIRST_POINTER_ID)
    expect(pointerIdOf({ pointerId: Number.NaN })).toBe(ADOPT_FIRST_POINTER_ID)
  })
})
