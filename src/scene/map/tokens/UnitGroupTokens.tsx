/**
 * Draggable unit-group tokens on a planet (doc 04 §6.4 / §5). Each is a UnitChip; a
 * pointer-down begins a token drag (uiStore.drag) and stops propagation so it does NOT
 * start a pan (token-drag > pan precedence, doc 04 §4). The chip being dragged hides
 * here — the floating copy lives in <DragLayer/>.
 */
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetId, UnitGroup } from '../../../engine/types'
import { useUiStore } from '../../../state/uiStore'
import { TOKEN_Y, UNIT_TOKEN_SIZE } from '../../sceneConstants'
import { rowOffsets, UNIT_ROW_Z } from './layout'
import { UnitChip } from './UnitChip'

export function UnitGroupTokens({
  planetId,
  groups,
  colorOf,
}: {
  planetId: PlanetId
  groups: UnitGroup[]
  colorOf: (ownerId: string) => string
}) {
  const drag = useUiStore((s) => s.drag)
  const setDrag = useUiStore((s) => s.setDrag)
  const offs = rowOffsets(groups.length, UNIT_TOKEN_SIZE * 1.5)

  return (
    <group>
      {groups.map((g, i) => {
        if (drag?.entityId === g.id) return null // being dragged -> shown in DragLayer
        const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
          if (e.button !== 0) return
          e.stopPropagation() // do not start a pan / planet focus
          setDrag({ entityId: g.id, kind: 'unitGroup', fromPlanet: planetId })
        }
        return (
          <group key={g.id} position={[offs[i], TOKEN_Y, UNIT_ROW_Z]} onPointerDown={onPointerDown}>
            <UnitChip color={colorOf(g.ownerId)} count={g.count} />
          </group>
        )
      })}
    </group>
  )
}
