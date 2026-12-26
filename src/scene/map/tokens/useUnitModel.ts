/**
 * Load a unit `.obj` model (marine / zealot / zergling — see `state/factions.ts`'s
 * `UNIT_MODEL_BY_RACE`) and normalize it to a single, shared, ready-to-render `BufferGeometry`:
 * base at y=0, centered on X/Z, scaled to `UNIT_MODEL_HEIGHT` tall. Mirrors `useWorldModel.ts`'s
 * load-once/cache-by-url pattern.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useLoader } from '@react-three/fiber'
import { UNIT_MODEL_HEIGHT } from '../../sceneConstants'
import { unitModelTransform } from './unitModelGeometry'

const geometryCache = new Map<string, THREE.BufferGeometry>()

/** Strip everything but `position` (and `normal`, recomputed) from a mesh's world-space
 *  geometry, so geometries with differing attribute sets (e.g. some with `uv`, some
 *  without) can still be merged. */
function positionOnlyGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
  const src = mesh.geometry as THREE.BufferGeometry
  const world = src.index ? src.toNonIndexed() : src.clone()
  world.applyMatrix4(mesh.matrixWorld)

  const out = new THREE.BufferGeometry()
  out.setAttribute('position', world.getAttribute('position').clone())
  out.computeVertexNormals()
  return out
}

function mergeObjectGeometry(obj: THREE.Object3D): THREE.BufferGeometry {
  obj.updateMatrixWorld(true)
  const meshGeometries: THREE.BufferGeometry[] = []
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      meshGeometries.push(positionOnlyGeometry(child as THREE.Mesh))
    }
  })

  if (meshGeometries.length === 0) return new THREE.BufferGeometry()
  if (meshGeometries.length === 1) return meshGeometries[0]

  const merged = mergeGeometries(meshGeometries, false)
  return merged ?? meshGeometries[0]
}

function normalizeGeometry(geo: THREE.BufferGeometry, targetHeight: number): THREE.BufferGeometry {
  geo.computeBoundingBox()
  const bbox = geo.boundingBox
  if (!bbox) return geo

  const { scale, offset } = unitModelTransform(
    {
      min: { x: bbox.min.x, y: bbox.min.y, z: bbox.min.z },
      max: { x: bbox.max.x, y: bbox.max.y, z: bbox.max.z },
    },
    targetHeight,
  )

  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(offset.x, offset.y, offset.z),
    new THREE.Quaternion(),
    new THREE.Vector3(scale, scale, scale),
  )
  geo.applyMatrix4(m)
  geo.computeVertexNormals()
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

function getNormalizedGeometry(url: string, obj: THREE.Object3D): THREE.BufferGeometry {
  const cached = geometryCache.get(url)
  if (cached) return cached
  const merged = mergeObjectGeometry(obj)
  const normalized = normalizeGeometry(merged, UNIT_MODEL_HEIGHT)
  geometryCache.set(url, normalized)
  return normalized
}

export function useUnitModel(url: string): THREE.BufferGeometry {
  const obj = useLoader(OBJLoader, url)
  return useMemo(() => getNormalizedGeometry(url, obj), [url, obj])
}
