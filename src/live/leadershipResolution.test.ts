import { describe, expect, it } from 'vitest'
import type { ChooseLeadershipCard, Command, PlayerView as WirePlayerView } from 'sc-console/core'
import {
  arcturusOptions,
  arcturusPlanetsValid,
  leadershipCommitCommand,
  offeredResolutionChoices,
  offeredResolutionKey,
  regroupingTokenChoice,
  regroupingTokensCommand,
  resourceTokenEntries,
} from './leadershipResolution'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const ARCTURUS = { faction: 'MENGSK', stage: 'I', index: 0 }
const STORAGE = { faction: 'MENGSK', stage: 'I', index: 1 }
const bareArcturus = cmd({
  '@type': 'ChooseLeadershipCard',
  player: 'p1',
  card: ARCTURUS,
  resolution: null,
})
const bareDominion = cmd({
  '@type': 'ChooseLeadershipCard',
  player: 'p1',
  card: { faction: 'MENGSK', stage: 'I', index: 2 },
  resolution: null,
})

describe('resourceTokenEntries', () => {
  it('spells the wire map, leaving zero counts out', () => {
    expect(resourceTokenEntries(2, 1)).toEqual([
      { key: 'MINERAL', value: 2 },
      { key: 'GAS', value: 1 },
    ])
    expect(resourceTokenEntries(0, 3)).toEqual([{ key: 'GAS', value: 3 }])
  })
})

describe('leadershipCommitCommand', () => {
  it('no draft: the offered bare candidate, verbatim', () => {
    expect(leadershipCommitCommand([bareArcturus], ARCTURUS)).toBe(bareArcturus)
    expect(leadershipCommitCommand([bareDominion], ARCTURUS)).toBeNull()
  })

  it('Storage Facilities: built for a card the server never offers bare, as long as the roster awaits me', () => {
    expect(
      leadershipCommitCommand([bareDominion], STORAGE, { kind: 'tokens', mineral: 1, gas: 2 }),
    ).toEqual({
      '@type': 'ChooseLeadershipCard',
      player: 'p1',
      card: STORAGE,
      resolution: {
        '@kind': 'GrantsResourceTokensChoice',
        tokens: [
          { key: 'MINERAL', value: 1 },
          { key: 'GAS', value: 2 },
        ],
      },
    })
    // Nothing offered at all ⇒ the roster does not await me: nothing to send.
    expect(leadershipCommitCommand([], STORAGE, { kind: 'tokens', mineral: 3, gas: 0 })).toBeNull()
  })

  it('Emperor Arcturus I: declining both is the bare command; a choice is layered on it', () => {
    expect(
      leadershipCommitCommand([bareArcturus], ARCTURUS, {
        kind: 'arcturus',
        planets: null,
        newFirstPlayer: null,
      }),
    ).toBe(bareArcturus)
    expect(
      leadershipCommitCommand([bareArcturus], ARCTURUS, {
        kind: 'arcturus',
        planets: null,
        newFirstPlayer: 'p2',
      }),
    ).toEqual({
      ...bareArcturus,
      resolution: {
        '@kind': 'SelectsStartingPlanetsAndReassignsFirstPlayer',
        chosenPlanets: null,
        newFirstPlayer: 'p2',
      },
    })
    expect(
      leadershipCommitCommand([bareArcturus], ARCTURUS, {
        kind: 'arcturus',
        planets: ['a', 'a'],
        newFirstPlayer: null,
      }),
    ).toBeNull()
  })

  it('arcturusPlanetsValid: declined, or exactly two different planets', () => {
    expect(arcturusPlanetsValid(null)).toBe(true)
    expect(arcturusPlanetsValid(['a', 'b'])).toBe(true)
    expect(arcturusPlanetsValid(['a'])).toBe(false)
    expect(arcturusPlanetsValid(['a', 'a'])).toBe(false)
  })
})

