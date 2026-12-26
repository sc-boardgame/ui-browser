/**
 * The light rig every HUD canvas that frames a game PIECE uses — an ambient fill plus one key
 * directional, matching the emphasis `<UnitModel>`'s solid (untextured) material needs to read
 * its silhouette.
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
