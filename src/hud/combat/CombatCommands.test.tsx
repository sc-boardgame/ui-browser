// @vitest-environment jsdom
/**
 * CombatCommands.test.tsx — milestone J.1 (doc 10 §2.9, item 9).
 *
 * What this file proves, each pinned to an acceptance line from doc 10's J.1 row:
 *  - A confirm affordance appears for turns 1-5 with phase-appropriate labelling, and NOT during
 *    turn 6 — an `it.each` over all six acting turns of doc 09 §1.3's table, not one representative
 *    case, including the two turns (1 and 6) where `EXAMPLE_BATTLE`-style fixtures ship a
 *    DELIBERATELY STALE `awaiting` (doc 09 §1.2) — a naive `awaiting`-read would name the DEFENDER
 *    on both; this proves the bar always names the ATTACKER there instead.
 *  - Confirm is disabled with F.1's stated reason for each of the three incomplete predicates, and
 *    enabled the instant each is satisfied.
 *  - **The D4 line**: clicking Confirm while disabled never calls `confirmPhase()` (the store's own
 *    state is referentially unchanged — nothing was `set`), but calling `confirmPhase()` directly,
 *    bypassing the button, always succeeds even on the SAME incomplete phase — the gate is in this
 *    component, never in the store.
 *  - Clicking Confirm through all five confirmable turns, driven through the real component and the
 *    real store, lands on `RESOLVE_SKIRMISHES`.
 *  - The bar takes zero flex height: `.hud-combat__commands` is `position: absolute` (own CSS,
 *    text-checked), band 3's frozen `flex: 1 1 auto` rule is untouched (H7, cross-checked against
 *    `CombatViewport.css`, a file this milestone does not own or edit), and the bar's rendered DOM
 *    node is a direct sibling of the band containers, never nested inside one.
 *  - H4: this file's own source imports neither `sc-console/core` nor anything under `src/live/**`.
 */
import { act } from 'react'
import type { ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CardId, PlayerSummary } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { CombatCommands } from './CombatCommands'
import { CombatChrome } from './CombatChrome'
import { COMBAT_STEP6_FIRST_PLACER } from './combatTypes'
import type { CombatBattleSide, CombatBattleStep, CombatCardPlacement, CombatSkirmish, CombatState } from './combatTypes'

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

/** A fully-paired, fully-carded, nothing-in-staging two-row battle — complete for EVERY phase's
 *  predicate simultaneously, so a walk through all five Confirm presses never trips over a disabled
 *  button. `confirmPhase()` never re-checks completeness (D4) and never touches `skirmishes`/
 *  `staging`, so this stays complete across every transition without re-seeding. */
function completeSkirmish(n: number): CombatSkirmish {
  return {
    attackerUnit: `a${n}`,
    defenderUnit: `d${n}`,
    supportingUnits: [],
    attackerCards: { ...emptyPlacement(), standard: (100 + n) as CardId },
    defenderCards: { ...emptyPlacement(), standard: (200 + n) as CardId },
  }
}

/** Viewer is the DEFENDER, matching `EXAMPLE_BATTLE`'s own deliberate choice (doc 06 §3 / D3) — the
 *  attacker sits on the LEFT (`opponent`), which is what makes turn 1 exercise the previously-weak
 *  branch. */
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

function statusText(): string | null {
  return container.querySelector('.hud-combat-commands__status')?.textContent ?? null
}

function confirmButton(): HTMLButtonElement | null {
  return container.querySelector('.hud-combat-commands__confirm')
}

function resolveCountText(): string | null {
  return container.querySelector('.hud-combat-commands__resolve-count')?.textContent ?? null
}

function reasonText(): string | null {
  return container.querySelector('.hud-combat-commands__reason')?.textContent ?? null
}

// -----------------------------------------------------------------------------------------------
// doc 09 §1.3's six acting turns, verbatim — including the two deliberately-stale-`awaiting` rows
// -----------------------------------------------------------------------------------------------

interface TurnCase {
  turn: number
  step: CombatBattleStep
  awaiting: CombatBattleSide | null
  expectedBattleSide: CombatBattleSide
  expectedPlayerName: string
  task: string
  hasConfirm: boolean
  confirmLabel?: string
}

