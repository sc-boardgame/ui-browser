/**
 * The ui id for one base marker — pure, colocated-tested [sc-boardgame/ui-browser#32].
 *
 * That works only while a planet can hold at most one base, which is not true: a planet holds
 * one base per AREA, and issue #32 is exactly the case of two players each holding one on the
 * same planet.
 *
 * Like `resourceCardIdByUiId`'s own ids, this ENCODES its parts but is never parsed back — a
 * `PlanetId` is caller-supplied and not delimiter-safe.
 */

/** `(planet, areaIndex) -> ui base id`. `areaIndex` defaults to 0 for a base with no projected
 *  area (mock fixtures), matching every render call site's own `?? 0` fallback so the id a marker
 *  is drawn under always matches the id it was minted with. */
export function uiBaseId(planetId: string, areaIndex: number | undefined): string {
  return `base-${planetId}-a${areaIndex ?? 0}`
}
