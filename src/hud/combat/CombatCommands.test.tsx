// @vitest-environment jsdom
/** The battle's action bar: it says what the game waits for, holds the one button that moves the
 *  battle on, and shows it only to the seat that can press it. */
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Command, SubmitResult } from 'sc-console/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useConsoleStore } from '../../console/consoleStore'
import type { CardId, PlayerSummary } from '../../engine/types'
import { useLiveToastStore } from '../../live/hud/liveToasts'
import { useStartOfBattleAbilityStore } from '../../live/hud/startOfBattleAbilityStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { startOfBattleOffersFromLegal } from '../../live/startOfBattleAbilities'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { CombatChrome } from './CombatChrome'
import { CombatCommands } from './CombatCommands'
import { useCombatDragStore } from './combatDragStore'
import { COMBAT_STEP6_FIRST_PLACER } from './combatTypes'
import type {
  CombatBattleSide,
  CombatCardPlacement,
  CombatDragPayload,
  CombatSkirmish,
  CombatState,
} from './combatTypes'

function player(id: string, name: string): PlayerSummary {
  return {
    id: id as PlayerSummary['id'],
    name,
    leader: id,
    race: 'terran',
    colorIndex: 0,
    conquestPoints: 0,
    isActive: false,
    heroArt: '',
  }
}
function emptyPlacement(): CombatCardPlacement {
  return { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
}
function emptySkirmish(): CombatSkirmish {
  return {
    attackerUnit: null,
    defenderUnit: null,
    supportingUnits: [],
    attackerCards: emptyPlacement(),
    defenderCards: emptyPlacement(),
  }
}
function completeSkirmish(n: number): CombatSkirmish {
  return {
    attackerUnit: `a${n}`,
    defenderUnit: `d${n}`,
    supportingUnits: [],
    attackerCards: { ...emptyPlacement(), standard: (100 + n) as CardId },
    defenderCards: { ...emptyPlacement(), standard: (200 + n) as CardId },
  }
}
function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    planetId: 'tarsonis',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: 'p-defender',
    viewer: 'p-defender',
    units: {},
    staging: { viewer: [], opponent: [] },
    hands: { viewer: [], opponentCount: 0 },
    modules: { viewer: [], opponent: [] },
    skirmishes: [emptySkirmish(), emptySkirmish()],
    resolvedRows: [],
    ...overrides,
  }
}
function completeBattle(overrides: Partial<CombatState> = {}): CombatState {
  return battle({
    skirmishes: [completeSkirmish(1), completeSkirmish(2)],
    staging: { viewer: [], opponent: [] },
    ...overrides,
  })
}
let container: HTMLDivElement
let root: Root | null = null
function mount(element: ReactElement): void {
  act(() => {
    root = createRoot(container)
    root.render(element)
  })
}
beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState((s) => ({
    ...s,
    phase: useGameStore.getInitialState().phase,
    players: [player('p-attacker', 'Tassadar'), player('p-defender', 'Arcturus')],
  }))
})
afterEach(() => {
  if (root) {
    act(() => root?.unmount())
    root = null
  }
  container.remove()
})

const anyOrder = { owner: 'p-attacker', type: 'MOBILIZE' as const, special: false, index: 0 }
const wireCmd = (o: Record<string, unknown>): Command => o as unknown as Command

const PASS_CMD = wireCmd({
  '@type': 'PassStartOfBattleAbilities',
  player: 'p-defender',
  order: anyOrder,
})
const CONFIRM_ARRANGEMENT = wireCmd({
  '@type': 'ConfirmArrangement',
  player: 'p-defender',
  order: anyOrder,
})
const CONFIRM_CARD_PLACEMENT = wireCmd({
  '@type': 'ConfirmCardPlacement',
  player: 'p-defender',
  order: anyOrder,
})
const CHOOSE_SPLASH = wireCmd({
  '@type': 'ChooseSplashCasualty',
  player: 'p-defender',
  order: anyOrder,
  target: { owner: 'p-defender', type: 'terran_marine', index: 1 },
})

