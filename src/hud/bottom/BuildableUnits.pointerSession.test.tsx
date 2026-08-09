// @vitest-environment jsdom
/**
 * `BuildableUnits` (`useUnitBuildDrag`) × M2 — the cancel and `pointerId` rows of doc
 * `.../iteration13/05-testing.md` §3.3, for the bottom bar's DOM→scene drop.
 *
 * `handleBuildUnitDrop` is the whole commit path here: it runs the world-space release hit test and
 * hands the result to the console's confirm/payment flow. So the cancel assertion is simply that it
 * is never called — a browser-claimed gesture must not open a payment confirm for a build the
 * player never dropped.
 *
 * `BuildOverlay` is stubbed (it drags in the whole build modal tree, R3F included, and is not part
 * of this gesture), and `liveReact`'s two gate hooks are stubbed to the state that makes a tile
 * draggable at all — mock mode is display-only and binds no listeners, by design.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const handleBuildUnitDrop = vi.hoisted(() => vi.fn())
vi.mock('../../live/buildDrop', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, handleBuildUnitDrop }
})

const live = vi.hoisted(() => ({ isLive: true, buildable: true }))
vi.mock('../../live/liveReact', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useIsLiveMode: () => live.isLive, useBuildableNow: () => live.buildable }
})

vi.mock('../build/BuildOverlay', () => ({ BuildOverlay: () => null }))

import { useGameStore } from '../../state/gameStore'
import { unitDefId } from '../../engine/types'
import { useBuildDragStore } from '../../live/buildDragStore'
import { BuildableUnits } from './BuildableUnits'

const DRAG_POINTER = 12
const OTHER_POINTER = 13

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<BuildableUnits />)
  })
}

function tile(): HTMLElement {
  const el = document.querySelector('.hud-buildable-units__tile') as HTMLElement | null
  expect(el, 'no buildable tile rendered').not.toBeNull()
  return el!
}

function press(pointerId = DRAG_POINTER): void {
  act(() => {
    tile().dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId, clientX: 20, clientY: 30 }),
    )
  })
}

function fire(type: string, pointerId = DRAG_POINTER, clientX = 60, clientY = 60): void {
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX, clientY }))
  })
}

function dragging(): boolean {
  return document.querySelector('.hud-buildable-units__floating') !== null
}

/** Runs `body` with jsdom taught the two pointer-capture methods it does not implement, so
 *  `beginPointerSession` reaches its capture-SUCCEEDED branch — the only branch that binds
 *  `lostpointercapture` (it bubbles, so it means something only to the session actually holding
 *  the capture; see `scene/dnd/pointerSession.ts`'s header). Restored afterwards, so every other
 *  row keeps running on the window fallback. */
function withPointerCapture(body: () => void): void {
  Object.assign(Element.prototype, { setPointerCapture() {}, releasePointerCapture() {} })
  try {
    body()
  } finally {
    delete (Element.prototype as Partial<Element>).setPointerCapture
    delete (Element.prototype as Partial<Element>).releasePointerCapture
  }
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  handleBuildUnitDrop.mockClear()
  live.isLive = true
  live.buildable = true
  useGameStore.setState((s) => ({
    localPlayer: { ...s.localPlayer, buildableUnits: [unitDefId('marine')] },
    catalog: { ...s.catalog, units: { ...s.catalog.units, [unitDefId('marine')]: { name: 'Marine' } as never } },
  }))
  useBuildDragStore.getState().setActive(null)
})

afterEach(() => {
  fire('pointerup', DRAG_POINTER) // close any session a test leaves live
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useBuildDragStore.getState().setActive(null)
})

describe('useUnitBuildDrag — pointercancel un-lifts the tile and drops nothing', () => {
  it('does NOT call handleBuildUnitDrop', () => {
    mount()
    press()
    expect(dragging()).toBe(true)

    fire('pointercancel')

    expect(handleBuildUnitDrop).not.toHaveBeenCalled()
    expect(dragging()).toBe(false)
    expect(useBuildDragStore.getState().activeUnitDefId).toBeNull()
  })

  it('losing the CAPTURED tile aborts the same way', () => {
    // This drag captures the tile it started on, so that is where its `lostpointercapture` listener
    // lives and where the event has to arrive — see `withPointerCapture` above.
    withPointerCapture(() => {
      mount()
      press()

      act(() => {
        tile().dispatchEvent(
          new PointerEvent('lostpointercapture', { bubbles: true, pointerId: DRAG_POINTER }),
        )
      })

      expect(handleBuildUnitDrop).not.toHaveBeenCalled()
      expect(dragging()).toBe(false)
    })
  })

  it('a later pointerup after the cancel drops nothing — the listeners went away', () => {
    mount()
    press()
    fire('pointercancel')

    fire('pointerup')

    expect(handleBuildUnitDrop).not.toHaveBeenCalled()
  })

  it('CONTROL — pointerup still resolves the drop, exactly as before M2', () => {
    mount()
    press()
    fire('pointerup', DRAG_POINTER, 111, 222)

    expect(handleBuildUnitDrop).toHaveBeenCalledWith('marine', 111, 222)
    expect(dragging()).toBe(false)
  })
})

describe('useUnitBuildDrag — pointerId isolation (hazard H13)', () => {
  it('a FOREIGN pointerup does not end the drag or drop anything', () => {
    mount()
    press()

    fire('pointerup', OTHER_POINTER)

    expect(handleBuildUnitDrop).not.toHaveBeenCalled()
    expect(dragging()).toBe(true)

    fire('pointerup', DRAG_POINTER, 5, 6)
    expect(handleBuildUnitDrop).toHaveBeenCalledWith('marine', 5, 6)
  })

  it('a FOREIGN pointercancel does not cancel the drag', () => {
    mount()
    press()

    fire('pointercancel', OTHER_POINTER)

    expect(dragging()).toBe(true)
  })
})
