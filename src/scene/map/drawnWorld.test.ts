import { afterEach, describe, expect, it, vi } from 'vitest'
import { TILE, TILE_SIZE, tileFrame } from '../../drawn'
import { drawnWorldUrl, parseDrawnWorldUrl } from '../../engine/drawnWorldUrl'
import { planetEntry, setCustomPieces } from '../../engine/customPieces'
import type { Direction } from '../../engine/types'
import { applyCustomRules } from '../../live/customRules'
import { withUmoja } from '../../live/projection/__fixtures__/customCatalog'
import { DIRECTION_AXIS } from '../constants'
import { WorldLoader, drawnWorldGeometry } from './drawnWorld'
import { orderSlotPlacement } from './tokens/orderSlotGeometry'
import { firstMeshGeometry, splitGeometry } from './useWorldModel'
import type { PlanetId } from '../../engine/types'

const SETS: Direction[][] = [['U'], ['L', 'R'], ['U', 'R', 'D'], ['U', 'L', 'R', 'D'], []]
const points = (geometry: ReturnType<typeof drawnWorldGeometry>) => {
  const position = geometry.getAttribute('position')
  return Array.from({ length: position.count }, (_, i) => ({
    x: position.getX(i),
    y: position.getY(i),
    z: position.getZ(i),
  }))
}

describe('the model of a drawn planet', () => {
  it.each(SETS.map((sides) => [sides]))('has connectors on %j and nowhere else', (sides) => {
    const all = points(drawnWorldGeometry(sides, false))
    for (const side of ['U', 'L', 'R', 'D'] as const) {
      const axis = DIRECTION_AXIS[side]
      const reach = Math.max(...all.map((p) => p.x * axis.x + p.z * axis.z))
      expect(reach).toBeCloseTo(sides.includes(side) ? TILE.connectorReach : TILE.groundRadius)
      if (!sides.includes(side)) continue
      // The end that meets the neighbour's has the printed width.
      const end = all.filter((p) => p.x * axis.x + p.z * axis.z > TILE.connectorReach - 0.001)
      const across = end.map((p) => p.x * axis.z - p.z * axis.x)
      expect(Math.max(...across)).toBeCloseTo(TILE.connectorHalfWidth)
      expect(Math.min(...across)).toBeCloseTo(-TILE.connectorHalfWidth)
    }
  })

  it('carries a moon at the top right, where Moria has it', () => {
    const all = points(drawnWorldGeometry(['L'], true))
    expect(Math.max(...all.map((p) => p.x))).toBeCloseTo(TILE.moonCentre + TILE.moonRadius)
    expect(Math.min(...all.map((p) => p.z))).toBeCloseTo(-TILE.moonCentre - TILE.moonRadius)
  })

  it.each([false, true])('all of its top faces up and shows the picture (moon: %s)', (moon) => {
    const { topGeo, restGeo, uvTransform } = splitGeometry(drawnWorldGeometry(['U', 'D'], moon))
    const uv = topGeo.getAttribute('uv')
    for (const p of points(topGeo)) expect(p.y).toBeCloseTo(0.2)
    expect(restGeo.getAttribute('position').count).toBeGreaterThan(0)
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0)
      expect(uv.getX(i)).toBeLessThanOrEqual(1)
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0)
      expect(uv.getY(i)).toBeLessThanOrEqual(1)
    }
    expect(uvTransform.scale).toBeCloseTo(tileFrame(moon).unit / TILE_SIZE, 3)
  })
})

describe('its name', () => {
  it('says which model to build', () => {
    expect(drawnWorldUrl(['R', 'U'], true)).toBe('drawn-world:UR+moon')
    expect(parseDrawnWorldUrl('drawn-world:UR+moon')).toEqual({
      directions: ['U', 'R'],
      moon: true,
    })
    expect(parseDrawnWorldUrl(drawnWorldUrl([], false))).toEqual({ directions: [], moon: false })
    expect(parseDrawnWorldUrl('/assets/models/WorldUR.obj')).toBeNull()
  })

  it('makes the loader build it, while printed models still come from their file', () => {
    const built = vi.fn()
    new WorldLoader().load('drawn-world:U', built)
    expect(firstMeshGeometry(built.mock.calls[0]![0])).not.toBeNull()

    const file = vi
      .spyOn(Object.getPrototypeOf(WorldLoader.prototype), 'load')
      .mockImplementation(() => {})
    new WorldLoader().load('/assets/models/WorldU.obj', built)
    expect(file).toHaveBeenCalledOnce()
    file.mockRestore()
  })
})

describe('the order field of a drawn planet', () => {
  afterEach(() => setCustomPieces(null))
  it('lies where the picture shows it', () => {
    applyCustomRules(withUmoja(), false)
    const { directions } = planetEntry('umoja_prime')!
    const { uvTransform } = splitGeometry(drawnWorldGeometry(directions, true))
    const { x, z, scale } = orderSlotPlacement('umoja_prime' as PlanetId, uvTransform)
    expect(x).toBeCloseTo(TILE.orderSlot.x, 2)
    expect(z).toBeCloseTo(TILE.orderSlot.y, 2)
    expect(scale * 0.8).toBeCloseTo(TILE.orderSlot.width, 2)
  })
})