function recordingSession(result: SubmitResult = { ok: true, events: [] } as SubmitResult) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  return { session: { submit } as never, submit }
}

function goLive(legal: Command[]): ReturnType<typeof recordingSession> {
  const rec = recordingSession()
  useConsoleStore.setState({ activeSeat: 'p-defender', mapLive: true })
  useLiveStore.getState().setLegal(legal, 1, 'p-defender')
  setLiveSession(rec.session)
  return rec
}

function goMock(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  setLiveSession(null)
}

const PLACE_STANDARD_CARD = wireCmd({
  '@type': 'PlaceStandardCard',
  player: 'p-defender',
  order: anyOrder,
  skirmishIndex: 0,
  card: 300,
})
const PLACE_FROM_DECK = wireCmd({
  '@type': 'PlaceCombatCardFromDeck',
  player: 'p-defender',
  order: anyOrder,
  skirmishIndex: 0,
})
const USE_ADAPTIVE_STRATEGY = wireCmd({
  '@type': 'UseAdaptiveStrategy',
  player: 'p-defender',
  order: anyOrder,
  skirmishIndex: 0,
  card: 9,
})
const CHOOSE_ADAPTIVE_STRATEGY_CARD = wireCmd({
  '@type': 'ChooseAdaptiveStrategyCard',
  player: 'p-defender',
  order: anyOrder,
  skirmishIndex: 0,
  card: 9,
})
const WITHDRAW_CLOAK = wireCmd({
  '@type': 'WithdrawCloakedUnit',
  player: 'p-defender',
  order: anyOrder,
  skirmishIndex: 0,
  destAreaIndex: 1,
})
const USE_ABILITY_CMD = wireCmd({
  '@type': 'UseStartOfBattleAbility',
  player: 'p-defender',
  order: anyOrder,
  ability: 7,
  payment: [],
})
const CONSUME_WORKER_CMD = wireCmd({
  '@type': 'UseConsume',
  player: 'p-defender',
  order: anyOrder,
  ability: 9,
  unitToDestroy: null,
})
const CONSUME_UNIT_CMD = wireCmd({
  '@type': 'UseConsume',
  player: 'p-defender',
  order: anyOrder,
  ability: 9,
  unitToDestroy: { owner: 'p-defender', type: 'zerg_drone', index: 4 },
})

const handCard = (id: number): CombatDragPayload => ({
  kind: 'combatCard',
  cardId: id as CardId,
  from: { kind: 'hand' },
  art: null,
  color: '#fff',
})

const title = () => container.querySelector('.combat-commands__title')?.textContent ?? null
const sub = () => container.querySelector('.combat-commands__sub')?.textContent ?? null
const button = (label: string) =>
  [...container.querySelectorAll<HTMLButtonElement>('.combat-commands__button')].find(
    (b) => b.textContent === label,
  ) ?? null
const buttons = () =>
  [...container.querySelectorAll('.combat-commands__button')].map((b) => b.textContent)
/** Each open question from the server: its title followed by its options. */
const choices = () =>
  [...container.querySelectorAll('.combat-commands__choice')].map((n) => n.textContent ?? '')

function show(state: Partial<CombatState>, element = <CombatCommands />): void {
  useCombatStore.setState(completeBattle(state))
  mount(element)
}

async function press(label: string): Promise<void> {
  await act(async () => button(label)!.click())
}

