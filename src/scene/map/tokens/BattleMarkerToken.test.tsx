// @vitest-environment jsdom
/**
 * BattleMarkerToken.test.tsx — milestone MK.4's acceptance line (`docs/agents/tasks/iteration9/
 * 03-battle-marker.md`, the MK.4 row of the acceptance table), extended for the iteration8
 * redesign (orientation fix + richer primitives + glow — see `battleMarkerGeometry.ts`'s header
 * and `BattleMarkerToken.tsx`'s header for the full rationale).
 *
 * `@react-three/fiber` is mocked the `CombatDragGhost.test.tsx`/`CombatCameraRig.test.tsx` way:
 * `useFrame` CAPTURES the callback so the test can invoke it on demand, rather than the repo's
 * usual no-op `useFrame: () => {}` mock (which can't prove anything about what the callback DOES).
 * The component registers exactly ONE `useFrame` call (both the spin and the halo pulse are
 * mutated from that single callback — see that file's header for why a second call would break
 * this exact mock, which only ever captures the LAST-registered callback).
 *
 * This suite renders `<BattleMarkerToken>` directly with plain `react-dom` (no `@react-three/
 * fiber` reconciler, no WebGL, no `@testing-library` — the repo's standing test idiom). Under that
 * setup, `<group ref={groupRef}>`/`<meshStandardMaterial ref={haloMatRef}>` attach React's ref to
 * a plain DOM element (there is no real `THREE.Group`/`THREE.MeshStandardMaterial` in this
 * environment — only real R3F, which isn't running here, creates one). That DOM element IS,
 * byte-for-byte, `groupRef.current`/`haloMatRef.current` inside the component: same object, same
 * identity. So to prove the `useFrame` callback mutates those refs' properties DIRECTLY (never via
 * React state), each test primes a plain value onto that exact DOM node's own property before
 * invoking the captured callback, then reads it back after. This is the closest faithful proxy
 * available in this test environment for "the real THREE object's property advanced by direct
 * mutation": the object primed and the object mutated are the identical reference, so nothing
 * about the assertion is re-implementing the production math.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const __dirname = dirname(fileURLToPath(import.meta.url))

type FrameCallback = (state: unknown, delta: number) => void
let capturedFrameCallback: FrameCallback | null = null

vi.mock('@react-three/fiber', () => ({
  useFrame: (cb: FrameCallback) => {
    capturedFrameCallback = cb
  },
}))

import { BattleMarkerToken } from './BattleMarkerToken'
import {
  BATTLE_MARKER_BLADE_HOVER_EMISSIVE_INTENSITY,
  BATTLE_MARKER_BLADE_REST_EMISSIVE_INTENSITY,
  BATTLE_MARKER_FITTING_HOVER_EMISSIVE_INTENSITY,
  BATTLE_MARKER_FITTING_REST_EMISSIVE_INTENSITY,
  BATTLE_MARKER_HALO_HOVER_BOOST,
  BATTLE_MARKER_HALO_PULSE_AMPLITUDE,
  BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY,
  BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC,
  BATTLE_MARKER_HIT_PROXY_RADIUS,
  BATTLE_MARKER_SPIN_RAD_PER_SEC,
  SWORD_ASSEMBLY_TILT_RAD,
  SWORD_LENGTH,
} from './battleMarkerGeometry'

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

/** Attaches a fresh `{ y: 0 }` onto the rendered OUTER group's own DOM node (the exact object
 *  `groupRef.current` refers to inside the component — see this file's header). `querySelector`
 *  returns the FIRST matching element in document order, which is the outermost `<group>` (the one
 *  carrying `ref={groupRef}`) since it is an ancestor of every other `<group>`/`<mesh>` the icon
 *  renders. */
function primedGroupRotation(): { y: number } {
  const groupEl = container.querySelector('group')!
  const rotation = { y: 0 }
  Object.assign(groupEl, { rotation })
  return rotation
}

/** The halo's `<meshStandardMaterial ref={haloMatRef}>` DOM node — the LAST `meshstandardmaterial`
 *  in document order, since the halo mesh is rendered after both swords' five parts each. */
