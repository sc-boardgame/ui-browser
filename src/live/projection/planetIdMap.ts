/**
 * Hand-authored bidirectional mapping between engine `PlanetId` strings (as they appear on the
 * wire, e.g. `antiga_prime`) and the ui/manifest planet ids (`antigaprime`) used by
 * `PLANET_MANIFEST` and the whole `src/scene/**` render tree.
 *
 * Only the id *spelling* differs between the two worlds — the engine's snake_case vs. the
 * manifest's squashed lowercase. The five multi-word planets are the only ones that change
 * (`antiga_prime`, `bhekar_ro`, `chau_sara`, `dylar_iv`, `vyctor_v`); the other seven engine
 * ids are already spelled identically to their manifest ids and map to themselves.
 *
 * The 12 engine planets are the real base-game galaxy tiles from
 * `rulesEngine/.../catalog/CatalogFixtures.java` `planets()`. `planetIdMap.test.ts` cross-checks
 * every one of them against `PLANET_MANIFEST` (directions + areaCount), pinning the
 * engine-`Side` ↔ ui-`Direction` convention (NORTH→U, EAST→R, SOUTH→D, WEST→L) forever.
 *
 * Lookups NEVER throw — an unknown id yields `undefined`, matching the "degrade, don't crash"
 * discipline the whole projection layer follows (mirrors `core`'s `CatalogIndex`).
 */

/** engine `PlanetId` → ui/manifest planet id. The only entries that differ are listed; the
 *  identity-spelled seven are derived below so the table stays short and obviously complete. */
const ENGINE_TO_UI_OVERRIDES: Readonly<Record<string, string>> = {
  antiga_prime: 'antigaprime',
  bhekar_ro: 'bhekarro',
  chau_sara: 'chausara',
  dylar_iv: 'dylariv',
  vyctor_v: 'vyctorv',
}

/** The seven engine ids whose spelling is identical to their ui/manifest id. */
const IDENTITY_ENGINE_IDS: readonly string[] = [
  'abaddon',
  'braken',
  'halcyon',
  'helios',
  'pridewater',
  'tarsonis',
  'torus',
]

/** All 12 engine → ui entries (overrides + identities). */
const ENGINE_TO_UI: ReadonlyMap<string, string> = new Map<string, string>([
  ...Object.entries(ENGINE_TO_UI_OVERRIDES),
  ...IDENTITY_ENGINE_IDS.map((id) => [id, id] as const),
])

/** ui/manifest planet id → engine `PlanetId` (the inverse of {@link ENGINE_TO_UI}). */
const UI_TO_ENGINE: ReadonlyMap<string, string> = new Map(
  [...ENGINE_TO_UI].map(([engine, ui]) => [ui, engine]),
)

/** A frozen, iterable view of the id mapping — carried on `ProjectionIndex` for Stream C. */
export interface PlanetIdMapping {
  /** engine `PlanetId` → ui/manifest planet id (`undefined` on unknown). */
  toUi(engineId: string): string | undefined
  /** ui/manifest planet id → engine `PlanetId` (`undefined` on unknown). */
  toEngine(uiId: string): string | undefined
  /** All engine planet ids this mapping knows (the 12 base-game tiles), sorted. */
  readonly engineIds: readonly string[]
  /** All ui/manifest planet ids this mapping knows, sorted. */
  readonly uiIds: readonly string[]
}

/** ui/manifest planet id for an engine `PlanetId`, or `undefined` if not a known galaxy tile. */
export function engineToUiPlanetId(engineId: string): string | undefined {
  return ENGINE_TO_UI.get(engineId)
}

/** engine `PlanetId` for a ui/manifest planet id, or `undefined` if not a known galaxy tile. */
export function uiToEnginePlanetId(uiId: string): string | undefined {
  return UI_TO_ENGINE.get(uiId)
}

/** The shared mapping instance (immutable) consumed by the projection index. */
export const PLANET_ID_MAPPING: PlanetIdMapping = {
  toUi: engineToUiPlanetId,
  toEngine: uiToEnginePlanetId,
  engineIds: [...ENGINE_TO_UI.keys()].sort(),
  uiIds: [...UI_TO_ENGINE.keys()].sort(),
}
