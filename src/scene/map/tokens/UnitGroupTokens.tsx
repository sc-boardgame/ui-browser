/**
 * The units on a planet. Every unit is drawn as its own model and can be dragged, and those that
 * share an area are stood side by side by `unitArrangement.ts`. A unit that was dropped by hand
 * stays near that spot.
 *
 * `uiStore.drag` names the group; in a live game it also names the member, so that only the dragged
 * unit moves.
 */
import { useMemo } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import type { PlanetState } from '../../../engine/types'
import { useGameStore } from '../../../state/gameStore'
import { useUiStore } from '../../../state/uiStore'
import { useIsLiveMode, useRetreatingUnits, useSacrificeTokens } from '../../../live/liveReact'
import { PLANET_DISC_RADIUS, worldModelUrl } from '../../constants'
import { DANGER_COLOR, DROP_HIGHLIGHT_COLOR, TOKEN_Y } from '../../sceneConstants'
import { areaRegion, type AreaSnap } from '../areas'
import { useWorldModel } from '../useWorldModel'
import type { OwnerVisuals } from '../ownerColor'
import { areaObstacles } from './areaObstacles'
import { orderSlotPlacement, ORDER_MARKER_MODEL_WIDTH } from './orderSlotGeometry'
import { arrangeUnits } from './unitArrangement'
import { TokenMotion } from '../../fx/TokenMotion'
import { unitTokenId } from '../../../live/fx/boardPieces'
import { unitRing } from '../../../engine/customPieces'
import { UnitModel } from './UnitModel'
import { unitFootprintRadius, unitModelScale, unitModelUrl } from './unitModels'
import { expandUnitInstances } from './unitInstances'
import { buildUnitNameMap, unitDisplayName } from './unitDisplayName'

/** A hero stands on a token that is wider than the figure. */
const HERO_ROOM = 1.3
/** A unit that is placed but not sent yet, as in PendingUnitTokens. */
const PLACED_OPACITY = 0.55
/** Clear of a base or token the unit may stand on. */
const PICK_RING_LIFT = 0.03

/** Lies around the foot of a unit that a click can pick, or has picked. */
function PickRing({ radius, color }: { radius: number; color: string }) {
  return (
    <mesh position={[0, PICK_RING_LIFT, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[radius * 1.02, radius * 1.3, 40]} />
      <meshBasicMaterial color={color} />
    </mesh>
  )
}

export function UnitGroupTokens({
  planet,
  areas,
  ownerVisuals,
}: {
  planet: PlanetState
  areas: AreaSnap[]
  ownerVisuals: (ownerId: string) => OwnerVisuals
}) {
  const drag = useUiStore((s) => s.drag)
  const setDrag = useUiStore((s) => s.setDrag)
  const live = useIsLiveMode()
  const retreating = useRetreatingUnits()
  const sacrifice = useSacrificeTokens()
  const freePositions = useGameStore((s) => s.unitFreePositions)
  const catalogUnits = useGameStore((s) => s.catalog.units)
  const buildTracks = useGameStore((s) => s.catalog.buildTracks)
  const unitNameMap = useMemo(() => buildUnitNameMap(buildTracks), [buildTracks])

  const { uvTransform } = useWorldModel(planet.modelUrl ?? worldModelUrl(planet.directions))
  const obstacles = useMemo(() => {
    const { x, z, scale } = orderSlotPlacement(planet.id, uvTransform)
    const orders = { x, z, radius: (ORDER_MARKER_MODEL_WIDTH * scale) / 2 }
    return areaObstacles(planet, areas).map((own) => [...own, orders])
  }, [planet, areas, uvTransform])

  // An area index out of range counts as the nearest area, so that a stale one never hides a unit.
  const perArea = useMemo(
    () =>
      areas.map((area, i) => {
        const here = planet.unitGroups.filter(
          (g) => Math.min(Math.max(g.areaIndex, 0), areas.length - 1) === i,
        )
        const retreatsTo = (id: string, member: number) =>
          retreating.find((r) => r.group.id === id && r.memberIndex === member)
        const instances = [
          ...expandUnitInstances(here).filter((u) => !retreatsTo(u.groupId, u.indexInGroup)),
          ...retreating
            .filter((r) => r.planetId === planet.id && r.areaIndex === i)
            .map((r) => expandUnitInstances([r.group])[r.memberIndex]!),
        ]
        const { scale, positions } = arrangeUnits(
          instances.map((inst) => ({
            radius: unitFootprintRadius(inst.unitDefId) * (inst.hero ? HERO_ROOM : 1),
            at: retreatsTo(inst.groupId, inst.indexInGroup)
              ? undefined
              : freePositions[inst.groupId],
          })),
          areaRegion(areas, i, PLANET_DISC_RADIUS),
          obstacles[i]!,
          planet.rotationY ?? 0,
        )
        const placed = instances.map((u) => retreatsTo(u.groupId, u.indexInGroup) !== undefined)
        return { area, instances, scale, positions, placed }
      }),
    [areas, planet, freePositions, obstacles, retreating],
  )

  return (
    <group>
      {perArea.map(({ area, instances, scale, positions, placed }) =>
        instances.map((inst, i) => {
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
              fromPlanet: planet.id,
              fromAreaIndex: area.index,
              // The press point `useDragToken`'s pointer-up compares a release against for the
              // click-vs-drag-miss split — see `DragState.pressScreen`'s doc comment
              // (uiStore.ts).
              pressScreen: { x: e.clientX, y: e.clientY },
              ...(live ? { memberIndex: inst.indexInGroup } : {}),
            })
          }
          const at = positions[i]!
          const visuals = ownerVisuals(inst.ownerId)
          const modelUrl = unitModelUrl(inst.unitDefId, visuals.race)
          const mark = sacrifice.get(unitTokenId(inst.groupId, inst.indexInGroup))
          const name = unitDisplayName(inst.unitDefId, unitNameMap, catalogUnits)
          return (
            <TokenMotion
              key={unitTokenId(inst.groupId, inst.indexInGroup)}
              id={unitTokenId(inst.groupId, inst.indexInGroup)}
              drawnScale={unitModelScale(inst.unitDefId) * scale}
              position={[at.x, TOKEN_Y, at.z]}
              onPointerDown={onPointerDown}
            >
              {mark && (
                <PickRing
                  radius={unitFootprintRadius(inst.unitDefId) * (inst.hero ? HERO_ROOM : 1) * scale}
                  color={mark === 'picked' ? DANGER_COLOR : DROP_HIGHLIGHT_COLOR}
                />
              )}
              <UnitModel
                modelUrl={modelUrl}
                ring={inst.unitDefId && unitRing(inst.unitDefId)}
                color={visuals.color}
                scale={unitModelScale(inst.unitDefId) * scale}
                name={name}
                opacity={placed[i] ? PLACED_OPACITY : 1}
                heroTokenArt={inst.hero ? visuals.heroTokenArt : undefined}
                // Brood War Mind Control: the CONTROLLER's mind-control marker under the figure.
                mindControlArt={
                  inst.mindControlledBy
                    ? ownerVisuals(inst.mindControlledBy).mindControlArt
                    : undefined
                }
                item={inst.item}
              />
            </TokenMotion>
          )
        }),
      )}
    </group>
  )
}