const TURNS: TurnCase[] = [
  {
    turn: 1,
    step: 'ESTABLISH_SKIRMISHES',
    awaiting: 'DEFENDER', // deliberately stale (doc 09 §1.2) — a naive read would say DEFENDER
    expectedBattleSide: 'ATTACKER',
    expectedPlayerName: 'Tassadar',
    task: 'pair front-line units',
    hasConfirm: true,
    confirmLabel: 'Confirm pairings',
  },
  {
    turn: 2,
    step: 'ASSIGN_SUPPORT',
    awaiting: 'ATTACKER',
    expectedBattleSide: 'ATTACKER',
    expectedPlayerName: 'Tassadar',
    task: 'assign supporting units',
    hasConfirm: true,
    confirmLabel: 'Confirm support',
  },
  {
    turn: 3,
    step: 'ASSIGN_SUPPORT',
    awaiting: 'DEFENDER',
    expectedBattleSide: 'DEFENDER',
    expectedPlayerName: 'Arcturus',
    task: 'assign supporting units',
    hasConfirm: true,
    confirmLabel: 'Confirm support',
  },
  {
    turn: 4,
    step: 'PLACE_COMBAT_CARDS',
    awaiting: 'ATTACKER',
    expectedBattleSide: 'ATTACKER',
    expectedPlayerName: 'Tassadar',
    task: 'place combat cards',
    hasConfirm: true,
    confirmLabel: 'Confirm cards',
  },
  {
    turn: 5,
    step: 'PLACE_COMBAT_CARDS',
    awaiting: 'DEFENDER',
    expectedBattleSide: 'DEFENDER',
    expectedPlayerName: 'Arcturus',
    task: 'place combat cards',
    hasConfirm: true,
    confirmLabel: 'Confirm cards',
  },
  {
    turn: 6,
    step: 'RESOLVE_SKIRMISHES',
    awaiting: 'DEFENDER', // deliberately stale (doc 09 §1.2) — a naive read would say DEFENDER
    expectedBattleSide: 'ATTACKER',
    expectedPlayerName: 'Tassadar',
    task: 'resolve skirmishes',
    hasConfirm: false,
  },
]

describe('the six acting turns (doc 09 §1.3) — actor, label, and confirm presence', () => {
  it.each(TURNS)(
    'turn $turn ($step, awaiting=$awaiting): names the $expectedBattleSide, shows "$task"',
    (tc) => {
      useCombatStore.setState(completeBattle({ step: tc.step, awaiting: tc.awaiting }))
      mount(<CombatCommands />)

      expect(statusText()).toBe(`${tc.expectedBattleSide === 'ATTACKER' ? 'Attacker' : 'Defender'} (${tc.expectedPlayerName}): ${tc.task}`)

      if (tc.hasConfirm) {
        const btn = confirmButton()
        expect(btn).not.toBeNull()
        expect(btn?.textContent).toBe(tc.confirmLabel)
        expect(container.querySelector('.hud-combat-commands__resolve-count')).toBeNull()
      } else {
        expect(confirmButton()).toBeNull()
        expect(resolveCountText()).not.toBeNull()
      }
    },
  )

  it('turn 6 shows "All skirmishes resolved" once every row is resolved', () => {
    useCombatStore.setState(
      completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', resolvedRows: [0, 1] }),
    )
    mount(<CombatCommands />)
    expect(resolveCountText()).toBe('All skirmishes resolved')
  })

  it('turn 6 shows a partial count while some rows remain', () => {
    useCombatStore.setState(
      completeBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', resolvedRows: [0] }),
    )
    mount(<CombatCommands />)
    expect(resolveCountText()).toBe('1 of 2 skirmishes resolved')
  })
})

// -----------------------------------------------------------------------------------------------
// Confirm disabled-with-a-reason, one describe per F.1 predicate (doc 10 J.1's three worked
// examples), each flipping at exactly the boundary.
// -----------------------------------------------------------------------------------------------

