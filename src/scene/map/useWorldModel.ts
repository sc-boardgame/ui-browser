/**
 * Load a World*.obj variant and split it into two shared geometries:
 *   - `topGeo`: the top-facing surface (disc + route-stub tops) — textured with the
 *     planet marker. The model's UVs map the disc art onto the disc face and let the
 *     image's black corners fall on the stub tips / outside the disc, so the DISC never
 *     shows black (doc 04 §6.1 option 1 — geometry/UV crop; verified against the models).
 *   - `restGeo`: the block sides / bottom — a neutral dark material.
 *
 * The parsed OBJ (via useLoader) is cached by url by R3F; the SPLIT result is memoized in
 * a module cache so every planet using the same variant shares one pair of geometries
 * (doc 02 §7 — don't re-parse or re-split per planet).
 *
 * Also derives `uvTransform` — this variant's own top-face UV↔local-space mapping (see
 * `topFaceUvTransform.ts`'s header for why this must be per-variant, not a single shared
 * constant). Computed once per split (same cache), from the SAME top-face position/uv data
 * `topGeo` already carries.
 */
import { useMemo } from 'react'
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { useLoader } from '@react-three/fiber'
import {
  deriveTopFaceUvTransform,
  type TopFaceUvPoint,
  type TopFaceUvTransform,
} from './topFaceUvTransform'

export interface SplitModel {
  topGeo: THREE.BufferGeometry
  restGeo: THREE.BufferGeometry
  /** This variant's derived top-face UV→local transform (see `topFaceUvTransform.ts`). */
  uvTransform: TopFaceUvTransform
}

const splitCache = new Map<string, SplitModel>()

/** Faces whose (interpolated) normal points sufficiently up are "top" faces. */
const TOP_NORMAL_Y = 0.5

export function firstMeshGeometry(obj: THREE.Object3D): THREE.BufferGeometry | null {
  let found: THREE.BufferGeometry | null = null
  obj.traverse((child) => {
    if (!found && (child as THREE.Mesh).isMesh) {
      found = (child as THREE.Mesh).geometry as THREE.BufferGeometry
    }
  })
  return found
}

/** Exported for tests, which split the real models without a loader. */
export function splitGeometry(geo: THREE.BufferGeometry): SplitModel {
  const src = geo.index ? geo.toNonIndexed() : geo
  const pos = src.getAttribute('position')
  const uv = src.getAttribute('uv')
  const nrm = src.getAttribute('normal')

  const topPos: number[] = []
  const topUv: number[] = []
  const topNrm: number[] = []
  const restPos: number[] = []
  const restUv: number[] = []
  const restNrm: number[] = []

  const triCount = pos.count / 3
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const faceN = new THREE.Vector3()

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3
    // Prefer the geometric face normal (robust even if vertex normals are missing).
    a.fromBufferAttribute(pos, i0)
    b.fromBufferAttribute(pos, i0 + 1)
    c.fromBufferAttribute(pos, i0 + 2)
    faceN.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize()
    const isTop = faceN.y > TOP_NORMAL_Y

    const dstPos = isTop ? topPos : restPos
    const dstUv = isTop ? topUv : restUv
    const dstNrm = isTop ? topNrm : restNrm
    for (let k = 0; k < 3; k++) {
      const vi = i0 + k
      dstPos.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi))
      if (uv) dstUv.push(uv.getX(vi), uv.getY(vi))
      if (nrm) dstNrm.push(nrm.getX(vi), nrm.getY(vi), nrm.getZ(vi))
    }
  }

  const build = (p: number[], u: number[], n: number[]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    if (u.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2))
    if (n.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
    else g.computeVertexNormals()
    return g
  }

  const topGeo = build(topPos, topUv, topNrm)
  return {
    topGeo,
    restGeo: build(restPos, restUv, restNrm),
    uvTransform: deriveTopFaceUvTransform(extractUvPoints(topGeo)),
  }
}

/** Reads back the (x, z, u, v) samples `deriveTopFaceUvTransform` needs from a geometry
 *  that already carries `position` + `uv` (i.e. `topGeo`, built just above). */
function extractUvPoints(geo: THREE.BufferGeometry): TopFaceUvPoint[] {
  const pos = geo.getAttribute('position')
  const uv = geo.getAttribute('uv')
  if (!pos || !uv) return []
  const points: TopFaceUvPoint[] = []
  for (let i = 0; i < pos.count; i++) {
    points.push({ x: pos.getX(i), z: pos.getZ(i), u: uv.getX(i), v: uv.getY(i) })
  }
  return points
}

function getSplitModel(url: string, obj: THREE.Object3D): SplitModel {
  const cached = splitCache.get(url)
  if (cached) return cached
  const geo = firstMeshGeometry(obj)
  const model = geo
    ? splitGeometry(geo)
    : {
        topGeo: new THREE.BufferGeometry(),
        restGeo: new THREE.BufferGeometry(),
        uvTransform: deriveTopFaceUvTransform([]),
      }
  splitCache.set(url, model)
  return model
}

export function useWorldModel(url: string): SplitModel {
  const obj = useLoader(OBJLoader, url)
  return useMemo(() => getSplitModel(url, obj), [url, obj])
}