describe('your turn: what to do, and Confirm once it is done', () => {
  it('ESTABLISH_SKIRMISHES counts the pairs', () => {
    show({
      step: 'ESTABLISH_SKIRMISHES',
      skirmishes: [completeSkirmish(1), { ...emptySkirmish(), attackerUnit: 'a2' }],
    })
    expect(title()).toBe('Pair units')
    expect(sub()).toBe('Pick a unit, then a skirmish. 1/2')
    expect(button('Confirm')!.disabled).toBe(true)

    act(() => {
      useCombatStore.setState((s) => ({
        skirmishes: s.skirmishes.map((sk, i) => (i === 1 ? { ...sk, defenderUnit: 'd2' } : sk)),
      }))
    })
    expect(title()).toBe('All paired')
    expect(button('Confirm')!.disabled).toBe(false)
  })

  it.each([
    ['ATTACKER', { viewer: [], opponent: ['u1'] }, '1 left.'],
    ['DEFENDER', { viewer: ['u2', 'u3'], opponent: [] }, '2 left.'],
  ] as const)('ASSIGN_SUPPORT counts the units still to send (%s)', (awaiting, staging, left) => {
    show({
      step: 'ASSIGN_SUPPORT',
      awaiting,
      staging: { viewer: [...staging.viewer], opponent: [...staging.opponent] },
    })
    expect(title()).toBe('Place support')
    expect(sub()).toContain(left)
    expect(button('Confirm')!.disabled).toBe(true)

    act(() => useCombatStore.setState({ staging: { viewer: [], opponent: [] } }))
    expect(title()).toBe('All support placed')
    expect(button('Confirm')!.disabled).toBe(false)
  })

  it('PLACE_COMBAT_CARDS counts only the acting side’s missing cards', () => {
    const skirmishes = [
      completeSkirmish(1),
      { ...completeSkirmish(2), attackerCards: emptyPlacement() },
    ]
    show({ step: 'PLACE_COMBAT_CARDS', awaiting: 'ATTACKER', skirmishes })
    expect(title()).toBe('Place cards')
    expect(sub()).toContain('1 left.')
    expect(button('Confirm')!.disabled).toBe(true)

    act(() => useCombatStore.setState({ awaiting: 'DEFENDER' }))
    expect(title()).toBe('All cards placed')
    expect(button('Confirm')!.disabled).toBe(false)
  })

  it('RESOLVE_SKIRMISHES counts what is done and needs no Confirm', () => {
    show({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', resolvedRows: [0] })
    expect(title()).toBe('Reveal a skirmish')
    expect(sub()).toBe('1/2 done')
    expect(buttons()).toEqual([])
  })

  it('a disabled Confirm changes nothing', () => {
    show({ step: 'ESTABLISH_SKIRMISHES', skirmishes: [emptySkirmish(), emptySkirmish()] })
    const before = useCombatStore.getState()
    act(() => button('Confirm')!.click())
    expect(useCombatStore.getState()).toBe(before)
  })

  it('Confirm walks through every step to the reveal', () => {
    show({ step: 'ESTABLISH_SKIRMISHES', awaiting: null })
    const other: CombatBattleSide =
      COMBAT_STEP6_FIRST_PLACER === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER'
    for (const [step, awaiting] of [
      ['ASSIGN_SUPPORT', 'ATTACKER'],
      ['ASSIGN_SUPPORT', 'DEFENDER'],
      ['PLACE_COMBAT_CARDS', COMBAT_STEP6_FIRST_PLACER],
      ['PLACE_COMBAT_CARDS', other],
    ] as const) {
      act(() => button('Confirm')!.click())
      expect(useCombatStore.getState()).toMatchObject({ step, awaiting })
    }
    act(() => button('Confirm')!.click())
    expect(useCombatStore.getState().step).toBe('RESOLVE_SKIRMISHES')
    expect(button('Confirm')).toBeNull()
  })
})

describe('a spectator sees who the battle waits for and no buttons', () => {
  it.each([
    ['ESTABLISH_SKIRMISHES', 'DEFENDER', 'Tassadar'], // the attacker arranges, whatever `awaiting` says
    ['ASSIGN_SUPPORT', 'ATTACKER', 'Tassadar'],
    ['ASSIGN_SUPPORT', 'DEFENDER', 'Arcturus'],
    ['PLACE_COMBAT_CARDS', 'ATTACKER', 'Tassadar'],
    ['PLACE_COMBAT_CARDS', 'DEFENDER', 'Arcturus'],
    ['RESOLVE_SKIRMISHES', 'DEFENDER', 'Tassadar'],
  ] as const)('%s, awaiting %s', (step, awaiting, name) => {
    show({ step, awaiting, viewer: 'p-spectator', resolvedRows: [] })
    expect(title()).toBe(`Waiting for ${name}`)
    expect(buttons()).toEqual([])
  })

  it('still sees how far the reveal is', () => {
    show({ step: 'RESOLVE_SKIRMISHES', viewer: 'p-spectator', resolvedRows: [0] })
    expect(sub()).toContain('1/2 done')
  })
})

describe('live play submits the server’s own commands', () => {
  afterEach(goMock)

  it('Confirm submits the offered command and leaves the local battle alone', async () => {
    const { submit } = goLive([CONFIRM_ARRANGEMENT])
    show({ step: 'ESTABLISH_SKIRMISHES', awaiting: null, viewer: 'p-attacker' })
    const before = useCombatStore.getState()
    await press('Confirm')
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(CONFIRM_ARRANGEMENT)
    expect(useCombatStore.getState()).toBe(before)
  })

  it('Confirm stays disabled until the step is complete', () => {
    goLive([CONFIRM_ARRANGEMENT])
    show({
      step: 'ESTABLISH_SKIRMISHES',
      viewer: 'p-attacker',
      skirmishes: [completeSkirmish(1), emptySkirmish()],
    })
    expect(button('Confirm')!.disabled).toBe(true)
  })

  it('Confirm works when every card was played from the deck', async () => {
    const { submit } = goLive([CONFIRM_CARD_PLACEMENT])
    const fromDeck = { ...emptyPlacement(), standardFromDeck: true }
    show({
      step: 'PLACE_COMBAT_CARDS',
      awaiting: 'DEFENDER',
      skirmishes: [
        { ...completeSkirmish(1), defenderCards: fromDeck },
        { ...completeSkirmish(2), defenderCards: fromDeck },
      ],
    })
    expect(title()).toBe('All cards placed')
    expect(button('Confirm')!.disabled).toBe(false)
    await press('Confirm')
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(CONFIRM_CARD_PLACEMENT)
  })

  it('the other player is told who they wait for', () => {
    goLive([])
    show({ step: 'ESTABLISH_SKIRMISHES', awaiting: null })
    expect(title()).toBe('Waiting for Tassadar')
    expect(sub()).toBe('Pairing units')
    expect(buttons()).toEqual([])
  })

  it('a spectator gets no Confirm', () => {
    goLive([CONFIRM_ARRANGEMENT])
    show({ step: 'ESTABLISH_SKIRMISHES', awaiting: null, viewer: 'p-spectator' })
    expect(buttons()).toEqual([])
  })
})

describe('before the fight: use an ability or go on', () => {
  afterEach(() => {
    goMock()
    useStartOfBattleAbilityStore.setState({ selectedKey: null, hidden: false })
  })

  const step2 = { step: 'START_OF_BATTLE_ABILITIES', awaiting: 'DEFENDER' } as const
  const keyFor = (legal: Command[], command: Command) =>
    startOfBattleOffersFromLegal(legal, {}).find((o) => o.command === command)!.key

  it('Skip passes for the awaited seat', async () => {
    const { submit } = goLive([PASS_CMD, USE_ABILITY_CMD])
    show(step2)
    expect(title()).toBe('Use an ability?')
    expect(buttons()).toEqual(['Skip'])
    await press('Skip')
    expect(submit.mock.calls.map((c) => c[0])).toEqual([PASS_CMD])
  })

  it('with nothing to use, it asks nothing', () => {
    goLive([PASS_CMD])
    show(step2)
    expect(title()).toBe('Setting up')
    expect(buttons()).toEqual([])
  })

  it('does not ask before it knows what there is to use', () => {
    goLive([])
    show(step2)
    expect(title()).toBe('Setting up')
    expect(buttons()).toEqual([])
  })

  it('asks when the only thing to use is a hero ability', () => {
    goLive([
      PASS_CMD,
      wireCmd({
        '@type': 'UseHeroStartOfBattleAbility',
        player: 'p-defender',
        order: anyOrder,
        hero: { owner: 'p-defender', type: 'terran_marine', index: 1 },
      }),
    ])
    show(step2)
    expect(title()).toBe('Use an ability?')
    expect(buttons()).toContain('Skip')
    expect(choices()).toHaveLength(1)
  })

  it('the other player and spectators only see who is awaited', () => {
    goLive([])
    show({ ...step2, awaiting: 'ATTACKER' })
    expect(title()).toBe('Waiting for Tassadar')
    expect(buttons()).toEqual([])

    act(() => useCombatStore.setState({ awaiting: 'DEFENDER', viewer: 'p-spectator' }))
    expect(title()).toBe('Waiting for Arcturus')
    expect(buttons()).toEqual([])
  })

  it('a selected ability asks to be used, and submits exactly that offer', async () => {
    const legal = [PASS_CMD, CONSUME_WORKER_CMD, CONSUME_UNIT_CMD]
    const { submit } = goLive(legal)
    useStartOfBattleAbilityStore.setState({ selectedKey: keyFor(legal, CONSUME_UNIT_CMD) })
    show(step2)
    expect(title()).toBe('Use ability?')
    expect(buttons()).toEqual(['Cancel', 'Use'])
    await press('Use')
    expect(submit.mock.calls.map((c) => c[0])).toEqual([CONSUME_UNIT_CMD])
  })

  it('Cancel drops the selection and submits nothing', async () => {
    const legal = [PASS_CMD, USE_ABILITY_CMD]
    const { submit } = goLive(legal)
    useStartOfBattleAbilityStore.setState({ selectedKey: keyFor(legal, USE_ABILITY_CMD) })
    show(step2)
    await press('Cancel')
    expect(submit).not.toHaveBeenCalled()
    expect(buttons()).toEqual(['Skip'])
  })

  it('an ability that is no longer offered can’t be used', () => {
    goLive([PASS_CMD, USE_ABILITY_CMD])
    useStartOfBattleAbilityStore.setState({ selectedKey: 'UseConsume|9|null' })
    show(step2)
    expect(buttons()).toEqual(['Skip'])
  })

  it('a spectator can’t use one', () => {
    const legal = [PASS_CMD, USE_ABILITY_CMD]
    goLive(legal)
    useStartOfBattleAbilityStore.setState({ selectedKey: keyFor(legal, USE_ABILITY_CMD) })
    show({ ...step2, viewer: 'p-spectator' })
    expect(buttons()).toEqual([])
  })
})

describe('questions from the server are answered here', () => {
  afterEach(goMock)

  it('ChooseSplashCasualty is a labelled choice', async () => {
    const { submit } = goLive([CHOOSE_SPLASH])
    show({ step: 'RESOLVE_SPLASH_DAMAGE', awaiting: 'DEFENDER' })
    expect(choices()).toHaveLength(1)
    expect(choices()[0]).toContain('Choose a splash casualty')
    await act(async () =>
      container.querySelector<HTMLButtonElement>('.combat-commands__option')!.click(),
    )
    expect(submit.mock.calls.map((c) => c[0])).toEqual([CHOOSE_SPLASH])
  })

  it('ChooseAdaptiveStrategyCard during the reveal', () => {
    goLive([CHOOSE_ADAPTIVE_STRATEGY_CARD])
    show({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER' })
    expect(choices()).toHaveLength(1)
    expect(choices()[0]).toContain('Choose an Adaptive Strategy card')
  })

  it('optional extras sit beside Confirm; drawing from the deck has its own place on the board', () => {
    goLive([PLACE_STANDARD_CARD, PLACE_FROM_DECK, USE_ADAPTIVE_STRATEGY])
    show({ step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' })
    expect(button('Confirm')).not.toBeNull()
    expect(choices()).toHaveLength(1)
    expect(choices()[0]).toContain('Use Adaptive Strategy')
  })

  it('a command this app does not know is still offered', () => {
    goLive([
      PLACE_STANDARD_CARD,
      wireCmd({ '@type': 'ChooseWhateverComesNext', player: 'p-defender', order: anyOrder }),
    ])
    show({ step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' })
    expect(choices()[0]).toContain('ChooseWhateverComesNext')
  })

  it.each([
    [
      'a retreat',
      wireCmd({
        '@type': 'Retreat',
        player: 'p-defender',
        order: anyOrder,
        units: [],
        route: null,
        destAreaIndex: 1,
      }),
      'RESOLVE_RETREATS',
    ],
    ['a cloak withdrawal', WITHDRAW_CLOAK, 'RESOLVE_SKIRMISHES'],
    ['a start-of-battle ability', USE_ABILITY_CMD, 'START_OF_BATTLE_ABILITIES'],
  ] as const)('%s has its own surface and is not repeated here', (_name, command, step) => {
    goLive([command])
    show({ step, awaiting: 'DEFENDER' })
    expect(choices()).toEqual([])
  })
})

describe('a unit to lose at the start of the battle (Leg Enhancements)', () => {
  afterEach(goMock)

  const owed = {
    step: 'START_OF_BATTLE_ABILITIES',
    awaiting: 'ATTACKER',
    pending: { '@kind': 'StartOfBattleForcedDestroy', abilityOwner: 'ATTACKER' },
  } as const
  const lose = (index: number) =>
    wireCmd({
      '@type': 'ChooseStartOfBattleForcedDestroyTarget',
      player: 'p-defender',
      order: anyOrder,
      target: { owner: 'p-defender', type: 'terran_marine', index },
    })

  it('the player who used the ability waits for the other one', () => {
    goLive([])
    show({ ...owed, viewer: 'p-attacker' })
    expect(title()).toBe('Waiting for Arcturus')
    expect(container.textContent).toContain('Choosing a unit to lose')
  })

  it('the player who loses a unit picks it', async () => {
    const { submit } = goLive([lose(0), lose(1)])
    show(owed)
    expect(choices()).toHaveLength(1)
    expect(container.textContent).not.toContain('Use an ability?')
    await act(async () =>
      container.querySelectorAll<HTMLButtonElement>('.combat-commands__option')[1]!.click(),
    )
    expect(submit.mock.calls.map((c) => c[0])).toEqual([lose(1)])
  })
})

describe('units over the area limit after a Retreat card (bug-reports 7)', () => {
  afterEach(goMock)

  const owed = {
    step: 'RESOLVE_RETREATS',
    awaiting: null,
    pending: { '@kind': 'ExcessUnitLoss', side: 'DEFENDER', requiredCount: 1 },
  } as const
  const lose = (type: string) =>
    wireCmd({
      '@type': 'DestroyExcessUnits',
      player: 'p-defender',
      order: anyOrder,
      units: [{ owner: 'p-defender', type, index: 0 }],
    })

  it('the player picks which unit is lost', async () => {
    const { submit } = goLive([lose('terran_battlecruiser'), lose('terran_marine')])
    show(owed)
    expect(choices()).toHaveLength(1)
    expect(container.textContent).toContain('Too many units: choose your losses')
    expect(button('Retreat')).toBeNull()
    await act(async () =>
      container.querySelectorAll<HTMLButtonElement>('.combat-commands__option')[1]!.click(),
    )
    expect(submit.mock.calls.map((c) => c[0])).toEqual([lose('terran_marine')])
  })

  it('asks once per different loss, and offers the hero last', () => {
    const unit = (type: string, index: number) => ({ owner: 'p-defender', type, index })
    const loseBoth = (a: object, b: object) => ({
      ...lose(''),
      units: [a, b],
    })
    const hero = unit('terran_battlecruiser', 0)
    const goliath = unit('terran_goliath', 0)
    const marines = [unit('terran_marine', 1), unit('terran_marine', 3)] as const
    goLive([
      wireCmd(loseBoth(hero, goliath)),
      wireCmd(loseBoth(hero, marines[0])),
      wireCmd(loseBoth(hero, marines[1])),
      wireCmd(loseBoth(goliath, marines[0])),
      wireCmd(loseBoth(goliath, marines[1])),
      wireCmd(loseBoth(marines[0], marines[1])),
    ])
    useLiveStore.setState({
      wireView: {
        state: { flow: { stack: [] }, routes: [], units: [{ key: hero, value: { heroFrom: 1 } }] },
      } as never,
    })
    show(owed)
    const rows = [...container.querySelectorAll('.combat-commands__option')].map((b) =>
      b.textContent?.replaceAll('terran_', ''),
    )
    expect(rows).toHaveLength(4)
    expect(rows.map((r) => r?.includes('(hero)'))).toEqual([false, false, true, true])
  })

  it('the other player waits', () => {
    goLive([])
    show({ ...owed, viewer: 'p-attacker' })
    expect(title()).toContain('Waiting for')
    expect(container.textContent).toContain('Choosing a unit to lose')
  })
})

describe('an Infest Command Center offer', () => {
  afterEach(goMock)

  it('is answered with its own choices, not with a retreat', () => {
    goLive([
      wireCmd({
        '@type': 'DeclineInfestCommandCenterSwap',
        player: 'p-defender',
        order: anyOrder,
      }),
    ])
    show({
      step: 'RESOLVE_RETREATS',
      awaiting: null,
      pending: { '@kind': 'InstallationSwapOffer', holder: 'DEFENDER' },
    })
    expect(choices()).toHaveLength(1)
    expect(button('Retreat')).toBeNull()
  })
})

describe('a retreat owed (#179)', () => {
  afterEach(goMock)

  const owed = { '@kind': 'Retreat', side: 'DEFENDER', requiredCount: 2 } as const
  const offer = wireCmd({
    '@type': 'Retreat',
    player: 'p-defender',
    order: anyOrder,
    units: [
      { owner: 'p-defender', type: 'marine', index: 0 },
      { owner: 'p-defender', type: 'marine', index: 1 },
    ],
    route: null,
    destAreaIndex: 1,
  })

  it('waits for a click on Retreat, which opens the map', () => {
    goLive([offer])
    const frame = { '@kind': 'BattleFrame', planet: 'tarsonis', areaIndex: 0 }
    const view = { player: 'p-defender', state: { flow: { stack: [frame] }, routes: [] } }
    useLiveStore.getState().setProjection(view as never, {} as never)
    show({ step: 'RESOLVE_RETREATS', awaiting: null, pending: owed })
    expect(useCombatStore.getState().open).toBe(true)
    expect(container.textContent).toContain('Retreat 2 units')
    act(() => button('Retreat')!.click())
    expect(useCombatStore.getState().open).toBe(false)
  })

  it('offers no button to the other player', () => {
    goLive([])
    show({ step: 'RESOLVE_RETREATS', awaiting: null, pending: { ...owed, side: 'ATTACKER' } })
    expect(button('Retreat')).toBeNull()
  })
})

describe('with something picked up, the bar says where it can go', () => {
  afterEach(() => {
    goMock()
    useCombatDragStore.getState().clearPick()
  })

  it('a card that fits a skirmish', () => {
    goLive([PLACE_STANDARD_CARD])
    show({ step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' })
    act(() => useCombatDragStore.getState().pick(handCard(300)))
    expect(title()).toBe('Pick a skirmish')
    act(() => button('Cancel')!.click())
    expect(useCombatDragStore.getState().picked).toBeNull()
    expect(title()).not.toBe('Pick a skirmish')
  })

  it('a card that fits nowhere says why', () => {
    goLive([PLACE_STANDARD_CARD])
    show({ step: 'PLACE_COMBAT_CARDS', awaiting: 'DEFENDER' })
    act(() => useCombatDragStore.getState().pick(handCard(301)))
    expect(title()).toBe('Not playable yet')
  })
})

describe('the finished battle', () => {
  afterEach(() => {
    goMock()
    useConsoleStore.setState({ eventTail: [] })
  })

  it.each(['p-defender', 'p-spectator'])('%s gets one button, back to the map', (viewer) => {
    show({ step: 'RESOLVE_SKIRMISHES', viewer }, <CombatCommands concluded />)
    expect(title()).toBe('Battle over')
    expect(buttons()).toEqual(['Back to map'])
    act(() => button('Back to map')!.click())
    expect(useCombatStore.getState().open).toBe(false)
  })

  it.each([
    ['ATTACKER_WINS', 'p-defender', 'Tassadar took the area.'],
    ['ATTACKER_WINS_BY_DEFENDER_ASSIST', 'p-attacker', 'You took the area.'],
    ['DEFENDER_WINS_BY_SURVIVAL', 'p-attacker', 'Arcturus held the area.'],
    ['BOTH_SURVIVE', 'p-defender', 'You held the area.'],
    ['BOTH_SURVIVE', 'p-spectator', 'Arcturus held the area.'],
    ['MUTUAL_DESTRUCTION', 'p-defender', 'Nobody survived.'],
  ])('%s, seen by %s: %s', (outcome, viewer, said) => {
    goLive([])
    const eventTail = [
      { '@kind': 'OrderTokenPlacedInBattle' },
      { '@kind': 'BattleOutcomeDetermined', outcome },
    ].map((event, i) => ({ seq: i + 1, event })) as never
    useConsoleStore.setState({ eventTail })
    show({ step: 'RESOLVE_SKIRMISHES', viewer }, <CombatCommands concluded />)
    expect(container.querySelector('.combat-commands__sub')?.textContent).toBe(said)
  })

  it('names the winner when the game ended with it', () => {
    useGameStore.setState((s) => ({
      phase: 'GAME_OVER',
      players: s.players.map((p) => (p.id === 'p-attacker' ? { ...p, out: 'forfeited' } : p)),
    }))
    const over = {
      '@kind': 'GameOverFrame',
      winners: ['p-defender'],
      resolution: { '@kind': 'Elimination', survivor: 'p-defender' },
    }
    const view = { state: { flow: { stack: [over] } } }
    useLiveStore.getState().setProjection(view as never, {} as never)
    show({ step: 'PLACE_COMBAT_CARDS' }, <CombatCommands concluded />)
    expect(title()).toBe('Game over')
    expect(container.querySelector('.combat-commands__sub')?.textContent).toBe(
      'Winner: Arcturus. Tassadar gave up',
    )
    expect(buttons()).toEqual(['Back to map'])
  })

  it('is not claimed while the battle runs', () => {
    show({ step: 'RESOLVE_SKIRMISHES' })
    expect(button('Back to map')).toBeNull()
  })
})

describe('where the bar sits', () => {
  it('is part of the hand area, so it never covers the skirmishes', () => {
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES' }))
    mount(<CombatChrome panLimit={0} concluded={false} />)
    expect(container.querySelector('.combat-commands')!.parentElement!.className).toBe(
      'hud-combat__hands',
    )
  })
})

describe('import boundary', () => {
  it('reaches the game only through the live layer', () => {
    const source = readFileSync(resolve(__dirname, 'CombatCommands.tsx'), 'utf8')
    expect(source).not.toMatch(/from\s+['"]sc-console\/core['"]/)
    expect(source).not.toMatch(/from\s+['"][^'"]*\/live\/hud\/[A-Z][^'"]*['"]/)
  })
})
