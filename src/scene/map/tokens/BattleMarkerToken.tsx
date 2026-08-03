/**
 * BattleMarkerToken — MK.4 (`docs/agents/tasks/iteration9/03-battle-marker.md` §5/§6, the MK.4
 * ownership row; icon REDESIGNED in iteration8 per direct maintainer feedback — see the
 * `CORRECTION` block that doc now carries, and `battleMarkerGeometry.ts`'s header for the full
 * orientation derivation). The spinning crossed-swords icon rendered over an area with a battle
 * on it.
 *
 * Deliberately dumb: `active`/`hovered` props in, geometry (from `battleMarkerGeometry.ts`, MK.2)
 * + spin/pulse out. No store, no hook, no click handling — those live one level up, in the
 * composition component (`BattleAreaMarker.tsx`, MK.5), which decides `active`/`hovered` and owns
 * positioning (this component renders at its own local origin; MK.5 wraps it in a positioned
 * `<group>`) and the click/`stopPropagation` wiring (H-N1 in the plan doc). This component
 * performs NO geometry math of its own — every part's `args`/`position`/`rotationZ` is read
 * straight off `battleMarkerGeometry.ts`'s data; the only math here is per-frame ANIMATION
 * (rotation increment, pulse phase), which is a `useFrame`/component concern by the same
 * convention the old design already used for the spin.
 *
 * ── the spin: ref-driven, never `setState` ──────────────────────────────────────────────────────
 * A single `useFrame` writes `groupRef.current.rotation.y` directly every frame — the repo's
 * standing rule ("no `setState` in `useFrame`, and no per-frame React state"), copied from
 * `OrderSlots.tsx:369-405`'s flip animation (ref-owned, unconditional, self-driven motion with no
 * external input to track — the same shape as this marker's spin). The frame callback closes over
 * nothing render-dependent for the ROTATION specifically (not even `hovered`), so a hover toggle
 * can never change the rotation math — `BattleMarkerToken.test.tsx` asserts the identical rotation
 * delta under both hover states.
 *
 * ── the halo pulse: SAME `useFrame` call, a second ref, still never `setState` ─────────────────
 * [NEW] The maintainer asked for "a bit more effort... maybe add some blue glowing." Beyond a
 * fixed emissive lift on the blades/fittings (ordinary React-prop-driven, exactly like the old
 * hover lift — see below), the halo ring gets a genuine ANIMATED pulse: `elapsedRef` accumulates
 * `delta` every frame (never reads the first `useFrame` arg — that argument is `undefined` in this
 * repo's own test harness, matching the existing rotation code's `(_, delta) =>` shape) and writes
 * `haloMatRef.current.emissiveIntensity` directly from a sine wave of that elapsed time — the same
 * "mutate the ref directly inside `useFrame`, never call a setter" discipline the rotation already
 * follows, reusing the SAME `useFrame` registration rather than a second one (a second `useFrame`
 * call would still be spec-compliant in real R3F, but this repo's own test technique — mocking
 * `useFrame` to capture ONE callback, see this file's test — only ever captures the LAST
 * registered callback, so a second call would silently break the rotation tests; one call doing
 * two independent ref-mutations is both simpler and the only shape this test harness can observe).
 *
 * ── hover: emissive intensity only, and the §5.3 hazard ────────────────────────────────────────
 * `hovered` changes ONLY `MeshStandardMaterial.emissiveIntensity` — on the blades and fittings via
 * an ordinary React prop (computed once per render, exactly the `OrderSlots.tsx:424-431` "a slight
 * emissive lift marks the top token as clickable" precedent), and on the halo via an ADDITIVE
 * boost inside the same per-frame pulse write (still a ref mutation, not React state — reading the
 * `hovered` prop inside `useFrame` is fine and does not violate the "no per-frame state" rule; the
 * rule is about never calling a setter there, not about never reading a prop there). The emissive
 * COLOR never changes with hover, only intensities. This file uses NO `transparent` and NO
 * `alphaTest` anywhere — doc 08 §5.3 measured that combination as discarding every fragment once
 * opacity drops below the `alphaTest` threshold, making a marker fully INVISIBLE, not merely
 * faint, in a previous iteration. The "glow" here is achieved purely through elevated `emissive`/
 * `emissiveIntensity` on ordinary OPAQUE materials, which sidesteps that hazard entirely rather
 * than navigating around it.
 */
