/**
 * Load `square.obj` and normalize it to a single, shared, ready-to-render `BufferGeometry` for
 * the base marker (`BaseMarker.tsx`): centered on X/Z and scaled to `BASE_MARKER_SIZE`, sitting
 * at y = 0 — a uniform scale + translate ONLY.
 *
 * [Fix: wrong UV mapping] `square.obj`'s real `base.jpg` art is a FRONT/BACK packed asset: one
 * square base-token face (the "landed" view) stacked on top of a second face (a "flipped" view
 * with a "2" badge) in the same image, each with its own margins — exactly the same packed-atlas
 * shape `hexagon.obj`/`orderMarkerAssets.ts` already handles for order markers (see
 * `OrderSlots.tsx`'s header). `square.obj` — like `hexagon.obj` — HAS authored `vt` UV coordinates
 * that already map its top (+Y) face to one packed half and its bottom (−Y) face to the other.
 * An earlier version of this hook discarded those authored UVs (extracting only the top face and
 * reassigning a full-image (0,0)-(1,1) UV, mirroring `useZAxisMarkerModel.ts`'s OWN full-bleed
 * z-axis jpgs) — correct for that asset, but wrong here: on a packed two-face image it squished
 * BOTH stacked halves onto the one visible face. The fix is to trust the authored UVs instead
 * (this file no longer extracts a single face or reassigns `uv` at all): keep `square.obj`'s own
 * `position`/`normal`/`uv` verbatim, only centering + scaling the geometry (a matrix transform,
 * which never touches `uv`). The slab's own top/bottom faces then naturally render as the token's
 * two real sides — no `DoubleSide` material trick needed (`BaseMarker.tsx` uses `FrontSide`).
 *
 * SIZING math (`zAxisMarkerTransform`) is still reused verbatim from `zAxisMarkerGeometry.ts` —
 * that function is generic (`(bounds, targetSize) -> {scale, offset}`), not tied to any
 * particular UV handling.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { useLoader } from '@react-three/fiber'
import { BASE_MARKER_SIZE } from './baseMarkerGeometry'
import { zAxisMarkerTransform } from './zAxisMarkerGeometry'

const geometryCache = new Map<string, THREE.BufferGeometry>()

function firstMeshGeometry(obj: THREE.Object3D): THREE.BufferGeometry | null {
  let found: THREE.BufferGeometry | null = null
  obj.traverse((child) => {
    if (!found && (child as THREE.Mesh).isMesh) {
      found = (child as THREE.Mesh).geometry as THREE.BufferGeometry
    }
  })
  return found
}

/** Center + scale `source` to `targetSize`, preserving its authored `position`/`normal`/`uv`
 *  verbatim (this file's whole point — see header). Clones first so the shared, `useLoader`-cached
 *  source object's own geometry is never mutated in place. */
function normalizeGeometry(source: THREE.BufferGeometry, targetSize: number): THREE.BufferGeometry {
  const geo = source.clone()
  geo.computeBoundingBox()
  const bbox = geo.boundingBox
  if (!bbox) return geo

  const { scale, offset } = zAxisMarkerTransform(
    { min: { x: bbox.min.x, y: bbox.min.y, z: bbox.min.z }, max: { x: bbox.max.x, y: bbox.max.y, z: bbox.max.z } },
    targetSize,
  )
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(offset.x, offset.y, offset.z),
    new THREE.Quaternion(),
    new THREE.Vector3(scale, scale, scale),
  )
  // Position AND normal are transformed correctly by a uniform-scale + translate matrix (no
  // shear/reflection); `uv` has no spatial meaning to a matrix transform and is left untouched
  // either way. Recomputed afterward anyway (computeVertexNormals) purely to normalize any
  // slightly-off authored normals — this does NOT discard/reassign uv.
  geo.applyMatrix4(m)
  geo.computeVertexNormals()
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

function getNormalizedGeometry(url: string, obj: THREE.Object3D): THREE.BufferGeometry {
  const cached = geometryCache.get(url)
  if (cached) return cached
  const geo = firstMeshGeometry(obj)
  const normalized = geo ? normalizeGeometry(geo, BASE_MARKER_SIZE) : new THREE.BufferGeometry()
  geometryCache.set(url, normalized)
  return normalized
}

export function useBaseMarkerModel(url: string): THREE.BufferGeometry {
  const obj = useLoader(OBJLoader, url)
  return useMemo(() => getNormalizedGeometry(url, obj), [url, obj])
}
