/**
 * The ui id for one base marker — pure, colocated-tested [sc-boardgame/ui-browser#32].
 *
 * A base used to have no addressable id of its own: `BaseMarker.tsx`'s header said so outright
 * (*"a base has no addressable id … `BaseId` isn't projected"*), and every consumer therefore
 * addressed a base by its PLANET — `handleBaseClick(planetId)`, `ProjectionIndex.baseIdByUiPlanet`,
 * a `'base'` drag whose `entityId` was the planet id. That works only while a planet can hold at
 * most one base, which is not true: a planet holds one base per AREA, and issue #32 is exactly the
 * case of two players each holding one on the same planet.
 *
 * So each projected base now carries its own id, built here. Composed from `(planet, areaIndex)`
 * rather than the wire `BaseId`'s `(owner, index)` because the RENDER side is what has to mint it:
 * `Planet.tsx` knows which area it is drawing a marker in, and a marker's identity on screen is its
 * position, not the owner's internal token index. One base per area makes that unique.
 *
 * Like `resourceCardIdByUiId`'s own ids, this ENCODES its parts but is never parsed back — a
 * `PlanetId` is caller-supplied and not delimiter-safe. Resolve through
 * `ProjectionIndex.baseIdByUiBase` instead.
 */

/** `(planet, areaIndex) -> ui base id`. `areaIndex` defaults to 0 for a base with no projected
 *  area (mock fixtures), matching every render call site's own `?? 0` fallback so the id a marker
 *  is drawn under always matches the id it was minted with. */
export function uiBaseId(planetId: string, areaIndex: number | undefined): string {
  return `base-${planetId}-a${areaIndex ?? 0}`
}
