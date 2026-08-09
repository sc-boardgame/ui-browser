// @vitest-environment jsdom
/**
 * `usePanZoom` × M2 — doc `.../iteration13/05-testing.md` §3.3's per-system row:
 *
 * > `usePanZoom` | on `pointercancel`: `grab` cleared, camera position unchanged from its last
 * > move.
 *
 * Two halves, and the second is the one an over-eager implementation gets wrong. A cancelled pan is
 * **not undone** (doc 02 §4.3): every `panGrab` along the way was a real, committed camera move, so
 * rewinding to the press position would be a visible jump, not a repair. The cancel's whole job is
 * to drop `grab.current` and stop.
 *
 * `grab.current` is a module-private ref with no accessor, so "cleared" is asserted the only way it
 * is observable from outside: a `pointermove` after the cancel must produce no further `panGrab`
 * call (the move handler early-returns on a null grab), and no `pointerup` handler is left behind
 * to clear it later.
 *
 * `@react-three/fiber` is mocked to hand back a real `<canvas>` as `gl.domElement`, so this file's
 * two gestures — the R3F-prop left-drag pan and the canvas-listener right-drag rotate — are both
 * driven by genuine DOM events rather than by calling the handlers directly.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ThreeEvent } from '@react-three/fiber'

const canvas = document.createElement('canvas')

vi.mock('@react-three/fiber', () => ({
  useThree: (selector: (s: { gl: { domElement: HTMLCanvasElement } }) => unknown) =>
    selector({ gl: { domElement: canvas } }),
}))

vi.mock('../../live/liveGestures', () => ({
  handleSetupPlacementWheel: () => false,
}))

import { useUiStore } from '../../state/uiStore'
import { usePlacementStore } from '../../state/placementStore'
import { CameraControlContext } from '../camera/cameraControlContext'
import type { CameraController } from '../camera/cameraController'
import { usePanZoom } from './usePanZoom'

const DRAG_POINTER = 2
const OTHER_POINTER = 8
const GROUND = { x: 1, z: 2 }

let container: HTMLDivElement
let root: Root | null = null
let onPointerDown: ((e: ThreeEvent<PointerEvent>) => void) | null = null

const panGrab = vi.fn()
const rotateBy = vi.fn()
const resetView = vi.fn()
const zoomAt = vi.fn()
const groundHitFromClient = vi.fn(() => GROUND)

const ctrl = { panGrab, rotateBy, resetView, zoomAt, groundHitFromClient } as unknown as CameraController

function Harness() {
  const handlers = usePanZoom()
  onPointerDown = handlers.onPointerDown
  return null
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <CameraControlContext.Provider value={ctrl}>
        <Harness />
      </CameraControlContext.Provider>,
    )
  })
}

/** The GroundPlane's R3F `onPointerDown` — a left press on empty map, which is what starts a pan. */
function pressGround(pointerId = DRAG_POINTER): void {
  act(() => {
    onPointerDown?.({ button: 0, clientX: 100, clientY: 100, pointerId } as ThreeEvent<PointerEvent>)
  })
}

/** A right press on the canvas element itself — the rotate gesture's own entry point. */
function pressCanvasRight(pointerId = DRAG_POINTER): void {
  act(() => {
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, button: 2, pointerId, clientX: 100, clientY: 100 }),
    )
  })
}

function fire(type: string, pointerId = DRAG_POINTER, clientX = 150, clientY = 150): void {
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX, clientY }))
  })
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
  onPointerDown = null
  panGrab.mockClear()
  rotateBy.mockClear()
  resetView.mockClear()
  zoomAt.mockClear()
  groundHitFromClient.mockClear()
  useUiStore.setState({ drag: null })
  usePlacementStore.setState({ drag: null })
})

afterEach(() => {
  // Close any session a test deliberately left OPEN (the `pointerId`-isolation cases end with the
  // pan still live, which is their whole assertion). `window` outlives an individual test and this
  // hook has no unmount teardown of its own — pre-M2 it leaked the raw listeners the same way — so
  // without this a leftover session would answer the next test's dispatches too.
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: DRAG_POINTER }))
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: OTHER_POINTER }))
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
})

