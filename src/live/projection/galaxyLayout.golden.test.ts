import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { NavigationRoute, Side } from 'sc-console/core'
import type { Direction } from '../../engine/types'
import { deriveGalaxyLayout, rotateDirection, oppositeDirection } from './galaxyLayout'
import { engineToUiPlanetId } from './planetIdMap'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'

// The spike's permanent exit criterion (docs 01 §1.2 / §1.7): a full real-Setup galaxy lays out
// collision-free and fully placed, every route mutually adjacent + facing, stubs == dangling
// connectors. See __fixtures__/galaxySetup.json's `_provenance` for how it was recorded.
interface GoldenFixture {
  placedPlanetIds: string[]
  routes: NavigationRoute[]
}

const fixture: GoldenFixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('./__fixtures__/galaxySetup.json', import.meta.url)), 'utf8'),
)

const SIDE_TO_DIR: Record<Side, Direction> = { NORTH: 'U', EAST: 'R', SOUTH: 'D', WEST: 'L' }
const DIRECTION_AXIS: Record<Direction, { x: number; z: number }> = {
  U: { x: 0, z: -1 },
  D: { x: 0, z: 1 },
  L: { x: -1, z: 0 },
  R: { x: 1, z: 0 },
}

describe('galaxyLayout golden — real recorded 12-planet Setup', () => {
  const layout = deriveGalaxyLayout(fixture.routes, fixture.placedPlanetIds)

  it('is a full 12-planet galaxy with z-axis routes', () => {
    expect(fixture.placedPlanetIds.length).toBe(12)
    const normal = fixture.routes.filter((r) => r['@kind'] === 'NormalRoute')
    const zaxis = fixture.routes.filter((r) => r['@kind'] === 'ZAxisRoute')
    expect(normal.length).toBeGreaterThanOrEqual(11)
    expect(zaxis.length).toBeGreaterThan(0)
  })

  it('places every placed planet with no diagnostics', () => {
    for (const engineId of fixture.placedPlanetIds) {
      const uiId = engineToUiPlanetId(engineId)!
      expect(uiId, `${engineId} maps to a ui id`).toBeDefined()
      expect(layout.planets.has(uiId), `${uiId} positioned`).toBe(true)
    }
    // A clean, fully-connected real galaxy derives with zero diagnostics.
    expect(layout.diagnostics).toEqual([])
  })

  it('no two planets share a grid cell', () => {
    const cells = [...layout.planets.values()].map((p) => `${p.pos.x},${p.pos.z}`)
    expect(new Set(cells).size).toBe(cells.length)
  })

  it('every normal route: endpoints grid-adjacent with world-frame sides facing', () => {
    for (const r of fixture.routes) {
      if (r['@kind'] !== 'NormalRoute') continue
      const aUi = engineToUiPlanetId(r.a.planet)!
      const bUi = engineToUiPlanetId(r.b.planet)!
      const pa = layout.planets.get(aUi)!
      const pb = layout.planets.get(bUi)!
      const worldA = rotateDirection(SIDE_TO_DIR[r.a.side], pa.quarterTurns)
      const worldB = rotateDirection(SIDE_TO_DIR[r.b.side], pb.quarterTurns)
      const d = DIRECTION_AXIS[worldA]
      expect(pb.pos.x, `${aUi}->${bUi} adjacency x`).toBe(pa.pos.x + d.x)
      expect(pb.pos.z, `${aUi}->${bUi} adjacency z`).toBe(pa.pos.z + d.z)
      expect(worldB, `${aUi}<->${bUi} facing`).toBe(oppositeDirection(worldA))
    }
  })

  it('z-axis stubs match dangling printed connectors (printed sides carrying no normal route)', () => {
    // Independently recompute, per planet, the printed sides consumed by a normal route, and
    // assert the layout's stubs are exactly the manifest directions minus those.
    const usedByPlanet = new Map<string, Set<Direction>>()
    for (const r of fixture.routes) {
      if (r['@kind'] !== 'NormalRoute') continue
      for (const ep of [r.a, r.b]) {
        const uiId = engineToUiPlanetId(ep.planet)!
        const set = usedByPlanet.get(uiId) ?? new Set<Direction>()
        set.add(SIDE_TO_DIR[ep.side])
        usedByPlanet.set(uiId, set)
      }
    }
    for (const engineId of fixture.placedPlanetIds) {
      const uiId = engineToUiPlanetId(engineId)!
      const manifest = PLANET_MANIFEST_BY_ID.get(uiId)!
      const used = usedByPlanet.get(uiId) ?? new Set<Direction>()
      const expectedStubs = manifest.directions.filter((dir) => !used.has(dir))
      const actual = layout.planets.get(uiId)!.zAxisStubs
      expect(new Set(actual), `${uiId} stubs`).toEqual(new Set(expectedStubs))
    }
  })

  it('maps every z-axis route to its majorEnd stub snap id, and both ends back to the route', () => {
    for (const r of fixture.routes) {
      if (r['@kind'] !== 'ZAxisRoute') continue
      const majorUi = engineToUiPlanetId(r.majorEnd.planet)!
      const minorUi = engineToUiPlanetId(r.minorEnd.planet)!
      const expectedSnap = `zaxis-${majorUi}-${SIDE_TO_DIR[r.majorEnd.side]}`
      expect(layout.uiRouteByRouteId.get(r.id)).toBe(expectedSnap)
      expect(layout.routeIdByUiRoute.get(expectedSnap)).toBe(r.id)
      expect(layout.routeIdByUiRoute.get(`zaxis-${minorUi}-${SIDE_TO_DIR[r.minorEnd.side]}`)).toBe(r.id)
    }
  })

  it('zAxisRoutes carries both resolved ends for every real z-axis route, no diagnostics lost', () => {
    const zaxisWire = fixture.routes.filter((r) => r['@kind'] === 'ZAxisRoute')
    expect(layout.zAxisRoutes.length).toBe(zaxisWire.length)
    for (const r of zaxisWire) {
      if (r['@kind'] !== 'ZAxisRoute') continue
      const geom = layout.zAxisRoutes.find((z) => z.id === r.id)
      expect(geom, `zAxisRoutes entry for route ${r.id}`).toBeDefined()
      const majorUi = engineToUiPlanetId(r.majorEnd.planet)!
      const minorUi = engineToUiPlanetId(r.minorEnd.planet)!
      expect(geom!.ends).toEqual(
        expect.arrayContaining([
          { uiPlanetId: majorUi, direction: SIDE_TO_DIR[r.majorEnd.side], end: 'major' },
          { uiPlanetId: minorUi, direction: SIDE_TO_DIR[r.minorEnd.side], end: 'minor' },
        ]),
      )
      expect(geom!.ends.length).toBe(2)
    }
  })

  it('records one connection per normal route with round-tripping route ids', () => {
    const normalCount = fixture.routes.filter((r) => r['@kind'] === 'NormalRoute').length
    expect(layout.connections.length).toBe(normalCount)
    // Every route's named ui id resolves back to it. The reverse holds for everything but a
    // z-axis route's minor end, which resolves to the route without being its name (#28).
    for (const [wireId, uiRoute] of layout.uiRouteByRouteId) {
      expect(layout.routeIdByUiRoute.get(uiRoute)).toBe(wireId)
    }
    const minorSnaps = new Set(
      fixture.routes.flatMap((r) =>
        r['@kind'] === 'ZAxisRoute'
          ? [`zaxis-${engineToUiPlanetId(r.minorEnd.planet)}-${SIDE_TO_DIR[r.minorEnd.side]}`]
          : [],
      ),
    )
    for (const [uiRoute, wireId] of layout.routeIdByUiRoute) {
      if (minorSnaps.has(uiRoute)) continue
      expect(layout.uiRouteByRouteId.get(wireId)).toBe(uiRoute)
    }
  })
})
