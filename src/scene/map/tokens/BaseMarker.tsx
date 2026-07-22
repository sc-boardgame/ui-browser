/**
 * A planet's BASE marker — a `<Planet>` child, rendered when `PlanetState.base` is set: a
 * two-sided textured square (`square.obj` + the owning player's per-leader `base.jpg`,
 * `baseMarkerAssets.ts`) lying flat on the disc at a fixed planet-LOCAL anchor near the disc
 * center (`baseMarkerGeometry.ts`'s `BASE_MARKER_ANCHOR` — see that file's header for why the
 * center, and for the "no per-area placement" limitation: the view model's `PlanetState.base`
 * carries no `areaIndex`, only `ownerId`, so this is a whole-planet marker, not a per-area one).
 *
 * Geometry/texture pattern: follows `ZAxisMarkers.tsx` closely (same `square.obj`, same "extract
 * the model's top face + assign a full-image unit-quad UV" shape, same luma-alpha-keyed-background
 * texture approach) but via SIBLING hooks (`useBaseMarkerModel.ts` / `useBaseMarkerTexture.ts`)
 * rather than a direct reuse of `useZAxisMarkerModel`/`useZAxisMarkerTexture` — see those two
 * files' own headers for the full rationale (different target on-board size baked into the
 * z-axis hook's cache; this task's file ownership excludes editing `ZAxisMarkers.tsx`/
 * `useZAxisMarker*` anyway). The sizing math (`zAxisMarkerTransform`) and the luma-key math
 * (`applyLumaAlphaKey`) ARE reused verbatim — both are already generic/exported, not
 * z-axis-specific.
 *
 * Texture approach: luma-alpha-keyed (like `useZAxisMarkerTexture.ts`), not a plain opaque
 * `TextureLoader` load — the safer default per this task's own brief, since the real per-leader
 * `base.jpg` art (like the z-axis color jpgs) is expected to be a token painted on a solid
 * background rather than a full-bleed square; keying that background out lets the base token read
 * as its own painted shape. If the real art turns out to already be a clean full-bleed square,
 * this degrades gracefully (nothing dark enough to key, so the whole square stays opaque).
 *
 * Material: `transparent` + `alphaTest` (hard cutout, matching `ZAxisMarkers.tsx`'s own
 * `ZAXIS_ALPHA_TEST` rationale — `lumaAlphaKey.ts` only ever writes 0 or 255, so there are no soft
 * edges to preserve) + `THREE.DoubleSide` per this task's own "it has 2 sides" instruction, so the
 * token reads from underneath / a shallow camera angle too, not just from directly above.
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { LeaderSlug } from '../../../state/factions'
import { TOKEN_Y } from '../../sceneConstants'
import { baseMarkerArt } from './baseMarkerAssets'
import { baseMarkerPosition } from './baseMarkerGeometry'
import { useBaseMarkerModel } from './useBaseMarkerModel'
import { useBaseMarkerTexture } from './useBaseMarkerTexture'

const SQUARE_MODEL_URL = '/assets/models/square.obj'

/** Alpha value (0..1) below which a fragment is discarded — a hard cutout, matching
 *  `ZAxisMarkers.tsx`'s `ZAXIS_ALPHA_TEST`. */
const BASE_MARKER_ALPHA_TEST = 0.5

export interface BaseMarkerProps {
  /** Owning player's leader identity — picks which per-leader `base.jpg` textures the token.
   *  Resolved by the caller (`Planet.tsx`, via `resolveBaseMarkerLeaderSlug` in
   *  `baseMarkerOwner.ts`) — same convention as `RouteMarkerToken`'s own `leaderSlug` prop. */
  leaderSlug: LeaderSlug
}

export function BaseMarker({ leaderSlug }: BaseMarkerProps) {
  const geometry = useBaseMarkerModel(SQUARE_MODEL_URL)
  const url = baseMarkerArt(leaderSlug)
  const texture = useBaseMarkerTexture(url)

  // The alpha-keyed texture is a long-lived, module-cached, SHARED resource
  // (`useBaseMarkerTexture.ts`) — this material is still owned per-token (disposed on unmount),
  // but must NOT dispose the shared texture itself, only reference it. Mirrors
  // `ZAxisMarkerToken`'s own material lifecycle exactly.
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.85,
        metalness: 0.0,
        transparent: true,
        alphaTest: BASE_MARKER_ALPHA_TEST,
        side: THREE.DoubleSide,
      }),
    [],
  )
  useEffect(() => {
    material.map = texture
    material.needsUpdate = true
  }, [texture, material])
  useEffect(() => () => material.dispose(), [material])

  return (
    <group position={baseMarkerPosition(TOKEN_Y)}>
      <mesh geometry={geometry} material={material} />
    </group>
  )
}
