import { describe, expect, it } from 'vitest'
import type { Catalog, Faction, PlayerSummary, PlayerView } from '../../engine/types'
import { unitDefId } from '../../engine/types'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { FACTION_COLOR_BY_FACTION, RACE_BY_SLUG, SLUG_BY_FACTION } from '../../state/factions'
import { FACTION_COPY } from './factionCopy'
import { FACTION_CARD_ORDER, factionCardModels, portraitUrlForFaction } from './factionPickerModel'

/** A `PlayerSummary` for a seat that has chosen `faction` — mirrors `projectView.ts`'s players
 *  loop shape closely enough for this model's purposes (only `heroArt`/`id` matter here). */
function chosenPlayer(id: string, faction: Faction): PlayerSummary {
  return {
    id: id as PlayerSummary['id'],
    name: id,
    leader: id,
    race: RACE_BY_SLUG[SLUG_BY_FACTION[faction]],
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt: `/assets/heroes/${SLUG_BY_FACTION[faction]}.png`,
  }
}

/**
 * A `PlayerSummary` for a seat that has NOT chosen a faction yet — `heroArt: ''`, exactly what
 * `projectView.ts`'s players loop projects for such a seat (decision D2).
 */
function unchosenPlayer(id: string): PlayerSummary {
  return {
    id: id as PlayerSummary['id'],
    name: id,
    leader: id,
    race: 'terran',
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt: '',
  }
}

function viewWithPlayers(players: PlayerSummary[]): PlayerView {
  return { ...mockPlayerView, players }
}

const STARTING_FORCES: Catalog['startingForces'] = {
  RAYNOR: { units: ['marine', 'marine', 'wraith'], workers: 8, transports: 1 },
  MENGSK: { units: ['marine'], workers: 8, transports: 1 },
  OVERMIND: { units: ['zergling'], workers: 8, transports: 1 },
  KERRIGAN: { units: ['zergling'], workers: 8, transports: 1 },
  TASSADAR: { units: ['zealot'], workers: 8, transports: 1 },
  ALDARIS: { units: ['zealot'], workers: 8, transports: 1 },
}

const CATALOG_WITH_FORCES: Catalog = {
  ...mockCatalog,
  units: {
    ...mockCatalog.units,
    [unitDefId('marine')]: { id: unitDefId('marine'), name: 'Marine' },
    [unitDefId('wraith')]: { id: unitDefId('wraith'), name: 'Wraith' },
  },
  startingForces: STARTING_FORCES,
}

describe('factionCardModels: fixed race-grouped order', () => {
  it('always returns the six factions in MENGSK,RAYNOR|OVERMIND,KERRIGAN|TASSADAR,ALDARIS order', () => {
    const models = factionCardModels(mockCatalog, viewWithPlayers([]), new Set())
    expect(models.map((m) => m.faction)).toEqual([
      'MENGSK',
      'RAYNOR',
      'OVERMIND',
      'KERRIGAN',
      'TASSADAR',
      'ALDARIS',
    ])
    expect(FACTION_CARD_ORDER).toEqual(models.map((m) => m.faction))
  })

  it('does not reorder when factions become taken (order is presentation-fixed, not availability-sorted)', () => {
    const before = factionCardModels(
      mockCatalog,
      viewWithPlayers([]),
      new Set(['RAYNOR', 'ALDARIS']),
    )
    const after = factionCardModels(
      mockCatalog,
      viewWithPlayers([chosenPlayer('p1', 'RAYNOR')]),
      new Set(['ALDARIS']),
    )
    expect(after.map((m) => m.faction)).toEqual(before.map((m) => m.faction))
  })
})

describe('factionCardModels: takenBy, from view.players (decision D2)', () => {
  it('is undefined for every faction when nobody has chosen', () => {
    const models = factionCardModels(mockCatalog, viewWithPlayers([]), new Set())
    expect(models.every((m) => m.takenBy === undefined)).toBe(true)
  })

  it('names the PlayerId who chose a faction, and leaves every other faction untaken', () => {
    const models = factionCardModels(
      mockCatalog,
      viewWithPlayers([chosenPlayer('p-kerrigan', 'KERRIGAN')]),
      new Set(),
    )
    const kerrigan = models.find((m) => m.faction === 'KERRIGAN')!
    expect(kerrigan.takenBy).toBe('p-kerrigan')
    expect(
      models.filter((m) => m.faction !== 'KERRIGAN').every((m) => m.takenBy === undefined),
    ).toBe(true)
  })

  it('a not-yet-chosen seat (heroArt "") is never read as having taken the default faction', () => {
    // `factionFromHeroArt('')` would otherwise degrade to MENGSK (the default leader slug) — this
    // is exactly the trap `takenByFor` must not fall into.
    const models = factionCardModels(
      mockCatalog,
      viewWithPlayers([unchosenPlayer('p1')]),
      new Set(),
    )
    expect(models.find((m) => m.faction === 'MENGSK')!.takenBy).toBeUndefined()
  })
})

