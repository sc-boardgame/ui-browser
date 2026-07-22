/**
 * Draggable unit tokens on a planet (doc 04 §6.4 / §5). Each `UnitGroup` in an area is
 * expanded (`unitInstances.ts`'s `expandUnitInstances`) into `count` individual
 * `<UnitModel>` instances — no more one-model-plus-count-label per group: a group of 3
 * marines renders THREE marine models, laid out via `clusterOffsets` so they don't overlap.
 * A pointer-down on ANY instance begins a token drag (uiStore.drag) at GROUP granularity
 * (moving individual units isn't modeled in gameStore) and stops propagation so it does NOT
 * start a pan. All instances of the group being dragged hide here — the floating copy lives
 * in <DragLayer/>.
 *
 * Iteration 2: units live in AREAS, not a single band. Each group's instances render at its
 * OWN `areaIndex` area centroid (the per-area assignment is real data on `UnitGroup`, updated
 * by gameStore.moveUnitGroup on drop — no more round-robin display). All instances sharing an
 * area (across possibly multiple groups) spread in ONE 2-D dice-pip cluster within it
 * (iteration 3, A4.2 — replaces the old 1-D `rowOffsets` row, which overflowed the wedge;
 * [D1] extended to cluster per-UNIT rather than per-group). A group whose `areaIndex` is out
 * of range for this planet's area count clamps to the nearest valid area rather than crashing.
 */
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId, UnitGroup } from '../../../engine/types'
import { useUiStore } from '../../../state/uiStore'
import { TOKEN_Y, UNIT_MODEL_SPACING } from '../../sceneConstants'
import type { AreaSnap } from '../areas'
import type { OwnerVisuals } from '../ownerColor'
import { clusterOffsets } from './clusterLayout'
import { UnitModel } from './UnitModel'
import { unitModelScale, unitModelUrl } from './unitModels'
import { expandUnitInstances } from './unitInstances'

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
        const offs = clusterOffsets(instances.length, UNIT_MODEL_SPACING)
        return instances.map((inst, i) => {
          if (drag?.entityId === inst.groupId) return null // being dragged -> shown in DragLayer
          const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
            if (e.button !== 0) return
            e.stopPropagation() // do not start a pan / planet focus
            setDrag({ entityId: inst.groupId, kind: 'unitGroup', fromPlanet: planetId })
          }
          const off = offs[i]
          const visuals = ownerVisuals(inst.ownerId)
          const modelUrl = unitModelUrl(inst.unitDefId, visuals.race)
          return (
            <group
              key={`${inst.groupId}-${i}`}
              position={[area.local.x + off.x, TOKEN_Y, area.local.z + off.z]}
              onPointerDown={onPointerDown}
            >
              <UnitModel modelUrl={modelUrl} color={visuals.color} scale={unitModelScale(inst.unitDefId)} />
            </group>
          )
        })
      })}
    </group>
  )
}
