/**
 * The in-flight parking→map placement, rendered as its REAL unit model on the board (Iteration 4,
 * item 5 — doc .../iteration4/04 §4.1). Mounted inside the map `<Canvas>` alongside `<DragLayer/>`.
 *
 * Same shape as `DragLayer`'s floating token — a `<UnitModel>` whose position is written every
 * frame from a ref, never from state — but driven by a DOM pointer stream instead of scene pointer
 * events: this drag STARTS inside the parking modal, a `position: fixed` DOM panel on top of the
 * canvas, so the canvas never sees the pointer at all. `placementStore`'s module-level ground ref
 * (written by `hud/build/placementDrag.ts`'s `trackPlacementGround`, which asks the camera
 * controller for a pure ground-plane hit) is what crosses that boundary. No `setState` in
 * `useFrame`; the only React state read here is the discrete `drag` (mount/unmount).
 *
 * Together with the modals' `hud-modal--placement-drag` fade (doc 04 §4.2) this IS the transition:
 * the panels recede and the model emerges over the board under the cursor.
 *
 * **Iteration 4 follow-up (doc 04 §8)**: `placementStore.drag` now also carries `kind: 'worker'`/
 * `'transport'` in-flight descriptors (the parking→map gesture now covers all three cart kinds),
 * neither of which has a `unitDefId` to resolve a `UnitModel` for. This layer stays `'unit'`-only
 * — it renders nothing for the other two kinds (no ghost at all during those drags; the route/
 * z-axis snap rings `RouteMarkers.tsx` already draws unconditionally are the only on-map affordance
 * for a transport drag today). A richer ghost for those two kinds is a plausible follow-up, not
 * built here — out of scope for a best-effort pass with no live-verification budget.
 */
import { useMemo, useRef } from 'react'
import type { Group } from 'three'
import { useFrame } from '@react-three/fiber'
import { useGameStore } from '../../state/gameStore'
import { usePlacementStore, getPlacementGround } from '../../state/placementStore'
import { DRAG_LIFT_Y, DROP_HIGHLIGHT_COLOR } from '../sceneConstants'
import { makeOwnerVisuals } from './ownerColor'
import { UnitModel } from './tokens/UnitModel'
import { unitModelFor } from './tokens/unitModelFor'

export function BuildPlacementLayer() {
  const drag = usePlacementStore((s) => s.drag) // discrete: mount/unmount only
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const ownerVisuals = useMemo(() => makeOwnerVisuals(players), [players])
  const floatRef = useRef<Group>(null)

  useFrame(() => {
    const g = floatRef.current
    if (!g) return
    const p = getPlacementGround()
    // Hidden until the first ground sample lands (and again whenever the pointer leaves the map),
    // so the model never flashes at the world origin. Imperative — a `visible` state flag here
    // would be a per-move setState.
    g.visible = p !== null
    if (p) g.position.set(p.x, DRAG_LIFT_Y, p.z)
  })

  if (!drag || !localPlayerId || drag.kind !== 'unit') return null

  // The placement is always the local player's own build, so the visuals come from their faction.
  const visuals = ownerVisuals(localPlayerId)
  // `drag.unitDefId` is the WIRE-CONTRACT id (`PlacedItem.unitDefId` — see its doc comment), a
  // raw race-prefixed catalog id in live mode (`terran_marine`), NOT the bare model-registry id
  // `unitModelUrl`/`unitModelScale` key on. `unitModelFor` strips it at this point of lookup
  // (mirroring `hud/build/buildModels.tsx`'s `ModelView`) — passing `drag.unitDefId` straight
  // through here was the exact bug where the in-flight drag ghost always rendered the race's
  // default unit. If a fifth model-lookup call site is ever added, route it through
  // `unitModelFor` too rather than open-coding the strip again.
  const { url, scale } = unitModelFor(drag.unitDefId, visuals.race)
  return (
    <UnitModel
      ref={floatRef}
      modelUrl={url}
      color={visuals.color}
      scale={scale}
      emissive={DROP_HIGHLIGHT_COLOR}
      emissiveIntensity={0.35}
    />
  )
}
