/**
 * DebugUnitTokens — renders the client-only `debugStore` units placed on THIS planet, using the
 * exact same rendering primitives as `UnitGroupTokens` (`UnitModel`, `areaSnappoints`/`TOKEN_Y`,
 * and — since the size-aware layout pass, see `unitLayout.ts` — `relaxUnitLayout`/
 * `unitFootprintRadius`) so a debug unit is visually indistinguishable from a real one on the
 * map, including getting the same size-aware spacing from its neighbors.
 *
 * Deliberately independent of `gameStore`/`UnitGroup`: debug units are never real `UnitGroup`s,
 * never go through `expandUnitInstances`/drag-and-drop, and are NOT draggable here (no
 * `onPointerDown` wired) — they are a pure, non-interactive visual overlay. Mounted alongside
 * `<UnitGroupTokens>` in `Planet.tsx`. No free-drop/pinning here either (Part 2 of the
 * size-aware-layout feature) — debug units are placed once via the Debug tab, not dragged.
 */
import type { PlanetId } from '../../../engine/types'
import { useDebugStore } from '../../../state/debugStore'
import {
  TOKEN_Y,
  UNIT_AREA_BOUNDS_RADIUS,
  UNIT_LAYOUT_MARGIN,
  UNIT_LAYOUT_MAX_ITERATIONS,
  UNIT_MODEL_SPACING,
} from '../../sceneConstants'
import type { AreaSnap } from '../areas'
import { clusterOffsets } from './clusterLayout'
import { relaxUnitLayout, type LayoutUnit } from './unitLayout'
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
      {areas.map((area, ai) => {
        const bucket = buckets[ai]
        // Seed from the old uniform pip cluster (deterministic, stable), then relax so
        // bigger-scale units (unitFootprintRadius) get pushed further apart from their
        // neighbors, clamped to the area's circular bounds (see unitLayout.ts's header).
        const seeds = clusterOffsets(bucket.length, UNIT_MODEL_SPACING)
        const layoutUnits: LayoutUnit[] = bucket.map((u, i) => ({
          id: u.id,
          pos: seeds[i],
          radius: unitFootprintRadius(u.unitDefId),
        }))
        const relaxed = relaxUnitLayout(
          layoutUnits,
          { center: { x: 0, z: 0 }, radius: UNIT_AREA_BOUNDS_RADIUS },
          { margin: UNIT_LAYOUT_MARGIN, maxIterations: UNIT_LAYOUT_MAX_ITERATIONS },
        )
        return bucket.map((u) => {
          const off = relaxed.get(u.id)!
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
