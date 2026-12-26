/**
 * Lays the order token on every planet the way the board does (real model, real art) and checks
 * that it covers the hexagon printed on that tile.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import sharp from 'sharp'
import type * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { PLANET_MANIFEST } from '../../../engine/fixtures/planetManifest'
import { planetId } from '../../../engine/types'
import { worldModelUrl } from '../../constants'
import { firstMeshGeometry, splitGeometry, type SplitModel } from '../useWorldModel'
import {
  ORDER_MARKER_MODEL_WIDTH,
  orderSlotPlacement,
  type OrderSlotPlacement,
} from './orderSlotGeometry'

const PUBLIC = resolve(import.meta.dirname, '../../../../public')

function parseModel(url: string): THREE.BufferGeometry {
  const geometry = firstMeshGeometry(new OBJLoader().parse(readFileSync(PUBLIC + url, 'utf8')))
  if (!geometry) throw new Error(`no mesh in ${url}`)
  return geometry
}

interface Tile {
  model: SplitModel
  placement: OrderSlotPlacement
  gray: Uint8Array
  size: number
}

/** What the board shows at a planet-local point: the art under the top face, brightness 0..1. */
function brightnessAt(tile: Tile, x: number, z: number): number {
  const pos = tile.model.topGeo.getAttribute('position')
  const uv = tile.model.topGeo.getAttribute('uv')
  for (let i = 0; i < pos.count; i += 3) {
    const [ax, az, bx, bz, cx, cz] = [0, 1, 2].flatMap((k) => [pos.getX(i + k), pos.getZ(i + k)])
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az)
    const b = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area
    const c = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area
    const a = 1 - b - c
    if (Math.min(a, b, c) < -1e-6) continue
    const u = a * uv.getX(i) + b * uv.getX(i + 1) + c * uv.getX(i + 2)
    const v = a * uv.getY(i) + b * uv.getY(i + 1) + c * uv.getY(i + 2)
    const px = Math.min(tile.size - 1, Math.floor(u * tile.size))
    const py = Math.min(tile.size - 1, Math.floor((1 - v) * tile.size))
    return tile.gray[py * tile.size + px] / 255
  }
  return 0
}

/** hexagon.obj's outline, half-width 1: how far out a point is, 1 = on the edge. */
const HEX_HALF_HEIGHT = 0.335556 / 0.4
const hexRadius = (x: number, z: number) =>
  Math.max(Math.abs(z) / HEX_HALF_HEIGHT, Math.abs(x) + Math.abs(z) / (2 * HEX_HALF_HEIGHT))

const GRID = Array.from({ length: 41 }, (_, i) => (i - 20) / 20)
const INSIDE = GRID.flatMap((z) => GRID.map((x) => ({ x, z }))).filter(
  (p) => hexRadius(p.x, p.z) <= 0.97,
)

interface Nudge {
  dx?: number
  dz?: number
  size?: number
}

/** The art under the token, normalized; `nudge` moves or resizes the token (in half-widths). */
function artUnderToken(tile: Tile, { dx = 0, dz = 0, size = 1 }: Nudge = {}): number[] {
  const half = (tile.placement.scale * ORDER_MARKER_MODEL_WIDTH) / 2
  const values = INSIDE.map((p) =>
    brightnessAt(
      tile,
      tile.placement.x + (p.x * size + dx) * half,
      tile.placement.z + (p.z * size + dz) * half,
    ),
  )
  return normalize(values)
}

function normalize(values: number[]): number[] {
  const mean = values.reduce((s, v) => s + v, 0) / values.length
  const norm = Math.hypot(...values.map((v) => v - mean))
  return values.map((v) => (v - mean) / norm)
}

const correlation = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0)

const tiles = new Map<string, Tile>()
/** The hexagon is the same print on every tile, so their average is the reference. */
let reference: number[] = []

beforeAll(async () => {
  for (const planet of PLANET_MANIFEST) {
    const { data, info } = await sharp(resolve(PUBLIC, `assets/planets/${planet.id}.jpg`))
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const model = splitGeometry(parseModel(planet.modelUrl ?? worldModelUrl(planet.directions)))
    const placement = orderSlotPlacement(planetId(planet.id), model.uvTransform)
    tiles.set(planet.id, { model, placement, gray: new Uint8Array(data), size: info.width })
  }
  reference = averagePrint()
})

function averagePrint(nudge?: Nudge): number[] {
  const all = [...tiles.values()].map((t) => artUnderToken(t, nudge))
  return normalize(INSIDE.map((_, i) => all.reduce((s, a) => s + a[i], 0)))
}

/** How well a print matches its own mirror image: highest when it is centered. */
function symmetry(print: number[], sx: number, sz: number): number {
  const at = new Map(INSIDE.map((p, i) => [`${p.x},${p.z}`, print[i]]))
  const mirrored = INSIDE.map((p) => at.get(`${p.x * sx || 0},${p.z * sz || 0}`)!)
  return correlation(print, mirrored)
}

describe('order token placement', () => {
  it('uses the real width of hexagon.obj', () => {
    const hexagon = parseModel('/assets/models/hexagon.obj')
    hexagon.computeBoundingBox()
    const box = hexagon.boundingBox!
    expect(box.max.x - box.min.x).toBeCloseTo(ORDER_MARKER_MODEL_WIDTH, 5)
    expect(box.max.x + box.min.x).toBeCloseTo(0, 5)
  })

  it('the shared reference is centered on the printed hexagon', () => {
    const leftRight = symmetry(reference, -1, 1)
    const upDown = symmetry(reference, 1, -1)
    for (const d of [-0.04, 0.04]) {
      expect(symmetry(averagePrint({ dx: d }), -1, 1)).toBeLessThan(leftRight)
      expect(symmetry(averagePrint({ dz: d }), 1, -1)).toBeLessThan(upDown)
    }
  })

  it.each(PLANET_MANIFEST.map((p) => p.id))('%s: covers the printed hexagon', (id) => {
    const tile = tiles.get(id)!
    const fit = correlation(artUnderToken(tile), reference)
    expect(fit).toBeGreaterThan(0.9)
    const nudges: Nudge[] = [
      { dx: 0.06 },
      { dx: -0.06 },
      { dz: 0.06 },
      { dz: -0.06 },
      { size: 1.06 },
      { size: 0.94 },
    ]
    for (const nudge of nudges) {
      const nudged = correlation(artUnderToken(tile, nudge), reference)
      expect(nudged, `better at ${JSON.stringify(nudge)}`).toBeLessThan(fit)
    }
  })
})
