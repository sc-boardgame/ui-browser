// @vitest-environment jsdom
/**
 * <CombatStartOfBattleAbilities> — the combat viewport's step-2 card surface
 * (`docs/agents/tasks/start-of-battle-abilities/PLAN.md` §3, item 4).
 *
 * The CLASSIFICATION is pinned as pure logic in `live/startOfBattleAbilities.test.ts` (which UI
 * `CardId` each command names, how tiles are keyed, when duplicates collapse, when a caption
 * appears). This file only proves the component wires that logic — and
 * `startOfBattleAbilityStore` — to the DOM correctly, plus the four self-gates and the two
 * lifetimes it owns.
 *
 * Uses `react-dom/client` + React's own `act` directly (no testing-library — not a repo
 * dependency), mirroring `CombatCommands.test.tsx`/`EventCardTray.test.tsx`.
 */
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, SubmitResult } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { useStartOfBattleAbilityStore } from '../../live/hud/startOfBattleAbilityStore'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { CombatStartOfBattleAbilities } from './CombatStartOfBattleAbilities'
import type { CombatSkirmish, CombatState, CombatCardPlacement } from './combatTypes'

const ORDER = { owner: 'p-attacker', type: 'MOBILIZE' as const, special: false, index: 0 }
const wireCmd = (o: Record<string, unknown>): Command => o as unknown as Command

const TECH_CARD = 7
const OTHER_TECH_CARD = 9
const EVENT_CARD = 12

const USE_ABILITY = wireCmd({
  '@type': 'UseStartOfBattleAbility',
  player: 'p-defender',
  order: ORDER,
  ability: TECH_CARD,
  payment: [],
})
const USE_EVENT_ABILITY = wireCmd({
  '@type': 'UseEventCardStartOfBattleAbility',
  player: 'p-defender',
  order: ORDER,
  card: EVENT_CARD,
})
const CONSUME_WORKER = wireCmd({
  '@type': 'UseConsume',
  player: 'p-defender',
  order: ORDER,
  ability: OTHER_TECH_CARD,
  unitToDestroy: null,
})
const CONSUME_UNIT = wireCmd({
  '@type': 'UseConsume',
  player: 'p-defender',
  order: ORDER,
  ability: OTHER_TECH_CARD,
  unitToDestroy: { owner: 'p-defender', type: 'zerg_drone', index: 4 },
})
const PASS = wireCmd({ '@type': 'PassStartOfBattleAbilities', player: 'p-defender', order: ORDER })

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

/** Viewer is the DEFENDER, matching this directory's other fixtures. */
function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    planetId: 'tarsonis',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: 'p-defender',
    viewer: 'p-defender',
    step: 'START_OF_BATTLE_ABILITIES',
    awaiting: 'DEFENDER',
    units: {},
    staging: { viewer: [], opponent: [] },
    hands: { viewer: [], opponentCount: 0 },
    modules: { viewer: [], opponent: [] },
    skirmishes: [emptySkirmish()],
    resolvedRows: [],
    ...overrides,
  }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(element: ReactElement): void {
  act(() => {
    root = createRoot(container)
    root.render(element)
  })
}

function recordingSession() {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => ({
    ok: true,
    events: [],
  }) as SubmitResult)
  return { session: { submit } as never, submit }
}

/** Live mode on, with `legal` seeded — the two inputs this surface reads. */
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
  setLiveSession(null)
}

function tiles(): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.hud-combat-sob__tile')]
}

function toggle(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-sob__toggle')
}

function selectedTiles(): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.hud-combat-sob__tile--selected')]
}

function details(): string[] {
  return [...container.querySelectorAll('.hud-combat-sob__detail')].map((n) => n.textContent ?? '')
}

/** The `<Card>` preview's own id attribute is not exposed, so the card a tile renders is read from
 *  the catalog-driven placeholder face's text — which is why the fixture catalog gives every id a
 *  distinct name. */
function tileCardNames(): string[] {
  return tiles().map((t) => t.textContent ?? '')
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useStartOfBattleAbilityStore.setState({ selectedKey: null, hidden: false })
  useGameStore.setState((s) => ({
    ...s,
    catalog: {
      ...s.catalog,
      cards: {
        ...s.catalog.cards,
        [TECH_CARD]: { id: TECH_CARD, name: 'Observers' },
        [OTHER_TECH_CARD]: { id: OTHER_TECH_CARD, name: 'Consume' },
        [uiEventCardId(EVENT_CARD)]: {
          id: uiEventCardId(EVENT_CARD),
          name: 'Advanced Reconnaissance',
        },
      },
    } as typeof s.catalog,
  }))
})

