import { describe, it, expect } from 'vitest'
import { routeSnappoints, zAxisSnappoints, routeMarkerWorldPosition } from './routes'
import { gridToWorld, DIRECTION_AXIS, STUB_REACH } from '../constants'

// The reconciled iteration-2 cluster (fixtures/playerView.ts): erebusstation(0,0) —
// vyctorv(1,0) — tarsonis(2,0) — bhekarro(2,1). Three real connections.
const planets = [
  { id: 'erebusstation', world: gridToWorld(0, 0) },
  { id: 'vyctorv', world: gridToWorld(1, 0) },
  { id: 'tarsonis', world: gridToWorld(2, 0) },
  { id: 'bhekarro', world: gridToWorld(2, 1) },
]
const connections: [string, string][] = [
  ['erebusstation', 'vyctorv'],
  ['vyctorv', 'tarsonis'],
  ['tarsonis', 'bhekarro'],
]

describe('routeSnappoints — the cluster', () => {
  const snaps = routeSnappoints(planets, connections)

  it('produces exactly one snap per real connection', () => {
    expect(snaps).toHaveLength(3)
  })

  it('erebus↔vyctorv midpoint = average of centers, equal z, axis x', () => {
    const s = snaps[0]
    const ere = gridToWorld(0, 0)
    const vyc = gridToWorld(1, 0)
    expect(s.world.x).toBeCloseTo((ere.x + vyc.x) / 2, 9)
    expect(s.world.z).toBeCloseTo(ere.z, 9)
    expect(ere.z).toBeCloseTo(vyc.z, 9)
    expect(s.axis).toBe('x')
  })

  it('a vertical (U/D) link is flagged axis:z at the correct midpoint', () => {
    const s = snaps[2] // tarsonis(2,0) ↔ bhekarro(2,1)
    const tar = gridToWorld(2, 0)
    const bhe = gridToWorld(2, 1)
    expect(s.axis).toBe('z')
    expect(s.world.x).toBeCloseTo(tar.x, 9)
    expect(s.world.z).toBeCloseTo((tar.z + bhe.z) / 2, 9)
  })
})

describe('routeSnappoints — excluded endpoints', () => {
  it('drops a connection whose endpoint is not in the planet list', () => {
    const snaps = routeSnappoints(planets, [
      ['tarsonis', 'moria'], // moria is a real planet, just not in THIS fixture's planet list
      ['erebusstation', 'vyctorv'],
    ])
    expect(snaps).toHaveLength(1)
    expect(snaps[0].id).toBe('route-erebusstation-vyctorv')
  })
})

describe('routeMarkerWorldPosition (iteration 3, A5)', () => {
  const snaps = routeSnappoints(planets, connections)

  it('returns the world position of the snap with a matching id', () => {
    const pos = routeMarkerWorldPosition('route-vyctorv-tarsonis', snaps)
    const found = snaps.find((s) => s.id === 'route-vyctorv-tarsonis')!
    expect(pos).toEqual(found.world)
  })

  it('returns null when no snap has that route id', () => {
    expect(routeMarkerWorldPosition('route-does-not-exist', snaps)).toBeNull()
  })

  it('is a pure lookup — same input, same output, no mutation of `snaps`', () => {
    const before = JSON.stringify(snaps)
    routeMarkerWorldPosition('route-erebusstation-vyctorv', snaps)
    expect(JSON.stringify(snaps)).toBe(before)
  })
})

describe('zAxisSnappoints', () => {
  it('rotationY=0: snap sits at the planet center plus the raw stub offset in that direction', () => {
    const planets = [
      {
        id: 'vyctorv',
        pos: { x: 1, z: 0 },
        rotationY: 0,
        zAxisRouteMarkers: [{ direction: 'D' as const }],
      },
    ]
    const snaps = zAxisSnappoints(planets)
    expect(snaps).toHaveLength(1)
    const center = gridToWorld(1, 0)
    const axis = DIRECTION_AXIS.D
    expect(snaps[0].id).toBe('zaxis-vyctorv-D')
    expect(snaps[0].world.x).toBeCloseTo(center.x + axis.x * STUB_REACH, 9)
    expect(snaps[0].world.z).toBeCloseTo(center.z + axis.z * STUB_REACH, 9)
    expect(snaps[0].axis).toBe('z')
  })

  it('rotationY=π: the stub offset is rotated, proving rotationY is applied', () => {
    const planets = [
      {
        id: 'tarsonis',
        pos: { x: 2, z: 0 },
        rotationY: Math.PI,
        zAxisRouteMarkers: [{ direction: 'U' as const }],
      },
    ]
    const snaps = zAxisSnappoints(planets)
    expect(snaps).toHaveLength(1)
    const center = gridToWorld(2, 0)
    const axis = DIRECTION_AXIS.U // {x:0, z:-1} -> local stub offset {x:0, z:-STUB_REACH}
    const local = { x: axis.x * STUB_REACH, z: axis.z * STUB_REACH }
    // Same RotationY convention as AreaMarkers.tsx's rotateY helper: x' = x*cos+z*sin, z' = -x*sin+z*cos.
    const cos = Math.cos(Math.PI)
    const sin = Math.sin(Math.PI)
    const expectedX = center.x + (local.x * cos + local.z * sin)
    const expectedZ = center.z + (-local.x * sin + local.z * cos)
    expect(snaps[0].id).toBe('zaxis-tarsonis-U')
    expect(snaps[0].world.x).toBeCloseTo(expectedX, 9)
    expect(snaps[0].world.z).toBeCloseTo(expectedZ, 9)
    // Sanity: rotated 180 degrees flips the un-rotated stub offset's sign — proving rotationY
    // actually gets applied rather than ignored.
    const unrotated = { x: center.x + local.x, z: center.z + local.z }
    expect(snaps[0].world.z).not.toBeCloseTo(unrotated.z, 3)
  })

  it('a planet with no zAxisRouteMarkers yields no snap', () => {
    const planets = [{ id: 'erebusstation', pos: { x: 0, z: 0 }, rotationY: 0 }]
    expect(zAxisSnappoints(planets)).toHaveLength(0)
  })

  it('multiple z-axis connectors on one planet each get their own snap', () => {
    const planets = [
      {
        id: 'vyctorv',
        pos: { x: 1, z: 0 },
        rotationY: 0,
        zAxisRouteMarkers: [{ direction: 'D' as const }, { direction: 'U' as const }],
      },
    ]
    const snaps = zAxisSnappoints(planets)
    expect(snaps.map((s) => s.id).sort()).toEqual(['zaxis-vyctorv-D', 'zaxis-vyctorv-U'])
  })
})
