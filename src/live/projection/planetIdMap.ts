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
 * The 12 base-game engine planets are the real galaxy tiles from
 * `rulesEngine/.../catalog/CatalogFixtures.java` `planets()`; all six Brood War ones
 * (catalog schemaVersion 65, availability `BROOD_WAR_ONLY`) bring the total to 18.
 * `planetIdMap.test.ts` cross-checks every one of them against `PLANET_MANIFEST`
 * (directions + areaCount), pinning the engine-`Side` ↔ ui-`Direction` convention
 * (NORTH→U, EAST→R, SOUTH→D, WEST→L) forever.
 *
 * [Iteration 17] Five of the 6 Brood War tiles needed no new hand-authored geometry: their marker
 * filenames already encode directions and area count (`avernusstation-ULR-3.jpg` and friends),
 * `PLANET_MANIFEST` already carried them from iteration 2, and the engine's own
 * `PlanetDef.areas`/`connectorSides` agree with every one of those filenames exactly — checked
 * against a schema-65 catalog export, not assumed.
 *
 * **Moria was the sixth, and is now mapped too.** It had been left out deliberately rather than
 * half-done: it is a 4-area disc PLUS a moon as area index 4 (engine: 5 areas, area 4
 * `FLYING_ONLY`, 1 conquest point, and the only one of the five with no resource card — exactly
 * what the printed tile shows), and mapping the id alone would have rendered it as an ordinary
 * 4-area ULRD planet, silently losing that fifth area. The three things it was waiting on now
 * all exist, so the id is safe to map:
 *
 *   1. a model seam that is not `directions` — `PlanetManifestEntry.modelUrl`, plumbed through
 *      `projectView` → `PlanetState.modelUrl` → `PlanetModel`, since Moria's ULRD connectors are
 *      shared with Torus, Helios, Hydrax and Paladino Belt and cannot pick the moon model;
 *   2. `AreaCount` (`engine/types.ts`) now admits `5`;
 *   3. a 5th snappoint at the moon — `CENTROIDS[5]` in `scene/map/areas.ts`, an ABSOLUTE
 *      planet-local point (the moon is not a wedge, so it bypasses `AREA_SNAP_RADIUS_FRAC`).
 *
 * Measurements and evidence: docs/agents/tasks/iteration17/02-assets-and-manifests.md §3.3.
 *
 * Lookups NEVER throw — an unknown id yields `undefined`, matching the "degrade, don't crash"
 * discipline the whole projection layer follows (mirrors `core`'s `CatalogIndex`).
 */

/** engine `PlanetId` → ui/manifest planet id. The only entries that differ are listed; the
 *  identity-spelled nine are derived below so the table stays short and obviously complete. */
const ENGINE_TO_UI_OVERRIDES: Readonly<Record<string, string>> = {
  antiga_prime: 'antigaprime',
  bhekar_ro: 'bhekarro',
  chau_sara: 'chausara',
  dylar_iv: 'dylariv',
  vyctor_v: 'vyctorv',
  // Brood War (catalog schemaVersion 65). Four of the six are multi-word and so need an entry;
  // `hydrax` and `moria` are single words and live in the identity list below.
  avernus_station: 'avernusstation',
  erebus_station: 'erebusstation',
  gehenna_station: 'gehennastation',
  paladino_belt: 'paladinobelt',
}

/** The engine ids whose spelling is identical to their ui/manifest id. */
const IDENTITY_ENGINE_IDS: readonly string[] = [
  'abaddon',
  'braken',
  'halcyon',
  'helios',
  'pridewater',
  'tarsonis',
  'torus',
  // Brood War.
  'hydrax',
  'moria',
]

/** All 18 engine → ui entries (overrides + identities). */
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
  /** All engine planet ids this mapping knows (12 base-game + 6 Brood War tiles), sorted. */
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
