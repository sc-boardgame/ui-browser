/**
 * A planet's own 3D body: the `World*.obj` variant its printed connectors select, with the
 * planet marker art textured onto the top face and a neutral dark material on the block
 * sides/bottom.
 *
 * This component is only the body, so it can be rendered by a surface that has no `PlanetState`
 * at all (a staged planet in hand has a ui id, an art path and printed connectors, and nothing
 * else).
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { loadCappedTexture } from '../../lib/cappedTexture'
import type { Direction } from '../../../engine/types'
import { worldModelUrl } from '../../constants'
import { STUB_MATERIAL_COLOR } from '../../sceneConstants'
import { useWorldModel } from '../useWorldModel'

export function PlanetModel({
  directions,
  faceArt,
  opacity = 1,
  modelUrl,
}: {
  /** The planet's PRINTED connector directions — picks the `World*.obj` variant. */
  directions: Direction[]
  /** The disc's marker texture (`Catalog.planetsMeta[uiId].faceArt`). */
  faceArt: string
  /** 0..1; defaults to 1 (opaque — the map's own render, unchanged). */
  opacity?: number
  /**
   * Overrides the model `directions` would select. Set only where the connectors cannot
   * identify the tile — Moria is ULRD like four other planets but needs the moon model. Left
   * undefined everywhere else, so `worldModelUrl` stays the rule and this the one exception.
   */
  modelUrl?: string
}) {
  const url = useMemo(() => modelUrl ?? worldModelUrl(directions), [modelUrl, directions])
  const { topGeo, restGeo } = useWorldModel(url)

  // --- top-face texture (owned per-instance; loaded + disposed here, StrictMode-safe) ---
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0 }),
    [],
  )
  useEffect(() => {
    // A drawn tile whose picture isn't ready yet stays dark.
    material.color.set(faceArt ? '#ffffff' : STUB_MATERIAL_COLOR)
    if (!faceArt) return
    let disposed = false
    let texture: THREE.Texture | null = null
    // Capped, not raw: this repo's committed art is scanned at print resolution and a texture
    // costs `w * h * 4` bytes on the GPU whatever its file size. See
    // `scene/lib/cappedTexture.ts` for the measured figures and the Android context loss they
    // caused. Same callback timing and same ownership as the `TextureLoader` pair this replaced.
    loadCappedTexture(faceArt, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      texture = tex
      material.map = tex
      material.needsUpdate = true
    })
    return () => {
      disposed = true
      if (texture) {
        material.map = null
        texture.dispose()
      }
    }
  }, [faceArt, material])
  useEffect(() => () => material.dispose(), [material])
  // `transparent` is derived from `opacity` rather than being its own prop, so a caller can never
  // set one without the other — the same coupling `UnitModel`'s own `opacity` prop has.
  useEffect(() => {
    material.opacity = opacity
    material.transparent = opacity < 1
    material.needsUpdate = true
  }, [material, opacity])

  return (
    <>
      {/* textured disc top (+ stub tops) */}
      <mesh geometry={topGeo} material={material} />
      {/* block sides / bottom: neutral dark */}
      <mesh geometry={restGeo}>
        <meshStandardMaterial
          color={STUB_MATERIAL_COLOR}
          roughness={0.9}
          metalness={0.05}
          transparent={opacity < 1}
          opacity={opacity}
        />
      </mesh>
    </>
  )
}
