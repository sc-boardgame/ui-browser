// @vitest-environment jsdom
/** A piece held at the edge of the map moves the board, and lands where the board has moved to. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const reportUnitDropMiss = vi.fn()
const handleUnitEntityClick = vi.fn()
vi.mock('../../live/liveGestures', () => ({
  reportUnitDropMiss: (...args: unknown[]) => reportUnitDropMiss(...args),
  handleUnitEntityClick: (...args: unknown[]) => handleUnitEntityClick(...args),
}))

import { planetId } from '../../engine/types'
import { useUiStore } from '../../state/uiStore'
import { CAMERA_FOV_DEG } from '../constants'
import { CameraControlContext } from '../camera/cameraControlContext'
import { createCameraController, type CameraController } from '../camera/cameraController'
import { useDragToken, type DragTokenState } from './useDragToken'

const WIDTH = 1600
const HEIGHT = 900
/** Far off screen from a camera that looks at the origin. */
const FAR = { x: 60, z: 0 }

let ctrl: CameraController
let hook: DragTokenState
let root: Root
let container: HTMLDivElement
const onDrop = vi.fn()

function Harness() {
  hook = useDragToken()
  return null
}

function fire(type: string, clientX: number, clientY: number): void {
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, clientX, clientY }))
  })
}

function frames(count: number): void {
  act(() => {
    for (let i = 0; i < count; i++) hook.scrollAtEdge(1 / 60)
  })
}

function pickUp(x: number, y: number): void {
  act(() => {
    useUiStore.getState().setDrag({
      entityId: 'group-1',
      kind: 'unitGroup',
      fromPlanet: planetId('tarsonis'),
      fromAreaIndex: 0,
      pressScreen: { x, y },
    })
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  ctrl = createCameraController({ x: 0, z: 0 }, { minX: -6, maxX: 66, minZ: -6, maxZ: 6 })
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, WIDTH / HEIGHT, 0.1, 200)
  camera.updateProjectionMatrix()
  ctrl.camera = camera
  ctrl.dom = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }),
  } as unknown as HTMLElement
  ctrl.update()
  camera.updateMatrixWorld()

  useUiStore.setState({ drag: null, dropTargets: {} })
  useUiStore.getState().registerDropTarget({
    id: 'braken#area0',
    kind: 'planet',
    worldAnchor: { x: FAR.x, y: 0, z: FAR.z },
    planetId: 'braken',
    areaIndex: 0,
    accepts: () => true,
    onDrop,
  })
  container = document.createElement('div')
  root = createRoot(container)
  act(() =>
    root.render(
      <CameraControlContext.Provider value={ctrl}>
        <Harness />
      </CameraControlContext.Provider>,
    ),
  )
})

afterEach(() => {
  fire('pointercancel', 0, 0)
  act(() => root.unmount())
  useUiStore.setState({ drag: null, dropTargets: {} })
})

describe('useDragToken at the edge of the map', () => {
  it('brings a planet from the far side into reach and drops the unit on it', () => {
    pickUp(800, 450)
    fire('pointermove', 1595, 450)
    expect(hook.highlightId).toBeNull()

    // The pointer never moves again: only the board does.
    for (let i = 0; i < 600 && hook.highlightId === null; i++) frames(1)
    expect(hook.highlightId).toBe('braken#area0')

    fire('pointerup', 1595, 450)
    expect(onDrop).toHaveBeenCalledTimes(1)
    const { groundPos } = onDrop.mock.calls[0]![0] as { groundPos: { x: number; z: number } }
    expect(Math.hypot(groundPos.x - FAR.x, groundPos.z - FAR.z)).toBeLessThan(2.5)
  })

  it('keeps the piece under the pointer while the board moves', () => {
    pickUp(800, 450)
    fire('pointermove', 1595, 450)
    const before = hook.groundRef.current!
    frames(30)
    const after = hook.groundRef.current!
    expect(after.x).toBeGreaterThan(before.x)
    expect(after).toEqual(ctrl.groundHitFromClient(1595, 450))
  })

  it('leaves the board alone in the middle, after the release and with nothing picked up', () => {
    frames(10)
    pickUp(800, 450)
    fire('pointermove', 900, 500)
    frames(10)
    fire('pointermove', 1595, 450)
    fire('pointerup', 1595, 450)
    frames(10)
    expect(ctrl.target.x).toBe(0)
    expect(ctrl.target.z).toBe(0)
  })

  it('a click on a unit near the edge neither moves the board nor stops being a click', () => {
    pickUp(1580, 450)
    frames(10)
    fire('pointerup', 1580, 450)
    expect(ctrl.target.x).toBe(0)
    expect(handleUnitEntityClick).toHaveBeenCalledTimes(1)
  })

  it('a release where the unit was picked up is no click once the board has moved', () => {
    pickUp(1580, 450)
    fire('pointermove', 1595, 450)
    frames(10)
    fire('pointerup', 1580, 450)
    expect(ctrl.target.x).toBeGreaterThan(0)
    expect(handleUnitEntityClick).not.toHaveBeenCalled()
  })

  it('a slow frame moves the board no further than a 50 ms one', () => {
    pickUp(800, 450)
    fire('pointermove', 1600, 450)
    act(() => hook.scrollAtEdge(5))
    const jump = ctrl.target.x
    act(() => hook.scrollAtEdge(0.05))
    expect(ctrl.target.x).toBeCloseTo(jump * 2)
  })

  it("scrolls at the players' cards, which cover the left edge of the map", () => {
    const card = document.createElement('div')
    card.className = 'player-seat'
    card.getBoundingClientRect = () => new DOMRect(8, 8, 280, 800)
    document.body.appendChild(card)
    pickUp(800, 450)
    fire('pointermove', 280, 450)
    frames(10)
    card.remove()
    expect(ctrl.target.x).toBeLessThan(0)
  })
})
