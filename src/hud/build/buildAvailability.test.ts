import { describe, it, expect } from 'vitest'
import { availableBuildTracks } from './buildAvailability'
import type { BuildingTrack } from '../../engine/types'
import { unitDefId } from '../../engine/types'

// A three-track fixture mirroring the real shape: FIRST has 3 levels (Barracks-style), SECOND has
// 2 (a Queen's-Nest/Robotics-Bay-style short track), THIRD has 3 — deliberately independent of the
// mock/live catalogs, this module only cares about the `BuildingTrack[]` shape.
const tracks: BuildingTrack[] = [
  {
    track: 'FIRST',
    buildingName: 'Barracks',
    units: [
      { unitDefId: unitDefId('marine'), name: 'Marine', cost: { crystal: 0, gas: 0 }, level: 1 },
      { unitDefId: unitDefId('firebat'), name: 'Firebat', cost: { crystal: 1, gas: 1 }, level: 2 },
      { unitDefId: unitDefId('ghost'), name: 'Ghost', cost: { crystal: 1, gas: 0 }, level: 3 },
    ],
  },
  {
    track: 'SECOND',
    buildingName: "Queen's Nest",
    units: [
      { unitDefId: unitDefId('queen'), name: 'Queen', cost: { crystal: 0, gas: 1 }, level: 1 },
      { unitDefId: unitDefId('defiler'), name: 'Defiler', cost: { crystal: 0, gas: 2 }, level: 2 },
    ],
  },
  {
    track: 'THIRD',
    buildingName: 'Starport',
    units: [
      { unitDefId: unitDefId('wraith'), name: 'Wraith', cost: { crystal: 1, gas: 1 }, level: 1 },
      { unitDefId: unitDefId('sciencevessel'), name: 'Science Vessel', cost: { crystal: 1, gas: 1 }, level: 2 },
      { unitDefId: unitDefId('battlecruiser'), name: 'Battlecruiser', cost: { crystal: 1, gas: 1 }, level: 3 },
    ],
  },
]

describe('availableBuildTracks', () => {
  it('a level-1 building sees only the level-1 unit, not the whole track', () => {
    const result = availableBuildTracks(tracks, { FIRST: 1 })
    const barracks = result.find((t) => t.track === 'FIRST')!
    expect(barracks.units.map((u) => u.name)).toEqual(['Marine'])
  })

  it('an unbuilt track (absent from buildingLevels) shows zero units — never presented as level 3', () => {
    const result = availableBuildTracks(tracks, { FIRST: 1 })
    const factory = result.find((t) => t.track === 'SECOND')!
    const starport = result.find((t) => t.track === 'THIRD')!
    expect(factory.units).toEqual([])
    expect(starport.units).toEqual([])
  })

  it('an explicit level 0 behaves identically to an absent entry', () => {
    const result = availableBuildTracks(tracks, { FIRST: 1, SECOND: 0 })
    expect(result.find((t) => t.track === 'SECOND')!.units).toEqual([])
  })

  it('a fully-built track (level 3) shows every unit', () => {
    const result = availableBuildTracks(tracks, { FIRST: 3 })
    expect(result.find((t) => t.track === 'FIRST')!.units.map((u) => u.name)).toEqual([
      'Marine',
      'Firebat',
      'Ghost',
    ])
  })

  it('a mid-level build (level 2) unlocks levels 1 and 2 only, on a track capped at 2', () => {
    const result = availableBuildTracks(tracks, { SECOND: 2 })
    expect(result.find((t) => t.track === 'SECOND')!.units.map((u) => u.name)).toEqual(['Queen', 'Defiler'])
  })

  it('every track keeps its own track id and buildingName regardless of built level', () => {
    const result = availableBuildTracks(tracks, {})
    expect(result.map((t) => ({ track: t.track, buildingName: t.buildingName }))).toEqual([
      { track: 'FIRST', buildingName: 'Barracks' },
      { track: 'SECOND', buildingName: "Queen's Nest" },
      { track: 'THIRD', buildingName: 'Starport' },
    ])
  })

  it('an empty buildingLevels map (brand-new player, nothing built yet) shows zero units everywhere', () => {
    const result = availableBuildTracks(tracks, {})
    expect(result.every((t) => t.units.length === 0)).toBe(true)
  })

  it('does not mutate the input tracks array or its unit arrays', () => {
    const before = JSON.parse(JSON.stringify(tracks))
    availableBuildTracks(tracks, { FIRST: 1, SECOND: 2, THIRD: 3 })
    expect(tracks).toEqual(before)
  })

  it('degrades an empty tracks list to an empty result rather than throwing', () => {
    expect(availableBuildTracks([], { FIRST: 3 })).toEqual([])
  })
})