import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import {
  BATTLE_MARKER_BLADE_COLOR,
  BATTLE_MARKER_BLADE_EMISSIVE_COLOR,
  BATTLE_MARKER_BLADE_HOVER_EMISSIVE_INTENSITY,
  BATTLE_MARKER_BLADE_REST_EMISSIVE_INTENSITY,
  BATTLE_MARKER_FITTING_COLOR,
  BATTLE_MARKER_FITTING_HOVER_EMISSIVE_INTENSITY,
  BATTLE_MARKER_FITTING_REST_EMISSIVE_INTENSITY,
  BATTLE_MARKER_GRIP_COLOR,
  BATTLE_MARKER_HALO,
  BATTLE_MARKER_HALO_COLOR,
  BATTLE_MARKER_HALO_HOVER_BOOST,
  BATTLE_MARKER_HALO_PULSE_AMPLITUDE,
  BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY,
  BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC,
  BATTLE_MARKER_SPIN_RAD_PER_SEC,
  BATTLE_MARKER_SWORDS,
  type BattleMarkerSword,
} from './battleMarkerGeometry'

export interface BattleMarkerTokenProps {
  /** Whether a battle is actually happening at this marker's area. Renders nothing when `false`
   *  — this component never decides this itself, it only reacts to it (MK.5's `useBattleAreaMarker`
   *  is the decider). */
  active: boolean
  /** Whether the pointer currently sits over this marker. Affects only material `emissiveIntensity`
   *  (see file header) — never the spin. MK.5's job to compute. */
  hovered: boolean
}

/** Same length/shape as `T`, but mutable — the array R3F's typed `position`/`args`/`rotation`
 *  props expect (they reject a bare `number[]`, which loses the fixed arity `T` encodes). */
type Mutable<T extends readonly unknown[]> = { -readonly [K in keyof T]: T[K] }

/** A `readonly [number, ...]` copied into a plain mutable tuple of the SAME length — the shape
 *  `@react-three/fiber`'s `position`/`args`/`rotation` props expect. `battleMarkerGeometry.ts`'s
 *  part interfaces are all `readonly` (a shared, never-mutated data table), so every consumer
 *  copies rather than aliases. */
function tuple<T extends readonly number[]>(t: T): Mutable<T> {
  return [...t] as Mutable<T>
}

/** One sword: a `<group>` carrying the sword's static splay pose (`rotationZ`) around its five
 *  parts, each rendered straight from data with no math of its own. */
