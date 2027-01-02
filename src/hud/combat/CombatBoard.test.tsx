// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useConsoleStore } from '../../console/consoleStore'
import { cardId } from '../../engine/types'
import { useLiveStore } from '../../live/liveStore'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { CombatBoard } from './CombatBoard'
import { CombatDragContext } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { useCombatPairDraftStore } from './combatPairDraftStore'
import type { CombatSkirmish, CombatState } from './combatTypes'

const NO_CARDS = { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
const unit = (id: string, owner: string) =>
  ({
    id,
    owner,
    unitDefId: 'MARINE',
    race: 'terran',
    assist: false,
  }) as CombatState['units'][string]

const skirmish = (over: Partial<CombatSkirmish> = {}): CombatSkirmish => ({
  attackerUnit: null,
  defenderUnit: null,
  supportingUnits: [],
  attackerCards: NO_CARDS,
  defenderCards: NO_CARDS,
  ...over,
})
const PAIRED = skirmish({ attackerUnit: 'a1', defenderUnit: 'd1' })

function battle(over: Partial<CombatState>): void {
  useCombatStore.setState({
    ...EMPTY_COMBAT_STATE,
    open: true,
    step: 'ESTABLISH_SKIRMISHES',
    awaiting: 'ATTACKER',
    attacker: 'p1',
    defender: 'p2',
    viewer: 'p1',
    units: Object.fromEntries(
      [unit('a1', 'p1'), unit('a2', 'p1'), unit('d1', 'p2')].map((u) => [u.id, u]),
    ),
    skirmishes: [skirmish()],
    ...over,
  })
}

const release = vi.fn()
let container: HTMLDivElement
let root: Root

function mount(): void {
  act(() =>
    root.render(
      <CombatDragContext.Provider value={{ startDrag: vi.fn(), release }}>
        <CombatBoard />
      </CombatDragContext.Provider>,
    ),
  )
}
const pickUnit = (unitId: string) =>
  act(() =>
    useCombatDragStore.setState({
      picked: {
        kind: 'combatUnit',
        unitId,
        from: { kind: 'staging' },
        unitDefId: 'MARINE',
        color: '#fff',
      },
    }),
  )
const pickCard = (id: number) =>
  act(() =>
    useCombatDragStore.setState({
      picked: {
        kind: 'combatCard',
        cardId: cardId(id),
        from: { kind: 'hand' },
        art: null,
        color: '#fff',
      },
    }),
  )
const targets = () => [...container.querySelectorAll<HTMLButtonElement>('.combat-board__target')]
const button = (label: string) =>
  container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)

beforeEach(() => {
  release.mockClear()
  useConsoleStore.setState({ mapLive: false, activeSeat: null, eventTail: [] })
  useLiveStore.setState({ legal: null })
  useCombatPairDraftStore.setState({ rows: [] })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useCombatDragStore.setState({ picked: null })
})

