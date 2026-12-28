// @vitest-environment jsdom
/** `useTouchGestures`. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const canvas = document.createElement('canvas')

vi.mock('@react-three/fiber', () => ({
  useThree: (selector: (s: { gl: { domElement: HTMLCanvasElement } }) => unknown) =>
    selector({ gl: { domElement: canvas } }),
}))

import { useUiStore } from '../../state/uiStore'
import { usePlacementStore } from '../../state/placementStore'
import { DEFAULT_SETTINGS, useSettings } from '../../state/settings'
import { CameraControlContext } from '../camera/cameraControlContext'
import type { CameraController } from '../camera/cameraController'
import { useTouchGestures, isTwoFingerTouchActive } from './useTouchGestures'

let container: HTMLDivElement
let root: Root | null = null

const zoomAt = vi.fn()
const rotateBy = vi.fn()
const resetView = vi.fn()

const ctrl = { zoomAt, rotateBy, resetView } as unknown as CameraController

function Harness() {
  useTouchGestures()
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

function touchDown(pointerId: number, x: number, y: number): void {
  act(() => {
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        pointerId,
        pointerType: 'touch',
        clientX: x,
        clientY: y,
      }),
    )
  })
}

function touchMove(pointerId: number, x: number, y: number): void {
  act(() => {
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        pointerId,
        pointerType: 'touch',
        clientX: x,
        clientY: y,
      }),
    )
  })
}

function touchUp(pointerId: number, x: number, y: number): void {
  act(() => {
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        pointerId,
        pointerType: 'touch',
        clientX: x,
        clientY: y,
      }),
    )
  })
}

function touchCancel(pointerId: number): void {
  act(() => {
    window.dispatchEvent(
      new PointerEvent('pointercancel', { bubbles: true, pointerId, pointerType: 'touch' }),
    )
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  zoomAt.mockClear()
  rotateBy.mockClear()
  resetView.mockClear()
  useUiStore.setState({ drag: null })
  usePlacementStore.setState({ drag: null })
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount()) // the effect's cleanup disposes any live pair and resets the flag
    root = null
  }
  container.remove()
})

describe('useTouchGestures — pinch', () => {
  it('fingers spreading apart zoom IN (a negative deltaY) toward their midpoint', () => {
    mount()
    touchDown(1, 100, 100)
    touchDown(2, 200, 100) // separation 100, midpoint (150,100)
    touchMove(2, 300, 100) // separation 200 -> scale 2, midpoint now (200,100)

    expect(zoomAt).toHaveBeenCalledTimes(1)
    const [cx, cy, deltaY] = zoomAt.mock.calls[0]
    expect(cx).toBeCloseTo(200)
    expect(cy).toBeCloseTo(100)
    expect(deltaY).toBeLessThan(0)
    expect(rotateBy).not.toHaveBeenCalled()
  })

  it('fingers pinching together zoom OUT (a positive deltaY)', () => {
    mount()
    touchDown(1, 0, 100)
    touchDown(2, 200, 100) // separation 200
    touchMove(2, 100, 100) // separation 100 -> scale 0.5

    expect(zoomAt).toHaveBeenCalledTimes(1)
    expect(zoomAt.mock.calls[0][2]).toBeGreaterThan(0)
  })

  it('cameraController.ts is never touched directly — only its existing methods are called', () => {
    mount()
    touchDown(1, 0, 0)
    touchDown(2, 100, 0)
    touchMove(2, 300, 0)
    // The spy object has EXACTLY zoomAt/rotateBy/resetView — no other property was read as a
    // function (would throw if this test object were more strictly typed; this assertion is the
    // structural analog: only the documented calls happened).
    expect(zoomAt).toHaveBeenCalled()
    expect(rotateBy).not.toHaveBeenCalled()
    expect(resetView).not.toHaveBeenCalled()
  })
})

describe('useTouchGestures — twist', () => {
  it('rotating the line between the fingers calls rotateBy, not zoomAt, for a same-radius twist', () => {
    mount()
    touchDown(1, 0, 0)
    touchDown(2, 100, 0) // horizontal line, separation 100
    // Rotate the line 45° while keeping the same separation (100).
    const a = Math.cos(Math.PI / 4) * 100
    const b = Math.sin(Math.PI / 4) * 100
    touchMove(2, a, b)

    expect(rotateBy).toHaveBeenCalledTimes(1)
    expect(rotateBy.mock.calls[0][0]).toBeGreaterThan(0)
    expect(zoomAt).not.toHaveBeenCalled()
  })

  it('twisting the other way produces a negative rotateBy delta', () => {
    mount()
    touchDown(1, 0, 0)
    touchDown(2, 100, 0)
    const a = Math.cos(-Math.PI / 4) * 100
    const b = Math.sin(-Math.PI / 4) * 100
    touchMove(2, a, b)

    expect(rotateBy).toHaveBeenCalledTimes(1)
    expect(rotateBy.mock.calls[0][0]).toBeLessThan(0)
  })
})

describe('useTouchGestures — two-finger double-tap resets the view', () => {
  it('two quick two-finger taps (both fingers under the click-travel threshold) call resetView', () => {
    mount()
    touchDown(10, 100, 100)
    touchDown(11, 110, 100)
    touchUp(10, 100, 100)
    touchUp(11, 110, 100)

    touchDown(12, 100, 100)
    touchDown(13, 110, 100)
    touchUp(12, 100, 100)
    touchUp(13, 110, 100)

    expect(resetView).toHaveBeenCalledTimes(1)
  })

  it('a single two-finger tap alone does not reset (needs the SECOND tap)', () => {
    mount()
    touchDown(10, 100, 100)
    touchDown(11, 110, 100)
    touchUp(10, 100, 100)
    touchUp(11, 110, 100)

    expect(resetView).not.toHaveBeenCalled()
  })

  it('a two-finger PAN (either finger travels past the threshold) does not count as a tap', () => {
    mount()
    touchDown(10, 100, 100)
    touchDown(11, 300, 100)
    touchMove(11, 400, 100) // finger 11 travels 100px — well past CLICK_TRAVEL_THRESHOLD_PX
    touchUp(10, 100, 100)
    touchUp(11, 400, 100)

    touchDown(12, 100, 100)
    touchDown(13, 110, 100)
    touchUp(12, 100, 100)
    touchUp(13, 110, 100)

    expect(resetView).not.toHaveBeenCalled()
  })

  it('a CANCELLED two-finger press cannot become half of a double-tap reset', () => {
    mount()
    touchDown(10, 100, 100)
    touchDown(11, 110, 100)
    touchCancel(10) // aborts the pair — see finishFinger's `!cancelled` guard

    touchDown(12, 100, 100)
    touchDown(13, 110, 100)
    touchUp(12, 100, 100)
    touchUp(13, 110, 100)

    expect(resetView).not.toHaveBeenCalled()
  })
})

describe('useTouchGestures — hazard H4: a drag owns the pointer', () => {
  it('a second finger landing while uiStore.drag is set starts no camera gesture', () => {
    useUiStore.setState({ drag: { kind: 'unitGroup', id: 'u1' } as never })
    mount()
    touchDown(1, 0, 0)
    touchDown(2, 100, 0)
    touchMove(2, 300, 0) // would be a clear pinch if a gesture had started

    expect(zoomAt).not.toHaveBeenCalled()
    expect(rotateBy).not.toHaveBeenCalled()
    expect(isTwoFingerTouchActive()).toBe(false)
  })

  it('a second finger landing while placementStore.drag is set starts no camera gesture', () => {
    usePlacementStore.setState({ drag: { kind: 'unit' } as never })
    mount()
    touchDown(1, 0, 0)
    touchDown(2, 100, 0)
    touchMove(2, 300, 0)

    expect(zoomAt).not.toHaveBeenCalled()
    expect(rotateBy).not.toHaveBeenCalled()
    expect(isTwoFingerTouchActive()).toBe(false)
  })
})

describe("useTouchGestures — one finger alone is not this file's gesture", () => {
  it('a single touch never calls zoomAt/rotateBy/resetView', () => {
    mount()
    touchDown(1, 0, 0)
    touchMove(1, 200, 200)
    touchUp(1, 200, 200)

    expect(zoomAt).not.toHaveBeenCalled()
    expect(rotateBy).not.toHaveBeenCalled()
    expect(resetView).not.toHaveBeenCalled()
  })
})

describe('useTouchGestures — pointerId isolation and cancel', () => {
  it('a FOREIGN pointerId move does not perturb an active pair', () => {
    mount()
    touchDown(1, 0, 0)
    touchDown(2, 100, 0)
    touchMove(99, 9999, 9999) // never went down — some other subsystem's pointer, if any

    expect(zoomAt).not.toHaveBeenCalled()
    expect(rotateBy).not.toHaveBeenCalled()
  })

  it('a THIRD finger joining an active pair does not disturb it', () => {
    mount()
    touchDown(1, 0, 0)
    touchDown(2, 100, 0)
    touchDown(3, 500, 500) // a stray third finger
    touchMove(2, 300, 0) // still a clean pinch between fingers 1 and 2

    expect(zoomAt).toHaveBeenCalledTimes(1)
  })

  it('pointercancel on one finger ends the pair — the other finger moving further does nothing', () => {
    mount()
    touchDown(1, 0, 0)
    touchDown(2, 100, 0)
    touchMove(2, 300, 0)
    expect(zoomAt).toHaveBeenCalledTimes(1)

    touchCancel(1)
    touchMove(2, 500, 0)

    expect(zoomAt).toHaveBeenCalledTimes(1) // no further application after the cancel
  })

  it('isTwoFingerTouchActive() is true only while a pair is actually live', () => {
    mount()
    expect(isTwoFingerTouchActive()).toBe(false)
    touchDown(1, 0, 0)
    expect(isTwoFingerTouchActive()).toBe(false) // one finger is not a pair yet
    touchDown(2, 100, 0)
    expect(isTwoFingerTouchActive()).toBe(true)
    touchUp(1, 0, 0)
    touchUp(2, 100, 0)
    expect(isTwoFingerTouchActive()).toBe(false)
  })
})

describe('useTouchGestures — iOS gesturestart/gesturechange/gestureend suppression', () => {
  it('preventDefault is called on all three, so Safari cannot page-zoom on top of the map zoom', () => {
    mount()
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      const evt = new Event(type, { bubbles: true, cancelable: true })
      canvas.dispatchEvent(evt)
      expect(evt.defaultPrevented).toBe(true)
    }
  })
})

describe('useTouchGestures — mouse is unaffected', () => {
  it('a mouse pointerdown/move/up never starts a camera gesture from this file', () => {
    mount()
    act(() => {
      canvas.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'mouse',
          clientX: 0,
          clientY: 0,
        }),
      )
    })
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'mouse',
          clientX: 300,
          clientY: 0,
        }),
      )
    })
    expect(zoomAt).not.toHaveBeenCalled()
    expect(rotateBy).not.toHaveBeenCalled()
  })
})

describe('useTouchGestures — the speeds the player set', () => {
  afterEach(() => useSettings.setState(DEFAULT_SETTINGS))

  /** One pinch with a twist in it. Returns the zoom and the rotation it caused. */
  function gesture(): [number, number] {
    zoomAt.mockClear()
    rotateBy.mockClear()
    touchDown(1, 100, 100)
    touchDown(2, 200, 100)
    touchMove(2, 260, 160)
    touchUp(1, 100, 100)
    touchUp(2, 260, 160)
    return [zoomAt.mock.calls[0][2], rotateBy.mock.calls[0][0]]
  }

  it('scale the zoom and the rotation separately', () => {
    mount()
    const [zoom, rotation] = gesture()
    useSettings.setState({ zoomSpeed: 50, rotationSpeed: 300 })
    const [slowZoom, fastRotation] = gesture()
    expect(slowZoom).toBeCloseTo(zoom * 0.5)
    expect(fastRotation).toBeCloseTo(rotation * 3)
  })
})
