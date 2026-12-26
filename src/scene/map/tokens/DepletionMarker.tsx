/**
 * A planet AREA's depletion marker [, R-C] — a `<Planet>` child, rendered per-area (not
 * per-planet) whenever `PlanetArea.depletion` is present and not `'NONE'`: a textured
 * plus-shaped token (`DepletedToken.obj` + the single shared `depletemarkers.jpg`) lying flat on
 * the disc, placed BESIDE the area's base via `depletionMarkerGeometry.ts`'s
 * `depletionMarkerPosition` (R-C: *"depletion marker placed next to base in area"*).
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { loadCappedTexture } from '../../lib/cappedTexture'
import {
  depletionMarkerPosition,
  depletionMarkerRotationX,
  type DepletedState,
} from './depletionMarkerGeometry'
import { useDepletionMarkerModel } from './useDepletionMarkerModel'
import { TOKEN_Y } from '../../sceneConstants'

const DEPLETED_TOKEN_MODEL_URL = '/assets/models/DepletedToken.obj'
/**
 * The one shared texture — both the yellow (partial) and red (full) faces live in this single
 * packed scan.
 */
const DEPLETION_MARKER_TEXTURE_URL = '/assets/markers/planetary/resources/depletemarkers.jpg'

export interface DepletionMarkerProps {
  /** `PARTIALLY_DEPLETED` (yellow) or `FULLY_DEPLETED` (red) — never `'NONE'`: `Planet.tsx`'s own
   *  render call site never mounts this component for `'NONE'`/absent (see `depletionMarkerGeometry
   *  .ts`'s `DepletedState`). Selects which face is up via `depletionMarkerRotationX`. */
  state: DepletedState
  /** Planet-local `{x, z}` — the marker's OWN area's centroid, looked up by `Planet.tsx` from the
   *  shared `areaSnappoints` array, same convention as `BaseMarker`'s own `position` prop. The
   *  next-to-the-base offset is applied inside `depletionMarkerPosition`, not by the caller. */
  position: { x: number; z: number }
}

export function DepletionMarker({ state, position }: DepletionMarkerProps) {
  const geometry = useDepletionMarkerModel(DEPLETED_TOKEN_MODEL_URL)

  // material + texture (owned per-token; loaded + disposed here, StrictMode-safe) — the same
  // opaque `THREE.TextureLoader` pattern `BaseMarker.tsx`/`Planet.tsx`'s own top-face texture /
  // `RouteMarkerToken.tsx` all use, minus the per-leader fallback-tint swap. ---
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.85,
        metalness: 0.0,
        side: THREE.FrontSide, // real geometric faces carry the 2 sides — see header
        color: '#ffffff',
      }),
    [],
  )
  useEffect(() => {
    let disposed = false
    let texture: THREE.Texture | null = null
    // Capped, not raw: this repo's committed art is scanned at print resolution and a texture
    // costs `w * h * 4` bytes on the GPU whatever its file size. See
    // `scene/lib/cappedTexture.ts` for the measured figures and the Android context loss they
    // caused. Same callback timing and same ownership as the `TextureLoader` pair this replaced.
    loadCappedTexture(DEPLETION_MARKER_TEXTURE_URL, (tex) => {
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
      material.needsUpdate = true
    }
  }, [material])
  useEffect(() => () => material.dispose(), [material])

  return (
    <group
      position={depletionMarkerPosition(position, TOKEN_Y)}
      rotation={[depletionMarkerRotationX(state), 0, 0]}
    >
      <mesh geometry={geometry} material={material} />
    </group>
  )
}