describe('Confirm is disabled with a reason when the phase is incomplete, per F.1 predicate', () => {
  it('ESTABLISH_SKIRMISHES: "N of M rows still unpaired"', () => {
    useCombatStore.setState(
      battle({
        step: 'ESTABLISH_SKIRMISHES',
        skirmishes: [completeSkirmish(1), { ...emptySkirmish(), attackerUnit: 'a2' }],
      }),
    )
    mount(<CombatCommands />)
    expect(confirmButton()?.disabled).toBe(true)
    expect(reasonText()).toBe('1 of 2 rows still unpaired')

    act(() => {
      useCombatStore.setState((s) => ({
        skirmishes: s.skirmishes.map((sk, i) => (i === 1 ? { ...sk, defenderUnit: 'd2' } : sk)),
      }))
    })
    expect(confirmButton()?.disabled).toBe(false)
    expect(container.querySelector('.hud-combat-commands__reason')).toBeNull()
  })

  it('ASSIGN_SUPPORT (attacker turn, left/opponent panel): "N units still in the staging area"', () => {
    useCombatStore.setState(
      completeBattle({
        step: 'ASSIGN_SUPPORT',
        awaiting: 'ATTACKER',
        staging: { viewer: [], opponent: ['u1'] },
      }),
    )
    mount(<CombatCommands />)
    expect(confirmButton()?.disabled).toBe(true)
    expect(reasonText()).toBe('1 unit still in the staging area')

    act(() => {
      useCombatStore.setState({ staging: { viewer: [], opponent: [] } })
    })
    expect(confirmButton()?.disabled).toBe(false)
    expect(container.querySelector('.hud-combat-commands__reason')).toBeNull()
  })

  it('ASSIGN_SUPPORT (defender turn, right/viewer panel): "N units still in the staging area", pluralised', () => {
    useCombatStore.setState(
      completeBattle({
        step: 'ASSIGN_SUPPORT',
        awaiting: 'DEFENDER',
        staging: { viewer: ['u2', 'u3'], opponent: [] },
      }),
    )
    mount(<CombatCommands />)
    expect(confirmButton()?.disabled).toBe(true)
    expect(reasonText()).toBe('2 units still in the staging area')
  })

  it('PLACE_COMBAT_CARDS: "N row(s) still need(s) a card"', () => {
    useCombatStore.setState(
      completeBattle({
        step: 'PLACE_COMBAT_CARDS',
        awaiting: 'ATTACKER',
        skirmishes: [
          completeSkirmish(1),
          { ...completeSkirmish(2), attackerCards: emptyPlacement() },
        ],
      }),
    )
    mount(<CombatCommands />)
    expect(confirmButton()?.disabled).toBe(true)
    expect(reasonText()).toBe('1 row still needs a card')

    act(() => {
      useCombatStore.setState((s) => ({
        skirmishes: s.skirmishes.map((sk, i) =>
          i === 1 ? { ...sk, attackerCards: { ...emptyPlacement(), standard: 102 as CardId } } : sk,
        ),
      }))
    })
    expect(confirmButton()?.disabled).toBe(false)
    expect(container.querySelector('.hud-combat-commands__reason')).toBeNull()
  })

  it('PLACE_COMBAT_CARDS (defender side, both rows missing): reason pluralises to "rows"/"need"', () => {
    useCombatStore.setState(
      completeBattle({
        step: 'PLACE_COMBAT_CARDS',
        awaiting: 'DEFENDER',
        skirmishes: [
          { ...completeSkirmish(1), defenderCards: emptyPlacement() },
          { ...completeSkirmish(2), defenderCards: emptyPlacement() },
        ],
      }),
    )
    mount(<CombatCommands />)
    expect(reasonText()).toBe('2 rows still need a card')
  })
})

// -----------------------------------------------------------------------------------------------
// The D4 line: disabled-in-the-UI vs. permitted-by-the-store.
// -----------------------------------------------------------------------------------------------

describe('D4: the gate is in the UI, not the store', () => {
  it('clicking Confirm while disabled never calls confirmPhase — the store is untouched', () => {
    useCombatStore.setState(
      battle({ step: 'ESTABLISH_SKIRMISHES', skirmishes: [emptySkirmish(), emptySkirmish()] }),
    )
    mount(<CombatCommands />)
    const btn = confirmButton()
    expect(btn?.disabled).toBe(true)

    const before = useCombatStore.getState()
    act(() => btn?.click())
    // No `set()` call happened at all — the whole store snapshot is referentially the SAME object,
    // the same `toBe` discipline this store's other actions are tested with.
    expect(useCombatStore.getState()).toBe(before)
    expect(useCombatStore.getState().step).toBe('ESTABLISH_SKIRMISHES')
  })

  it('confirmPhase() called directly on the SAME incomplete phase still succeeds — the store permits it', () => {
    useCombatStore.setState(
      battle({ step: 'ESTABLISH_SKIRMISHES', skirmishes: [emptySkirmish(), emptySkirmish()] }),
    )
    // Bypasses the component/button entirely.
    useCombatStore.getState().confirmPhase()
    expect(useCombatStore.getState().step).toBe('ASSIGN_SUPPORT')
    expect(useCombatStore.getState().awaiting).toBe('ATTACKER')
  })

  it('clicking Confirm while ENABLED does call confirmPhase and advances the store', () => {
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatCommands />)
    const btn = confirmButton()
    expect(btn?.disabled).toBe(false)
    act(() => btn?.click())
    expect(useCombatStore.getState().step).toBe('ASSIGN_SUPPORT')
  })
})

