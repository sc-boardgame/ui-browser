/**
 * Wire `UnitId.type` (a race-prefixed catalog id, e.g. `terran_marine`, `zerg_hydralisk`,
 * `terran_siege_tank`, `protoss_high_templar`) → the bare, no-underscore lowercase def id the
 * UI's model registry keys on (`src/scene/map/tokens/unitModels.ts`'s `UNIT_MODEL_DEFS`, e.g.
 * `marine`, `hydralisk`, `siegetank`, `hightemplar`).
 */

const RACE_PREFIXES = ['terran_', 'protoss_', 'zerg_'] as const

/** Lowercase `wireType`, strip a leading race prefix if present, then remove all remaining
 *  underscores. An already-bare input or an unrecognized prefix is left as-is apart from
 *  lowercasing + underscore removal — never throws. */
export function wireUnitTypeToDefId(wireType: string): string {
  const lower = wireType.toLowerCase()
  const withoutRacePrefix = stripRacePrefix(lower)
  return removeUnderscores(withoutRacePrefix)
}

function stripRacePrefix(lower: string): string {
  for (const prefix of RACE_PREFIXES) {
    if (lower.startsWith(prefix)) return lower.slice(prefix.length)
  }
  return lower
}

function removeUnderscores(s: string): string {
  return s.replace(/_/g, '')
}
