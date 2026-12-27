/**
 * A flat cardboard token cut along its printed outline: the guard token (Brood War BW6,
 * `DEF-BW-040`) and the scenario items (`SCEN-BW-080`). Inert.
 *
 * The face is a `ShapeGeometry` cut in the scan's own UV space, whose generated UVs are its shape
 * coordinates; only then is it centred and scaled. So it shows exactly the printed token and never
 * the black corners of the scan.
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { ScenarioItem } from '../../../engine/types'
import { loadCappedTexture } from '../../lib/cappedTexture'
import {
  GUARD_TOKEN_ART,
  GUARD_TOKEN_OUTLINE,
  SCENARIO_ITEM_ART,
  SCENARIO_ITEM_OUTLINE,
} from './boardTokenAssets'
import { GUARD_TOKEN_SIZE, SCENARIO_ITEM_SIZE } from './boardTokenGeometry'

const THICKNESS = 0.025
const EDGE_COLOR = '#1b1f27'

type Outline = readonly (readonly [number, number])[]
interface TokenGeometry {
  face: THREE.BufferGeometry
  slab: THREE.BufferGeometry
}

/** One per outline, shared by its tokens (never disposed: module lifetime, like the unit models). */
const geometryByOutline = new Map<Outline, TokenGeometry>()
function geometryOf(outline: Outline, size: number): TokenGeometry {
  const known = geometryByOutline.get(outline)
  if (known) return known
  const shape = new THREE.Shape()
  outline.forEach(([u, v], i) => (i === 0 ? shape.moveTo(u, v) : shape.lineTo(u, v)))
  shape.closePath()
  const built = {
    face: new THREE.ShapeGeometry(shape)
      .translate(-0.5, -0.5, 0)
      .scale(size, size, 1)
      .rotateX(-Math.PI / 2)
      .translate(0, THICKNESS + 0.001, 0),
    slab: new THREE.ExtrudeGeometry(shape, { depth: THICKNESS, bevelEnabled: false })
      .translate(-0.5, -0.5, 0)
      .scale(size, size, 1)
      .rotateX(-Math.PI / 2),
  }
  geometryByOutline.set(outline, built)
  return built
}

function FlatTokenMarker({
  artUrl,
  outline,
  size,
  scale = 1,
}: {
  artUrl: string
  outline: Outline
  size: number
  scale?: number
}) {
  const { face, slab } = geometryOf(outline, size)
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, color: '#8a8f99' }),
    [],
  )
  useEffect(() => {
    let disposed = false
    let texture: THREE.Texture | null = null
    loadCappedTexture(artUrl, (tex) => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      texture = tex
      material.map = tex
      material.color.set('#ffffff')
      material.needsUpdate = true
    })
    return () => {
      disposed = true
      if (texture) {
        material.map = null
        texture.dispose()
      }
    }
  }, [artUrl, material])
  useEffect(() => () => material.dispose(), [material])

  return (
    <group scale={scale}>
      <mesh geometry={slab}>
        <meshStandardMaterial color={EDGE_COLOR} roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh geometry={face} material={material} />
    </group>
  )
}

export function GuardTokenMarker() {
  return (
    <FlatTokenMarker
      artUrl={GUARD_TOKEN_ART.url}
      outline={GUARD_TOKEN_OUTLINE}
      size={GUARD_TOKEN_SIZE}
    />
  )
}

export function ScenarioItemMarker({ item, scale }: { item: ScenarioItem; scale?: number }) {
  return (
    <FlatTokenMarker
      artUrl={SCENARIO_ITEM_ART[item].url}
      outline={SCENARIO_ITEM_OUTLINE}
      size={SCENARIO_ITEM_SIZE}
      scale={scale}
    />
  )
}
