/**
 * CombatDragGhost — the in-flight dragged unit, as a real 3D model in the scene (doc 04 §2, §4).
 *
 * Milestone **D.3**. Owns this file and `CombatSlotHighlights.tsx`.
 *
 * **This is the ghost. There is no floating DOM chip.** The repo's convention for a drag heading
 * into a 3D scene is that the real model in the scene IS the ghost — `buildDragApi.ts`'s
 * `target: 'toMap'` branch states it, and Iteration 7's `SetupCarriedPiece.tsx` deleted a
 * hand-copied DOM chip for exactly this reason. Because `CombatUnitSlots` (B.5) already hides the
 * dragged unit from its normal slot for the duration of the drag, THIS component is the unit's
 * only on-screen representation while a drag runs — if it fails to render, the unit vanishes
 * outright. `if (!dragging || !payload) return null` is therefore the only early-out; every other
 * path renders the model.
 *
 * ## The per-frame hit test is THIS file's job (D.1's header, verbatim)
 *
 * `CombatDragProvider` (D.1) writes ONLY `combatPointer`'s module ref on `pointermove` — it
 * deliberately does not hit-test, because doing so would need `combatGroundPoint`'s
 * `aspect`/`panX`/`distance`, which this component already computes every frame to move the model.
 * So `useFrame` below does three things every tick: (1) normalize the pointer against the live
 * canvas rect, (2) feed it through `combatGroundPoint` to move the model, (3) run `nearestSlot`
 * against this drag's own `candidateSlotsFor` result and call `setHoveredSlotId` — the SAME no-op-
 * when-unchanged setter `CombatSlotHighlights` (D.3's sibling file) reads to draw the hover ring.
 * Nothing here re-implements `pointerup`'s resolution (`CombatDragContext.tsx` does that
 * independently, on purpose — see its own header); this is rendering plus the live highlight only.
 *
 * ## No `setState` in `useFrame` (hookup guide §1.8, the repo's standing rule)
 *
 * The model's position is written straight onto a real `THREE.Group` (`ghostGroup`, held in a
 * `useRef` and constructed once via `useRef(new Group())`-style lazy init — see below), never
 * through React state. `setHoveredSlotId` IS called every frame, but `combatDragStore.ts`'s own
 * setter is a no-op when the id hasn't changed (compares via `get()` before calling `set()`), which
 * is the documented exception: it becomes a real `set()` only on the rare frame the hovered slot
 * actually changes, exactly as `CombatCameraRig.test.tsx` proves for its own imperative writes.
 *
 * ## Why a `<primitive object={ghostGroup}>`, not a `ref` on a rendered `<group>`
 *
 * `DragLayer.tsx`/`SetupCarriedPiece.tsx` both move a group via `ref={someRef}` on a JSX `<group>`
 * — fine under a real `<Canvas>`, but that ref only resolves to a genuine `THREE.Object3D` once
 * R3F's own reconciler has mounted it; this repo's combat tests mount through plain `react-dom`
 * (C.2's note on `CombatCardSlots.tsx`, and D.1's own header), under which an unrecognized lowercase
 * JSX tag becomes a plain DOM custom element with no `.position.set()`. `ghostGroup` here is
 * constructed directly (`new Group()`), independent of whichever renderer mounts it, so
 * `ghostGroup.position.set(...)` is always a real THREE call, in production AND in a
 * `react-dom`-only test — `<primitive object={ghostGroup}>` then hands that same object to R3F to
 * parent normally under a real `<Canvas>`.
 *
 * ## Materials — doc 08 §5.3's check
 *
 * This component sets NO material of its own: it renders the ordinary `<UnitModel>` (H4 reuse) with
 * no `opacity` prop, i.e. **fully opaque** (`UnitModel`'s own default). That is deliberate, not an
 * oversight of the low-opacity warning below — `CombatDragGhost` is the unit's REAL representation
 * mid-drag (doc 04 §2's "the real model in the scene is the ghost"), not a preview, so it reads
 * exactly as solid as the unit did before it was picked up (mirroring `SetupCarriedPiece.tsx`'s
 * `CarriedUnit`, which is likewise rendered at full opacity — only its carried PLANET is
 * translucent, and only because the candidate ghosts under it need to stay legible). The **preview**
 * doc 08 §5.3 calls "the hover ghost" — translucent, at the SLOT position rather than the pointer —
 * is `CombatSlotHighlights.tsx`'s job; see that file's header for the actual low-opacity material
 * and why it stays clear of the `transparent` + `alphaTest` trap.
 */
