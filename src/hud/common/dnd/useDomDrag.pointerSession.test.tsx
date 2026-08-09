// @vitest-environment jsdom
/**
 * `useDomDrag` × M2 — doc `.../iteration13/05-testing.md` §3.3's per-system row:
 *
 * > `useDomDrag` | on `pointercancel`: `onDrop` **uncalled** (not called with `null`).
 *
 * **This is hazard H3, and it is the correctness claim M2 lives or dies on.** `onDrop(null)` is
 * this hook's spelling of a *miss*, and `ResourceModal`'s worker drag reads a miss as "return the
 * worker to the pool". So an implementation that collapsed `onCancel` into "`onUp` with a null
 * target" would un-stage a worker every time iOS decided the gesture was a scroll — silently, with
 * every existing test still green. Hence the assertion below is on the ABSENCE of the call, not on
 * its argument: `expect(onDrop).not.toHaveBeenCalled()` is a strictly stronger claim than
 * `expect(onDrop).not.toHaveBeenCalledWith(null)`.
 *
 * Plus the `pointerId`-isolation rows from the same section, which is the M14 enabler (H13).
 *
 * The hook is exercised through a real mounted component (this repo has no React Testing Library —
 * `createRoot` + `act`, the same harness `SetupStaging.test.tsx` and `CombatDragContext.test.tsx`
 * use). jsdom implements no pointer capture, so the session falls back to `window` listeners, which
 * is exactly the pre-M2 binding — that is why every pre-existing drag test still passes.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SnapRegistry } from './snapRegistry'
import { useDomDrag } from './useDomDrag'

const RADIUS = 40
const DRAG_POINTER = 3
const OTHER_POINTER = 9

let container: HTMLDivElement
let root: Root | null = null
let registry: SnapRegistry
const onDrop = vi.fn((_targetId: string | null) => {})
const onActiveTargetChange = vi.fn((_targetId: string | null) => {})

function Harness() {
  const { floatRef, dragging, activeTargetId, startDrag } = useDomDrag({
    registry,
    radius: RADIUS,
    onDrop,
    onActiveTargetChange,
  })
  return (
    <div>
      <div data-testid="source" className="source" onPointerDown={startDrag} />
      <div data-testid="state" data-dragging={String(dragging)} data-active={String(activeTargetId)} />
      {dragging && <div ref={floatRef} data-testid="float" />}
    </div>
  )
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<Harness />)
  })
}

function source(): HTMLElement {
  return document.querySelector('.source') as HTMLElement
}

function dragging(): boolean {
  return document.querySelector('[data-testid="state"]')?.getAttribute('data-dragging') === 'true'
}

function activeTarget(): string {
  return document.querySelector('[data-testid="state"]')?.getAttribute('data-active') ?? 'null'
}

/** Runs `body` with jsdom taught the two pointer-capture methods it does not implement, so
 *  `beginPointerSession` reaches its capture-SUCCEEDED branch — the only branch that binds
 *  `lostpointercapture`. Restored afterwards, so every other row keeps running on the window
 *  fallback (the pre-M2 binding) exactly as before. */
function withPointerCapture(body: () => void): void {
  Object.assign(Element.prototype, { setPointerCapture() {}, releasePointerCapture() {} })
  try {
    body()
  } finally {
    delete (Element.prototype as Partial<Element>).setPointerCapture
    delete (Element.prototype as Partial<Element>).releasePointerCapture
  }
}

function press(pointerId = DRAG_POINTER): void {
  act(() => {
    source().dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, pointerId, clientX: 100, clientY: 100 }),
    )
  })
}

function fire(type: string, pointerId = DRAG_POINTER, clientX = 100, clientY = 100): void {
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX, clientY }))
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  registry = new SnapRegistry()
  // One snap target, dead under the press point, so a COMMITTING release would unambiguously
  // resolve to it — which makes "onDrop was not called at all" a meaningful thing to assert.
  registry.register('slot-a', () => new DOMRect(90, 90, 20, 20))
  onDrop.mockClear()
  onActiveTargetChange.mockClear()
})

