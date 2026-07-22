/**
 * DebugUnitTokens — renders the client-only `debugStore` units placed on THIS planet, using the
 * exact same rendering primitives as `UnitGroupTokens` (`UnitModel`, `clusterOffsets`,
 * `areaSnappoints`/`TOKEN_Y`, `UNIT_MODEL_SPACING`) so a debug unit is visually indistinguishable
 * from a real one on the map.
 *
 * Deliberately independent of `gameStore`/`UnitGroup`: debug units are never real `UnitGroup`s,
 * never go through `expandUnitInstances`/drag-and-drop, and are NOT draggable here (no
 * `onPointerDown` wired) — they are a pure, non-interactive visual overlay. Mounted alongside
 * `<UnitGroupTokens>` in `Planet.tsx`.
 */
import type { PlanetId } from '../../../engine/types'
import { useDebugStore } from '../../../state/debugStore'
import { TOKEN_Y, UNIT_MODEL_SPACING } from '../../sceneConstants'
import type { AreaSnap } from '../areas'
import { clusterOffsets } from './clusterLayout'
import { UnitModel } from './UnitModel'
import { unitModelScale, unitModelUrl } from './unitModels'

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
      {areas.map((area, ai) => {
        const bucket = buckets[ai]
        const offs = clusterOffsets(bucket.length, UNIT_MODEL_SPACING)
        return bucket.map((u, i) => {
          const off = offs[i]
          const modelUrl = unitModelUrl(u.unitDefId, u.race)
          return (
            <group key={u.id} position={[area.local.x + off.x, TOKEN_Y, area.local.z + off.z]}>
              <UnitModel modelUrl={modelUrl} color={u.color} scale={unitModelScale(u.unitDefId)} />
            </group>
          )
        })
      })}
    </group>
  )
}
