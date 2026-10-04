/**
 * A Defend-order GUARD token on the board (Brood War BW6, `DEF-BW-040`) — inert, one per
 * `PlanetState.guardTokens` entry, drawn by `BoardTokenMarkers.tsx`.
 *
 * The scan (`guardtoken.jpg`) is ONE hexagonal face on a black field, not a packed two-face layout,
 * so neither `square.obj` nor the coin fits it. The face is a flat `ShapeGeometry` cut along
 * `GUARD_TOKEN_OUTLINE` (measured off the scan, in its own UV space): a `ShapeGeometry`'s generated
 * UVs are its shape coordinates, so building the shape IN UV space and only then centring/scaling
 * the positions makes the face show exactly the printed token and never the black corners. A thin
 * dark slab of the same outline underneath gives it the cardboard edge. Rotated to lie flat with
 * the scan's top toward world −Z, which is screen-up for every camera in this repo.
 *
 * No handlers: a guard token is spent from the combat viewport (`UseGuardToken`), never by touching
 * it on the map, and a handler-less mesh never steals a tap from the area ring under it.
 */
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { loadCappedTexture } from '../../lib/cappedTexture'
import { GUARD_TOKEN_ART, GUARD_TOKEN_OUTLINE } from './boardTokenAssets'
import { GUARD_TOKEN_SIZE } from './boardTokenGeometry'

const THICKNESS = 0.025
const EDGE_COLOR = '#1b1f27'

function outlineShape(): THREE.Shape {
  const shape = new THREE.Shape()
  GUARD_TOKEN_OUTLINE.forEach(([u, v], i) => (i === 0 ? shape.moveTo(u, v) : shape.lineTo(u, v)))
  shape.closePath()
  return shape
}

/** Built once, shared by every guard token (never disposed — module lifetime, like the unit-model
 *  geometry caches). */
let faceGeometry: THREE.BufferGeometry | null = null
let slabGeometry: THREE.BufferGeometry | null = null
function geometries(): { face: THREE.BufferGeometry; slab: THREE.BufferGeometry } {
  if (!faceGeometry || !slabGeometry) {
    const shape = outlineShape()
    faceGeometry = new THREE.ShapeGeometry(shape)
      .translate(-0.5, -0.5, 0)
      .scale(GUARD_TOKEN_SIZE, GUARD_TOKEN_SIZE, 1)
      .rotateX(-Math.PI / 2)
      .translate(0, THICKNESS + 0.001, 0)
    slabGeometry = new THREE.ExtrudeGeometry(shape, { depth: THICKNESS, bevelEnabled: false })
      .translate(-0.5, -0.5, 0)
      .scale(GUARD_TOKEN_SIZE, GUARD_TOKEN_SIZE, 1)
      .rotateX(-Math.PI / 2)
  }
  return { face: faceGeometry, slab: slabGeometry }
}

export function GuardTokenMarker({ position }: { position: [number, number, number] }) {
  const { face, slab } = useMemo(geometries, [])
  const material = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, color: '#8a8f99' }), [])
  useEffect(() => {
    let disposed = false
    let texture: THREE.Texture | null = null
    loadCappedTexture(GUARD_TOKEN_ART.url, (tex) => {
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
  }, [material])
  useEffect(() => () => material.dispose(), [material])

  return (
    <group position={position}>
      <mesh geometry={slab}>
        <meshStandardMaterial color={EDGE_COLOR} roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh geometry={face} material={material} />
    </group>
  )
}
