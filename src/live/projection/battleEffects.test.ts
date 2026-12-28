/** What the battle screen lists beside a player's name, against the engine's own card data. */
import { CatalogIndex } from 'sc-console/core'
import type { BattleFrame, CatalogJson, Faction, Player, PlayerView, Unit } from 'sc-console/core'
import { describe, expect, it } from 'vitest'
import {
  BASE_RULESET_BATTLE,
  BASE_RULESET_EXECUTION,
  BASE_RULESET_PLAYER,
  BASE_RULESET_STATE,
} from '../../engine/__fixtures__/baseRuleset.js'
import cards from './__fixtures__/battleEffectCards.json'
import { battleEffects } from './battleEffects'

const catalog = new CatalogIndex(cards as unknown as CatalogJson, { broodWar: true })
const RAYNOR = { faction: 'RAYNOR', stage: 'II', index: 0 } as const
const PLANET = 'hydrax'
const AREA = 1

interface Setup {
  attacker?: Faction
  defender?: Faction
  frame?: Partial<BattleFrame>
  /** By unit type, per side. */
  units?: { attacker?: string[]; defender?: string[] }
  elsewhere?: Unit[]
  hero?: { type: string; from: Unit['heroFrom'] }
  players?: { attacker?: Partial<Player>; defender?: Partial<Player> }
  eventCards?: { id: number; player: string }[]
  guardToken?: { owner: string; areaIndex: number }
  baseOf?: string
  starTreatedAsSpecial?: boolean
}

function unit(owner: string, type: string, index: number, areaIndex = AREA): Unit {
  return {
    id: { owner, type, index },
    location: { '@kind': 'InArea', planet: PLANET, areaIndex },
    mindControlledBy: null,
    heroFrom: null,
  }
}

function effects(side: 'ATTACKER' | 'DEFENDER', s: Setup = {}) {
  const player = (id: 'attacker' | 'defender', faction: Faction) => ({
    key: id,
    value: {
      id,
      faction,
      moduleCounts: [],
      technologyDeck: [],
      playAreaTechnologies: [],
      ...BASE_RULESET_PLAYER,
      ...s.players?.[id],
    },
  })
  const order = { owner: 'attacker', type: 'MOBILIZE', special: false, index: 0 } as const
  const frame = {
    '@kind': 'BattleFrame',
    step: 'ESTABLISH_SKIRMISHES',
    awaiting: null,
    order,
    planet: PLANET,
    areaIndex: AREA,
    attacker: 'attacker',
    defender: 'defender',
    skirmishes: [],
    pending: null,
    battleWideDetector: [],
    triggeredSplash: [],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
    ...BASE_RULESET_BATTLE,
    ...s.frame,
  } as BattleFrame
  const units = [
    ...(s.units?.attacker ?? []).map((type, i) => unit('attacker', type, i)),
    ...(s.units?.defender ?? []).map((type, i) => unit('defender', type, i)),
    ...(s.elsewhere ?? []),
    ...(s.hero ? [{ ...unit('defender', s.hero.type, 9), heroFrom: s.hero.from }] : []),
  ]
  const placed = { planet: PLANET }
  const wire = {
    player: 'defender',
    state: {
      ...BASE_RULESET_STATE,
      flow: {
        stack: [
          frame,
          {
            '@kind': 'ExecutionFrame',
            current: 'attacker',
            ...BASE_RULESET_EXECUTION,
            revealed: frame.order,
            starTreatedAsSpecial: s.starTreatedAsSpecial ?? false,
          },
        ],
      },
      players: [
        player('attacker', s.attacker ?? 'KERRIGAN'),
        player('defender', s.defender ?? 'RAYNOR'),
      ],
      units: units.map((u) => ({ key: u.id, value: u })),
      bases: s.baseOf
        ? [{ key: 0, value: { ...placed, id: { owner: s.baseOf, index: 0 }, areaIndex: AREA } }]
        : [],
      installations: [],
      guardTokens: s.guardToken
        ? [
            {
              key: 0,
              value: {
                ...placed,
                id: { owner: s.guardToken.owner, index: 0 },
                areaIndex: s.guardToken.areaIndex,
              },
            },
          ]
        : [],
      eventCards: (s.eventCards ?? []).map(({ id, player: owner }) => ({
        key: id,
        value: { id, location: { '@kind': 'InPlayArea', player: owner } },
      })),
    },
  } as unknown as PlayerView
  return battleEffects(wire, frame, catalog, side).map(
    ({ label, source, when, kind }) =>
      `${kind === 'debuff' ? '! ' : ''}${label}${when ? ` ${when}` : ''} (${source})`,
  )
}