describe('the Regrouping token grant', () => {
  const allMineral = cmd({
    '@type': 'ChooseRegroupingResourceTokens',
    player: 'p1',
    tokens: [{ key: 'MINERAL', value: 3 }],
  })
  const allGas = cmd({
    '@type': 'ChooseRegroupingResourceTokens',
    player: 'p1',
    tokens: [{ key: 'GAS', value: 3 }],
  })

  it('reads the cap off the offered candidates', () => {
    expect(regroupingTokenChoice([bareDominion])).toBeNull()
    expect(regroupingTokenChoice(null)).toBeNull()
    expect(regroupingTokenChoice([allMineral, allGas])?.cap).toBe(3)
  })

  it("asks for Storage Facilities first, then for what Survival's areas pay", () => {
    const owed = cmd({
      '@type': 'TakeOwedResourceTokens',
      player: 'p1',
      tokens: [{ key: 'GAS', value: 5 }],
    })
    expect(regroupingTokenChoice([owed, allGas])).toMatchObject({
      source: 'storageFacilities',
      cap: 3,
    })
    const choice = regroupingTokenChoice([owed])!
    expect(choice).toMatchObject({ source: 'conquestAreas', cap: 5 })
    expect(regroupingTokensCommand(choice, 2)).toEqual({
      '@type': 'TakeOwedResourceTokens',
      player: 'p1',
      tokens: [
        { key: 'MINERAL', value: 2 },
        { key: 'GAS', value: 3 },
      ],
    })
  })

  it('lays the split onto the offered command, clamped to the cap', () => {
    const choice = regroupingTokenChoice([allMineral, allGas])!
    expect(regroupingTokensCommand(choice, 2)).toEqual({
      '@type': 'ChooseRegroupingResourceTokens',
      player: 'p1',
      tokens: [
        { key: 'MINERAL', value: 2 },
        { key: 'GAS', value: 1 },
      ],
    })
    expect(regroupingTokensCommand(choice, 9).tokens).toEqual([{ key: 'MINERAL', value: 3 }])
  })
})

describe('arcturusOptions', () => {
  it('lists the planets of this ruleset by name, and the seats', () => {
    const view = {
      player: 'p1',
      state: { ruleset: { broodWar: true }, flow: { turnOrder: ['p1', 'p2'], firstPlayer: 'p2' } },
    } as unknown as WirePlayerView
    const planets = [
      { id: 'z', printedName: 'Zeta', availability: 'BROOD_WAR_ONLY' },
      { id: 'dylar_iv', printedName: 'Dylar IV', availability: 'BOTH' },
      { id: 'b', printedName: 'Base', availability: 'BASE_ONLY' },
      { id: 'a', printedName: 'Alpha', availability: 'BOTH' },
    ] as never
    expect(arcturusOptions(view, planets)).toEqual({
      planets: [
        { id: 'a', uiId: 'a', name: 'Alpha' },
        { id: 'dylar_iv', uiId: 'dylariv', name: 'Dylar IV' },
        { id: 'z', uiId: 'z', name: 'Zeta' },
      ],
      seats: ['p1', 'p2'],
      picks: 2,
      firstPlayer: 'p2',
    })
    view.state.ruleset.variants = ['MORE_STARTING_PLANET_TOKENS']
    expect(arcturusOptions(view, planets).picks).toBe(3)
  })
})

describe('offered targets (the Zerg Stage III cards)', () => {
  const TEEMING = { faction: 'OVERMIND', stage: 'III', index: 1 }
  const SWARM = { faction: 'OVERMIND', stage: 'III', index: 0 }
  const onPlanet = (planet: string) =>
    cmd({
      '@type': 'ChooseLeadershipCard',
      player: 'p1',
      card: TEEMING,
      resolution: { '@kind': 'ChoosesPlanet', planet },
    }) as ChooseLeadershipCard
  const names = new Map([
    ['avernus_station', 'Avernus Station'],
    ['dylar_iv', 'Dylar IV'],
  ])
  const legal = [onPlanet('avernus_station'), onPlanet('dylar_iv')]

  it('lists every offered planet by name, and nothing for a bare-only card', () => {
    expect(offeredResolutionChoices(legal, TEEMING, names)?.map((c) => c.label)).toEqual([
      'Avernus Station',
      'Dylar IV',
    ])
    expect(offeredResolutionChoices([bareArcturus], ARCTURUS, names)).toBeNull()
  })

  it('no draft never sends a targeted candidate (ui-browser #121)', () => {
    expect(leadershipCommitCommand(legal, TEEMING)).toBeNull()
  })

  it('an offered draft sends exactly the picked candidate', () => {
    const key = offeredResolutionKey(onPlanet('dylar_iv'))
    expect(leadershipCommitCommand(legal, TEEMING, { kind: 'offered', key })).toBe(legal[1])
    expect(leadershipCommitCommand(legal, TEEMING, { kind: 'offered', key: 'gone' })).toBeNull()
  })

  it('The Swarm Flies: destroying none and destroying one per route are both offered', () => {
    const bare = cmd({
      '@type': 'ChooseLeadershipCard',
      player: 'p1',
      card: SWARM,
      resolution: null,
    })
    const all = cmd({
      '@type': 'ChooseLeadershipCard',
      player: 'p1',
      card: SWARM,
      resolution: { '@kind': 'DestroysTransports', transports: [{ owner: 'p2', index: 0 }] },
    })
    expect(offeredResolutionChoices([bare, all], SWARM, names)?.map((c) => c.label)).toEqual([
      'Destroy no transports',
      'Destroy 1 enemy transport (one per route)',
    ])
  })
})
