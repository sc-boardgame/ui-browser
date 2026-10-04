/**
 * Draggable unit tokens on a planet (doc 04 §6.4 / §5). Each `UnitGroup` in an area is
 * expanded (`unitInstances.ts`'s `expandUnitInstances`) into `count` individual
 * `<UnitModel>` instances — no more one-model-plus-count-label per group: a group of 3
 * marines renders THREE marine models. A pointer-down on ANY instance begins a token drag
 * (uiStore.drag) and stops propagation so it does NOT start a pan.
 *
 * [Iter. 6, A1 — per-unit drag identity] `uiStore.drag` still names the GROUP (`entityId`) —
 * moving individual units still isn't modeled in `gameStore` — but in LIVE mode it also carries
 * `memberIndex`, the dragged instance's position within its own group
 * (`UnitInstance.indexInGroup`). `commandBridge.ts`'s `matchUnitDrop` reads it to narrow the
 * candidate set to the ONE dragged unit's `MoveUnit`/`TransportUnit`, instead of opening a
 * chooser with one row per group member. `memberIndex` is deliberately left UNSET in mock mode
 * (doc 02 §2.3), so only the ONE dragged instance hides below in live mode; mock keeps hiding
 * the whole group, byte-identical to before. The floating copy lives in <DragLayer/>.
 *
 * Iteration 2: units live in AREAS, not a single band. Each group's instances render at its
 * OWN `areaIndex` area centroid (the per-area assignment is real data on `UnitGroup`, updated
 * by gameStore.moveUnitGroup on drop — no more round-robin display). A group whose `areaIndex`
 * is out of range for this planet's area count clamps to the nearest valid area rather than
 * crashing.
 *
 * [Size-aware layout] All instances sharing an area (across possibly multiple groups) are
 * positioned by `unitLayout.ts`'s `relaxUnitLayout` (replacing the old uniform `clusterOffsets`
 * placement directly, iteration 3 A4.2/[D1]): each instance's footprint radius comes from
 * `unitFootprintRadius(unitDefId)`, so bigger-scale units (a battlecruiser, `unitModelScale`
 * 2×) get pushed visibly further from their neighbors than a small one (a vulture, 0.5×)
 * instead of all sharing one fixed spacing. Positions are still SEEDED from `clusterOffsets`
 * (deterministic/stable) for any group with no stored free-drop position.
 *
 * [Free-drop] A group that was just dragged-and-dropped onto this area at a specific point
 * (`gameStore.unitFreePositions`, set by `AreaMarkers.tsx`'s drop handler) is seeded there
 * instead, and its first instance is `pinned` in the relax pass — the rest of that group's own
 * instances, and any other unit they now overlap, yield around it instead of it being pushed
 * away from where the player actually dropped it. See `unitLayout.ts`'s `LayoutUnit.pinned`
 * doc comment for the exact pin semantics.
 *
 * [Hover name tooltip] Each `<UnitModel>` is passed the unit's display `name`, resolved here
 * (not inside `UnitModel`, which stays catalog-agnostic) via `unitDisplayName.ts`'s pure
 * `unitDisplayName`, primarily off `catalog.buildTracks` (a `buildUnitNameMap` lookup built once
 * per render via `useMemo`, not per instance) — see that file's header comment for why
 * `buildTracks` and not `catalog.units` is the primary source (id-space mismatches that made a
 * generic race label fire for most units). `UnitModel` owns the actual hover-state/tooltip-render
 * logic; there is nothing to gate for the currently-dragged instance since it is already skipped
 * from rendering entirely a few lines below (`drag?.entityId === inst.groupId`), so it can never
 * be hovered in the first place.
 */
import { useMemo } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId, UnitGroup } from '../../../engine/types'
import { useGameStore } from '../../../state/gameStore'
import { useUiStore } from '../../../state/uiStore'
import { useIsLiveMode } from '../../../live/liveReact'
import {
  TOKEN_Y,
  UNIT_AREA_BOUNDS_RADIUS,
  UNIT_LAYOUT_MARGIN,
  UNIT_LAYOUT_MAX_ITERATIONS,
  UNIT_MODEL_SPACING,
} from '../../sceneConstants'
import type { AreaSnap } from '../areas'
import type { OwnerVisuals } from '../ownerColor'
import { clusterOffsets } from './clusterLayout'
import { relaxUnitLayout, type LayoutUnit, type Point } from './unitLayout'
import { UnitModel } from './UnitModel'
import { unitFootprintRadius, unitModelScale, unitModelUrl } from './unitModels'
import { expandUnitInstances } from './unitInstances'
import { buildUnitNameMap, unitDisplayName } from './unitDisplayName'

