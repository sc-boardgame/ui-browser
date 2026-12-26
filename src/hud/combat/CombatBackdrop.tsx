/** CombatBackdrop — **ONE** camera-facing image plane carrying the battle's 2D backdrop art. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { TEXTURE_BUDGET, loadCappedTexture } from '../../scene/lib/cappedTexture'
import { COMBAT_BACKDROP } from './combatLayout'
import { backdropCoverCrop, combatBackdropPlane } from './combatBackdropPlane'
import type { CombatSlotTable } from './combatTypes'

const BACKDROP_ANISOTROPY = 16

export interface CombatBackdropProps {
  /**
   * `null` for the flat-colour fallback (an unmapped planet/area, or a caller/test that never
   * supplies one); a URL once a per-(planet, area) backdrop image is resolved
   * (`combatBackdropArt.ts`).
   */
  textureUrl: string | null
  /** The battlefield geometry. Only `halfExtentX` is read — it sizes the pan-travel term of the
   *  plane's width (this file's header, "Coverage"). */
  table: CombatSlotTable
  /** `table.distance`, the SAME number `CombatCameraRig` puts the camera at
   *  — passed rather than re-derived so the backdrop and the camera cannot disagree about where the
   *  camera is, which is the one way this plane could end up in front of a unit. */
  distance: number
}

/** How much larger the plane has to be to still fill the window after the view moved by `shift`. */
function shiftCover(
  shift: readonly [number, number] | undefined,
  size: { width?: number; height?: number } | undefined,
): number {
  if (!shift || !size?.width || !size.height) return 1
  return 1 + 2 * Math.max(Math.abs(shift[0]) / size.width, Math.abs(shift[1]) / size.height)
}

export function CombatBackdrop({ textureUrl, table, distance }: CombatBackdropProps) {
  // Resize-only subscription (R3F updates `size` from its ResizeObserver, never per frame). Guarded
  // so a test that stubs `useThree` to a bare `{}` — the repo's common shallow mock — degrades to a
  // square frame instead of throwing.
  const size = useThree((s) => s.size) as { width?: number; height?: number } | undefined
  const aspect =
    size && Number.isFinite(size.width) && Number.isFinite(size.height) && (size.height ?? 0) > 0
      ? (size.width as number) / (size.height as number)
      : 1

  const plane = combatBackdropPlane(distance, aspect, table.halfExtentX, table.focus?.aimZ)
  const planeAspect = plane.width / plane.height

  const material = useMemo(
    () => new THREE.MeshBasicMaterial({ color: COMBAT_BACKDROP, side: THREE.DoubleSide }),
    [],
  )
  useEffect(() => () => material.dispose(), [material])

  // The loaded texture is held in a ref (the crop effect below mutates it) AND its aspect in state
  // (that is what has to re-run the crop) — `CardMarker.tsx`'s own `setAspect`-on-load shape.
  const textureRef = useRef<THREE.Texture | null>(null)
  const [imageAspect, setImageAspect] = useState<number | null>(null)

  // The seam. While `textureUrl` is null this effect's body never runs and `THREE.TextureLoader`
  // is never constructed — `CombatBackdrop.test.tsx` asserts exactly that.
  useEffect(() => {
    if (!textureUrl) return
    let disposed = false
    let texture: THREE.Texture | null = null
    // Capped, not raw: this repo's committed art is scanned at print resolution and a texture
    // costs `w * h * 4` bytes on the GPU whatever its file size. See
    // `scene/lib/cappedTexture.ts` for the measured figures and the Android context loss they
    // caused.
    loadCappedTexture(
      textureUrl,
      (tex) => {
        if (disposed) {
          tex.dispose()
          return
        }
        tex.colorSpace = THREE.SRGBColorSpace
        tex.anisotropy = BACKDROP_ANISOTROPY
        texture = tex
        textureRef.current = tex
        material.map = tex
        material.color.set('#ffffff')
        material.needsUpdate = true
        const image = tex.image as { width?: number; height?: number } | null
        const w = image?.width ?? 0
        const h = image?.height ?? 0
        setImageAspect(w > 0 && h > 0 ? w / h : null)
      },
      { budget: TEXTURE_BUDGET.fullscreen },
    )
    return () => {
      disposed = true
      textureRef.current = null
      setImageAspect(null)
      if (texture) {
        material.map = null
        texture.dispose()
      }
      material.color.set(COMBAT_BACKDROP)
      material.needsUpdate = true
    }
  }, [textureUrl, material])

  // Cover-crop, re-applied whenever the image OR the plane's aspect changes — the latter is what
  // keeps the picture un-stretched across a window resize. No `needsUpdate` on the texture: THREE
  // recomputes a texture's UV matrix from `repeat`/`offset` every frame while `matrixAutoUpdate` is
  // on (the default), and `needsUpdate` would pointlessly re-upload the image.
  useEffect(() => {
    const texture = textureRef.current
    if (!texture) return
    const { repeat, offset } = backdropCoverCrop(imageAspect ?? planeAspect, planeAspect)
    texture.repeat.set(repeat[0], repeat[1])
    texture.offset.set(offset[0], offset[1])
  }, [imageAspect, planeAspect])

  return (
    <mesh
      position={plane.position}
      rotation={[plane.rotationX, 0, 0]}
      scale={shiftCover(table.focus?.shift, size)}
      material={material}
    >
      <planeGeometry args={[plane.width, plane.height]} />
    </mesh>
  )
}