const bonus = (side: 'ATTACKER' | 'DEFENDER', attackBonus: number, healthBonus: number) => [
  { key: side, value: { '@kind': 'GrantsBattleWideBonus', attackBonus, healthBonus } },
]

describe('battleEffects', () => {
  it('lists nothing in a plain battle', () => {
    const units = { attacker: ['zerg_zergling'], defender: ['terran_marine'] }
    expect(effects('ATTACKER', { units })).toEqual([])
    expect(effects('DEFENDER', { units })).toEqual([])
  })

  it('names the Event card a bonus came from, on the side that used it', () => {
    const attack = { frame: { battleWideBonus: bonus('ATTACKER', 2, 0) } }
    expect(effects('ATTACKER', attack)).toEqual(['+2 attack (Flawless Attack Plan)'])
    expect(effects('DEFENDER', attack)).toEqual([])
    expect(effects('DEFENDER', { frame: { battleWideBonus: bonus('DEFENDER', 0, 2) } })).toEqual([
      '+2 health (Flawless Defense Plan)',
    ])
  })

  it('shows Advanced Reconnaissance as a penalty of the side it was used against', () => {
    const s = { frame: { mustPlayCardsFirstFaceUp: 'DEFENDER' as const } }
    expect(effects('DEFENDER', s)).toEqual(['! Cards face up (Advanced Reconnaissance)'])
    expect(effects('ATTACKER', s)).toEqual([])
  })

  it('counts the extra cards of a Strategy only in the battle it is for', () => {
    const aggressive = (player: string) => ({ eventCards: [{ id: 3, player }] })
    expect(effects('ATTACKER', aggressive('attacker'))).toEqual(['+1 card (Aggressive Strategy)'])
    expect(effects('DEFENDER', aggressive('defender'))).toEqual([])
    expect(effects('DEFENDER', { eventCards: [{ id: 7, player: 'defender' }] })).toEqual([
      '+2 cards (Defensive Strategy)',
    ])
  })

  describe('guard token', () => {
    const guardToken = { owner: 'defender', areaIndex: AREA }
    const START = { step: 'START_OF_BATTLE_ABILITIES' as const }

    it('gives +2 health once it is spent', () => {
      expect(effects('DEFENDER', { frame: { guardTokenHealthBonus: ['DEFENDER'] } })).toEqual([
        '+2 health (Guard token)',
      ])
    })

    it('is announced while it can still be spent, and gone when it was not', () => {
      expect(effects('DEFENDER', { guardToken, frame: START })).toEqual([
        '+2 health if it is used now (Guard token)',
      ])
      expect(effects('DEFENDER', { guardToken })).toEqual([])
    })

    it('is not announced from another area, for the attacker, or on top of a health bonus', () => {
      const away = { owner: 'defender', areaIndex: AREA + 1 }
      expect(effects('DEFENDER', { guardToken: away, frame: START })).toEqual([])
      const theirs = { owner: 'attacker', areaIndex: AREA }
      expect(effects('ATTACKER', { guardToken: theirs, frame: START })).toEqual([])
      const frame = { ...START, battleWideBonus: bonus('DEFENDER', 0, 2) }
      expect(effects('DEFENDER', { guardToken, frame })).toEqual([
        '+2 health (Flawless Defense Plan)',
      ])
    })
  })

  describe('special order', () => {
    it('gives the attacker +1 attack', () => {
      const order = { owner: 'attacker', type: 'MOBILIZE', special: true, index: 0 } as const
      expect(effects('ATTACKER', { frame: { order } })).toEqual(['+1 attack (Special order)'])
      expect(effects('DEFENDER', { frame: { order } })).toEqual([])
    })

    it('also when a normal order counts as one', () => {
      expect(effects('ATTACKER', { starTreatedAsSpecial: true })).toEqual([
        '+1 attack (Special order)',
      ])
      const strategic = unit('attacker', 'zerg_zergling', 5, 3)
      expect(effects('ATTACKER', { elsewhere: [strategic] })).toEqual([
        '+1 attack (Strategic area)',
      ])
      const contested = unit('defender', 'terran_marine', 5, 3)
      expect(effects('ATTACKER', { elsewhere: [strategic, contested] })).toEqual([])
    })
  })

  describe('technologies', () => {
    const terran = (playAreaTechnologies: number[]) => ({ defender: { playAreaTechnologies } })

    it('counts Defense Matrix only with a Science Vessel in the battle', () => {
      const players = terran([120])
      expect(effects('DEFENDER', { players, units: { defender: ['terran_marine'] } })).toEqual([])
      expect(
        effects('DEFENDER', { players, units: { defender: ['terran_science_vessel'] } }),
      ).toEqual(['+1 health with a Science Vessel in support (Defense Matrix)'])
    })

    it('counts Metabolic Boost only for the attacker', () => {
      const units = { attacker: ['zerg_zergling'], defender: ['zerg_zergling'] }
      const players = {
        attacker: { playAreaTechnologies: [252] },
        defender: { playAreaTechnologies: [252] },
      }
      expect(effects('ATTACKER', { players, units })).toEqual([
        '+2 health with a Zergling in front against ground units if its attack is enough to destroy them (Metabolic Boost)',
      ])
      expect(effects('DEFENDER', { players, units })).toEqual([])
    })

    it('shows Cloaking Field and a Detector for the whole battle', () => {
      expect(
        effects('DEFENDER', {
          defender: 'TASSADAR',
          players: terran([179, 188]),
          units: { defender: ['protoss_arbiter'] },
          frame: { battleWideDetector: ['DEFENDER'] },
        }),
      ).toEqual(['Detector (Observers)', 'Cloaking with an Arbiter in support (Cloaking Field)'])
      // Used up and back in a deck nobody else may look at.
      expect(effects('DEFENDER', { frame: { battleWideDetector: ['DEFENDER'] } })).toEqual([
        'Detector (Scanner Sweep)',
      ])
    })

    it('gives Parasite to both: a Detector to its owner, open cards to the attacker', () => {
      const s = {
        defender: 'KERRIGAN' as const,
        players: terran([36]),
        units: { defender: ['zerg_queen'] },
      }
      expect(effects('DEFENDER', s)).toEqual(['Detector with a Queen in the skirmish (Parasite)'])
      expect(effects('ATTACKER', s)).toEqual(['! Cards face up against a Queen (Parasite)'])
    })
  })

  it('counts Air Support only with a base of its own in the area', () => {
    const players = {
      defender: { moduleCounts: [{ key: 'AIR_SUPPORT' as const, value: 1 }] },
    }
    expect(effects('DEFENDER', { players })).toEqual([])
    expect(effects('DEFENDER', { players, baseOf: 'attacker' })).toEqual([])
    expect(effects('DEFENDER', { players, baseOf: 'defender' })).toEqual([
      '+1 attack against flying units (Air Support)',
      'Detector (Air Support)',
    ])
  })

  it('shows what a hero gives the battle, and what he gives in front', () => {
    expect(
      effects('DEFENDER', {
        hero: { type: 'terran_vulture', from: RAYNOR },
        frame: { heroBattleWideBonus: bonus('DEFENDER', 1, 0) },
      }),
    ).toEqual(['+1 attack (Jim Raynor)', '+2 health with Jim Raynor in front (Jim Raynor)'])
    // Destroyed: only what lasts for the whole battle is left.
    expect(
      effects('DEFENDER', { frame: { heroBattleWideBonus: bonus('DEFENDER', 1, 0) } }),
    ).toEqual(['+1 attack (Jim Raynor)'])
  })

  it('shows the Collateral Damage of cards in play', () => {
    expect(effects('DEFENDER', { eventCards: [{ id: 75, player: 'defender' }] })).toEqual([
      'Collateral Damage with 3 more health than the enemy (Heroic Strategy)',
    ])
    const scorched = catalog.raw.leadershipCards!.find(
      (c) => c.printedName === 'Scorched Earth Policy',
    )!
    expect(
      effects('DEFENDER', {
        defender: 'MENGSK',
        players: { defender: { leadershipCardsInPlayArea: [scorched.id] } },
        units: { defender: ['terran_battlecruiser'] },
      }),
    ).toEqual(['Collateral Damage with a Battlecruiser in front (Scorched Earth Policy)'])
  })
})