function SwordMesh({
  sword,
  bladeIntensity,
  fittingIntensity,
}: {
  sword: BattleMarkerSword
  bladeIntensity: number
  fittingIntensity: number
}) {
  return (
    <group rotation={[0, 0, sword.rotationZ]}>
      <mesh position={tuple(sword.blade.position)}>
        <cylinderGeometry args={tuple(sword.blade.args) as [number, number, number, number]} />
        <meshStandardMaterial
          color={BATTLE_MARKER_BLADE_COLOR}
          emissive={BATTLE_MARKER_BLADE_EMISSIVE_COLOR}
          emissiveIntensity={bladeIntensity}
          roughness={0.25}
          metalness={0.75}
        />
      </mesh>
      <mesh position={tuple(sword.tip.position)}>
        <coneGeometry args={tuple(sword.tip.args) as [number, number, number]} />
        <meshStandardMaterial
          color={BATTLE_MARKER_BLADE_COLOR}
          emissive={BATTLE_MARKER_BLADE_EMISSIVE_COLOR}
          emissiveIntensity={bladeIntensity}
          roughness={0.25}
          metalness={0.75}
        />
      </mesh>
      <mesh position={tuple(sword.guard.position)}>
        <boxGeometry args={tuple(sword.guard.args) as [number, number, number]} />
        <meshStandardMaterial
          color={BATTLE_MARKER_FITTING_COLOR}
          emissive={BATTLE_MARKER_FITTING_COLOR}
          emissiveIntensity={fittingIntensity}
          roughness={0.4}
          metalness={0.6}
        />
      </mesh>
      <mesh position={tuple(sword.grip.position)}>
        <cylinderGeometry args={tuple(sword.grip.args) as [number, number, number, number]} />
        <meshStandardMaterial
          color={BATTLE_MARKER_GRIP_COLOR}
          emissive="#000000"
          emissiveIntensity={0}
          roughness={0.85}
          metalness={0.05}
        />
      </mesh>
      <mesh position={tuple(sword.pommel.position)}>
        <sphereGeometry args={tuple(sword.pommel.args) as [number, number, number]} />
        <meshStandardMaterial
          color={BATTLE_MARKER_FITTING_COLOR}
          emissive={BATTLE_MARKER_FITTING_COLOR}
          emissiveIntensity={fittingIntensity}
          roughness={0.4}
          metalness={0.6}
        />
      </mesh>
    </group>
  )
}

export function BattleMarkerToken({ active, hovered }: BattleMarkerTokenProps) {
  const groupRef = useRef<THREE.Group>(null)
  const haloMatRef = useRef<THREE.MeshStandardMaterial>(null)
  /** Accumulated time (seconds), advanced only from `delta` — never from the `useFrame` state arg
   *  (which is `undefined` in this repo's test harness; see file header). Drives the halo pulse. */
  const elapsedRef = useRef(0)

  // Ref-driven spin + pulse, never setState — see file header. Registered unconditionally every
  // render (React's rules of hooks; this must run before the `active` early return below).
  // Harmless when `active` is false: nothing is mounted, so both refs are null and this no-ops.
  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return
    group.rotation.y += BATTLE_MARKER_SPIN_RAD_PER_SEC * delta

    elapsedRef.current += delta
    const haloMat = haloMatRef.current
    if (haloMat) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsedRef.current * BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC)
      const base = BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY + (hovered ? BATTLE_MARKER_HALO_HOVER_BOOST : 0)
      haloMat.emissiveIntensity = base + BATTLE_MARKER_HALO_PULSE_AMPLITUDE * pulse
    }
  })

  if (!active) return null

  const bladeIntensity = hovered
    ? BATTLE_MARKER_BLADE_HOVER_EMISSIVE_INTENSITY
    : BATTLE_MARKER_BLADE_REST_EMISSIVE_INTENSITY
  const fittingIntensity = hovered
    ? BATTLE_MARKER_FITTING_HOVER_EMISSIVE_INTENSITY
    : BATTLE_MARKER_FITTING_REST_EMISSIVE_INTENSITY

  return (
    <group ref={groupRef}>
      {BATTLE_MARKER_SWORDS.map((sword, i) => (
        <SwordMesh key={`sword-${i}`} sword={sword} bladeIntensity={bladeIntensity} fittingIntensity={fittingIntensity} />
      ))}
      <mesh position={tuple(BATTLE_MARKER_HALO.position)} rotation={tuple(BATTLE_MARKER_HALO.rotation)}>
        <torusGeometry args={tuple(BATTLE_MARKER_HALO.args) as [number, number, number, number]} />
        <meshStandardMaterial
          ref={haloMatRef}
          color={BATTLE_MARKER_HALO_COLOR}
          emissive={BATTLE_MARKER_HALO_COLOR}
          emissiveIntensity={BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY}
          roughness={0.3}
          metalness={0.2}
        />
      </mesh>
    </group>
  )
}
