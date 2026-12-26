/**
 * Hand-verified per-(planet, area) resource-card art manifest (live-testing bug fix, Bug C —
 * mirrors `planetManifest.ts`'s precedent: a hand-authored table + a colocated on-disk
 * cross-check test, `resourceArtManifest.test.ts`).
 *
 * This manifest is NOT affected by the `src/scene/map/areas.ts` `CENTROIDS` index-transposition
 * bug fixed alongside it.
 */

export interface ResourceArtEntry {
  /** ui/manifest planet id (`PLANET_MANIFEST`'s id, e.g. `antigaprime`). */
  uiPlanetId: string
  /** 0-based area index — matches the engine's `AreaResourceCardId.areaIndex`. */
  areaIndex: number
  /** Source basename under `../assets/main/shared/cards/Resources/`, no extension, no
   *  `_depleted` suffix (e.g. `"Antiga Prime 1"`, `"Abaddon"`). */
  sourceBaseName: string
}

// Verified 2026-07-21 (see header) against rulesEngine's CatalogFixtures.resourceCards().
export const RESOURCE_ART_ENTRIES: readonly ResourceArtEntry[] = [
  { uiPlanetId: 'abaddon', areaIndex: 0, sourceBaseName: 'Abaddon' },

  { uiPlanetId: 'antigaprime', areaIndex: 0, sourceBaseName: 'Antiga Prime 2' }, // GAS, 2
  { uiPlanetId: 'antigaprime', areaIndex: 2, sourceBaseName: 'Antiga Prime 1' }, // MINERAL, 2

  { uiPlanetId: 'bhekarro', areaIndex: 0, sourceBaseName: 'Bhekar Ro 2' }, // MINERAL, 2
  { uiPlanetId: 'bhekarro', areaIndex: 1, sourceBaseName: 'Bhekar Ro 3' }, // GAS, 3
  { uiPlanetId: 'bhekarro', areaIndex: 2, sourceBaseName: 'Bhekar Ro 1' }, // MINERAL, 1

  { uiPlanetId: 'braken', areaIndex: 1, sourceBaseName: 'Braken 2' }, // GAS, 2
  { uiPlanetId: 'braken', areaIndex: 2, sourceBaseName: 'Braken 1' }, // MINERAL, 1

  { uiPlanetId: 'chausara', areaIndex: 1, sourceBaseName: 'Chau Sara 2' }, // GAS, 1
  { uiPlanetId: 'chausara', areaIndex: 2, sourceBaseName: 'Chau Sara 1' }, // MINERAL, 2

  // Dylar IV: areas 1 and 3 are a benign tie (both MINERAL/2) — assignment arbitrary (see header).
  { uiPlanetId: 'dylariv', areaIndex: 1, sourceBaseName: 'Dylar IV 1' }, // MINERAL, 2
  { uiPlanetId: 'dylariv', areaIndex: 2, sourceBaseName: 'Dylar IV 2' }, // GAS, 2
  { uiPlanetId: 'dylariv', areaIndex: 3, sourceBaseName: 'Dylar IV 3' }, // MINERAL, 2

  { uiPlanetId: 'halcyon', areaIndex: 1, sourceBaseName: 'Halcyon 2' }, // GAS, 1
  { uiPlanetId: 'halcyon', areaIndex: 2, sourceBaseName: 'Halcyon 1' }, // MINERAL, 2

  { uiPlanetId: 'helios', areaIndex: 0, sourceBaseName: 'Helios 1' }, // MINERAL, 2
  { uiPlanetId: 'helios', areaIndex: 2, sourceBaseName: 'Helios 2' }, // GAS, 1

  // Engine area types (CatalogFixtures.java): area 0 = MINERAL 3, area 1 = GAS 2, area 2 =
  // MINERAL 1 — so area 0 must use 'Pridewater 2' and area 1 must use 'Pridewater 3'.
  { uiPlanetId: 'pridewater', areaIndex: 0, sourceBaseName: 'Pridewater 2' }, // MINERAL, 3
  { uiPlanetId: 'pridewater', areaIndex: 1, sourceBaseName: 'Pridewater 3' }, // GAS, 2
  { uiPlanetId: 'pridewater', areaIndex: 2, sourceBaseName: 'Pridewater 1' }, // MINERAL, 1

  { uiPlanetId: 'tarsonis', areaIndex: 1, sourceBaseName: 'Tarsonis 2' }, // GAS, 2
  { uiPlanetId: 'tarsonis', areaIndex: 2, sourceBaseName: 'Tarsonis 1' }, // MINERAL, 2

  // Torus: areas 0 and 2 are a benign tie (both MINERAL/1) — assignment arbitrary (see header).
  { uiPlanetId: 'torus', areaIndex: 0, sourceBaseName: 'Torus 1' }, // MINERAL, 1
  { uiPlanetId: 'torus', areaIndex: 1, sourceBaseName: 'Torus 2' }, // GAS, 2
  { uiPlanetId: 'torus', areaIndex: 2, sourceBaseName: 'Torus 3' }, // MINERAL, 1

  { uiPlanetId: 'vyctorv', areaIndex: 1, sourceBaseName: 'Vyctor V' }, // GAS, 1

  // ── The Brood War planets, verified 2026-08-23 ──
  // ⚠ THE FILE NUMBER IS NOT THE AREA INDEX HERE EITHER, and Moria is the sharpest example yet:
  // its four files land on areas 3, 0, 1, 2 in that order.
  { uiPlanetId: 'avernusstation', areaIndex: 0, sourceBaseName: 'Avernus Station 2' }, // GAS, 3
  { uiPlanetId: 'avernusstation', areaIndex: 2, sourceBaseName: 'Avernus Station 1' }, // MINERAL, 1

  { uiPlanetId: 'gehennastation', areaIndex: 1, sourceBaseName: 'Gehenna Station 2' }, // GAS, 2
  { uiPlanetId: 'gehennastation', areaIndex: 2, sourceBaseName: 'Gehenna Station 1' }, // MINERAL, 2

  { uiPlanetId: 'hydrax', areaIndex: 0, sourceBaseName: 'Hydrax 1' }, // MINERAL, 2
  { uiPlanetId: 'hydrax', areaIndex: 2, sourceBaseName: 'Hydrax 2' }, // GAS, 3

  { uiPlanetId: 'moria', areaIndex: 0, sourceBaseName: 'Moria 2' }, // GAS, 1
  { uiPlanetId: 'moria', areaIndex: 1, sourceBaseName: 'Moria 3' }, // MINERAL, 1
  { uiPlanetId: 'moria', areaIndex: 2, sourceBaseName: 'Moria 4' }, // GAS, 2
  { uiPlanetId: 'moria', areaIndex: 3, sourceBaseName: 'Moria 1' }, // MINERAL, 2

  { uiPlanetId: 'paladinobelt', areaIndex: 0, sourceBaseName: 'Paladino Belt 1' }, // MINERAL, 1
  { uiPlanetId: 'paladinobelt', areaIndex: 2, sourceBaseName: 'Paladino Belt 2' }, // MINERAL, 2

  // Erebus Station is deliberately absent and is NOT a gap: it has no resource areas at all.
  // `GalaxyFixtures.resourceCards` emits no row for it, and the card set on disk has no "Erebus
  // Station *.jpg" to match — the two agree.
] as const

