/**
 * BattleMarkerToken — MK.4. The spinning crossed-swords icon rendered over an area with a battle
 * on it.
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
  BATTLE_MARKER_HIT_PROXY,
  BATTLE_MARKER_HALO_COLOR,
  BATTLE_MARKER_HALO_HOVER_BOOST,
  BATTLE_MARKER_HALO_PULSE_AMPLITUDE,
  BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY,
  BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC,
  BATTLE_MARKER_SPIN_RAD_PER_SEC,
  BATTLE_MARKER_SWORDS,
  SWORD_ASSEMBLY_TILT_RAD,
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
      const pulse =
        0.5 + 0.5 * Math.sin(elapsedRef.current * BATTLE_MARKER_HALO_PULSE_SPEED_RAD_PER_SEC)
      const base =
        BATTLE_MARKER_HALO_PULSE_BASE_INTENSITY + (hovered ? BATTLE_MARKER_HALO_HOVER_BOOST : 0)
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
    <>
      <group ref={groupRef}>
        {/*
         * The assembly tilt wraps ONLY the two swords, never the halo below — the halo stays
         * flat/Y-symmetric precisely because it is NOT inside this group.
         */}
        <group rotation={[SWORD_ASSEMBLY_TILT_RAD, 0, 0]}>
          {BATTLE_MARKER_SWORDS.map((sword, i) => (
            <SwordMesh
              key={`sword-${i}`}
              sword={sword}
              bladeIntensity={bladeIntensity}
              fittingIntensity={fittingIntensity}
            />
          ))}
        </group>
        <mesh
          position={tuple(BATTLE_MARKER_HALO.position)}
          rotation={tuple(BATTLE_MARKER_HALO.rotation)}
        >
          <torusGeometry
            args={tuple(BATTLE_MARKER_HALO.args) as [number, number, number, number]}
          />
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
      {/* The hit proxy — a SIBLING of the spinning group above, not a child of it (see file
          header, "the hit proxy: a sibling of the spinning group, not a child of it"). Invisible
          but pickable: `transparent`/`opacity: 0`, no `alphaTest`, `depthWrite={false}` so it
          can't occlude anything — the exact recipe `CombatSkirmishClickTargets.tsx` uses. */}
      <mesh position={tuple(BATTLE_MARKER_HIT_PROXY.position)}>
        <sphereGeometry args={tuple(BATTLE_MARKER_HIT_PROXY.args) as [number, number, number]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  )
}
