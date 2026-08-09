// @vitest-environment jsdom
/**
 * The staging area's drag hand-over, under a browser that really implements pointer capture.
 *
 * ## The regression this exists for
 *
 * Dragging anything out of the Build overlay's staging area stopped working after Iteration 13's
 * **M2** (pointer sessions). Nothing in the suite noticed, because **jsdom implements no pointer
 * capture at all** — `Element.prototype.setPointerCapture` is `undefined` in jsdom 30, so every M2
 * test in this repo exercises `beginPointerSession`'s capture-FAILED fallback and the defect lives
 * entirely in the capture-SUCCEEDED path.
 *
 * The gesture is handed between two sessions mid-drag (`placementDrag.ts`'s `useStagingItemPress`
 * header, and `BuildDragContext.tsx`'s):
 *
 *  1. `useStagingItemPress` opens a **press** session, capturing `document.body`;
 *  2. the first move past `DRAG_THRESHOLD_PX` disposes it — which **releases that capture** — and
 *     calls `BuildDragProvider.startDrag`;
 *  3. `startDrag` opens the **drag** session on `window` (`ADOPT_FIRST_POINTER_ID`, no capture).
 *
 * `lostpointercapture` bubbles, and the browser dispatches the release from step 2 immediately
 * before the *next* pointer event — i.e. after step 3 has bound. It reached `window`, the drag
 * session read it as its own cancel, and the piece snapped back on the very first move.
 *
 * So this file models the two pieces of the Pointer Events spec jsdom omits, and nothing else:
 *
 *  - `set`/`releasePointerCapture` keep a real capture map, and a release **queues** its
 *    `lostpointercapture` rather than firing it inline;
 *  - `firePointer` flushes that queue before dispatching, which is exactly the spec's "process
 *    pending pointer capture" step running before each pointer event is dispatched.
 *
 * Everything under test is the real thing: the real `useStagingItemPress`, the real
 * `BuildDragProvider`, the real `placementStore`. The assertions are about the drag still being
 * *live* — no submit is involved, so no live seat, no camera and no legal-command fixture is needed
 * (`releasePlacementDrag`'s own behaviour is `placementDrag.pointerSession.test.ts`'s job).
 */
import { act, useContext } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { usePlacementStore } from '../../state/placementStore'
import { useBuildDragStore } from '../../live/buildDragStore'
import { BuildDragProvider } from './BuildDragContext'
import { BuildDragContext } from './buildDragApi'
import type { PlacedItem } from './buildComposition'
import type { RaceBuildCosts } from '../../engine/types'
import { useStagingItemPress } from './placementDrag'

const POINTER = 5

const ITEM: PlacedItem = { id: 'parked-1', kind: 'unit', unitDefId: 'marine', x: 0.5, y: 0.5 }
const COSTS: RaceBuildCosts = {
  worker: { crystal: 1, gas: 0 },
  transport: { crystal: 1, gas: 0 },
  base: { crystal: 3, gas: 0 },
}

/** The capture map jsdom does not have. Keyed by `pointerId`, exactly as the spec's "pointer
 *  capture target override" is. */
const captures = new Map<number, Element>()
/** Releases whose `lostpointercapture` the browser has queued but not yet dispatched. */
let pendingLost: Array<{ el: Element; pointerId: number }> = []

function installPointerCapture(): void {
  Object.assign(Element.prototype, {
    setPointerCapture(this: Element, pointerId: number) {
      captures.set(pointerId, this)
    },
    releasePointerCapture(this: Element, pointerId: number) {
      if (captures.get(pointerId) !== this) return
      captures.delete(pointerId)
      // Queued, NOT fired inline — this ordering is the whole point of the file. Fired inline it
      // would land while the press session is still tearing down, i.e. before the drag session
      // exists, and the bug would not reproduce (nor does it in a real browser that way).
      pendingLost.push({ el: this, pointerId })
    },
  })
}

function uninstallPointerCapture(): void {
  delete (Element.prototype as Partial<Element>).setPointerCapture
  delete (Element.prototype as Partial<Element>).releasePointerCapture
  captures.clear()
  pendingLost = []
}

/** Dispatches a pointer event the way the browser does: pending capture releases first, then the
 *  event itself — retargeted to the capture element when the pointer is captured, and bubbling, so
 *  it reaches `window` either way. */
