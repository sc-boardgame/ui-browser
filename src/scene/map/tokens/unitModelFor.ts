/**
 * `unitModelFor(unitDefId, race)` — the one helper that resolves a WIRE-CONTRACT unit id (the
 * raw, race-prefixed catalog id in live mode, e.g. `terran_marine`; a mock fixture's bare id in
 * mock mode) to its model url + size multiplier, by stripping to the bare model-registry id
 * (`wireUnitTypeToDefId`) at the point of lookup before calling `unitModelUrl`/`unitModelScale`.
 */
import { unitFigure, unitRing } from '../../../engine/customPieces'
import type { Race } from '../../../engine/types'
import { wireUnitTypeToDefId } from '../../../live/projection/unitTypeDefId'
import { KNOWN_UNIT_MODEL_DEFS, unitModelScale, unitModelUrl } from './unitModels'

export function unitModelFor(
  unitDefId: string | undefined,
  race: Race,
): { url: string; scale: number; ring?: string } {
  const defId = unitDefId ? wireUnitTypeToDefId(unitDefId) : undefined
  return {
    url: unitModelUrl(defId, race),
    scale: unitModelScale(defId),
    ring: defId && unitRing(defId),
  }
}

/**
 * The wire unit ids an Event card's unit-gift branch grants (`live/grantedUnits.ts`'s
 * `GrantedUnit[]`), flattened by `count` and filtered to the ones this repo actually ships a
 * model for — so a branch granting two Marines draws two Marines, and a Reinforcements branch
 * draws its Marine AND its Siege Tank.
 */
export function grantedUnitModelIds(
  units: readonly { unitDefId: string; count: number }[],
): string[] {
  const ids: string[] = []
  for (const u of units) {
    if (!KNOWN_UNIT_MODEL_DEFS.has(unitFigure(wireUnitTypeToDefId(u.unitDefId)))) continue
    for (let i = 0; i < u.count; i++) ids.push(u.unitDefId)
  }
  return ids
}