// -----------------------------------------------------------------------------------------------
// The full walk: five real Confirm clicks, through the real component and the real store, land on
// RESOLVE_SKIRMISHES — doc 09 §3.4's transition table, driven end to end.
// -----------------------------------------------------------------------------------------------

describe('driving all five confirmable turns through the real component', () => {
  it('lands the store in RESOLVE_SKIRMISHES', () => {
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatCommands />)

    function clickConfirm(): void {
      const btn = confirmButton()
      expect(btn).not.toBeNull()
      expect(btn?.disabled).toBe(false)
      act(() => btn?.click())
    }

    // Turn 1: ESTABLISH_SKIRMISHES -> ASSIGN_SUPPORT, awaiting ATTACKER.
    clickConfirm()
    expect(useCombatStore.getState().step).toBe('ASSIGN_SUPPORT')
    expect(useCombatStore.getState().awaiting).toBe('ATTACKER')

    // Turn 2: ASSIGN_SUPPORT (attacker) -> awaiting DEFENDER, step unchanged.
    clickConfirm()
    expect(useCombatStore.getState().step).toBe('ASSIGN_SUPPORT')
    expect(useCombatStore.getState().awaiting).toBe('DEFENDER')

    // Turn 3: ASSIGN_SUPPORT (defender) -> PLACE_COMBAT_CARDS, awaiting the first placer.
    clickConfirm()
    expect(useCombatStore.getState().step).toBe('PLACE_COMBAT_CARDS')
    expect(useCombatStore.getState().awaiting).toBe(COMBAT_STEP6_FIRST_PLACER)

    // Turn 4: PLACE_COMBAT_CARDS (first placer) -> awaiting the other side, step unchanged.
    const otherPlacer: CombatBattleSide = COMBAT_STEP6_FIRST_PLACER === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER'
    clickConfirm()
    expect(useCombatStore.getState().step).toBe('PLACE_COMBAT_CARDS')
    expect(useCombatStore.getState().awaiting).toBe(otherPlacer)

    // Turn 5: PLACE_COMBAT_CARDS (second placer) -> RESOLVE_SKIRMISHES.
    clickConfirm()
    expect(useCombatStore.getState().step).toBe('RESOLVE_SKIRMISHES')

    // No Confirm at turn 6 — a resolve count instead.
    expect(confirmButton()).toBeNull()
    expect(resolveCountText()).toBe('0 of 2 skirmishes resolved')
  })
})

// -----------------------------------------------------------------------------------------------
// Interaction gating: a spectator (viewer is neither attacker nor defender) gets no Confirm
// affordance at all — not a disabled button — while the status line and turn-6 resolved count
// (read-only information) render exactly as they do for a participant.
// -----------------------------------------------------------------------------------------------

describe('interaction gating: a spectator gets no Confirm affordance', () => {
  function spectatorBattle(overrides: Partial<CombatState> = {}): CombatState {
    return completeBattle({ viewer: 'p-spectator', ...overrides })
  }

  it.each(TURNS.filter((t) => t.hasConfirm))(
    'turn $turn ($step): no Confirm button for a spectator, though the status line still names the real actor',
    (tc) => {
      useCombatStore.setState(spectatorBattle({ step: tc.step, awaiting: tc.awaiting }))
      mount(<CombatCommands />)
      expect(confirmButton()).toBeNull()
      expect(reasonText()).toBeNull()
      // Still information, not an affordance: the status line is unchanged from the participant case.
      expect(statusText()).toBe(`${tc.expectedBattleSide === 'ATTACKER' ? 'Attacker' : 'Defender'} (${tc.expectedPlayerName}): ${tc.task}`)
    },
  )

  it('a spectator sees no Confirm even when the phase is complete (not merely disabled)', () => {
    useCombatStore.setState(spectatorBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatCommands />)
    expect(confirmButton()).toBeNull()
  })

  it('a spectator still sees the turn-6 resolved-row count — read-only information, not gated', () => {
    useCombatStore.setState(
      spectatorBattle({ step: 'RESOLVE_SKIRMISHES', awaiting: 'DEFENDER', resolvedRows: [0] }),
    )
    mount(<CombatCommands />)
    expect(resolveCountText()).toBe('1 of 2 skirmishes resolved')
    expect(confirmButton()).toBeNull()
  })

  it('a spectator cannot advance the store: no button exists to click, and the store stays untouched', () => {
    useCombatStore.setState(spectatorBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatCommands />)
    const before = useCombatStore.getState()
    expect(confirmButton()).toBeNull()
    expect(useCombatStore.getState()).toBe(before)
  })

  it('a genuine participant (attacker or defender viewer) is unaffected: Confirm still renders', () => {
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null, viewer: 'p-defender' }))
    mount(<CombatCommands />)
    expect(confirmButton()).not.toBeNull()
  })
})

