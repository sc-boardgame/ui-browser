/**
 * Load `square.obj` and normalize it to a single, shared, ready-to-render `BufferGeometry` for
 * the z-axis route marker (`ZAxisMarkers.tsx`): the model's TOP face only (outward normal +Y —
 * same threshold convention as `useWorldModel.ts`'s own top-face split), REMAPPED with a full
 * unit-quad UV (0,0)–(1,1) instead of `square.obj`'s own authored (partial, box-atlas) UVs, then
 * centered on X/Z, scaled to `Z_AXIS_MARKER_SIZE`, sitting at y = 0.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { useLoader } from '@react-three/fiber'
import { Z_AXIS_MARKER_SIZE } from '../../sceneConstants'
import { zAxisMarkerTransform, zAxisMarkerUv } from './zAxisMarkerGeometry'

const geometryCache = new Map<string, THREE.BufferGeometry>()

/** Outward-normal-Y threshold selecting the box's TOP (camera-facing) face — identical
 *  convention to `useWorldModel.ts`'s `TOP_NORMAL_Y`. */
const TOP_NORMAL_Y = 0.5

function firstMeshGeometry(obj: THREE.Object3D): THREE.BufferGeometry | null {
  let found: THREE.BufferGeometry | null = null
  obj.traverse((child) => {
    if (!found && (child as THREE.Mesh).isMesh) {
      found = (child as THREE.Mesh).geometry as THREE.BufferGeometry
    }
  })
  return found
}

/**
 * Extract only the triangles of the upward-facing (top) box face into a fresh, non-indexed
 * geometry — position only, computed from the actual triangle winding (robust even if vertex
 * normals are missing), exactly like `useWorldModel.ts`'s own face split.
 */
function extractTopFace(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const src = geo.index ? geo.toNonIndexed() : geo
  const pos = src.getAttribute('position')

  const outPos: number[] = []

  const triCount = pos.count / 3
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const faceN = new THREE.Vector3()

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3
    a.fromBufferAttribute(pos, i0)
    b.fromBufferAttribute(pos, i0 + 1)
    c.fromBufferAttribute(pos, i0 + 2)
    faceN.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize()
    if (faceN.y < TOP_NORMAL_Y) continue // not the top face — skip

    for (let k = 0; k < 3; k++) {
      const vi = i0 + k
      outPos.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi))
    }
  }

  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3))
  return out
}

/**
 * Give every vertex of `geo` a full-picture UV, planar-projected from its own local X/Z extents
 * (`zAxisMarkerUv`). Mutates `geo` in place and returns it, for chaining.
 */
function assignFullImageUv(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox()
  const bbox = geo.boundingBox ?? new THREE.Box3(new THREE.Vector3(), new THREE.Vector3())
  const pos = geo.getAttribute('position')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    uv.set(zAxisMarkerUv(pos.getX(i), pos.getZ(i), bbox), i * 2)
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return geo
}

function normalizeGeometry(geo: THREE.BufferGeometry, targetSize: number): THREE.BufferGeometry {
  const top = assignFullImageUv(extractTopFace(geo))

  top.computeBoundingBox()
  const bbox = top.boundingBox
  if (!bbox) return top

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
  // `uv` is untouched by a position/normal matrix transform.
  top.applyMatrix4(m)
  top.computeVertexNormals()
  top.computeBoundingBox()
  top.computeBoundingSphere()
  return top
}

function getNormalizedGeometry(url: string, obj: THREE.Object3D): THREE.BufferGeometry {
  const cached = geometryCache.get(url)
  if (cached) return cached
  const geo = firstMeshGeometry(obj)
  const normalized = geo ? normalizeGeometry(geo, Z_AXIS_MARKER_SIZE) : new THREE.BufferGeometry()
  geometryCache.set(url, normalized)
  return normalized
}

export function useZAxisMarkerModel(url: string): THREE.BufferGeometry {
  const obj = useLoader(OBJLoader, url)
  return useMemo(() => getNormalizedGeometry(url, obj), [url, obj])
}