afterEach(() => {
  if (root) {
    act(() => root?.unmount())
    root = null
  }
  container.remove()
  goMock()
  useStartOfBattleAbilityStore.setState({ selectedKey: null, hidden: false })
})

describe('the four self-gates — nothing in the DOM unless the server is offering something', () => {
  it('renders nothing in mock mode', () => {
    goMock()
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing when `legal` offers no ability — Pass alone is not a tile', () => {
    goLive([PASS])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing off step 2 — the server offers no ability command there', () => {
    // Not a step check in the component: `legal` simply holds none, which is the honest reason.
    goLive([wireCmd({ '@type': 'ConfirmArrangement', player: 'p-defender', order: ORDER })])
    useCombatStore.setState(battle({ step: 'ESTABLISH_SKIRMISHES' }))
    mount(<CombatStartOfBattleAbilities />)
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing for a spectator, even with abilities in `legal`', () => {
    goLive([USE_ABILITY, PASS])
    useCombatStore.setState(battle({ viewer: 'p-spectator' }))
    mount(<CombatStartOfBattleAbilities />)
    expect(container.innerHTML).toBe('')
  })
})

describe('the tiles', () => {
  it('renders one tile per offer, with the right card faces', () => {
    goLive([PASS, USE_ABILITY, USE_EVENT_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(tiles()).toHaveLength(2)
    expect(tileCardNames()[0]).toContain('Observers')
    expect(tileCardNames()[1]).toContain('Advanced Reconnaissance')
  })

  it('renders one tile PER COMMAND — the same card twice when it offers two options', () => {
    goLive([CONSUME_WORKER, CONSUME_UNIT])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(tiles()).toHaveLength(2)
    // Both show the same card face, and each carries its own caption to tell them apart.
    expect(tileCardNames().every((t) => t.includes('Consume'))).toBe(true)
    expect(details()).toEqual([
      'use Consume, destroying a worker',
      'use Consume, destroying zerg_drone #4',
    ])
  })

  it('shows no caption when a card contributes only one tile', () => {
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(details()).toEqual([])
  })
})

describe('selection', () => {
  it('clicking a tile selects it, and writes the offer key to the shared store', () => {
    goLive([USE_ABILITY, USE_EVENT_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)

    expect(selectedTiles()).toHaveLength(0)
    act(() => tiles()[1]!.click())
    expect(selectedTiles()).toHaveLength(1)
    // The store is what `CombatCommands` reads, so the DOM state and the button area's state are
    // the same fact rather than two.
    expect(useStartOfBattleAbilityStore.getState().selectedKey).toBe(
      tiles()[1]!.dataset.offerKey,
    )
  })

  it('clicking the SAME tile again deselects it', () => {
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[0]!.click())
    expect(useStartOfBattleAbilityStore.getState().selectedKey).not.toBeNull()
    act(() => tiles()[0]!.click())
    expect(useStartOfBattleAbilityStore.getState().selectedKey).toBeNull()
    expect(selectedTiles()).toHaveLength(0)
  })

  it('clicking a different tile moves the selection rather than adding one', () => {
    goLive([CONSUME_WORKER, CONSUME_UNIT])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[0]!.click())
    act(() => tiles()[1]!.click())
    expect(selectedTiles()).toHaveLength(1)
    expect(useStartOfBattleAbilityStore.getState().selectedKey).toBe(tiles()[1]!.dataset.offerKey)
  })

  it('clicking a tile NEVER submits — selection and submission are separate', () => {
    // Three of the four commands are irreversible battle decisions (a destroyed worker, a cancelled
    // battle); a stray tap must not commit one. Confirm, in the button area, is the submit.
    const { submit } = goLive([CONSUME_WORKER, CONSUME_UNIT])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[0]!.click())
    expect(submit).not.toHaveBeenCalled()
  })

  it('a keyboard Enter on a tile selects it too', () => {
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => {
      tiles()[0]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })
    expect(useStartOfBattleAbilityStore.getState().selectedKey).not.toBeNull()
  })
})

