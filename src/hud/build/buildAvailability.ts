/**
 * The build modal's unit-AVAILABILITY decision — pure, colocated-tested, and the fix for a live
 * defect: the Building modal used to render `Catalog.buildTracks[race]` directly (see
 * `BuildOverlay.tsx`'s old `const tracks = catalog.buildTracks[race] ?? []`), which is the
 * STATIC, catalog-wide roster of every unit every level of a track ever unlocks — the same for
 * every player of that race, regardless of what any one player has actually built. In live play
 * this meant every track showed every unit, always, as though every building were already at its
 * max level (typically 3) — reported from live use as "the available units are not correct, it
 * always shows ALL units and all buildings at level 3."
 *
 * The real per-player state (which level each of the player's three building tracks has reached)
 * genuinely IS on the wire — the engine's own `Player.buildingLevels` (`PMap<BuildingType,
 * Integer>`) is present verbatim on your own player record in every `PlayerView`
 * (`rulesEngine/docs/api-reference.md` §7/§8.3 — nothing about your own player is redacted except
 * hands/decks). `projectView.ts`'s `projectLocalPlayer` now projects it onto
 * `LocalPlayerState.buildingLevels`; this module is the ONE place that combines it with the
 * static `BuildingTrack[]` roster to answer "what can THIS player currently build" — never a
 * client-side rule about resources/legality (hookup guide §3.1), purely a display filter over
 * real server-provided facts, the same category of thing as `resourceSummary`'s aggregation
 * (hookup guide §2.5, option 1).
 *
 * A track whose building hasn't been purchased AT ALL (no entry in `buildingLevels`, or an
 * explicit 0) is NOT dropped from the result — its tab still needs to render (the building's name
 * is always known, per `BuildingTrack.buildingName`) — only its `units` empties out, which
 * `BuildingModal`'s existing "This track builds no units" fallback already renders correctly.
 */
import type { BuildingLevels, BuildingTrack } from '../../engine/types'

/** `tracks` (the STATIC per-race roster) filtered down to `buildingLevels` (one player's REAL
 *  per-track progress) — each returned track keeps its `track`/`buildingName`, but `units` is cut
 *  to only the entries whose unlocking level is `<=` that track's built level. A track with no
 *  entry in `buildingLevels` (never purchased) built-levels to 0, so every one of its units is
 *  filtered out — never "as if built to max level," the bug this closes. Total: never throws,
 *  degrades an out-of-range/negative level to "no units" rather than guessing.
 */
export function availableBuildTracks(
  tracks: readonly BuildingTrack[],
  buildingLevels: BuildingLevels,
): BuildingTrack[] {
  return tracks.map((track) => {
    const builtLevel = buildingLevels[track.track] ?? 0
    return { ...track, units: track.units.filter((unit) => unit.level <= builtLevel) }
  })
}
