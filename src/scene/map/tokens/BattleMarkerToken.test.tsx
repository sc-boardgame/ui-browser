// @vitest-environment jsdom
/**
 * BattleMarkerToken.test.tsx — milestone MK.4's acceptance line (`docs/agents/tasks/iteration9/
 * 03-battle-marker.md`, the MK.4 row of the acceptance table).
 *
 * `@react-three/fiber` is mocked the `CombatDragGhost.test.tsx`/`CombatCameraRig.test.tsx` way:
 * `useFrame` CAPTURES the callback so the test can invoke it on demand, rather than the repo's
 * usual no-op `useFrame: () => {}` mock (which can't prove anything about what the callback DOES).
 *
 * This suite renders `<BattleMarkerToken>` directly with plain `react-dom` (no `@react-three/
 * fiber` reconciler, no WebGL, no `@testing-library` — the repo's standing test idiom). Under that
 * setup, `<group ref={groupRef}>` attaches React's ref to a plain DOM element (there is no real
 * `THREE.Group` in this environment — only real R3F, which isn't running here, creates one). That
 * DOM element IS, byte-for-byte, `groupRef.current` inside the component: same object, same
 * identity. So to prove the `useFrame` callback mutates `groupRef.current.rotation.y` directly
 * (never via React state), each test primes a plain `{ y: 0 }` object onto that exact DOM node's
 * own `.rotation` property before invoking the captured callback — DOM nodes are ordinary JS
 * objects and happily hold an extra property — then reads it back after. This is the closest
 * faithful proxy available in this test environment for "the real `THREE.Group`'s rotation
 * advanced by direct mutation": the object primed and the object mutated are the identical
 * reference, so nothing about the assertion is re-implementing the production math.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type FrameCallback = (state: unknown, delta: number) => void
let capturedFrameCallback: FrameCallback | null = null

vi.mock('@react-three/fiber', () => ({
  useFrame: (cb: FrameCallback) => {
    capturedFrameCallback = cb
  },
}))

import { BattleMarkerToken } from './BattleMarkerToken'
import { BATTLE_MARKER_SPIN_RAD_PER_SEC } from './battleMarkerGeometry'

let container: HTMLDivElement
let root: Root | null = null

function mount(props: { active: boolean; hovered: boolean }): void {
  act(() => {
    root = createRoot(container)
    root.render(<BattleMarkerToken active={props.active} hovered={props.hovered} />)
  })
}

function unmount(): void {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
}

/** Attaches a fresh `{ y: 0 }` onto the rendered group's own DOM node (the exact object
 *  `groupRef.current` refers to inside the component — see this file's header) and returns it. */
function primedGroupRotation(): { y: number } {
  const groupEl = container.querySelector('group')!
  const rotation = { y: 0 }
  Object.assign(groupEl, { rotation })
  return rotation
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  capturedFrameCallback = null
})

afterEach(() => {
  unmount()
  container.remove()
})

describe('BattleMarkerToken — renders nothing when inactive', () => {
  it('active: false renders no group, no mesh at all', () => {
    mount({ active: false, hovered: false })
    expect(container.querySelector('group')).toBeNull()
    expect(container.querySelector('mesh')).toBeNull()
    expect(container.innerHTML).toBe('')
  })

  it('active: false still registers the useFrame hook (rules of hooks), and the callback safely no-ops', () => {
    mount({ active: false, hovered: false })
    expect(capturedFrameCallback).not.toBeNull()
    expect(() => capturedFrameCallback!(undefined, 0.5)).not.toThrow()
  })
})

describe('BattleMarkerToken — active: true renders the icon', () => {
  it('renders one spinning group containing mesh/boxGeometry/meshStandardMaterial content', () => {
    mount({ active: true, hovered: false })
    expect(container.querySelectorAll('group').length).toBe(1)
    // Two blades + two crossguards = four boxes.
    expect(container.querySelectorAll('mesh').length).toBe(4)
    expect(container.querySelectorAll('boxgeometry').length).toBe(4)
    expect(container.querySelectorAll('meshstandardmaterial').length).toBe(4)
  })
})