// -----------------------------------------------------------------------------------------------
// H7: zero flow space — the bar floats, it is not a sixth band.
// -----------------------------------------------------------------------------------------------

describe('H7: the bar takes no flow space', () => {
  const ownCss = readFileSync(resolve(__dirname, 'CombatCommands.css'), 'utf8')
  // CombatViewport.css is FROZEN this wave and NOT owned by J.1 — read-only, to prove this
  // milestone did not perturb band 3's flex rule, never edited from this file.
  const viewportCss = readFileSync(resolve(__dirname, 'CombatViewport.css'), 'utf8')

  it('.hud-combat__commands is position: absolute in its own stylesheet', () => {
    expect(ownCss).toMatch(/\.hud-combat__commands\s*{[^}]*position:\s*absolute/)
  })

  it('band 3 still takes the remainder — flex: 1 1 auto, untouched by this milestone', () => {
    const rule = /\.hud-combat__band--battlefield\s*{([^}]*)}/.exec(viewportCss)?.[1] ?? ''
    expect(rule).toMatch(/flex:\s*1\s+1\s+auto/)
  })

  it("the four band-height custom properties are still declared exactly as combatLayout.ts sets them", () => {
    expect(viewportCss).toMatch(/\.hud-combat__band--header\s*{[^}]*flex-basis:\s*var\(--combat-header-h\)/)
    expect(viewportCss).toMatch(/\.hud-combat__band--staging\s*{[^}]*flex-basis:\s*var\(--combat-staging-h\)/)
    expect(viewportCss).toMatch(/\.hud-combat__band--modules\s*{[^}]*flex-basis:\s*var\(--combat-modules-h\)/)
    expect(viewportCss).toMatch(/\.hud-combat__band--hands\s*{[^}]*flex-basis:\s*var\(--combat-hands-h\)/)
  })

  it('renders as a SIBLING of the band containers, never nested inside one', () => {
    useCombatStore.setState(completeBattle({ step: 'ESTABLISH_SKIRMISHES', awaiting: null }))
    mount(<CombatChrome panLimit={0} />)

    const commands = container.querySelector('.hud-combat__commands')
    expect(commands).not.toBeNull()
    // Its parent is the chrome root itself, not any `.hud-combat__band*` container.
    expect(commands?.parentElement?.className).toBe('hud-combat__chrome')

    // Band 3's own container is unaffected: still exactly the two classes CombatChrome.tsx (frozen,
    // not owned by J.1) hard-codes, with no new descendant class from this milestone.
    const battlefieldBand = container.querySelector('.hud-combat__band--battlefield')
    expect(battlefieldBand?.className).toBe('hud-combat__band hud-combat__band--battlefield')
  })
})

// -----------------------------------------------------------------------------------------------
// H4: the import boundary, checked at the source-text level (the automatic
// `live/importBoundary.test.ts` case for this file covers the same ground structurally; this is a
// belt-and-suspenders text check local to the milestone that made the reuse-vs-sibling call).
// -----------------------------------------------------------------------------------------------

describe('H4: no live/** or sc-console/core import', () => {
  const source = readFileSync(resolve(__dirname, 'CombatCommands.tsx'), 'utf8')

  it('does not import sc-console/core', () => {
    expect(source).not.toMatch(/from\s+['"]sc-console\/core['"]/)
  })

  it('does not import anything under src/live/**', () => {
    expect(source).not.toMatch(/from\s+['"][^'"]*\/live\//)
  })
})