function haloMaterialEl(): Element {
  const materials = container.querySelectorAll('meshstandardmaterial')
  return materials[materials.length - 1]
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

describe('BattleMarkerToken — active: true renders two crossed swords + a halo, built from several primitive kinds', () => {
  it('renders the outer spinning group, the assembly-tilt group, two per-sword groups, and one mesh per part (5 per sword + 1 halo + 1 hit proxy = 12)', () => {
    mount({ active: true, hovered: false })
    // 1 outer (ref'd, spinning) group + 1 assembly-tilt group (SWORD_ASSEMBLY_TILT_RAD, wraps only
    // the swords — see file header, "the assembly tilt") + 2 per-sword pose groups. The hit proxy is
    // a SIBLING of the spinning group (a bare <mesh>, no group of its own), so this count is
    // unchanged by it; the halo is also a direct child of the spinning group, not the tilt group.
    expect(container.querySelectorAll('group').length).toBe(4)
    // 2 swords * (blade + tip + guard + grip + pommel) + 1 halo + 1 hit proxy.
    expect(container.querySelectorAll('mesh').length).toBe(12)
    // The hit proxy uses meshBasicMaterial, not meshStandardMaterial — this count stays 11.
    expect(container.querySelectorAll('meshstandardmaterial').length).toBe(11)
  })

  it('uses several distinct primitive geometries, not just boxes — the "more effort" the maintainer asked for', () => {
    mount({ active: true, hovered: false })
    expect(container.querySelectorAll('cylindergeometry').length).toBe(4) // 2 blade shafts + 2 grips
    expect(container.querySelectorAll('conegeometry').length).toBe(2) // 2 tips
    expect(container.querySelectorAll('boxgeometry').length).toBe(2) // 2 guards
    expect(container.querySelectorAll('spheregeometry').length).toBe(3) // 2 pommels + 1 hit proxy
    expect(container.querySelectorAll('torusgeometry').length).toBe(1) // 1 halo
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

describe('BattleMarkerToken — the assembly tilt: wraps only the swords, never the halo (the fix for "reads as one line")', () => {
  it('SWORD_ASSEMBLY_TILT_RAD is a sane positive angle, clearly less than a quarter turn', () => {
    expect(SWORD_ASSEMBLY_TILT_RAD).toBeGreaterThan(0)
    expect(SWORD_ASSEMBLY_TILT_RAD).toBeLessThan(Math.PI / 2)
  })

  it('the second <group> in document order (the tilt wrapper) contains both per-sword groups but NOT the halo mesh', () => {
    mount({ active: true, hovered: false })
    const groups = container.querySelectorAll('group')
    const tiltGroup = groups[1]! // [0]=outer spinning group, [1]=assembly-tilt group
    const swordGroups = [groups[2]!, groups[3]!]
    for (const swordGroup of swordGroups) {
      expect(tiltGroup.contains(swordGroup)).toBe(true)
    }
    const haloMesh = container.querySelector('torusgeometry')!.closest('mesh')!
    expect(tiltGroup.contains(haloMesh)).toBe(false)
    // The halo is still inside the OUTER spinning group (still spins with the marker as a whole),
    // just not inside the new tilt wrapper specifically.
    expect(groups[0]!.contains(haloMesh)).toBe(true)
  })

  it('the tilt wrapper is rendered as a single-axis Euler, [SWORD_ASSEMBLY_TILT_RAD, 0, 0] — read from SOURCE (see the meshBasicMaterial recipe test below for why: this DOM harness cannot faithfully observe array-valued props), never mixed with the outer spin (Y) or the per-sword splay (Z) into one multi-axis Euler (the CardMarker.tsx H8 trap this component\'s own header calls out)', () => {
    const source = readFileSync(resolve(__dirname, 'BattleMarkerToken.tsx'), 'utf8')
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    expect(code).toMatch(/<group rotation=\{\[SWORD_ASSEMBLY_TILT_RAD,\s*0,\s*0\]\}>/)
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

  it('blade materials sit at the rest intensity when not hovered, and lift (never drop) when hovered — color never changes', () => {
    mount({ active: true, hovered: false })
    const bladeMat = container.querySelector('meshstandardmaterial')! // first material = sword 0's blade
    expect(Number(bladeMat.getAttribute('emissiveintensity'))).toBeCloseTo(
      BATTLE_MARKER_BLADE_REST_EMISSIVE_INTENSITY,
      10,
    )
    const restColor = bladeMat.getAttribute('emissive')
    unmount()

    mount({ active: true, hovered: true })
    const hoveredBladeMat = container.querySelector('meshstandardmaterial')!
    expect(Number(hoveredBladeMat.getAttribute('emissiveintensity'))).toBeCloseTo(
      BATTLE_MARKER_BLADE_HOVER_EMISSIVE_INTENSITY,
      10,
    )
    expect(BATTLE_MARKER_BLADE_HOVER_EMISSIVE_INTENSITY).toBeGreaterThan(BATTLE_MARKER_BLADE_REST_EMISSIVE_INTENSITY)
    expect(hoveredBladeMat.getAttribute('emissive')).toBe(restColor)
  })

  it('fitting (guard/pommel) materials also lift on hover, by their own smaller amount', () => {
    mount({ active: true, hovered: false })
    const guardMat = container.querySelectorAll('meshstandardmaterial')[2] // sword 0: blade, tip, guard, ...
    expect(Number(guardMat.getAttribute('emissiveintensity'))).toBeCloseTo(
      BATTLE_MARKER_FITTING_REST_EMISSIVE_INTENSITY,
      10,
    )
    unmount()

    mount({ active: true, hovered: true })
    const hoveredGuardMat = container.querySelectorAll('meshstandardmaterial')[2]
    expect(Number(hoveredGuardMat.getAttribute('emissiveintensity'))).toBeCloseTo(
      BATTLE_MARKER_FITTING_HOVER_EMISSIVE_INTENSITY,
      10,
    )
  })

  it('the grip never glows, at rest or hovered', () => {
    for (const hovered of [false, true]) {
      mount({ active: true, hovered })
      const gripMat = container.querySelectorAll('meshstandardmaterial')[3] // sword 0: blade, tip, guard, grip
      expect(Number(gripMat.getAttribute('emissiveintensity'))).toBe(0)
      unmount()
    }
  })
})

describe('BattleMarkerToken — the halo pulses, ref-driven from the SAME useFrame call as the spin', () => {
  it('advances haloMatRef.current.emissiveIntensity to the exact sine-pulse formula for a given elapsed time, without any act()', () => {
    mount({ active: true, hovered: false })
    primedGroupRotation() // groupRef.current.rotation must exist too — the same callback touches both refs
    const haloMat = haloMaterialEl()
    Object.assign(haloMat, { emissiveIntensity: 0 })
    expect(capturedFrameCallback).not.toBeNull()

    const delta = 0.5
    capturedFrameCallback!(undefined, delta)

    const expectedPulse = 0.5 + 0.5 * Math.sin(delta * BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC)
    const expected = BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY + BATTLE_MARKER_HALO_PULSE_AMPLITUDE * expectedPulse
    expect((haloMat as unknown as { emissiveIntensity: number }).emissiveIntensity).toBeCloseTo(expected, 10)
  })

  it('accumulates elapsed time across repeated invocations (never reads the useFrame state arg, which is undefined here)', () => {
    mount({ active: true, hovered: false })
    primedGroupRotation()
    const haloMat = haloMaterialEl()
    Object.assign(haloMat, { emissiveIntensity: 0 })

    const deltas = [0.2, 0.3, 0.1]
    for (const delta of deltas) {
      capturedFrameCallback!(undefined, delta)
    }
    const elapsed = deltas.reduce((a, b) => a + b, 0)

    const expectedPulse = 0.5 + 0.5 * Math.sin(elapsed * BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC)
    const expected = BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY + BATTLE_MARKER_HALO_PULSE_AMPLITUDE * expectedPulse
    expect((haloMat as unknown as { emissiveIntensity: number }).emissiveIntensity).toBeCloseTo(expected, 10)
  })

  it('hovered adds a boost to the pulse floor, without changing the spin (read inside useFrame, never a setState call)', () => {
    mount({ active: true, hovered: true })
    primedGroupRotation()
    const haloMat = haloMaterialEl()
    Object.assign(haloMat, { emissiveIntensity: 0 })

    const delta = 0.5
    capturedFrameCallback!(undefined, delta)

    const expectedPulse = 0.5 + 0.5 * Math.sin(delta * BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC)
    const expected =
      BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY +
      BATTLE_MARKER_HALO_HOVER_BOOST +
      BATTLE_MARKER_HALO_PULSE_AMPLITUDE * expectedPulse
    expect((haloMat as unknown as { emissiveIntensity: number }).emissiveIntensity).toBeCloseTo(expected, 10)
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

describe('BattleMarkerToken — the hit proxy: a forgiving, non-rotating, invisible-but-pickable sphere (iteration8 second maintainer pass)', () => {
  // `meshbasicmaterial` is unique to the proxy (every visible part — blades/fittings/grip/halo —
  // uses `meshStandardMaterial`), so it is the reliable way to locate the proxy's own <mesh> even
  // though `spheregeometry` alone is ambiguous (the two pommels are spheres too).
  function proxyMeshEl(): Element {
    return container.querySelector('meshbasicmaterial')!.closest('mesh')!
  }

  it('renders nothing (no meshBasicMaterial) when inactive — an invisible click target over an inactive area would be a real bug', () => {
    mount({ active: false, hovered: false })
    expect(container.querySelectorAll('meshbasicmaterial').length).toBe(0)
  })

  it('renders exactly one meshBasicMaterial (the proxy) when active, containing exactly one sphere', () => {
    mount({ active: true, hovered: false })
    expect(container.querySelectorAll('meshbasicmaterial').length).toBe(1)
    expect(proxyMeshEl().querySelectorAll('spheregeometry').length).toBe(1)
  })

  it('the material recipe, read from the OPACITY attribute (the one part of the recipe this DOM harness can observe — see below) — opacity 0, not merely absent', () => {
    mount({ active: true, hovered: false })
    const mat = container.querySelector('meshbasicmaterial')!
    expect(Number(mat.getAttribute('opacity'))).toBe(0)
  })

  it('the material recipe\'s boolean props (transparent, no alphaTest, depthWrite false) — read from SOURCE, not the DOM: react-dom silently drops unrecognized boolean attributes on custom elements regardless of true/false (verified directly — `transparent`/`depthWrite={false}` never reach `getAttribute` here, only `opacity={0}`, a number, does), so this is the only fully faithful way to assert the §5.3-safe recipe `CombatSkirmishClickTargets.tsx` already uses', () => {
    const source = readFileSync(resolve(__dirname, 'BattleMarkerToken.tsx'), 'utf8')
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    const materialMatch = code.match(/<meshBasicMaterial\b[^>]*\/>/)
    expect(materialMatch).not.toBeNull()
    const materialTag = materialMatch![0]
    expect(materialTag).toMatch(/\btransparent\b/)
    expect(materialTag).toMatch(/opacity=\{0\}/)
    expect(materialTag).toMatch(/depthWrite=\{false\}/)
    expect(materialTag).not.toMatch(/alphaTest/)
    // Whole-file guard: no alphaTest anywhere, on any material (doc 08 §5.3 hazard).
    expect(code).not.toMatch(/alphaTest/)
  })

  it('the sphere radius is exactly BATTLE_MARKER_HIT_PROXY_RADIUS, meaningfully larger than SWORD_LENGTH itself', () => {
    mount({ active: true, hovered: false })
    const sphere = proxyMeshEl().querySelector('spheregeometry')!
    const [radius] = sphere.getAttribute('args')!.split(',').map(Number)
    expect(radius).toBeCloseTo(BATTLE_MARKER_HIT_PROXY_RADIUS, 10)
    // Relationship against SWORD_LENGTH, not a literal — a "forgiving" area exceeds even half the
    // sword's own full pommel-to-tip length.
    expect(radius).toBeGreaterThan(SWORD_LENGTH * 0.5)
  })

  it('sits OUTSIDE the spinning group — is a sibling, not a descendant of <group ref={groupRef}>', () => {
    mount({ active: true, hovered: false })
    const spinningGroup = container.querySelector('group')!
    expect(spinningGroup.contains(proxyMeshEl())).toBe(false)
  })

  it('its own transform is unaffected by the useFrame callback that spins the swords — only groupRef/haloMatRef are ever written', () => {
    mount({ active: true, hovered: false })
    const groupRotation = primedGroupRotation()
    const proxyRotation = { y: 0 }
    Object.assign(proxyMeshEl(), { rotation: proxyRotation })
    expect(capturedFrameCallback).not.toBeNull()

    capturedFrameCallback!(undefined, 0.5)

    expect(groupRotation.y).toBeCloseTo(BATTLE_MARKER_SPIN_RAD_PER_SEC * 0.5, 12)
    expect(proxyRotation.y).toBe(0) // never touched by the callback
  })
})
