/**
 * A Brood War board INSTALLATION token (engine BW4 — the Overmind, Warp Gate, Cerebrate and Infested
 * Command Center) — a `<Planet>` child, one per `PlanetState.installations` entry, and the in-flight
 * ghost `BuildPlacementLayer` draws while the owing player drags one out of
 * `hud/installation/InstallationStaging.tsx`. [sc-boardgame/ui-browser#100]
 *
 * **`BaseMarker.tsx` with a different texture and no drag handler.** The physical token is the same
 * square cardboard piece as a base, and its scan is the same packed two-face layout as `base.jpg`
 * (`installationMarkerAssets.ts`'s header), so the geometry is `square.obj` through the SAME
 * `useBaseMarkerModel` (authored UV trusted verbatim), and the material is `BaseMarker`'s own
 * opaque `FrontSide` material with the same owner-colour fallback until the art has loaded — read
 * that file's header for why each of those choices is load-bearing rather than incidental. It sits
 * on its area's centroid exactly like a base: an area can hold a base or an installation but never
 * both (`INST-BW-010`), so the two never share a spot.
 *
 * **Inert.** No `onPointerDown`/`onClick`: nothing in the rules moves or targets an installation
 * by touching it on the board (Collateral Damage's "destroy an installation" choice is the combat
 * viewport's prompt, not a map click), and a mesh with no handlers never intercepts the area ring
 * under it — so tapping the area still reaches `AreaMarkers`.
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { loadCappedTexture } from '../../lib/cappedTexture'
import { TOKEN_Y } from '../../sceneConstants'
import { baseMarkerPosition } from './baseMarkerGeometry'
import { useBaseMarkerModel } from './useBaseMarkerModel'

const SQUARE_MODEL_URL = '/assets/models/square.obj'
/** Base colour once the real texture has loaded — neutral, so the scan shows un-tinted. */
const LOADED_COLOR = '#ffffff'

export interface InstallationMarkerProps {
  /** The token's art (`installationMarkerArt`), or `null` for a type with no known scan — then the
   *  token renders in `fallbackColor` alone, never a broken image. */
  art: string | null
  /** The owner's faction colour — shown before (or without) the art, like `BaseMarker`'s tint. */
  fallbackColor: string
  /** Planet-local `{x, z}` — the installation's own area centroid (`Planet.tsx`), or `{0, 0}` for
   *  the drag ghost, whose wrapping group carries the world position instead. */
  position: { x: number; z: number }
}

export function InstallationMarker({ art, fallbackColor, position }: InstallationMarkerProps) {
  const geometry = useBaseMarkerModel(SQUARE_MODEL_URL)
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.85,
        metalness: 0.0,
        side: THREE.FrontSide, // the slab's real top/bottom faces carry the two sides — see BaseMarker
        color: fallbackColor,
      }),
    // Not re-created on a colour change — `BaseMarker`'s own identical choice: an owner swap on a
    // live token is not a real scenario, and re-creating would drop the loaded texture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  useEffect(() => {
    if (!art) return
    let disposed = false
    let texture: THREE.Texture | null = null
    // Capped, not raw — see `scene/lib/cappedTexture.ts` (print-resolution scans, GPU budget).
    loadCappedTexture(art, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      texture = tex
      material.map = tex
      material.color.set(LOADED_COLOR)
      material.needsUpdate = true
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
  }, [art, material, fallbackColor])
  useEffect(() => () => material.dispose(), [material])

  return (
    <group position={baseMarkerPosition(position, TOKEN_Y)}>
      <mesh geometry={geometry} material={material} />
    </group>
  )
}
