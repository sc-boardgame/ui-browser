/**
 * BattleMarkerToken — MK.4 (`docs/agents/tasks/iteration9/03-battle-marker.md` §5/§6, the MK.4
 * ownership row). The spinning crossed-swords icon rendered over an area with a battle on it.
 *
 * Deliberately dumb: `active`/`hovered` props in, geometry (from `battleMarkerGeometry.ts`, MK.2)
 * + spin out. No store, no hook, no click handling — those live one level up, in the composition
 * component (`BattleAreaMarker.tsx`, MK.5), which decides `active`/`hovered` and owns positioning
 * (this component renders at its own local origin; MK.5 wraps it in a positioned `<group>`, the
 * same division of labor `battleMarkerGeometry.ts`'s own header describes between itself and its
 * consumers) and the click/`stopPropagation` wiring (H-N1 in the plan doc).
 *
 * ── the spin: ref-driven, never `setState` ──────────────────────────────────────────────────────
 * A single `useFrame` writes `groupRef.current.rotation.y` directly every frame — the repo's
 * standing rule ("no `setState` in `useFrame`, and no per-frame React state"), copied from
 * `OrderSlots.tsx:369-405`'s flip animation (ref-owned, unconditional, self-driven motion with no
 * external input to track — the same shape as this marker's spin). The frame callback closes over
 * nothing render-dependent (not even `hovered`), so a hover toggle can never change the rotation
 * math — `BattleMarkerToken.test.tsx` asserts the identical rotation delta under both hover states.
 *
 * ── hover: emissive intensity only, and the §5.3 hazard ────────────────────────────────────────
 * `hovered` changes ONLY `MeshStandardMaterial.emissiveIntensity` (the `OrderSlots.tsx:424-431`
 * "a slight emissive lift marks the top token as clickable" precedent, reused here) — the emissive
 * COLOR stays fixed, only its intensity toggles between `REST_EMISSIVE_INTENSITY` (0) and
 * `HOVER_EMISSIVE_INTENSITY`. This file uses NO `transparent` and NO `alphaTest` anywhere: doc 08
 * §5.3 measured that combination as discarding every fragment once opacity drops below the
 * `alphaTest` threshold — it made a marker fully INVISIBLE, not merely faint, in a previous
 * iteration. Every material here is an ordinary opaque `MeshStandardMaterial`, so that hazard does
 * not apply.
 */
import { useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import {
  BATTLE_MARKER_BLADES,
  BATTLE_MARKER_BLADE_COLOR,
  BATTLE_MARKER_CROSSGUARDS,
  BATTLE_MARKER_CROSSGUARD_COLOR,
  BATTLE_MARKER_SPIN_RAD_PER_SEC,
  type BattleMarkerBox,
} from './battleMarkerGeometry'

/** Emissive intensity at rest — no glow; an ordinary opaque metal token (see file header re: §5.3). */
const REST_EMISSIVE_INTENSITY = 0
/** Emissive intensity while hovered — a lift, and ONLY this changes on hover (see file header). */
const HOVER_EMISSIVE_INTENSITY = 0.75
/** Fixed emissive tint shared by rest and hover — only the INTENSITY above ever toggles, never
 *  this color, so "what changes on hover" has exactly one knob. */
const EMISSIVE_COLOR = '#ffe08a'

export interface BattleMarkerTokenProps {
  /** Whether a battle is actually happening at this marker's area. Renders nothing when `false`
   *  — this component never decides this itself, it only reacts to it (MK.5's `useBattleAreaMarker`
   *  is the decider). */
  active: boolean
  /** Whether the pointer currently sits over this marker. Affects only the material's
   *  `emissiveIntensity` (see file header) — never the spin. MK.5's job to compute. */
  hovered: boolean
}

/** A `readonly [number, number, number]` copied into a plain mutable tuple — the shape
 *  `@react-three/fiber`'s `position`/`args`/`rotation` props expect. `battleMarkerGeometry.ts`'s
 *  `BattleMarkerBox` fields are `readonly` (a shared, never-mutated data table), so every consumer
 *  copies rather than aliases. */
function tuple3(t: readonly [number, number, number]): [number, number, number] {
  return [t[0], t[1], t[2]]
}

/** One blade or crossguard box, rendered straight from `battleMarkerGeometry.ts`'s pure data —
 *  this component performs no geometry math of its own, only maps data to JSX (per this file's
 *  header: "geometry + spin out", nothing computed here). */
function BattleMarkerBoxMesh({
  box,
  color,
  emissiveIntensity,
}: {
  box: BattleMarkerBox
  color: string
  emissiveIntensity: number
}) {
  return (
    <mesh position={tuple3(box.position)} rotation={[0, 0, box.rotationZ]}>
      <boxGeometry args={tuple3(box.args)} />
      <meshStandardMaterial
        color={color}
        emissive={EMISSIVE_COLOR}
        emissiveIntensity={emissiveIntensity}
        roughness={0.4}
        metalness={0.3}
      />
    </mesh>
  )
}

export function BattleMarkerToken({ active, hovered }: BattleMarkerTokenProps) {
  const groupRef = useRef<THREE.Group>(null)

  // Ref-driven spin, never setState — see file header. Registered unconditionally every render
  // (React's rules of hooks; this must run before the `active` early return below). Harmless when
  // `active` is false: nothing is mounted, so `groupRef.current` is null and this callback no-ops.
  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return
    group.rotation.y += BATTLE_MARKER_SPIN_RAD_PER_SEC * delta
  })

  if (!active) return null

  const emissiveIntensity = hovered ? HOVER_EMISSIVE_INTENSITY : REST_EMISSIVE_INTENSITY

  return (
    <group ref={groupRef}>
      {BATTLE_MARKER_BLADES.map((box, i) => (
        <BattleMarkerBoxMesh
          key={`blade-${i}`}
          box={box}
          color={BATTLE_MARKER_BLADE_COLOR}
          emissiveIntensity={emissiveIntensity}
        />
      ))}
      {BATTLE_MARKER_CROSSGUARDS.map((box, i) => (
        <BattleMarkerBoxMesh
          key={`guard-${i}`}
          box={box}
          color={BATTLE_MARKER_CROSSGUARD_COLOR}
          emissiveIntensity={emissiveIntensity}
        />
      ))}
    </group>
  )
}
