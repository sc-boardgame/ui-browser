import { describe, expect, it } from 'vitest'
import { LEADER_SLUGS } from '../../../state/factions.ts'
import { TRANSPORT_ART_SOURCE_DIR, transportArt, transportArtSourceFile } from './transportArt'

describe('transportArt — leaderSlug -> public asset path', () => {
  it('maps every leader to its own /assets/markers/special/transport/<leader>.jpg', () => {
    expect(transportArt('arcturusmengsk')).toBe(
      '/assets/markers/special/transport/arcturusmengsk.jpg',
    )
    expect(transportArt('jimraynor')).toBe('/assets/markers/special/transport/jimraynor.jpg')
    expect(transportArt('aldaris')).toBe('/assets/markers/special/transport/aldaris.jpg')
    expect(transportArt('tassadar')).toBe('/assets/markers/special/transport/tassadar.jpg')
    expect(transportArt('queenofblades')).toBe(
      '/assets/markers/special/transport/queenofblades.jpg',
    )
    expect(transportArt('theovermind')).toBe('/assets/markers/special/transport/theovermind.jpg')
  })

  it('produces a distinct path per leader — no collisions', () => {
    const paths = new Set(LEADER_SLUGS.map((leader) => transportArt(leader)))
    expect(paths.size).toBe(LEADER_SLUGS.length)
  })
})

describe('transportArtSourceFile — leaderSlug -> source file prep-assets.mjs copies', () => {
  it('resolves every leader to a real source-dir-qualified transport.jpg', () => {
    for (const leader of LEADER_SLUGS) {
      expect(transportArtSourceFile(leader)).toBe(
        `main/${TRANSPORT_ART_SOURCE_DIR[leader]}/marker/special/transport.jpg`,
      )
    }
  })

  it('every leader has a source-dir entry', () => {
    for (const leader of LEADER_SLUGS) {
      expect(TRANSPORT_ART_SOURCE_DIR[leader]).toBeTruthy()
    }
  })
})
