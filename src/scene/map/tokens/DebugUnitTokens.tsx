/**
 * Units placed from the Debug tab. They look like real ones and are spaced by the same rules, but
 * exist only in this client and cannot be dragged.
 */
import type { PlanetId } from '../../../engine/types'
import { useDebugStore } from '../../../state/debugStore'
import { PLANET_DISC_RADIUS } from '../../constants'
import { TOKEN_Y } from '../../sceneConstants'
import { areaRegion, type AreaSnap } from '../areas'
import { arrangeUnits } from './unitArrangement'
import { UnitModel } from './UnitModel'
import { unitFootprintRadius, unitModelScale, unitModelUrl } from './unitModels'

export function DebugUnitTokens({ planetId, areas }: { planetId: PlanetId; areas: AreaSnap[] }) {
  const units = useDebugStore((s) => s.units)
  const onThisPlanet = units.filter((u) => u.planetId === (planetId as unknown as string))
  if (onThisPlanet.length === 0) return null

  // Bucket by area, same clamping discipline as UnitGroupTokens (a stale/out-of-range
  // areaIndex clamps to the nearest valid area instead of crashing or dropping the token).
  const buckets: (typeof onThisPlanet)[number][][] = areas.map(() => [])
  onThisPlanet.forEach((u) => {
    const ai = Math.min(Math.max(u.areaIndex, 0), areas.length - 1)
    buckets[ai].push(u)
  })

  return (
    <group>
      {areas.map((_, ai) => {
        const bucket = buckets[ai]
        const { scale, positions } = arrangeUnits(
          bucket.map((u) => ({ radius: unitFootprintRadius(u.unitDefId) })),
          areaRegion(areas, ai, PLANET_DISC_RADIUS),
          [],
        )
        return bucket.map((u, i) => {
          const at = positions[i]!
          const modelUrl = unitModelUrl(u.unitDefId, u.race)
          return (
            <group key={u.id} position={[at.x, TOKEN_Y, at.z]}>
              <UnitModel
                modelUrl={modelUrl}
                color={u.color}
                scale={unitModelScale(u.unitDefId) * scale}
              />
            </group>
          )
        })
      })}
    </group>
  )
}
