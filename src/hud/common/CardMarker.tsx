/**
 * A flat, ground-lying, round-cornered card showing a whole CARD face at its own printed
 * aspect — the parked technology's renderer.
 *
 * This component's own code and its `rotationY`/`width` defaults are unchanged by that —
 * comment-only.
 */
import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { loadCappedTexture } from '../../scene/lib/cappedTexture'
import { UNIT_MODEL_HEIGHT } from '../../scene/sceneConstants'
import { CARD_ASPECT } from './cardGeometry'
import { ROUNDED_CARD_FACE } from './roundedCard'

/**
 * A parked technology card's on-screen WIDTH (world units) before `stagingModelScale` is
 * applied. Sized off the same `UNIT_MODEL_HEIGHT` reference `WORKER_MARKER_WIDTH` uses, so the
 * two flat families are proportioned against one number rather than two independently-tuned
 * ones.
 */
const CARD_MARKER_WIDTH = UNIT_MODEL_HEIGHT * 1.1

/**
 * The card texture's anisotropic filtering level.
 *
 * 16 is the conventional real-hardware ceiling (most desktop and modern mobile GPUs report 16 as
 * `MAX_TEXTURE_MAX_ANISOTROPY_EXT`); anything a device supports less of clamps down for free per
 * the paragraph above, so this never regresses a lower-end device relative to a live query
 * either.
 */
const CARD_MARKER_ANISOTROPY = 16

export function CardMarker({
  textureUrl,
  fallbackColor,
  position,
  rotationY = 0,
  width: widthProp,
}: {
  textureUrl: string | null
  fallbackColor: string
  position?: [number, number, number]
  /**
   * Radians around Y, applied on top of the fixed ground-lying pose below. The combat viewport
   * uses it so a card on the opponent's side of the board reads the same way "up-screen" as a
   * card on the viewer's own side.
   */
  rotationY?: number
  /**
   * World-space WIDTH override, in the same units as `position`. `CombatCardSlots.tsx` passes
   * `slot.half[0] * 2`, so a placed card is sized from the SAME slot the
   * empty-outline/drop-hit-test footprint already uses, instead of this component's own private
   * constant.
   */
  width?: number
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
    // Capped, not raw: this repo's committed art is scanned at print resolution and a texture
    // costs `w * h * 4` bytes on the GPU whatever its file size. See
    // `scene/lib/cappedTexture.ts` for the measured figures and the Android context loss they
    // caused. Same callback timing and same ownership as the `TextureLoader` pair this replaced.
    loadCappedTexture(textureUrl, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = CARD_MARKER_ANISOTROPY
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

  const width = widthProp ?? CARD_MARKER_WIDTH
  const height = width / aspect

  return (
    <group position={position} rotation={[-Math.PI / 2, rotationY, 0]}>
      <mesh geometry={ROUNDED_CARD_FACE} material={material} scale={[width, height, 1]} />
    </group>
  )
}
