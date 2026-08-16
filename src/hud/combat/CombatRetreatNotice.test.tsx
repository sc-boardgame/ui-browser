// @vitest-environment jsdom
/**
 * CombatRetreatNotice.test.tsx — replaces `CombatRetreatPrompt.test.tsx`, which tested a surface
 * that no longer exists.
 *
 * The maintainer: *"When retreating units there still is the option IN the combat ui to select where
 * to retreat to — remove that! Retreating should only be happening via the map (drag and drop)."*
 * The old file's whole subject was that option — R.1's `[Choose where to retreat]` chooser, then
 * R.2's map-pick rewiring of the same button, and the pick bar's Cancel/Escape. All deleted.
 *
 * What this file pins instead:
 *
 *  - **The removal itself, as a property of the rendered DOM** — the notice contains nothing
 *    focusable, nothing clickable, and no destination. A test asserting "the button is gone" would
 *    pass forever once the class name changed; asserting *"there is no interactive element at all"*
 *    is what actually holds the requirement.
 *  - **The gate is `legal`, never `canAct` and never `pending.side`.** `legalRetreats`
 *    (`LegalCommandGenerator.java:1547-1551`) returns `List.of()` outright to any player who is not
 *    the side `frame.pendingRetreat()` names, so the PRESENCE of a `Retreat` in this seat's `legal`
 *    is the server's own answer to "do I owe one". Two tests seed `pending` naming the *other* side
 *    and still expect the notice, which is what fails if someone "corrects" the gate into a
 *    side comparison.
 *  - **`pending` is read for the COUNT and nothing else** — the sentence drops the number rather
 *    than guessing one when `pending` is absent, and the notice renders either way.
 *  - **Mock mode and spectators get nothing.**
 *
 * The viewport-level consequences of the same predicate — that the viewport hides while a retreat is
 * owed, that `combatStore.open` stays `true` throughout (the terminal latch), and that the notice is
 * mounted outside the hidden subtree — belong to `CombatViewport.test.tsx` and are asserted there.
 */
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command } from 'sc-console/core'
import type { PlayerSummary } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { CombatRetreatNotice } from './CombatRetreatNotice'
import { combatRetreatOwed } from './combatRetreatOwed'
import type { CombatState } from './combatTypes'

const wireCmd = (o: Record<string, unknown>): Command => o as unknown as Command
const anyOrder = { owner: 'p-defender', type: 'MOBILIZE', special: false, index: 0 }

/** A `Retreat` as the server offers it — the only thing the gate ever reads. */
const retreat = (destAreaIndex: number, player = 'p-defender'): Command =>
  wireCmd({
    '@type': 'Retreat',
    player,
    order: anyOrder,
    units: [{ owner: player, type: 'terran_marine', index: 0 }],
    route: null,
    destAreaIndex,
  })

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

function battle(overrides: Partial<CombatState> = {}): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    planetId: 'tarsonis',
    areaIndex: 0,
    attacker: 'p-attacker',
    defender: 'p-defender',
    viewer: 'p-defender',
    step: 'RESOLVE_RETREATS',
    units: {},
    staging: { viewer: [], opponent: [] },
    hands: { viewer: [], opponentCount: 0 },
    modules: { viewer: [], opponent: [] },
    skirmishes: [],
    resolvedRows: [],
    // ⚠ Explicit, not inherited. `useCombatStore.setState` MERGES, so a `pending` left behind by a
    // previous test would survive into the next one and silently give it a `requiredCount` it never
    // set — which is exactly how the "drops the number when `pending` is absent" test below first
    // failed, reading the *previous* test's count. Stating it here makes every fixture total.
    pending: null,
    ...overrides,
  } as CombatState
}

let container: HTMLDivElement
let root: Root | null = null

function mount(element: ReactElement): void {
  act(() => {
    root = createRoot(container)
    root.render(element)
  })
}

function goLive(legal: Command[]): void {
  useConsoleStore.setState({ activeSeat: 'p-defender', mapLive: true, notices: [] })
  useLiveStore.getState().setLegal(legal, 1, 'p-defender')
  setLiveSession({ submit: async () => ({ ok: true, events: [] }) } as never)
}

function goMock(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true, notices: [] })
  useLiveStore.getState().clear()
  setLiveSession(null)
}

const notice = (): HTMLElement | null => container.querySelector('.hud-combat__retreat-notice')

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useGameStore.setState((s) => ({
    ...s,
    players: [player('p-attacker', 'Tassadar'), player('p-defender', 'Arcturus')],
  }))
  goMock()
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  goMock()
})

