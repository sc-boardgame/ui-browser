// @vitest-environment jsdom
/**
 * `ImageTile` — the drag/scroll arbitration on the Inventory's **Buildings / Modules / Base**
 * page, for the live device report.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BuildDragContext } from './buildDragApi'
import type { BuildDragPayload } from './buildDragApi'
import { ImageTile } from './ImageTile'
import { HOLD_TO_DRAG_MS, HOLD_TRAVEL_PX } from '../common/dnd/useHoldToDragPress'

const POINTER = 7

type Started = { payload: BuildDragPayload; x: number; y: number }

let started: Started[]
let root: Root
let host: HTMLDivElement

function mount(kind: 'building' | 'module' | 'base' | 'worker' | 'transport') {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => {
    root.render(
      <BuildDragContext.Provider
        value={{ startDrag: (payload, x, y) => started.push({ payload, x, y }) }}
      >
        <ImageTile kind={kind} label="Tile" color="#fff" src="/x.png" />
      </BuildDragContext.Provider>,
    )
  })
  const tile = host.querySelector('.build-model-tile')
  if (!(tile instanceof HTMLElement)) throw new Error('no tile rendered')
  return tile
}

/** A real `PointerEvent`, so React's synthetic event carries a real `pointerType` — the one field
 *  the gate branches on. `press(undefined)`-style structural fakes would take the mouse path. */
function pointer(type: string, pointerType: string, x: number, y: number) {
  return new PointerEvent(type, {
    bubbles: true,
    pointerType,
    pointerId: POINTER,
    clientX: x,
    clientY: y,
  })
}

/** The window-level half of the gesture: the gate watches `window`, not the tile. */
function windowPointer(type: string, x: number, y: number) {
  const e = new Event(type, { bubbles: true }) as Event & {
    clientX: number
    clientY: number
    pointerId: number
  }
  e.clientX = x
  e.clientY = y
  e.pointerId = POINTER
  return e
}

beforeEach(() => {
  vi.useFakeTimers()
  started = []
})

afterEach(() => {
  // Close any session a test left armed before the next test's events reach it — the identical
  // hazard `useHoldToDragPress.test.tsx`'s own teardown documents: `window` outlives a test.
  act(() => window.dispatchEvent(windowPointer('pointercancel', 0, 0)))
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('the three purchase kinds — the reported page: a hold, then a move', () => {
  it.each(['building', 'module', 'base'] as const)(
    '%s: a finger on the tile starts nothing',
    (kind) => {
      const tile = mount(kind)
      act(() => {
        tile.dispatchEvent(pointer('pointerdown', 'touch', 100, 100))
      })
      expect(started, 'the drag started on contact — this is the reported defect').toHaveLength(0)
    },
  )

  it.each(['building', 'module', 'base'] as const)(
    '%s: a swipe never becomes a drag, however long the finger then stays down',
    (kind) => {
      const tile = mount(kind)
      act(() => {
        tile.dispatchEvent(pointer('pointerdown', 'touch', 100, 100))
      })
      act(() => window.dispatchEvent(windowPointer('pointermove', 100 + HOLD_TRAVEL_PX + 1, 100)))
      act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS * 3))
      act(() => window.dispatchEvent(windowPointer('pointermove', 300, 300)))
      expect(
        started,
        'a swipe started a drag — the browser can no longer scroll this page',
      ).toHaveLength(0)
    },
  )

  it.each(['building', 'module', 'base'] as const)(
    "%s: a hold and THEN a move starts the drag, at the finger, with the tile's own payload",
    (kind) => {
      const tile = mount(kind)
      act(() => {
        tile.dispatchEvent(pointer('pointerdown', 'touch', 100, 100))
      })
      act(() => vi.advanceTimersByTime(HOLD_TO_DRAG_MS))
      expect(started, 'arming is not beginning — a stationary hold is not a drag').toHaveLength(0)
      act(() => window.dispatchEvent(windowPointer('pointermove', 100 + HOLD_TRAVEL_PX + 1, 104)))
      expect(started).toHaveLength(1)
      expect(started[0].x).toBe(100 + HOLD_TRAVEL_PX + 1)
      expect(started[0].y).toBe(104)
      expect(started[0].payload.kind).toBe(kind)
      expect(started[0].payload.target).toBe('toStaging')
    },
  )

  it.each(['building', 'module', 'base'] as const)(
    '%s: a MOUSE press is byte-identical to before — immediate, no timer',
    (kind) => {
      const tile = mount(kind)
      act(() => {
        tile.dispatchEvent(pointer('pointerdown', 'mouse', 42, 43))
      })
      expect(started).toHaveLength(1)
      expect(started[0]).toMatchObject({ x: 42, y: 43 })
    },
  )

  it.each(['building', 'module', 'base'] as const)(
    '%s: carries the touch-action modifier',
    (kind) => {
      // The CSS half of the pair. `touchAction.test.ts` proves what the class DECLARES; this proves
      // the component puts it on the element that needs it.
      expect(mount(kind).className).toContain('build-model-tile--purchase')
    },
  )
})

describe("the Units page's two flat kinds — deliberately unchanged", () => {
  it.each(['worker', 'transport'] as const)(
    '%s: a finger drags on contact, exactly as it always did',
    (kind) => {
      const tile = mount(kind)
      act(() => {
        tile.dispatchEvent(pointer('pointerdown', 'touch', 100, 100))
      })
      expect(started).toHaveLength(1)
      expect(started[0].payload.kind).toBe(kind)
    },
  )

  it.each(['worker', 'transport'] as const)(
    '%s: does NOT carry the modifier — its tile keeps touch-action: none',
    (kind) => {
      expect(mount(kind).className).not.toContain('build-model-tile--purchase')
    },
  )
})