describe('the hide toggle', () => {
  it('hides the tiles and keeps the toggle reachable', () => {
    goLive([USE_ABILITY, USE_EVENT_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    expect(tiles()).toHaveLength(2)

    act(() => toggle()!.click())
    expect(tiles()).toHaveLength(0)
    // The toggle must survive the hide — it is the only way back. (`EventCardTray.css`'s own defect
    // note: as a flex sibling of the row it would have moved when the row vanished.)
    expect(toggle()).not.toBeNull()
    expect(toggle()!.getAttribute('aria-expanded')).toBe('false')

    act(() => toggle()!.click())
    expect(tiles()).toHaveLength(2)
    expect(toggle()!.getAttribute('aria-expanded')).toBe('true')
  })

  it('a hide self-heals on the next fresh offer set — it never leaks into the other side’s turn', () => {
    // Step 2 awaits the ATTACKER, then the DEFENDER (`BattleDecider.java:394-405`), so one battle
    // has two separate offer sets. A hide taken in the first must not silently swallow the second.
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => toggle()!.click())
    expect(tiles()).toHaveLength(0)

    // The offer is withdrawn (this seat's turn ended) …
    act(() => useLiveStore.getState().setLegal([], 2, 'p-defender'))
    expect(container.innerHTML).toBe('')
    // … and a fresh one arrives.
    act(() => useLiveStore.getState().setLegal([USE_EVENT_ABILITY], 3, 'p-defender'))
    expect(useStartOfBattleAbilityStore.getState().hidden).toBe(false)
    expect(tiles()).toHaveLength(1)
  })

  it('a deliberate hide survives a reseed that keeps the SAME offers', () => {
    // The self-heal is edge-triggered on empty→non-empty, so an ordinary re-poll of the same offers
    // must not undo a hide the player just asked for.
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => toggle()!.click())
    act(() => useLiveStore.getState().setLegal([USE_ABILITY], 2, 'p-defender'))
    expect(useStartOfBattleAbilityStore.getState().hidden).toBe(true)
    expect(tiles()).toHaveLength(0)
  })
})

describe('a selection that is no longer on offer is dropped', () => {
  it('drops the selection when the reseed withdraws that exact offer', () => {
    goLive([CONSUME_WORKER, CONSUME_UNIT])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[1]!.click())
    expect(useStartOfBattleAbilityStore.getState().selectedKey).not.toBeNull()

    // The unit named by the selected offer is gone; the worker option remains.
    act(() => useLiveStore.getState().setLegal([CONSUME_WORKER], 2, 'p-defender'))
    expect(useStartOfBattleAbilityStore.getState().selectedKey).toBeNull()
    expect(tiles()).toHaveLength(1)
    expect(selectedTiles()).toHaveLength(0)
  })

  it('keeps the selection when the reseed re-offers the same thing', () => {
    // The key is structural, not identity-based — a reseed hands over freshly-parsed objects.
    goLive([USE_ABILITY])
    useCombatStore.setState(battle())
    mount(<CombatStartOfBattleAbilities />)
    act(() => tiles()[0]!.click())
    const key = useStartOfBattleAbilityStore.getState().selectedKey

    const reparsed = wireCmd({
      '@type': 'UseStartOfBattleAbility',
      player: 'p-defender',
      order: ORDER,
      ability: TECH_CARD,
      payment: [],
    })
    act(() => useLiveStore.getState().setLegal([reparsed], 2, 'p-defender'))
    expect(useStartOfBattleAbilityStore.getState().selectedKey).toBe(key)
    expect(selectedTiles()).toHaveLength(1)
  })
})

describe('placement — it floats, and it takes no band flow space (H7)', () => {
  it('is absolutely positioned and click-through except for the row and the toggle', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const css = readFileSync(resolve(__dirname, 'CombatStartOfBattleAbilities.css'), 'utf8')
    // Same three properties `.hud-combat__commands` relies on: absolute (no flex flow space),
    // click-through frame, per-piece opt-in.
    expect(css).toMatch(/\.hud-combat-sob\s*\{[^}]*position:\s*absolute/)
    expect(css).toMatch(/\.hud-combat-sob\s*\{[^}]*pointer-events:\s*none/)
    expect(css).toMatch(/\.hud-combat-sob__row\s*\{[^}]*pointer-events:\s*auto/)
  })
})
