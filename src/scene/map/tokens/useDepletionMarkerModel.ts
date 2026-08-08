/**
 * Load `DepletedToken.obj` and normalize it to a single, shared, ready-to-render `BufferGeometry`
 * for the depletion marker (`DepletionMarker.tsx`): centered on X/Z and scaled to
 * `DEPLETION_MARKER_SIZE`, sitting at y = 0 — a uniform scale + translate ONLY. This is
 * `useBaseMarkerModel.ts` with two strings changed (the model url's caller and the target size) —
 * see that file's own header for the full "packed front/back asset" story this repeats verbatim.
 *
 * [Iteration 12, R-C, doc 03 §3.4] `DepletedToken.obj`'s real `depletemarkers.jpg` art is a
 * FRONT/BACK packed asset exactly like `square.obj`/`base.jpg`: TWO plus-shaped tokens on one
 * 1024×1024 image (red upper-left, yellow lower-right), and the `.obj`'s authored `vt` range (u ∈
 * [0.014, 0.984], v ∈ [0.016, 0.991]) spans the WHOLE image — i.e. the UVs are authored to map
 * each of the model's two faces onto its own cross.
 *
 * An earlier version of `useBaseMarkerModel.ts` (this hook's own template) discarded ITS asset's
 * authored UVs (extracting only the top face and reassigning a full-image (0,0)-(1,1) UV) —
 * correct for that asset, but WRONG here: on a packed two-face image it would squish BOTH stacked
 * halves onto the one visible face. So, like the fixed `useBaseMarkerModel.ts`, this hook does NOT
 * extract a face or reassign `uv` at all: it keeps `DepletedToken.obj`'s own
 * `position`/`normal`/`uv` verbatim, only centering + scaling the geometry (a matrix transform,
 * which never touches `uv`). The model's two real geometric faces then naturally carry the two
 * real sides — no `DoubleSide` material trick needed (`DepletionMarker.tsx` uses `FrontSide`, and
 * which face ends up "up" for which state is `depletionMarkerGeometry.ts`'s
 * `depletionMarkerRotationX` — see that function's header, H5, for the still-open verification).
 *
 * SIZING math (`zAxisMarkerTransform`) is reused verbatim from `zAxisMarkerGeometry.ts`, same as
 * `useBaseMarkerModel.ts` — generic `(bounds, targetSize) -> {scale, offset}`, not tied to any
 * particular UV handling.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { useLoader } from '@react-three/fiber'
import { DEPLETION_MARKER_SIZE } from './depletionMarkerGeometry'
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
  const normalized = geo ? normalizeGeometry(geo, DEPLETION_MARKER_SIZE) : new THREE.BufferGeometry()
  geometryCache.set(url, normalized)
  return normalized
}

export function useDepletionMarkerModel(url: string): THREE.BufferGeometry {
  const obj = useLoader(OBJLoader, url)
  return useMemo(() => getNormalizedGeometry(url, obj), [url, obj])
}
