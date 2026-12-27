import type { PlanetState } from '../../../engine/types'
import type { AreaSnap } from '../areas'
import { BASE_MARKER_SIZE } from './baseMarkerGeometry'
import {
  CONQUEST_POINT_TOKEN_DIAMETER,
  conquestPointTokenPosition,
  GUARD_TOKEN_SIZE,
  guardTokenPosition,
  SCENARIO_ITEM_SIZE,
  scenarioItemPosition,
} from './boardTokenGeometry'
import { DEPLETION_MARKER_SIZE, depletionMarkerPosition } from './depletionMarkerGeometry'
import type { Obstacle } from './unitArrangement'

/** What already lies in each area and should stay visible: bases, installations and tokens. */
export function areaObstacles(
  planet: Pick<
    PlanetState,
    'areas' | 'bases' | 'installations' | 'conquestPointTokens' | 'guardTokens' | 'scenarioItems'
  >,
  areas: readonly AreaSnap[],
): Obstacle[][] {
  const out: Obstacle[][] = areas.map(() => [])
  const add = (
    areaIndex: number,
    size: number,
    at: (local: AreaSnap['local'], nth: number) => readonly [number, number, number],
    nth = 0,
  ) => {
    const index = Math.min(Math.max(areaIndex, 0), areas.length - 1)
    const [x, , z] = at(areas[index]!.local, nth)
    out[index]!.push({ x, z, radius: size / 2 })
  }
  for (const b of planet.bases) add(b.areaIndex ?? 0, BASE_MARKER_SIZE, (l) => [l.x, 0, l.z])
  for (const i of planet.installations ?? [])
    add(i.areaIndex, BASE_MARKER_SIZE, (l) => [l.x, 0, l.z])
  for (const t of planet.conquestPointTokens ?? [])
    add(t.areaIndex, CONQUEST_POINT_TOKEN_DIAMETER, (l) => conquestPointTokenPosition(l, 0))
  const guards = new Map<number, number>()
  for (const t of planet.guardTokens ?? []) {
    const nth = guards.get(t.areaIndex) ?? 0
    guards.set(t.areaIndex, nth + 1)
    add(t.areaIndex, GUARD_TOKEN_SIZE, (l, n) => guardTokenPosition(l, 0, n), nth)
  }
  const items = new Map<number, number>()
  for (const t of planet.scenarioItems ?? []) {
    const nth = items.get(t.areaIndex) ?? 0
    items.set(t.areaIndex, nth + 1)
    add(t.areaIndex, SCENARIO_ITEM_SIZE, (l, n) => scenarioItemPosition(l, 0, n), nth)
  }
  for (const a of areas) {
    const depletion = planet.areas[a.index]?.depletion
    if (depletion && depletion !== 'NONE')
      add(a.index, DEPLETION_MARKER_SIZE, (l) => depletionMarkerPosition(l, 0))
  }
  return out
}
