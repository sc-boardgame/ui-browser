/**
 * Load the transport coin `.obj` model (`coin8.obj`) and normalize it to a single, shared,
 * ready-to-render `BufferGeometry`: base at y=0, centered on X/Z, scaled so its widest X/Z
 * span is exactly `TRANSPORT_COIN_DIAMETER`. Mirrors `useUnitModel.ts`'s load-once/cache-by-url
 * pattern, but — UNLIKE `useUnitModel.ts` (which strips `uv` since unit tokens are painted with
 * a solid faction-color material) — this KEEPS the model's `uv` attribute: the coin is
 * textured with the owner's per-leader `transport.jpg` (see `RouteMarkerToken.tsx`), so its
 * authored UVs (mapping the model's two flat caps onto `transport.jpg`'s two side-by-side round
 * faces — see `transportArt.ts`'s header) must survive normalization untouched. Only
 * `position`/`normal` are transformed by the baked scale+offset matrix; `uv` is left exactly as
 * parsed.
 *
 * `coin8.obj` has a single mesh ("Circle"), so no multi-mesh merge is needed (unlike
 * `useUnitModel.ts`'s generic `mergeObjectGeometry`) — just take that one mesh's geometry.
 *
 * The FINAL normalized geometry is cached in a module-level `Map<url, BufferGeometry>` so the
 * parse + normalize work happens once per url and is shared by every token that renders a
 * transport coin (on-route tokens and the floating drag copy alike).
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { useLoader } from '@react-three/fiber'
import { TRANSPORT_COIN_DIAMETER } from '../../sceneConstants'
import { transportModelTransform } from './transportModelGeometry'

const geometryCache = new Map<string, THREE.BufferGeometry>()

/** First mesh's geometry found by traversal — `coin8.obj` has exactly one, but traversal
 *  (rather than assuming the root IS the mesh) matches `useWorldModel.ts`'s own convention. */
function firstMeshGeometry(obj: THREE.Object3D): THREE.BufferGeometry | null {
  let found: THREE.BufferGeometry | null = null
  obj.traverse((child) => {
    if (!found && (child as THREE.Mesh).isMesh) {
      found = (child as THREE.Mesh).geometry as THREE.BufferGeometry
    }
  })
  return found
}

function normalizeGeometry(geo: THREE.BufferGeometry, targetDiameter: number): THREE.BufferGeometry {
  // Non-indexed clone so the transform below never mutates the loader's own cached geometry —
  // same defensive copy `useUnitModel.ts`/`useWorldModel.ts` take before baking a transform in.
  const out = geo.index ? geo.toNonIndexed() : geo.clone()
  out.computeBoundingBox()
  const bbox = out.boundingBox
  if (!bbox) return out

  const { scale, offset } = transportModelTransform(
    { min: { x: bbox.min.x, y: bbox.min.y, z: bbox.min.z }, max: { x: bbox.max.x, y: bbox.max.y, z: bbox.max.z } },
    targetDiameter,
  )

  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(offset.x, offset.y, offset.z),
    new THREE.Quaternion(),
    new THREE.Vector3(scale, scale, scale),
  )
  // `uv` is untouched by a position/normal matrix transform — exactly what we want kept as-is.
  out.applyMatrix4(m)
  out.computeVertexNormals()
  out.computeBoundingBox()
  out.computeBoundingSphere()
  return out
}

function getNormalizedGeometry(url: string, obj: THREE.Object3D): THREE.BufferGeometry {
  const cached = geometryCache.get(url)
  if (cached) return cached
  const geo = firstMeshGeometry(obj)
  const normalized = geo
    ? normalizeGeometry(geo, TRANSPORT_COIN_DIAMETER)
    : new THREE.BufferGeometry()
  geometryCache.set(url, normalized)
  return normalized
}

export function useTransportModel(url: string): THREE.BufferGeometry {
  const obj = useLoader(OBJLoader, url)
  return useMemo(() => getNormalizedGeometry(url, obj), [url, obj])
}
