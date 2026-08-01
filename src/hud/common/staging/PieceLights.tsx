/**
 * The light rig every HUD canvas that frames a game PIECE uses — an ambient fill plus one key
 * directional, matching the emphasis `<UnitModel>`'s solid (untextured) material needs to read its
 * silhouette.
 *
 * Moved here VERBATIM from `hud/build/buildModels.tsx`'s `BuildLights` (same three lights, same
 * intensities, same positions — no re-tuning) as part of the Setup/Build staging extraction: the
 * Setup staging area needs the same rig, and a light rig that lives inside one feature is a rig the
 * next feature copies. `hud/build/StagingCanvas.tsx` (the build parking canvas) and
 * `hud/common/staging/StagingTile.tsx` (every per-tile mini canvas, on both surfaces) are its two
 * call sites — the same two it already had, one of them now shared.
 */
export function PieceLights() {
  return (
    <>
      <ambientLight intensity={0.85} />
      <directionalLight position={[3, 5, 4]} intensity={1.1} />
      <directionalLight position={[-3, 2, -2]} intensity={0.35} />
    </>
  )
}