afterEach(() => {
  // Close any session a test deliberately leaves live (the `pointerId`-isolation cases end
  // mid-drag). A CANCEL, not an up: `window` outlives the test and a stray commit would pollute the
  // next one's shared spies.
  fire('pointercancel', DRAG_POINTER)
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
})

describe('useDomDrag — a cancel is not a miss (hazard H3)', () => {
  it('pointercancel does NOT call onDrop — not with null, not at all', () => {
    mount()
    press()
    expect(dragging()).toBe(true)

    fire('pointercancel')

    expect(onDrop).not.toHaveBeenCalled()
  })

  it('pointercancel still un-lifts the token and clears the highlight', () => {
    mount()
    press()
    expect(activeTarget()).toBe('slot-a')

    fire('pointercancel')

    expect(dragging()).toBe(false)
    expect(activeTarget()).toBe('null')
    expect(onActiveTargetChange).toHaveBeenLastCalledWith(null)
  })

  it('losing the CAPTURED element is treated as a cancel, not as a release', () => {
    // `lostpointercapture` bubbles, so it only means anything to the session that actually holds
    // the capture — which is why `beginPointerSession` binds it on the captured element alone (see
    // `pointerSession.ts`'s header, and `hud/build/stagingDragHandover.test.tsx` for the drag it
    // used to cancel by accident). jsdom has no pointer capture, so it is stubbed for this row.
    withPointerCapture(() => {
      mount()
      press() // captures the source element
      act(() => {
        source().dispatchEvent(
          new PointerEvent('lostpointercapture', { bubbles: true, pointerId: DRAG_POINTER }),
        )
      })

      expect(onDrop).not.toHaveBeenCalled()
      expect(dragging()).toBe(false)
    })
  })

  it('a later pointerup after a cancel is inert — the listeners really went away', () => {
    mount()
    press()
    fire('pointercancel')
    fire('pointerup')

    expect(onDrop).not.toHaveBeenCalled()
  })

  // The control: the commit path is untouched, so the cancel assertions above are about routing
  // and not about a hook that stopped working.
  it('pointerup DOES still resolve and commit, exactly as before M2', () => {
    mount()
    press()
    fire('pointerup')

    expect(onDrop).toHaveBeenCalledTimes(1)
    expect(onDrop).toHaveBeenCalledWith('slot-a')
    expect(dragging()).toBe(false)
  })

  it('pointerup outside every target still reports the miss as null — a miss is still a miss', () => {
    mount()
    press()
    fire('pointerup', DRAG_POINTER, 900, 900)

    expect(onDrop).toHaveBeenCalledWith(null)
  })
})

describe('useDomDrag — pointerId isolation (hazard H13, the M14 enabler)', () => {
  it('a FOREIGN pointerup does not end the drag and submits nothing', () => {
    mount()
    press()

    fire('pointerup', OTHER_POINTER)

    expect(onDrop).not.toHaveBeenCalled()
    expect(dragging()).toBe(true) // ← the whole point: a second finger cannot end the drag

    // ...and the dragging finger's own release still works afterwards.
    fire('pointerup')
    expect(onDrop).toHaveBeenCalledWith('slot-a')
  })

  it('a FOREIGN pointermove does not move the token or re-resolve the target', () => {
    mount()
    press()
    onActiveTargetChange.mockClear()

    fire('pointermove', OTHER_POINTER, 900, 900)

    expect(activeTarget()).toBe('slot-a') // unchanged — the foreign move was never hit-tested
    expect(onActiveTargetChange).not.toHaveBeenCalled()
  })

  it('a FOREIGN pointercancel does not cancel the drag', () => {
    mount()
    press()

    fire('pointercancel', OTHER_POINTER)

    expect(dragging()).toBe(true)
  })
})
