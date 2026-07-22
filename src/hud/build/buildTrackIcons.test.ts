import { describe, it, expect } from 'vitest'
import { buildingMarkerFile } from './buildTrackIcons'

describe('buildingMarkerFile', () => {
  it('maps every base-game track building to its marker jpg', () => {
    // terran
    expect(buildingMarkerFile('Barracks')).toBe('barracks3.jpg')
    expect(buildingMarkerFile('Factory')).toBe('factory3.jpg')
    expect(buildingMarkerFile('Starport')).toBe('starport3.jpg')
    // protoss
    expect(buildingMarkerFile('Gateway')).toBe('gate3.jpg')
    expect(buildingMarkerFile('Robotics Bay')).toBe('robo2.jpg')
    expect(buildingMarkerFile('Stargate')).toBe('stargate3.jpg')
    // zerg
    expect(buildingMarkerFile('Spawning Pool')).toBe('spawningpool3.jpg')
    expect(buildingMarkerFile("Queen's Nest")).toBe('queensnest2.jpg')
    expect(buildingMarkerFile('Spire')).toBe('spire2.jpg')
  })

  it('returns the empty string for an unrecognized building name (never throws)', () => {
    expect(buildingMarkerFile('Nexus')).toBe('')
    expect(buildingMarkerFile('')).toBe('')
  })
})
