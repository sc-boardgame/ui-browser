import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LEADER_SLUG,
  FACTION_BY_SLUG,
  FACTION_COLOR_BY_FACTION,
  FACTION_COLOR_BY_SLUG,
  LEADER_SLUGS,
  RACE_BY_SLUG,
  SLUG_BY_FACTION,
  UNIT_MODEL_BY_RACE,
  factionColorFromFaction,
  factionColorFromFactionOrUndefined,
  factionColorFromHeroArt,
  factionFromHeroArt,
  leaderSlugFromHeroArt,
  unitModelUrlFromHeroArt,
} from './factions'
import { PLAYER_COLORS } from './palette'

const EXPECTED = {
  jimraynor: { faction: 'RAYNOR', race: 'terran', color: '#3f78c9', model: '/assets/models/units/marine.obj' },
  arcturusmengsk: { faction: 'MENGSK', race: 'terran', color: '#d64545', model: '/assets/models/units/marine.obj' },
  queenofblades: { faction: 'KERRIGAN', race: 'zerg', color: '#8b5cc9', model: '/assets/models/units/zergling.obj' },
  theovermind: { faction: 'OVERMIND', race: 'zerg', color: '#4caf6b', model: '/assets/models/units/zergling.obj' },
  aldaris: { faction: 'ALDARIS', race: 'protoss', color: '#d98336', model: '/assets/models/units/zealot.obj' },
  tassadar: { faction: 'TASSADAR', race: 'protoss', color: '#e0b53a', model: '/assets/models/units/zealot.obj' },
} as const

describe('faction registry', () => {
  it('has exactly the six known leader slugs', () => {
    expect(new Set(LEADER_SLUGS)).toEqual(new Set(Object.keys(EXPECTED)))
    expect(LEADER_SLUGS.length).toBe(6)
  })

  it.each(LEADER_SLUGS)('maps %s to its faction, race, color, and model url', (slug) => {
    const expected = EXPECTED[slug]
    expect(FACTION_BY_SLUG[slug]).toBe(expected.faction)
    expect(RACE_BY_SLUG[slug]).toBe(expected.race)
    expect(FACTION_COLOR_BY_SLUG[slug]).toBe(expected.color)
    expect(UNIT_MODEL_BY_RACE[RACE_BY_SLUG[slug]]).toBe(expected.model)
  })

  it('the six faction colors are exactly the six PLAYER_COLORS values (no drift)', () => {
    const factionColors = new Set(LEADER_SLUGS.map((slug) => FACTION_COLOR_BY_SLUG[slug]))
    expect(factionColors).toEqual(new Set(PLAYER_COLORS))
    expect(factionColors.size).toBe(6)
  })

  it('UNIT_MODEL_BY_RACE covers all three races with the expected urls', () => {
    expect(UNIT_MODEL_BY_RACE).toEqual({
      terran: '/assets/models/units/marine.obj',
      protoss: '/assets/models/units/zealot.obj',
      zerg: '/assets/models/units/zergling.obj',
    })
  })

  // [Iteration 7, Stream 0, doc 01 §4 Gap 4] `SLUG_BY_FACTION` is hand-typed as the exact inverse
  // of `FACTION_BY_SLUG` (rather than derived) — this is what actually guarantees the two never
  // drift apart, the same role the sibling PLAYER_COLORS check plays for the color tables above.
  it("SLUG_BY_FACTION is exactly the inverse of FACTION_BY_SLUG (no drift)", () => {
    expect(Object.keys(SLUG_BY_FACTION).sort()).toEqual([...Object.values(FACTION_BY_SLUG)].sort())
    for (const slug of LEADER_SLUGS) {
      expect(SLUG_BY_FACTION[FACTION_BY_SLUG[slug]]).toBe(slug)
    }
    for (const slug of LEADER_SLUGS) {
      expect(FACTION_BY_SLUG[SLUG_BY_FACTION[FACTION_BY_SLUG[slug]]]).toBe(FACTION_BY_SLUG[slug])
    }
  })
})

describe('leaderSlugFromHeroArt', () => {
  it.each(LEADER_SLUGS)('resolves /assets/heroes/%s.png to itself', (slug) => {
    expect(leaderSlugFromHeroArt(`/assets/heroes/${slug}.png`)).toBe(slug)
  })

  it('falls back to the default slug when heroArt is undefined', () => {
    expect(leaderSlugFromHeroArt(undefined)).toBe(DEFAULT_LEADER_SLUG)
  })

  it('falls back to the default slug when heroArt is empty', () => {
    expect(leaderSlugFromHeroArt('')).toBe(DEFAULT_LEADER_SLUG)
  })

  it('falls back to the default slug for an unrecognized path', () => {
    expect(leaderSlugFromHeroArt('/assets/heroes/nobody.png')).toBe(DEFAULT_LEADER_SLUG)
  })
})

