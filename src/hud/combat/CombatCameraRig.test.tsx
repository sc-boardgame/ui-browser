// @vitest-environment jsdom
/**
 * CombatCameraRig.test — doc 07 §3 B.3's acceptance line, verbatim: "No `setState` in `useFrame`"
 * and "Camera position matches `combatCameraPosition` exactly for a given pan/distance."
 *
 * `@react-three/fiber` is mocked directly (not the repo's usual `useFrame: () => {}` no-op — that
 * mock can't prove anything about what the callback DOES, only that mounting doesn't crash). This
 * file's mock instead CAPTURES the frame callback so the test can invoke it on demand and inspect
 * the camera it wrote to, and `useThree` resolves a selector against a real `THREE.PerspectiveCamera`
 * so `camera.position`/`camera.lookAt` are the genuine THREE methods, not stubs.
 */
import { useState } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let capturedFrameCallback: (() => void) | null = null

vi.mock('@react-three/fiber', () => ({
  useThree: (selector: (state: { camera: THREE.Camera }) => unknown) =>
    selector({ camera: fakeCamera }),
  useFrame: (cb: () => void) => {
    capturedFrameCallback = cb
  },
}))

import { CombatCameraRig } from './CombatCameraRig'
import { getCombatPanX, setCombatPanLimit, setCombatPanX } from './combatPan'
import { combatCameraPosition, combatCameraTarget } from './combatSceneLayout'

const fakeCamera = new THREE.PerspectiveCamera()

let container: HTMLDivElement
let root: Root | null = null

function mount(distance: number): void {
  act(() => {
    root = createRoot(container)
    root.render(<CombatCameraRig distance={distance} />)
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  capturedFrameCallback = null
  fakeCamera.position.set(0, 0, 0)
  fakeCamera.quaternion.identity()
  setCombatPanLimit(0)
  setCombatPanX(0)
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  setCombatPanLimit(0)
  setCombatPanX(0)
})

describe('CombatCameraRig — position matches combatCameraPosition/Target exactly', () => {
  it('applies the camera synchronously on mount (panX = 0)', () => {
    mount(7.2)
    const [x, y, z] = combatCameraPosition(0, 7.2)
    expect(fakeCamera.position.x).toBeCloseTo(x, 10)
    expect(fakeCamera.position.y).toBeCloseTo(y, 10)
    expect(fakeCamera.position.z).toBeCloseTo(z, 10)
  })

  it('re-applies whenever the frame callback runs, reading the LIVE panX', () => {
    setCombatPanLimit(10)
    mount(9.4)
    setCombatPanX(3.25)
    expect(capturedFrameCallback).not.toBeNull()
    act(() => capturedFrameCallback!())

    const [x, y, z] = combatCameraPosition(getCombatPanX(), 9.4)
    expect(getCombatPanX()).toBe(3.25)
    expect(fakeCamera.position.x).toBeCloseTo(x, 10)
    expect(fakeCamera.position.y).toBeCloseTo(y, 10)
    expect(fakeCamera.position.z).toBeCloseTo(z, 10)
  })

  it('the target the camera looks at also matches combatCameraTarget for the same panX', () => {
    setCombatPanLimit(10)
    mount(8)
    setCombatPanX(-4.5)
    act(() => capturedFrameCallback!())

    // lookAt orients the camera toward the target; reconstruct the direction it implies and
    // compare against the direction to combatCameraTarget from the camera's actual position.
    const target = combatCameraTarget(-4.5)
    const expectedDir = new THREE.Vector3(...target).sub(fakeCamera.position).normalize()
    const actualDir = new THREE.Vector3(0, 0, -1).applyQuaternion(fakeCamera.quaternion).normalize()
    expect(actualDir.dot(expectedDir)).toBeCloseTo(1, 6)
  })

  it('re-derives the camera when `distance` changes across a re-render (a new battle)', () => {
    setCombatPanLimit(10)
    mount(7.2)
    setCombatPanX(2)
    act(() => {
      root!.render(<CombatCameraRig distance={11} />)
    })
    const [x, y, z] = combatCameraPosition(2, 11)
    expect(fakeCamera.position.x).toBeCloseTo(x, 10)
    expect(fakeCamera.position.y).toBeCloseTo(y, 10)
    expect(fakeCamera.position.z).toBeCloseTo(z, 10)
  })
})

describe('CombatCameraRig — no setState in useFrame', () => {
  it('driving the frame callback across several distinct panX values never re-renders the parent', () => {
    setCombatPanLimit(10)
    let renderCount = 0

    function Probe() {
      const [distance] = useState(7.2)
      renderCount++
      return <CombatCameraRig distance={distance} />
    }

    act(() => {
      root = createRoot(container)
      root.render(<Probe />)
    })
    const countAfterMount = renderCount
    expect(capturedFrameCallback).not.toBeNull()

    for (const pan of [1, -2, 3.5, -4.75, 0]) {
      setCombatPanX(pan)
      act(() => capturedFrameCallback!())
      // The imperative write happened...
      const [x] = combatCameraPosition(getCombatPanX(), 7.2)
      expect(fakeCamera.position.x).toBeCloseTo(x, 10)
    }

    // ...but nothing about it went through React state: the component tree never re-rendered.
    expect(renderCount).toBe(countAfterMount)
  })
})