describe('usePanZoom — the left-drag pan on pointercancel', () => {
  it('clears grab: a later pointermove pans no further', () => {
    mount()
    pressGround()
    fire('pointermove')
    expect(panGrab).toHaveBeenCalledTimes(1)

    fire('pointercancel')
    fire('pointermove', DRAG_POINTER, 400, 400)

    expect(panGrab).toHaveBeenCalledTimes(1) // no second pan — the grab is gone
  })

  it('does NOT rewind the camera — a cancelled pan is not undone', () => {
    mount()
    pressGround()
    fire('pointermove', DRAG_POINTER, 150, 150)
    fire('pointermove', DRAG_POINTER, 200, 200)
    const pansBefore = panGrab.mock.calls.length

    fire('pointercancel')

    // Nothing was called to put the camera back: no compensating `panGrab`, and specifically no
    // `resetView` — which is the tempting-but-wrong way to "clean up" a cancelled gesture.
    expect(panGrab).toHaveBeenCalledTimes(pansBefore)
    expect(resetView).not.toHaveBeenCalled()
    expect(rotateBy).not.toHaveBeenCalled()
    expect(zoomAt).not.toHaveBeenCalled()
  })

  it('losing the canvas capture ends the pan the same way', () => {
    // The pan session captures `gl.domElement`, so that is where its `lostpointercapture` listener
    // lives and where the event has to arrive — see `withPointerCapture` above.
    withPointerCapture(() => {
      mount()
      pressGround()
      act(() => {
        canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: DRAG_POINTER, clientX: 150, clientY: 150 }))
      })
      act(() => {
        canvas.dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true, pointerId: DRAG_POINTER }))
      })
      act(() => {
        canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: DRAG_POINTER, clientX: 400, clientY: 400 }))
      })

      expect(panGrab).toHaveBeenCalledTimes(1)
      expect(resetView).not.toHaveBeenCalled()
    })
  })

  it('a FOREIGN pointerup does not end the pan (hazard H13)', () => {
    mount()
    pressGround()
    fire('pointerup', OTHER_POINTER)

    fire('pointermove', DRAG_POINTER)

    expect(panGrab).toHaveBeenCalledTimes(1) // still grabbed, still panning
  })

  it('a FOREIGN pointermove pans nothing', () => {
    mount()
    pressGround()

    fire('pointermove', OTHER_POINTER, 400, 400)

    expect(panGrab).not.toHaveBeenCalled()
  })

  it('CONTROL — pointerup still ends the pan, exactly as before M2', () => {
    mount()
    pressGround()
    fire('pointermove')
    fire('pointerup')
    fire('pointermove', DRAG_POINTER, 400, 400)

    expect(panGrab).toHaveBeenCalledTimes(1)
  })
})

describe('usePanZoom — the right-drag rotate on pointercancel', () => {
  it('stops rotating and records NO right-click, so no phantom double-click reset', () => {
    mount()
    pressCanvasRight()
    fire('pointermove', DRAG_POINTER, 120, 100)
    expect(rotateBy).toHaveBeenCalledTimes(1)

    fire('pointercancel', DRAG_POINTER, 120, 100)
    fire('pointermove', DRAG_POINTER, 300, 100)

    expect(rotateBy).toHaveBeenCalledTimes(1)
    expect(resetView).not.toHaveBeenCalled()

    // A genuine double-right-click afterwards still resets — the cancel cleared the timestamp
    // rather than poisoning it, so the next PAIR of clicks is a fresh pair.
    pressCanvasRight()
    fire('pointerup')
    pressCanvasRight()
    fire('pointerup')
    expect(resetView).toHaveBeenCalledTimes(1)
  })

  it('a cancelled press cannot become half of a double-right-click reset', () => {
    mount()
    // Press 1: cancelled. Press 2: a clean click. If the cancel had recorded a click, these two
    // would pair up and reset the view the player never asked to reset.
    pressCanvasRight()
    fire('pointercancel')
    pressCanvasRight()
    fire('pointerup')

    expect(resetView).not.toHaveBeenCalled()
  })

  it('a FOREIGN pointerup does not end the rotate', () => {
    mount()
    pressCanvasRight()
    fire('pointerup', OTHER_POINTER)

    fire('pointermove', DRAG_POINTER, 130, 100)

    expect(rotateBy).toHaveBeenCalledTimes(1)
  })
})
