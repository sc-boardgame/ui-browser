import { describe, expect, it } from 'vitest'
import { DEFAULT_LEADER_SLUG } from './factions'
import {
  CARD_BACK_SOURCE_DIR,
  CARD_BACK_SOURCE_EXT,
  LEADER_SLUGS,
  cardBackArtFromHeroArt,
  cardBackArtPath,
  cardBackSourceFile,
} from './cardBackArt'

// Hand-verified per leader against ../assets/main/<dir>/cards/genericcardbg.<ext> — see
// cardBackArt.ts's header for the "genuinely mixed, not a typo" note.
const EXPECTED_EXT = {
  arcturusmengsk: 'jpg',
  jimraynor: 'png',
  aldaris: 'png',
  tassadar: 'jpg',
  queenofblades: 'png',
  theovermind: 'png',
} as const

const EXPECTED_DIR = {
  arcturusmengsk: 'terran/arcturusmengsk',
  jimraynor: 'terran/jimraynor',
  aldaris: 'protoss/aldaris',
  tassadar: 'protoss/tassadar',
  queenofblades: 'zerg/queenofblades',
  theovermind: 'zerg/theovermind',
} as const

describe('CARD_BACK_SOURCE_DIR / CARD_BACK_SOURCE_EXT', () => {
  it('covers exactly the six leader slugs', () => {
    expect(new Set(Object.keys(CARD_BACK_SOURCE_DIR))).toEqual(new Set(LEADER_SLUGS))
    expect(new Set(Object.keys(CARD_BACK_SOURCE_EXT))).toEqual(new Set(LEADER_SLUGS))
  })

  it.each(LEADER_SLUGS)('has the hand-verified dir/ext for %s', (slug) => {
    expect(CARD_BACK_SOURCE_DIR[slug]).toBe(EXPECTED_DIR[slug])
    expect(CARD_BACK_SOURCE_EXT[slug]).toBe(EXPECTED_EXT[slug])
  })

  it('extensions are genuinely mixed across leaders (not all the same)', () => {
    const exts = new Set(LEADER_SLUGS.map((slug) => CARD_BACK_SOURCE_EXT[slug]))
    expect(exts).toEqual(new Set(['jpg', 'png']))
  })
})

describe('cardBackSourceFile', () => {
  it.each(LEADER_SLUGS)('resolves the real source path for %s', (slug) => {
    expect(cardBackSourceFile(slug)).toBe(
      `main/${EXPECTED_DIR[slug]}/cards/genericcardbg.${EXPECTED_EXT[slug]}`,
    )
  })
})

describe('cardBackArtPath', () => {
  it.each(LEADER_SLUGS)('preserves the source extension for %s', (slug) => {
    expect(cardBackArtPath(slug)).toBe(`/assets/cards/back/${slug}.${EXPECTED_EXT[slug]}`)
  })
})

describe('cardBackArtFromHeroArt', () => {
  it.each(LEADER_SLUGS)("resolves /assets/heroes/%s.png to that leader's own back", (slug) => {
    expect(cardBackArtFromHeroArt(`/assets/heroes/${slug}.png`)).toBe(cardBackArtPath(slug))
  })

  it('falls back to the default leader (Arcturus Mengsk) when heroArt is undefined', () => {
    expect(cardBackArtFromHeroArt(undefined)).toBe(cardBackArtPath(DEFAULT_LEADER_SLUG))
  })

  it('falls back to the default leader for an unrecognized heroArt', () => {
    expect(cardBackArtFromHeroArt('/assets/heroes/nobody.png')).toBe(
      cardBackArtPath(DEFAULT_LEADER_SLUG),
    )
  })

  it('never returns undefined (always resolves to some real leader back)', () => {
    for (const input of [
      undefined,
      '',
      '/assets/heroes/nobody.png',
      ...LEADER_SLUGS.map((s) => `/assets/heroes/${s}.png`),
    ]) {
      expect(typeof cardBackArtFromHeroArt(input)).toBe('string')
    }
  })
})