function firePointer(type: string, clientX: number, clientY: number, pointerId = POINTER): void {
  act(() => {
    for (const { el, pointerId: id } of pendingLost.splice(0)) {
      el.dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true, pointerId: id }))
    }
    const at = captures.get(pointerId) ?? document.body
    at.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX, clientY }))
  })
}

let container: HTMLDivElement
let root: Root | null = null

/** One parked staging item, wired exactly as `StagingCanvas`'s `ParkedItem` wires it — the press
 *  handler from `useStagingItemPress`, the `startDrag` read from the provider's context. */
function ParkedItem() {
  const { startDrag } = useContext(BuildDragContext)!
  const onPointerDown = useStagingItemPress({
    item: ITEM,
    draggable: true,
    label: 'Marine',
    color: '#fff',
    raceCosts: COSTS,
    startDrag,
    onClick: () => {},
  })
  return (
    <div
      data-testid="parked"
      onPointerDown={(e) =>
        onPointerDown({
          button: 0,
          clientX: e.clientX,
          clientY: e.clientY,
          pointerId: e.pointerId,
          stopPropagation: () => {},
        })
      }
    />
  )
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <BuildDragProvider>
        <ParkedItem />
      </BuildDragProvider>,
    )
  })
}

/** Press the parked item, then cross the drag threshold — the hand-over itself. */
function pressAndCrossThreshold(): void {
  press()
  firePointer('pointermove', 100, 100)
}

/** The `pointerdown` on the parked item — the press session's entry point. */
function press(): void {
  const parked = container.querySelector('[data-testid="parked"]') as HTMLElement
  act(() => {
    parked.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, pointerId: POINTER, clientX: 10, clientY: 10 }),
    )
  })
}

beforeEach(() => {
  installPointerCapture()
  container = document.createElement('div')
  document.body.appendChild(container)
  usePlacementStore.getState().endDrag()
  useBuildDragStore.getState().setActive(null)
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  uninstallPointerCapture()
  usePlacementStore.getState().endDrag()
  useBuildDragStore.getState().setActive(null)
})

describe('staging drag hand-over — press session → BuildDragProvider, with real pointer capture', () => {
  it('the press captures the pointer and the threshold starts a placement drag', () => {
    mount()

    pressAndCrossThreshold()

    const drag = usePlacementStore.getState().drag
    expect(drag).not.toBeNull()
    // ...and it is THIS parked piece's drag, not merely some drag.
    expect(drag && drag.kind === 'unit' ? drag.placedItemId : null).toBe('parked-1')
  })

  it('REGRESSION — the released press capture does not cancel the drag it just handed over', () => {
    mount()
    pressAndCrossThreshold()

    // The next move is where the browser delivers the queued `lostpointercapture` from the press
    // session's own teardown. Before the fix it bubbled to `window`, the drag session took it for a
    // cancel, and this move arrived at a drag that no longer existed.
    firePointer('pointermove', 120, 120)

    expect(usePlacementStore.getState().drag).not.toBeNull()
    expect(useBuildDragStore.getState().activeUnitDefId).toBe('marine')
  })

  it('REGRESSION — the drag survives every later move, so the piece can reach the map', () => {
    mount()
    pressAndCrossThreshold()

    firePointer('pointermove', 120, 120)
    firePointer('pointermove', 300, 300)
    firePointer('pointermove', 480, 260)

    expect(usePlacementStore.getState().drag).not.toBeNull()
  })

  it('CONTROL — a genuine pointercancel still aborts it', () => {
    mount()
    pressAndCrossThreshold()
    firePointer('pointermove', 120, 120)

    firePointer('pointercancel', 120, 120)

    expect(usePlacementStore.getState().drag).toBeNull()
    expect(useBuildDragStore.getState().activeUnitDefId).toBeNull()
  })

  it('CONTROL — a press that never crosses the threshold leaves no capture behind', () => {
    mount()
    press()
    expect(captures.has(POINTER)).toBe(true)

    firePointer('pointerup', 11, 11)

    expect(captures.has(POINTER)).toBe(false)
    expect(usePlacementStore.getState().drag).toBeNull()
  })
})
