/**
 * Load `square.obj` and normalize it to a single, shared, ready-to-render `BufferGeometry` for
 * the z-axis route marker (`ZAxisMarkers.tsx`): the model's TOP face only (outward normal +Y —
 * same threshold convention as `useWorldModel.ts`'s own top-face split), REMAPPED with a full
 * unit-quad UV (0,0)–(1,1) instead of `square.obj`'s own authored (partial, box-atlas) UVs, then
 * centered on X/Z, scaled to `Z_AXIS_MARKER_SIZE`, sitting at y = 0.
 *
 * [Screenshot fix] `square.obj`'s NATIVE UVs only crop a small sub-region of the z-axis jpg (see
 * `zAxisMarkerGeometry.ts`'s header for that original derivation) — good for avoiding a manual
 * alpha key, but it lost the marker's actual rounded half-disc SILHOUETTE (the crop's edges cut
 * straight through the disc's black margin, so the tile rendered as a solid colored SQUARE, not a
 * half-circle). The fix maps the FULL 1024² image onto the top face instead (so the whole
 * half-disc, including its rounded left/right extents, lands on the tile), and keys the jpg's
 * solid-black background to transparent by LUMINANCE (`useZAxisMarkerTexture.ts` +
 * `lumaAlphaKey.ts`) — the geometry/UV side (this file) no longer needs `square.obj`'s BOTTOM
 * face or a 180°-X flip at all, since the TOP face's outward normal is already +Y (camera-
 * facing) and we supply our own UVs regardless of which authored crop either face had.
 *
 * UV convention (chosen once, consistently): `u` increases with local `x` (no mirror — keeps the
 * jpg's z-level NUMBER un-mirrored), `v` increases with local `z`. Combined with three.js's
 * default `Texture.flipY = true` (v = 0 → the image's bottom row as normally viewed — see
 * `orderMarkerAssets.ts`'s header for the same fact re-derived against `hexagon.obj`), local
 * z = −(half-width) lands at v = 0 (the image's very bottom row — the disc's flat edge/arrow
 * tip) and local z = +(half-width) lands at v = 1 (the image's top row — solid black, keyed
 * transparent). So the tile's own baseline (no extra yaw) arrow-pointing direction is local −Z,
 * the SAME `Direction` `'U'` axis vector `zAxisMarkerGeometry.ts`'s `zAxisMarkerRotationY` already
 * assumes — this UV remap does NOT change that file's yaw math or its `BASELINE_ARROW_DIRECTION`.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { useLoader } from '@react-three/fiber'
import { Z_AXIS_MARKER_SIZE } from '../../sceneConstants'
import { zAxisMarkerTransform } from './zAxisMarkerGeometry'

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

/** Extract only the triangles of the upward-facing (top) box face into a fresh, non-indexed
 *  geometry — position only (the original `uv` is discarded; see this file's header for why),
 *  computed from the actual triangle winding (robust even if vertex normals are missing), exactly
 *  like `useWorldModel.ts`'s own face split. */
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

/** Assign a fresh full-unit-quad UV to every vertex of `geo`, planar-projected from its own
 *  local X/Z extents — `u` from `x` (no mirror), `v` from `z` (see this file's header for the
 *  flipY-consistent convention this yields). Mutates `geo` in place (adds/overwrites its `uv`
 *  attribute) and returns it, for chaining. */
function assignFullImageUv(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox()
  const bbox = geo.boundingBox
  const pos = geo.getAttribute('position')
  const uv = new Float32Array(pos.count * 2)

  const minX = bbox ? bbox.min.x : 0
  const maxX = bbox ? bbox.max.x : 0
  const minZ = bbox ? bbox.min.z : 0
  const maxZ = bbox ? bbox.max.z : 0
  const rangeX = maxX - minX
  const rangeZ = maxZ - minZ

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const u = rangeX > 0 ? (x - minX) / rangeX : 0.5
    const v = rangeZ > 0 ? (z - minZ) / rangeZ : 0.5
    uv[i * 2] = u
    uv[i * 2 + 1] = v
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
    { min: { x: bbox.min.x, y: bbox.min.y, z: bbox.min.z }, max: { x: bbox.max.x, y: bbox.max.y, z: bbox.max.z } },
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
