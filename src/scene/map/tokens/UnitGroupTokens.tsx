/**
 * Draggable unit-group tokens on a planet (doc 04 §6.4 / §5). Each is a UnitChip; a
 * pointer-down begins a token drag (uiStore.drag) and stops propagation so it does NOT
 * start a pan. The chip being dragged hides here — the floating copy lives in <DragLayer/>.
 *
 * Iteration 2: units live in AREAS, not a single band. Groups are distributed across the
 * planet's area centroids (round-robin for the prototype — the real per-area occupancy
 * comes from the engine later); multiple groups sharing an area spread on X within it.
 */
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId, UnitGroup } from '../../../engine/types'
import { useUiStore } from '../../../state/uiStore'
import { TOKEN_Y, UNIT_TOKEN_SIZE } from '../../sceneConstants'
import type { AreaSnap } from '../areas'
import { rowOffsets } from './layout'
import { UnitChip } from './UnitChip'

export function UnitGroupTokens({
  planetId,
  groups,
  areas,
  colorOf,
}: {
  planetId: PlanetId
  groups: UnitGroup[]
  areas: AreaSnap[]
  colorOf: (ownerId: string) => string
}) {
  const drag = useUiStore((s) => s.drag)
  const setDrag = useUiStore((s) => s.setDrag)

  // Bucket groups into areas round-robin, preserving order.
  const buckets: UnitGroup[][] = areas.map(() => [])
  groups.forEach((g, i) => buckets[i % areas.length].push(g))

  return (
    <group>
      {areas.map((area, ai) => {
        const bucket = buckets[ai]
        const offs = rowOffsets(bucket.length, UNIT_TOKEN_SIZE * 1.3)
        return bucket.map((g, i) => {
          if (drag?.entityId === g.id) return null // being dragged -> shown in DragLayer
          const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
            if (e.button !== 0) return
            e.stopPropagation() // do not start a pan / planet focus
            setDrag({ entityId: g.id, kind: 'unitGroup', fromPlanet: planetId })
          }
          return (
            <group
              key={g.id}
              position={[area.local.x + offs[i], TOKEN_Y, area.local.z]}
              onPointerDown={onPointerDown}
            >
              <UnitChip color={colorOf(g.ownerId)} count={g.count} />
            </group>
          )
        })
      })}
    </group>
  )
}
