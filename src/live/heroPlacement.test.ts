import { describe, expect, it } from 'vitest'
import type { CatalogIndex, Command, LeadershipCardId, PlayerView } from 'sc-console/core'
import { matchDeclineHeroRespawn, matchHeroDrop } from './commandBridge'
import { heroPlacementOffer } from './heroPlacement'

const FENIX: LeadershipCardId = { faction: 'ALDARIS', stage: 'II', index: 1 } as LeadershipCardId
const TORRASQUE: LeadershipCardId = {
  faction: 'OVERMIND',
  stage: 'II',
  index: 1,
} as LeadershipCardId
const key = (c: LeadershipCardId) => `${c.faction}|${c.stage}|${c.index}`

const DEFS = new Map([
  [
    key(FENIX),
    { printedName: 'Fenix', effects: [{ kind: 'GrantsHero', figure: 'protoss_dragoon' }] },
  ],
  [
    key(TORRASQUE),
    {
      printedName: 'Torrasque',
      effects: [{ kind: 'GrantsHero', figure: 'zerg_ultralisk', respawnsAtEndOfRegrouping: true }],
    },
  ],
])
const catalog = {
  leadershipCard: (c: LeadershipCardId) => DEFS.get(key(c)),
  leadershipCardName: (c: LeadershipCardId) => DEFS.get(key(c))?.printedName,
} as unknown as CatalogIndex

const view = (chosen: LeadershipCardId[]) =>
  ({
    player: 'p1',
    state: { players: [{ key: 'p1', value: { id: 'p1', chosenLeadershipCards: chosen } }] },
  }) as unknown as PlayerView

const place = (planet: string, areaIndex: number, destroyedForFigure: unknown = null) =>
  ({
    '@type': 'PlaceHero',
    player: 'p1',
    card: FENIX,
    planet,
    areaIndex,
    destroyedForFigure,
  }) as unknown as Command
const respawn = (planet: string, areaIndex: number) =>
  ({
    '@type': 'RespawnHero',
    player: 'p1',
    planet,
    areaIndex,
    destroyedForFigure: null,
  }) as unknown as Command
const decline = { '@type': 'DeclineHeroRespawn', player: 'p1' } as unknown as Command

describe('heroPlacementOffer (hero staging tile)', () => {
  it('is null when legal offers no hero placement or respawn decline', () => {
    expect(heroPlacementOffer([], catalog, view([]))).toBeNull()
  })

  it('names the revealed card and its figure for a PlaceHero window; it cannot be declined', () => {
    expect(heroPlacementOffer([place('tarsonis', 0)], catalog, view([FENIX]))).toEqual({
      mode: 'place',
      name: 'Fenix',
      figure: 'protoss_dragoon',
      canDecline: false,
      placeable: true,
    })
  })

  it("finds the respawning hero card among the viewer's chosen cards for RespawnHero, with Decline", () => {
    expect(
      heroPlacementOffer([respawn('tarsonis', 1), decline], catalog, view([TORRASQUE])),
    ).toEqual({
      mode: 'respawn',
      name: 'Torrasque',
      figure: 'zerg_ultralisk',
      canDecline: true,
      placeable: true,
    })
  })

  it('still offers the decline when no area can take the respawned hero', () => {
    expect(heroPlacementOffer([decline], catalog, view([TORRASQUE]))).toMatchObject({
      mode: 'respawn',
      canDecline: true,
      placeable: false,
    })
  })

  it('degrades to a label-only tile when the catalog cannot resolve the card', () => {
    expect(heroPlacementOffer([place('tarsonis', 0)], undefined, undefined)).toMatchObject({
      name: 'Hero',
      figure: undefined,
    })
  })
})

describe('matchHeroDrop / matchDeclineHeroRespawn', () => {
  const legal = [place('tarsonis', 0), place('tarsonis', 1), respawn('tarsonis', 2), decline]

  it('matches only the placements into the dropped-on area', () => {
    expect(matchHeroDrop(legal, { toUiPlanetId: 'tarsonis', toAreaIndex: 1 }).candidates).toEqual([
      legal[1],
    ])
    expect(matchHeroDrop(legal, { toUiPlanetId: 'tarsonis', toAreaIndex: 2 }).candidates).toEqual([
      legal[2],
    ])
    expect(matchHeroDrop(legal, { toUiPlanetId: 'tarsonis', toAreaIndex: 3 }).candidates).toEqual(
      [],
    )
  })

  it('returns every destroy-to-free-the-figure variant for one area, so the chooser opens', () => {
    const a = place('tarsonis', 0, { owner: 'p1', type: 'protoss_dragoon', index: 0 })
    const b = place('tarsonis', 0, { owner: 'p1', type: 'protoss_dragoon', index: 1 })
    expect(matchHeroDrop([a, b], { toUiPlanetId: 'tarsonis', toAreaIndex: 0 }).candidates).toEqual([
      a,
      b,
    ])
  })

  it('finds the respawn decline', () => {
    expect(matchDeclineHeroRespawn(legal).candidates).toEqual([decline])
    expect(matchDeclineHeroRespawn([place('tarsonis', 0)]).candidates).toEqual([])
  })
})
