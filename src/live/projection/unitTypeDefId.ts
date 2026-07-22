/**
 * Wire `UnitId.type` (a race-prefixed catalog id, e.g. `terran_marine`, `zerg_hydralisk`,
 * `terran_siege_tank`, `protoss_high_templar`) → the bare, no-underscore lowercase def id the
 * UI's model registry keys on (`src/scene/map/tokens/unitModels.ts`'s `UNIT_MODEL_DEFS`, e.g.
 * `marine`, `hydralisk`, `siegetank`, `hightemplar`).
 *
 * Deliberately robust to whichever underscore convention the server uses for compound names —
 * both `siege_tank` and `siegetank` normalize to `siegetank` — because normalizing is cheap and
 * safe: the scene's `unitModelUrl` already falls back to the owner's race-representative model
 * for any id it doesn't recognize, so an id this function gets "wrong" for some future wire type
 * just degrades to the pre-existing race-fallback behavior rather than breaking anything.
 *
 * Pure, total, and deliberately kept OUT of the `unitModelUrl`/`UNIT_MODEL_DEFS` importing scene
 * layer — `src/live/projection/**` must not import from `src/scene/**` (see projectView.ts's
 * header doc), so this normalization lives here instead and the projected `unitDefId` is just an
 * unvalidated bare string the scene layer independently recognizes or falls back on.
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
