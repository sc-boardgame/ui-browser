import { describe, it, expect } from 'vitest'
import type { NavigationRoute, Side } from 'sc-console/core'
import type { Direction } from '../../engine/types'
import { PLANET_MANIFEST_BY_ID } from '../../engine/fixtures/planetManifest'
import {
  deriveGalaxyLayout,
  rotateDirection,
  oppositeDirection,
  turnsBetween,
  rotationYForQuarterTurns,
  uiRouteId,
  zAxisSnapId,
  type GalaxyLayout,
} from './galaxyLayout'
import { engineToUiPlanetId } from './planetIdMap'

// ── test-local conventions (kept independent of the production module) ─────────
const SIDE_TO_DIR: Record<Side, Direction> = { NORTH: 'U', EAST: 'R', SOUTH: 'D', WEST: 'L' }

// DIRECTION_AXIS transcribed from src/scene/constants.ts (NOT imported — src/live may not depend
// on src/scene). The production DIR_DELTA must equal this; the adjacency property test below is
// what proves the two agree in practice.
const DIRECTION_AXIS: Record<Direction, { x: number; z: number }> = {
  U: { x: 0, z: -1 },
  D: { x: 0, z: 1 },
  L: { x: -1, z: 0 },
  R: { x: 1, z: 0 },
}

// The exact rotateY helper from src/scene/map/AreaMarkers.tsx — a planet-local {x,z} rotated
// about Y by phi (three's RotationY convention). Copied, not imported, to keep the boundary.
function rotateY(p: { x: number; z: number }, phi: number): { x: number; z: number } {
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  return { x: p.x * c + p.z * s, z: -p.x * s + p.z * c }
}

function normal(id: number, aP: string, aS: Side, bP: string, bS: Side): NavigationRoute {
  return { '@kind': 'NormalRoute', id, a: { planet: aP, side: aS }, b: { planet: bP, side: bS } }
}
function zaxis(id: number, mP: string, mS: Side, nP: string, nS: Side): NavigationRoute {
  return { '@kind': 'ZAxisRoute', id, majorEnd: { planet: mP, side: mS }, minorEnd: { planet: nP, side: nS } }
}

const approx = (a: number, b: number) => Math.abs(a - b) < 1e-9

/**
 * The load-bearing property (docs 01 §1.7): for every NormalRoute, the two endpoints are
 * grid-adjacent and their WORLD-frame connected sides face each other. Also asserts every
 * connection's ui planets exist in the layout. Returns nothing; throws via expect on failure.
 */
function assertAdjacencyAndFacing(
  layout: GalaxyLayout,
  routes: readonly NavigationRoute[],
): void {
  for (const r of routes) {
    if (r['@kind'] !== 'NormalRoute') continue
    const aUi = engineToUiPlanetId(r.a.planet)
    const bUi = engineToUiPlanetId(r.b.planet)
    if (!aUi || !bUi) continue // unknown planets are skipped by design
    const pa = layout.planets.get(aUi)
    const pb = layout.planets.get(bUi)
    expect(pa, `${aUi} placed`).toBeDefined()
    expect(pb, `${bUi} placed`).toBeDefined()
    // world-frame side of each endpoint's PRINTED connector
    const worldA = rotateDirection(SIDE_TO_DIR[r.a.side], pa!.quarterTurns)
    const worldB = rotateDirection(SIDE_TO_DIR[r.b.side], pb!.quarterTurns)
    // adjacency: b sits one grid step from a along a's world-frame side
    const d = DIRECTION_AXIS[worldA]
    expect(pb!.pos.x).toBe(pa!.pos.x + d.x)
    expect(pb!.pos.z).toBe(pa!.pos.z + d.z)
    // facing: the two connectors point at each other
    expect(worldB).toBe(oppositeDirection(worldA))
  }
}

describe('galaxyLayout — direction arithmetic', () => {
  it('rotates U→R→D→L for positive quarter-turns', () => {
    expect(rotateDirection('U', 1)).toBe('R')
    expect(rotateDirection('R', 1)).toBe('D')
    expect(rotateDirection('D', 1)).toBe('L')
    expect(rotateDirection('L', 1)).toBe('U')
    expect(rotateDirection('U', 4)).toBe('U')
    expect(rotateDirection('U', -1)).toBe('L')
  })
  it('opposite is a half-turn; turnsBetween inverts it', () => {
    expect(oppositeDirection('U')).toBe('D')
    expect(oppositeDirection('R')).toBe('L')
    expect(turnsBetween('U', 'R')).toBe(1)
    expect(turnsBetween('U', 'U')).toBe(0)
    expect(turnsBetween('R', 'U')).toBe(3)
  })
})

