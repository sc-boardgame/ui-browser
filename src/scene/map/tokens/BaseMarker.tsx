/**
 * A planet's BASE marker — a `<Planet>` child, rendered when `PlanetState.base` is set: a
 * two-sided textured square (`square.obj` + the owning player's per-leader `base.jpg`,
 * `baseMarkerAssets.ts`) lying flat on the disc, SNAPPED to the base's own area centroid exactly
 * like a unit token (`position`, a planet-local `{x, z}` — passed down by `Planet.tsx`, which
 * looks it up from the SAME `areaSnappoints` array `UnitGroupTokens`/`AreaMarkers` already share;
 * see `baseMarkerGeometry.ts`'s header for the full placement rework and the `areaIndex ?? 0`
 * fallback for mock fixtures that don't carry a real area yet).
 *
 * Geometry pattern: follows `ZAxisMarkers.tsx`'s "extract the model's top face + assign a
 * full-image unit-quad UV" shape, via a SIBLING hook (`useBaseMarkerModel.ts`) rather than a
 * direct reuse of `useZAxisMarkerModel` — see that hook's own header for the full rationale
 * (different, much smaller target on-board size; this task's file ownership excludes editing
 * `useZAxisMarker*` anyway). The sizing math (`zAxisMarkerTransform`) IS reused verbatim — it's
 * already generic/exported, not z-axis-specific.
 *
 * [Texture rework] Was luma-alpha-keyed (`useBaseMarkerTexture.ts`, now removed) — but
 * `MeshStandardMaterial`'s default base color is WHITE, and a slow/failed/placeholder (this
 * environment's `base.jpg` is a git-lfs placeholder text file that won't decode) load left that
 * default showing through as a big white square. Switched to the simpler OPAQUE
 * `THREE.TextureLoader` pattern `Planet.tsx`'s own top-face texture / `RouteMarkerToken.tsx` both
 * already use (load + set `.map` + dispose on unmount/url-change, StrictMode-safe, no
 * alpha-key/cutout) — and, the actual fix for the white-square report: the material's base
 * `color` starts at the OWNER'S FACTION color (`FACTION_COLOR_BY_SLUG[leaderSlug]`,
 * `state/factions.ts`) instead of THREE's white default, so a missing/slow/undecodable texture
 * reads as "a colored base token for this faction" rather than a jarring white square. Once the
 * real texture actually loads, `color` is reset to white so the art shows its own true colors
 * un-tinted (a non-white base color would otherwise multiply against the map and discolor it).
 *
 * Material: `THREE.DoubleSide` per this task's own "it has 2 sides" instruction, so the token
 * reads from underneath / a shallow camera angle too, not just from directly above. No
 * `transparent`/`alphaTest` now that the alpha-key pass is gone — an ordinary opaque material,
 * same as `RouteMarkerToken`'s coin.
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { FACTION_COLOR_BY_SLUG, type LeaderSlug } from '../../../state/factions'
import { TOKEN_Y } from '../../sceneConstants'
import { baseMarkerArt } from './baseMarkerAssets'
import { baseMarkerPosition } from './baseMarkerGeometry'
import { useBaseMarkerModel } from './useBaseMarkerModel'

const SQUARE_MODEL_URL = '/assets/models/square.obj'
/** Base color once the real texture has loaded — neutral so the jpg's own colors show un-tinted
 *  (see this file's header for why the material doesn't just start here). */
const LOADED_COLOR = '#ffffff'

export interface BaseMarkerProps {
  /** Owning player's leader identity — picks which per-leader `base.jpg` textures the token, and
   *  (via `FACTION_COLOR_BY_SLUG`) the fallback tint shown before/without that art. Resolved by
   *  the caller (`Planet.tsx`, via `resolveBaseMarkerLeaderSlug` in `baseMarkerOwner.ts`) — same
   *  convention as `RouteMarkerToken`'s own `leaderSlug` prop. */
  leaderSlug: LeaderSlug
  /** Planet-local `{x, z}` to snap the marker to — the base's own area centroid, looked up by
   *  `Planet.tsx` from the shared `areaSnappoints` array (see this file's header). */
  position: { x: number; z: number }
}

export function BaseMarker({ leaderSlug, position }: BaseMarkerProps) {
  const geometry = useBaseMarkerModel(SQUARE_MODEL_URL)
  const url = baseMarkerArt(leaderSlug)
  const fallbackColor = FACTION_COLOR_BY_SLUG[leaderSlug]

  // --- material + texture (owned per-token; loaded + disposed here, StrictMode-safe) — follows
  // Planet.tsx's own top-face texture effect / RouteMarkerToken's coin material exactly. ---
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.85,
        metalness: 0.0,
        side: THREE.DoubleSide,
        color: fallbackColor,
      }),
    // Deliberately NOT re-created when `fallbackColor` changes after mount — a leader-slug swap
    // on an existing token is not a real scenario (see the `[url, material]` effect below, which
    // DOES react to the url actually changing) and re-creating the material would drop whatever
    // texture the previous effect already loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  useEffect(() => {
    let disposed = false
    let texture: THREE.Texture | null = null
    const loader = new THREE.TextureLoader()
    loader.load(url, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      texture = tex
      material.map = tex
      material.color.set(LOADED_COLOR) // let the real art show its own colors, un-tinted
      material.needsUpdate = true
    })
    return () => {
      disposed = true
      if (texture) {
        material.map = null
        texture.dispose()
      }
      material.color.set(fallbackColor) // back to the faction tint once the art is gone
      material.needsUpdate = true
    }
  }, [url, material, fallbackColor])
  useEffect(() => () => material.dispose(), [material])

  return (
    <group position={baseMarkerPosition(position, TOKEN_Y)}>
      <mesh geometry={geometry} material={material} />
    </group>
  )
}
