/**
 * Real z-axis route markers — a `<Planet>` child, rendered once per entry in
 * `PlanetState.zAxisRouteMarkers` (populated by `galaxyLayout.ts` + `projectView.ts` in live mode,
 * seeded directly in the mock fixture). Each marker is a textured half-disc
 * (`square.obj` + `markers/planetary/z-axis/<colorName>.jpg`, background alpha-keyed transparent —
 * see `useZAxisMarkerTexture.ts` — so it reads as a half-CIRCLE, not a solid square) attached to
 * this planet's connector in the given printed `direction`, its arrow pointing OUTWARD (away from
 * the planet, along the stub) — see `zAxisMarkerGeometry.ts`'s header for the full
 * geometry/orientation derivation.
 *
 * Position is planet-LOCAL, at the stub reach along the PRINTED direction — no manual world
 * rotation needed: the parent `<Planet>` group's own `rotationY` already carries this onto the
 * correct world stub, exactly like the stub geometry itself (`useWorldModel.ts`).
 *
 * Material: `transparent` + `alphaTest` (a hard 0/255 alpha cutout from the luma key, so
 * `alphaTest` cleanly discards the background fragments without engaging real alpha-blending
 * depth-sort halos) + `DoubleSide` (the tile is a single-sided top face; `DoubleSide` keeps it
 * visible from a shallow/underneath camera angle too).
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Direction } from '../../../engine/types'
import { DIRECTION_AXIS, STUB_REACH } from '../../constants'
import { TOKEN_Y, Z_AXIS_MARKER_OUTWARD_OFFSET } from '../../sceneConstants'
import { useZAxisMarkerModel } from './useZAxisMarkerModel'
import { useZAxisMarkerTexture } from './useZAxisMarkerTexture'
import { zAxisMarkerRotationY } from './zAxisMarkerGeometry'
import { zAxisColorArt } from './zAxisMarkerAssets'

const SQUARE_MODEL_URL = '/assets/models/square.obj'

/** Alpha value (0..1) below which a fragment is discarded — a hard cutout, since
 *  `lumaAlphaKey.ts` only ever writes 0 or 255 (no soft edges to preserve). */
const ZAXIS_ALPHA_TEST = 0.5

export interface ZAxisRouteMarker {
  direction: Direction
  colorName: string
}

export function ZAxisMarkers({ markers }: { markers: ZAxisRouteMarker[] }) {
  if (markers.length === 0) return null
  return (
    <>
      {markers.map((m) => (
        <ZAxisMarkerToken key={`${m.direction}-${m.colorName}`} direction={m.direction} colorName={m.colorName} />
      ))}
    </>
  )
}

function ZAxisMarkerToken({ direction, colorName }: ZAxisRouteMarker) {
  const geometry = useZAxisMarkerModel(SQUARE_MODEL_URL)
  const url = zAxisColorArt(colorName)
  const texture = useZAxisMarkerTexture(url)

  // The alpha-keyed texture is a long-lived, module-cached, SHARED resource (see
  // useZAxisMarkerTexture.ts) — this material is still owned per-token (disposed on unmount),
  // but it must NOT dispose the shared texture itself, only reference it.
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.85,
        metalness: 0.0,
        transparent: true,
        alphaTest: ZAXIS_ALPHA_TEST,
        side: THREE.DoubleSide,
      }),
    [],
  )
  useEffect(() => {
    material.map = texture
    material.needsUpdate = true
  }, [texture, material])
  useEffect(() => () => material.dispose(), [material])

  const axis = DIRECTION_AXIS[direction]
  const reach = STUB_REACH + Z_AXIS_MARKER_OUTWARD_OFFSET
  const position: [number, number, number] = [axis.x * reach, TOKEN_Y, axis.z * reach]
  const rotationY = zAxisMarkerRotationY(direction)

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={geometry} material={material} />
    </group>
  )
}