describe('factionCardModels: the takenBy => !choosable invariant', () => {
  it('forces choosable false for a taken faction even if the passed set says otherwise', () => {
    // A defensive AND, not just a test assertion: a projection mix-up (legal briefly disagreeing
    // with view.players around a re-seed) must never render a taken card as clickable.
    const models = factionCardModels(
      mockCatalog,
      viewWithPlayers([chosenPlayer('p1', 'TASSADAR')]),
      new Set(['TASSADAR']),
    )
    const tassadar = models.find((m) => m.faction === 'TASSADAR')!
    expect(tassadar.takenBy).toBe('p1')
    expect(tassadar.choosable).toBe(false)
  })

  it('choosable is true only when the faction is both in the choosable set AND untaken', () => {
    const models = factionCardModels(mockCatalog, viewWithPlayers([]), new Set(['OVERMIND']))
    expect(models.find((m) => m.faction === 'OVERMIND')!.choosable).toBe(true)
    expect(models.find((m) => m.faction === 'ALDARIS')!.choosable).toBe(false)
  })
})

describe('portraitUrlForFaction', () => {
  it('resolves the real slug path for every known faction', () => {
    for (const faction of FACTION_CARD_ORDER) {
      expect(portraitUrlForFaction(faction)).toBe(
        `/assets/portraits/${SLUG_BY_FACTION[faction]}.jpg`,
      )
    }
  })

  it('is undefined for a faction absent from the slug table — never a guessed path', () => {
    expect(portraitUrlForFaction('NOT_A_REAL_FACTION' as Faction)).toBeUndefined()
  })
})

describe('factionCardModels: starting-force data (Gap 3)', () => {
  it('is undefined (not 0/[]) for every faction when the catalog carries no startingForces at all', () => {
    // mockCatalog never sets startingForces (mock mode never shows the picker) — the honest
    // absence, not a guessed default.
    const models = factionCardModels(mockCatalog, viewWithPlayers([]), new Set())
    for (const m of models) {
      expect(m.startingUnits).toBeUndefined()
      expect(m.startingWorkers).toBeUndefined()
      expect(m.startingTransports).toBeUndefined()
    }
  })

  it('renders the real per-faction workers/transports numbers when the catalog carries them', () => {
    const models = factionCardModels(CATALOG_WITH_FORCES, viewWithPlayers([]), new Set())
    const raynor = models.find((m) => m.faction === 'RAYNOR')!
    expect(raynor.startingWorkers).toBe(8)
    expect(raynor.startingTransports).toBe(1)
  })

  it('groups and counts the roster in first-occurrence order, resolving printed names', () => {
    const models = factionCardModels(CATALOG_WITH_FORCES, viewWithPlayers([]), new Set())
    const raynor = models.find((m) => m.faction === 'RAYNOR')!
    expect(raynor.startingUnits).toEqual([
      { name: 'Marine', count: 2 },
      { name: 'Wraith', count: 1 },
    ])
  })

  it('falls back to the raw unitDefId when the catalog has no name for it (still real data)', () => {
    const catalog: Catalog = {
      ...mockCatalog,
      startingForces: {
        ...STARTING_FORCES,
        MENGSK: { units: ['mystery_unit'], workers: 8, transports: 1 },
      },
    }
    const models = factionCardModels(catalog, viewWithPlayers([]), new Set())
    expect(models.find((m) => m.faction === 'MENGSK')!.startingUnits).toEqual([
      { name: 'mystery_unit', count: 1 },
    ])
  })
})

describe('factionCardModels: copy, race, and accent', () => {
  it('reads leaderName/blurb/ability from FACTION_COPY, never invents them', () => {
    const models = factionCardModels(mockCatalog, viewWithPlayers([]), new Set())
    for (const m of models) {
      const copy = FACTION_COPY[m.faction]
      expect(m.leaderName).toBe(copy.leaderName)
      expect(m.blurb).toBe(copy.blurb)
      expect(m.ability).toBe(copy.ability)
    }
  })

  it("race is each faction's real race (two Terran, two Zerg, two Protoss)", () => {
    const models = factionCardModels(mockCatalog, viewWithPlayers([]), new Set())
    expect(models.map((m) => m.race)).toEqual([
      'terran',
      'terran',
      'zerg',
      'zerg',
      'protoss',
      'protoss',
    ])
  })

  it('accent reuses FACTION_COLOR_BY_FACTION (the seat/token colour table) — no second palette', () => {
    const models = factionCardModels(mockCatalog, viewWithPlayers([]), new Set())
    for (const m of models) {
      expect(m.accent).toBe(FACTION_COLOR_BY_FACTION[m.faction])
    }
  })
})

it('tells a Protoss how many cards custom rules let them draw', () => {
  const catalog = { ...mockCatalog, defendingDraw: { protoss: 4, others: 1 } }
  const models = factionCardModels(catalog, viewWithPlayers([]), new Set())
  const ability = (faction: string) => models.find((m) => m.faction === faction)!.ability
  expect(ability('TASSADAR')).toContain('4 total, instead of 1')
  expect(ability('RAYNOR')).toContain('Liftoff')
})
