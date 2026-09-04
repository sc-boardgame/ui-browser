/**
 * A planet AREA's depletion marker [Iteration 12, R-C] — a `<Planet>` child, rendered per-area
 * (not per-planet) whenever `PlanetArea.depletion` is present and not `'NONE'`: a textured
 * plus-shaped token (`DepletedToken.obj` + the single shared `depletemarkers.jpg`) lying flat on
 * the disc, placed BESIDE the area's base via `depletionMarkerGeometry.ts`'s
 * `depletionMarkerPosition` (R-C: *"depletion marker placed next to base in area"*).
 *
 * Structurally `BaseMarker.tsx` minus the drag handler (this marker is inert — no `onClick`, no
 * `onPointerDown`, no drop-target registration, see this file's header note below) and minus the
 * faction-colour fallback (`BaseMarker`'s per-leader tint has no analogue here: there is ONE
 * shared texture, not six — every area's marker uses the same art regardless of which player
 * controls it, since depletion is a board fact, not a player one).
 *
 * Geometry pattern: `useDepletionMarkerModel.ts` centers + scales `DepletedToken.obj` but
 * otherwise TRUSTS its authored uv — see that hook's header for the full "packed front/back
 * asset" rationale (`depletemarkers.jpg` stacks a red and a yellow cross in one image, exactly
 * like `square.obj`/`base.jpg` does for the base marker). The model's own two real geometric
 * faces each carry one packed half already, so which face renders which color is controlled by
 * ROTATING the wrapping `<group>` (`depletionMarkerRotationX`, `depletionMarkerGeometry.ts`) —
 * never by touching `uv`.
 *
 * Material: `THREE.FrontSide` (the three.js default), NOT `DoubleSide` — for the identical reason
 * `BaseMarker.tsx` documents: `DoubleSide` would render a face from BOTH sides, showing that
 * face's own uv mirrored/backwards from behind instead of letting the OTHER (correctly-uv'd,
 * rotated-into-place) face show through on the underside.
 *
 * Inert (R-C, doc 03 §3.7): no `onClick`/`onPointerDown`/drop target. It must never intercept a
 * click meant for the area ring beneath it — automatic for a mesh with no handlers, but a later
 * milestone adding area-click targeting should still verify it in the running app rather than
 * assume it (this repo's own plan-doc-was-wrong history is the reason for that caveat, not a
 * specific known defect here).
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
/** The one shared texture — both the yellow (partial) and red (full) faces live in this single
 *  packed scan (see this file's header / `useDepletionMarkerModel.ts`'s header). */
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

  // --- material + texture (owned per-token; loaded + disposed here, StrictMode-safe) — the same
  // opaque `THREE.TextureLoader` pattern `BaseMarker.tsx`/`Planet.tsx`'s own top-face texture /
  // `RouteMarkerToken.tsx` all use, minus the per-leader fallback-tint swap (no analogue here —
  // see this file's header). ---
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