const BY_PLANET_AREA: ReadonlyMap<string, ResourceArtEntry> = new Map(
  RESOURCE_ART_ENTRIES.map((e) => [`${e.uiPlanetId}|${e.areaIndex}`, e]),
)

/** URL-safe slug for a source basename (`"Antiga Prime 1"` -> `"antiga-prime-1"`). */
export function resourceArtSlug(sourceBaseName: string): string {
  return sourceBaseName.toLowerCase().replace(/\s+/g, '-')
}

/** The public asset path `scripts/prep-assets.mjs` copies a resource card to. */
export function resourceArtPath(sourceBaseName: string, depleted: boolean): string {
  const slug = resourceArtSlug(sourceBaseName)
  return `/assets/resources/cards/${slug}${depleted ? '-depleted' : ''}.jpg`
}

/**
 * `(uiPlanetId, areaIndex) -> art path` (honoring `depleted`), or `undefined` when this
 * (planetId, areaIndex) pair isn't one of the 26 hand-verified real resource cards — degrade,
 * never guess (the caller falls back to the crystal/gas blank).
 */
export function resourceCardArt(
  uiPlanetId: string,
  areaIndex: number,
  depleted: boolean,
): string | undefined {
  const entry = BY_PLANET_AREA.get(`${uiPlanetId}|${areaIndex}`)
  if (!entry) return undefined
  return resourceArtPath(entry.sourceBaseName, depleted)
}
