/**
 * Pure helper (three-independent, unit-tested) resolving a unit's human-readable NAME for the
 * hover tooltip (`UnitGroupTokens`'s `onPointerOver` handler / `UnitModel`'s tooltip prop).
 *
 * `unitDefId` is `UnitGroup['unitDefId']` — genuinely absent in live mode (see that field's own
 * doc comment in `engine/types.ts`), and even when present it may not (yet) be a key the current
 * `Catalog.units` actually carries (a stub/mock catalog, or a def id the fixtures haven't wired
 * up). Neither case is an error: this mirrors `unitModels.ts`'s `unitModelUrl`/`unitModelScale`
 * own never-throws, catalog-miss-falls-back-to-a-safe-default shape exactly, just resolving a
 * display string instead of a render asset.
 */
export function unitDisplayName(
  unitDefId: string | undefined,
  catalogUnits: Record<string, { name: string }>,
  fallback: string,
): string {
  if (unitDefId && Object.prototype.hasOwnProperty.call(catalogUnits, unitDefId)) {
    return catalogUnits[unitDefId].name
  }
  return fallback
}

/** `Race` -> the generic fallback label used when a unit instance has no `unitDefId` (live
 *  mode) or an unrecognized one — e.g. `'terran'` -> `'Terran unit'`. Kept as a plain string ->
 *  string map (not importing `Race` itself) so this module stays as dependency-light as
 *  `unitModels.ts`'s own catalog helpers; callers passing a real `Race` still type-check since
 *  every `Race` value is a key here (`unitModels.test.ts`-style exhaustiveness is enforced by
 *  the corresponding test instead of the type system, matching this file's own no-throw style). */
const RACE_FALLBACK_LABEL: Record<string, string> = {
  terran: 'Terran unit',
  protoss: 'Protoss unit',
  zerg: 'Zerg unit',
}

/** `race` -> its generic fallback label (see `RACE_FALLBACK_LABEL`), or the neutral `'Unit'`
 *  for any unrecognized value — never throws. */
export function raceFallbackLabel(race: string): string {
  return RACE_FALLBACK_LABEL[race] ?? 'Unit'
}