import { useMemo, useRef } from 'react'
import { Group } from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { UnitModel } from '../../scene/map/tokens/UnitModel'
import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { useCombatStore } from '../../state/combatStore'
import { supportersBySide } from '../../state/combatModel'
import { useCombatDragStore } from './combatDragStore'
import { getCombatPointer } from './combatDragPointer'
import { getCombatPanX } from './combatPan'
import {
  combatGroundPoint,
  combatSlots,
  COMBAT_SNAP_RADIUS,
  COMBAT_UNIT_SCALE,
  nearestSlot,
} from './combatSceneLayout'
import { candidateSlotsFor } from './combatDrop'
import type { CombatLayoutInput, CombatSide, CombatSlot, CombatState } from './combatTypes'

export interface CombatDragGhostProps {
  /** `combatCameraDistance(rowCount)` — the inverse projection's second camera parameter. */
  distance: number
}

const LAYOUT_SIDES: readonly CombatSide[] = ['viewer', 'opponent']
const NO_CANDIDATES: CombatSlot[] = []

/** Defensive fallback for `unitModelFor`'s required `race` parameter, exercised only if the
 *  dragged unit's id has gone dangling mid-drag — the store never deletes a `units` entry over a
 *  reassignment, so this should be unreachable in practice, but `unitModelFor` needs SOME race and
 *  a guessed literal beats a thrown error (doc 03 §3.4's TOTAL philosophy, applied to store data). */
const FALLBACK_RACE = 'terran'

/**
 * The SAME `CombatLayoutInput` derivation `CombatViewport.tsx`'s own `useMemo` and
 * `CombatDragContext.tsx`'s `currentLayoutInput` each compute independently — `<CombatScene>`
 * passes this component only `distance` (not the table), so it is re-derived here too, this time
 * from a React subscription rather than `getState()` (this file runs INSIDE the tree, unlike the
 * window-listener controller).
 */
function layoutInputFrom(state: CombatState): CombatLayoutInput {
  const rowCount = state.skirmishes.length
  const supportCounts: Record<CombatSide, number[]> = { viewer: [], opponent: [] }
  for (let row = 0; row < rowCount; row++) {
    const bySide = supportersBySide(state, row)
    for (const side of LAYOUT_SIDES) supportCounts[side].push(bySide[side].length)
  }
  return { rowCount, supportCounts }
}

export function CombatDragGhost({ distance }: CombatDragGhostProps) {
  const dragging = useCombatDragStore((s) => s.dragging)
  const payload = useCombatDragStore((s) => s.payload)
  const setHoveredSlotId = useCombatDragStore((s) => s.setHoveredSlotId)
  // Whole-store subscription, exactly like `CombatUnitSlots`/`CombatViewport`: this component must
  // react to any battle change (a row's supporter count moving `candidateSlotsFor`'s targets) and
  // there is no narrower snapshot to select that wouldn't just be this same allocation one level up
  // (H3 is about a SELECTOR allocating per `getSnapshot`, not about reading the whole store).
  const combat = useCombatStore()
  const size = useThree((s) => s.size)
  const gl = useThree((s) => s.gl)

  // Constructed once, independent of whichever renderer mounts it — see this file's header for why
  // this replaces the usual `ref` on a rendered `<group>`.
  const groupRef = useRef<Group | null>(null)
  if (groupRef.current === null) groupRef.current = new Group()
  const ghostGroup = groupRef.current

  const table = useMemo(() => combatSlots(layoutInputFrom(combat)), [combat])
  const candidates = useMemo(
    () => (payload ? candidateSlotsFor(payload, table) : NO_CANDIDATES),
    [payload, table],
  )

  useFrame(() => {
    if (!payload) return
    const rect = gl.domElement.getBoundingClientRect()
    const pointer = getCombatPointer()
    const x = (pointer.clientX - rect.left) / Math.max(1, rect.width)
    const y = (pointer.clientY - rect.top) / Math.max(1, rect.height)
    const aspect = size.width / Math.max(1, size.height)
    const ground = combatGroundPoint(x, y, aspect, getCombatPanX(), distance)
    ghostGroup.position.set(ground[0], 0, ground[2])

    // The per-frame hit test — this file's job, not the controller's (see this file's header).
    // `setHoveredSlotId` is a no-op when unchanged (`combatDragStore.ts`), so calling it every frame
    // is safe and never becomes a per-frame `setState`.
    const hit = nearestSlot({ x: ground[0], z: ground[2] }, candidates, COMBAT_SNAP_RADIUS)
    setHoveredSlotId(hit ? hit.id : null)
  })

  if (!dragging || !payload) return null

  const race = combat.units[payload.unitId]?.race ?? FALLBACK_RACE
  const { url, scale } = unitModelFor(payload.unitDefId, race)

  return (
    <primitive object={ghostGroup}>
      {/* Presentational fields (`unitDefId`, `color`) come straight off the payload — captured at
          drag start so this frame loop never re-resolves them (doc 04 §3). Full opacity — see this
          file's header on why the in-flight ghost is NOT one of the low-opacity materials. */}
      <UnitModel modelUrl={url} color={payload.color} scale={scale * COMBAT_UNIT_SCALE} />
    </primitive>
  )
}
