/**
 * Hand-verified per-(planet, area) resource-card art manifest (live-testing bug fix, Bug C —
 * mirrors `planetManifest.ts`'s precedent: a hand-authored table + a colocated on-disk
 * cross-check test, `resourceArtManifest.test.ts`).
 *
 * Source: `../assets/main/shared/cards/Resources/` — name-keyed files, `<Planet Name>[ <n>].jpg`
 * + a `_depleted` sibling for every one (`<Planet Name>[ <n>]_depleted.jpg`). A single-resource
 * planet's file carries NO trailing number (`Abaddon.jpg`, `Vyctor V.jpg`); a multi-resource
 * planet's files are numbered `1..k` for its `k` real resource cards (`Antiga Prime 1.jpg`,
 * `Antiga Prime 2.jpg`, …).
 *
 * VERIFIED BY HAND (every file below was actually opened, its resource TYPE — "MINERAL DEPOSIT"
 * (blue) vs. "VESPENE GAS POCKET" (green) — and printed CAPACITY number read, then matched
 * against `rulesEngine`'s `CatalogFixtures.resourceCards()` — the authoritative `(planetId,
 * areaIndex, ResourceType, capacity)` table):
 *
 * - **The file-number ↔ areaIndex correspondence is NOT a single derivable rule** — it does NOT
 *   consistently follow ascending/descending area index, nor ascending/descending capacity value
 *   (initially hypothesized from Bhekar Ro/Pridewater's apparently-ascending-by-value order, but
 *   refuted by Chau Sara, whose file 1 = MINERAL/2 and file 2 = GAS/1 — DESCENDING). Every entry
 *   below was therefore resolved by matching each file's OWN (type, capacity) reading against
 *   that planet's catalog entries directly, not by applying a formula. This is consistent with
 *   the numbering being an artifact of the physical component set's original print order, not a
 *   designed convention.
 * - **Two planets have a benign tie**: Dylar IV (areas 1 and 3 are both MINERAL/2) and Torus
 *   (areas 0 and 2 are both MINERAL/1). Their two tied files are visually and functionally
 *   IDENTICAL (same type, same capacity, same flavor art style) — which specific file is
 *   recorded against which areaIndex is arbitrary (assigned in ascending area-index order below)
 *   and has no observable effect (a swap would be imperceptible).
 * - **Single-resource planets have no numeric suffix** (Abaddon, Vyctor V) — matches the on-disk
 *   naming exactly, confirmed by `ls`.
 * - **The Brood War planets are recorded now — that gap is CLOSED.** [2026-08-23] Maintainer:
 *   *"It looks like the resource cards for the new planets are not properly hooked up"*, then
 *   *"it does not show the correct assets for moria in resource overview"*. Exactly the symptom
 *   this file's own note predicted: with no entry, `resourceCardArt` returns `undefined` and
 *   `projectView.ts` falls back to `RESOURCE_BLANK_ART[type]`, so every Brood War area showed a
 *   generic mineral/gas card instead of its printed one. Avernus Station, Gehenna Station, Hydrax,
 *   Moria and Paladino Belt are all recorded below, resolved one card at a time by the method this
 *   header prescribes rather than by the file numbers.
 *
 *   ⚠ Two corrections to what the old note claimed. It said **six** BW planets had cards on disk;
 *   there are **five**. Erebus Station has no resource areas in `GalaxyFixtures.resourceCards()`
 *   and no card art on disk — it is not an outstanding gap, it is a planet with nothing to record,
 *   and the entry list says so where a future reader will look. `typhon` stays out permanently for
 *   the separate, still-true reason: it is not a galaxy tile in either ruleset.
 * - **Depleted variants**: every file has a verified `_depleted` sibling (spot-checked
 *   `Bhekar Ro 2_depleted.jpg` — same MINERAL/2 art with a yellow "PARTIALLY DEPLETED RESOURCE"
 *   overlay replacing the normal deposit readout); the naming is uniform, so `resourceArtPath`
 *   derives it rather than recording it per entry.
 *
 * [Cross-check, doc .../iteration5/07 §B1 cross-check (a)] This manifest is NOT affected by the
 * `src/scene/map/areas.ts` `CENTROIDS` index-transposition bug fixed alongside it. That bug is a
 * pure SCREEN-GEOMETRY error (which on-disc wedge an `areaIndex` renders at); this manifest never
 * touches screen geometry at all — every entry above was resolved by matching a card image's own
 * printed (type, capacity) directly against `rulesEngine`'s `CatalogFixtures.resourceCards()` (a
 * `(planetId, areaIndex, type, capacity)` table keyed the same way the ENGINE keys `areaIndex`,
 * independent of how the UI happens to draw that area). Re-verified 2026-07-26 for Torus and
 * Pridewater (the two planets with the most area-index churn in this file's history) against
 * `docs/data/planets.csv` — both still match. No entry needed changing.
 *
 * Public layout (a NEW namespace, deliberately not reusing the mock catalog's flat
 * `public/assets/resources/<slug>.jpg` files — those stay untouched, see `scripts/prep-assets.mjs`'s
 * pre-existing `RESOURCE_FILES`): `/assets/resources/cards/<slug>.jpg` /
 * `/assets/resources/cards/<slug>-depleted.jpg`, `slug` being the source basename lowercased with
 * spaces turned to hyphens (`"Antiga Prime 1"` -> `"antiga-prime-1"`).
 *
 * Keyed by the ui/manifest planet id (`PLANET_MANIFEST`'s ids, e.g. `antigaprime`) — the SAME id
 * `projectView.ts` already resolves engine `PlanetId`s to before this lookup runs (via
 * `engineToUiPlanetId`), so this manifest doesn't need its own engine-id table.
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

  // [Bug fix] Areas 0/1 previously pointed at the wrong files (the two Pridewater filenames do NOT
  // encode type/value): verified by opening each JPG — 'Pridewater 1' = MINERAL 1, 'Pridewater 2' =
  // MINERAL 3, 'Pridewater 3' = GAS 2 ("VESPENE GAS POCKET"). Engine area types (CatalogFixtures.java):
  // area 0 = MINERAL 3, area 1 = GAS 2, area 2 = MINERAL 1 — so area 0 must use 'Pridewater 2' and
  // area 1 must use 'Pridewater 3'. (Before, area 0 showed the GAS art and area 1 the MINERAL-3 art,
  // so the gas field appeared under mineral and the 3× mineral field under gas.)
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

  // ── The Brood War planets, verified 2026-08-23 (maintainer: *"It looks like the resource cards
  //    for the new planets are not properly hooked up"* / *"it does not show the correct assets for
  //    moria in resource overview"*). Resolved by the SAME method as every entry above — each JPG
  //    opened, its own printed type ("MINERAL DEPOSIT" blue / "VESPENE GAS POCKET" green) and
  //    capacity number read, then matched against `GalaxyFixtures.resourceCards()`'s
  //    `(planetId, areaIndex, ResourceType, capacity)` rows for that planet.
  //
  //    ⚠ THE FILE NUMBER IS NOT THE AREA INDEX HERE EITHER, and Moria is the sharpest example yet:
  //    its four files land on areas 3, 0, 1, 2 in that order. Reading the numbers as area indices
  //    would have put the wrong art on all four of its cards while looking entirely plausible.
  //    There are no ties in this set — within each planet every card differs in type or capacity —
  //    so unlike Dylar IV/Torus above, every assignment below is forced, not arbitrary.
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
  // `GalaxyFixtures.resourceCards()` emits no row for it, and the card set on disk has no
  // "Erebus Station *.jpg" to match — the two agree. (This file's header previously listed it
  // among six BW planets whose "printed resource cards DO exist on disk"; that was wrong on both
  // counts and is corrected above.)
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
export function resourceCardArt(uiPlanetId: string, areaIndex: number, depleted: boolean): string | undefined {
  const entry = BY_PLANET_AREA.get(`${uiPlanetId}|${areaIndex}`)
  if (!entry) return undefined
  return resourceArtPath(entry.sourceBaseName, depleted)
}
