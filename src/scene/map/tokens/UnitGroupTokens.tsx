/**
 * Draggable unit tokens on a planet. Each `UnitGroup` in an area is expanded
 * (`unitInstances.ts`'s `expandUnitInstances`) into `count` individual `<UnitModel>` instances —
 * no more one-model-plus-count-label per group: a group of 3 marines renders THREE marine
 * models. A pointer-down on ANY instance begins a token drag (uiStore.drag) and stops
 * propagation so it does NOT start a pan.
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
              // The press point `useDragToken`'s pointer-up compares a release against for the
              // click-vs-drag-miss split — see `DragState.pressScreen`'s doc comment
              // (uiStore.ts).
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
                mindControlArt={
                  inst.mindControlledBy
                    ? ownerVisuals(inst.mindControlledBy).mindControlArt
                    : undefined
                }
              />
            </group>
          )
        })
      })}
    </group>
  )
}
