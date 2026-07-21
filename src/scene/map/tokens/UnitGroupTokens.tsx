/**
 * Draggable unit-group tokens on a planet (doc 04 §6.4 / §5). Each is a UnitModel; a
 * pointer-down begins a token drag (uiStore.drag) and stops propagation so it does NOT
 * start a pan. The chip being dragged hides here — the floating copy lives in <DragLayer/>.
 *
 * Iteration 2: units live in AREAS, not a single band. Each group renders at its OWN
 * `areaIndex` area centroid (the per-area assignment is real data on `UnitGroup`, updated
 * by gameStore.moveUnitGroup on drop — no more round-robin display). Multiple groups sharing
 * an area spread in a 2-D dice-pip cluster within it (iteration 3, A4.2 — replaces the old
 * 1-D `rowOffsets` row, which overflowed the wedge). A group whose `areaIndex` is out of
 * range for this planet's area count clamps to the nearest valid area rather than crashing.
 */
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId, UnitGroup } from '../../../engine/types'
import { useUiStore } from '../../../state/uiStore'
import { TOKEN_Y, UNIT_TOKEN_SIZE } from '../../sceneConstants'
import type { AreaSnap } from '../areas'
import type { OwnerVisuals } from '../ownerColor'
import { clusterOffsets } from './clusterLayout'
import { UnitModel } from './UnitModel'
import { unitModelUrl } from './unitModels'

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
        const bucket = buckets[ai]
        const offs = clusterOffsets(bucket.length, UNIT_TOKEN_SIZE * 1.25)
        return bucket.map((g, i) => {
          if (drag?.entityId === g.id) return null // being dragged -> shown in DragLayer
          const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
            if (e.button !== 0) return
            e.stopPropagation() // do not start a pan / planet focus
            setDrag({ entityId: g.id, kind: 'unitGroup', fromPlanet: planetId })
          }
          const off = offs[i]
          const visuals = ownerVisuals(g.ownerId)
          const modelUrl = unitModelUrl(g.unitDefId, visuals.race)
          return (
            <group
              key={g.id}
              position={[area.local.x + off.x, TOKEN_Y, area.local.z + off.z]}
              onPointerDown={onPointerDown}
            >
              <UnitModel modelUrl={modelUrl} color={visuals.color} count={g.count} />
            </group>
          )
        })
      })}
    </group>
  )
}