describe('factionColorFromHeroArt / factionFromHeroArt / unitModelUrlFromHeroArt', () => {
  it.each(LEADER_SLUGS)('resolve consistently for %s', (slug) => {
    const heroArt = `/assets/heroes/${slug}.png`
    const expected = EXPECTED[slug]
    expect(factionColorFromHeroArt(heroArt)).toBe(expected.color)
    expect(factionFromHeroArt(heroArt)).toBe(expected.faction)
    expect(unitModelUrlFromHeroArt(heroArt)).toBe(expected.model)
  })

  it('fall back sanely for missing/unknown heroArt', () => {
    const fallback = EXPECTED[DEFAULT_LEADER_SLUG]
    expect(factionColorFromHeroArt(undefined)).toBe(fallback.color)
    expect(factionFromHeroArt(undefined)).toBe(fallback.faction)
    expect(unitModelUrlFromHeroArt(undefined)).toBe(fallback.model)
  })
})

describe('factionColorFromFaction', () => {
  const FACTION_CASES: [faction: string, color: string][] = [
    ['RAYNOR', '#3f78c9'],
    ['MENGSK', '#d64545'],
    ['KERRIGAN', '#8b5cc9'],
    ['OVERMIND', '#4caf6b'],
    ['ALDARIS', '#d98336'],
    ['TASSADAR', '#e0b53a'],
  ]

  it.each(FACTION_CASES)('resolves uppercase %s to its faction color', (faction, color) => {
    expect(factionColorFromFaction(faction)).toBe(color)
  })

  it.each(FACTION_CASES)(
    'resolves the lowercase console player id (%s) to the same color',
    (faction, color) => {
      expect(factionColorFromFaction(faction.toLowerCase())).toBe(color)
    },
  )

  it('falls back to the default faction color for undefined/empty/unknown input', () => {
    const fallback = factionColorFromHeroArt(undefined)
    expect(factionColorFromFaction(undefined)).toBe(fallback)
    expect(factionColorFromFaction(null)).toBe(fallback)
    expect(factionColorFromFaction('')).toBe(fallback)
    expect(factionColorFromFaction('nobody')).toBe(fallback)
  })

  it("FACTION_COLOR_BY_FACTION's six values are exactly the six faction colors (no drift)", () => {
    const factionColors = new Set(Object.values(FACTION_COLOR_BY_FACTION))
    const slugColors = new Set(LEADER_SLUGS.map((slug) => FACTION_COLOR_BY_SLUG[slug]))
    expect(factionColors).toEqual(slugColors)
    expect(factionColors.size).toBe(6)
  })
})

describe('factionColorFromFactionOrUndefined', () => {
  const FACTION_CASES: [faction: string, color: string][] = [
    ['RAYNOR', '#3f78c9'],
    ['MENGSK', '#d64545'],
    ['KERRIGAN', '#8b5cc9'],
    ['OVERMIND', '#4caf6b'],
    ['ALDARIS', '#d98336'],
    ['TASSADAR', '#e0b53a'],
  ]

  it.each(FACTION_CASES)('resolves uppercase %s to its faction color', (faction, color) => {
    expect(factionColorFromFactionOrUndefined(faction)).toBe(color)
  })

  it.each(FACTION_CASES)(
    'resolves the lowercase console player id (%s) to the same color',
    (faction, color) => {
      expect(factionColorFromFactionOrUndefined(faction.toLowerCase())).toBe(color)
    },
  )

  it('returns undefined (does NOT force the Mengsk-red default) for a generic seat id like player1/player2', () => {
    expect(factionColorFromFactionOrUndefined('player1')).toBeUndefined()
    expect(factionColorFromFactionOrUndefined('player2')).toBeUndefined()
  })

  it('returns undefined for undefined/null/empty/unknown input', () => {
    expect(factionColorFromFactionOrUndefined(undefined)).toBeUndefined()
    expect(factionColorFromFactionOrUndefined(null)).toBeUndefined()
    expect(factionColorFromFactionOrUndefined('')).toBeUndefined()
    expect(factionColorFromFactionOrUndefined('nobody')).toBeUndefined()
  })
})
