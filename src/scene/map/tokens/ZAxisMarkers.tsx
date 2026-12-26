/**
 * Real z-axis route markers — a `<Planet>` child, rendered once per entry in
 * `PlanetState.zAxisRouteMarkers` (populated by `galaxyLayout.ts` + `projectView.ts` in live
 * mode, seeded directly in the mock fixture).
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Direction } from '../../../engine/types'
import { DIRECTION_AXIS } from '../../constants'
import { TOKEN_Y } from '../../sceneConstants'
import { useZAxisMarkerModel } from './useZAxisMarkerModel'
import { useZAxisMarkerTexture } from './useZAxisMarkerTexture'
import {
  zAxisMarkerPlacement,
  zAxisMarkerRotationY,
  ZAXIS_MARKER_ALPHA_TEST,
} from './zAxisMarkerGeometry'
import { zAxisColorArt } from './zAxisMarkerAssets'

const SQUARE_MODEL_URL = '/assets/models/square.obj'

/**
 * Alpha value (0..1) below which a fragment is discarded — a hard cutout, since
 * `lumaAlphaKey.ts` only ever writes 0 or 255 (no soft edges to preserve).
 */

export interface ZAxisRouteMarker {
  direction: Direction
  colorName: string
  /** Which end of its route this connector is; absent means major. Both ends render alike. */
  end?: 'major' | 'minor'
  /** The stub points straight at a grid-adjacent planet, so the marker is squashed along the
   *  stub to stay clear of it (#34) — see `stubFacesPlanet` and `zAxisMarkerPlacement`. */
  facesPlanet?: boolean
}

/** `opacity` — default `1` (no visual change for a REAL, placed route's marker). */
export function ZAxisMarkers({
  markers,
  opacity = 1,
}: {
  markers: ZAxisRouteMarker[]
  opacity?: number
}) {
  if (markers.length === 0) return null
  return (
    <>
      {markers.map((m) => (
        <ZAxisMarkerToken
          key={`${m.direction}-${m.colorName}`}
          direction={m.direction}
          colorName={m.colorName}
          facesPlanet={m.facesPlanet}
          opacity={opacity}
        />
      ))}
    </>
  )
}

function ZAxisMarkerToken({
  direction,
  colorName,
  facesPlanet,
  opacity,
}: ZAxisRouteMarker & { opacity: number }) {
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
        alphaTest: ZAXIS_MARKER_ALPHA_TEST,
        side: THREE.DoubleSide,
      }),
    [],
  )
  useEffect(() => {
    material.map = texture
    material.needsUpdate = true
  }, [texture, material])
  // `opacity` is a prop, so it is applied here rather than baked into the `useMemo` above.
  useEffect(() => {
    material.opacity = opacity
  }, [material, opacity])
  useEffect(() => () => material.dispose(), [material])

  const axis = DIRECTION_AXIS[direction]
  const { reach, depthScale } = zAxisMarkerPlacement(facesPlanet)
  const position: [number, number, number] = [axis.x * reach, TOKEN_Y, axis.z * reach]
  const rotationY = zAxisMarkerRotationY(direction)

  // `depthScale` acts in the tile's own frame (scale applies before the group's rotation), and
  // the tile's local Z is the stub axis, so only the marker's depth along the stub changes.
  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={[1, 1, depthScale]}>
      <mesh geometry={geometry} material={material} />
    </group>
  )
}
