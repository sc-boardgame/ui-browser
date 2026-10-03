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
import { DIRECTION_AXIS } from '../../constants'
import { TOKEN_Y } from '../../sceneConstants'
import { useZAxisMarkerModel } from './useZAxisMarkerModel'
import { useZAxisMarkerTexture } from './useZAxisMarkerTexture'
import { zAxisMarkerPlacement, zAxisMarkerRotationY, ZAXIS_MARKER_ALPHA_TEST } from './zAxisMarkerGeometry'
import { zAxisColorArt } from './zAxisMarkerAssets'

const SQUARE_MODEL_URL = '/assets/models/square.obj'

/** Alpha value (0..1) below which a fragment is discarded — a hard cutout, since
 *  `lumaAlphaKey.ts` only ever writes 0 or 255 (no soft edges to preserve).
 *
 *  [Iteration 7 defect fix] Was `0.5`, tuned only against a REAL marker's opacity of 1. three.js
 *  multiplies `material.opacity` into a fragment's alpha BEFORE this cutoff runs, so a caller
 *  passing an opacity below the threshold gets EVERY fragment discarded — invisible, not merely
 *  faint. That silently broke the Setup z-axis gesture's half-placed preview (opacity 0.45 < 0.5)
 *  — see `zAxisMarkerGeometry.ts`'s header for the full derivation and the value this now imports
 *  instead of redefining locally, so the two can never retune independently and reopen the gap. */

export interface ZAxisRouteMarker {
  direction: Direction
  colorName: string
  /** Which end of its route this connector is; absent means major. Both ends render alike. */
  end?: 'major' | 'minor'
  /** The stub points straight at a grid-adjacent planet, so the marker is squashed along the
   *  stub to stay clear of it (#34) — see `stubFacesPlanet` and `zAxisMarkerPlacement`. */
  facesPlanet?: boolean
}

/**
 * [Iteration 7, Stream B, doc 04 §4 — milestone B.7] `opacity` — default `1` (no visual change for
 * a REAL, placed route's marker). The Setup z-axis gesture's half-placed preview
 * (`scene/map/SetupPlacementLayer.tsx`) is the one caller that passes a reduced value: "reuse the
 * z-axis marker art the map already ships... at reduced opacity, so 'I have chosen this end' reads
 * as the same object that will land there" — one asset, one loader, two callers, rather than a
 * second half-disc render path that could drift from this one.
 */
export function ZAxisMarkers({ markers, opacity = 1 }: { markers: ZAxisRouteMarker[]; opacity?: number }) {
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
  // `opacity` is a prop (the half-placed preview's ONLY difference from a real marker, doc 04
  // §4), so it is applied here rather than baked into the `useMemo` above.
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
