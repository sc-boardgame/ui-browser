/**
 * Load `DepletedToken.obj` and normalize it to a single, shared, ready-to-render
 * `BufferGeometry` for the depletion marker (`DepletionMarker.tsx`): centered on X/Z and scaled
 * to `DEPLETION_MARKER_SIZE`, sitting at y = 0 — a uniform scale + translate ONLY.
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
    {
      min: { x: bbox.min.x, y: bbox.min.y, z: bbox.min.z },
      max: { x: bbox.max.x, y: bbox.max.y, z: bbox.max.z },
    },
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
  const normalized = geo
    ? normalizeGeometry(geo, DEPLETION_MARKER_SIZE)
    : new THREE.BufferGeometry()
  geometryCache.set(url, normalized)
  return normalized
}

export function useDepletionMarkerModel(url: string): THREE.BufferGeometry {
  const obj = useLoader(OBJLoader, url)
  return useMemo(() => getNormalizedGeometry(url, obj), [url, obj])
}