describe('BattleMarkerToken — the spin is ref-driven, never React-state-driven', () => {
  it('invoking the captured useFrame callback once with a fixed delta advances groupRef.current.rotation.y by exactly BATTLE_MARKER_SPIN_RAD_PER_SEC * delta', () => {
    mount({ active: true, hovered: false })
    const rotation = primedGroupRotation()
    expect(capturedFrameCallback).not.toBeNull()

    const delta = 0.37
    // Deliberately NOT wrapped in act(): this is not a React state update, so no re-render needs
    // to be flushed for the mutation to take effect — the point this test exists to prove.
    capturedFrameCallback!(undefined, delta)

    expect(rotation.y).toBeCloseTo(BATTLE_MARKER_SPIN_RAD_PER_SEC * delta, 12)
  })

  it('accumulates across repeated invocations, exactly like a per-frame Object3D mutation would', () => {
    mount({ active: true, hovered: false })
    const rotation = primedGroupRotation()

    for (const delta of [0.1, 0.2, 0.05]) {
      capturedFrameCallback!(undefined, delta)
    }

    expect(rotation.y).toBeCloseTo(BATTLE_MARKER_SPIN_RAD_PER_SEC * (0.1 + 0.2 + 0.05), 12)
  })

  it('no React re-render is needed for (or caused by) the rotation mutation', () => {
    let renderCount = 0
    function Probe({ hovered }: { hovered: boolean }) {
      renderCount++
      return <BattleMarkerToken active hovered={hovered} />
    }

    act(() => {
      root = createRoot(container)
      root.render(<Probe hovered={false} />)
    })
    const countAfterMount = renderCount
    const rotation = primedGroupRotation()
    expect(capturedFrameCallback).not.toBeNull()

    for (const delta of [0.1, 0.2, 0.3, 0.4]) {
      capturedFrameCallback!(undefined, delta)
    }

    expect(rotation.y).toBeCloseTo(BATTLE_MARKER_SPIN_RAD_PER_SEC * (0.1 + 0.2 + 0.3 + 0.4), 12)
    expect(renderCount).toBe(countAfterMount)
  })
})

describe('BattleMarkerToken — hovered changes ONLY emissiveIntensity, never the spin (H4/§6 regression guard)', () => {
  it('the same fixed delta produces the identical rotation advance whether hovered is false or true', () => {
    const deltas: number[] = []
    for (const hovered of [false, true]) {
      unmount()
      container.innerHTML = ''
      mount({ active: true, hovered })
      const rotation = primedGroupRotation()
      capturedFrameCallback!(undefined, 0.42)
      deltas.push(rotation.y)
    }
    expect(deltas[0]).toBeCloseTo(deltas[1], 12)
    expect(deltas[0]).toBeCloseTo(BATTLE_MARKER_SPIN_RAD_PER_SEC * 0.42, 12)
  })

  it('every material\'s emissiveIntensity is 0 at rest and a single, larger, shared value when hovered — never per-box-different', () => {
    mount({ active: true, hovered: false })
    const restIntensities = [...container.querySelectorAll('meshstandardmaterial')].map((el) =>
      Number(el.getAttribute('emissiveintensity')),
    )
    expect(restIntensities).toEqual([0, 0, 0, 0])
    unmount()

    mount({ active: true, hovered: true })
    const hoverIntensities = [...container.querySelectorAll('meshstandardmaterial')].map((el) =>
      Number(el.getAttribute('emissiveintensity')),
    )
    expect(new Set(hoverIntensities).size).toBe(1) // one shared value across all four boxes
    expect(hoverIntensities[0]).toBeGreaterThan(0)
  })

  it('emissive COLOR itself does not change between hover states — only intensity toggles', () => {
    mount({ active: true, hovered: false })
    const restColor = container.querySelector('meshstandardmaterial')!.getAttribute('emissive')
    unmount()

    mount({ active: true, hovered: true })
    const hoverColor = container.querySelector('meshstandardmaterial')!.getAttribute('emissive')

    expect(hoverColor).toBe(restColor)
  })
})

describe('BattleMarkerToken — no transparent/alphaTest anywhere (doc 08 §5.3 hazard)', () => {
  it('no material sets transparent or alphaTest — that combination discards fragments below threshold, making a marker fully invisible, not faint', () => {
    mount({ active: true, hovered: true })
    for (const mat of container.querySelectorAll('meshstandardmaterial')) {
      expect(mat.getAttribute('transparent')).toBeNull()
      expect(mat.getAttribute('alphatest')).toBeNull()
    }
  })
})