describe('galaxyLayout — rotationY sign (proven vs AreaMarkers rotateY)', () => {
  // A planet-local direction vector, once rotated by rotationY, MUST land on the world-frame
  // direction the quarter-turn arithmetic predicts. This pins the sign of rotationY.
  const dirs: Direction[] = ['U', 'R', 'D', 'L']
  for (const q of [0, 1, 2, 3]) {
    for (const d of dirs) {
      it(`local ${d} @ ${q} quarter-turns lands on world ${rotateDirection(d, q)}`, () => {
        const phi = rotationYForQuarterTurns(q)
        const rotated = rotateY(DIRECTION_AXIS[d], phi)
        const expected = DIRECTION_AXIS[rotateDirection(d, q)]
        expect(approx(rotated.x, expected.x)).toBe(true)
        expect(approx(rotated.z, expected.z)).toBe(true)
      })
    }
  }
})

describe('galaxyLayout — placement', () => {
  it('anchors the first planet at the origin, rotation 0', () => {
    // abaddon (printed L,R) —R— chausara (printed U,L): abaddon's R faces chausara's L.
    const routes = [normal(0, 'abaddon', 'EAST', 'chau_sara', 'WEST')]
    const layout = deriveGalaxyLayout(routes, ['abaddon', 'chau_sara'])
    const abaddon = layout.planets.get('abaddon')!
    expect(abaddon.pos).toEqual({ x: 0, z: 0 })
    expect(abaddon.quarterTurns).toBe(0)
    expect(abaddon.rotationY).toBe(0)
    expect(layout.diagnostics).toEqual([])
  })

  it('2-planet chain: neighbour steps to +X and rotates to face back', () => {
    const routes = [normal(0, 'abaddon', 'EAST', 'chau_sara', 'WEST')]
    const layout = deriveGalaxyLayout(routes, ['abaddon', 'chau_sara'])
    const chausara = layout.planets.get('chausara')!
    // abaddon EAST→R (world R, since quarterTurns 0) → neighbour at (+1, 0)
    expect(chausara.pos).toEqual({ x: 1, z: 0 })
    // chausara printed side WEST→L must face back toward abaddon (world L). turnsBetween(L, L)=0.
    expect(chausara.quarterTurns).toBe(0)
    assertAdjacencyAndFacing(layout, routes)
  })

  it('2-planet chain requiring a real rotation', () => {
    // abaddon R —(faces)— vyctorv's printed EAST(R). To face abaddon (world L), vyctorv's R must
    // rotate to L: turnsBetween(R→L) = 2 quarter-turns.
    const routes = [normal(0, 'abaddon', 'EAST', 'vyctor_v', 'EAST')]
    const layout = deriveGalaxyLayout(routes, ['abaddon', 'vyctor_v'])
    const vyctorv = layout.planets.get('vyctorv')!
    expect(vyctorv.pos).toEqual({ x: 1, z: 0 })
    expect(vyctorv.quarterTurns).toBe(2)
    expect(vyctorv.rotationY).toBe(rotationYForQuarterTurns(2))
    assertAdjacencyAndFacing(layout, routes)
  })

  it('L-shaped 3-planet growth with a non-zero rotation', () => {
    // dylariv (all sides) at origin.
    //  route0: dylariv EAST —R— braken NORTH → braken at (+1,0). braken's printed NORTH(U) must
    //          rotate to face WEST(L, back toward dylariv): turnsBetween(U→L)=3 → 3 quarter-turns.
    //  route1: dylariv SOUTH —D— halcyon NORTH → halcyon at (0,+1). halcyon's NORTH(U) already
    //          faces UP toward dylariv (opposite of D): 0 quarter-turns.
    // The two neighbours occupy different cells (an L), and braken is genuinely rotated.
    const routes = [
      normal(0, 'dylar_iv', 'EAST', 'braken', 'NORTH'),
      normal(1, 'dylar_iv', 'SOUTH', 'halcyon', 'NORTH'),
    ]
    const layout = deriveGalaxyLayout(routes, ['dylar_iv', 'braken', 'halcyon'])
    expect(layout.planets.get('dylariv')!.pos).toEqual({ x: 0, z: 0 })
    const braken = layout.planets.get('braken')!
    expect(braken.pos).toEqual({ x: 1, z: 0 })
    expect(braken.quarterTurns).toBe(3)
    expect(braken.rotationY).toBe(rotationYForQuarterTurns(3))
    const halcyon = layout.planets.get('halcyon')!
    expect(halcyon.pos).toEqual({ x: 0, z: 1 })
    expect(halcyon.quarterTurns).toBe(0)
    // no two planets share a cell
    const cells = [...layout.planets.values()].map((p) => `${p.pos.x},${p.pos.z}`)
    expect(new Set(cells).size).toBe(cells.length)
    assertAdjacencyAndFacing(layout, routes)
    expect(layout.diagnostics).toEqual([])
  })

  it('forced extra route (both ends positioned) that AGREES records no diagnostic', () => {
    // A 4-cycle: dylariv(0,0) — helios(+1,0) — torus(+1,+1) — braken(0,+1) — back to dylariv.
    // braken's printed sides are NORTH+EAST, exactly what the two corner routes need. The closing
    // route (dylariv SOUTH ↔ braken NORTH) is forced (both ends already positioned); it must agree.
    const routes = [
      normal(0, 'dylar_iv', 'EAST', 'helios', 'WEST'), // helios at (1,0)
      normal(1, 'helios', 'SOUTH', 'torus', 'NORTH'), // torus at (1,1)
      normal(2, 'torus', 'WEST', 'braken', 'EAST'), // braken at (0,1)
      normal(3, 'dylar_iv', 'SOUTH', 'braken', 'NORTH'), // forced: braken already placed
    ]
    const layout = deriveGalaxyLayout(routes, ['dylar_iv', 'helios', 'torus', 'braken'])
    // The forced route must be consistent → no diagnostic.
    expect(layout.diagnostics).toEqual([])
    assertAdjacencyAndFacing(layout, routes)
    // 4 planets, 4 distinct cells
    const cells = [...layout.planets.values()].map((p) => `${p.pos.x},${p.pos.z}`)
    expect(new Set(cells).size).toBe(4)
  })

  it('inconsistent forced route records a diagnostic and never throws', () => {
    // Two planets placed as a 2-chain, then a bogus forced route claiming a non-adjacent facing.
    // dylariv(0,0) —EAST/R— helios(1,0). Now a forced route says dylariv NORTH ↔ helios SOUTH,
    // which would demand helios at (0,-1) — disagreeing with its real (1,0).
    const routes = [
      normal(0, 'dylar_iv', 'EAST', 'helios', 'WEST'),
      normal(1, 'dylar_iv', 'NORTH', 'helios', 'SOUTH'),
    ]
    let layout!: GalaxyLayout
    expect(() => {
      layout = deriveGalaxyLayout(routes, ['dylar_iv', 'helios'])
    }).not.toThrow()
    expect(layout.diagnostics.length).toBeGreaterThan(0)
    expect(layout.diagnostics[0]).toContain('forced route 1')
  })

  it('derives z-axis stubs as printed connectors carrying no normal route', () => {
    // dylariv has all four printed sides U,L,R,D. Give it ONE normal route on its EAST(R) side.
    // Its stubs should be the other three printed sides: U, L, D.
    const routes = [normal(0, 'dylar_iv', 'EAST', 'abaddon', 'WEST')]
    const layout = deriveGalaxyLayout(routes, ['dylar_iv', 'abaddon'])
    const dylariv = layout.planets.get('dylariv')!
    expect(new Set(dylariv.zAxisStubs)).toEqual(new Set<Direction>(['U', 'L', 'D']))
    // printedDirections come straight from the manifest.
    expect(new Set(dylariv.printedDirections)).toEqual(
      new Set(PLANET_MANIFEST_BY_ID.get('dylariv')!.directions),
    )
    // abaddon (printed L,R) used its WEST(L) side, so its only stub is R.
    expect(layout.planets.get('abaddon')!.zAxisStubs).toEqual<Direction[]>(['R'])
  })

  it('a z-axis route does NOT consume a stub, and maps to the majorEnd snap id', () => {
    // dylariv gets a normal route on EAST(R) and a z-axis route on its NORTH(U) side. U stays a
    // stub; the z-axis route id maps to the majorEnd stub snap id.
    const routes = [
      normal(0, 'dylar_iv', 'EAST', 'abaddon', 'WEST'),
      zaxis(1, 'dylar_iv', 'NORTH', 'abaddon', 'EAST'),
    ]
    const layout = deriveGalaxyLayout(routes, ['dylar_iv', 'abaddon'])
    expect(layout.planets.get('dylariv')!.zAxisStubs).toContain('U')
    const snapId = zAxisSnapId('dylariv', 'U')
    expect(layout.routeIdByUiRoute.get(snapId)).toBe(1)
    expect(layout.uiRouteByRouteId.get(1)).toBe(snapId)
  })

  it('zAxisRoutes exposes BOTH resolved ends (major + minor), each labelled', () => {
    const routes = [
      normal(0, 'dylar_iv', 'EAST', 'abaddon', 'WEST'),
      zaxis(1, 'dylar_iv', 'NORTH', 'abaddon', 'EAST'),
    ]
    const layout = deriveGalaxyLayout(routes, ['dylar_iv', 'abaddon'])
    expect(layout.zAxisRoutes).toEqual([
      {
        id: 1,
        ends: [
          { uiPlanetId: 'dylariv', direction: 'U', end: 'major' },
          { uiPlanetId: 'abaddon', direction: 'R', end: 'minor' },
        ],
      },
    ])
  })

  it('zAxisRoutes still emits the resolvable end when the other end is an unknown planet', () => {
    const routes = [zaxis(1, 'dylar_iv', 'NORTH', 'not_a_planet', 'EAST')]
    let layout!: GalaxyLayout
    expect(() => {
      layout = deriveGalaxyLayout(routes, ['dylar_iv'])
    }).not.toThrow()
    expect(layout.zAxisRoutes).toEqual([
      { id: 1, ends: [{ uiPlanetId: 'dylariv', direction: 'U', end: 'major' }] },
    ])
    expect(layout.diagnostics.some((d) => d.includes('unknown minor planet'))).toBe(true)
    // the majorEnd map is untouched by the minor end being unknown.
    const snapId = zAxisSnapId('dylariv', 'U')
    expect(layout.routeIdByUiRoute.get(snapId)).toBe(1)
  })

  // sc-boardgame/ui-browser#28: a transport dropped on a z-axis route's minor end failed with
  // "unknown route", because only the major end's snap id resolved to the route.
  it('resolves BOTH ends of a z-axis route to its id, but names only the major end back (#28)', () => {
    const routes = [
      normal(0, 'dylar_iv', 'EAST', 'abaddon', 'WEST'),
      zaxis(1, 'dylar_iv', 'NORTH', 'abaddon', 'EAST'),
    ]
    const layout = deriveGalaxyLayout(routes, ['dylar_iv', 'abaddon'])
    expect(layout.routeIdByUiRoute.get(zAxisSnapId('dylariv', 'U'))).toBe(1)
    expect(layout.routeIdByUiRoute.get(zAxisSnapId('abaddon', 'R'))).toBe(1)
    expect(layout.uiRouteByRouteId.get(1)).toBe(zAxisSnapId('dylariv', 'U'))
  })

  it('records ui↔wire route ids for normal routes (route-<a>-<b> convention)', () => {
    const routes = [normal(0, 'abaddon', 'EAST', 'chau_sara', 'WEST')]
    const layout = deriveGalaxyLayout(routes, ['abaddon', 'chau_sara'])
    expect(layout.connections).toEqual([['abaddon', 'chausara']])
    const rid = uiRouteId('abaddon', 'chausara')
    expect(layout.routeIdByUiRoute.get(rid)).toBe(0)
    expect(layout.uiRouteByRouteId.get(0)).toBe(rid)
  })

  it('unknown planet id → diagnostic + skip, never a throw', () => {
    const routes = [normal(0, 'abaddon', 'EAST', 'not_a_planet', 'WEST')]
    let layout!: GalaxyLayout
    expect(() => {
      layout = deriveGalaxyLayout(routes, ['abaddon', 'not_a_planet'])
    }).not.toThrow()
    expect(layout.diagnostics.some((d) => d.includes('not_a_planet'))).toBe(true)
    // abaddon still exists (from the placed set), on a provisional cell since its route was skipped.
    expect(layout.planets.has('abaddon')).toBe(true)
    // the unknown planet is not in the layout.
    expect(layout.planets.has('not_a_planet')).toBe(false)
  })

  it('is deterministic — same input yields identical output', () => {
    const routes = [
      normal(0, 'dylar_iv', 'EAST', 'helios', 'WEST'),
      normal(1, 'helios', 'SOUTH', 'torus', 'NORTH'),
    ]
    const placed = ['dylar_iv', 'helios', 'torus']
    const a = deriveGalaxyLayout(routes, placed)
    const b = deriveGalaxyLayout(routes, placed)
    expect([...a.planets.entries()]).toEqual([...b.planets.entries()])
    expect(a.connections).toEqual(b.connections)
    expect(a.diagnostics).toEqual(b.diagnostics)
  })
})
