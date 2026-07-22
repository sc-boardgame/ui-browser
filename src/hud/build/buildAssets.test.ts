import { describe, expect, it } from 'vitest'
import { LEADER_SLUGS } from '../../state/factions.ts'
import {
  BUILD_ASSET_LEADER_DIR,
  RACE_BUILDING_MARKER_FILES,
  RESOURCE_COST_MARKERS_ART,
  RESOURCE_COST_MARKERS_SOURCE_FILE,
  buildingMarkerArt,
  buildingMarkerFilesForLeader,
  buildingMarkerSourceFile,
  factionWorkerArt,
  factionWorkerArtSourceFile,
} from './buildAssets.ts'

describe('factionWorkerArt — leaderSlug -> public asset path', () => {
  it('maps every leader to its own /assets/markers/workers/<leader>.jpg', () => {
    for (const leader of LEADER_SLUGS) {
      expect(factionWorkerArt(leader)).toBe(`/assets/markers/workers/${leader}.jpg`)
    }
  })

  it('falls back to the default leader for an unrecognized slug (never throws)', () => {
    expect(factionWorkerArt('not-a-real-leader')).toBe('/assets/markers/workers/arcturusmengsk.jpg')
  })

  it('falls back to the default leader for undefined (never throws)', () => {
    expect(factionWorkerArt(undefined)).toBe('/assets/markers/workers/arcturusmengsk.jpg')
  })
})

describe('factionWorkerArtSourceFile — leaderSlug -> source file prep-assets.mjs copies', () => {
  it('resolves every leader to a real source-dir-qualified worker.jpg', () => {
    for (const leader of LEADER_SLUGS) {
      expect(factionWorkerArtSourceFile(leader)).toBe(
        `main/${BUILD_ASSET_LEADER_DIR[leader]}/marker/special/worker.jpg`,
      )
    }
  })
})

describe('RACE_BUILDING_MARKER_FILES / buildingMarkerFilesForLeader', () => {
  it('lists the real per-race building-marker filenames', () => {
    expect(RACE_BUILDING_MARKER_FILES.terran).toEqual([
      'barracks2.jpg',
      'barracks3.jpg',
      'factory1.jpg',
      'factory2.jpg',
      'factory3.jpg',
      'starport1.jpg',
      'starport2.jpg',
      'starport3.jpg',
    ])
    expect(RACE_BUILDING_MARKER_FILES.protoss).toEqual([
      'gate2.jpg',
      'gate3.jpg',
      'robo1.jpg',
      'robo2.jpg',
      'stargate1.jpg',
      'stargate2.jpg',
      'stargate3.jpg',
    ])
    expect(RACE_BUILDING_MARKER_FILES.zerg).toEqual([
      'queensnest1.jpg',
      'queensnest2.jpg',
      'spawningpool2.jpg',
      'spawningpool3.jpg',
      'spire1.jpg',
      'spire2.jpg',
    ])
  })

  it('same-race leaders resolve to the identical file list', () => {
    expect(buildingMarkerFilesForLeader('arcturusmengsk')).toEqual(buildingMarkerFilesForLeader('jimraynor'))
    expect(buildingMarkerFilesForLeader('aldaris')).toEqual(buildingMarkerFilesForLeader('tassadar'))
    expect(buildingMarkerFilesForLeader('queenofblades')).toEqual(buildingMarkerFilesForLeader('theovermind'))
  })
})

describe('buildingMarkerArt — (leaderSlug, fileName) -> public asset path', () => {
  it('maps every leader x its own building files to /assets/markers/buildings/<leader>/<file>', () => {
    for (const leader of LEADER_SLUGS) {
      for (const file of buildingMarkerFilesForLeader(leader)) {
        expect(buildingMarkerArt(leader, file)).toBe(`/assets/markers/buildings/${leader}/${file}`)
      }
    }
  })

  it('falls back to the default leader for an unrecognized slug (never throws)', () => {
    expect(buildingMarkerArt('not-a-real-leader', 'gate2.jpg')).toBe(
      '/assets/markers/buildings/arcturusmengsk/gate2.jpg',
    )
  })

  it('falls back to the default leader for undefined (never throws)', () => {
    expect(buildingMarkerArt(undefined, 'gate2.jpg')).toBe('/assets/markers/buildings/arcturusmengsk/gate2.jpg')
  })
})

describe('buildingMarkerSourceFile — (leaderSlug, fileName) -> source file prep-assets.mjs copies', () => {
  it('resolves every leader x file to a real source-dir-qualified path', () => {
    for (const leader of LEADER_SLUGS) {
      for (const file of buildingMarkerFilesForLeader(leader)) {
        expect(buildingMarkerSourceFile(leader, file)).toBe(
          `main/${BUILD_ASSET_LEADER_DIR[leader]}/marker/buildings/${file}`,
        )
      }
    }
  })
})

describe('resource-cost markers — shared, no per-leader/per-race variant', () => {
  it('RESOURCE_COST_MARKERS_ART points at the shared public path', () => {
    expect(RESOURCE_COST_MARKERS_ART).toBe('/assets/markers/planetary/resources/resourcemarkers.jpg')
  })

  it('RESOURCE_COST_MARKERS_SOURCE_FILE points at the shared source path', () => {
    expect(RESOURCE_COST_MARKERS_SOURCE_FILE).toBe('main/shared/marker/planetary/resources/resourcemarkers.jpg')
  })
})
