/**
 * The body of a planet with a drawn tile. The printed `World*.obj` models exist only for the
 * printed sets of connectors, and each lays its picture differently. This one is built for any set,
 * with the same measures, and lays the picture the way `src/drawn` draws it.
 */
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { TILE, TILE_SIZE, tileFrame } from '../../drawn'
import type { Direction } from '../../engine/types'
import { DIRECTION_AXIS } from '../constants'
import { parseDrawnWorldUrl } from '../../engine/drawnWorldUrl'

const TOP = 0.2

interface Point {
  x: number
  z: number
}

const ring = (cx: number, cz: number, radius: number, steps: number): Point[] =>
  Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2
    return { x: cx + Math.cos(angle) * radius, z: cz + Math.sin(angle) * radius }
  })

/** The disc with its connectors, seen from the middle: one distance for every angle. */
function outline(directions: readonly Direction[]): Point[] {
  const { groundRadius, connectorHalfWidth: half, connectorReach: reach } = TILE
  const angles = new Set(ring(0, 0, 1, 72).map((p) => Math.atan2(p.z, p.x)))
  const arms = directions.map((direction) => DIRECTION_AXIS[direction])
  for (const arm of arms) {
    const middle = Math.atan2(arm.z, arm.x)
    for (const offset of [Math.atan(half / reach), Math.asin(half / groundRadius)]) {
      for (const angle of [middle + offset, middle - offset]) {
        angles.add(Math.atan2(Math.sin(angle), Math.cos(angle)))
      }
    }
  }
  return [...angles]
    .sort((a, b) => a - b)
    .map((angle) => {
      const x = Math.cos(angle)
      const z = Math.sin(angle)
      const distance = arms.reduce<number>((far, arm) => {
        const along = x * arm.x + z * arm.z
        const across = Math.abs(x * arm.z - z * arm.x)
        return along <= 0 ? far : Math.max(far, Math.min(reach / along, half / across))
      }, groundRadius)
      return { x: x * distance, z: z * distance }
    })
}

/** The strip between the planet and its moon. */
function bridge(): Point[] {
  const side = TILE.bridgeHalfWidth * Math.SQRT1_2
  const near = (TILE.groundRadius - 0.1) * Math.SQRT1_2
  const far = TILE.moonCentre - (TILE.moonRadius - 0.1) * Math.SQRT1_2
  return [
    { x: near - side, z: -near - side },
    { x: far - side, z: -far - side },
    { x: far + side, z: -far + side },
    { x: near + side, z: -near + side },
  ]
}

/** A flat top and upright sides over an outline that runs clockwise as seen from above. */
function addBlock(out: number[], points: readonly Point[], centre: Point): void {
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!
    out.push(centre.x, TOP, centre.z, b.x, TOP, b.z, a.x, TOP, a.z)
    out.push(a.x, TOP, a.z, b.x, TOP, b.z, b.x, 0, b.z)
    out.push(a.x, TOP, a.z, b.x, 0, b.z, a.x, 0, a.z)
  })
}

export function drawnWorldGeometry(
  directions: readonly Direction[],
  moon: boolean,
): THREE.BufferGeometry {
  const positions: number[] = []
  addBlock(positions, outline(directions), { x: 0, z: 0 })
  if (moon) {
    const strip = bridge()
    addBlock(positions, strip, {
      x: strip.reduce((sum, p) => sum + p.x, 0) / strip.length,
      z: strip.reduce((sum, p) => sum + p.z, 0) / strip.length,
    })
    const centre = { x: TILE.moonCentre, z: -TILE.moonCentre }
    addBlock(positions, ring(centre.x, centre.z, TILE.moonRadius, 48), centre)
  }
  const frame = tileFrame(moon)
  const uvs: number[] = []
  for (let i = 0; i < positions.length; i += 3) {
    uvs.push(
      (frame.centreX + positions[i]! * frame.unit) / TILE_SIZE,
      1 - (frame.centreY + positions[i + 2]! * frame.unit) / TILE_SIZE,
    )
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  return geometry
}

/** Loads a printed model from its file and builds the one of a drawn tile. */
export class WorldLoader extends OBJLoader {
  override load(...args: Parameters<OBJLoader['load']>): void {
    const [url, onLoad] = args
    const drawn = parseDrawnWorldUrl(url)
    if (!drawn) return super.load(...args)
    onLoad(new THREE.Group().add(new THREE.Mesh(drawnWorldGeometry(drawn.directions, drawn.moon))))
  }
}