export function UnitGroupTokens({
  planetId,
  groups,
  areas,
  ownerVisuals,
}: {
  planetId: PlanetId
  groups: UnitGroup[]
  areas: AreaSnap[]
  ownerVisuals: (ownerId: string) => OwnerVisuals
}) {
  const drag = useUiStore((s) => s.drag)
  const setDrag = useUiStore((s) => s.setDrag)
  const live = useIsLiveMode()
  const freePositions = useGameStore((s) => s.unitFreePositions)
  const catalogUnits = useGameStore((s) => s.catalog.units)
  const buildTracks = useGameStore((s) => s.catalog.buildTracks)
  const unitNameMap = useMemo(() => buildUnitNameMap(buildTracks), [buildTracks])

  // Bucket groups by their real per-area assignment (UnitGroup.areaIndex), preserving order.
  // An out-of-range areaIndex clamps to the nearest valid area so a stale/bad index can't
  // crash or drop a token (areas is guaranteed non-empty when this renders).
  const buckets: UnitGroup[][] = areas.map(() => [])
  groups.forEach((g) => {
    const ai = Math.min(Math.max(g.areaIndex, 0), areas.length - 1)
    buckets[ai].push(g)
  })

  return (
    <group>
      {areas.map((area, ai) => {
        const instances = expandUnitInstances(buckets[ai])

        // Seed positions for instances with no stored free-drop position: the old uniform
        // dice-pip cluster, computed only over THIS subset so it stays centered/stable
        // regardless of how many other instances in the area have their own free position.
        const autoCount = instances.filter((inst) => !freePositions[inst.groupId]).length
        const autoSeeds = clusterOffsets(autoCount, UNIT_MODEL_SPACING)

        const seenAnchorGroup = new Set<string>()
        let autoIdx = 0
        const layoutUnits: LayoutUnit[] = instances.map((inst, i) => {
          const id = `${inst.groupId}-${i}`
          const radius = unitFootprintRadius(inst.unitDefId)
          const free = freePositions[inst.groupId]
          if (free) {
            // Convert the stored planet-local drop point into an offset from THIS area's
            // centroid (the coordinate frame relaxUnitLayout/clusterOffsets both work in).
            const pos: Point = { x: free.x - area.local.x, z: free.z - area.local.z }
            // Only the group's first instance pins the anchor — the rest of that group's own
            // units (and any other group) still relax/yield around it.
            const pinned = !seenAnchorGroup.has(inst.groupId)
            if (pinned) seenAnchorGroup.add(inst.groupId)
            return { id, pos, radius, pinned }
          }
          const pos = autoSeeds[autoIdx]
          autoIdx += 1
          return { id, pos, radius }
        })

        const relaxed = relaxUnitLayout(
          layoutUnits,
          { center: { x: 0, z: 0 }, radius: UNIT_AREA_BOUNDS_RADIUS },
          { margin: UNIT_LAYOUT_MARGIN, maxIterations: UNIT_LAYOUT_MAX_ITERATIONS },
        )

        return instances.map((inst, i) => {
          // Hide the instance(s) being dragged — they're rendered by <DragLayer/> instead. In
          // live mode exactly ONE unit is in flight, so only that instance hides and the rest of
          // the stack stays on the board (which is now the truth: the command moves one unit).
          // In mock, memberIndex is unset and the whole group hides, byte-identical to before.
          if (
            drag?.entityId === inst.groupId &&
            (drag.memberIndex === undefined || drag.memberIndex === inst.indexInGroup)
          ) {
            return null
          }
          const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
            if (e.button !== 0) return
            e.stopPropagation() // do not start a pan / planet focus
            setDrag({
              entityId: inst.groupId,
              kind: 'unitGroup',
              fromPlanet: planetId,
              fromAreaIndex: area.index,
              // [Iter. 6, F] The press point `useDragToken`'s pointer-up compares a release
              // against for the click-vs-drag-miss split — see `DragState.pressScreen`'s doc
              // comment (uiStore.ts).
              pressScreen: { x: e.clientX, y: e.clientY },
              ...(live ? { memberIndex: inst.indexInGroup } : {}),
            })
          }
          const off = relaxed.get(`${inst.groupId}-${i}`)!
          const visuals = ownerVisuals(inst.ownerId)
          const modelUrl = unitModelUrl(inst.unitDefId, visuals.race)
          const name = unitDisplayName(inst.unitDefId, unitNameMap, catalogUnits)
          return (
            <group
              key={`${inst.groupId}-${i}`}
              position={[area.local.x + off.x, TOKEN_Y, area.local.z + off.z]}
              onPointerDown={onPointerDown}
            >
              <UnitModel
                modelUrl={modelUrl}
                color={visuals.color}
                scale={unitModelScale(inst.unitDefId)}
                name={name}
                heroTokenArt={inst.hero ? visuals.heroTokenArt : undefined}
                // Brood War Mind Control: the CONTROLLER's mind-control marker under the figure.
                mindControlArt={inst.mindControlledBy ? ownerVisuals(inst.mindControlledBy).mindControlArt : undefined}
              />
            </group>
          )
        })
      })}
    </group>
  )
}
