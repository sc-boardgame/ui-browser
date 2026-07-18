import { describe, it, expect } from 'vitest'
import { routeSnappoints } from './routes'
import { gridToWorld } from '../constants'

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
      ['tarsonis', 'moria'], // moria excluded this iteration
      ['erebusstation', 'vyctorv'],
    ])
    expect(snaps).toHaveLength(1)
    expect(snaps[0].id).toBe('route-erebusstation-vyctorv')
  })
})
