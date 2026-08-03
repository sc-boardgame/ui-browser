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
 * ── the assembly tilt: a THIRD single-axis group, breaking the "always contains Y" defect ──────
 * [iteration8, THIRD maintainer pass, post-playtest] A live browser check found the spin reads as
 * "one thin rotating line," never a clean X — `battleMarkerGeometry.ts`'s header has the full
 * derivation (its `CORRECTION` block) and the projection test in `battleMarkerGeometry.test.ts` has
 * the numeric proof. Short version: the two swords' blade directions used to share an identical
 * Y-component (pure ±`SWORD_SPLAY_RAD` about Z), so the plane they span always contained the
 * vertical spin axis — spinning a Y-containing plane about Y is GUARANTEED to present it edge-on to
 * a fixed-elevation camera twice per revolution. The fix wraps both swords (never the halo) in one
 * more `<group rotation={[SWORD_ASSEMBLY_TILT_RAD, 0, 0]}>`, nested between the outer Y-spin group
 * and each sword's own Z-splay group. All three rotations in this tree — the outer spin (Y only),
 * this tilt (X only), and each sword's splay (Z only) — carry exactly ONE nonzero Euler component,
 * so there is never a multi-axis Euler whose composition ORDER could matter, i.e. never the
 * `CardMarker.tsx` H8 trap (a single Euler mixing an in-plane spin with a flattening rotation, which
 * mirrored instead of spinning). The halo is deliberately NOT inside this new group — it stays a
 * direct child of `groupRef` exactly as before, so it keeps its own "flat, Y-symmetric, always
 * face-on" property (`battleMarkerGeometry.ts`'s `BATTLE_MARKER_HALO` doc), unaffected by a tilt that
 * exists only to fix the swords.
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
 * COLOR never changes with hover, only intensities. Every VISIBLE material here (blades, fittings,
 * grip, halo) uses NO `transparent` and NO `alphaTest` — doc 08 §5.3 measured that combination as
 * discarding every fragment once opacity drops below the `alphaTest` threshold, making a marker
 * fully INVISIBLE, not merely faint, in a previous iteration. The "glow" here is achieved purely
 * through elevated `emissive`/`emissiveIntensity` on ordinary OPAQUE materials, which sidesteps
 * that hazard entirely rather than navigating around it.
 *
 * ── the hit proxy: a sibling of the spinning group, not a child of it ──────────────────────────
 * [NEW, iteration8 second pass] The maintainer's follow-up: "Make the general area around the
 * swords clickable to open the combat ui — not just exactly the asset (it's hard to click while
 * rotating)." Before this, the pickable surface was exactly the union of the ten thin sword-part
 * meshes, which also spin — a moving, thin target. `battleMarkerGeometry.ts`'s
 * `BATTLE_MARKER_HIT_PROXY` (its header has the full derivation) is a single large sphere centered
 * on the crossing point, rendered here as an invisible `<mesh>` that is a SIBLING of `<group
 * ref={groupRef}>` — both returned from a top-level `<>...</>` — rather than a child of it. Two
 * reasons, not one: (1) even though a sphere's own SHAPE is rotationally invariant (nesting it in
 * the spin would not have visually moved it), a sibling placement means the `useFrame` callback
 * above — which writes exactly `groupRef.current.rotation.y` and `haloMatRef.current.emissiveIntensity`,
 * nothing else — structurally cannot touch the proxy at all, which is what makes "the proxy does
 * not rotate" a provable, not merely coincidental, property; (2) it keeps this component's render
 * output legible as "two independent things: the animated icon, and a static click target," matching
 * how `BattleAreaMarker.tsx` already treats the marker as one hit-testable subtree under its own
 * `onPointerDown`/`onClick` — a hit anywhere in either child (a sword mesh OR the proxy) bubbles to
 * that ancestor's handlers exactly the same way, so no interaction/click-handling code is added
 * HERE (this component still owns no store, no hook beyond `useFrame`, and no `onClick` of its
 * own — the "dumb renderer" contract is unchanged; the proxy is rendered geometry, not new
 * interaction logic). Material: `meshBasicMaterial` with `transparent`/`opacity: 0` and
 * `depthWrite={false}`, deliberately NO `alphaTest` — the exact recipe
 * `src/hud/combat/CombatSkirmishClickTargets.tsx` already uses and documents (doc 08 §5.3):
 * `Mesh.raycast()` gates only on `object.visible` (left at its default `true`) and `material.side`,
 * never on `opacity`/`transparent`/`alphaTest`, so an `opacity: 0` mesh stays exactly as pickable
 * as an opaque one. Gated by the SAME `if (!active) return null` as everything else in this
 * component, so an inactive area never leaves behind an invisible click target either.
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
    <>
      <group ref={groupRef}>
        {/* The assembly tilt (see battleMarkerGeometry.ts's `SWORD_ASSEMBLY_TILT_RAD` and this
            file's own header, "the assembly tilt") wraps ONLY the two swords, never the halo below —
            the halo stays flat/Y-symmetric (always face-on, per its own doc) precisely because it is
            NOT inside this group. Single-axis Euler `[SWORD_ASSEMBLY_TILT_RAD, 0, 0]`, nested between
            the outer Y-only spin (this group) and each sword's own Z-only splay group — three
            single-axis rotations, never one Euler doing more than one axis' worth of work (the
            CardMarker.tsx H8 mirroring trap this file's header calls out). */}
        <group rotation={[SWORD_ASSEMBLY_TILT_RAD, 0, 0]}>
          {BATTLE_MARKER_SWORDS.map((sword, i) => (
            <SwordMesh key={`sword-${i}`} sword={sword} bladeIntensity={bladeIntensity} fittingIntensity={fittingIntensity} />
          ))}
        </group>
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
