/**
 * A flat, ground-lying quad showing a whole CARD face at its own printed aspect — the parked
 * technology's renderer.
 *
 * **[Iteration 8, doc 05 §2] Moved verbatim from `hud/build/buildModels.tsx`**, exported, so the
 * combat viewport's placed cards (doc 03 §3) can reuse the same renderer rather than forking it.
 * Gains exactly one new prop, `rotationY` (default `0`, so `buildModels.tsx`'s call site — which
 * passes nothing — is byte-identical to before the move).
 *
 * **Why not `PackedMarker` on `square.obj`, which is what shipped** (reported live: *"they are
 * displayed upside down and cropped in the staging area — looks like zoomed in on the card, the
 * card is not fully visible"*). That path is correct for the module/base/building marker families
 * and wrong for a card, for a reason specific to the model: `square.obj` is authored with a PACKED
 * UV — its top and bottom geometric faces each map to one HALF of a front-over-back marker scan
 * (see `useBaseMarkerModel.ts`'s header, which is why that hook deliberately preserves the authored
 * `uv` rather than reassigning a full-bleed one). Painting a whole-card image onto it therefore
 * shows one half of the card, stretched from the card's tall 1354×2089 shape onto a square face —
 * exactly the reported "zoomed in and cropped" — with its orientation decided by the marker UV, not
 * by the card. A technology card is not a two-sided token: it is one full-bleed image, so it needs
 * a full-bleed quad, which is what this is.
 *
 * The transform mirrors `buildModels.tsx`'s `WorkerMarker` exactly (`rotation={[-Math.PI / 2, 0,
 * 0]}` when `rotationY` is left at its default `0`, so the quad lies on the ground plane and the
 * texture's top edge points AWAY from the camera — i.e. up the screen under the Staging camera's
 * top-down view). `MeshBasicMaterial`, like `WorkerMarker` and unlike `PackedMarker`'s lit
 * `MeshStandardMaterial`: printed rules text should read at full contrast rather than being shaded
 * by the rig. Texture loading follows the same load/dispose-on-unmount-or-url-change effect every
 * other texture consumer here uses.
 */
import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { UNIT_MODEL_HEIGHT } from '../../scene/sceneConstants'
import { CARD_ASPECT } from './cardGeometry'

/** A parked technology card's on-screen WIDTH (world units) before `stagingModelScale` is applied.
 *  Sized off the same `UNIT_MODEL_HEIGHT` reference `WORKER_MARKER_WIDTH` uses, so the two flat
 *  families are proportioned against one number rather than two independently-tuned ones. Height is
 *  derived from the loaded texture's own aspect (falling back to the printed `CARD_ASPECT`), never
 *  assumed square. */
const CARD_MARKER_WIDTH = UNIT_MODEL_HEIGHT * 1.1

export function CardMarker({
  textureUrl,
  fallbackColor,
  position,
  rotationY = 0,
}: {
  textureUrl: string | null
  fallbackColor: string
  position?: [number, number, number]
  /** [Iteration 8, doc 05 §2] Radians around Y, applied on top of the fixed ground-lying pose below.
   *  Defaults to `0` — the build overlay's shipped, unrotated orientation — so a caller that never
   *  passes it (i.e. every existing `buildModels.tsx` call site) is byte-identical to before this
   *  prop existed. The combat viewport uses it so a card on the opponent's side of the board reads
   *  the same way "up-screen" as a card on the viewer's own side. */
  rotationY?: number
}) {
  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: fallbackColor }),
    // Deliberately not re-created when `fallbackColor` changes after mount — mirrors
    // `PackedMarker`'s own identical choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  // width / height. Starts at the PRINTED card ratio so an un-loaded (or art-less) card is already
  // card-shaped rather than briefly square; corrected to the real image's own ratio once loaded.
  const [aspect, setAspect] = useState(1 / CARD_ASPECT)

  useEffect(() => {
    if (!textureUrl) return
    let disposed = false
    let texture: THREE.Texture | null = null
    const loader = new THREE.TextureLoader()
    loader.load(textureUrl, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      texture = tex
      material.map = tex
      material.color.set('#ffffff')
      material.needsUpdate = true
      const { width, height } = tex.image as { width: number; height: number }
      if (width > 0 && height > 0) setAspect(width / height)
    })
    return () => {
      disposed = true
      if (texture) {
        material.map = null
        texture.dispose()
      }
      material.color.set(fallbackColor)
      material.needsUpdate = true
    }
  }, [textureUrl, material, fallbackColor])
  useEffect(() => () => material.dispose(), [material])

  const width = CARD_MARKER_WIDTH
  const height = width / aspect

  return (
    <group position={position} rotation={[-Math.PI / 2, rotationY, 0]}>
      <mesh material={material}>
        <planeGeometry args={[width, height]} />
      </mesh>
    </group>
  )
}