describe('CombatBoard', () => {
  it('is not there before the pairing starts', () => {
    battle({ step: 'START_OF_BATTLE_ABILITIES' })
    mount()
    expect(container.querySelector('.combat-board')).toBeNull()
  })

  it('has one plate per skirmish', () => {
    battle({ skirmishes: [PAIRED, skirmish()] })
    mount()
    expect(
      [...container.querySelectorAll('.combat-board__title')].map((t) => t.textContent),
    ).toEqual(['Skirmish 1', 'Skirmish 2'])
  })

  it('says why each unit was destroyed', () => {
    const at = (owner: string, type: string) => ({ owner, type, index: 0 })
    const hit = { '@kind': 'SkirmishHit', skirmishIndex: 0, attack: 10, health: 7 } as const
    battle({
      step: 'RESOLVE_SKIRMISHES',
      resolvedRows: [0],
      skirmishes: [{ ...PAIRED, supportingUnits: ['a2'] }],
      units: {
        d1: unit('d1', 'p2'),
        a1: {
          ...unit('a1', 'p1'),
          destroyed: true,
          loss: { ...hit, by: at('p2', 'Vulture'), insteadOf: null },
        },
        a2: {
          ...unit('a2', 'p1'),
          destroyed: true,
          loss: { '@kind': 'CardEffect', by: 'player2', card: null, unit: null },
        },
      },
    })
    mount()
    const lines = [...container.querySelectorAll('.combat-board__loss')].map((l) => l.textContent)
    expect(lines).toEqual(['Destroyed by Vulture', "MARINE destroyed by Player 2's card"])
  })

  it('offers a picked unit the free places on its own side, and places it there', () => {
    battle({
      skirmishes: [skirmish()],
      staging: { viewer: ['a1', 'a2'], opponent: ['d1'] },
    })
    mount()
    expect(targets()).toHaveLength(0)
    pickUnit('a1')
    expect(targets().map((t) => t.textContent)).toEqual(['Place here'])
    act(() => targets()[0]!.click())
    expect(release).toHaveBeenCalledExactlyOnceWith({ kind: 'pair', unitId: 'a1', row: 0 })
  })

  it('puts supporters of the same kind on one line and takes them back one at a time', () => {
    const ids = ['a2', 'a3', 'a4']
    battle({
      step: 'ASSIGN_SUPPORT',
      units: Object.fromEntries(
        [unit('a1', 'p1'), unit('d1', 'p2'), ...ids.map((id) => unit(id, 'p1'))].map((u) => [
          u.id,
          u,
        ]),
      ),
      skirmishes: [{ ...PAIRED, supportingUnits: ids }],
    })
    mount()
    const lines = [...container.querySelectorAll('.combat-board__half--viewer .combat-board__chip')]
    expect(lines).toHaveLength(1)
    expect(lines[0]!.textContent).toMatch(/3 × Marine/i)
    act(() => lines[0]!.querySelector('button')!.click())
    expect(release).toHaveBeenLastCalledWith({ kind: 'unassign', unitId: 'a4' })
  })

  it('offers a picked unit a place as support', () => {
    battle({
      step: 'ASSIGN_SUPPORT',
      skirmishes: [PAIRED],
      staging: { viewer: ['a2'], opponent: [] },
    })
    mount()
    pickUnit('a2')
    act(() => targets()[0]!.click())
    expect(release).toHaveBeenCalledExactlyOnceWith({ kind: 'assign', unitId: 'a2', row: 0 })
  })

  it('offers a picked card the free slots, and lets a placed one be taken back', () => {
    battle({
      step: 'PLACE_COMBAT_CARDS',
      skirmishes: [{ ...PAIRED, attackerCards: { ...NO_CARDS, standard: cardId(1) } }],
      hands: { viewer: [cardId(2)], opponentCount: 3 },
    })
    mount()
    act(() => button('Take the standard card back')!.click())
    expect(release).toHaveBeenLastCalledWith({ kind: 'returnCard', row: 0, slot: 'standard' })
    pickCard(2)
    expect(targets().map((t) => t.textContent)).toEqual(['Reinforcement'])
    act(() => targets()[0]!.click())
    expect(release).toHaveBeenLastCalledWith({
      kind: 'placeCard',
      cardId: cardId(2),
      row: 0,
      slot: 'reinforcement',
    })
  })

  it('names a card played from the deck, and lets it go back while the server allows it', () => {
    battle({
      step: 'PLACE_COMBAT_CARDS',
      skirmishes: [{ ...PAIRED, attackerCards: { ...NO_CARDS, standardFromDeck: true } }],
    })
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, eventTail: [] })
    useLiveStore.setState({
      legal: [{ '@type': 'UnplaceCombatCard', skirmishIndex: 0, slot: 'STANDARD' } as never],
    })
    mount()
    expect(container.querySelector('.combat-board__chip')!.textContent).toContain('Deck card')
    act(() => button('Put the card back on your deck')!.click())
    expect(release).toHaveBeenLastCalledWith({ kind: 'returnCard', row: 0, slot: 'standard' })

    act(() => useLiveStore.setState({ legal: [] }))
    expect(container.querySelector('.combat-board__chip')!.textContent).toContain('Deck card')
    expect(button('Put the card back on your deck')).toBeNull()
  })

  it('says whose deck the card of a mind-controlled unit comes from', () => {
    battle({
      step: 'PLACE_COMBAT_CARDS',
      units: {
        a1: { ...unit('a1', 'p1'), stolenFrom: 'player2' },
        d1: unit('d1', 'p2'),
      },
      skirmishes: [PAIRED],
    })
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, eventTail: [] })
    useLiveStore.setState({
      legal: [{ '@type': 'PlaceCombatCardFromDeck', skirmishIndex: 0 } as never],
    })
    mount()
    expect(button("Play the top card of Player 2's deck on skirmish 1")!.textContent).toBe(
      "From Player 2's deck",
    )
  })

  it('has a Reveal button on each open skirmish, and none on a finished one', () => {
    battle({ step: 'RESOLVE_SKIRMISHES', skirmishes: [PAIRED, PAIRED], resolvedRows: [0] })
    mount()
    expect(button('Reveal skirmish 1')).toBeNull()
    act(() => button('Reveal skirmish 2')!.click())
    expect(useCombatStore.getState().resolvedRows).toContain(1)
  })

  // bug-reports#6
  it('says under the lost unit that it had no room to withdraw', () => {
    const log = [
      { '@kind': 'OrderTokenPlacedInBattle' },
      { '@kind': 'CloakWithdrawalImpossible', skirmishIndex: 0, side: 'DEFENDER' },
    ]
    useConsoleStore.setState({
      mapLive: true,
      activeSeat: 'p1',
      eventTail: log.map((event, i) => ({ seq: i + 1, event, receivedAt: 0, seat: 'p1' })),
    })
    battle({ step: 'RESOLVE_SKIRMISHES', skirmishes: [PAIRED, PAIRED], resolvedRows: [0] })
    mount()
    const plates = [...container.querySelectorAll('.combat-board__plate')]
    const half = (plate: number, side: string) =>
      plates[plate]!.querySelector(`.combat-board__half--${side}`)!.textContent
    expect(half(0, 'opponent')).toContain('No room to withdraw')
    expect(half(0, 'viewer')).not.toContain('No room')
    expect(half(1, 'opponent')).not.toContain('No room')
  })

  it('gives a spectator nothing to press', () => {
    battle({ step: 'RESOLVE_SKIRMISHES', skirmishes: [PAIRED], viewer: 'p9' })
    mount()
    pickUnit('a1')
    expect(container.querySelector('.combat-board')).not.toBeNull()
    expect(container.querySelectorAll('button')).toHaveLength(0)
  })
})