describe('⭐ the combat UI offers NO way to choose a retreat destination', () => {
  it('renders no button, link, input or anything else focusable — only a status line', () => {
    goLive([retreat(1), retreat(3)])
    useCombatStore.setState(battle())
    mount(<CombatRetreatNotice />)

    const el = notice()
    expect(el).not.toBeNull()
    expect(el!.getAttribute('role')).toBe('status')
    // The requirement, held structurally rather than by class name: nothing here can be actuated.
    expect(el!.querySelectorAll('button, a, input, select, textarea, [role="button"]')).toHaveLength(0)
    expect(el!.querySelectorAll('[tabindex]')).toHaveLength(0)
  })

  it('names no destination — two offers on different areas produce the same words as one', () => {
    goLive([retreat(1)])
    useCombatStore.setState(battle())
    mount(<CombatRetreatNotice />)
    const one = notice()!.textContent
    act(() => root?.unmount())
    root = null

    goLive([retreat(1), retreat(2), retreat(3)])
    mount(<CombatRetreatNotice />)
    expect(notice()!.textContent).toBe(one)
  })

  it('points the player at the board, which is where the surviving gesture lives', () => {
    goLive([retreat(1)])
    useCombatStore.setState(battle())
    mount(<CombatRetreatNotice />)
    expect(notice()!.textContent?.toLowerCase()).toContain('drag')
  })
})

describe('the gate is `legal` — never `canAct`, never `pending.side`', () => {
  it('renders whenever this seat`s `legal` carries a Retreat', () => {
    goLive([retreat(2)])
    useCombatStore.setState(battle())
    mount(<CombatRetreatNotice />)
    expect(notice()).not.toBeNull()
  })

  it('⭐ renders even when `pending` names the OTHER side — the gate never reads it', () => {
    // `legalRetreats` already refuses every player who is not the pending side, so a `Retreat` in
    // THIS seat's `legal` is proof enough. A defensive side comparison here would hide the notice
    // from the very seat the server is asking, which is the bug this test exists to catch.
    goLive([retreat(2)])
    useCombatStore.setState(
      battle({ pending: { '@kind': 'Retreat', side: 'ATTACKER', requiredCount: 2 } as never }),
    )
    mount(<CombatRetreatNotice />)
    expect(notice()).not.toBeNull()
  })

  it('renders nothing when `legal` carries no Retreat, whatever else is on offer', () => {
    goLive([wireCmd({ '@type': 'ResolveSkirmish', player: 'p-defender', order: anyOrder, skirmishIndex: 0 })])
    useCombatStore.setState(battle())
    mount(<CombatRetreatNotice />)
    expect(notice()).toBeNull()
  })

  it('renders nothing in mock mode — the client-local viewport has no server offers at all', () => {
    goMock()
    useCombatStore.setState(battle())
    mount(<CombatRetreatNotice />)
    expect(notice()).toBeNull()
  })

  it('renders nothing for a spectator — they may watch, never act', () => {
    goLive([retreat(2)])
    useCombatStore.setState(battle({ viewer: 'p-spectator' }))
    mount(<CombatRetreatNotice />)
    expect(notice()).toBeNull()
  })
})

describe('`pending` is read for the COUNT and nothing else', () => {
  it('states the required count when the server sent one', () => {
    goLive([retreat(2)])
    useCombatStore.setState(
      battle({ pending: { '@kind': 'Retreat', side: 'DEFENDER', requiredCount: 3 } as never }),
    )
    mount(<CombatRetreatNotice />)
    expect(notice()!.textContent).toContain('3 units')
  })

  it('singularises one unit rather than printing "1 units"', () => {
    goLive([retreat(2)])
    useCombatStore.setState(
      battle({ pending: { '@kind': 'Retreat', side: 'DEFENDER', requiredCount: 1 } as never }),
    )
    mount(<CombatRetreatNotice />)
    expect(notice()!.textContent).toContain('1 unit ')
  })

  it('⭐ drops the number rather than guessing one when `pending` is absent — and still renders', () => {
    // The count is a rules quantity; doc 01 §E.1 forbids re-deriving it client-side.
    goLive([retreat(2)])
    useCombatStore.setState(battle())
    mount(<CombatRetreatNotice />)
    const text = notice()!.textContent ?? ''
    expect(text).toContain('You must retreat units')
    expect(text).not.toMatch(/retreat \d/)
  })
})

describe('combatRetreatOwed — the shared predicate the viewport hides on', () => {
  it('is the same answer the notice renders on, so the two can never disagree', () => {
    goLive([retreat(2)])
    useCombatStore.setState(battle())
    expect(combatRetreatOwed(true, false)).toBe(true)
    mount(<CombatRetreatNotice />)
    expect(notice()).not.toBeNull()
  })

  it('is false in mock mode and false for a spectator, regardless of `legal`', () => {
    goLive([retreat(2)])
    expect(combatRetreatOwed(false, false)).toBe(false)
    expect(combatRetreatOwed(true, true)).toBe(false)
  })

  it('is false with nothing on offer — which is what un-hides the viewport again', () => {
    goLive([])
    expect(combatRetreatOwed(true, false)).toBe(false)
  })
})
