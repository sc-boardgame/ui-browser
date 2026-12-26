import { describe, expect, it } from 'vitest'
import { LEADER_SLUGS } from '../../../state/factions.ts'
import {
  BASE_MARKER_SOURCE_DIR,
  baseMarkerArt,
  baseMarkerArtSourceFile,
} from './baseMarkerAssets.ts'

describe('baseMarkerArt — leaderSlug -> public asset path', () => {
  it('maps every leader to its own /assets/markers/bases/<leader>.jpg', () => {
    expect(baseMarkerArt('arcturusmengsk')).toBe('/assets/markers/bases/arcturusmengsk.jpg')
    expect(baseMarkerArt('jimraynor')).toBe('/assets/markers/bases/jimraynor.jpg')
    expect(baseMarkerArt('aldaris')).toBe('/assets/markers/bases/aldaris.jpg')
    expect(baseMarkerArt('tassadar')).toBe('/assets/markers/bases/tassadar.jpg')
    expect(baseMarkerArt('queenofblades')).toBe('/assets/markers/bases/queenofblades.jpg')
    expect(baseMarkerArt('theovermind')).toBe('/assets/markers/bases/theovermind.jpg')
  })

  it('produces a distinct path per leader — no collisions', () => {
    const paths = new Set(LEADER_SLUGS.map((leader) => baseMarkerArt(leader)))
    expect(paths.size).toBe(LEADER_SLUGS.length)
  })
})

describe('baseMarkerArtSourceFile — leaderSlug -> source file prep-assets.mjs copies', () => {
  it('resolves every leader to a real source-dir-qualified base.jpg', () => {
    for (const leader of LEADER_SLUGS) {
      expect(baseMarkerArtSourceFile(leader)).toBe(
        `main/${BASE_MARKER_SOURCE_DIR[leader]}/marker/modules/base.jpg`,
      )
    }
  })

  it('every leader has a source-dir entry', () => {
    for (const leader of LEADER_SLUGS) {
      expect(BASE_MARKER_SOURCE_DIR[leader]).toBeTruthy()
    }
  })
})
