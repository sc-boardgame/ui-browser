/**
 * Tactical Mastery's special conquest-point tokens (`PlaceConquestPointToken`) — the installation
 * token's sibling: the legal-set matcher and the "how many does the viewer still owe" read in
 * `commandBridge.ts`, and the live drop/tap gestures in `liveGestures.ts`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { conquestPointTokenOffer, matchPlaceConquestPointToken } from './commandBridge'
import {
  handleConquestPointTokenAreaClick,
  liveAcceptsConquestPointTokenDrop,
  liveConquestPointTokenPlacement,
  submitConquestPointTokenDrop,
} from './liveGestures'
import { useConsoleStore } from '../console/consoleStore'
import { useLiveStore } from './liveStore'
import { setLiveSession } from './sessionRegistry'

const cpt = (planet: string, areaIndex: number): Command =>
  ({ '@type': 'PlaceConquestPointToken', player: 'p1', planet, areaIndex }) as unknown as Command
const TACTICAL = { faction: 'MENGSK', stage: 'II', index: 1 }
const other = { '@type': 'PassBuildStep', player: 'p1' } as unknown as Command
const key = (id: { faction: string; stage: string; index: number }) =>
  `${id.faction}/${id.stage}/${id.index}`
const CARDS: Record<
  string,
  { printedName: string; effects: { kind: string; [k: string]: unknown }[] }
> = {
  [key(TACTICAL)]: {
    printedName: 'Tactical Mastery',
    effects: [{ kind: 'PlacesConquestPointTokensAtResolution', tokens: 2 }],
  },
}
const catalog = {
  leadershipCard: (id: { faction: string; stage: string; index: number }) => CARDS[key(id)],
}

function wire(chosen: object[], placedByMe = 0, placedByOther = 0): WirePlayerView {
  const token = (owner: string, index: number) => ({
    key: { owner, index },
    value: { id: { owner, index }, planet: 'tarsonis', areaIndex: index },
  })
  return {
    player: 'p1',
    state: {
      players: [{ key: 'p1', value: { chosenLeadershipCards: chosen } }],
      conquestPointTokens: [
        ...Array.from({ length: placedByMe }, (_, i) => token('p1', i)),
        ...Array.from({ length: placedByOther }, (_, i) => token('p2', i)),
      ],
      flow: { stack: [] },
    },
  } as unknown as WirePlayerView
}

describe('matchPlaceConquestPointToken — an area → the legal token placement into it', () => {
  const legal = [cpt('tarsonis', 0), cpt('vyctor_v', 1), other]
  it('matches exactly that planet and area, in UI id space', () => {
    expect(
      matchPlaceConquestPointToken(legal, { toUiPlanetId: 'vyctorv', toAreaIndex: 1 }).candidates,
    ).toEqual([cpt('vyctor_v', 1)])
    expect(
      matchPlaceConquestPointToken(legal, { toUiPlanetId: 'tarsonis', toAreaIndex: 1 }).candidates,
    ).toEqual([])
  })
})

describe('conquestPointTokenOffer — the debt, derived exactly as the engine derives it', () => {
  it('is null whenever no PlaceConquestPointToken is legal for me', () => {
    expect(conquestPointTokenOffer([other], wire([TACTICAL]), catalog)).toBeNull()
    expect(conquestPointTokenOffer(null, wire([TACTICAL]), catalog)).toBeNull()
  })

  it("owes the card's printed 2 before any is placed", () => {
    expect(
      conquestPointTokenOffer(
        [cpt('tarsonis', 0), cpt('tarsonis', 1), cpt('bhekar_ro', 0)],
        wire([TACTICAL]),
        catalog,
      ),
    ).toEqual({
      owed: 2,
      areaCount: 3,
    })
  })

  it('subtracts only MY placed tokens, and caps by the areas still offered', () => {
    const legal = [cpt('tarsonis', 2), cpt('bhekar_ro', 0)]
    expect(conquestPointTokenOffer(legal, wire([TACTICAL], 1, 1), catalog)?.owed).toBe(1)
    expect(conquestPointTokenOffer([cpt('tarsonis', 2)], wire([TACTICAL]), catalog)?.owed).toBe(1)
  })

  it('shows no count rather than a guess when the card is not readable', () => {
    expect(conquestPointTokenOffer([cpt('tarsonis', 0)], wire([]), catalog)).toEqual({
      owed: null,
      areaCount: 1,
    })
    expect(conquestPointTokenOffer([cpt('tarsonis', 0)], wire([TACTICAL]), null)).toEqual({
      owed: null,
      areaCount: 1,
    })
  })
})

describe('the live gestures', () => {
  const submit = vi.fn()
  const session = { submit, catalog }

  beforeEach(() => {
    submit.mockReset()
    submit.mockResolvedValue({ ok: true, events: [] })
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().clear()
    setLiveSession(session as never)
  })

  it('conquest-point tokens: owed count, accepts only offered areas, a tap places one', async () => {
    useLiveStore.getState().setProjection(wire([TACTICAL]), {} as never)
    useLiveStore.getState().setLegal([cpt('tarsonis', 0), cpt('tarsonis', 2)], 1, 'p1')
    expect(liveConquestPointTokenPlacement()).toEqual({ owed: 2 })
    expect(liveAcceptsConquestPointTokenDrop('tarsonis', 1)).toBe(false)
    expect(handleConquestPointTokenAreaClick('tarsonis', 1)).toBe(false)
    expect(handleConquestPointTokenAreaClick('tarsonis', 2)).toBe(true)
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith(cpt('tarsonis', 2)))
  })

  it('a drop on an area not offered submits nothing and reports an error', async () => {
    useLiveStore.getState().setProjection(wire([TACTICAL]), {} as never)
    useLiveStore.getState().setLegal([cpt('tarsonis', 0)], 1, 'p1')
    expect((await submitConquestPointTokenDrop('tarsonis', 1)).kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })

  it('every read is null outside live mode', () => {
    useLiveStore.getState().setProjection(wire([TACTICAL]), {} as never)
    useLiveStore.getState().setLegal([cpt('tarsonis', 0)], 1, 'p1')
    useConsoleStore.setState({ activeSeat: null })
    expect(liveConquestPointTokenPlacement()).toBeNull()
  })
})
